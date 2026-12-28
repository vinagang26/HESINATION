import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { GameState } from '../src/game/gameState.js';
import { Opening } from '../src/game/opening.js';
import { camera, menu, police, wind } from '../src/config.js';
import { Chase } from '../src/chase.js';
import { rollingDrive } from '../src/path.js';
import { copLength, copWidth } from '../src/police/copAI.js';

test('launch, timed intro, pause and resume only enter a fresh run once', () => {
  const changes = [];
  const game = new GameState((to, from) => changes.push([from, to]));
  assert.equal(game.state, 'MENU');
  assert.equal(game.pause(), false);
  assert.equal(game.skip(), false);
  assert.equal(game.restart(100), false);
  assert.equal(game.advance(10, 3), false);
  assert.equal(game.play(), true);
  assert.equal(game.play(), false);
  assert.equal(game.pause(), false);
  assert.equal(game.end('caught', 500), false);
  for (let i = 0; i < 359; i++) assert.equal(game.advance(1 / 120, 3), false);
  assert.equal(game.advance(1 / 120, 3), true);
  assert.equal(game.skip(), false);
  assert.equal(game.restart(1000), false);
  assert.equal(game.pause(), true);
  assert.equal(game.pause(), false);
  assert.equal(game.end('crash', 1100, 0.6), false);
  assert.equal(game.resume(), true);
  assert.deepEqual(changes, [
    ['MENU', 'CINEMATIC'], ['CINEMATIC', 'PLAYING'],
    ['PLAYING', 'PAUSED'], ['PAUSED', 'PLAYING'],
  ]);
});

test('pause Back and end Menu both replay the skippable intro on Play', () => {
  const game = new GameState();
  for (const exit of ['pause', 'caught', 'crash']) {
    assert.equal(game.play(), true);
    assert.equal(game.state, 'CINEMATIC');
    assert.equal(game.elapsed, 0);
    assert.equal(game.advance(0.5, 3), false);
    assert.equal(game.skip(), true);
    assert.equal(game.playing, true);
    assert.equal(game.toMenu(), false);
    if (exit === 'pause') game.pause();
    else game.end(exit, 1000, 0.6);
    assert.equal(game.toMenu(), true);
    assert.equal(game.state, 'MENU');
    assert.equal(game.restart(9999), false);
  }
});

test('crash keeps its freeze, capture can restart immediately, both bypass the intro', () => {
  const game = new GameState();
  game.play();
  game.skip();
  for (const reason of ['crash', 'caught']) {
    assert.equal(game.end(reason, 1000, 0.6), true);
    assert.equal(game.state, 'END');
    assert.equal(game.pause(), false);
    assert.equal(game.resume(), false);
    assert.equal(game.play(), false);
    if (reason === 'crash') assert.equal(game.restart(1599), false);
    assert.equal(game.restart(reason === 'crash' ? 1600 : 1000), true);
    assert.equal(game.state, 'PLAYING');
    assert.equal(game.restart(2000), false);
  }
});

test('the menu cruises straight on the rolling drive and keeps the cop hidden', () => {
  const opening = new Opening();
  opening.reset();
  const { drive } = opening;
  const lane = drive.x;
  for (let i = 0; i < 1200; i++) opening.step(1 / 120, false);
  assert.equal(drive.x, lane);
  assert.equal(drive.travel, drive.distance);
  assert.ok(Math.abs(drive.distance - 10 * menu.menuSpeedKmh / 3.6) < 1);
  assert.ok(drive.pitch !== 0);
  opening.pose(new GameState(), new Chase(camera, wind));
  assert.equal(opening.cop.visible, false);
});

test('the fly-by holds the whole cruiser in frame and returns to the launch view and gap', () => {
  const opening = new Opening();
  opening.reset();
  const chase = new Chase(camera, wind);
  chase.setFovOffset(8);
  const launch = rollingDrive();
  chase.x = launch.x;
  chase.update(0, launch);
  const game = new GameState();
  game.play();
  const { duration, hold, returnTime } = menu.cinematic;
  const arrival = duration - returnTime - hold;
  for (const aspect of [9 / 16, 1, 4 / 3, 16 / 9, 21 / 9]) {
    chase.resize(aspect);
    for (let i = 0; i <= 100; i++) {
      game.elapsed = arrival * 0.6 + (arrival * 0.4 + hold) * i / 100;
      const view = opening.pose(game, chase);
      view.updateMatrixWorld();
      const cop = opening.cop;
      assert.ok(cop.visible);
      for (const x of [-copWidth / 2, copWidth / 2]) {
        for (const z of [-copLength / 2, copLength / 2]) {
          for (const y of [0, 1.6]) {
            const point = new Vector3(cop.x + x, y, cop.z + z).project(view);
            assert.ok(point.toArray().every(n => Math.abs(n) < 1));
          }
        }
      }
    }
  }
  game.elapsed = duration;
  const view = opening.pose(game, chase);
  assert.equal(opening.cop.gap, police.levels[1].startGapM);
  assert.ok(view.position.distanceTo(chase.camera.position) < 0.001);
  assert.ok(view.quaternion.angleTo(chase.camera.quaternion) < 0.001);
  assert.equal(view.fov, chase.camera.fov);
});
