import test from 'node:test';
import assert from 'node:assert/strict';
import { handling, police, rules, traffic } from '../src/config.js';
import { laneCenters } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { Scoring } from '../src/scoring.js';
import { CopAI, copLength } from '../src/police/copAI.js';
import { starsFor } from '../src/police/stars.js';
import { copModel } from '../src/police/copModel.js';
import { Box3, Scene } from 'three';

const dt = 1 / 120;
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
  const level = police.levels[1];
  cop.cruise = level.topSpeedKmh / 3.6;
  cop.gap = level.catchGapM - 1;
  const steps = Math.round(level.catchHoldSeconds / dt);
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
  run.hit = null;
  tick(level.topSpeedKmh);
  assert.equal(cop.caught, true);
  const gap = cop.gap;
  tick(325, 120);
  assert.equal(cop.gap, gap);
});

test('lane avoidance and a fully blocked road never affect speed, gap or other cars', () => {
  const { cop, drive, tick, run } = pursuit();
  const free = pursuit();
  const truck = x => Object.freeze({ x, ahead: 20 - cop.z, speed: 25, type: traffic.vehicles.container });
  run.cars = [truck(drive.x)];
  tick(200);
  free.tick(200);
  assert.notEqual(cop.target, drive.x);
  assert.notEqual(cop.x, drive.x);
  assert.equal(cop.visible, true);
  run.cars = laneCenters.map(x => Object.freeze({ ...truck(x), ahead: -cop.z }));
  tick(200);
  free.tick(200);
  assert.equal(cop.visible, false);
  assert.equal(cop.gap, free.cop.gap);
  assert.equal(cop.speed, free.cop.speed);
  assert.equal(run.hit, null);
  run.cars = [];
  tick(200);
  assert.equal(cop.visible, true);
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
