import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { Scene } from 'three';
import { startAttempt } from '../src/game/attempt.js';
import { GameState } from '../src/game/gameState.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { sampleHz } from '../src/path.js';
import { copModel } from '../src/police/copModel.js';
import { Scoring, loadBest, trackBest } from '../src/scoring.js';
import { congestion } from '../src/ui/trafficMap.js';

test('mode is selected only from the menu and survives pause, crash and repeated retries', () => {
  const game = new GameState();
  assert.equal(game.play('unknown'), false);
  for (const mode of ['main', 'endless', 'main', 'endless']) {
    const main = mode === 'main';
    assert.equal(game.mode, null);
    assert.ok(game.play(mode));
    assert.equal(game.state, main ? 'CINEMATIC' : 'PLAYING');
    assert.equal(game.skip(), main);
    for (let i = 0; i < 3; i++) {
      assert.ok(game.pause());
      assert.equal(game.play(main ? 'endless' : 'main'), false);
      assert.ok(game.resume());
      assert.equal(game.mode, mode);
      assert.equal(game.pursuit, main);
      if (!main) assert.equal(game.end('caught', 0), false);
      assert.ok(game.end('crash', 0, 0.6));
      assert.equal(game.mode, mode);
      assert.equal(game.restart(599), false);
      assert.ok(game.restart(600));
      assert.ok(game.playing);
      assert.equal(game.mode, mode);
    }
    if (main) assert.ok(game.end('caught', 0));
    else assert.ok(game.pause());
    assert.ok(game.toMenu());
  }
});

function launch(mode, seed = 42) {
  const game = new GameState();
  game.play(mode);
  game.skip();
  return startAttempt(game, {}, null, null, seededRandom(seed));
}

test('identical rolling launches, traffic, minimap inputs and awards, only Main simulates a patrol', () => {
  const main = launch('main'), endless = launch('endless');
  assert.equal(main.cop.stars, 1);
  assert.equal(endless.cop, null);
  for (const { drive, run, cop } of [main, endless]) {
    assert.equal(drive.speed * 3.6, 200);
    assert.ok(run.cars.length);
    assert.equal(run.patrol, cop);
    assert.equal(getEventListeners(run.scoring, 'pass').length, 0);
    run.scoring.pass(0.2, 200);
  }
  assert.equal(main.cop.speed, main.drive.speed);
  assert.equal(main.run.score, endless.run.score);
  assert.deepEqual(main.run.clock.events, endless.run.clock.events);
  assert.deepEqual(main.run.cars, endless.run.cars);
  for (let z = 0; z <= 360; z += 15) {
    assert.equal(congestion(main.run.cars, z), congestion(endless.run.cars, z));
  }
});

test('Endless keeps driving through Auto sectors with no pursuit even at high score', () => {
  const { drive, run, cop } = launch('endless');
  run.scoring.adjust(10);
  const sectors = new Set();
  let fork = run.forks[0];
  while (run.time < 120) {
    sectors.add(run.section);
    for (const { input } of fork.fast.points) {
      for (let i = 0; i < 120 / sampleHz; i++) {
        const before = drive.distance;
        drive.step(1 / 120, input);
        run.step(1 / 120, drive, drive.distance - before);
        assert.ok(!run.hit);
      }
    }
    fork = run.forks[run.forks.indexOf(fork) + 1];
  }
  assert.ok(sectors.size > 1);
  assert.ok(run.score > 50000);
  assert.equal(cop, null);
  assert.equal(getEventListeners(run.scoring, 'pass').length, 0);
});

test('leaving Main hides the whole cruiser including its lamps and reuses it on return', () => {
  const scene = new Scene();
  const move = copModel(scene);
  const { cop } = launch('main');
  for (let i = 0; i < 5; i++) {
    move(cop, 0);
    assert.ok(scene.children[0].visible);
    move(null);
    let meshes = 0;
    scene.traverseVisible(node => { if (node.isMesh) meshes++; });
    assert.equal(meshes, 0);
    assert.equal(scene.children.length, 1);
  }
});

test('versioned Main and Endless records reload separately and obey the same eligibility rules', () => {
  const legacy = [['hesination.best', '{"score":100,"seconds":5}'],
    ['hesination.best.endless', '{"score":8000,"seconds":44}']];
  const data = new Map(legacy);
  const store = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const records = {};
  function attempt(mode, forced) {
    const score = new Scoring({}, forced);
    score.record = trackBest(score, records, mode, store);
    return score;
  }
  const main = attempt('main'), endless = attempt('endless');
  assert.equal(records.main, null);
  assert.equal(records.endless, null);
  endless.pass(0, 325);
  endless.record.flush();
  assert.equal(loadBest(store), null);
  main.pass(0, 325);
  main.pass(0, 325);
  main.record.flush();
  for (const [key, value] of legacy) assert.equal(data.get(key), value);
  assert.equal(loadBest(store, 'endless').score, 150);
  assert.equal(loadBest(store, 'main').score, 300);
  for (const mode of ['endless', 'main']) {
    const debug = attempt(mode);
    debug.adjust(1);
    debug.pass(0, 325);
    debug.record.flush();
    const practice = attempt(mode, 'dense');
    for (let i = 0; i < 5; i++) practice.pass(0, 325);
    practice.record.flush();
    assert.equal(loadBest(store, mode).score, mode === 'main' ? 300 : 150);
  }
  for (const invalid of ['{', '{"score":-1,"seconds":0}', '{"seconds":1e999,"score":1}']) {
    data.set('hesination.best.endless.v2', invalid);
    assert.equal(loadBest(store, 'endless'), null);
    assert.equal(loadBest(store).score, 300);
  }
});

test('blocked storage keeps per-mode session records through retries', () => {
  const store = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  const records = {};
  for (const mode of ['endless', 'main', 'endless']) {
    const score = new Scoring();
    const best = trackBest(score, records, mode, store);
    if (mode === 'main') assert.equal(records.main, null);
    else score.pass(0, 325);
    best.flush();
  }
  assert.equal(records.endless.score, 150);
});
