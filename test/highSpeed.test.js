import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, MathUtils } from 'three';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { camera, cockpit, sound, wind } from '../src/config.js';
import { HighSpeed } from '../src/highSpeed.js';
import { MotionBlur } from '../src/motionBlur.js';
import { rollingDrive } from '../src/path.js';
import { easeInSpeed, vibrationLevel } from '../src/speedCues.js';
import { Wind } from '../src/wind.js';

const dt = 1 / 120;
const tune = camera.highSpeed;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);

test('settled offsets follow speed and slider strength in both directions', () => {
  const fx = new HighSpeed();
  assert.equal(sound.thump.enabled, false);
  for (const scale of [1, 0.5, 0]) {
    for (const [kmh, ramp, knee, drive] of [
      [280, 0.1 ** 1.2, 0, 0],
      [300, 0.5 ** 1.2, MathUtils.smoothstep(300, 290, 318), 0],
      [325, 1, 1, 1],
      [300, 0.5 ** 1.2, MathUtils.smoothstep(300, 290, 318), 0],
      [280, 0.1 ** 1.2, 0, 0],
    ]) {
      fx.update(12, kmh, tune, scale);
      close(fx.chaseFov, scale * (7.5 * ramp + 2.5 * knee));
      close(fx.cockpitFov, scale * (6 * ramp + 2 * knee));
      close(fx.back, scale * (0.7 * knee + 0.5 * drive));
      close(fx.eyeBack, scale * 0.02 * knee);
      close(fx.pitchUp, scale * 0.3 * knee);
      close(fx.blur, 1 + scale * (0.2 * knee + 0.25 * drive));
      close(fx.overdrive, scale * drive);
    }
  }
});

test('positive acceleration builds and decays with a 0.4 s time constant', () => {
  for (const kmh of [150, 225, 280, 300, 325]) {
    for (const scale of [0, 0.5, 1]) {
      const fx = new HighSpeed();
      fx.update(15, kmh, tune, scale);
      const base = { ...fx };
      function check(acceleration, fraction, seconds) {
        fx.update(seconds, kmh, tune, scale, acceleration);
        const pull = fraction * scale * MathUtils.smoothstep(kmh, 150, 300);
        close(fx.chaseFov - base.chaseFov, 1.5 * pull);
        close(fx.cockpitFov - base.cockpitFov, 0.75 * pull);
        close(fx.back - base.back, 0.2 * pull);
        close(fx.eyeBack - base.eyeBack, 0.1 * pull);
        close(fx.pitchUp, base.pitchUp);
        close(fx.blur, base.blur);
        close(fx.overdrive, base.overdrive);
      }
      check(-5, 0, 1);
      check(tune.fullAccel, 1 - Math.exp(-1), 0.4);
      check(2 * tune.fullAccel, 1, 12);
      check(0, Math.exp(-1), 0.4);
      check(0, 0, 12);
    }
  }
});

const limits = { ...tune.rates, chaseFov: tune.rates.fov, cockpitFov: tune.rates.fov, pitchUp: tune.rates.pitch };
function checkRates(fx, previous, seconds, fraction = 1) {
  for (const key of ['chaseFov', 'cockpitFov', 'back', 'eyeBack', 'pitchUp', 'blur', 'overdrive']) {
    assert.ok(Math.abs(fx[key] - previous[key]) <= limits[key] * seconds * fraction + 1e-10, key);
  }
}

test('speed follows the lens filter and combined offsets respect per-second limits', () => {
  const fx = new HighSpeed();
  fx.update(0.35, 325, tune);
  close(fx.speed, 325 * (1 - Math.exp(-1)));
  for (const seconds of [dt, 1 / 60, 1 / 30]) {
    for (const [kmh, scale, accel] of [[325, 1, 5], [325, 0, 0], [325, 1, 5], [0, 1, -10]]) {
      for (let i = 0; i < 4 / seconds; i++) {
        const previous = { ...fx };
        fx.update(seconds, kmh, tune, scale, accel);
        checkRates(fx, previous, seconds);
      }
    }
  }
});

test('hovering between 298 and 302 has no jumps or lingering offsets', () => {
  const fx = new HighSpeed();
  fx.update(12, 300, tune);
  const settled = { ...fx };
  let last = 300;
  for (let i = 1; i <= 1440; i++) {
    const kmh = 300 + 2 * Math.sin(Math.PI * i * dt);
    const previous = { ...fx };
    fx.update(dt, kmh, tune, 1, (kmh - last) / (3.6 * dt));
    checkRates(fx, previous, dt, 0.9);
    last = kmh;
  }
  fx.update(12, 300, tune);
  checkRates(fx, settled, dt, 0);
});

test('cockpit pose follows the knee and both FOV limits include offsets', () => {
  const chase = new Chase(camera, wind);
  const seat = new Cockpit(cockpit, new Group());
  const car = rollingDrive();
  car.speed = 325 / 3.6;
  const pose = seconds => {
    chase.highSpeed.update(seconds, 325, tune);
    chase.update(seconds, car);
    seat.pose(chase);
  };
  pose(12);
  close(seat.camera.position.z, 0.02);
  close(MathUtils.radToDeg(seat.camera.rotation.x), 0.3);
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

test('steady lenses widen through 325 before adding overdrive, with high-speed effects disabled', () => {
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
