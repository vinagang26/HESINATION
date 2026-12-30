import { PerspectiveCamera } from 'three';
import { Chase } from '../../chase.js';

const pairedSpan = 700;

export const PURSUIT_CAMERAS = [
  { id: 'chase', label: 'Chase' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'rear', label: 'Rear' },
  { id: 'police', label: 'Police' },
  { id: 'overhead', label: 'Overhead' },
  { id: 'wide', label: 'Wide' },
];

export class PursuitCameras {
  constructor() {
    this.mode = 'overhead';
    this.devCam = new PerspectiveCamera(52, 16 / 9, 0.2, 900);
    this.rearCam = new PerspectiveCamera(78, 16 / 9, 0.2, 700);
  }

  // Copy the full scene mask after blurWorld has registered the road layer.
  // Keep the game's chase smoothing and head motion out of the experiment.
  view(chase, seat, drive, cop) {
    const aspect = chase.camera.aspect;
    let view = this.pose(aspect, drive, cop);
    if (!view) {
      const rig = this.chase ??= new Chase(chase.tune, chase.wind);
      rig.x = drive.x;
      rig.fovOffset = chase.fovOffset;
      rig.resize(aspect);
      rig.update(0, drive);
      view = rig.camera;
      if (this.mode === 'cockpit') {
        const head = this.head ??= Object.create(seat);
        head.reset();
        head.pose(rig);
        view = head.camera;
      }
    }
    view.layers.mask = chase.camera.layers.mask;
    return view;
  }

  setMode(mode) {
    if (PURSUIT_CAMERAS.some(c => c.id === mode)) this.mode = mode;
  }

  get tactical() {
    return this.mode === 'overhead' || this.mode === 'wide';
  }

  playerOnly(cop) {
    return this.tactical && Math.abs(cop?.z) > pairedSpan;
  }

  // The highway is one finite strip, roughly 400 m each way. Follow the
  // patrol or centre the strip between cars. Beyond its span keep the
  // player in tactical views and let Police inspect the distant patrol.
  roadCentre(cop) {
    if (Math.abs(cop.z) < 150) return 0;
    if (this.mode === 'police') return cop.z;
    return this.tactical && !this.playerOnly(cop) ? cop.z / 2 : 0;
  }

  render(renderer, scene, view, world, moveRoad, moveTraffic, snap, roadside) {
    const centre = this.roadCentre(snap.cop);
    // Only the road and instanced traffic are in the blur world group.
    // Counter the shift for vehicles so all poses stay player-relative.
    const cars = centre ? snap.cars.map(({ ahead, x, type, paint }) =>
      ({ ahead: ahead + centre, x, type, paint })) : snap.cars;
    moveRoad(snap.drive.distance - centre, roadside);
    moveTraffic(cars, Infinity, true);
    const density = scene.fog.density;
    const z = world.position.z;
    try {
      world.position.z = z + centre;
      // Normal ground-level fog obscures a high camera's entire view.
      if (this.tactical) scene.fog.density = Math.min(density, 0.45 / view.position.y);
      renderer.render(scene, view);
    } finally {
      world.position.z = z;
      scene.fog.density = density;
    }
  }

  // Returns a camera instance to render with, or null to let the standard chase/cockpit view render.
  // Never mutates simulation, traffic, AI perception, or capture state.
  pose(aspect, playerState, copState) {
    if (this.mode === 'chase' || this.mode === 'cockpit') return null;

    const px = playerState.x;
    const isolated = this.playerOnly(copState);
    const cx = copState && !isolated ? copState.x : px;
    const cz = copState && !isolated ? copState.z : 0;
    const midX = (px + cx) * 0.5;
    const midZ = cz * 0.5;
    const spanZ = Math.abs(cz);
    const spanX = Math.abs(px - cx);

    if (this.mode === 'rear') {
      this.rearCam.aspect = aspect;
      this.rearCam.fov = 78;
      this.rearCam.position.set(px, 2.7, -8.5);
      this.rearCam.lookAt(px, 0.9, 12);
      this.rearCam.updateProjectionMatrix();
      return this.rearCam;
    }

    this.devCam.aspect = aspect;
    this.devCam.far = Math.max(900, 2 * spanZ + 160);

    if (this.mode === 'police') {
      this.devCam.fov = 58;
      this.devCam.position.set(cx, 2.5, cz + 7.2);
      this.devCam.lookAt(px * 0.35 + cx * 0.65, 0.85, cz - 28);
      this.devCam.updateProjectionMatrix();
      return this.devCam;
    }

    if (this.mode === 'overhead') {
      this.devCam.fov = 46;
      const dist = Math.max(42, 26 + spanZ * 1.35 + spanX * 2.2);
      this.devCam.position.set(midX * 0.5, dist, midZ + 4);
      this.devCam.lookAt(midX * 0.5, 0, midZ - 4);
      this.devCam.updateProjectionMatrix();
      return this.devCam;
    }

    if (this.mode === 'wide') {
      // Preserve the horizontal field on narrow windows during replay.
      this.devCam.fov = 2 * Math.atan(Math.tan(25 * Math.PI / 180) / Math.min(1, aspect)) * 180 / Math.PI;
      const pull = Math.max(24, 18 + spanZ * 1.05 + spanX * 1.8);
      this.devCam.position.set(midX + pull * 0.45, Math.max(15, pull * 0.65), midZ + pull * 0.65);
      this.devCam.lookAt(midX, 0.8, midZ - 2);
      this.devCam.updateProjectionMatrix();
      return this.devCam;
    }

    return null;
  }
}
