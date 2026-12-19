import assert from 'node:assert/strict';
import test from 'node:test';
import { Scoring, loadBest, localSpeed } from '../src/scoring.js';

function listen(score) {
  const events = [];
  for (const name of ['pass', 'paint', 'streakStarted', 'streakBroken']) {
    score.addEventListener(name, event => events.push(event.detail ?? event.type));
  }
  return events;
}

test('additive awards clamp clearance and speed, and emit the actual pass data', () => {
  const score = new Scoring();
  const events = listen(score);
  score.pass(1.001, 325);
  score.pass(1, 90);
  score.pass(0.5, 212.5);
  score.pass(-0.1, 350);
  score.pass(0, 325);
  score.paint();
  assert.deepEqual(events, [
    'streakStarted',
    { points: 100, clearance: 1, speed: 90 },
    { points: 250, clearance: 0.5, speed: 212.5 },
    { points: 400, clearance: 0, speed: 350 },
    { points: 400, clearance: 0, speed: 325 },
    { points: 50 },
  ]);
  assert.equal(score.streak, 4);
  assert.equal(score.score, 1200);
});

test('setup bonuses use the lowest combined percentage driven so far, even between awards', () => {
  const setup = { manual: true, assists: false };
  const score = new Scoring(setup);
  const events = listen(score);
  function change(manual, assists) {
    Object.assign(setup, { manual, assists });
    score.step(0.1, 325, [], [], 100);
  }
  score.paint();
  change(false, false);
  score.pass(0, 325);
  change(true, true);
  change(true, false);
  score.paint();
  change(false, true);
  change(true, false);
  score.pass(1, 100);
  score.paint();
  assert.deepEqual(events.map(e => e.points).filter(Boolean), [65, 480, 55, 100, 50]);
  assert.equal(score.score, 750);
});

test('only passes start or refresh a streak and breaking it never deducts points', () => {
  const score = new Scoring();
  const events = listen(score);
  score.paint();
  score.pass(1, 100);
  score.step(4.7, 180, [], [], 140);
  score.pass(1, 100);
  score.step(4.7, 180, [], [], 140);
  score.paint();
  assert.equal(score.streak, 2);
  score.step(0.1, 180, [], [], 140);
  score.step(8, 0, [], [], 140);
  assert.equal(score.streak, 0);
  assert.equal(score.score, 300);
  score.pass(1, 100);
  assert.deepEqual(events.filter(e => typeof e === 'string'), ['streakStarted', 'streakBroken', 'streakStarted']);
});

test('median includes the window endpoints and retired traffic, with section fallback', () => {
  const car = (ahead, speed) => ({ ahead, speed: speed / 3.6 });
  const cars = [car(-40.01, 50), car(0, 90), car(80, 160), car(80.01, 300)];
  assert.equal(localSpeed(cars, [], 140), 125);
  assert.equal(localSpeed(cars, [car(-40, 108)], 140), 108);
  assert.equal(localSpeed([], [], 140), 140);
  const score = new Scoring();
  score.pass(1, 200);
  score.step(1, 134, cars, [], 90);
  assert.equal(score.streak, 1);
  score.step(0.1, 135, cars, [], 90);
  score.step(1, 149, [], [], 140);
  assert.equal(score.streak, 1);
  score.step(1 / 120, 149, [], [], 140);
  assert.equal(score.streak, 0);
  assert.equal(score.score, 167);
});

test('only three recent popups remain, with independent expiry', () => {
  const score = new Scoring();
  score.pass(1, 100);
  score.paint();
  score.step(0.5, 200, [], [], 140);
  score.pass(0, 325);
  score.paint();
  assert.deepEqual(score.popups.map(p => p.points), [50, 400, 50]);
  score.step(0.75, 200, [], [], 140);
  assert.deepEqual(score.popups.map(p => p.points), [400, 50]);
  score.step(0.5, 200, [], [], 140);
  assert.equal(score.popups.length, 0);
});

test('best stores the same run’s score, time and rate, excluding forced starts and debug edits', () => {
  const store = { getItem(key) { return this[key]; }, setItem(key, value) { this[key] = value; } };
  assert.equal(loadBest(store), null);
  const score = new Scoring();
  assert.equal(score.pointsPerMinute, 0);
  score.step(30, 325, [], [], 140);
  score.pass(0, 325);
  const best = score.finish(null, store);
  assert.deepEqual(best, { score: 400, seconds: 30, pointsPerMinute: 800 });
  for (const mode of ['easy', 'medium', 'hard', 'mix']) {
    const practice = new Scoring({}, mode);
    practice.pass(0, 325);
    practice.paint();
    assert.equal(practice.finish(best, store), best);
  }
  const other = new Scoring();
  other.step(1, 325, [], [], 140);
  other.pass(0, 325);
  assert.equal(other.finish(best, store), best);
  other.adjust(1);
  assert.equal(other.score, 5400);
  assert.equal(other.finish(best, store), best);
  other.adjust(-1);
  other.adjust(-1);
  assert.equal(other.score, 0);
  assert.deepEqual(loadBest(store), best);
  assert.equal(loadBest({ getItem() { return '{'; } }), null);
  score.paint();
  assert.equal(score.finish(best, { setItem() { throw Error(); } }).score, 450);
});
