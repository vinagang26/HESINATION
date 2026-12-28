import assert from 'node:assert/strict';
import test from 'node:test';
import { Chase } from '../src/chase.js';
import { camera, rules, traffic, wind } from '../src/config.js';
import { rollingDrive } from '../src/path.js';

const drive = { speed: traffic.sections.flatOut.flowSpeed / 3.6 + 50, x: 0, lateralSpeed: 0 };
const car = (gap, ahead, side = 1) => Object.freeze({
  x: side * (gap + (rules.playerWidth + 1.8) / 2), type: { width: 1.8 }, ahead,
});

test('camera kick crosses the 30 cm threshold once and respects disabled shake', () => {
  const player = Object.assign(rollingDrive(), drive);
  const dt = 1 / 120;
  const chase = new Chase(camera, wind);
  const other = car(.299, -.2);
  chase.update(dt, player, [car(.3, -.2)]);
  assert.equal(chase.passPulse, 0);
  chase.update(dt, player, [other]);
  const peak = chase.passPulse;
  assert.ok(peak > 0);
  chase.update(dt, player, [other]);
  assert.ok(chase.passPulse < peak);
  chase.reset();
  assert.equal(chase.passPulse, 0);
  const still = new Chase(camera, { ...wind, shake: 0 });
  still.update(dt, player, [other]);
  assert.equal(still.passPulse, 0);
});
