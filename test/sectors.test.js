import test from 'node:test';
import assert from 'node:assert/strict';
import { handling, rules, traffic } from '../src/config.js';
import { lateralLimit } from '../src/highway.js';
import { brakeTravel, rollingDrive, sampleHz } from '../src/path.js';
import { Traffic } from '../src/traffic.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { congestion, trafficMap } from '../src/ui/trafficMap.js';
import { cannotCoast, clean, opening } from '../scripts/threads.js';
import { survey } from '../scripts/roadSurvey.js';

const { suv, sedan, bus } = traffic.vehicles;
const dt = 1 / 120;
function approach(seed) {
  const drive = rollingDrive();
  drive.speed = handling.topSpeedKmh / 3.6;
  drive.throttle = 1;
  return { drive, run: new Traffic(seededRandom(seed), 'dense', drive) };
}

test('braking envelopes reproduce the continuous 325 km/h reference and account for closing rate', () => {
  for (const [target, seconds, metres] of [[220, 2.025, 153], [160, 3.3, 220], [100, 4.65, 269]]) {
    const result = brakeTravel(325, target, 30);
    assert.ok(Math.abs(result.seconds - seconds) < 0.01);
    assert.ok(Math.abs(result.metres - metres) < 0.5);
    assert.ok(Math.abs(result.closing - (result.metres - 30 * seconds)) < 0.01);
    assert.ok(brakeTravel(325, target, 30, 1).closing > result.closing + 60);
    assert.ok(brakeTravel(325, target, 25).closing > result.closing);
  }
});

test('Dense 14 and 26 require a brake from the limiter even with a perfect line', () => {
  for (const seed of [14, 26]) {
    const { run, drive } = approach(seed);
    const f = run.forks[0];
    const { first, spacing, reveal, pedal, shift, side } = f.brake;
    assert.ok(cannotCoast(f, 325));
    assert.ok((pedal - reveal) / sampleHz >= traffic.reactionSeconds);
    assert.ok(first + spacing - f.fast.points[reveal].at <= traffic.sightMetres);
    const gate = (z, sign) => {
      const occupied = f.cars.filter(c => Math.abs(c.spawn - z) <= c.type.length / 2 - rules.endInset);
      assert.equal(occupied.length, 3);
      const edges = occupied.map(c => {
        const w = (c.type.width + rules.playerWidth) / 2 - 2 * rules.sideInset;
        return [sign * c.x - w, sign * c.x + w];
      }).sort((a, b) => a[0] - b[0]);
      let edge = -lateralLimit;
      for (const [low, high] of edges) {
        assert.ok(low < edge, 'a clean bypass would invalidate the braking bound');
        edge = Math.max(edge, high);
      }
      return edge;
    };
    assert.ok(Math.abs(gate(first, side) + gate(first + spacing, -side) - shift) < 1e-6);
    const view = survey(drive, run, false);
    view.group(f);
    let tick = 0;
    for (const p of f.fast.points) for (let i = 0; i < 120 / sampleHz; i++) {
      const { speed, distance, lateralSpeed } = drive;
      drive.step(dt, p.input);
      run.step(dt, drive, drive.distance - distance);
      view.update(++tick, speed, lateralSpeed);
      assert.ok(!run.hit && !run.nudge);
    }
    const sight = view.finish();
    assert.equal(sight.warnings, 1);
    assert.deepEqual(sight.brakeObscured, []);
  }
});

test('a thread requires two relevant sides, simultaneous body room and two clean exits', () => {
  const car = { lane: 1, x: -2.35, type: sedan, passed: true, closest: 0.4 };
  const other = { lane: 2, x: 2.35, type: suv, passed: true, closest: 0.5 };
  assert.ok(opening(car, other, 2) && opening(car, other, 6));
  assert.ok(!opening(car, other, 15));
  assert.ok(!opening(car, { ...other, x: 6 }, 0));
  assert.ok(!opening(car, { ...other, x: 0 }, 0));
  assert.ok(clean(car, other));
  assert.ok(!clean(car, { ...other, passed: false }));
  assert.ok(!clean(car, { ...other, overlapped: true }));
});

test('individual drivers approach a slower bus progressively and keep a bumper reserve', () => {
  const road = new Traffic(seededRandom(1), 'dense', { speed: 0 });
  const follower = { lane: 1, type: sedan, speed: 37, desiredSpeed: 37, at: 0, floor: 15 };
  const leader = { lane: 1, type: bus, speed: 27, desiredSpeed: 27, at: 80, floor: 12, gap: 20 };
  road.cars = [follower, leader];
  for (let i = 0; i < 15 / dt; i++) {
    const before = follower.speed;
    road.moveCars(dt);
    assert.ok(before - follower.speed <= (traffic.followDecel + 0.1) * dt + 1e-6);
    assert.ok(leader.at - follower.at >= 20 + (sedan.length + bus.length) / 2 - 1e-6);
  }
  assert.ok(Math.abs(follower.speed - leader.speed) < 0.01);
});

test('congestion depends on the moving road and responds to occupancy, spacing and speed', () => {
  const cars = [0, 1, 2, 3].map(lane => ({ lane, type: suv, speed: 26, ahead: 120 + lane * 3 }));
  assert.equal(congestion(cars, 300), 0);
  assert.ok(congestion(cars, 125) > 0.85);
  assert.ok(congestion(cars.slice(0, 2), 125) < congestion(cars, 125));
  const spread = cars.map(c => ({ ...c, ahead: 80 + c.lane * 30 }));
  assert.ok(congestion(spread, 125) < congestion(cars, 125));
  assert.ok(congestion(spread.map(c => ({ ...c, speed: 40 })), 125) < congestion(spread, 125));
});

test('map redraws are throttled by simulation time and reset on a replacement road', () => {
  let draws = 0;
  const ctx = new Proxy({ clearRect() { draws++; }, createLinearGradient() { return { addColorStop() {} }; } },
    { get: (o, k) => o[k] ?? (() => {}) });
  const draw = trafficMap({ getContext: () => ctx, style: { setProperty() {} } });
  const run = { cars: [], time: 0 };
  draw(run);
  draw(run);
  run.time += dt;
  draw(run);
  assert.equal(draws, 1);
  run.time++;
  draw(run);
  draw({ time: 0, cars: [] });
  assert.equal(draws, 3);
});
