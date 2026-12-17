import assert from 'node:assert/strict';
import test from 'node:test';
import { handling } from '../src/config.js';
import { Drive } from '../src/drive.js';
import { lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';

const dt = 1 / 120;
const manual = { manual: true };
const gas = { gas: true };
const { redlineKmh, redlineRpm, idleRpm } = handling.gearbox;

test('manual holds each limiter and reaches 325 in seventh', () => {
  const car = new Drive(handling, lateralLimit);
  car.shift(-1);
  assert.equal(car.gear, 1);
  assert.equal(car.rpm, idleRpm);
  for (let gear = 1; gear <= 7; gear++) {
    const cap = Math.min(325, redlineKmh[gear - 1]) / 3.6;
    for (let i = 0; i < 30 * 120 && car.speed < cap; i++) car.step(dt, gas, manual);
    for (let i = 0; i < 60; i++) car.step(dt, gas, manual);
    assert.equal(car.speed, cap);
    assert.equal(car.gear, gear);
    if (gear < 7) assert.equal(car.rpm, redlineRpm);
    car.shift(1);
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
  fifth.shift(-1);
  assert.equal(fifth.gear, 5);
  sixth.shift(1);
  assert.ok(sixth.rpm < fifth.rpm);
  for (let i = 0; i < 120; i++) {
    fifth.step(dt, gas, manual);
    sixth.step(dt, gas, manual);
  }
  assert.ok(fifth.speed > sixth.speed);
  sixth.shift(-1);
  assert.equal(sixth.gear, 5);
  for (let i = 0; i < 600; i++) fifth.step(dt, { brake: true }, manual);
  assert.equal(fifth.gear, 5);
  fifth.step(dt, {});
  assert.equal(fifth.gear, 1);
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
