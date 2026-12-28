import assert from 'node:assert/strict';
import test from 'node:test';
import { scoring } from '../src/config.js';
import { Scoring, loadBest, localSpeed } from '../src/scoring.js';

test('signed gap and speed produce independent additive awards, rounded once', () => {
  const score = new Scoring();
  const awards = [];
  score.addEventListener('pass', e => awards.push(e.detail.points));
  for (const gap of [1.001, -0.001, NaN]) score.pass(gap, 325);
  score.pass(1, 90);
  score.pass(0.5, 150);
  score.pass(0.5, 237.5);
  score.pass(0, 325);
  score.pass(0, 350);
  assert.deepEqual(awards, [10, 33, 58, 150, 150]);
  assert.equal(score.streak, 5);
  assert.equal(score.score, 401);
});

test('a change of gearbox or assists applies immediately in every section', () => {
  for (const section of [null, 'flatOut', 'mediumDense', 'dense']) {
    const setup = {};
    const score = new Scoring(setup, section);
    for (const [manual, assists, points] of [[false,true,150], [true,true,165], [false,false,180], [true,false,195]]) {
      Object.assign(setup, { manual, assists });
      score.pass(0, 325);
      assert.equal(score.popups.at(-1).points, points);
    }
    assert.equal(score.score, 690);
  }
});

test('streak survives empty roads and equal speeds, breaks after continuous slow time', () => {
  const score = new Scoring();
  const car = (ahead, lane, speed) => ({ ahead, lane, speed: speed / 3.6 });
  const cars = [car(-1, 0, 200), car(0, 0, 100), car(1, 1, 200), car(5, 3, 200),
    car(80, 2, 140), car(81, 2, 200)];
  assert.equal(localSpeed(cars, 1), 120);
  score.pass(1, 100);
  score.step(20, 0, [], 1);
  score.step(0.9, 119, cars, 1);
  score.step(1, 120, cars, 1);
  score.step(0.9, 119, cars, 1);
  assert.equal(score.streak, 1);
  score.step(0.1, 119, cars, 1);
  assert.equal(score.streak, 0);
  assert.equal(score.score, 10);
});

test('optional streak bonus is flat and resets on collision', t => {
  const original = scoring.streakBonusPerPass;
  t.after(() => { scoring.streakBonusPerPass = original; });
  scoring.streakBonusPerPass = 5;
  const score = new Scoring();
  for (let i = 0; i < 3; i++) score.pass(1, 100);
  score.breakStreak();
  score.pass(1, 100);
  assert.equal(score.score, 50);
  assert.equal(score.streak, 1);
});

test('only three recent popups remain, with independent expiry', () => {
  const score = new Scoring();
  score.pass(1, 100);
  score.pass(1, 100);
  score.step(0.5, 200, [], 1);
  score.pass(0, 325);
  score.pass(1, 100);
  assert.deepEqual(score.popups.map(p => p.points), [10, 150, 10]);
  score.step(0.75, 200, [], 1);
  assert.deepEqual(score.popups.map(p => p.points), [150, 10]);
  score.step(0.5, 200, [], 1);
  assert.equal(score.popups.length, 0);
});

test('best records time when beaten, survives ties, excludes practice and debug edits', () => {
  const store = { getItem(key) { return this[key]; }, setItem(key, value) { this[key] = value; } };
  assert.equal(loadBest(store), null);
  const score = new Scoring();
  score.step(30, 325, [], 1);
  score.pass(0, 325);
  const best = score.updateBest(null, store);
  assert.deepEqual(best, { score: 150, seconds: 30, pointsPerMinute: 300 });
  score.step(3, 325, [], 1);
  assert.equal(score.updateBest(best, store), best);
  const practice = new Scoring({}, 'flatOut');
  practice.pass(0, 325);
  assert.equal(practice.updateBest(null, store), null);
  score.pass(1, 100);
  assert.equal(score.updateBest(best, { setItem() { throw Error(); } }).score, 160);
  const next = score.updateBest(best, store);
  assert.equal(next.seconds, 33);
  score.adjust(1);
  assert.equal(score.updateBest(next, store), next);
  assert.deepEqual(loadBest(store), next);
  assert.equal(loadBest({ getItem() { return '{'; } }), null);
});
