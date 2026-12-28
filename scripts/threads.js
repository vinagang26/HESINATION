import { handling, rules, traffic } from '../src/config.js';
import { lateralLimit } from '../src/highway.js';
import { responseKmh } from '../src/drive.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { snapshot } from './roadSurvey.js';

const hz = 120, dt = 1 / hz;
const span = c => (c.type.length + rules.playerLength) / 2;
const stagger = traffic.threadStagger ?? 8;
const width = traffic.threadMaxGap ?? 0.75;
const decision = traffic.commitmentSeconds ?? 0.8;

export function opening(a, b, dz) {
  const spare = Math.abs(a.x - b.x) - (a.type.width + b.type.width) / 2 - rules.playerWidth;
  return Math.abs(a.lane - b.lane) === 1 && spare > 0 && spare <= width * 2 &&
    Math.abs(dz) <= Math.min(stagger, span(a) + span(b) - 0.5);
}

// At this arrival a continuous blocked interval must reach BOTH rails.
// The outer cars can separate at a later, slower arrival.
export function outsideBlocked(left, right, cars) {
  const radius = c => (rules.playerWidth + c.type.width) / 2 - 2 * rules.sideInset;
  return [left, right].every((car, i) => cars.some(other =>
    other !== car && other !== left && other !== right &&
    (i ? other.x : -other.x) + radius(other) >= lateralLimit &&
    Math.abs(car.x - other.x) < radius(car) + radius(other) &&
    Math.abs(car.at - other.at) < (car.type.length + other.type.length) / 2 - 2 * rules.endInset));
}

export function clean(a, b) {
  return [a, b].every(c => c.passed && !c.overlapped && c.closest >= 0 && c.closest <= 1);
}

// A separate forward simulation for each pair. Preserve yaw, incoming
// lateral momentum, surrounding leaders and all normal collision rules.
export function probe(drive, road, a, b) {
  const trial = snapshot(drive, road);
  const left = trial.run.cars[road.cars.indexOf(a)], right = trial.run.cars[road.cars.indexOf(b)];
  const target = (left.x + right.x) / 2 + (left.type.width - right.type.width) / 4;
  let between = false;
  for (let i = 0; i < 2.4 * hz; i++) {
    const d = trial.drive;
    const dx = target - d.x - 0.1 * d.lateralSpeed - 0.25 * d.turn;
    if (!trial.step({ gas: true, left: dx < -0.085, right: dx > 0.085 })) return false;
    if (Math.abs(left.ahead) < span(left) && Math.abs(right.ahead) < span(right) &&
        left.x < d.x && d.x < right.x && opening(left, right, left.at - right.at)) between = true;
    if (left.passed && right.passed) return between && clean(left, right);
  }
  return false;
}

// Upper bound on lateral travel at the chosen commitment point. Even
// instantaneous steering cannot exceed this acceleration and speed envelope.
export function reach(p, side, car, drive) {
  const t = decision + 1 / sampleHz + Math.max(0, car.ahead) / Math.max(1, drive.speed - car.speed);
  const speed = side * p.v;
  const fade = Math.min(1, responseKmh(p.speed * 3.6, handling) / handling.referenceKmh);
  const cap = handling.lateralSpeed * (1 - handling.highSpeedFade * fade ** 2);
  const accel = handling.lateralAccel;
  const ramp = Math.min(t, Math.max(0, cap - speed) / accel);
  return speed * ramp + accel * ramp * (ramp + dt) / 2 + cap * (t - ramp);
}

// Give a hypothetical driver every advantage. Start coasting with zero
// residual throttle at the first decision sample. Allow instantaneous
// steering at the lateral limit. This upper-bounds the time between the
// two moving cross-sections. Failure is sufficient, success inconclusive.
export function cannotCoast(f, kmh) {
  const d = rollingDrive();
  d.speed = kmh / 3.6;
  const first = f.brake.first - f.fast.points[f.brake.reveal].at;
  const second = first + f.brake.spacing;
  let z = 0, x = 0;
  for (let i = 0; i < 12 * hz; i++) {
    d.step(dt, {});
    z += (Math.sqrt(Math.max(0, d.speed ** 2 - handling.lateralSpeed ** 2)) - f.flow) * dt;
    if (z >= first) {
      const t = d.speed * 3.6;
      // Fade is bounded by the slower endpoint or the limiter.
      const lower = Math.min(1, responseKmh(t, handling) / handling.referenceKmh);
      x += handling.lateralSpeed * (1 - handling.highSpeedFade * lower ** 2) * dt;
    }
    if (z >= second) return x + handling.lateralSpeed * dt < f.brake.shift;
  }
  return false;
}
