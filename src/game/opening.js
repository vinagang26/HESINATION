import { MathUtils, PerspectiveCamera } from 'three';
import { camera, menu, police, rules } from '../config.js';
import { halfWidth } from '../highway.js';
import { rollingDrive } from '../path.js';
import { copLength, copWidth } from '../police/copAI.js';

const { lerp, smoothstep, degToRad, radToDeg } = MathUtils;

// Only the presentation car moves here. No Traffic, score or pursuit exists yet.
export class Opening {
  view = new PerspectiveCamera(45, 1, 0.08, camera.far);

  reset() {
    this.drive = rollingDrive();
    this.drive.speed = menu.menuSpeedKmh / 3.6;
    this.drive.selectAutoGear();
    this.phase = 0;
    this.cop = { x: this.drive.x, z: 0, visible: false, gap: Infinity };
  }

  // Preserve the road markings and wheel rotation across the handoff.
  // A fresh rolling drive supplies all gameplay values, including launch speed.
  matchPhase(drive) {
    drive.distance = this.drive.distance;
    drive.travel = this.drive.travel;
  }

  step(dt, cinematic) {
    // Cruise with the normal drivetrain, wheel travel and sprung body.
    const drive = this.drive;
    drive.step(dt, { gas: drive.speed * 3.6 < menu.menuSpeedKmh });
    if (!cinematic) this.phase += dt * 2 * Math.PI / Math.max(1, menu.camera.driftSeconds);
  }

  pose(game, chase) {
    const { view, drive, cop } = this;
    const { camera: mount, cinematic: shot } = menu;
    const aspect = chase.camera.aspect;
    view.aspect = aspect;
    view.far = camera.far;
    const duration = Math.max(0.001, shot.duration);
    const hold = MathUtils.clamp(shot.hold, 0, duration);
    const moving = Math.max(0.001, duration - hold);
    const back = MathUtils.clamp(shot.returnTime, moving * 0.1, moving * 0.9);
    const out = moving - back;
    const time = game.elapsed;
    const returning = time > out + hold;
    // Travel runs from 0 to 1, stays there through the hold, then reverses.
    const travel = returning ? (duration - time) / back : Math.min(1, time / out);
    const fly = smoothstep(travel, 0, 1);
    const turn = smoothstep(travel, 0.12, 0.58);
    const drift = mount.drift * Math.sin(this.phase);
    const origin = returning ? camera : mount;
    const startSide = returning ? 0 : drift;
    const startHeight = origin.height + (returning ? 0 : 0.1 * Math.sin(this.phase * 2));
    const startPitch = returning ? -degToRad(camera.tiltDeg)
      : Math.atan2(mount.aimHeight - startHeight, Math.hypot(startSide, mount.distance));
    const menuFov = Math.max(mount.fov, 2 * radToDeg(Math.atan(0.32 / aspect)));
    const startFov = returning ? Math.min(camera.maxFov, camera.fov + chase.fovOffset) : menuFov;

    cop.visible = game.state === 'CINEMATIC';
    const gap = Math.max(shot.gap, camera.distance + 2, mount.distance + 2);
    const hoverZ = gap + (rules.playerLength + copLength) / 2;
    cop.gap = cop.visible ? lerp(gap, police.levels[1].startGapM,
      returning ? smoothstep(1 - travel, 0.5, 1) : 0) : Infinity;
    cop.z = cop.visible ? cop.gap + (rules.playerLength + copLength) / 2 : 0;

    // Swing out across the adjacent lane before moving back along the road.
    const side = lerp(startSide, Math.min(shot.side, drive.x + halfWidth - 0.6),
      smoothstep(travel, 0, 0.68));
    const height = lerp(startHeight, shot.height, fly);
    const z = lerp(origin.distance, hoverZ - Math.max(3.2, shot.ahead), fly);
    view.position.set(drive.x - side, height, z);
    const range = Math.hypot(side, cop.z - z);
    const pitch = Math.atan2(0.8 - height, range);
    const yaw = -Math.atan2(Math.max(0, side), z - cop.z);
    view.rotation.set(lerp(startPitch, pitch, turn),
      lerp(-Math.atan2(startSide, origin.distance), yaw, turn), 0, 'YXZ');

    // Fit the entire cruiser, including the light bar, on narrow screens too.
    const radius = Math.hypot(copWidth / 2, copLength / 2, 0.8);
    const halfAngle = Math.asin(Math.min(0.99, radius / range));
    const fit = 2 * radToDeg(Math.atan(1.1 * Math.tan(halfAngle) / aspect));
    view.fov = lerp(startFov, Math.max(shot.fov, fit), turn);
    view.updateProjectionMatrix();
    return view;
  }
}
