import { responseKmh } from './drive.js';
import { clearance, closingSpeed, passLevel } from './passBy.js';
import { sound } from './config.js';
import { MathUtils, PerspectiveCamera } from 'three';

function vibration(phase, [weight, first, second]) {
  return weight * Math.sin(phase * first) + (1 - weight) * Math.sin(phase * second);
}

export class Chase {
  constructor(tune, wind) {
    this.tune = tune;
    this.wind = wind;
    this.camera = new PerspectiveCamera(tune.fov, 1, 0.08, tune.far);
    this.reset();
  }

  fovOffset = 0;

  setFovOffset(offset) {
    this.fovOffset = offset;
    this.camera.fov = this.dynamicFov + offset;
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.dynamicFov = this.tune.fov;
    this.x = this.pan = this.speedFactor = this.phase = 0;
    this.lastSpeed = this.kick = this.baseline = this.braking = this.surge = 0;
    this.passPulse = 0;
    this.kicked = new WeakSet();
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt, drive, cars = []) {
    const { tune: t, wind, camera: cam } = this;
    const follow = (value, target, time) =>
      time <= 0 ? target : MathUtils.damp(value, target, 1 / time, dt);
    const kmh = drive.speed * 3.6;
    const response = responseKmh(kmh, drive.tune);
    const top = drive.tune.referenceKmh;
    this.speedFactor = follow(this.speedFactor, MathUtils.smoothstep(response, 0, top), t.speedTime);
    this.x = follow(this.x, drive.x, t.followTime);
    this.pan = follow(this.pan, drive.lateralSpeed / drive.tune.lateralSpeed, t.aimTime);

    // The fast envelope jumps ahead of the slow one on a burst of acceleration.
    // Their difference fades away even while the driver holds the throttle.
    const acceleration = dt > 0 ? (drive.speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = drive.speed;
    const push = MathUtils.smoothstep(acceleration, t.kickStart, t.kickFull);
    this.kick = follow(this.kick, push, t.kickAttack);
    this.baseline = follow(this.baseline, push, t.kickDecay);
    const kick = Math.max(0, this.kick - this.baseline);
    const brake = drive.brake * MathUtils.smoothstep(kmh, 0, t.brakeFadeKmh);
    this.braking = follow(this.braking, brake, t.surgeTime);
    this.surge = follow(this.surge, drive.throttle * t.throttleBack - brake * t.brakeIn, t.surgeTime);

    this.windStrength = MathUtils.smoothstep(response, wind.startKmh, top);
    this.phase += dt * wind.shakeHz * Math.PI * 2;
    const amplitude = this.windStrength * wind.shake;
    const dx = amplitude * vibration(this.phase, wind.shakeX);
    const dy = amplitude * vibration(this.phase, wind.shakeY);

    // Sample the exact crossing within this physics step, even with audio muted.
    this.passPulse = follow(this.passPulse, 0, t.passDecay);
    const closing = closingSpeed(drive);
    if (closing > 0 && wind.shake) {
      for (const car of cars) {
        if (car.ahead > 0) break;
        if (car.ahead <= -closing * dt || this.kicked.has(car)) continue;
        this.kicked.add(car);
        const gap = clearance(car, drive, car.ahead / closing);
        if (gap < t.passGap) {
          this.passPulse = Math.max(this.passPulse, passLevel(closing, gap, sound.passBy));
        }
      }
    }

    const base = MathUtils.lerp(t.fov, t.fovAtSpeed, this.speedFactor);
    cam.far = t.far;
    this.dynamicFov = Math.max(t.fov, base + t.kickFov * kick - t.brakeFov * this.braking);
    cam.fov = this.dynamicFov + this.fovOffset;
    cam.updateProjectionMatrix();
    cam.position.set(
      this.x + dx,
      t.height + t.rise * this.speedFactor + dy + this.passPulse * wind.shake * t.passKick,
      t.distance + t.pullBack * this.speedFactor + this.surge
    );
    cam.rotation.set(
      -MathUtils.degToRad(t.tiltDeg),
      -MathUtils.degToRad(this.pan * t.panDeg),
      MathUtils.degToRad(this.pan * t.bankDeg),
      'YXZ'
    );
  }
}
