import { MathUtils } from 'three';
import { camera } from './config.js';

export class HighSpeed {
  constructor() {
    this.reset();
  }

  reset() {
    this.speed = this.accel = this.overdrive = 0;
    this.chaseFov = this.cockpitFov = this.back = this.eyeBack = this.pitchUp = 0;
    this.blur = 1;
  }

  update(dt, kmh, t, scale = 1, acceleration = 0) {
    this.speed = MathUtils.damp(this.speed, kmh, 1 / camera.fovTime, dt);
    const positive = MathUtils.clamp(acceleration / t.fullAccel, 0, 1);
    this.accel = MathUtils.damp(this.accel, positive, 1 / t.accelTime, dt);

    const speed = this.speed;
    const knee = scale * MathUtils.smoothstep(speed, t.kneeStart, t.kneeEnd);
    const pull = scale * this.accel * MathUtils.smoothstep(speed, t.accelStart, t.accelEnd);
    const ramp = scale * MathUtils.clamp((speed - t.rampKmh) / (t.fullKmh - t.rampKmh), 0, 1) ** t.rampExponent;
    const drive = scale * MathUtils.smoothstep(speed, t.startKmh, t.fullKmh);

    // Bound the combined offsets, including sudden changes to the effect slider.
    const limit = (value, target, rate) => value + MathUtils.clamp(target - value, -rate * dt, rate * dt);
    const rates = t.rates;
    this.overdrive = limit(this.overdrive, drive, rates.overdrive);
    this.chaseFov = limit(this.chaseFov,
      ramp * t.chaseRampFov + knee * t.chaseFov + pull * t.accelFov, rates.fov);
    this.cockpitFov = limit(this.cockpitFov,
      ramp * t.cockpitRampFov + knee * t.cockpitFov + pull * t.accelFov * t.cockpitScale, rates.fov);
    this.back = limit(this.back, drive * t.overdriveBack + knee * t.chaseBack + pull * t.accelBack, rates.back);
    this.eyeBack = limit(this.eyeBack, knee * t.eyeBack + pull * t.accelBack * t.cockpitScale, rates.eyeBack);
    this.pitchUp = limit(this.pitchUp, knee * t.pitchUp, rates.pitch);
    this.blur = limit(this.blur, 1 + drive * t.overdriveBlur + knee * t.kneeBlur, rates.blur);
  }
}
