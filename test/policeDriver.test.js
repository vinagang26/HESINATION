import test from 'node:test';
import assert from 'node:assert/strict';
import { police, traffic } from '../src/config.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { CopAI } from '../src/police/copAI.js';
import { Perception, observe, project } from '../src/police/perception.js';
import { Traffic } from '../src/traffic.js';
import { GameClock } from '../src/clock.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { snapshot } from '../scripts/roadSurvey.js';

const dt = 1 / 120;
const gas = { gas: true };

test('occlusion denies fresh observations, retains a short prediction and then expires', () => {
  const eye = rollingDrive(), player = rollingDrive();
  player.distance = 70;
  const senses = new Perception();
  const truck = { x: eye.x, type: traffic.vehicles.container, speed: 25, ahead: -40 };
  const hidden = { x: eye.x, type: traffic.vehicles.sedan, speed: 28, ahead: -15 };
  assert.deepEqual([...observe(eye, player, [truck, hidden], 300, 80).keys()], [truck]);
  const sample = (time, cars) => senses.sample(time, eye, player, cars, police.driver, 'close').snapshot;
  assert.equal(sample(0, []), undefined);
  player.speed = 10;
  sample(0.1, [truck]);
  assert.equal(project(sample(0.25, [truck]).tracks, 0.25, eye.limit, police.driver).player.speed, 200 / 3.6);
  assert.equal(project(sample(2, [truck]).tracks, 2, eye.limit, police.driver).player, undefined);
  assert.ok(!senses.tracks.has('player'));
  truck.x -= 5;
  assert.ok(observe(eye, player, [truck], 300, 80).has('player'));
});

test('implausible jumps have no prediction confidence, hidden route and player commands are never read', () => {
  const eye = rollingDrive(), player = rollingDrive();
  player.distance = 50;
  player.lateralSpeed = 4;
  const senses = new Perception();
  senses.sample(0, eye, player, [], police.driver, 'close');
  player.x -= 8;
  senses.sample(0.1, eye, player, [], police.driver, 'close');
  assert.equal(senses.tracks.get('player').confidence, 0);
  const forbidden = () => { throw Error('privileged data'); };
  const road = { cars: [], score: 0, get forks() { return forbidden(); } };
  const unit = new CopAI(player, road);
  for (const key of ['turn', 'steer', 'throttle', 'brake', 'input']) Object.defineProperty(player, key, { get: forbidden });
  for (let i = 0; i < 60; i++) unit.step(dt, player, road);
});

function duel({ wait = 54, right = 36, left = 162, patient = false, spam = 0 } = {}) {
  const player = rollingDrive(), road = { score: 0, cars: [] };
  player.speed = 325 / 3.6;
  player.throttle = 1;
  player.x = 0;
  const tune = structuredClone(police);
  if (patient) Object.assign(tune.driver, { prediction: 0, commitmentSeconds: 0.05 });
  tune.levels[1].startGapM = 5;
  const unit = new CopAI(player, road, tune, 3);
  unit.drive.speed = 335 / 3.6;
  unit.drive.throttle = 1;
  let interrupted = false, wrong = 0;
  const events = [];
  unit.onManeuver = event => events.push(event);
  for (let i = 0; i < 900 && !unit.caught; i++) {
    const t = i - wait;
    player.step(dt, spam ? { gas: true, right: i % (2 * spam) < spam, left: i % (2 * spam) >= spam }
      : { gas: true, right: t >= 0 && t < right, left: t >= right && t < right + left });
    const held = unit.held;
    unit.step(dt, player, road);
    unit.capture(dt, player, road);
    if (held && !unit.held) interrupted = true;
    if (player.lateralSpeed < 0 && unit.drive.lateralSpeed > 0) wrong++;
  }
  assert.ok(unit.caught);
  assert.equal(unit.stats.playerContacts, 0);
  assert.equal(interrupted, events.some(e => e.kind === 'holdLost' && e.duration > 0));
  return { seconds: unit.time, interrupted, wrong, corrections: unit.stats.corrections };
}

test('a credible change of intention can beat commitment, a patient officer waits, a late reversal fails', () => {
  const success = duel(), patient = duel({ patient: true });
  const late = duel({ wait: 20, right: 74, left: 130 });
  assert.ok(success.interrupted && success.corrections && success.wrong > patient.wrong);
  assert.ok(success.seconds > patient.seconds + 1);
  assert.ok(!patient.interrupted && !late.interrupted);
  assert.deepEqual(duel(), success);
});

test('rapid alternating taps give no repeatable extra time or scripted penalty', () => {
  const straight = duel({ right: 0, left: 0 });
  for (const spam of [1, 3, 6, 12, 18]) {
    const taps = duel({ spam });
    assert.ok(!taps.interrupted && Math.abs(taps.seconds - straight.seconds) < 0.05);
  }
});

test('countersteering catches a real slide progressively without toggling Drive assists', () => {
  const player = rollingDrive(), road = { score: 0, cars: [] };
  const unit = new CopAI(player, road);
  unit.drive.speed = 325 / 3.6;
  for (let i = 0; i < 78; i++) unit.drive.step(dt, { gas: true, left: true }, { assists: false });
  const slip = unit.drive.slip;
  assert.ok(slip < -0.3);
  unit.step(dt, player, road);
  assert.ok(unit.input.right && unit.drive.slip > slip && unit.drive.slip < 0);
  for (let i = 0; i < 50; i++) unit.step(dt, player, road);
  assert.equal(unit.stats.recoveries, 1);
  assert.ok(Math.abs(unit.drive.slip) < 0.045);
});

test('physical re-entry from suspension has no position jump, hold, or missing local traffic', () => {
  const player = rollingDrive(), run = new Traffic(seededRandom(1), null, { speed: 0 });
  const unit = run.patrol = new CopAI(player, run.scoring);
  unit.drive.distance = -700;
  unit.drive.speed = 18;
  player.speed = 0;
  const car = { type: traffic.vehicles.bus, speed: 23, desiredSpeed: 23, lane: 0, x: -5.8, at: -690 };
  run.cars.push(car);
  const zones = new Set();
  for (let i = 0; i < 4000 && !unit.caught; i++) {
    const before = unit.drive.distance;
    player.step(dt, { brake: true });
    run.step(dt, player, 0);
    zones.add(unit.zone);
    assert.ok(unit.drive.distance >= before && unit.drive.distance - before <= unit.speed * dt + 1e-6);
    if (unit.zone === 'suspended') {
      assert.ok(run.cars.includes(car) && car.retired);
      assert.equal(unit.held, 0);
      assert.equal(unit.officer.senses.queue.length, 0);
    }
  }
  assert.deepEqual([...zones], ['suspended', 'distant', 'close']);
  assert.ok(unit.caught);
});

test('simulation, cloned alternatives and pauses preserve steering, delayed tracks and physical position', () => {
  function runAt(fps) {
    const d = rollingDrive(), r = new Traffic(seededRandom(61), 'dense', d);
    const cop = r.patrol = new CopAI(d, r.scoring);
    const clock = new GameClock();
    function step(dt) {
      const before = d.distance;
      d.step(dt, gas);
      r.step(dt, d, d.distance - before);
    }
    for (let frame = 0; frame <= fps * 2; frame++) clock.advance(frame * 1000 / fps, step);
    const before = structuredClone(cop);
    clock.resync();
    clock.advance(10000, step);
    assert.deepEqual(structuredClone(cop), before);
    const trial = snapshot(d, r, cop);
    for (let i = 0; i < 40; i++) trial.step(gas);
    assert.deepEqual(structuredClone(cop), before);
    for (let i = 0; i < 40; i++) step(dt);
    assert.deepEqual(trial.cop.drive, cop.drive);
    assert.deepEqual(trial.cop.stats, cop.stats);
    return cop.drive;
  }
  assert.deepEqual(runAt(30), runAt(144));
});

for (const seed of [14, 61, 62]) test('Dense braking approach has shared physical limits, seed ' + seed, () => {
  const player = rollingDrive();
  player.speed = 325 / 3.6;
  player.throttle = 1;
  player.selectAutoGear();
  const run = new Traffic(seededRandom(seed), 'dense', player);
  const cop = run.patrol = new CopAI(player, run.scoring, police, seed);
  let fork = run.forks[0], index = 0, input, brake = Infinity, slowed = false;
  for (let i = 0; i < 60 * 120 && !cop.caught; i++) {
    if (i % (120 / sampleHz) === 0) {
      if (index === fork.fast.points.length) {
        fork = run.forks[run.forks.indexOf(fork) + 1];
        index = 0;
      }
      input = fork.fast.points[index++].input;
    }
    if (input.brake) brake = Math.min(brake, run.time);
    const from = player.distance, start = cop.drive.distance, speed = cop.speed;
    player.step(dt, input);
    run.step(dt, player, player.distance - from);
    assert.ok(!run.hit);
    assert.ok(cop.drive.distance - start <= (speed + cop.drive.tune.launchAcceleration * dt) * dt + 1e-7);
    if (run.time > brake && cop.speed * 3.6 < 220) slowed = true;
    if (run.time > brake + 8) break;
  }
  assert.ok(Number.isFinite(brake) && slowed);
});
