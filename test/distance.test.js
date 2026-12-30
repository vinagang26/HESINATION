import test from 'node:test';
import assert from 'node:assert/strict';
import { GameClock } from '../src/clock.js';
import { police, scoring, traffic } from '../src/config.js';
import { startAttempt } from '../src/game/attempt.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { bumperSpan } from '../src/police/patrol.js';
import { Scoring, loadBest, trackBest } from '../src/scoring.js';

const dt = 1 / 120;
const credit = s => s.distancePoints + s.distanceCarry;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected);

// Remove hazards only for controlled displacement and terminal fixtures.
function road(pursuit = false) {
  const attempt = startAttempt({ pursuit }, {}, null, null, seededRandom(4));
  const { run } = attempt;
  run.cars = [];
  run.fill = () => {};
  return attempt;
}

function tick({ run, drive }, input = { gas: true }) {
  const before = drive.distance;
  drive.step(dt, input);
  run.step(dt, drive, drive.distance - before);
}

function storage() {
  const data = new Map();
  return {
    writes: 0,
    getItem: key => data.get(key),
    setItem(key, value) { data.set(key, value); this.writes++; },
  };
}

test('constant speed at 30/60/120/240 Hz, no pass effects or transmission bonuses', () => {
  for (const hz of [30, 60, 120, 240]) {
    for (const [kmh, seconds, expected] of [[139, 180, 0], [140, 180, 0], [141, 36, 1410], [200, 36, 2000], [300, 60, 5000], [325, 72, 6500]]) {
      const { drive, run } = road();
      const s = run.scoring;
      s.setup = { manual: true, assists: false };
      // Cap this test car at the requested steady speed. Drive still integrates each tick.
      drive.tune = { ...drive.tune, topSpeedKmh: kmh };
      drive.speed = kmh / 3.6;
      drive.throttle = 1;
      const events = [];
      for (const name of ['pass', 'streakStarted', 'streakBroken']) s.addEventListener(name, () => events.push(name));
      for (let i = 0; i < hz * seconds; i++) {
        const before = drive.distance;
        drive.step(1 / hz, { gas: true });
        run.step(1 / hz, drive, drive.distance - before);
      }
      close(drive.distance, kmh / 3.6 * seconds);
      close(credit(s), expected);
      assert.equal(s.score, expected);
      assert.equal(s.pointsPerMinute, Math.round(expected * 60 / seconds));
      assert.deepEqual([s.streak, s.passPoints, s.popups, events], [0, 0, [], []]);
    }
  }
});

test('zero, reverse, legal travel and paused time preserve fractional credit until a new attempt', () => {
  const s = new Scoring();
  s.step(dt, 140.0001, [], 0, 0.3);
  for (const kmh of [139, 140]) {
    for (let i = 0; i < 120 * 180; i++) s.step(dt, kmh, [], 0, kmh / 3.6 * dt);
  }
  s.step(dt, 325, [], 0, 0);
  s.step(dt, 325, [], 0, -50);
  s.step(0, 325, [], 0, 123);
  assert.equal(credit(s), 0.3);
  s.step(dt, 325, [], 0, 0.7);
  assert.equal(s.score, 1);
  assert.equal(credit(new Scoring()), 0);
});

test('speed ramps split actual distance at the limit in both directions over 100 cycles', () => {
  // One second 131 -> 151, then the reverse. 0.55 s above 140 each way.
  for (const hz of [30, 60, 120, 240]) {
    const s = new Scoring();
    for (let i = 0; i < 100; i++) {
      for (const direction of [1, -1]) {
        for (let j = 0; j < hz; j++) {
          const a = (direction === 1 ? 131 : 151) + direction * 20 * j / hz;
          const b = a + direction * 20 / hz;
          s.step(1 / hz, b, [], 0, (a + b) / 7.2 / hz, a);
        }
      }
    }
    close(credit(s), 200 * 0.55 * 145.5 / 3.6);
  }
});

test('shared Drive forward travel excludes sideways motion, odometer jumps and traffic frame drift', () => {
  for (const main of [true, false]) {
    const attempt = road(main);
    const { run, drive, cop } = attempt;
    drive.distance = 10000;
    drive.lateralSpeed = 5;
    for (let i = 0; i < 120; i++) tick(attempt, { gas: true, right: true });
    assert.ok(drive.travel > credit(run.scoring));
    close(credit(run.scoring), drive.distance - 10000);
    assert.equal(Boolean(cop), main);
    const score = credit(run.scoring);
    drive.distance += 1000;
    run.step(dt, drive, 1000);
    run.step(dt, drive, -1000);
    assert.equal(credit(run.scoring), score);
  }
});

test('physical rear contact deducts the actual police correction from forward credit', () => {
  const attempt = road(true);
  const { drive, cop, run } = attempt;
  drive.speed = 80;
  cop.drive.distance = bumperSpan() + 0.01;
  cop.drive.x = drive.x;
  tick(attempt);
  assert.equal(cop.stats.playerContacts, 1);
  assert.ok(drive.distance > 0 && drive.distance < drive.stepMetres);
  close(credit(run.scoring), drive.distance);
});

test('clock resync excludes a pause and preserves the partial metre across resume', () => {
  const clock = new GameClock(), s = new Scoring();
  const move = step => s.step(step, 216, [], 0, 60 * step);
  clock.advance(0, move);
  clock.advance(9, move);
  assert.equal(credit(s), 0.5);
  clock.resync();
  clock.advance(100009, move);
  assert.equal(credit(s), 0.5);
  clock.advance(100018, move);
  assert.equal(s.score, 1);
  close(s.seconds, 2 * dt);
});

test('distance adds to real passes without changing their streak, modifiers or popups', () => {
  const s = new Scoring();
  s.step(36, 200, [], 0, 2000);
  for (let i = 0; i < 5; i++) s.pass(0, 150);
  assert.deepEqual([s.distancePoints, s.passPoints, s.score, s.streak], [2000, 500, 2500, 5]);
  assert.equal(s.pointsPerMinute, 4167);
  s.setup = { manual: true, assists: false };
  s.step(0.5, 200, [], 0, 25);
  s.pass(0, 325);
  assert.equal(s.popups.at(-1).points, 195);
  assert.equal(s.score, 2720);
  assert.equal(s.streak, 6);
  s.step(1, 160, [{ speed: 50, lane: 1, ahead: 1 }], 0, 40);
  assert.deepEqual([s.score, s.streak], [2760, 0]);
});

test('Main promotes immediately from distance alone or combined points and keeps the high water mark', () => {
  for (const withPass of [false, true]) {
    const { run, drive, cop } = road(true);
    const s = run.scoring;
    assert.deepEqual(police.thresholds, [0, 6000, 15000, 30000, 50000]);
    assert.equal(cop.stars, 1);
    for (const [i, level] of police.thresholds.entries()) {
      if (!i) continue;
      const metres = level - s.score - (withPass ? 100 : 1);
      s.step(metres / 60, 216, [], 0, metres);
      cop.capture(dt, drive, run);
      assert.equal(cop.stars, i);
      if (withPass) s.pass(0, 150);
      else s.step(1 / 60, 216, [], 0, 1);
      cop.capture(dt, drive, run);
      assert.equal(s.score, level);
      assert.equal(cop.stars, i + 1);
    }
    s.adjust(-1);
    s.step(1, 140, [], 0, 140 / 3.6);
    cop.capture(dt, drive, run);
    assert.deepEqual([s.score, s.debugPoints, cop.stars, s.eligible], [45000, -5000, 5, false]);
  }
});

test('zero-pass kilometres, final crash or capture, no post-terminal awards, and isolated reloads', () => {
  const store = storage(), records = {};
  for (const main of [false, true]) {
    const mode = main ? 'main' : 'endless';
    const attempt = road(main);
    const { run, drive, cop } = attempt;
    const best = trackBest(run.scoring, records, mode, store);
    if (main) {
      cop.drive.distance = -bumperSpan() - 1;
      cop.drive.x = drive.x;
      cop.held = cop.level.catchHoldSeconds - dt;
    } else {
      for (let i = 0; i < 120 * 60; i++) tick(attempt);
      assert.ok(run.score > 4000);
      assert.equal(run.patrol, null);
      run.cars = [{ type: traffic.vehicles.sedan, at: run.distance, ahead: 0, x: drive.x }];
    }
    // Arrange a whole-point boundary on the terminal tick.
    run.scoring.distanceCarry = 0.9;
    const previous = run.score;
    tick(attempt);
    assert.ok(main ? cop.caught : run.hit);
    assert.equal(run.score, previous + 1);
    assert.equal(run.scoring.passPoints, 0);
    assert.equal(best.current.score, run.score);
    const end = [credit(run.scoring), run.scoring.seconds];
    for (let i = 0; i < 120; i++) tick(attempt);
    assert.deepEqual([credit(run.scoring), run.scoring.seconds], end);
    best.flush();
    best.flush();
    assert.deepEqual(loadBest(store, mode), best.current);
  }
  assert.equal(store.writes, 2);
  assert.ok(loadBest(store, 'endless').score > loadBest(store).score);
});

test('live records include distance after the last pass, time at achievement and failed writes', () => {
  const s = new Scoring(), store = storage(), records = {};
  const best = trackBest(s, records, 'main', store);
  s.step(1, 216, [], 0, 60);
  s.pass(0, 150);
  assert.equal(best.current.score, 160);
  for (let i = 0; i < 1200; i++) s.step(dt, 216, [], 0, 0.5);
  assert.equal(best.current.score, 760);
  assert.equal(store.writes, 0);
  s.step(8, 130, [], 0, 280);
  best.flush();
  assert.equal(loadBest(store).score, 760);
  close(loadBest(store).seconds, 11);
  store.setItem = () => { throw Error('blocked'); };
  s.step(1, 216, [], 0, 60);
  best.flush();
  assert.equal(trackBest(new Scoring(), records, 'main', store).current.score, 820);
});

test('debug, forced sectors and live distance edits invalidate a run even after restoring defaults', t => {
  const original = { ...scoring };
  t.after(() => Object.assign(scoring, original));
  const store = storage();
  const { run, drive } = road();
  const best = trackBest(run.scoring, {}, 'main', store);
  tick({ run, drive });
  run.force('dense', drive);
  run.force(null, drive);
  run.scoring.step(1, 216, [], 0, 60);
  best.flush();
  const s = new Scoring(), edited = trackBest(s, {}, 'endless', store);
  s.step(1, 216, [], 0, 60);
  scoring.distanceThresholdKmh = 220;
  s.step(1, 216, [], 0, 60);
  scoring.distancePointsPerMetre = 0.5;
  s.step(1, 252, [], 0, 70);
  Object.assign(scoring, original);
  assert.equal(s.score, 95);
  edited.flush();
  const debug = new Scoring(), adjusted = trackBest(debug, {}, 'main', store);
  debug.step(1, 216, [], 0, 60);
  debug.adjust(-1);
  assert.deepEqual([debug.score, debug.debugPoints, debug.distancePoints], [0, -60, 60]);
  debug.step(1, 216, [], 0, 60);
  adjusted.flush();
  const trial = new Scoring();
  scoring.closenessMax *= 2;
  trial.pass(0, 325);
  assert.equal(trial.updateBest(null, store), null);
  assert.equal(store.writes, 0);
});
