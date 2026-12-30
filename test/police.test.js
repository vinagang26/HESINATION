import test from 'node:test';
import assert from 'node:assert/strict';
import { police, rules, traffic } from '../src/config.js';
import { laneCenters } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { Scoring } from '../src/scoring.js';
import { CopAI, copLength, copWidth } from '../src/police/copAI.js';
import { starsFor } from '../src/police/stars.js';
import { copModel } from '../src/police/copModel.js';
import { Scene } from 'three';

const dt = 1 / 120, span = (rules.playerLength + copLength) / 2;
const steps = Math.round(police.levels[1].catchHoldSeconds / dt);
function pursuit(kmh = 200, score = 0) {
  const scoring = new Scoring(), drive = rollingDrive();
  scoring.score = score;
  drive.speed = kmh / 3.6;
  if (kmh === 325) drive.throttle = 1;
  const cop = new CopAI(drive, scoring);
  const run = { get score() { return scoring.score; }, cars: [], hit: null };
  function tick(input = { gas: true }) {
    const before = drive.distance;
    drive.step(dt, input);
    for (const car of run.cars) car.ahead += car.speed * dt - (drive.distance - before);
    cop.step(dt, drive, run);
    cop.capture(dt, drive, run);
  }
  return { cop, drive, run, scoring, tick };
}

test('thresholds are inclusive, promotions persist, new attempts reset all chase state', () => {
  const { cop, scoring, tick } = pursuit();
  assert.equal(starsFor(-1), 0);
  for (const [index, threshold] of [0, 6000, 15000, 30000, 50000].entries()) {
    assert.equal(starsFor(threshold - 1), index);
    scoring.score = threshold;
    tick();
    assert.equal(cop.stars, index + 1);
  }
  scoring.score = 0;
  tick();
  assert.equal(cop.stars, 5);
  assert.equal(cop.drive.tune.topSpeedKmh, 380);
  const next = pursuit().cop;
  assert.equal(next.stars, 1);
  assert.equal(next.gap, 70);
  assert.equal(next.held, 0);
});

test('a tight pass still scores but has no effect on Drive or decisions at any star level', () => {
  for (const score of police.thresholds) {
    const a = pursuit(325, score), b = pursuit(325, score);
    a.scoring.pass(0.05, 325);
    assert.ok(a.run.score > b.run.score);
    for (let i = 0; i < 320; i++) {
      a.tick();
      b.tick();
    }
    assert.deepEqual(a.cop.drive, b.cop.drive);
    assert.deepEqual(a.cop.officer, b.cop.officer);
  }
});

test('all levels physically catch a 200 launch or a sustained 325 on an empty highway', () => {
  for (const kmh of [200, 325]) for (const score of police.thresholds) {
    const { drive, cop, tick } = pursuit(kmh, score);
    for (let i = 0; i < 5400 && !cop.caught; i++) {
      tick();
      assert.equal(cop.z, drive.distance - cop.drive.distance);
    }
    assert.ok(cop.caught && cop.held >= 0.79 && cop.gap >= 0 && cop.gap < 3);
    assert.equal(cop.stats.playerContacts, 0);
  }
});

test('settling across a divider on either side cannot indefinitely defeat pursuit', () => {
  for (const direction of ['left', 'right']) for (const ticks of [60, 72, 96]) {
    const { drive, cop, tick } = pursuit(325);
    const start = drive.x;
    for (let i = 0; !cop.caught && i < 4800; i++) {
      tick({ gas: true, [direction]: i >= 3000 && i < 3000 + ticks });
      if (cop.held) assert.ok(Math.abs(cop.x - drive.x) < (rules.playerWidth + copWidth) / 2);
    }
    assert.ok(Math.abs(start - drive.x) > (rules.playerWidth + copWidth) / 2);
    assert.ok(cop.caught);
  }
});

test('a slower propulsion state never matches a faster player automatically', () => {
  const { cop, tick } = pursuit(325);
  cop.drive.speed = 25;
  const before = cop.gap;
  tick();
  assert.ok(cop.speed < 25.1 && cop.gap > before);
});

test('last-tick vetoes clear the full hold, including crash priority, either side and a blocked corridor', () => {
  for (const reason of ['crash', 'threshold', 'left', 'right', 'beside', 'ahead', 'corner', 'inactive']) {
    const { cop, run, drive } = pursuit();
    const hold = n => { for (let i = 0; i < n; i++) cop.capture(dt, drive, run); };
    const reset = () => {
      cop.drive.distance = drive.distance - span - 2;
      cop.drive.x = drive.x;
      cop.zone = 'close';
      run.hit = null;
      run.cars = [];
    };
    reset();
    hold(steps - 1);
    assert.ok(cop.held > 0 && !cop.caught);
    if (reason === 'crash') run.hit = {};
    if (reason === 'threshold') cop.drive.distance = -span - 3;
    if (reason === 'left') cop.drive.x -= 5.54;
    if (reason === 'right') cop.drive.x += 5.54;
    if (reason === 'beside') cop.drive.distance = -2;
    if (reason === 'ahead') cop.drive.distance = 6;
    if (reason === 'inactive') cop.zone = 'suspended';
    if (reason === 'corner') {
      cop.drive.x += 0.6;
      run.cars = [{ type: traffic.vehicles.sedan, x: cop.x + 1.7, ahead: -1, speed: 25 }];
    }
    hold(1);
    assert.equal(cop.held, 0, reason);
    assert.ok(!cop.caught);
    reset();
    hold(steps - 1);
    assert.ok(!cop.caught);
    hold(1);
    assert.ok(cop.caught);
  }
});

test('contact alone never arrests and camera culling cannot veto a valid hold', () => {
  const { cop, run, drive } = pursuit();
  cop.drive.distance = -span;
  Object.defineProperty(cop, 'visible', { value: false });
  for (let i = 1; i <= steps; i++) {
    cop.capture(dt, drive, run);
    assert.equal(cop.caught, i === steps);
  }
});

test('a single moving truck can be passed, a fully blocked road requires physical braking and following', () => {
  for (const blocked of [false, true]) {
    const { cop, tick, run, drive } = pursuit(325);
    run.cars = (blocked ? laneCenters : [drive.x]).map(x => ({
      x, ahead: 220 - cop.z, speed: 25, type: traffic.vehicles.box,
    }));
    let side = 0, brakes = 0;
    for (let i = 0; i < 960; i++) {
      tick();
      if (cop.input.brake) brakes++;
      side = Math.max(side, Math.abs(cop.x - drive.x));
      if (blocked) assert.ok(run.cars[0].ahead + cop.z > 6.25);
    }
    assert.equal(cop.stats.trafficContacts, 0);
    if (blocked) {
      assert.ok(brakes && Math.abs(cop.speed - 25) < 1);
    } else {
      assert.ok(side > 2.2 && run.cars[0].ahead + cop.z < -50);
      assert.equal(brakes, 0);
    }
  }
});

test('a passing cruiser can run alongside, overshoot, and physically fall back into pursuit', () => {
  const { drive, cop, tick } = pursuit(200);
  cop.drive.distance = -12;
  cop.drive.x -= 4;
  cop.drive.speed = 82;
  let alongside = false, ahead = false, returned = false;
  for (let i = 0; i < 7200 && !cop.caught; i++) {
    tick();
    if (Math.abs(cop.z) < span) alongside = true;
    if (cop.z < -span) ahead = true;
    if (ahead && cop.z > span) returned = true;
    if (cop.z < span) assert.equal(cop.held, 0);
    assert.ok(cop.range >= 0 && drive.distance >= 0);
  }
  assert.ok(alongside && ahead && returned && cop.caught);
  assert.equal(cop.stats.playerContacts, 0);
});

test('the model uses true yaw and signed position and alternates both roof lamps', () => {
  const scene = new Scene();
  const move = copModel(scene);
  const { cop } = pursuit();
  cop.drive.distance = 8;
  cop.drive.yaw = 0.08;
  move(cop, 0.1);
  const car = scene.children[0];
  assert.equal(car.rotation.y, -0.08);
  assert.equal(car.position.z, -8);
  const lamps = car.children.filter(m => m.material.emissiveIntensity !== 1);
  const intensities = () => lamps.map(l => l.material.emissiveIntensity);
  const first = intensities();
  assert.equal(first.length, 2);
  assert.notEqual(...first);
  move(cop, 0.35);
  assert.deepEqual(intensities(), first.reverse());
});
