import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { buildRoadside } from '../src/roadside.js';
import { halfWidth } from '../src/highway.js';
import { blurWorld } from '../src/motionBlur.js';

test('roadside batches roll over behind the camera and resume at the current distance', () => {
  const world = blurWorld(new Scene());
  const move = buildRoadside(world, halfWidth);
  const positions = distance => {
    move(distance, distance % 10);
    return world.children.flatMap(mesh => {
      assert.ok(mesh.isInstancedMesh && mesh.visible && mesh.layers.isEnabled(1));
      return Array.from({ length: mesh.count }, (_, i) =>
        mesh.position.z + mesh.instanceMatrix.array[i * 16 + 14]);
    });
  };
  const initial = positions(0);
  let before = initial;
  for (let distance = 10; distance <= 400; distance += 10) {
    const after = positions(distance);
    after.forEach((z, i) => {
      if (z < before[i]) assert.ok(before[i] > 10 && z < -360);
      else assert.ok(Math.abs(z - before[i] - 10) < 0.0001);
    });
    before = after;
  }
  assert.deepEqual(before, initial);
  const expected = positions(37);
  move(500, 0, false);
  assert.ok(world.children.every(mesh => !mesh.visible));
  assert.deepEqual(positions(1237), expected);
  assert.deepEqual(positions(0), initial);
});
