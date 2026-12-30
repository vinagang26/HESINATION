import test from 'node:test';
import assert from 'node:assert/strict';
import { police, traffic } from '../src/config.js';
import { startAttempt } from '../src/game/attempt.js';
import { laneCenters } from '../src/highway.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { rollingDrive } from '../src/path.js';
import { Officer } from '../src/police/driver.js';
import { patrol } from '../src/police/patrol.js';
import { openRoad, repeated, thread } from '../scripts/main-feints.js';

function approach() {
  const car = patrol(rollingDrive(), police.patrol, police.levels[1]);
  Object.assign(car, { x: 0, distance: 0, speed: 60, lateralSpeed: 2 });
  const officer = new Officer(0, 42);
  officer.diagnostics = true;
  const stats = { turns: 0, corrections: 0, emergencies: 0 };
  const player = { x: 1, distance: 20, speed: 60, aim: 2, confidence: 0.8, lateral: 2 };
  function decide(time, aim, xs = [], z = 32, change = {}) {
    officer.decide(time, car, {
      player: { ...player, aim, time: time - police.driver.reactionSeconds, ...change },
      traffic: xs.map(x => ({ x, distance: z, width: 2, length: 5, speed: 30, age: 0.125 })),
    }, police.driver, stats);
  }
  return { car, officer, stats, decide };
}

test('follow-through lasts six physics ticks once, needs a fresh track and real movement', () => {
  const { officer, decide } = approach();
  decide(1, 2);
  decide(1.1, 0.1);
  const deadline = officer.until;
  for (let i = 0; i < 6; i++) assert.equal(officer.steeringLine(1.1 + i / 120), 2);
  assert.equal(officer.steeringLine(1.15), 0.1);
  decide(1.2, 2);
  decide(1.3, 0.1);
  assert.equal(officer.steeringLine(1.3), 0.1);
  assert.equal(officer.until, deadline);
  for (const change of [{ confidence: 0 }, { lateral: -2 }, { time: 0.4 }, { distance: 80 }]) {
    const trial = approach();
    trial.decide(1, 2, [], 32, change);
    assert.equal(trial.officer.interception, null);
  }
  const stationary = approach();
  stationary.car.lateralSpeed = 0;
  stationary.decide(1, 2);
  assert.equal(stationary.officer.interception, null);
});

test('an opening outside a held line wins immediately, an unreachable or blocked one slows the car', () => {
  for (const [xs, distance, reason] of [
    [[1], 32, 'opening'], [[1], 16, 'late transfer'], [[-6, -3, 1, 4, 7], 32, 'blocked'],
  ]) {
    const { officer, decide, car } = approach();
    decide(1, 2);
    decide(1.1, 0.1);
    assert.equal(officer.steeringLine(1.1), 2);
    decide(1.12, -1.5, xs, distance);
    assert.ok(officer.trace.committed && officer.trace.urgent);
    assert.equal(officer.reason, reason);
    assert.equal(officer.interception, null);
    if (reason === 'opening') {
      assert.equal(officer.trace.candidate.cap, Infinity);
      assert.ok(officer.target < -1);
    } else assert.ok(officer.cap < car.speed);
  }
});

test('a near hazard cancels the steering hold and brakes between perception samples', () => {
  const { officer, car, decide, stats } = approach();
  decide(1, 2);
  decide(1.1, 0.1);
  officer.senses.next = 2;
  const player = { distance: 20, x: -4, speed: 60, lateralSpeed: 0 };
  const npc = { ahead: -11, x: 0, type: traffic.vehicles.sedan, speed: 25 };
  const input = officer.inputs(1.11, car, player, [npc], police.driver, 'close', stats);
  assert.ok(input.brake && !input.gas && !input.right);
  assert.equal(officer.until, 0);
  assert.equal(officer.interception, null);
});

test('Main rolls into a real split, follows through, then takes a reachable alternative', () => {
  const run = (cut, kind, ms = 50) => thread(474, null, 6, cut, kind, ms);
  const sell = run(30, 'sell');
  assert.ok(sell.clean && !sell.contacts);
  assert.equal(sell.frames.filter(v => v.line !== v.target).length, 6);
  assert.ok(sell.frames.some(v => v.committed && v.urgent && v.route === 'opening' && v.pedal === 'gas'));
  assert.equal(sell.end, 'horizon');
  assert.equal(run(30, 'sell', 0).end, 'caught');
  assert.equal(run(30, 'direct').end, 'caught');
  assert.equal(run(30, 'early').end, 'caught');
  assert.ok(run(42, 'sell').clean);
});

test('Dense closing route overrides a turn and brakes, direct control still clears the pair', () => {
  const sell = thread(126, 'dense', 4, 42, 'sell', 50);
  const direct = thread(126, 'dense', 4, 42, 'direct', 50);
  assert.ok(sell.clean && direct.clean && !sell.contacts && !direct.contacts);
  assert.ok(sell.frames.some(v => v.committed && v.urgent && v.route === 'late transfer' && v.pedal === 'brake'));
  assert.ok(sell.frames.at(-1).gap > direct.frames.at(-1).gap + 20);
});

test('on throttle the opening comes from steering without a brake command', () => {
  const run = openRoad(11, 4559, -1, 30, 181, 50);
  assert.equal(run.end, 'horizon');
  assert.ok(run.frames.some(v => v.lost));
  assert.ok(!run.frames.some(v => v.pedal === 'brake'));
  assert.equal(openRoad(11, 4559, -1, 30, 181, 50, false).end, 'caught');
});

test('repeated credible turns each break a new hold, taps and regular weaving do not', () => {
  const losses = run => run.frames.filter(f => f.lost).map(f => f.tick);
  const legs = [48, 138, 126, 135];
  const run = repeated(legs, 50);
  assert.equal(run.contacts, 0);
  assert.deepEqual(losses(run), [129, 298, 417]);
  for (const [i, tick] of [46, 176, 266].entries()) {
    const turn = run.frames[tick - 1].turn;
    const side = i % 2 ? 1 : -1;
    assert.ok(turn.confidence > 0.45 && side * (turn.to - run.frames[tick - 1].patrol) > 1.4);
    assert.ok(side * run.frames[[47, 185, 311][i]].lateral > 1.2);
  }
  assert.deepEqual(losses(repeated([48, 138, 261], 50)), [129, 298]);
  for (const i of [0, 1, 2, 3]) assert.equal(repeated(legs, 50, i).end, 'caught');
  for (const inputs of [Array(75).fill(6), Array(8).fill(60)]) {
    const control = repeated(inputs, 50);
    assert.equal(control.end, 'caught');
    assert.deepEqual(losses(control), []);
  }
});

test('Dense full closure brakes on the first usable observation during a committed turn', () => {
  const { drive, run, cop } = startAttempt({ pursuit: true }, {}, 'dense', null, seededRandom(1));
  const o = cop.officer;
  o.diagnostics = true;
  for (let tick = 1; tick <= 66; tick++) {
    const before = drive.distance;
    drive.step(1 / 120, { gas: true, left: tick <= 58, right: tick > 58 });
    run.step(1 / 120, drive, drive.distance - before);
    if (tick === 46) {
      assert.ok(o.until > cop.time);
      // Controlled reveal behind the player. Generated roads normally leave a way out.
      const ahead = 40 - cop.z;
      run.cars.unshift(...laneCenters.map((x, lane) => ({
        x, lane, ahead, at: run.distance + ahead, type: traffic.vehicles.suv,
        speed: 32, desiredSpeed: 32, floor: 3, gap: 3, passed: true,
      })));
    }
    if (tick < 66 && o.trace) assert.notEqual(o.trace.candidate.reason, 'blocked');
  }
  assert.ok(o.trace.committed && o.trace.urgent && cop.input.brake && !cop.input.gas);
  assert.equal(o.trace.candidate.reason, 'blocked');
});
