import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, MathUtils } from 'three';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { camera, cockpit, wind } from '../src/config.js';
import { HighSpeed } from '../src/highSpeed.js';
import { MotionBlur } from '../src/motionBlur.js';
import { rollingDrive } from '../src/path.js';
import { easeInSpeed, vibrationLevel } from '../src/speedCues.js';
import { Wind } from '../src/wind.js';

const dt = 1 / 120;
const tune = camera.highSpeed;
const rampAt300 = 0.5 ** 1.2;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);

test('only a continuous 1.5 seconds below 290 arms one upward crossing', () => {
  const fx = new HighSpeed();
  let count = 0;
  function drive(kmh, ticks = 1) {
    for (let i = 0; i < ticks; i++) if (fx.update(dt, kmh, tune, 1)) count++;
  }
  drive(301);
  drive(289, 179);
  drive(290);
  drive(289, 179);
  drive(300);
  assert.equal(count, 0);
  drive(289, 180);
  drive(295, 300);
  drive(300);
  drive(325, 120);
  assert.equal(count, 1);
  for (let i = 0; i < 240; i++) {
    drive(298);
    drive(302);
  }
  assert.equal(count, 1);
  assert.equal(fx.active, true);
  drive(280, 180);
  drive(299);
  drive(301);
  assert.equal(count, 2);
  fx.reset();
  drive(301);
  assert.equal(count, 2);
});

test('attack, temporary blur, stable pullback and overdrive scale independently of base blur', () => {
  const fx = new HighSpeed();
  const step = (seconds, kmh, scale = 1) => fx.update(seconds, kmh, tune, scale);
  step(1.5, 280);
  assert.equal(step(dt, 300), true);
  assert.equal(fx.overdrive, 0);
  assert.equal(fx.punch, 0);
  assert.equal(fx.blur, 1);
  step(tune.attack / 2, 300);
  close(fx.chaseFov, 1.25 + 7.5 * rampAt300);
  close(fx.cockpitFov, 6 * rampAt300 + 2 * MathUtils.smoothstep(tune.attack / 2, 0, tune.cockpitAttack));
  close(fx.blur, 1.09);
  step(tune.attack / 2, 300);
  assert.deepEqual([fx.chaseFov, fx.cockpitFov, fx.back, fx.blur], [2.5 + 7.5 * rampAt300, 2 + 6 * rampAt300, 0.75, 1.18]);
  step(tune.blurTime - tune.attack, 300);
  assert.equal(fx.blur, 1);
  assert.ok(fx.punch > 0 && fx.punch < 1);
  step(tune.duration - tune.blurTime, 300);
  assert.equal(fx.punch, 0);
  assert.ok(Math.abs(fx.back - 0.5) < 0.005);
  step(dt, 298);
  assert.equal(fx.active, true);
  step(dt, 297);
  assert.equal(fx.active, false);
  step(dt, 312.5);
  close(fx.overdrive, 0.5);
  step(10, 325);
  assert.deepEqual([fx.overdrive, fx.chaseFov, fx.cockpitFov, fx.blur, fx.back], [1, 10, 8, 1.25, 0.5]);
  step(dt, 325, 0.5);
  assert.deepEqual([fx.overdrive, fx.chaseFov, fx.blur, fx.back], [0.5, 5, 1.125, 0.25]);
  step(dt, 325, 0);
  assert.deepEqual([fx.overdrive, fx.chaseFov, fx.blur, fx.back], [0, 0, 1, 0]);
});

test('a debug replay moves both cameras without disarming a real punch, and both FOV limits include offsets', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const car = rollingDrive();
  const fx = chase.highSpeed;
  const pose = seconds => {
    const fired = fx.update(seconds, car.speed * 3.6, tune, 1);
    chase.update(seconds, car);
    seat.pose(chase);
    return fired;
  };
  pose(10);
  const base = [chase.camera.fov, seat.camera.fov, chase.camera.position.z];
  fx.replay = true;
  assert.equal(pose(dt), true);
  pose(tune.cockpitAttack);
  close(seat.camera.fov - base[1], 2);
  close(seat.camera.position.z, 0.055);
  close(MathUtils.radToDeg(seat.camera.rotation.x), tune.pitchUp);
  pose(tune.attack - tune.cockpitAttack);
  close(chase.camera.fov - base[0], 2.5);
  close(chase.camera.position.z - base[2], 0.75);
  car.speed = 325 / 3.6;
  assert.equal(pose(dt), true);
  for (const offset of [0, 15, 50]) {
    chase.setFovOffset(offset);
    assert.ok(chase.camera.fov <= camera.maxFov);
    for (let i = 0; i < 100; i++) {
      pose(dt);
      assert.ok(chase.camera.fov <= 98);
      assert.ok(seat.camera.fov <= 90);
    }
  }
  assert.equal(chase.camera.fov, camera.maxFov);
  assert.equal(seat.camera.fov, cockpit.maxFov);
});

test('base speed effects and both views continue changing between 300 and 325', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const car = rollingDrive();
  const blur = new MotionBlur();
  const streaks = new Wind(chase.camera, wind);
  function sample(kmh) {
    car.speed = kmh / 3.6;
    chase.phase = 0;
    chase.update(10, car);
    seat.pose(chase);
    blur.update(10, car, camera.blur);
    streaks.update(0, chase.windStrength, 0);
    return {
      chase: chase.camera.fov, cockpit: seat.camera.fov, blur: blur.strength,
      streaks: streaks.mesh.material.opacity, shake: Math.abs(chase.camera.position.x - chase.x),
    };
  }
  const start = sample(300), end = sample(325);
  for (const key in start) assert.ok(end[key] > start[key], key);
});

test('speed cues build independently of overdrive and clamp outside their ranges', () => {
  // Speed, cockpit streak strength, vignette opacity, base shake and fine shake.
  for (const [kmh, streaks, opacity, base, fine] of [
    [180, 0, 0, 0, 0],
    [200, 0, 0, 0.04, 0],
    [220, 0.0256, 0, 0.08, 0],
    [250, 0.16, 0.014693878, 0.198125, 0],
    [260, 0.2304, 0.026122449, 0.22, 0],
    [280, 0.4096, 0.058775510, 0.33, 0],
    [300, 0.64, 0.104489796, 0.48, 0.35],
    [325, 1, 0.18, 0.65, 1],
    [350, 1, 0.18, 0.65, 1],
  ]) {
    close(easeInSpeed(kmh, wind.cockpitStreaks), streaks);
    close(easeInSpeed(kmh, camera.vignette) * camera.vignette.opacity, opacity);
    close(vibrationLevel(kmh, wind.shakeCurve), base);
    close(vibrationLevel(kmh, wind.fineCurve), fine);
  }
});

test('cockpit shake stays mostly vertical and the shake setting controls both frequencies and roll', () => {
  const car = rollingDrive();
  for (const kmh of [250, 325]) {
    car.speed = kmh / 3.6;
    const chase = new Chase(camera, wind);
    const seat = new Cockpit({ ...cockpit }, new Group());
    let horizontal = 0, vertical = 0, roll = 0;
    for (let i = 0; i < 120; i++) {
      chase.update(dt, car);
      seat.pose(chase);
      const cam = seat.camera;
      horizontal += cam.position.x ** 2;
      vertical += cam.position.y ** 2;
      roll += cam.rotation.z ** 2;
    }
    assert.ok(horizontal > 0 && horizontal < vertical * 0.01);
    assert.ok(roll > 0 && Math.sqrt(roll / 120) < MathUtils.degToRad(0.05));
    seat.tune.shake = 0;
    seat.pose(chase);
    assert.equal(seat.camera.position.length(), 0);
    assert.equal(seat.camera.rotation.z, 0);
  }
});

test('fine vibration runs at 22 Hz even with overdrive off', () => {
  const car = Object.assign(rollingDrive(), { speed: 300 / 3.6 });
  const chase = new Chase(camera, { ...wind, shakeCurve: [[0, 0], [325, 0]] });
  for (let i = 1; i <= 120; i++) {
    chase.update(dt, car);
    const dy = chase.camera.position.y - camera.height - camera.rise * chase.speedFactor;
    close(dy, wind.shake * wind.fineAmplitude * 0.35 * Math.sin(2 * Math.PI * 22 * i * dt));
  }
});

test('cockpit triangles stay in the outer quarters and build even at zero overdrive', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const streaks = new Wind(chase.camera, wind);
  streaks.update(0, 1, 0);
  assert.equal(streaks.mesh.geometry.drawRange.count, 3 * wind.count);
  seat.resize(16 / 9);
  for (const side of [-1, 1]) {
    seat.look = side * cockpit.lookLimit;
    seat.pose(chase);
    streaks.update(10, 1, 0, seat.camera);
    const count = streaks.mesh.geometry.drawRange.count;
    assert.equal(count, 3 * Math.round(1.6 * wind.count));
    const halfWidth = Math.tan(MathUtils.degToRad(seat.camera.fov / 2)) * seat.camera.aspect;
    for (let i = 0; i < count; i++) assert.ok(Math.abs(streaks.positions.getX(i) / halfWidth) >= 0.5 - 1e-6);
  }
  const strength = easeInSpeed(250, wind.cockpitStreaks);
  streaks.update(10, strength, 0, seat.camera);
  assert.equal(streaks.mesh.visible, true);
  close(streaks.mesh.material.opacity, wind.opacity * 0.16);
  const count = streaks.mesh.geometry.drawRange.count;
  streaks.update(10, strength, 1, seat.camera);
  assert.equal(streaks.mesh.geometry.drawRange.count, count);
  close(streaks.mesh.material.opacity, wind.opacity * 0.16);
  streaks.update(10, 0, 1, seat.camera);
  assert.equal(streaks.mesh.visible, false);
});

test('steady lenses widen through 325 before adding overdrive, even with the punch disabled', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const car = rollingDrive();
  function hold(kmh, scale = 0) {
    car.speed = kmh / 3.6;
    chase.highSpeed.update(10, kmh, tune, scale);
    chase.update(10, car);
    seat.pose(chase);
    return [chase.camera.fov, seat.camera.fov];
  }
  const low = hold(250), mid = hold(300), high = hold(325);
  const full = hold(325, 1);
  for (const [i, minimum] of [4, 3].entries()) {
    assert.ok(mid[i] - low[i] >= minimum);
    assert.ok(high[i] - mid[i] >= minimum);
    close(high[i], [88, 82][i]);
    close(full[i], [98, 90][i]);
  }
  let previous = low;
  for (let kmh = 251; kmh <= 325; kmh++) {
    const next = hold(kmh);
    assert.ok(next.every((angle, i) => angle > previous[i]));
    previous = next;
  }
});

test('peak angle holds above 300 and releases with speed between 300 and 290', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const car = rollingDrive();
  let filtered = 0;
  function step(seconds, kmh) {
    car.speed = kmh / 3.6;
    const fx = chase.highSpeed;
    fx.update(seconds, kmh, tune);
    chase.update(seconds, car);
    seat.pose(chase);
    filtered += (kmh - filtered) * (1 - Math.exp(-seconds / 0.35));
    const steady = [55 + 33 * (filtered / 325) ** 2.2, 65 + 17 * (filtered / 325) ** 2.45];
    for (const [i, view] of [chase.camera, seat.camera].entries()) {
      assert.ok(view.fov >= steady[i] - 1e-8);
      assert.ok(view.fov <= [98, 90][i]);
      if (fx.age >= tune.attack) {
        const held = car.brake || kmh >= 300 ? [2.5, 2][i] * MathUtils.smoothstep(kmh, 290, 300) : 0;
        close(view.fov, steady[i] + held + [7.5, 6][i] * MathUtils.clamp((kmh - 275) / 50, 0, 1) ** 1.2);
      }
    }
  }
  step(10, 275);
  step(1, 285);
  step(1, 299);
  step(dt, 300);
  step(tune.cockpitAttack, 300);
  const checkEye = () => {
    close(seat.camera.position.z, 0.055);
    close(MathUtils.radToDeg(seat.camera.rotation.x), 0.9);
  };
  checkEye();
  step(tune.attack - tune.cockpitAttack, 300);
  for (let i = 0; i < 600; i++) step(dt, 300);
  checkEye();
  close(chase.highSpeed.chaseFov, 2.5 + 7.5 * rampAt300);
  close(chase.highSpeed.cockpitFov, 2 + 6 * rampAt300);
  for (let i = 0; i < 240; i++) step(dt, Math.min(325, 300 + i / 6));
  step(10, 325);
  close(chase.camera.fov, 98);
  close(seat.camera.fov, 90);
  checkEye();
  car.brake = 1;
  for (let i = 0; i < 360; i++) step(dt, 325 - i / 5);
});

test('both lenses widen progressively through a continuous 300 km/h crossing', () => {
  const fx = new HighSpeed();
  fx.update(2, 270, tune);
  for (let i = 1; i <= 11 * 120; i++) {
    const previous = [fx.chaseFov, fx.cockpitFov];
    const kmh = 270 + 5 * i * dt;
    fx.update(dt, kmh, tune);
    for (const [j, angle] of [fx.chaseFov, fx.cockpitFov].entries()) {
      assert.ok(angle >= previous[j]);
      assert.ok(angle - previous[j] < 0.08, `abrupt change at ${kmh} km/h`);
    }
  }
  close(fx.chaseFov, 10);
  close(fx.cockpitFov, 8);
});
