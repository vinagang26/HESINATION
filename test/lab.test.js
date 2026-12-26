import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as config from '../src/config.js';
import { fields, loadVariants } from '../src/lab/variantLoader.js';
import { createLab } from '../src/lab/labState.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { Traffic } from '../src/traffic.js';
import { courseStart, courseSeed, seededRandom, courseKmh } from '../src/lab/labCourse.js';

const samples = loadVariants(Object.fromEntries(readdirSync('lab/variants')
  .filter(file => /^0[123]-/.test(file))
  .map(file => [file, JSON.parse(readFileSync('lab/variants/' + file))])));

function replay(seed, reference) {
  const drive = rollingDrive();
  drive.speed = courseKmh / 3.6;
  drive.selectAutoGear();
  class Course extends Traffic {
    constructor() {
      super(seededRandom(seed), null, drive);
    }
    force(name, player) {
      if (reference) courseStart(this, player, reference);
      super.force(name, player);
    }
  }
  const run = new Course();
  const layout = [];
  let fork = run.forks[0];
  while (run.time < 60) {
    layout.push(fork.cars.map(c => [c.x, c.at, c.speed, c.type.label]));
    let target, dir;
    for (const p of (reference ? fork.fast : fork.paths[0]).points) {
      if (target !== p.target) {
        target = p.target;
        dir = Math.sign(target - drive.x);
      }
      if (dir * (target - drive.x) < 0.85) dir = 0;
      const input = { ...p.input, left: dir < 0, right: dir > 0 };
      for (let j = 0; j < 120 / sampleHz; j++) {
        const before = drive.distance;
        drive.step(1 / 120, input);
        run.step(1 / 120, drive, drive.distance - before);
        assert.ok(!run.hit, 'seed ' + seed + ' at ' + run.time);
      }
    }
    fork = run.forks[run.forks.indexOf(fork) + 1];
  }
  return layout;
}

const baseline = replay(courseSeed, []);
for (const sample of samples) test(sample.name, () => {
  const reference = Object.entries(sample.changes).map(([path, next]) => {
    const { object, key } = fields.get(path);
    const value = object[key];
    object[key] = next;
    return { object, key, value };
  });
  try {
    assert.deepEqual(replay(courseSeed, reference), baseline);
    for (const seed of [courseSeed, 1, 2, 3, 4, 5]) replay(seed);
  } finally {
    for (const { object, key, value } of reference) object[key] = value;
  }
});

test('champion, discard, and close restore independent loaded values', () => {
  const loaded = config.handling.turnInTime;
  config.handling.turnInTime = 0.133;
  try {
    const lab = createLab(samples, () => ({}));
    lab.step(1);
    lab.decide('promote');
    lab.step(1);
    assert.equal(config.handling.turnInTime, 0.133);
    assert.equal(lab.active.id, 'bite');
    lab.decide('discard');
    assert.equal(lab.active.id, 'snap');
    assert.equal(config.handling.turnInTime, samples[0].changes['handling.turnInTime']);
    lab.step(-1);
    assert.equal(lab.active.id, 'calm');
    lab.close();
    assert.equal(config.handling.turnInTime, 0.133);
  } finally {
    config.handling.turnInTime = loaded;
  }
});

test('cached run fields restart on both apply and revert', () => {
  const preset = { ...samples[0], changes: { 'traffic.approachSeconds': 2.1 } };
  const variants = loadVariants({ preset });
  assert.ok(variants[0].restart);
  const original = config.traffic.approachSeconds;
  const starts = [];
  const lab = createLab(variants, () => ({
    input: { clear() {} },
    restart() { starts.push([lab.state.repeatSeed, config.traffic.approachSeconds]); },
  }));
  lab.step(1);
  lab.compare();
  assert.deepEqual(starts, [[true, 2.1], [true, original]]);
  assert.throws(() => loadVariants({ bad: { ...preset, changes: { 'missing.field': 2 } } }));
});

test('course resets speed, gear and traffic random stream', () => {
  const drive = rollingDrive();
  const start = () => courseStart({}, drive, []);
  const rng = start();
  assert.equal(drive.speed, 250 / 3.6);
  const gear = drive.gear;
  const first = [rng(), rng(), rng()];
  drive.speed = 0;
  drive.gear = 1;
  const again = start();
  assert.equal(drive.gear, gear);
  assert.deepEqual([again(), again(), again()], first);
});
