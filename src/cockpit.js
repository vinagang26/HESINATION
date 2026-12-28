import { freeLook } from './config.js';
import { MathUtils, PerspectiveCamera } from 'three';

// Signed degrees relative to the car, positive to the right. A future apex
// can supply a bearing here without changing head movement or smoothing.
export function getLookTarget(drive, tune) {
  const lateral = drive.tune.lateralSpeed ? drive.lateralSpeed / drive.tune.lateralSpeed : 0;
  return tune.lookLimit * MathUtils.lerp(lateral, drive.turn, tune.steeringWeight);
}

function follow(value, target, time, dt) {
  return time > 0 ? MathUtils.damp(value, target, 1 / time, dt) : target;
}

export class Cockpit {
  constructor(tune, driverAnchor) {
    this.tune = tune;
    this.camera = new PerspectiveCamera(tune.fov, 1, tune.near, tune.far);
    driverAnchor.add(this.camera);
    this.reset();
  }

  reset() {
    this.look = this.side = this.surge = 0;
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  // Integrate at the physics rate, including while chase is selected.
  update(dt, drive, acceleration, lateralAcceleration) {
    const t = this.tune;
    const limit = Math.abs(t.lookLimit);
    const target = MathUtils.clamp(getLookTarget(drive, t), -limit, limit);
    const returning = Math.abs(target) < Math.abs(this.look) && target * this.look >= 0;
    this.look = MathUtils.clamp(follow(this.look, target,
      returning ? t.recenterTime : t.lookTime, dt), -limit, limit);
    const side = drive.tune.lateralAccel
      ? MathUtils.clamp(-lateralAcceleration / drive.tune.lateralAccel, -1, 1) : 0;
    const surge = drive.tune.brakeDeceleration
      ? MathUtils.clamp(acceleration / drive.tune.brakeDeceleration, -1, 1) : 0;
    this.side = follow(this.side, side, t.movementTime, dt);
    this.surge = follow(this.surge, surge, t.movementTime, dt);
  }

  // Reuse chase's smoothed high-speed offsets. Remove
  // its follow position and rise so only the shake reaches the driver's head.
  pose(chase, angle = 0) {
    const { camera: cam, tune: t } = this;
    const base = chase.tune;
    const { shakeX: dx, shakeY: dy } = chase;
    const yaw = angle + this.look * (1 - MathUtils.smoothstep(Math.abs(angle), 0, Math.min(45, freeLook.headDeg)));
    const shake = chase.wind.shake ? t.shake : 0;
    const { eyeBack, pitchUp, cockpitFov } = chase.highSpeed;
    const roll = chase.roll * base.roll.cockpitDeg * chase.rollScale + dx * shake * t.shakeRoll;
    cam.position.set(this.side * t.movement + dx * shake * t.shakeLateral, dy * shake,
      this.surge * t.movement + eyeBack);
    cam.rotation.set(MathUtils.degToRad(pitchUp - t.pitchDeg), -MathUtils.degToRad(yaw),
      MathUtils.degToRad(roll), 'YXZ');
    cam.fov = Math.min(t.maxFov, chase.speedFov(t) + chase.fovOffset + cockpitFov);
    cam.near = t.near;
    cam.far = t.far;
    cam.updateProjectionMatrix();
  }
}
