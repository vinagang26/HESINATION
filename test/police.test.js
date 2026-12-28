import test from 'node:test';
import assert from 'node:assert/strict';
import { handling, police, rules, traffic } from '../src/config.js';
import { laneCenters } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { Scoring } from '../src/scoring.js';
import { CopAI, copLength, copWidth } from '../src/police/copAI.js';
import { starsFor } from '../src/police/stars.js';
import { copModel } from '../src/police/copModel.js';
import { Box3, Scene } from 'three';

const dt = 1 / 120;
const level = police.levels[1];
const steps = Math.round(level.catchHoldSeconds / dt);
function pursuit(score = 0) {
  const scoring = new Scoring();
  scoring.score = score;
  const drive = rollingDrive();
  const cop = new CopAI(drive, scoring);
  const run = { get score() { return scoring.score; }, cars: [], hit: null };
  function tick(kmh, steps = 1) {
    for (let i = 0; i < steps; i++) cop.step(dt, kmh / 3.6 * dt, drive.x, run);
  }
  return { cop, drive, run, scoring, tick };
}

test('thresholds are inclusive, promotions persist, a new attempt resets all chase state', () => {
  const { cop, scoring, tick } = pursuit();
  assert.equal(starsFor(-1), 0);
  for (const [index, threshold] of [0, 6000, 15000, 30000, 50000].entries()) {
    assert.equal(starsFor(threshold - 1), index);
    scoring.score = threshold;
    tick(325);
    assert.equal(cop.stars, index + 1);
  }
  scoring.pass(0.5, 325);
  scoring.score = 0;
  tick(325);
  assert.equal(cop.stars, 5);
  assert.equal(cop.trend, 1);
  const next = pursuit().cop;
  assert.equal(next.stars, 1);
  assert.equal(next.gap, police.levels[1].startGapM);
  assert.equal(next.delay, 0);
  assert.equal(next.held, 0);
});

test('only needle passes can open the gap, including during launch', () => {
  for (const [i, speed] of [335, 345, 355, 365, 380].entries()) {
    const { cop, tick } = pursuit(police.thresholds[i]);
    assert.equal(cop.gap, 70);
    for (let frame = 0; frame < 5400 && !cop.caught; frame++) {
      const before = cop.gap;
      tick(Math.min(325, 200 + frame / 6));
      assert.ok(cop.gap <= before);
    }
    assert.equal(cop.speed, speed / 3.6);
    assert.ok(cop.caught);
    assert.ok(cop.z > (rules.playerLength + copLength) / 2);
  }
});

test('flat out without passes, stopping just across a divider cannot defeat pursuit', () => {
  // At 325 a half-second tap finishes 2.33 m from the starting lane centre.
  // The old lane preference kept the cruiser there even at zero gap.
  for (const direction of ['left', 'right']) for (const steerTicks of [0, 60, 72, 96]) {
    const { drive, run, cop, scoring } = pursuit();
    drive.speed = handling.topSpeedKmh / 3.6;
    drive.throttle = 1;
    const start = drive.x;
    const closing = (police.levels[1].topSpeedKmh - handling.topSpeedKmh) / 3.6;
    const approach = Math.floor((cop.gap - police.levels[1].catchGapM) / closing / dt);
    for (let i = 0; !cop.caught && i < approach + steerTicks + 3 * steps; i++) {
      const before = drive.distance;
      const turning = i >= approach - 120 && i < approach - 120 + steerTicks;
      drive.step(dt, { gas: true, [direction]: turning });
      cop.step(dt, drive.distance - before, drive.x, run);
      if (cop.held) assert.ok(Math.abs(cop.x - drive.x) < (rules.playerWidth + copWidth) / 2);
    }
    if (steerTicks) assert.ok(Math.abs(start - drive.x) > (rules.playerWidth + copWidth) / 2);
    assert.equal(scoring.score, 0);
    assert.equal(cop.caught, true);
  }
});

test('needle loss scales, holds for 1.5 s and smoothly recovers without stacking', () => {
  const { cop, scoring, tick } = pursuit();
  tick(325, 240);
  const cruise = cop.speed;
  scoring.pass(0.801, 325);
  tick(325);
  assert.equal(cop.speed, cruise);
  for (const [gap, loss] of [[0.8, 40], [0.45, 50], [0.1, 60], [0, 60]]) {
    scoring.pass(gap, 325);
    tick(325, 180);
    assert.equal(cop.speed, cruise - loss / 3.6);
    assert.ok(Math.abs(cop.savedM - loss / 3.6 * 1.5) < 1e-8);
  }
  tick(325, 36);
  assert.ok(cop.speed > cruise - 60 / 3.6 && cop.speed < cruise);
  tick(325, 37);
  assert.equal(cop.speed, cruise);
});

test('a tight needle can open the gap even at five stars', () => {
  const { cop, scoring, tick } = pursuit(50000);
  tick(handling.topSpeedKmh, 400);
  const before = cop.gap;
  scoring.pass(0.1, 325);
  tick(325, 180);
  assert.ok(cop.gap > before);
});

test('hold is consecutive and strictly below the threshold, and a crash wins a tie', () => {
  const { cop, tick, run } = pursuit();
  cop.cruise = level.topSpeedKmh / 3.6;
  cop.gap = level.catchGapM - 1;
  tick(level.topSpeedKmh, steps - 1);
  assert.equal(cop.caught, false);
  cop.gap = level.catchGapM;
  tick(level.topSpeedKmh);
  assert.equal(cop.held, 0);
  cop.gap -= 1;
  tick(level.topSpeedKmh, steps - 1);
  assert.equal(cop.caught, false);
  run.hit = {};
  tick(0);
  assert.equal(cop.caught, false);
  assert.equal(cop.held, 0);
  run.hit = null;
  tick(level.topSpeedKmh, steps - 1);
  assert.equal(cop.caught, false);
  tick(level.topSpeedKmh);
  assert.equal(cop.caught, true);
  const gap = cop.gap;
  tick(325, 120);
  assert.equal(cop.gap, gap);
});

test('a blocked lane changes the steering target without moving civilians', () => {
  const { cop, drive, tick, run } = pursuit();
  const truck = x => Object.freeze({ x, ahead: 20 - cop.z, speed: 25, type: traffic.vehicles.container });
  run.cars = [truck(drive.x)];
  tick(200);
  assert.notEqual(cop.target, drive.x);
  assert.notEqual(cop.x, drive.x);
  assert.equal(cop.visible, true);
  assert.equal(run.hit, null);
});

function almostCaught() {
  const game = pursuit();
  game.cop.gap = level.catchGapM - 0.5;
  game.tick(level.topSpeedKmh, steps - 1);
  assert.ok(game.cop.held > 0 && !game.cop.caught);
  return game;
}

for (const side of [-1, 1]) test('a lateral escape on the last tick cancels the hold, side ' + side, () => {
  const { cop, drive, tick } = almostCaught();
  const x = drive.x;
  drive.x += side * 5.54;
  tick(level.topSpeedKmh);
  assert.equal(cop.visible, true);
  assert.equal(cop.held, 0);
  assert.equal(cop.caught, false);
  drive.x = x;
  tick(level.topSpeedKmh, steps - 1);
  assert.equal(cop.caught, false);
  tick(level.topSpeedKmh);
  assert.equal(cop.caught, true);
});

test('bumper widths must overlap, including when driving on the lane markings', () => {
  const { cop } = pursuit();
  cop.x = 0;
  const edge = (copWidth + rules.playerWidth) / 2;
  assert.equal(cop.clearToCapture(edge, []), false);
  assert.equal(cop.clearToCapture(-edge, []), false);
  assert.equal(cop.clearToCapture(edge / 2, []), true);
});

test('a hidden cruiser cannot finish or bank a hold while boxed in', () => {
  const { cop, run, tick } = almostCaught();
  run.cars = laneCenters.map(x => Object.freeze({
    x, ahead: -cop.z, speed: 25, type: traffic.vehicles.container,
  }));
  tick(level.topSpeedKmh, steps * 2);
  assert.equal(cop.visible, false);
  assert.equal(cop.held, 0);
  assert.equal(cop.caught, false);
  run.cars = [];
  tick(level.topSpeedKmh, steps - 1);
  assert.equal(cop.visible, true);
  assert.equal(cop.caught, false);
  tick(level.topSpeedKmh);
  assert.equal(cop.caught, true);
});

test('a civilian corner between the bumpers interrupts even a visible cruiser', () => {
  const { cop, drive, run, tick } = almostCaught();
  const type = traffic.vehicles.sedan;
  // A sedan alongside the player extends behind its rear bumper but stops
  // short of the police nose. The cop is slightly offset toward the sedan.
  drive.x -= 0.6;
  const car = { type, x: cop.x + 1.7, ahead: -1, speed: 25 };
  run.cars = [car];
  tick(level.topSpeedKmh);
  assert.equal(cop.visible, true);
  assert.equal(cop.held, 0);
  assert.equal(cop.caught, false);
  car.x += 2;
  drive.x = cop.x;
  tick(level.topSpeedKmh, steps - 1);
  assert.ok(cop.held > 0 && !cop.caught);
  tick(level.topSpeedKmh);
  assert.equal(cop.caught, true);
});

test('model stays behind the player at zero gap and alternates the two roof lamps', () => {
  const scene = new Scene();
  const move = copModel(scene);
  const { cop } = pursuit();
  cop.gap = 0;
  move(cop, 0.1);
  const car = scene.children[0];
  const bounds = new Box3().setFromObject(car);
  assert.ok(bounds.min.z > rules.playerLength / 2);
  const lamps = car.children.filter(m => m.material.emissiveIntensity !== 1);
  const intensities = () => lamps.map(l => l.material.emissiveIntensity);
  const first = intensities();
  assert.equal(first.length, 2);
  assert.notEqual(...first);
  move(cop, 0.35);
  assert.deepEqual(intensities(), first.reverse());
});
