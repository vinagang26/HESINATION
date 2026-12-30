import test from 'node:test';
import assert from 'node:assert/strict';
import { handling, police } from '../src/config.js';
import { rollingDrive } from '../src/path.js';
import { patrol, setPerformance } from '../src/police/patrol.js';

const dt = 1 / 120;
const gas = { gas: true };

test('independent Drive, nested tuning, effective gearing and 70 m straight closing times', () => {
  const original = structuredClone(handling);
  const closing = [];
  for (const level of Object.values(police.levels)) {
    const player = rollingDrive(), unit = patrol(player, police.patrol, level);
    assert.notEqual(unit.tune.gearbox.redlineKmh, handling.gearbox.redlineKmh);
    assert.notEqual(unit.tune.oversteer, handling.oversteer);
    assert.equal(unit.gear, 5);
    const start = unit.distance;
    let closed;
    for (let tick = 1; tick <= 5400; tick++) {
      player.step(dt, gas);
      unit.step(dt, gas, { assists: false });
      if (unit.distance - start - player.distance >= 70) closed ??= tick * dt;
    }
    assert.equal(unit.speed, level.topSpeedKmh / 3.6);
    assert.equal(unit.gear, 7);
    assert.ok(unit.rpm < unit.redlineRpm);
    closing.push(closed);
    setPerformance(unit, police.levels[1]);
    const before = unit.speed;
    for (let i = 0; i < 120; i++) unit.step(dt, { brake: true });
    assert.ok(unit.speed < before - 10);
  }
  for (const [i, expected] of [[0, 39.64], [2, 23.42], [4, 19.33]]) {
    assert.ok(Math.abs(closing[i] - expected) < dt);
  }
  assert.deepEqual(handling, original);
});

test('sustained lock builds patrol slip and a late reversal travels farther', () => {
  function reversal(delay) {
    const unit = patrol(rollingDrive(), police.patrol, police.levels[1]);
    unit.speed = 325 / 3.6;
    unit.x = 0;
    let peak = 0, slip = 0;
    for (let i = 0; i < 160; i++) {
      const right = i < 60 + delay;
      const v = unit.lateralSpeed;
      unit.step(dt, { gas: true, right, left: !right && unit.lateralSpeed > 0 }, { assists: false });
      assert.ok(Math.abs(unit.lateralSpeed - v) <= 17.5 * dt + 1e-8);
      peak = Math.max(unit.x, peak);
      slip = Math.max(slip, unit.slip);
    }
    assert.ok(slip > 0.08 && unit.slip < 0.03);
    return peak;
  }
  assert.ok(reversal(24) - reversal(0) > 0.9);
});
