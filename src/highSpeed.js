import { MathUtils } from 'three';

// One clock for both views. A debug replay never consumes the next real crossing.
export class HighSpeed {
  constructor() {
    this.reset();
  }

  reset() {
    this.previous = undefined;
    this.hold = this.below = this.overdrive = this.punch = this.back = 0;
    this.chaseFov = this.cockpitFov = this.cockpitPunch = 0;
    this.fovAge = null;
    this.blur = 1;
    this.armed = this.active = this.replay = this.keepBack = false;
    this.age = Infinity;
  }

  update(dt, kmh, t, scale = 1) {
    this.below = kmh < t.rearmKmh ? this.below + dt : 0;
    if (this.below + 1e-9 >= t.rearmTime) this.armed = true;
    const crossed = this.previous < t.startKmh && kmh >= t.startKmh && this.armed;
    this.previous = kmh;
    if (crossed) this.armed = false;
    const fire = scale > 0 && (crossed || this.replay);
    this.replay = false;
    if (!scale) this.age = Infinity;
    else this.age = fire ? 0 : this.age + dt;

    if (kmh >= t.startKmh) this.active = true;
    else if (kmh < t.releaseKmh) this.active = false;
    const drive = this.active ? MathUtils.smoothstep(kmh, t.startKmh, t.fullKmh) : 0;
    this.overdrive = scale * drive;
    const pulse = this.age < t.attack ? MathUtils.smoothstep(this.age, 0, t.attack)
      : 1 - MathUtils.smoothstep(this.age, t.attack, t.duration);
    this.punch = scale * pulse;

    // Keep the peak angle when the mount settles. Only slowing down releases it.
    if (kmh <= t.fovReleaseKmh) this.fovAge = null;
    else if (this.fovAge !== null) this.fovAge += dt;
    else if (kmh >= t.startKmh) this.fovAge = fire ? 0 : dt;
    const release = MathUtils.smoothstep(kmh, t.fovReleaseKmh, t.startKmh);
    const held = attack => this.fovAge === null ? 0
      : scale * release * MathUtils.smoothstep(this.fovAge, 0, attack);
    const ramp = scale * MathUtils.clamp((kmh - t.rampKmh) / (t.fullKmh - t.rampKmh), 0, 1) ** t.rampExponent;

    // Keep the driver's eye and lens together. Only a low-speed guide replay needs a timed return.
    const preview = this.age < t.cockpitAttack ? MathUtils.smoothstep(this.age, 0, t.cockpitAttack)
      : 1 - MathUtils.smoothstep(this.age, t.cockpitAttack, t.duration);
    this.cockpitPunch = Math.max(held(t.cockpitAttack), scale * preview);
    this.chaseFov = ramp * t.chaseRampFov + Math.max(held(t.attack), this.punch) * t.chaseFov;
    this.cockpitFov = ramp * t.cockpitRampFov + this.cockpitPunch * t.cockpitFov;
    const blurPulse = this.age < t.attack ? this.punch
      : scale * (1 - MathUtils.smoothstep(this.age, t.attack, t.blurTime));
    this.blur = 1 + this.overdrive * t.overdriveBlur + blurPulse * t.punchBlur;

    // Hold the settled distance through small dips. Without a punch, pull back with speed.
    if (fire && this.active) this.keepBack = true;
    if (!this.active || !scale) this.keepBack = false;
    // Let the initial movement start at rest and settle onto the held distance.
    this.hold = this.keepBack ? Math.max(this.hold, MathUtils.smoothstep(this.age, 0, t.attack))
      : MathUtils.damp(this.hold, 0, 1 / t.attack, dt);
    const back = Math.max(drive, this.hold);
    this.back = scale * MathUtils.lerp(back * t.overdriveBack, t.chaseBack, pulse);
    return fire;
  }
}
