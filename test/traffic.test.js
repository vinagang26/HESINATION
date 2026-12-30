import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Frustum, Matrix4, Scene } from 'three';
import { camera, traffic, handling, rules, scoring, wind } from '../src/config.js';
import { Chase } from '../src/chase.js';
import { fleet } from '../src/vehicles.js';
import { headway, types, visible } from '../src/scatter.js';
import { Traffic } from '../src/traffic.js';
import { rollingDrive, sampleHz, steering } from '../src/path.js';
import { pathOverlay } from '../src/pathOverlay.js';
import { Sections } from '../src/sections.js';
import { laneCenters, laneWidth, lateralLimit } from '../src/highway.js';
import { CopAI } from '../src/police/copAI.js';

const dt = 1 / 120;
const seeds = Number(process.env.TRAFFIC_SEEDS ?? 24);
function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

function start(seed, speed, name, throttle = 0) {
  const drive = rollingDrive();
  drive.speed = speed / 3.6;
  drive.throttle = throttle;
  const run = new Traffic(random(seed), name, drive);
  function step(input) {
    const before = drive.distance;
    drive.step(dt, input);
    run.step(dt, drive, drive.distance - before);
  }
  return { drive, run, step };
}

// Repeat the same target-based releases as the planner from the actual
// previous exit. Never set x, velocity, distance or suspension at a join.
function follow(game, route) {
  const { drive, step, run } = game;
  for (const p of route.points) {
    const dir = steering(drive, p.target);
    const input = { ...p.input, left: dir < 0, right: dir > 0 };
    for (let j = 0; j < 120 / sampleHz; j++) step(input);
    if (run.hit) return false;
  }
  return true;
}

function checkRoutes(fork) {
  const { paths, cars, profile } = fork;
  assert.ok(paths.length >= 1 && paths.length <= 2);
  assert.ok(cars.every(c => Number.isFinite(c.x) && Number.isFinite(c.at)));
  for (const c of cars) {
    const offset = Math.abs(c.x - laneCenters[c.lane]);
    assert.ok(offset <= traffic.laneOffset + 1e-6);
    assert.ok(offset + c.type.width / 2 + 0.09 < laneWidth / 2); // include mirrors
  }
  // Speeds vary, so compare staggering when drawn and body sweeps
  // at their actual moving positions on each line.
  const sorted = cars.map(c => c.spawn).sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i] - sorted[i - 1] >= traffic.rowOffset - 1e-6);
    if (i >= 2) assert.ok(sorted[i] - sorted[i - 2] >= traffic.rowSpan - 1e-6);
  }
  if (paths.length > 1) {
    assert.ok(paths[1].points.some((p, j) => Math.abs(p.x - paths[0].points[j].x) > rules.playerWidth));
  }
  for (const path of paths) {
    for (const c of cars) {
      const margin = c.feature ? traffic.threadClearance[0] * 0.65 : profile.margin;
      for (const [i, p] of path.points.entries()) {
        const at = c.spawn + (c.desiredSpeed - fork.flow) * (fork.eta + (i + 1) / sampleHz);
        if (Math.abs(at - p.at) > (c.type.length + rules.playerLength) / 2 + 0.15) continue;
        assert.ok(Math.abs(c.x - p.x) - p.w - c.type.width / 2 >= margin - 1e-6);
      }
    }
    assert.equal(path.points.some(p => p.input.brake), !!fork.brake);
  }
}

// Replay all planned inputs. The live game owns speed, position, timing,
// traffic generation and collision checks across every junction.
for (const name of [...traffic.order, null]) test((name ?? 'auto') + ' has a continuous, physically replayable line from 325 km/h', t => {
  const seconds = 60;
  const seen = new Set();
  let count = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const { drive, run, step } = start(seed, 325, name, 1);
    let fork = run.forks[0];
    while (run.time < seconds) {
      seen.add(fork.profile.name);
      for (const { input } of fork.fast.points) {
        if (name === 'flatOut') assert.ok(input.gas && !input.brake);
        for (let i = 0; i < 120 / sampleHz; i++) {
          step(input);
          if (name === 'flatOut') assert.equal(drive.speed, 325 / 3.6);
          assert.equal(run.nudge, 0);
          assert.ok(!run.hit, 'seed ' + seed + ' at ' + run.time + ' s');
        }
      }
      count++;
      fork = run.forks[run.forks.indexOf(fork) + 1];
    }
  }
  if (!name) assert.equal(seen.size, traffic.order.length);
  t.diagnostic(count + ' planned forks in ' + seeds + ' runs of at least ' + seconds + ' s');
});

test('top-speed passes pay independently after bumper clearance and extend a streak', () => {
  const { drive, run, step } = start(19, handling.topSpeedKmh, 'flatOut', 1);
  const type = types[0];
  const side = (rules.playerWidth + type.width) / 2;
  const awards = [];
  run.scoring.addEventListener('pass', event => awards.push(event.detail));
  // First pass enters the scoring window partway through a tick as we
  // steer away. At the end of that tick it will already be too wide.
  drive.lateralSpeed = -4;
  const first = { type, at: type.length / 2 + 0.05, x: drive.x + side + scoring.nearGap - 0.015 };
  const second = { type, at: 13, x: drive.x + side + 0.4 };
  const wide = { type, at: 23, x: drive.x + side + 1.5 };
  const pack = [first, second, wide];
  for (const car of pack) Object.assign(car, { ahead: car.at, closest: Infinity });
  run.cars.unshift(...pack);
  for (let i = 0; i < 90; i++) {
    step({ gas: true });
    assert.ok(!run.hit);
    if (i === 0) assert.ok(first.x - drive.x > side + scoring.nearGap);
    const rear = (type.length + rules.playerLength * Math.cos(drive.yaw)
      + rules.playerWidth * Math.abs(Math.sin(drive.yaw))) / 2;
    const expected = run.distance <= first.at + rear ? 0 : run.distance <= second.at + rear ? 1 : 2;
    assert.equal(run.scoring.streak, expected);
    assert.equal(awards.length, expected);
    assert.equal(run.scoring.passPoints, awards.reduce((sum, a) => sum + a.points, 0));
  }
  assert.ok(pack.every(c => c.passed));
  const total = run.scoring.passPoints;
  for (const award of awards) {
    assert.equal(award.speed, 325);
    assert.equal(award.points, Math.round(60 + 90 * (1 - award.clearance) ** 2));
  }
  // Coast with the pack to hold the streak without another encounter.
  for (let i = 0; i < 6 / dt; i++) run.step(dt, drive, traffic.sections.flatOut.flowSpeed / 3.6 * dt);
  assert.equal(run.scoring.streak, 2);
  assert.equal(run.scoring.passPoints, total);
});

test('continuous route choices, including automatic transitions at different launch speeds', t => {
  let total = 0;
  const sections = new Set();
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 235, 260, handling.topSpeedKmh][seed % 4], null);
    const { run } = game;
    let fork = run.forks[0];
    for (let i = 0; i < 14; i++) {
      checkRoutes(fork);
      sections.add(fork.profile.name);
      const choice = (i + seed) % fork.paths.length;
      assert.ok(follow(game, fork.paths[choice]), 'seed ' + seed + ' fork ' + i);
      total++;
      fork = run.forks[run.forks.indexOf(fork) + 1];
    }
  }
  assert.equal(sections.size, 3);
  t.diagnostic(total + ' consecutive forks across ' + seeds + ' auto runs');
});

// A lane is open if the full player body fits on its centreline here.
// Count overlap once and exclude the run-in.
function survey(cars, from, to, open) {
  let samples = 0;
  for (let z = Math.ceil(from); z < to; z++) {
    samples++;
    for (const [i, x] of laneCenters.entries()) {
      const occupied = cars.some(c =>
        Math.abs(z - c.at) < (rules.playerLength + c.type.length) / 2 &&
        Math.abs(x - c.x) < (rules.playerWidth + c.type.width) / 2);
      if (!occupied) open[i]++;
    }
  }
  return samples;
}

for (const name of traffic.order) test(name + ' balances usable lanes, density and braking', t => {
  const open = laneCenters.map(() => 0);
  const visits = laneCenters.map(() => 0);
  const settings = traffic.sections[name];
  let samples = 0, cars = 0, metres = 0, brakeCount = 0, time = 0;
  let threads = 0, independent = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 240, handling.topSpeedKmh][seed % 3], name);
    const { run } = game;
    let fork = run.forks[0];
    for (let i = 0; i < 6; i++) {
      assert.equal(run.section, name);
      checkRoutes(fork);
      const route = fork.paths[(seed + i) % fork.paths.length];
      if (i) {
        // Include the next join once it has actually been generated.
        const from = fork.start;
        const to = fork.end;
        const before = run.cars.slice();
        const paths = fork.paths;
        if (paths.length > 1) independent++;
        for (const path of paths) for (const p of path.points) {
          const lane = laneCenters.findIndex(x => Math.abs(p.x - x) < laneWidth / 2);
          if (lane >= 0) visits[lane]++;
        }
        cars += fork.cars.length;
        metres += to - from;
        time += fork.seconds;
        brakeCount += route.points.filter((p, j, a) => p.input.brake && !a[j - 1]?.input.brake).length;
        assert.ok(follow(game, route), 'seed ' + seed + ' fork ' + i);
        const nearby = [...new Set([...before, ...run.cars])];
        samples += survey(nearby, from, to, open);
        if (fork.thread) threads++;
      } else assert.ok(follow(game, route));
      fork = run.forks[run.forks.indexOf(fork) + 1];
    }
  }
  const density = cars * 100 / metres;
  const percent = open.map(n => +(100 * n / samples).toFixed(1));
  const total = visits.reduce((a, b) => a + b, 0);
  t.diagnostic(JSON.stringify({ density, carsPerSecond: cars / time, samples, percent,
    secondsPerBrake: brakeCount && time / brakeCount, threads, independent }));
  assert.ok(density > settings.density * 0.80 && density < settings.density * 1.1);
  assert.ok(Math.max(...percent) - Math.min(...percent) < 9);
  assert.ok(visits.every(n => n > 0));
  assert.ok(independent && threads);
  if (!settings.brakeChance) assert.equal(brakeCount, 0);
  else if (seeds >= 24) assert.ok(brakeCount > 0);
});

test('time headways use the requested distributions, including the floor and fork joins', () => {
  for (const name of traffic.order) {
    const profile = traffic.sections[name];
    const rng = random(345);
    let sum = 0;
    for (let i = 0; i < 10000; i++) {
      sum += headway(rng, profile, false);
      const gap = headway(rng, profile, true);
      assert.ok(gap >= profile.between[0] && gap <= profile.between[1]);
    }
    assert.ok(Math.abs(sum / 10000 - profile.headway) < 0.025);
    for (let seed = 1; seed <= seeds; seed++) {
      const { run, drive } = start(seed, handling.topSpeedKmh, name);
      while (run.forks.length < 6) {
        run.distance = run.tail();
        run.fill(drive);
      }
      const last = [], group = [];
      for (const car of run.cars) {
        const a = last[car.lane];
        if (a) {
          const gap = car.at - a.at - (a.type.length + car.type.length) / 2;
          assert.ok(gap >= profile.minGap - 1e-6);
          assert.ok(gap >= car.gap - 1e-6);
          if (car.boundary && !car.feature) {
            const rest = car.gap / car.flow;
            assert.ok(rest >= profile.between[0] - 1e-6 && rest <= profile.between[1] + 1e-6, rest);
          }
        }
        group[car.lane] = car.boundary ? 1 : group[car.lane] + 1;
        assert.ok(group[car.lane] <= traffic.platoonSize[1]);
        last[car.lane] = car;
      }
    }
  }
});

test('a faster follower preserves its bumper gap, even in a single long step', () => {
  const run = new Traffic(random(3), 'flatOut', { speed: 0 });
  const follower = { type: types[3], lane: 1, at: 0, desiredSpeed: 140 / 3.6, floor: 30 };
  const leader = { type: types[4], lane: 1, at: 60, desiredSpeed: 100 / 3.6, gap: 40 };
  run.cars = [follower, leader];
  run.moveCars(10);
  assert.ok(leader.at - follower.at >= 40 + (18 + 12) / 2 - 1e-6);
  run.moveCars(1);
  assert.ok(Math.abs(leader.speed - follower.speed) < 1e-6);
});

test('eye height, vehicle height and lateral separation affect occlusion', () => {
  const eye = { x: 0, at: 0 };
  const target = { type: types[0], x: 0 };
  const blocker = { type: types[3], x: 0, at: 30, speed: 0 };
  const clear = () => visible(eye, target, 65, [blocker], 0, 0, 0);
  assert.equal(clear(), false);
  blocker.type = types[0]; // The cockpit is still blocked.
  assert.equal(clear(), false);
  target.type = types[3];
  assert.equal(clear(), true);
  blocker.type = types[4];
  blocker.x = laneWidth;
  assert.equal(clear(), true);
});

test('a visible roof above an SUV can still hide the rear panel from the driver', () => {
  const eye = { x: 0, chaseX: 0, at: 0 };
  const target = { type: traffic.vehicles.bus, x: 0 };
  const suv = { type: traffic.vehicles.suv, x: 0, at: 27.5, speed: 0 };
  assert.equal(visible(eye, target, 66, [suv], 0, 0, 0), true);
  assert.equal(visible(eye, target, 66, [suv], 0, 0, 0, true), false);
  suv.x = laneWidth;
  assert.equal(visible(eye, target, 66, [suv], 0, 0, 0, true), true);
});

test('Medium Dense paths respect moving vehicle clearances', () => {
  const game = start(42, 200, 'mediumDense');
  let fork = game.run.forks[0];
  for (let i = 0; i < 3; i++) {
    checkRoutes(fork);
    assert.ok(follow(game, fork.paths[i % fork.paths.length]));
    fork = game.run.forks[game.run.forks.indexOf(fork) + 1];
  }
});

test('the same road survives delayed steering regardless of score and pursuit state', () => {
  const a = start(43, 325, null, 1), b = start(43, 325, null, 1);
  b.run.scoring.score = 50000;
  b.run.patrol = new CopAI(b.drive, b.run.scoring);
  const queue = Array(sampleHz / 10).fill({ gas: true });
  let fork = a.run.forks[0], previous;
  const transitions = [];
  while (a.run.time < 60) {
    if (previous && previous.profile.name !== fork.profile.name) {
      transitions.push(fork.profile.name);
      assert.ok(Math.abs(fork.profile.flowSpeed - previous.profile.flowSpeed) <= traffic.flowStepKmh + 1e-8);
    }
    const other = b.run.forks[a.run.forks.indexOf(fork)];
    assert.equal(fork.profile.name, other.profile.name);
    const layout = f => f.cars.map(c => [c.at, c.x, c.lane, c.type.label, c.speed]);
    assert.deepEqual(layout(fork), layout(other));
    for (const point of fork.fast.points) {
      queue.push(point.input);
      const input = queue.shift();
      for (let j = 0; j < 120 / sampleHz; j++) {
        a.step(input);
        b.step(input);
        // Continue the road comparison after capture, as in the offline survey.
        if (b.run.patrol?.caught) b.run.patrol = null;
        assert.ok(!a.run.hit && !b.run.hit);
      }
    }
    previous = fork;
    fork = a.run.forks[a.run.forks.indexOf(fork) + 1];
  }
  assert.ok(transitions.length);
});

for (const [seed, score] of [[22, 0], [8, 15000]]) test('wide Flat Out overtakes allow a valid arrest, seed ' + seed, () => {
  const { drive, run, step } = start(seed, handling.topSpeedKmh, 'flatOut', 1);
  run.scoring.score = score;
  const cop = run.patrol = new CopAI(drive, run.scoring);
  let fork = run.forks[0];
  while (run.time < 60 && !cop.caught) {
    for (const { input } of fork.fast.points) {
      for (let i = 0; i < 120 / sampleHz && !cop.caught; i++) {
        step(input);
        assert.ok(!run.hit);
        assert.equal(drive.speed, handling.topSpeedKmh / 3.6);
        if (run.time < 25) assert.equal(run.score, score + run.scoring.distancePoints);
        if (cop.held) assert.ok(cop.gap >= 0 && cop.gap < 3 && Math.abs(cop.x - drive.x) < 2.01);
      }
      if (cop.caught) break;
    }
    fork = run.forks[run.forks.indexOf(fork) + 1];
  }
  if (seed === 8) assert.equal(run.score, score + run.scoring.distancePoints);
  else assert.ok(run.scoring.passPoints > 0);
  assert.ok(cop.caught && cop.visible);
});

test('a short split can still pass both cars at full throttle in each section', () => {
  for (const name of traffic.order) {
    let passed = false;
    for (let seed = 1; seed <= 200 && !passed; seed++) {
      const { drive, run, step } = start(seed, handling.topSpeedKmh, name);
      while (run.forks.length < 6) {
        run.distance = run.forks.at(-1).end;
        run.fill(drive);
      }
      for (let i = 1; i < run.cars.length; i++) {
        const a = run.cars[i - 1], b = run.cars[i];
        if (Math.abs(a.lane - b.lane) !== 1 || b.at - a.at >= (a.type.length + b.type.length) / 2) continue;
        // Start just behind an overlapping pair, with room for both bumpers.
        const x = (laneCenters[a.lane] + laneCenters[b.lane]) / 2;
        if (run.cars.some(c => c.at > a.at - 10 && c.at < b.at + 10 &&
            Math.abs(c.x - x) < (rules.playerWidth + c.type.width) / 2)) continue;
        drive.x = x;
        drive.throttle = 1;
        run.distance = a.at - (a.type.length + rules.playerLength) / 2;
        for (const car of run.cars) car.ahead = car.at - run.distance;
        while (!run.hit && run.distance < b.at + (b.type.length + rules.playerLength) / 2) step({ gas: true });
        assert.equal(run.hit, null);
        assert.ok(a.passed && b.passed);
        passed = true;
        break;
      }
    }
    assert.ok(passed, name);
  }
});

test('every branch can feed every next branch without a lateral reset', () => {
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 250, handling.topSpeedKmh][seed % 3], traffic.order[seed % 3]);
    const { run } = game;
    // At high closing speeds the first fork alone can span the lookahead.
    run.distance = run.forks[0].end;
    run.fill(game.drive);
    const [first, second] = run.forks;
    // Reuse one frozen layout across all combinations. Check conservative
    // body envelopes with the real yaw on every physics tick.
    for (const a of first.paths) for (const b of second.paths) {
      const drive = Object.assign(rollingDrive(), game.drive);
      let distance = 0, elapsed = 0;
      const step = input => {
        const before = drive.distance;
        drive.step(dt, input);
        elapsed += dt;
        distance += drive.distance - before - first.flow * dt;
        const yaw = Math.abs(Math.sin(drive.yaw));
        for (const car of run.cars) {
          const at = car.at + (car.desiredSpeed - first.flow) * elapsed;
          if (Math.abs(at - distance) > (rules.playerLength + car.type.length + rules.playerWidth * yaw) / 2) continue;
          assert.ok(Math.abs(car.x - drive.x) > (rules.playerWidth + car.type.width + rules.playerLength * yaw) / 2);
        }
      };
      for (const route of [a, b]) assert.ok(follow({ run, drive, step }, route));
    }
  }
});

test('the seeded odometer allows all nine joins, blends them and never starts Dense', () => {
  const joins = new Set(), starts = new Set();
  for (let i = 0; i < 128; i++) {
    const clock = new Sections(random(i)), preview = new Sections(random(i));
    preview.at(30000);
    let last;
    for (let j = 0; j < 21; j++) {
      const current = clock.at();
      if (!j) starts.add(current.name);
      assert.deepEqual(current, preview.at());
      const [low, high] = current.metres;
      assert.ok(current.remaining >= low - 0.001 && current.remaining <= high);
      const before = clock.at(current.remaining - 0.001);
      for (const c of [clock, preview]) c.advance(current.remaining + 0.0001);
      const after = clock.at();
      joins.add(current.name + '-' + after.name);
      assert.ok(last !== current.name || current.name !== after.name);
      last = current.name;
      for (const key of ['density', 'flowSpeed', 'margin', 'threadChance']) {
        assert.ok(Math.abs(before[key] - after[key]) < 0.02);
      }
    }
  }
  assert.deepEqual(starts, new Set(['flatOut', 'mediumDense']));
  assert.equal(joins.size, 9);
});

test('braking to a stop freezes the odometer and recycles before accelerating again', () => {
  const { drive, run, step } = start(12, 235, null);
  const clock = new Sections(random(12));
  for (let i = 0; i < 120 * 65; i++) {
    step({ brake: true });
    clock.advance(drive.distance - clock.distance);
    assert.ok(Math.abs(run.clock.distance - drive.distance) < 1e-6);
    if (i % 60 === 0) assert.equal(run.section, clock.at().name);
  }
  assert.equal(drive.speed, 0);
  assert.equal(run.cars.length, 0);
  assert.equal(run.hit, null);
  for (let i = 0; i < 2400 && !run.cars.length; i++) step({ gas: true });
  assert.ok(run.cars[0].ahead >= traffic.firstMetres - 1e-6);
  assert.ok(follow({ drive, run, step }, run.forks[0].fast));
});

test('manual controls and L overlay expose all alternatives without connecting strips', () => {
  const { run, drive } = start(21, handling.topSpeedKmh, null);
  const line = pathOverlay(new Scene());
  for (const name of [...traffic.order, null]) {
    run.force(name, drive);
    assert.equal(run.section, name ?? new Sections(random(21)).at().name);
    assert.ok(run.cars[0].ahead >= traffic.firstMetres);
    line.update(run);
    const { groups, attributes } = line.geometry;
    assert.ok(groups.length >= run.forks[0].paths.length);
    const last = groups.at(-1);
    assert.ok(-attributes.position.getZ((last.start + last.count) / 3 + 1) > 58);
  }
});

test('re-entry preserves the approach from either side', () => {
  for (const seed of [1395, 1649, 2260, 2439, 2534, 2546]) {
    const rng = random(seed * 17791);
    const drive = rollingDrive();
    drive.speed = (traffic.sections.flatOut.flowSpeed + 0.1 + (handling.topSpeedKmh - traffic.sections.flatOut.flowSpeed - 0.1) * rng()) / 3.6;
    drive.x = 15 * rng() - 7.5;
    const run = new Traffic(rng, null, drive);
    checkRoutes(run.forks[0]);
  }
});

test('a timing correction cannot replace visible cars or discard a receding pack', () => {
  const { run, drive } = start(12, 200, null);
  const cars = run.cars.slice();
  run.step(dt, drive, traffic.sections.flatOut.flowSpeed / 3.6 * dt, 20);
  assert.equal(run.section, new Sections(random(12)).at().name);
  for (const c of cars) assert.ok(run.cars.includes(c));
  for (let i = 0; i < 20 / dt && cars[0].ahead < camera.far - 10; i++) {
    run.step(dt, drive, 0);
    for (const car of cars) assert.ok(run.cars.includes(car));
  }
  assert.ok(cars[0].ahead >= camera.far - 10);
});

test('passed instances stay visible until completely behind the widest chase view', () => {
  const scene = new Scene();
  const render = fleet(scene);
  const chase = new Chase(camera, wind);
  chase.resize(32 / 9);
  const cam = chase.camera;
  for (const [i, type] of types.entries()) {
    const { run, drive } = start(42, handling.topSpeedKmh, 'dense');
    // Isolate retirement from unrelated forward collisions.
    run.cars = [];
    run.fill = () => {};
    const side = i ? -1 : 1;
    drive.throttle = 1;
    drive.lateralSpeed = side * handling.lateralSpeed;
    chase.update(10, drive);
    cam.fov = camera.maxFov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const car = { type, x: drive.x + side * laneWidth, at: 4, ahead: 4, paint: 0, closest: Infinity };
    run.cars.unshift({ ...car, at: -7, ahead: -7 }, car);
    render(run.cars);
    const matrix = new Matrix4();
    const bounds = new Box3();
    function findInstance() {
      bounds.makeEmpty();
      for (const mesh of scene.children) {
        if (!mesh.visible) continue;
        for (let j = 0; j < mesh.count; j++) {
          mesh.getMatrixAt(j, matrix);
          if (Math.abs(matrix.elements[14] + car.ahead) > 1e-5) continue;
          const part = new Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
          bounds.union(part.applyMatrix4(matrix));
        }
      }
      return !bounds.isEmpty();
    }
    assert.ok(findInstance());
    assert.ok(view.intersectsBox(bounds));
    for (let tick = 0; tick < 400 && run.cars.includes(car); tick++) {
      run.step(dt, drive, drive.speed * dt);
      render(run.cars);
      if (!run.cars.includes(car)) break;
      assert.ok(findInstance());
    }
    assert.ok(!run.cars.includes(car));
    assert.ok(!view.intersectsBox(bounds.expandByScalar(2)));
    assert.ok(!findInstance());
  }
});

test('twenty cars across five classes use fifteen pooled colour-pass draws', () => {
  const scene = new Scene();
  const render = fleet(scene);
  const cars = types.flatMap((type, j) => Array.from({ length: 4 }, (_, i) =>
    ({ type, x: j, ahead: 10 + i * 30, paint: i / 4 })));
  render(cars);
  const pool = scene.children.slice();
  assert.equal(pool.length, 15);
  assert.ok(pool.every(m => m.isInstancedMesh && m.count === 4));
  render([]);
  assert.ok(pool.every(m => !m.visible && !m.count));
  render(cars);
  assert.ok(pool.every((m, i) => m === scene.children[i] && m.visible));
});

test('each class uses its own width for near misses', () => {
  for (const type of types) for (const offset of [-0.01, 0.01]) {
    const { drive, run, step } = start(1, handling.topSpeedKmh, 'flatOut', 1);
    const x = drive.x + (rules.playerWidth + type.width) / 2 + scoring.nearGap + offset;
    run.cars = [{ x, at: 0, ahead: 0, type, closest: Infinity }];
    while (!run.hit && !run.cars[0]?.passed) step({ gas: true });
    assert.equal(run.hit, null);
    assert.equal(run.scoring.passPoints, offset < 0 ? 60 : 0, type.label);
  }
});

test('section multiplier scales inherited and overridden class speeds', () => {
  const old = traffic.baseSpeedMultiplier;
  const { sedan } = traffic.vehicles;
  const speed = sedan.speed;
  try {
    traffic.baseSpeedMultiplier = 0.9;
    sedan.speed = 105;
    for (const name of traffic.order) {
      const { run } = start(4, handling.topSpeedKmh, name, 1);
      const profile = traffic.sections[name];
      assert.equal(run.reference, profile.flowSpeed * 0.9 / 3.6);
      for (const c of run.cars) {
        if (c.type === sedan) assert.equal(c.desiredSpeed, 105 * 0.9 / 3.6);
        else assert.ok(Math.abs(c.desiredSpeed * 3.6 - profile.flowSpeed * 0.9) <= traffic.speedVariationKmh + traffic.heavySlowKmh);
      }
    }
  } finally {
    traffic.baseSpeedMultiplier = old;
    sedan.speed = speed;
  }
});

test('L labels all five classes, follows their roofs and reuses sprites', () => {
  const original = globalThis.document;
  const labels = [];
  const ctx = { fillText(text) { labels.push(text); } };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    const line = pathOverlay(new Scene());
    const cars = types.map((type, i) => ({ type, ahead: 15 + i * 12, x: 0 }));
    const run = { cars, forks: [], reference: traffic.sections.flatOut.flowSpeed / 3.6 };
    line.update(run);
    assert.deepEqual(labels, types.map(t => t.label));
    const sprites = line.children.slice();
    for (const [i, sprite] of sprites.entries()) {
      assert.ok(sprite.isSprite && sprite.position.y > types[i].height);
      assert.equal(sprite.position.z, -cars[i].ahead);
    }
    line.update({ ...run, cars: [cars.at(-1)] });
    assert.equal(sprites[0].name, types.at(-1).label);
    assert.ok(sprites.slice(1).every(s => !s.visible));
    assert.equal(line.children.length, types.length);
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});

// Hold a single sedan in the traffic frame and control the closing speed.
function encounter(gap, ahead = 0, side = 1) {
  const { run, drive } = start(1, 200, 'flatOut');
  const type = traffic.vehicles.sedan;
  const width = (type.width + rules.playerWidth) / 2;
  const car = { type, at: ahead, ahead, x: drive.x + side * (width + gap) };
  run.cars = [car];
  function step(closing = 0, yaw = 0) {
    drive.yaw = yaw;
    run.step(dt, drive, (run.reference + closing / 3.6) * dt);
  }
  return { run, drive, car, step, width };
}

test('yaw counts toward minimum clearance, and visible overlap disqualifies the pass', () => {
  for (const gap of [1.1, -0.1]) {
    const { run, drive, car, step } = encounter(gap);
    const yaw = gap > 0 ? 0.1 : 0;
    let pass;
    run.scoring.addEventListener('pass', e => pass = e.detail);
    for (let i = 0; i < 60 && !car.passed; i++) step(60, yaw);
    if (gap < 0) {
      assert.equal(pass, undefined);
      assert.equal(run.scoring.passPoints, 0);
      continue;
    }
    const expected = Math.max(0, gap + (1 - Math.cos(yaw)) * rules.playerWidth / 2
      - Math.sin(yaw) * rules.playerLength / 2);
    assert.ok(Math.abs(pass.clearance - expected) < 1e-6);
    assert.equal(pass.speed, drive.speed * 3.6);
    assert.equal(run.scoring.passPoints, pass.points);
    assert.equal(run.hit, null);
  }
});

test('losing overlap ahead discards an unfinished pass, and slow overtakes do not qualify', () => {
  const { run, car, step } = encounter(0.2);
  step(60);
  assert.ok(car.closest < 0.21);
  for (let i = 0; i < 40; i++) step(-60);
  assert.equal(car.closest, Infinity);
  car.x += 1;
  for (let i = 0; i < 90; i++) step(60);
  assert.ok(car.passed);
  assert.equal(run.scoring.passPoints, 0);
  const slow = encounter(0.2);
  for (let i = 0; i < 160; i++) slow.step(14);
  assert.ok(slow.car.passed);
  assert.equal(slow.run.scoring.passPoints, 0);
});

test('dropping below closing speed mid-pass discards the earlier close gap', () => {
  const { run, car, step } = encounter(0.1);
  step(60);
  assert.ok(car.closest < 0.11);
  step(14);
  assert.equal(car.closest, Infinity);
  car.x += 1;
  for (let i = 0; i < 60 && !car.passed; i++) step(60);
  assert.ok(car.passed);
  assert.equal(run.scoring.passPoints, 0);
});

test('a crash or side contact breaks a live streak without changing pass points', () => {
  for (const gap of [-1, -0.25]) {
    const { run, step } = encounter(gap);
    run.scoring.pass(1, 100);
    step();
    assert.equal(run.scoring.streak, 0);
    assert.equal(run.scoring.passPoints, 10);
  }
});

test('paint nudges away on either side, never scores, and only rearms beyond one metre', () => {
  for (const side of [-1, 1]) {
    const { run, drive, car, step, width } = encounter(-0.25, 0, side);
    const { x, at } = car;
    let kicks = 0;
    run.onPaint = other => { assert.equal(other, car); kicks++; };
    step();
    assert.equal(run.hit, null);
    assert.equal(run.scoring.passPoints, 0);
    assert.equal(run.scoring.streak, 0);
    assert.equal(drive.speed * 3.6, 190);
    assert.equal(drive.yaw, -side * 2 * Math.PI / 180);
    assert.equal(car.x, x);
    assert.equal(car.at, at);
    for (let i = 0; i < 15; i++) step();
    drive.x = x - side * (width + 1);
    step();
    drive.x = x - side * (width - 0.25);
    step();
    assert.equal(run.scoring.passPoints, 0);
    assert.equal(kicks, 1);
    drive.x = x - side * (width + 1.1);
    step();
    drive.x = x - side * (width - 0.25);
    step();
    assert.equal(kicks, 2);
    assert.equal(run.scoring.passPoints, 0);
    assert.equal(run.hit, null);
  }
});

test('a lateral scrape can complete a pass, but deeper intrusion still crashes', () => {
  const safe = encounter(-0.24);
  for (let i = 0; i < 50 && !safe.run.hit; i++) safe.step(60);
  assert.equal(safe.run.hit, null);
  assert.ok(safe.car.passed);
  assert.deepEqual(safe.run.scoring.popups.map(p => p.type), []);
  const deep = encounter(-0.25);
  deep.step();
  deep.drive.x += 0.35;
  deep.step();
  assert.equal(deep.run.hit, deep.car);
  assert.equal(deep.run.scoring.passPoints, 0);
  const edge = encounter(-2 * rules.sideInset - rules.paint.depth);
  edge.step();
  assert.equal(edge.run.hit, edge.car);
  assert.equal(edge.run.scoring.passPoints, 0);
});

test('front and rear impacts crash even when a tick crosses a shallow corner', () => {
  for (const sign of [-1, 1]) for (const gap of [-1.7, -0.22]) {
    const end = (traffic.vehicles.sedan.length + rules.playerLength) / 2 - 2 * rules.endInset;
    const { run, car, step } = encounter(gap, sign * (end + 0.01));
    step(sign * 100);
    assert.equal(run.hit, car);
    assert.equal(run.scoring.passPoints, 0);
  }
});

test('a rotated side normal must be within the paint angle', () => {
  const type = traffic.vehicles.sedan;
  const rear = type.length / 2 - rules.endInset;
  for (const degrees of [34, 36]) {
    const yaw = degrees * Math.PI / 180;
    // Put the NPC's front corner 5 cm into the player's right side.
    const dx = type.width / 2 - rules.sideInset + (rules.playerWidth / 2 - rules.sideInset - 0.05) / Math.cos(yaw);
    const { run, car, step } = encounter(dx - (type.width + rules.playerWidth) / 2, -rear);
    step(0, yaw);
    assert.equal(run.hit, degrees === 34 ? null : car);
    assert.equal(run.scoring.passPoints, 0);
  }
});

test('a previously passed NPC cannot repay after braking and passing it again', () => {
  const { run, step } = encounter(1);
  for (let i = 0; i < 140; i++) step(15);
  assert.equal(run.scoring.passPoints, 24);
  for (let i = 0; i < 80; i++) step(-60);
  for (let i = 0; i < 80; i++) step(60);
  assert.equal(run.scoring.passPoints, 24);
});
