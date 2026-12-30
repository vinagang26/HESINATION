import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { FreeLook } from '../src/camera/freeLook.js';
import { Chase } from '../src/chase.js';
import { RearView } from '../src/camera/rearView.js';
import { camera, freeLook, police, wind, traffic, flowKmh } from '../src/config.js';
import { lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { Traffic, rearFadeStart } from '../src/traffic.js';
import { keyboard } from '../src/input.js';
import { copModel } from '../src/police/copModel.js';
import { CopAI } from '../src/police/copAI.js';

test('chase snaps to discrete views, uses the last shoulder and returns on release', () => {
  const look = new FreeLook(freeLook);
  assert.equal(look.key('ArrowUp', true), false);
  look.key('ArrowDown', true);
  look.update(0.1);
  assert.ok(look.angle > 90 && look.angle < 180);
  look.update(0.1);
  assert.equal(look.angle, 180);
  look.key('ArrowLeft', true);
  look.update(0.1);
  assert.ok(look.angle < -135);
  look.update(0.1);
  assert.equal(look.angle, -135);
  look.key('ArrowDown', false);
  look.update(0.2);
  assert.equal(look.angle, -90);
  look.update(1);
  assert.equal(look.angle, -90);
  look.clear();
  look.update(0.1);
  assert.ok(look.angle > -45 && look.angle < 0);
  look.update(0.1);
  assert.equal(look.angle, 0);
  look.key('ArrowDown', true);
  look.update(0.2);
  assert.equal(look.angle, -180);
  look.reset();
  look.key('ArrowRight', true);
  look.update(0.2);
  assert.equal(look.angle, 90);
});

test('cockpit pauses at 45 degrees then turns to the window after 350 ms', () => {
  const look = new FreeLook(freeLook);
  look.key('ArrowRight', true);
  look.update(0.2, true);
  assert.equal(look.angle, 45);
  look.update(0.15, true);
  assert.equal(look.angle, 45);
  look.update(0.1, true);
  assert.ok(Math.abs(look.angle - 67.5) < 1e-8);
  look.update(0.1, true);
  assert.equal(look.angle, 90);
  look.key('ArrowRight', false);
  look.update(0.2, true);
  assert.equal(look.angle, 0);
  look.key('ArrowDown', true);
  look.update(1 / 120, true);
  assert.equal(look.down, true);
  assert.equal(look.angle, 0);
  look.key('ArrowDown', false);
  look.update(1 / 120, true);
  assert.equal(look.angle, 0);
});

test('changing sides and re-pressing restart the cockpit hold timer', () => {
  const look = new FreeLook({ ...freeLook, headDeg: 30, sideDeg: 80, holdToSide: 0.4,
    snapTime: 0.1, returnTime: 0.3 });
  look.key('ArrowRight', true);
  look.update(0.38, true);
  look.key('ArrowRight', false);
  look.key('ArrowRight', true);
  look.update(0.3, true);
  assert.equal(look.angle, 30);
  look.key('ArrowLeft', true);
  look.update(0.3, true);
  assert.equal(look.angle, -30);
  look.key('ArrowRight', false); // The active left hold continues.
  look.update(0.2, true);
  assert.equal(look.angle, -80);
  look.clear();
  look.update(0.2, true);
  assert.ok(look.angle < 0);
  look.update(0.1, true);
  assert.equal(look.angle, 0);
});

test('snap, staged hold and return are independent of frame rate', () => {
  function sample(hz, inside) {
    const look = new FreeLook(freeLook);
    const trace = [];
    for (const held of [true, false]) {
      look.key('ArrowRight', held);
      for (let i = 1; i <= hz; i++) {
        look.update(1 / hz, inside);
        if (!(i % (hz / 10))) trace.push(look.angle.toFixed(7));
      }
      assert.equal(look.angle, held ? 90 : 0);
    }
    return trace;
  }
  for (const inside of [true, false]) assert.deepEqual(sample(10, inside), sample(120, inside));
});

test('rear mount fits the car and uses an independent lens and height', () => {
  const drive = Object.assign(rollingDrive(), { x: 0 });
  const chase = new Chase(camera, { ...wind, shake: 0 });
  chase.resize(16 / 9);
  chase.setFovOffset(-10);
  for (const angle of [180, -180]) {
    chase.update(1, drive, [], angle);
    const cam = chase.camera;
    assert.equal(cam.fov, freeLook.rearFov);
    assert.equal(cam.position.z, -freeLook.rearDistance);
    assert.equal(cam.position.y, freeLook.rearHeight);
    cam.updateMatrixWorld();
    for (const x of [-1.1, 1.1]) for (const y of [0, 1.5]) for (const z of [-2.5, 2.5]) {
      assert.ok(new Vector3(x, y, z).project(cam).toArray().every(n => Math.abs(n) < 1));
    }
  }
});

test('orbit clears rail posts, preserves the forward and side lens and roll, and restores the unmodified mount', () => {
  const drive = Object.assign(rollingDrive(), { x: lateralLimit, turn: 1 });
  const base = new Chase(camera, wind), chase = new Chase(camera, wind);
  for (let a = -180; a <= 180; a++) {
    base.update(1 / 120, drive);
    chase.update(1 / 120, drive, [], a);
    const cam = chase.camera;
    assert.ok(cam.position.y > 1.2 + cam.near);
    if (Math.abs(a) <= 90) assert.equal(cam.fov, base.camera.fov);
    assert.equal(cam.rotation.z, base.camera.rotation.z);
    if (!a) {
      assert.deepEqual(cam.position, base.camera.position);
      assert.deepEqual(cam.quaternion.toArray(), base.camera.quaternion.toArray());
    }
    if (Math.abs(a) === 90 || Math.abs(a) === 135) {
      assert.equal(Math.sign(cam.position.x - drive.x), -Math.sign(a));
      assert.equal(Math.sign(cam.getWorldDirection(new Vector3()).x), Math.sign(a));
    }
  }
});

test('both reversed cameras cover the pursuit and retain traffic through the fade', () => {
  const drive = Object.assign(rollingDrive(), { x: 0 });
  const chase = new Chase(camera, wind);
  const rear = new RearView(new Group());
  const gap = Math.max(...Object.values(police.levels).map(l => l.startGapM));
  assert.equal(rearFadeStart(), gap + freeLook.rearMargin);
  for (const inside of [false, true]) {
    const run = new Traffic(Math.random, 'flatOut', { speed: 0 });
    const cop = new CopAI(drive, run.scoring);
    const cars = [rearFadeStart() + freeLook.fadeDistance + 1, rearFadeStart() + 1, cop.z]
      .map(z => ({ type: traffic.vehicles.sedan, x: 3, at: -z, ahead: -z, passed: true }));
    run.cars = [...cars];
    run.step(1 / 120, drive, flowKmh(traffic.sections.flatOut) / 3.6 / 120, 1 / 120, inside);
    assert.deepEqual(run.cars, cars.slice(1));
    chase.update(0, drive, [], 180);
    const cam = inside ? rear.pose(16 / 9) : chase.camera;
    cam.updateWorldMatrix(true, false);
    for (const point of [new Vector3(cop.x, 1.5, cop.z), new Vector3(3, 1, rearFadeStart())]) {
      assert.ok(point.project(cam).toArray().every(n => Math.abs(n) < 1));
    }
  }
});

test('pause, editors and end screens do not consume arrows or latch a turn', t => {
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const look = new FreeLook(freeLook);
  let paused = true, ended = false;
  const input = keyboard(() => paused, look, () => ended);
  const press = code => window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code }));
  assert.ok(press('ArrowLeft'));
  paused = false;
  ended = true;
  assert.ok(press('ArrowLeft'));
  ended = false;
  window.closest = () => true;
  assert.ok(press('ArrowLeft'));
  assert.equal(look.left, false);
  window.closest = () => false;
  press('KeyW');
  assert.ok(!press('ArrowRight'));
  assert.ok(input.state.gas && look.right);
  input.clear();
  assert.ok(!look.right);
});

test('civilian proximity cannot hide or fade the cruiser, even in rear view', () => {
  const scene = new Scene();
  const move = copModel(scene);
  const cop = Object.freeze({ x: 0, z: 75, visible: true });
  const car = { x: 0, ahead: -68, type: traffic.vehicles.sedan };
  move(cop, 0, [car]);
  const material = scene.children[0].children[0].material;
  assert.equal(material.opacity, 1);
  move({ ...cop, z: -10 }, 0);
  assert.equal(scene.children[0].position.z, -10);
  assert.equal(material.opacity, 1);
});
