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
  }

  step(dt, input) {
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
    const thrust = Math.min(t.launchAcceleration, power / Math.max(this.speed, 0.1));
    const force = thrust * this.throttle - drag - t.engineBraking * (1 - this.throttle)
      - t.brakeDeceleration * this.brake;
    this.speed = clamp(this.speed + force * dt, 0, top);

    // Steering requests a sideways speed rather than accumulating a permanent
    // heading. A short tap trims lane position and releasing tracks straight.
    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const unwind = direction === 0 || direction * this.turn < 0;
    this.turn = damp(this.turn, direction, unwind ? t.returnTime : t.turnInTime, dt);
    const turnScale = Math.max(0.01, t.lateralSpeed) / Math.sin(t.maxHeadingDeg * RAD);
    const authority = this.speed / Math.hypot(this.speed, turnScale);
    const fade = responseKmh(this.speed * 3.6, t) / t.referenceKmh;
    const maxSide = t.lateralSpeed * authority * (1 - t.highSpeedFade * fade ** 2);
    const target = this.turn * maxSide;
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
    this.steer = this.turn * t.wheelLockDeg * RAD / (1 + (this.speed / turnScale) ** 2);
    const sideLoad = (this.lateralSpeed - previousLateral) / (dt * Math.max(0.01, t.lateralAccel));
    const longLoad = (this.speed - previousSpeed) / (dt * Math.max(0.01, t.brakeDeceleration));
    this.roll = damp(this.roll, t.rollDeg * RAD * clamp(sideLoad, -1, 1), t.suspensionTime, dt);
    this.pitch = damp(this.pitch, t.pitchDeg * RAD * clamp(longLoad, -1, 1), t.suspensionTime, dt);
  }
}
