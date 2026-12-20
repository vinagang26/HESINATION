import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectionalLight, Group, MathUtils, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { camera, cockpit, wind } from '../src/config.js';
import { blurWorld, MotionBlur } from '../src/motionBlur.js';
import { rollingDrive } from '../src/path.js';

const dt = 1 / 120;

test('both views lean inward, scale together and ease back without changing FOV or aim', () => {
  // Isolate steering lean from the independent vibration roll.
  const chase = new Chase(camera, { ...wind, shake: 0 });
  const seat = new Cockpit(cockpit, new Group());
  const drive = Object.assign(rollingDrive(), { turn: 1, speed: 0 });
  const step = () => {
    chase.update(dt, drive);
    seat.update(dt, drive, 0, 0);
    seat.pose(chase);
  };
  step();
  assert.equal(chase.roll, 0);
  drive.speed = 200 / 3.6;
  step();
  assert.ok(chase.roll < 0 && chase.roll > -0.1);
  for (let i = 0; i < 300; i++) step();
  const views = [chase.camera, seat.camera];
  const pose = () => views.map(cam => [cam.fov, cam.rotation.x, cam.rotation.y]);
  const aim = pose();
  for (const scale of [0, 1, 1.5]) {
    chase.setRollScale(scale);
    seat.pose(chase);
    assert.deepEqual(pose(), aim);
    for (const [i, degrees] of [3, 2.5].entries()) {
      assert.ok(Math.abs(MathUtils.radToDeg(views[i].rotation.z) + degrees * scale) < 1e-5);
    }
  }
  drive.turn = 0;
  step();
  assert.ok(chase.roll > -1 && chase.roll < -0.9);
  for (let i = 0; i < 300; i++) step();
  assert.ok(Math.abs(chase.roll) < 1e-5);
  drive.turn = -1;
  step();
  assert.ok(views.every(cam => cam.rotation.z > 0));
  chase.reset();
  assert.equal(chase.roll, 0);
});

test('blur builds with speed and a fresh throttle press adds a temporary boost', () => {
  const blur = new MotionBlur();
  const drive = { speed: 120 / 3.6, throttle: 0 };
  const step = () => blur.update(dt, drive, camera.blur);
  step();
  assert.equal(blur.strength, 0);
  drive.speed = 325 / 3.6;
  step();
  assert.ok(blur.strength > 0 && blur.strength < 0.1);
  for (let i = 0; i < 300; i++) step();
  assert.ok(Math.abs(blur.strength - 1) < 1e-5);
  drive.throttle = 1;
  for (let i = 0; i < 20; i++) step();
  assert.ok(blur.strength > 1 && blur.strength < 1 + camera.blur.throttleBoost);
  for (let i = 0; i < 600; i++) step();
  assert.ok(Math.abs(blur.strength - 1) < 1e-5);
});

test('reprojection uses road travel across a wrap, a moving eye and the last rendered pose', () => {
  const scene = new Scene(), eye = new Group(), view = new PerspectiveCamera(65, 2, 0.05, 650);
  const sun = new DirectionalLight(), car = new Mesh(), rail = new Mesh();
  scene.add(sun, eye, car);
  eye.add(view);
  const world = blurWorld(scene, view);
  world.add(rail);
  const draws = [];
  const renderer = {
    info: { autoReset: true }, shadowMap: { autoUpdate: true }, autoClear: true,
    getDrawingBufferSize: size => size.set(1920, 960),
    setRenderTarget() {},
    render(object, cam) {
      object.updateMatrixWorld();
      if (object === scene) {
        draws.push([car, rail, sun].map(o => cam.layers.test(o.layers)));
      } else draws.push('fullscreen');
    },
  };
  const blur = new MotionBlur();
  const render = distance => blur.render(renderer, scene, view, distance, camera.blur, 100, true);
  render(9);
  assert.equal(blur.pass, undefined);
  const previous = new Vector3(2, 1, -10).project(view);
  eye.position.x = 0.3;
  eye.rotation.y = -0.1;
  for (let i = 0; i < 4; i++) blur.update(dt, { speed: 60, throttle: 0 }, camera.blur);
  render(11);
  assert.deepEqual(draws, [[true, true, true], [false, true, true], 'fullscreen', [true, false, true]]);
  assert.ok(sun.shadow.camera.layers.test(car.layers) && sun.shadow.camera.layers.test(rail.layers));
  const u = blur.pass.uniforms;
  assert.deepEqual(u.radii.value.toArray(), [0.24, 0.88]);
  assert.deepEqual(u.trafficHeights.value.toArray(), [0.25, 6]);
  assert.equal(u.trafficHalfWidth.value, 8.7);
  assert.equal(u.trafficStrength.value, 0.30);
  assert.equal(u.samples.value, 16);
  assert.equal(u.maxPixels.value, 128);
  const point = new Vector3(2, 1, -8).project(view).applyMatrix4(u.clipToWorld.value);
  assert.ok(point.applyMatrix4(u.worldToPrevious.value).distanceTo(previous) < 1e-10);
  const matrix = u.worldToPrevious.value.clone();
  render(11);
  assert.ok(matrix.equals(u.worldToPrevious.value));
  blur.reset();
  render(0);
  assert.deepEqual(draws.at(-1), [true, true, true]);
  renderer.getDrawingBufferSize = size => size.set(1920, 1080);
  render(1);
  const draw = (level, boost) => {
    blur.update(1 / 60, { speed: 325 / 3.6, throttle: 0 }, camera.blur);
    blur.render(renderer, scene, view, 2, camera.blur, level, false, boost);
  };
  draw(100, 1);
  assert.equal(u.maxPixels.value, 144);
  draw(60, 1.25);
  assert.equal(u.maxPixels.value, 108);
  assert.ok(Math.abs(u.exposure.value - camera.blur.chase * 0.75 * blur.strength) < 1e-8);
  const before = draws.length;
  draw(0, 1.4);
  assert.deepEqual(draws.slice(before), [[true, true, true]]);
  assert.equal(blur.pass, undefined);
});
