import assert from 'node:assert/strict';
import test from 'node:test';
import { handling, sound } from '../src/config.js';
import { DriveSound } from '../src/sound.js';
import { Drive, upshiftRpm } from '../src/drive.js';
import { lateralLimit } from '../src/highway.js';
import { isActionPress } from '../src/input.js';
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

test('manual tapers smoothly to each limiter and reaches 325 in seventh', () => {
  const car = new Drive(handling, lateralLimit);
  car.shift(-1);
  assert.equal(car.gear, 1);
  assert.equal(car.rpm, idleRpm);
  for (let gear = 1; gear <= 7; gear++) {
    const cap = Math.min(325, redlineKmh[gear - 1]) / 3.6;
    let previousGain = Infinity, taperSteps = 0;
    for (let i = 0; i < 30 * 120 && car.speed < cap; i++) {
      const before = car.speed;
      car.step(dt, gas, manual);
      if ((cap - before) * 3.6 <= handling.gearbox.limiterBandKmh) {
        const gain = car.speed - before;
        assert.ok(gain > 0 && gain < previousGain);
        previousGain = gain;
        taperSteps++;
      }
    }
    assert.ok(taperSteps >= 5);
    assert.equal(car.speed, cap);
    assert.equal(car.gear, gear);
    if (gear < 7) assert.equal(car.rpm, redlineRpm);
    for (let i = 0; i < 120; i++) {
      const pitch = car.pitch;
      car.step(dt, gas, manual);
      assert.equal(car.limiting, gear < redlineKmh.length);
      assert.equal(car.speed, cap);
      assert.ok(car.pitch >= 0 && car.pitch <= pitch);
    }
    car.shift(1);
    advance(car, shiftTicks);
    assert.ok(car.rpm < redlineRpm);
  }
  assert.equal(car.gear, 7);
  car.step(dt, { gas: true, brake: true }, manual);
  assert.ok(car.speed < 325 / 3.6);
});

test('full throttle from the rolling start through ten seconds at top speed', () => {
  for (const manual of [true, false]) {
    const car = rollingDrive();
    const cap = handling.topSpeedKmh / 3.6;
    let ticks = 0;
    while (car.speed < cap && ticks < 60 / dt) {
      if (manual && !car.pendingGear && car.upshiftRpm !== null && car.rpm >= car.upshiftRpm) {
        assert.equal(car.shift(1), undefined);
      }
      car.step(dt, gas, { manual });
      ticks++;
    }
    // Recorded before separating the speed cap from the rev limiter.
    assert.equal(ticks, manual ? 3290 : 2503);
    assert.equal(car.gear, redlineKmh.length);
    const rpm = car.rpm;
    assert.ok(rpm < redlineRpm && rpm >= handling.gearbox.fullPull * redlineRpm);
    for (let i = 0; i < 10 / dt; i++) {
      car.step(dt, gas, { manual });
      assert.equal(car.speed, cap);
      assert.equal(car.rpm, rpm);
      assert.equal(car.limiting, false); // HUD flash
      assert.equal(car.ignitionCut, false);
      assert.equal(car.cutStarted, false);
      assert.equal(car.grindRemaining, 0);
    }
  }
});

test('upshift is silent entering seventh, in seventh and during a downshift from seventh', () => {
  const car = rollingDrive();
  car.gear = redlineKmh.length - 1;
  car.shift(1);
  for (const target of [redlineKmh.length, 0, redlineKmh.length - 1]) {
    assert.equal(car.shift(1), undefined);
    assert.equal(car.pendingGear, target);
    assert.equal(car.grindRemaining, 0);
    if (target === 0) car.shift(-1);
    else advance(car, shiftTicks);
  }
});

test('both shift keys accept fresh presses and ignore held-key repeats', () => {
  for (const code of ['KeyE', 'KeyQ']) {
    assert.equal(isActionPress({ code, repeat: false }), true);
    assert.equal(isActionPress({ code, repeat: true }), false);
  }
});

test('three seconds on the limiter costs distance and speed against shifting on time', t => {
  for (let gear = 1; gear < redlineKmh.length; gear++) {
    const launch = () => Object.assign(rollingDrive(), {
      gear, speed: redlineKmh[gear - 1] / 3.6, throttle: 1,
    });
    const late = launch(), timely = launch();
    assert.equal(timely.redlineRpm, redlineRpm);
    assert.equal(timely.rpm, timely.upshiftRpm);
    for (let i = 0; i < 3 / dt; i++) {
      if (!timely.pendingGear && timely.upshiftRpm && timely.rpm >= timely.upshiftRpm) timely.shift(1);
      timely.step(dt, gas, manual);
      late.step(dt, gas, manual);
      assert.equal(late.speed, redlineKmh[gear - 1] / 3.6);
    }
    const metres = timely.distance - late.distance;
    const kmh = (timely.speed - late.speed) * 3.6;
    t.diagnostic('Gear ' + gear + ': +' + metres.toFixed(1) + ' m, +' + kmh.toFixed(1) + ' km/h');
    // Sixth holds 265 km/h steadily and seventh has the least spare pull.
    assert.ok(metres > (gear === 6 ? 3 : 5) && kmh > 10);
    late.shift(1);
    assert.ok(!late.limiting && !late.ignitionCut);
  }
});

test('lifting, braking and returning to Auto release the limiter immediately', () => {
  for (const input of [{}, { gas: true, brake: true }, gas]) {
    const car = rollingDrive();
    car.speed = redlineKmh[car.gear - 1] / 3.6;
    car.step(dt, gas, manual);
    assert.ok(car.limiting && car.ignitionCut);
    car.step(dt, input, input === gas ? {} : manual);
    assert.ok(!car.limiting && !car.ignitionCut && !car.cutStarted);
  }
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
    tune: sound, ctx: { currentTime: 0 }, playEffect: kind => events.push(kind),
    note: { frequency: param() }, rumble: { frequency: param() }, tone: { frequency: param() },
    lowpass: { frequency: param() }, engine: { gain: param() }, air: { gain: param() }, windBass: { gain: param() },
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
  for (let i = 0; i < Math.ceil(handling.gearbox.limiterCut / dt); i++) tick();
  assert.ok(audio.engine.gain.value > 5 * cut);
  assert.deepEqual(events, ['clunk', 'clunk', 'exhaust']);
  for (let i = 0; i < 120; i++) tick();
  assert.equal(events.filter(kind => kind === 'exhaust').length, 11);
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
