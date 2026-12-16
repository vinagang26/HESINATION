import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { handling, rules, startSpeedKmh, traffic } from '../src/config.js';
import { Drive } from '../src/drive.js';
import { laneCenters, lateralLimit, startLane } from '../src/highway.js';
import { Traffic } from '../src/traffic.js';
import { pathOverlay } from '../src/pathOverlay.js';

const dt = 1 / 120;
function start(seed) {
  const drive = new Drive(handling, lateralLimit);
  drive.x = laneCenters[startLane];
  drive.speed = startSpeedKmh / 3.6;
  const run = new Traffic(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  function step(input) {
    const before = drive.distance;
    drive.step(dt, input);
    run.step(dt, drive, drive.distance - before);
  }
  return { drive, run, step };
}

test('replay continuous key holds through live traffic, including refills', t => {
  let brushes = 0, passes = 0, seconds = 0, minimum = Infinity, longest = 0;
  const shapes = new Set();
  for (let seed = 1; seed <= 128; seed++) {
    const { drive, run, step } = start(seed);
    let flat = 0;
    const gaps = new Map();
    for (let i = 0; i < 40 * 30; i++) {
      const p = run.path.points.find(point => point.at > run.distance + 1e-6);
      shapes.add(p.pattern);
      flat = p.input.brake ? 0 : flat + 1;
      longest = Math.max(longest, flat / 40);
      for (let j = 0; j < 3; j++) {
        step(p.input);
        assert.ok(!run.hit, 'collision on seed ' + seed);
        const yaw = Math.abs(Math.sin(drive.yaw));
        for (const c of run.cars) {
          if (c.ahead > 6) break;
          if (c.ahead < -6) continue;
          const dx = Math.abs(c.x - drive.x) - (rules.playerWidth + c.type.width + rules.playerLength * yaw) / 2;
          const dz = Math.abs(c.ahead) - (rules.playerLength + c.type.length + rules.playerWidth * yaw) / 2;
          const gap = Math.hypot(Math.max(0, dx), Math.max(0, dz));
          gaps.set(c, Math.min(gaps.get(c) ?? Infinity, gap));
          minimum = Math.min(minimum, gap);
        }
      }
      assert.ok(Math.abs(drive.x - p.x) < 1e-6 && Math.abs(run.distance - p.at) < 1e-6);
    }
    for (const gap of gaps.values()) if (gap >= 0.3 && gap <= 0.6) brushes++;
    passes += gaps.size;
    seconds += 30;
  }
  t.diagnostic(JSON.stringify({ minimum, brushes, passes, seconds, longest }));
  assert.equal(shapes.size, 3);
  assert.ok(minimum > 0.25 && brushes > seconds / 3);
  assert.ok(longest <= traffic.maxFlatOutSeconds);
});

// Independent check. Start everywhere across the road, expand every free
// interval by the full lateral speed instantly, then cut out car interiors.
// Sampled, undersized obstacles favour the driver, even at the shoulders.
function canCross(cars, start, end, slope) {
  let free = [[-lateralLimit, lateralLimit]];
  for (let s = start; s < end; s += 0.5) {
    const next = [];
    for (const [lo, hi] of free) {
      const left = Math.max(-lateralLimit, lo - 0.5 * slope);
      const right = Math.min(lateralLimit, hi + 0.5 * slope);
      if (next.length && next.at(-1)[1] >= left) next.at(-1)[1] = right;
      else next.push([left, right]);
    }
    free = next;
    for (const c of cars) {
      if (Math.abs(c.at - s) > 3.85) continue;
      const left = c.x - 1.52, right = c.x + 1.52;
      free = free.flatMap(([lo, hi]) => {
        const parts = [];
        if (lo < left) parts.push([lo, Math.min(hi, left)]);
        if (hi > right) parts.push([Math.max(lo, right), hi]);
        return parts;
      });
      if (!free.length) return false;
    }
  }
  return true;
}

test('no full-speed shortcut across five seconds, even from either shoulder', () => {
  const top = handling.topSpeedKmh / 3.6;
  const side = handling.lateralSpeed * (1 - handling.highSpeedFade);
  const closing = Math.sqrt(top ** 2 - side ** 2) - traffic.cruiseKmh / 3.6;
  // Overlapping windows shorter by the stride also cover starts between samples.
  const stride = 10, span = closing * traffic.maxFlatOutSeconds - stride;
  for (let seed = 1; seed <= 128; seed++) {
    const { run } = start(seed);
    run.distance = 400;
    run.fill();
    for (let at = 0; at + span <= run.frontier; at += stride) {
      assert.ok(!canCross(run.cars, at, at + span, side / closing), 'shortcut ' + seed + ' at ' + at);
    }
    const cars = run.cars;
    for (let i = 2; i < cars.length; i++) assert.ok(cars[i].at - cars[i - 2].at >= 4.6);
  }
});

test('traffic pulls away, recycles and returns with a clear approach', () => {
  const { drive, run, step } = start(9);
  const car = run.cars[0];
  for (let i = 0; i < 120; i++) step({ brake: true });
  assert.ok(Math.abs(car.ahead + drive.distance - car.at - traffic.cruiseKmh / 3.6) < 1e-6);
  for (let i = 0; i < 1200; i++) step({ brake: true });
  assert.equal(run.cars.length, 0);
  for (let i = 0; i < 2400 && !run.cars.length; i++) step({ gas: true });
  assert.ok(run.cars[0].ahead >= traffic.firstMetres - 1e-6);
  assert.equal(run.hit, null);
});

test('L ribbon follows the generated line beyond two seconds at top speed', () => {
  const { run } = start(1);
  const line = pathOverlay(new Scene());
  line.update(run);
  const geom = line.geometry;
  const last = geom.drawRange.count / 3 + 1;
  const pos = geom.attributes.position;
  assert.ok(-pos.getZ(last) > 2 * (handling.topSpeedKmh - traffic.cruiseKmh) / 3.6);
  const p = run.path.points.find(p => p.at >= 2.3);
  assert.ok(Math.abs((pos.getX(0) + pos.getX(1)) / 2 - p.x) < 1e-5);
});
