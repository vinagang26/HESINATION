import { halfWidth } from './highway.js';
import { HighSpeed } from './highSpeed.js';
import { vibrationLevel } from './speedCues.js';
import { responseKmh } from './drive.js';
import { flowKmh, freeLook, rules, traffic } from './config.js';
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

  highSpeed = new HighSpeed();
  fovOffset = 0;
  rollScale = 1;

  setRollScale(scale) {
    this.rollScale = scale;
    this.camera.rotation.z = MathUtils.degToRad(this.roll * this.tune.roll.chaseDeg * scale);
  }

  speedFov(view) {
    return MathUtils.lerp(view.fov, view.fovAtSpeed, this.fovSpeed ** view.fovExponent);
  }

  setFovOffset(offset) {
    this.fovOffset = offset;
    const normal = Math.min(this.tune.maxFov, this.dynamicFov + offset);
    this.camera.fov = MathUtils.lerp(normal, MathUtils.clamp(freeLook.rearFov, 1, 175), this.rear);
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.highSpeed.reset();
    this.rear = 0;
    this.dynamicFov = this.tune.fov;
    this.x = this.roll = this.pan = this.speedFactor = this.phase = this.finePhase = 0;
    this.fovSpeed = this.surge = 0;
    this.shakeX = this.shakeY = 0;
    this.passPulse = 0;
    this.kicked = new WeakSet();
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt, drive, cars = [], angle = 0) {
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

    // Use actual speed for both lenses. The existing mount and wind curves stay independent.
    this.fovSpeed = follow(this.fovSpeed, MathUtils.clamp(kmh / drive.tune.topSpeedKmh, 0, 1), t.fovTime);
    const brake = drive.brake * MathUtils.smoothstep(kmh, 0, t.brakeFadeKmh);
    this.surge = follow(this.surge, drive.throttle * t.throttleBack - brake * t.brakeIn, t.surgeTime);

    this.windStrength = MathUtils.smoothstep(response, wind.startKmh, top);
    this.phase += dt * wind.shakeHz * Math.PI * 2;
    this.finePhase += dt * wind.fineHz * Math.PI * 2;
    const base = wind.shake * vibrationLevel(kmh, wind.shakeCurve);
    const fine = wind.shake * wind.fineAmplitude * vibrationLevel(kmh, wind.fineCurve);
    const dx = base * vibration(this.phase, wind.shakeX) + fine * Math.cos(this.finePhase);
    const dy = base * vibration(this.phase, wind.shakeY) + fine * Math.sin(this.finePhase);

    // Sample the exact crossing within this physics step, even with audio muted.
    this.passPulse = follow(this.passPulse, 0, t.passDecay);
    const forward = Math.sqrt(Math.max(0, drive.speed ** 2 - drive.lateralSpeed ** 2));
    if (wind.shake) {
      for (const car of cars) {
        if (car.ahead > 0) break;
        const closing = forward - (car.speed ?? flowKmh(traffic.sections.flatOut) / 3.6);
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

    cam.far = t.far;
    this.rear = MathUtils.smoothstep(Math.abs(angle), 90, 180);
    this.dynamicFov = this.speedFov(t) + this.highSpeed.chaseFov;
    this.setFovOffset(this.fovOffset);
    cam.position.set(
      this.x + dx,
      t.height + t.rise * this.speedFactor + dy + this.passPulse * wind.shake * t.passKick,
      t.distance + t.pullBack * this.speedFactor + this.surge + this.highSpeed.back
    );
    cam.rotation.set(
      -MathUtils.degToRad(t.tiltDeg),
      -MathUtils.degToRad(this.pan * t.panDeg),
      MathUtils.degToRad(this.roll * t.roll.chaseDeg * this.rollScale),
      'YXZ'
    );
    // The cockpit samples vibration independently of the orbit position.
    this.shakeX = cam.position.x - this.x;
    this.shakeY = cam.position.y - (t.height + t.rise * this.speedFactor);
    if (!angle) return;

    // Looking right puts the mount on the left, aimed across the car.
    const yaw = -MathUtils.degToRad(angle);
    const blend = MathUtils.smoothstep(Math.abs(angle), 0, Math.min(45, freeLook.sideDeg));
    // Move in before the roadside wall when orbiting on the shoulder.
    const sideRoom = halfWidth + 2.8 - Math.sign(yaw) * drive.x;
    const maxRadius = sideRoom / Math.max(0.001, Math.abs(Math.sin(yaw)));
    const distance = MathUtils.lerp(freeLook.radius, freeLook.rearDistance, this.rear);
    const radius = Math.min(maxRadius, MathUtils.lerp(cam.position.z, Math.max(3, distance), blend));
    // Clear the 1.2 m reflector posts even when crossing the shoulder.
    const mount = MathUtils.lerp(freeLook.height, freeLook.rearHeight, this.rear);
    const height = MathUtils.lerp(t.height + t.rise * this.speedFactor, Math.max(1.65, mount), blend);
    cam.position.set(MathUtils.lerp(this.x, drive.x, blend) + dx + radius * Math.sin(yaw),
      Math.max(1.65, height + this.shakeY), radius * Math.cos(yaw));
    cam.rotation.y = yaw + cam.rotation.y * (1 - blend);
    cam.rotation.x = MathUtils.lerp(cam.rotation.x, -Math.atan2(height - 0.85, radius), blend);
  }
}
