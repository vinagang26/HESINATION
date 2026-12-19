import { responseKmh } from './drive.js';
import { flowKmh, rules, traffic } from './config.js';
import { MathUtils, PerspectiveCamera } from 'three';

function cameraKick(closing, gap, t) {
  const kmh = closing * 3.6;
  const speed = MathUtils.clamp((kmh - t.quietKmh) / (t.fullKmh - t.quietKmh), 0, 1);
  const level = t.quietLevel * Math.min(1, kmh / t.quietKmh) + (1 - t.quietLevel) * speed;
  return level * (1 - (1 - t.farLevel) * MathUtils.clamp(gap / t.maxGap, 0, 1));
}

function vibration(phase, [weight, first, second]) {
  return weight * Math.sin(phase * first) + (1 - weight) * Math.sin(phase * second);
}

// Positive steering is right. A curved road can supply a signed turn here.
export function getRollTarget(drive, tune) {
  const turn = MathUtils.clamp(drive.turn, -1, 1);
  return -turn * MathUtils.smoothstep(drive.speed * 3.6, tune.startKmh, tune.fullKmh);
}

export class Chase {
  constructor(tune, wind) {
    this.tune = tune;
    this.wind = wind;
    this.camera = new PerspectiveCamera(tune.fov, 1, 0.08, tune.far);
    this.reset();
  }

  fovOffset = 0;
  rollScale = 1;

  setRollScale(scale) {
    this.rollScale = scale;
    this.camera.rotation.z = MathUtils.degToRad(this.roll * this.tune.roll.chaseDeg * scale);
  }

  setFovOffset(offset) {
    this.fovOffset = offset;
    this.camera.fov = this.dynamicFov + offset;
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.dynamicFov = this.tune.fov;
    this.x = this.roll = this.pan = this.speedFactor = this.phase = 0;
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

    const target = getRollTarget(drive, t.roll);
    const easingOut = Math.abs(target) < Math.abs(this.roll) && target * this.roll >= 0;
    this.roll = follow(this.roll, target, easingOut ? t.roll.returnTime : t.roll.leanTime);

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
    const forward = Math.sqrt(Math.max(0, drive.speed ** 2 - drive.lateralSpeed ** 2));
    if (wind.shake) {
      for (const car of cars) {
        if (car.ahead > 0) break;
        const closing = forward - (car.speed ?? flowKmh(traffic.sections.easy) / 3.6);
        if (closing <= 0 || car.ahead <= -closing * dt || this.kicked.has(car)) continue;
        this.kicked.add(car);
        const dx = car.x - drive.x - drive.lateralSpeed * (car.ahead / closing);
        const clearance = Math.abs(dx) - (rules.playerWidth + car.type.width) / 2;
        const gap = Math.round(clearance * 1e6) / 1e6;
        if (gap < t.passGap) {
          this.passPulse = Math.max(this.passPulse, cameraKick(closing, gap, t.passResponse));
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
      MathUtils.degToRad(this.roll * t.roll.chaseDeg * this.rollScale),
      'YXZ'
    );
  }
}
