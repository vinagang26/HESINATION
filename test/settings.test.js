import test from 'node:test';
import assert from 'node:assert/strict';
import { GameClock } from '../src/clock.js';
import { Chase } from '../src/chase.js';
import { camera, wind } from '../src/config.js';
import { rollingDrive } from '../src/path.js';

test('render caps leave the same fixed-step driving trace at different refresh rates', () => {
  let reference;
  for (const hz of [30, 60, 120, 144]) {
    for (const fps of [30, 60, 120, 0]) {
      const clock = new GameClock();
      const drive = rollingDrive();
      const trace = [];
      let renders = 0;
      for (let frame = 0; frame <= hz * 3; frame++) {
        const time = frame * 1000 / hz;
        clock.advance(time, dt => {
          const i = trace.length;
          drive.step(dt, { gas: i < 210, brake: i >= 260, right: i < 45, left: i >= 140 && i < 200 });
          trace.push([drive.speed, drive.distance, drive.x, drive.yaw]);
        });
        if (clock.shouldRender(time, fps)) renders++;
      }
      assert.equal(renders, 1 + 3 * Math.min(hz, fps || hz));
      assert.equal(trace.length, 360);
      reference ??= trace;
      assert.deepEqual(trace, reference);
    }
  }
});

test('resuming skips paused time and keeps the fractional physics step', () => {
  const clock = new GameClock();
  let ticks = 0;
  const step = () => { ticks++; };
  clock.advance(0, step);
  clock.advance(5, step);
  clock.resync();
  clock.advance(10005, step);
  assert.equal(ticks, 0);
  clock.advance(10010, step);
  assert.equal(ticks, 1);
});

test('FOV offset follows speed through acceleration and braking, including after reset', () => {
  const normal = new Chase(camera, wind);
  const adjusted = new Chase(camera, wind);
  const drive = rollingDrive();
  adjusted.setFovOffset(12);
  for (let i = 0; i < 360; i++) {
    drive.step(1 / 120, { gas: i < 180, brake: i >= 180 });
    for (const chase of [normal, adjusted]) chase.update(1 / 120, drive);
    assert.equal(adjusted.camera.fov, normal.camera.fov + 12);
  }
  adjusted.setFovOffset(-10);
  assert.equal(adjusted.camera.fov, normal.camera.fov - 10);
  adjusted.reset();
  adjusted.update(0, drive);
  assert.equal(adjusted.camera.fov, camera.fov - 10);
});
