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

// Taller gears sacrifice low-end torque, recovering full pull near redline.
function gearPull(speed, gear, g) {
  const redline = g.redlineKmh[gear - 1] / 3.6;
  const leverage = g.redlineKmh[0] / g.redlineKmh[gear - 1];
  const revs = Math.min(1, speed / (redline * g.fullPull));
  return leverage + (1 - leverage) * revs;
}

// Compare continuous wheel thrust at the same road speed. Drag, boost and
// available power are identical in both gears, so only gearPull differs.
export function upshiftRpm(gear, g) {
  if (gear >= g.redlineKmh.length) return null;
  const redline = g.redlineKmh[gear - 1] / 3.6;
  const catches = rpm => {
    const speed = redline * (rpm / g.redlineRpm);
    return gearPull(speed, gear + 1, g) >= gearPull(speed, gear, g);
  };
  if (!catches(g.redlineRpm)) return g.redlineRpm;
  let low = g.idleRpm, high = g.redlineRpm;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (catches(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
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
    this.resetShift();
    this.slip = 0;
  }

  resetShift() {
    this.pendingGear = 0;
    this.shiftElapsed = this.grindRemaining = this.kickRemaining = 0;
    this.limiterRemaining = 0;
    this.ignitionCut = this.cutStarted = this.engaged = false;
  }

  get redlineRpm() {
    return this.tune.gearbox.redlineRpm;
  }

  get upshiftRpm() {
    return upshiftRpm(this.gear, this.tune.gearbox);
  }

  get limiting() {
    return this.limiterRemaining > 0;
  }

  get blip() {
    if (!this.pendingGear || this.pendingGear > this.gear) return 0;
    return Math.sin(Math.PI * this.shiftElapsed / this.tune.gearbox.shiftTime);
  }

  get rpm() {
    const g = this.tune.gearbox;
    const fraction = gear => this.speed / (g.redlineKmh[gear - 1] / 3.6);
    let rpm = fraction(this.gear) * g.redlineRpm;
    if (this.pendingGear) {
      const progress = this.shiftElapsed / g.shiftTime;
      const target = fraction(this.pendingGear) * g.redlineRpm;
      rpm += (target - rpm) * (1 - (1 - progress) ** 2) + this.blip * g.blipRpm;
    }
    return clamp(rpm, g.idleRpm, g.redlineRpm);
  }

  selectAutoGear() {
    const { redlineKmh, upshift, downshift } = this.tune.gearbox;
    const kmh = this.speed * 3.6;
    while (this.gear < redlineKmh.length && kmh >= redlineKmh[this.gear - 1] * upshift) this.gear++;
    while (this.gear > 1 && kmh < redlineKmh[this.gear - 2] * downshift) this.gear--;
  }

  shift(delta) {
    const g = this.tune.gearbox;
    if (delta > 0 && (this.gear === g.redlineKmh.length || this.pendingGear === g.redlineKmh.length)) return;
    if (this.pendingGear) {
      this.grindRemaining += g.grindDelay;
      return 'grind';
    }
    const next = this.gear + delta;
    if (next < 1 || next > g.redlineKmh.length) return;
    if (this.speed > g.redlineKmh[next - 1] / 3.6) return 'grind';
    this.resetShift();
    this.pendingGear = next;
  }

  manualPull(dt, gas) {
    const g = this.tune.gearbox;
    this.engaged = false;
    if (this.pendingGear) {
      const delay = Math.min(dt, this.grindRemaining);
      this.grindRemaining -= delay;
      this.shiftElapsed += dt - delay;
      if (this.shiftElapsed < g.shiftTime) return 0;
      this.gear = this.pendingGear;
      this.pendingGear = 0;
      this.engaged = true;
      this.kickRemaining = g.kickTime;
    }

    const kick = this.kickRemaining > 0 && gas ? g.kickPull * this.kickRemaining / g.kickTime : 0;
    this.kickRemaining = Math.max(0, this.kickRemaining - dt);

    return gearPull(this.speed, this.gear, g) * (1 + kick);
  }

  // Only sound consumes the pulse edges and gain dips. The HUD uses limiting.
  updateLimiterAudio(dt, active) {
    const g = this.tune.gearbox;
    const wasCut = this.ignitionCut;
    if (!active) this.limiterRemaining = 0;
    else if (!this.limiting) this.limiterRemaining = g.limiterPeriod;
    else {
      this.limiterRemaining -= dt;
      if (this.limiterRemaining <= 1e-9) this.limiterRemaining += g.limiterPeriod;
    }
    this.ignitionCut = this.limiting && g.limiterPeriod - this.limiterRemaining < g.limiterCut;
    this.cutStarted = this.ignitionCut && !wasCut;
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
    let limit = top, gearRedline;
    if (manual) {
      thrust *= this.manualPull(dt, gas);
      gearRedline = t.gearbox.redlineKmh[this.gear - 1] / 3.6;
      limit = Math.min(top, gearRedline);
    } else if (this.manual || this.pendingGear) this.resetShift();
    this.manual = manual;
    let force = thrust * this.throttle - drag - t.engineBraking * (1 - this.throttle)
      - t.brakeDeceleration * this.brake;
    if (manual) {
      // Taper positive net acceleration so drag never pulls us off the cap.
      // A square root reaches the shift tick in finite time.
      if (force > 0) {
        const gap = (limit - this.speed) * 3.6;
        force *= Math.sqrt(clamp(gap / t.gearbox.limiterBandKmh, 0, 1));
      }
      this.updateLimiterAudio(dt, gas && !this.pendingGear && this.speed >= gearRedline);
    }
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
    // Preserve the integrated step before adding it to a potentially large odometer.
    this.stepStartSpeed = previousSpeed;
    this.stepMetres = forward * dt;
    this.distance += this.stepMetres;
    this.travel += this.speed * dt;

    // Lead the body slightly into turns and avoid snapping to full yaw at launch.
    const lead = clamp(target, -left, right);
    this.yaw = Math.atan2(0.8 * this.lateralSpeed + 0.2 * lead, Math.hypot(forward, 3));
    if (this.slip) this.yaw += this.slip * t.oversteer.yawDeg * RAD;
    this.steer = this.turn * t.wheelLockDeg * RAD / (1 + (this.speed / turnScale) ** 2);
    const sideLoad = (this.lateralSpeed - previousLateral) / (dt * Math.max(0.01, t.lateralAccel));
    const longLoad = (this.speed - previousSpeed) / (dt * Math.max(0.01, t.brakeDeceleration));
    this.roll = damp(this.roll, t.rollDeg * RAD * clamp(sideLoad, -1, 1), t.suspensionTime, dt);
    const pitch = t.pitchDeg * RAD * clamp(longLoad, -1, 1);
    this.pitch = damp(this.pitch, pitch, t.suspensionTime, dt);
  }
}
