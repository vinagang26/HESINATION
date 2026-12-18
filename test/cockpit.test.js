import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3, Frustum, Group, MathUtils, Matrix4, Raycaster, Scene, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setupAMG } from '../src/amg.js';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { camera, cockpit, handling, rules, traffic, wind } from '../src/config.js';
import { lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { types } from '../src/scatter.js';
import { Traffic } from '../src/traffic.js';
import { fleet } from '../src/vehicles.js';

const dt = 1 / 120;
const rad = MathUtils.degToRad;

// Exercise the shipped transforms, materials and triangles without decoding images.
async function loadRig() {
  const bytes = await readFile(new URL('../public/models/AMG-Black-Series.glb', import.meta.url));
  const loader = new GLTFLoader().register(() => ({
    name: 'headless', loadTexture: async () => new Texture(),
  }));
  const { scene: model } = await loader.parseAsync(bytes.buffer.slice(
    bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const scene = new Scene();
  const rig = setupAMG(scene, model);
  return { scene, ...rig, seat: new Cockpit(cockpit, rig.driverAnchor) };
}

test('driver eye follows the sprung body about the real pivot with car-local signs', async () => {
  const { moveCar, driverAnchor, seat } = await loadRig();
  const drive = rollingDrive();
  const eye = new Vector3(-0.425, 1.020, 0.610);
  const pivot = new Vector3(0, 0.3837, 0);
  const x = new Vector3(1, 0, 0), y = new Vector3(0, 1, 0), z = new Vector3(0, 0, 1);
  for (const [pitch, roll, yaw, offset] of [[0,0,0,0], [.02,0,0,0], [0,-.03,0,0], [-.02,.03,.2,3]]) {
    moveCar(Object.assign(drive, { pitch, roll, yaw, x: offset }));
    const expected = eye.clone().sub(pivot).applyAxisAngle(z, roll).applyAxisAngle(x, pitch)
      .add(pivot).applyAxisAngle(y, -yaw);
    expected.x += offset;
    assert.ok(driverAnchor.getWorldPosition(new Vector3()).distanceTo(expected) < 1e-7);
    const forward = new Vector3(0, 0, -1).applyAxisAngle(x, pitch).applyAxisAngle(y, -yaw);
    assert.ok(seat.camera.getWorldDirection(new Vector3()).distanceTo(forward) < 1e-7);
  }
});

test('both panes cover the driver and the centre sightline clears the A-pillar at full look', async () => {
  const { scene, glass, seat } = await loadRig();
  const drive = rollingDrive();
  const chase = new Chase(camera, wind);
  chase.update(0, drive);
  assert.equal(glass.length, 2);
  const ray = new Raycaster();
  for (const side of [-1, 0, 1]) {
    drive.turn = side;
    drive.lateralSpeed = side * handling.lateralSpeed;
    seat.update(10, drive, 0, 0);
    seat.pose(chase);
    scene.updateMatrixWorld();
    ray.setFromCamera({ x: 0, y: 0 }, seat.camera);
    assert.ok(Math.abs(ray.ray.direction.x - Math.sin(rad(side * cockpit.lookLimit))) < 1e-6);
    const hits = ray.intersectObject(scene).map(hit => hit.object);
    assert.ok(glass.every(pane => hits.includes(pane)));
    assert.ok(hits.every(mesh => glass.includes(mesh)));
  }
});

test('look eases in, clamps and recentres, head lags acceleration and braking', () => {
  const drive = rollingDrive();
  const seat = new Cockpit(cockpit, new Group());
  const chase = new Chase(camera, wind);
  chase.update(0, drive);
  drive.turn = 1;
  drive.lateralSpeed = handling.lateralSpeed * 2;
  seat.update(dt, drive, 5, 10);
  seat.pose(chase);
  assert.ok(seat.look > 0 && seat.look < cockpit.lookLimit);
  assert.ok(seat.camera.position.x < 0 && seat.camera.position.z > 0);
  seat.update(10, drive, -10, 0);
  seat.pose(chase);
  assert.equal(seat.look, cockpit.lookLimit);
  assert.ok(seat.camera.position.z < 0);
  drive.turn = drive.lateralSpeed = 0;
  seat.update(dt, drive, 0, 0);
  assert.ok(seat.look > 0 && seat.look < cockpit.lookLimit);
  seat.update(10, drive, 0, 0);
  assert.ok(Math.abs(seat.look) < 1e-6);
});

test('cockpit scales speed, kick, wind and pass pulse independently of the FOV slider', () => {
  const drive = rollingDrive();
  const chase = new Chase(camera, { ...wind });
  const seat = new Cockpit(cockpit, new Group());
  seat.resize(16 / 9);
  chase.update(0, drive);
  seat.pose(chase);
  const cam = seat.camera;
  assert.deepEqual([cam.aspect, cam.near, cam.far, cam.fov], [16 / 9, .05, 650, 65]);
  drive.speed = handling.topSpeedKmh / 3.6;
  chase.setFovOffset(12);
  const car = { x: drive.x + (rules.playerWidth + types[0].width) / 2 + .1, type: types[0], ahead: -.1 };
  chase.update(dt, drive, [car]);
  seat.pose(chase);
  assert.ok(cam.fov > 65 + 12 + cockpit.speedFovScale * (camera.fovAtSpeed - camera.fov) * chase.speedFactor);
  assert.ok(chase.passPulse > 0 && cam.position.y > 0);
  assert.notEqual(cam.position.x, 0);
  chase.wind.shake = 0;
  chase.update(10, drive);
  seat.pose(chase);
  assert.equal(cam.position.length(), 0);
  assert.ok(Math.abs(cam.fov - (77 + cockpit.speedFovScale * (camera.fovAtSpeed - camera.fov))) < 1e-6);
  chase.setFovOffset(-10);
  seat.pose(chase);
  assert.ok(Math.abs(cam.fov - (55 + cockpit.speedFovScale * (camera.fovAtSpeed - camera.fov))) < 1e-6);
});

test('cockpit retirement keeps visible NPCs at both road edges and clears them outside the frustum', async () => {
  const { moveCar, seat } = await loadRig();
  const chase = new Chase(camera, wind);
  const scene = new Scene();
  const render = fleet(scene);
  seat.resize(32 / 9);
  chase.setFovOffset(15);
  for (const side of [-1, 1]) {
    const drive = Object.assign(rollingDrive(), {
      x: -side * lateralLimit, turn: side, lateralSpeed: side * handling.lateralSpeed,
      yaw: side * rad(handling.maxHeadingDeg + handling.oversteer.yawDeg),
      roll: side * rad(handling.rollDeg), pitch: rad(handling.pitchDeg),
      speed: handling.topSpeedKmh / 3.6,
    });
    moveCar(drive);
    chase.update(10, drive);
    seat.update(10, drive, 0, 0);
    seat.pose(chase);
    const cam = seat.camera;
    cam.updateWorldMatrix(true, false);
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // Hold relative distance constant. One isolated car exercises both the
    // passed-car cutoff and the receding-pack cutoff without generating forks.
    const run = new Traffic(Math.random, 'easy', { speed: 0 });
    for (const type of types) {
      for (const ahead of [-5, 700, -40, 1000]) {
        const car = { type, ahead, at: ahead, x: side * lateralLimit, closest: Infinity, paint: 0 };
        run.cars = [car];
        render(run.cars);
        const mesh = scene.children.find(group => group.visible);
        const visible = view.intersectsBox(new Box3().setFromObject(mesh));
        assert.equal(visible, ahead === -5 || ahead === 700);
        run.step(dt, drive, traffic.cruiseKmh / 3.6 * dt, dt, true);
        render(run.cars);
        assert.equal(mesh.visible, visible);
      }
    }
  }
});
