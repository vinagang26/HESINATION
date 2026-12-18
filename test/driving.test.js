import assert from 'node:assert/strict';
import test from 'node:test';
import { handling, sound } from '../src/config.js';
import { DriveSound } from '../src/sound.js';
import { Drive, upshiftRpm } from '../src/drive.js';
import { lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';

const dt = 1 / 120;
const manual = { manual: true };
const gas = { gas: true };
const { redlineKmh, redlineRpm, idleRpm } = handling.gearbox;

const shiftTicks = Math.ceil(handling.gearbox.shiftTime / dt);
function advance(car, ticks) {
  for (let i = 0; i < ticks; i++) car.step(dt, gas, manual);
}

test('shift tick follows the first equal wheel thrust or the current redline', () => {
  const g = handling.gearbox;
  for (let gear = 1; gear < g.redlineKmh.length; gear++) {
    assert.equal(upshiftRpm(gear, g), g.redlineRpm);
  }
  assert.equal(upshiftRpm(g.redlineKmh.length, g), null);

  // Bring the ratios closer and check the tick against actual acceleration.
  const gearbox = { ...g, redlineKmh: [100, 108, 115], fullPull: .85 };
  for (const gear of [1, 2]) {
    const tick = upshiftRpm(gear, gearbox);
    assert.ok(tick < g.redlineRpm);
    function speedAfterStep(rpm, selected) {
      const car = new Drive({ ...handling, gearbox }, lateralLimit);
      car.speed = gearbox.redlineKmh[gear - 1] / 3.6 * (rpm / g.redlineRpm);
      car.gear = selected;
      car.throttle = 1;
      car.step(dt, gas, manual);
      return car.speed;
    }
    assert.ok(speedAfterStep(tick - 1, gear) > speedAfterStep(tick - 1, gear + 1));
    assert.equal(speedAfterStep(tick, gear), speedAfterStep(tick, gear + 1));
  }
});

test('manual pulses ignition at each limiter and reaches 325 in seventh', () => {
  const car = new Drive(handling, lateralLimit);
  car.shift(-1);
  assert.equal(car.gear, 1);
  assert.equal(car.rpm, idleRpm);
  for (let gear = 1; gear <= 7; gear++) {
    const cap = Math.min(325, redlineKmh[gear - 1]) / 3.6;
    for (let i = 0; i < 30 * 120 && car.speed < cap; i++) car.step(dt, gas, manual);
    assert.equal(car.speed, cap);
    assert.equal(car.gear, gear);
    if (gear < 7) assert.equal(car.rpm, redlineRpm);
    let cuts = 0;
    for (let i = 0; i < 120; i++) {
      const previous = car.ignitionCut;
      car.step(dt, gas, manual);
      if (car.ignitionCut && !previous) cuts++;
      assert.ok(car.speed <= cap && car.speed > cap - .2);
      if (car.ignitionCut) assert.ok(car.speed < cap);
    }
    assert.ok(cuts >= 2);
    car.shift(1);
    advance(car, shiftTicks);
    assert.ok(car.rpm < redlineRpm);
  }
  assert.equal(car.gear, 7);
  car.step(dt, { gas: true, brake: true }, manual);
  assert.ok(car.speed < 325 / 3.6);
});

test('rolling start, safe downshifts, gear-dependent pull and return to auto', () => {
  const fifth = rollingDrive(), sixth = rollingDrive();
  assert.equal(fifth.gear, 5);
  assert.equal(Math.round(fifth.rpm), 6400);
  assert.equal(fifth.shift(-1), 'grind');
  assert.equal(fifth.pendingGear, 0);
  assert.equal(fifth.gear, 5);
  sixth.shift(1);
  advance(sixth, shiftTicks);
  advance(fifth, shiftTicks);
  assert.ok(sixth.rpm < fifth.rpm);
  for (let i = 0; i < 120; i++) {
    fifth.step(dt, gas, manual);
    sixth.step(dt, gas, manual);
  }
  assert.ok(fifth.speed > sixth.speed);
  sixth.shift(-1);
  advance(sixth, shiftTicks);
  assert.equal(sixth.gear, 5);
  for (let i = 0; i < 600; i++) fifth.step(dt, { brake: true }, manual);
  assert.equal(fifth.gear, 5);
  fifth.step(dt, {});
  assert.equal(fifth.gear, 1);
});

test('shift cuts power, kicks under load, and punishes an early input without skipping a gear', () => {
  for (const early of [false, true]) {
    const car = rollingDrive();
    car.throttle = 1;
    const start = car.speed;
    car.shift(1);
    advance(car, 10);
    if (early) assert.equal(car.shift(1), 'grind');
    const delay = early ? handling.gearbox.grindDelay : 0;
    advance(car, Math.ceil((handling.gearbox.shiftTime + delay) / dt) - 11);
    assert.equal(car.gear, 5);
    assert.ok(car.speed < start);
    const normal = Object.assign(rollingDrive(), { speed: car.speed, throttle: 1, gear: 6 });
    advance(normal, 1);
    advance(car, 1);
    assert.equal(car.gear, 6);
    assert.ok(car.engaged && car.speed > normal.speed);
    advance(car, 1);
    assert.ok(!car.engaged);
    advance(car, 20);
    assert.equal(car.kickRemaining, 0);
    car.shift(-1);
    car.step(dt, gas);
    assert.equal(car.pendingGear, 0);
    assert.equal(car.ignitionCut, false);
  }
});

test('manual pitch tracks RPM through upshift, blip and limiter, with one clunk per engagement', () => {
  const param = () => ({ setTargetAtTime(value) { this.value = value; } });
  const events = [];
  const audio = Object.assign(Object.create(DriveSound.prototype), {
    tune: sound, ctx: { currentTime: 0 }, gearNoise: kind => events.push(kind),
    note: { frequency: param() }, rumble: { frequency: param() }, tone: { frequency: param() },
    lowpass: { frequency: param() }, engine: { gain: param() }, air: { gain: param() },
  });
  const car = rollingDrive();
  function tick() {
    car.step(dt, gas, manual);
    audio.update(dt, car);
    assert.ok(Math.abs(audio.note.frequency.value * 60 - car.rpm) < 1e-8);
    return car.rpm;
  }
  car.shift(1);
  for (let i = 0; i < shiftTicks; i++) tick();
  const up = car.rpm;
  assert.ok(up < 6400);
  car.shift(-1);
  const peak = Math.max(...Array.from({ length: shiftTicks }, tick));
  assert.ok(peak > car.rpm && car.rpm > up);
  assert.deepEqual(events, ['clunk', 'clunk']);
  car.speed = redlineKmh[4] / 3.6;
  tick();
  const cut = audio.engine.gain.value;
  assert.ok(car.ignitionCut);
  for (let i = 0; i < 6; i++) tick();
  assert.ok(audio.engine.gain.value > 5 * cut);
});

test('short taps at top speed and slow turns stay identical with assists off', () => {
  for (const kmh of [130, 325]) {
    const on = rollingDrive(), off = rollingDrive();
    on.speed = off.speed = kmh / 3.6;
    for (let i = 0; i < 240; i++) {
      const input = { right: kmh === 130 || i % 60 < 20, left: i % 60 >= 30 && i % 60 < 50 };
      on.step(dt, input);
      off.step(dt, input, { assists: false });
      assert.equal(off.slip, 0);
      assert.equal(off.x, on.x);
      assert.equal(off.yaw, on.yaw);
    }
  }
});

test('hard turns break rear grip in either transmission and countersteer catches the slide', () => {
  for (const manual of [false, true]) {
    for (const right of [false, true]) {
      const car = rollingDrive(), stable = rollingDrive();
      const options = { manual, assists: false };
      const turn = { gas: true, right, left: !right };
      for (let i = 0; i < 66; i++) {
        car.step(dt, turn, options);
        stable.step(dt, turn, { manual });
      }
      const sign = right ? 1 : -1;
      assert.ok(sign * (car.yaw - stable.yaw) > 0.05);
      assert.ok(sign * (car.x - stable.x) > 0.05);
      assert.equal(car.speed, stable.speed);
      const released = Object.assign(rollingDrive(), car);
      for (let i = 0; i < 60; i++) {
        car.step(dt, { gas: true, left: right && i < 24, right: !right && i < 24 }, options);
        released.step(dt, gas, options);
      }
      assert.ok(Math.abs(car.yaw) < Math.abs(released.yaw) * 0.2);
      assert.ok(sign * (released.x - car.x) > 0.1);
      released.step(dt, gas, { manual });
      assert.equal(released.slip, 0);
    }
  }
});
