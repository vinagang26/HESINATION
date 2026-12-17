const RAD = Math.PI / 180;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const damp = (from, to, time, dt) => to + (from - to) * Math.exp(-dt / time);

// Stretch only the upper part of the response curve. The quadratic correction
// starts with zero slope, so steering, wind and camera keep their original
// values and rate of change at the start of the extra power band.
export function responseKmh(kmh, tune) {
  const range = Math.max(0.01, tune.topSpeedKmh - tune.boostStartKmh);
  const progress = clamp((kmh - tune.boostStartKmh) / range, 0, 1);
  return kmh - (tune.topSpeedKmh - tune.referenceKmh) * progress ** 2;
}

// Local road coordinates: +x is right, distance always advances down the road.
// Call step at a fixed timestep. All linear units are metres, angles are radians.
export class Drive {
  constructor(handling, lateralLimit) {
    this.tune = handling;
    this.limit = lateralLimit;
    this.travel = this.speed = this.distance = this.x = this.lateralSpeed = 0;
    this.steer = this.yaw = this.roll = this.pitch = 0;
    this.throttle = this.brake = this.turn = 0;
    this.gear = 1;
    this.slip = 0;
  }

  get rpm() {
    const g = this.tune.gearbox;
    const fraction = this.speed / (g.redlineKmh[this.gear - 1] / 3.6);
    return clamp(fraction * g.redlineRpm, g.idleRpm, g.redlineRpm);
  }

  selectAutoGear() {
    const { redlineKmh, upshift, downshift } = this.tune.gearbox;
    const kmh = this.speed * 3.6;
    while (this.gear < redlineKmh.length && kmh >= redlineKmh[this.gear - 1] * upshift) this.gear++;
    while (this.gear > 1 && kmh < redlineKmh[this.gear - 2] * downshift) this.gear--;
  }

  shift(delta) {
    const next = this.gear + delta;
    const limits = this.tune.gearbox.redlineKmh;
    if (next < 1 || next > limits.length || this.speed > limits[next - 1] / 3.6) return;
    this.gear = next;
  }

  // Build rear slip only with sustained lock. Opposite lock arrests the slide
  // before the steering itself has unwound. Ease it out near the guardrail.
  updateSlip(dt, direction) {
    const s = this.tune.oversteer;
    const speed = clamp((this.speed * 3.6 - s.startKmh) / Math.max(0.01, s.fullKmh - s.startKmh), 0, 1);
    const demand = clamp((Math.abs(this.turn) - s.breakaway) / Math.max(0.01, 1 - s.breakaway), 0, 1);
    const room = clamp((this.limit - direction * this.x) / Math.max(0.01, this.tune.edgeCushion), 0, 1);
    const target = direction * this.turn > 0 ? direction * speed * demand * room : 0;
    const time = direction * this.slip < 0 ? s.catchTime : target ? s.buildTime : s.settleTime;
    this.slip = damp(this.slip, target, time, dt);
  }

  step(dt, input, { manual = false, assists = true } = {}) {
    if (dt <= 0) return;
    const t = this.tune;
    const top = Math.max(0.01, t.topSpeedKmh / 3.6);
    const previousSpeed = this.speed;
    const previousLateral = this.lateralSpeed;

    // Brake wins over throttle. Let go of the gas quickly when setting up a turn.
    const gas = input.gas && !input.brake;
    this.throttle = damp(this.throttle, gas ? 1 : 0, gas ? t.throttleTime : t.liftTime, dt);
    this.brake = damp(this.brake, input.brake ? 1 : 0, t.brakeTime, dt);

    // Keep drag independent of the limiter, including when coasting or braking.
    // Blend in enough high-speed power to actually reach the cap under load.
    const reference = t.referenceKmh / 3.6;
    const aero = Math.min(t.launchAcceleration, t.powerPerTon / reference) - t.rollingResistance;
    const drag = t.rollingResistance + aero * (this.speed / reference) ** 2;
    const topDrag = t.rollingResistance + aero * (top / reference) ** 2;
    const extraPower = Math.max(0, top * (topDrag + t.limiterPull) - t.powerPerTon);
    const start = t.boostStartKmh / 3.6;
    const u = clamp((this.speed - start) / Math.max(0.01, top - start), 0, 1);
    const power = t.powerPerTon + extraPower * u * u * (3 - 2 * u);
    let thrust = Math.min(t.launchAcceleration, power / Math.max(this.speed, 0.1));
    let limit = top;
    if (manual) {
      const { redlineKmh, fullPull } = t.gearbox;
      const redline = redlineKmh[this.gear - 1] / 3.6;
      // Taller gears sacrifice low-end torque, recovering full pull near redline.
      const leverage = redlineKmh[0] / redlineKmh[this.gear - 1];
      const revs = Math.min(1, this.speed / (redline * fullPull));
      thrust *= leverage + (1 - leverage) * revs;
      limit = Math.min(top, redline);
    }
    const force = thrust * this.throttle - drag - t.engineBraking * (1 - this.throttle)
      - t.brakeDeceleration * this.brake;
    this.speed = clamp(this.speed + force * dt, 0, limit);
    if (!manual) this.selectAutoGear();

    // Steering requests a sideways speed rather than accumulating a permanent
    // heading. A short tap trims lane position and releasing tracks straight.
    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const unwind = direction === 0 || direction * this.turn < 0;
    this.turn = damp(this.turn, direction, unwind ? t.returnTime : t.turnInTime, dt);
    const turnScale = Math.max(0.01, t.lateralSpeed) / Math.sin(t.maxHeadingDeg * RAD);
    const authority = this.speed / Math.hypot(this.speed, turnScale);
    const fade = responseKmh(this.speed * 3.6, t) / t.referenceKmh;
    let maxSide = t.lateralSpeed * authority * (1 - t.highSpeedFade * fade ** 2);
    let target = this.turn * maxSide;
    if (assists) this.slip = 0;
    else {
      this.updateSlip(dt, direction);
      const drift = this.slip * t.oversteer.drift * maxSide;
      target += drift;
      maxSide += Math.abs(drift);
    }
    const requested = damp(this.lateralSpeed, target, t.lateralTime, dt);
    const impulse = t.lateralAccel * dt;
    const next = this.lateralSpeed + clamp(requested - this.lateralSpeed, -impulse, impulse);

    // Limit only outward motion. The car can turn back immediately at the edge.
    const approach = t.lateralSpeed / Math.max(0.01, t.edgeCushion);
    const left = Math.min(maxSide, (this.limit + this.x) * approach);
    const right = Math.min(maxSide, (this.limit - this.x) * approach);
    this.lateralSpeed = clamp(next, -left, right);
    this.x = clamp(this.x + this.lateralSpeed * dt, -this.limit, this.limit);
    const forward = Math.sqrt(Math.max(0, this.speed ** 2 - this.lateralSpeed ** 2));
    this.distance += forward * dt;
    this.travel += this.speed * dt;

    // Lead the body slightly into turns and avoid snapping to full yaw at launch.
    const lead = clamp(target, -left, right);
    this.yaw = Math.atan2(0.8 * this.lateralSpeed + 0.2 * lead, Math.hypot(forward, 3));
    if (this.slip) this.yaw += this.slip * t.oversteer.yawDeg * RAD;
    this.steer = this.turn * t.wheelLockDeg * RAD / (1 + (this.speed / turnScale) ** 2);
    const sideLoad = (this.lateralSpeed - previousLateral) / (dt * Math.max(0.01, t.lateralAccel));
    const longLoad = (this.speed - previousSpeed) / (dt * Math.max(0.01, t.brakeDeceleration));
    this.roll = damp(this.roll, t.rollDeg * RAD * clamp(sideLoad, -1, 1), t.suspensionTime, dt);
    this.pitch = damp(this.pitch, t.pitchDeg * RAD * clamp(longLoad, -1, 1), t.suspensionTime, dt);
  }
}
