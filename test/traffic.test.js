import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Frustum, Matrix4, Scene } from 'three';
import { camera, traffic, handling, rules, wind } from '../src/config.js';
import { Chase } from '../src/chase.js';
import { fleet } from '../src/vehicles.js';
import { types } from '../src/scatter.js';
import { Traffic } from '../src/traffic.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { pathOverlay } from '../src/pathOverlay.js';
import { Sections } from '../src/sections.js';
import { laneCenters, laneWidth } from '../src/highway.js';

const dt = 1 / 120;
const seeds = Number(process.env.TRAFFIC_SEEDS ?? 24);
function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

function start(seed, speed, name) {
  const drive = rollingDrive();
  drive.speed = speed / 3.6;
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
  let target, dir;
  for (const p of route.points) {
    if (target !== p.target) {
      target = p.target;
      dir = Math.sign(target - drive.x);
    }
    if (dir * (target - drive.x) < 0.85) dir = 0;
    const input = { ...p.input, left: dir < 0, right: dir > 0 };
    for (let j = 0; j < 120 / sampleHz; j++) step(input);
    if (run.hit) return false;
  }
  return true;
}

function checkRoutes(fork) {
  const { paths, cars, profile } = fork;
  assert.equal(paths.length, profile.routes);
  assert.ok(cars.every(c => Number.isFinite(c.x) && Number.isFinite(c.at)));
  for (const c of cars) {
    const offset = Math.abs(c.x - laneCenters[c.lane]);
    assert.ok(offset <= 0.18 + 1e-6);
    assert.ok(offset + c.type.width / 2 + 0.09 < laneWidth / 2); // include mirrors
  }
  const sorted = cars.toSorted((a, b) => a.at - b.at);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i].at - sorted[i - 1].at >= 0.6, 'aligned row');
    if (i >= 2) assert.ok(sorted[i].at - sorted[i - 2].at >= 4.6, 'three abreast');
  }
  for (let i = 1; i < paths.length; i++) {
    const xAt = (path, at) => path.points.find(p => p.at >= at)?.x;
    assert.ok(cars.some(c => c.divider &&
      xAt(paths[i - 1], c.at) < c.x - 1.9 && xAt(paths[i], c.at) > c.x + 1.9),
    'two routes pass through the same gap');
  }
  for (const path of paths) {
    for (const c of cars) {
      for (const p of path.points) {
        if (Math.abs(c.at - p.at) > (c.type.length + rules.playerLength) / 2 + 0.15) continue;
        assert.ok(Math.abs(c.x - p.x) - p.w - c.type.width / 2 >= profile.margin - 1e-6);
      }
    }
    const brakes = path.points.filter((p, j, a) => p.input.brake && !a[j - 1]?.input.brake);
    if (profile.name === 'easy') assert.equal(brakes.length, 0);
  }
}

test('continuous route choices, including automatic transitions at different launch speeds', t => {
  let total = 0;
  const sections = new Set();
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 235, 260, 285][seed % 4], null);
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
  let straight = 0, independent = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 240, 285][seed % 3], name);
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
        const departures = paths.map(p => p.points.findIndex(q => q.input.left || q.input.right));
        if (new Set(departures).size > 1) independent++;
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
        // Test straight shortcuts over a braking interval, without
        // requiring every single junction to block both shoulders.
        if (settings.brakeEvery && laneCenters.some(x => !nearby.some(c =>
          c.at > from && c.at < from + settings.brakeEvery * (handling.topSpeedKmh - traffic.cruiseKmh) / 3.6 &&
          Math.abs(c.x - x) < (rules.playerWidth + c.type.width) / 2 - 2 * rules.sideInset))) straight++;
      } else assert.ok(follow(game, route));
      fork = run.forks[run.forks.indexOf(fork) + 1];
    }
  }
  const density = cars * 100 / metres;
  // Measured on the 180 km/h checkpoint after the initial approach.
  const baseline = { easy: 1.69, medium: 1.83, hard: 2.50 }[name];
  assert.ok(Math.abs(cars / time - baseline) < 0.1 * baseline);
  const percent = open.map(n => +(100 * n / samples).toFixed(1));
  const total = visits.reduce((a, b) => a + b, 0);
  t.diagnostic(JSON.stringify({ density, carsPerSecond: cars / time, samples, percent,
    secondsPerBrake: brakeCount && time / brakeCount, straight, independent }));
  assert.ok(Math.abs(density - settings.density) < 0.1 * settings.density);
  assert.ok(Math.max(...percent) - Math.min(...percent) < 9);
  assert.ok(visits.every(n => n > 0.12 * total));
  assert.ok(independent > seeds * 3);
  if (settings.brakeEvery) {
    assert.ok(Math.abs(time / brakeCount - settings.brakeEvery) < 0.4);
    assert.ok(straight < seeds * 1.5);
  } else assert.equal(brakeCount, 0);
});

test('Mix changes level at each completed stretch and keeps all routes playable', () => {
  const seen = new Set();
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 240, 285][seed % 3], 'mix');
    const { run } = game;
    let f = run.forks[0], previous;
    for (let i = 0; i < 8; i++) {
      checkRoutes(f);
      const name = f.profile.name;
      assert.notEqual(name, previous);
      if (previous === 'easy') assert.equal(name, 'medium');
      previous = name;
      seen.add(name);
      assert.ok(follow(game, f.paths[(i + seed) % f.paths.length]));
      f = run.forks[run.forks.indexOf(f) + 1];
    }
  }
  assert.equal(seen.size, 3);
});

test('every branch can feed every next branch without a lateral reset', () => {
  for (let seed = 1; seed <= seeds; seed++) {
    const game = start(seed, [200, 250, 285][seed % 3], traffic.order[seed % 3]);
    const { run } = game;
    // At high closing speeds the first fork alone can span the lookahead.
    run.distance = run.forks[0].end;
    run.fill(game.drive);
    const [first, second] = run.forks;
    // Reuse one frozen layout across all combinations. Check conservative
    // body envelopes with the real yaw on every physics tick.
    for (const a of first.paths) for (const b of second.paths) {
      const drive = Object.assign(rollingDrive(), game.drive);
      let distance = 0;
      const step = input => {
        const before = drive.distance;
        drive.step(dt, input);
        distance += drive.distance - before - traffic.cruiseKmh / 3.6 * dt;
        const yaw = Math.abs(Math.sin(drive.yaw));
        for (const car of run.cars) {
          if (car.at > distance + 5) break;
          if (Math.abs(car.at - distance) > (rules.playerLength + car.type.length + rules.playerWidth * yaw) / 2) continue;
          assert.ok(Math.abs(car.x - drive.x) > (rules.playerWidth + car.type.width + rules.playerLength * yaw) / 2);
        }
      };
      for (const route of [a, b]) assert.ok(follow({ run, drive, step }, route));
    }
  }
});

test('auto timer uses seconds, respects duration ranges and never skips medium', () => {
  for (let i = 0; i < 128; i++) {
    const clock = new Sections(random(i));
    let lastHard = 0;
    for (let j = 0; j < 21; j++) {
      const current = clock.at();
      assert.equal(current.name, traffic.order[j % 3]);
      const [low, high] = current.duration;
      assert.ok(current.remaining >= low - 0.001 && current.remaining <= high);
      if (current.name === 'hard') {
        const gap = clock.time - lastHard;
        assert.ok(gap >= 30 && gap <= 60);
        lastHard = clock.time;
      }
      const before = clock.at(current.remaining - 0.001);
      clock.advance(current.remaining + 0.0001);
      assert.ok(Math.abs(clock.at().density - before.density) < 0.02);
    }
  }
});

test('braking to a stop preserves section timing and recycles before accelerating again', () => {
  const { drive, run, step } = start(12, 235, null);
  const clock = new Sections(random(12));
  for (let i = 0; i < 120 * 65; i++) {
    step({ brake: true });
    clock.advance(dt);
    if (i % 60 === 0) assert.equal(run.section, clock.at().name);
  }
  assert.equal(drive.speed, 0);
  assert.equal(run.cars.length, 0);
  assert.equal(run.hit, null);
  for (let i = 0; i < 2400 && !run.cars.length; i++) step({ gas: true });
  assert.ok(run.cars[0].ahead >= traffic.firstMetres - 1e-6);
  assert.ok(follow({ drive, run, step }, run.forks[0].paths[1]));
});

test('manual controls and L overlay expose all alternatives without connecting strips', () => {
  const { run, drive } = start(21, handling.topSpeedKmh, null);
  const line = pathOverlay(new Scene());
  for (const name of [...traffic.order, null]) {
    run.force(name, drive);
    assert.equal(run.section, name ?? 'easy');
    assert.ok(run.cars[0].ahead >= traffic.firstMetres);
    line.update(run);
    const { groups, attributes } = line.geometry;
    assert.ok(groups.length >= traffic.sections[run.section].routes);
    const last = groups.at(-1);
    assert.ok(-attributes.position.getZ((last.start + last.count) / 3 + 1) > 58);
  }
});

test('slow re-entry leaves room for both Easy dividers', () => {
  for (const seed of [1649, 2439, 2534]) {
    const rng = random(seed * 17791);
    const drive = rollingDrive();
    drive.speed = (140.1 + 145 * rng()) / 3.6;
    drive.x = 15 * rng() - 7.5;
    const run = new Traffic(rng, null, drive);
    checkRoutes(run.forks[0]);
  }
});

test('a timing correction cannot replace visible cars or discard a receding pack', () => {
  const { run, drive } = start(12, 200, null);
  const cars = run.cars.slice();
  run.step(dt, drive, traffic.cruiseKmh / 3.6 * dt, 20);
  assert.equal(run.section, 'medium');
  for (const c of cars) assert.ok(run.cars.includes(c));
  for (let i = 0; i < 20 / dt && cars[0].ahead < camera.far - 10; i++) {
    run.step(dt, drive, 0);
    assert.equal(run.cars[0], cars[0]);
  }
  assert.ok(cars[0].ahead >= camera.far - 10);
});

test('passed meshes stay assigned until completely behind the widest chase view', () => {
  const scene = new Scene();
  const render = fleet(scene);
  const chase = new Chase(camera, wind);
  chase.resize(32 / 9);
  const cam = chase.camera;
  for (const [i, type] of types.entries()) {
    const { run, drive } = start(42, handling.topSpeedKmh, 'hard');
    const side = i ? -1 : 1;
    drive.throttle = 1;
    drive.lateralSpeed = side * handling.lateralSpeed;
    chase.update(10, drive);
    cam.fov = camera.fovAtSpeed + camera.kickFov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const car = { type, x: drive.x + side * laneWidth, at: 4, ahead: 4, paint: 0, closest: Infinity };
    run.cars.unshift({ ...car, at: -7, ahead: -7 }, car);
    render(run.cars);
    const mesh = scene.children.find(g => g.visible && g.position.z === -4);
    const bounds = new Box3();
    assert.ok(view.intersectsBox(bounds.setFromObject(mesh)));
    for (let tick = 0; tick < 90 && run.cars.includes(car); tick++) {
      run.step(dt, drive, drive.speed * dt);
      render(run.cars);
      if (!run.cars.includes(car)) break;
      assert.ok(mesh.visible);
      assert.equal(mesh.position.z, -car.ahead);
      bounds.setFromObject(mesh);
    }
    assert.ok(!run.cars.includes(car));
    assert.ok(!view.intersectsBox(bounds.expandByScalar(2)));
    assert.ok(!mesh.visible);
  }
});
