import { handling, traffic, rules } from './config.js';
import { halfWidth, lateralLimit } from './highway.js';

export const types = [
  { width: 1.80, length: 4.52, height: 1.45, roofEnd: 0.72 },
  { width: 1.76, length: 4.14, height: 1.48, roofEnd: 1.24 },
];

// Sweep the entire turning body past both bumpers. The extra longitudinal
// margin covers yaw and the space between consecutive path samples.
function bounds(points, at, type) {
  const reach = (type.length + rules.playerLength) / 2 + 0.55;
  const pad = (Math.max(0, traffic.pathWidth - rules.playerWidth) + type.width) / 2;
  let lo = Infinity, hi = -Infinity;
  for (const p of points) {
    if (p.at < at - reach) continue;
    if (p.at > at + reach) break;
    lo = Math.min(lo, p.x - p.w - pad);
    hi = Math.max(hi, p.x + p.w + pad);
  }
  return [lo, hi];
}

function crowded(cars, at, x, type) {
  const near = [];
  for (const c of cars) {
    const dz = Math.abs(c.at - at);
    if (dz < 0.75) return true;
    // No three silhouettes may overlap at the same longitudinal position.
    if (dz < 4.6) {
      if (near.some(z => Math.abs(c.at - z) < 4.6)) return true;
      near.push(c.at);
    }
    if (dz < (type.length + c.type.length) / 2 + 1.1 &&
        Math.abs(c.x - x) < (type.width + c.type.width) / 2 + 0.45) return true;
  }
  return false;
}

// If A must be passed on its right, B must also be passed on its right
// when even instant full steering cannot reach B's left edge in time.
// Propagate from rail to rail using deliberately undersized hit boxes.
function blocksShortcut(cars, slope) {
  const side = (rules.playerWidth + Math.min(...types.map(t => t.width))) / 2
    - 2 * rules.sideInset - 0.17;
  const length = rules.playerLength + Math.min(...types.map(t => t.length))
    - 4 * rules.endInset - 0.32;
  const stack = cars.filter(c => c.x < -lateralLimit + side);
  const seen = new Set(stack);
  while (stack.length) {
    const a = stack.pop();
    if (a.x > lateralLimit - side) return true;
    for (const b of cars) {
      if (seen.has(b)) continue;
      const free = Math.max(0, Math.abs(b.at - a.at) - length);
      if (b.x - a.x + slope * free < 2 * side) {
        stack.push(b);
        seen.add(b);
      }
    }
  }
  return false;
}

export function scatter(path, cars, start, { enter, exit, end }) {
  const { random } = path;
  const points = path.points.filter(p => p.at >= start - 6);
  const tail = cars.filter(c => c.at > start - 6);
  const count = Math.round((end - start) * traffic.density / 100);
  const top = handling.topSpeedKmh / 3.6;
  const lateral = handling.lateralSpeed * (1 - handling.highSpeedFade);
  const slope = lateral / (Math.sqrt(top ** 2 - lateral ** 2) - traffic.cruiseKmh / 3.6);
  const chaos = traffic.chaos;

  let local;
  function place(at, side, proposed) {
    if (at < start || at >= end || local.length >= tail.length + count) return;
    const type = types[Math.floor(random() * types.length)];
    const [lo, hi] = bounds(points, at, type);
    const limit = halfWidth - type.width / 2 - 0.55;
    const inner = side < 0 ? -lo : hi;
    if (inner > limit) return;
    const x = proposed ?? side * (inner + random() * (limit - inner));
    if (Math.abs(x) > limit || (x > lo && x < hi) || crowded(local, at, x, type)) return;
    const car = { type, at, x, closest: Infinity, passed: false, paint: random() };
    local.push(car);
    return car;
  }

  // Scatter close to the inside of a bend first. Grow loose clumps in
  // either longitudinal direction, then fill the rest of the available road.
  function bunch({ at, side }) {
    const [lo, hi] = bounds(points, at, types[0]);
    let c = place(at, side, (side === 1 ? hi : lo) + side * random() * 0.15);
    for (let i = 0; c && side * c.x < lateralLimit - 1.6 && i < 30; i++) {
      const dz = 4.2 + (random() - 0.5) * 6 * chaos;
      const step = 2.64 + (random() - 0.5) * 0.8 * chaos;
      const x = side * Math.min(lateralLimit - 1.355 + random() * 1.25, side * c.x + step);
      c = place(c.at + (random() < 0.5 ? dz : -dz), side, x) ?? c;
    }
  }

  // Prefer a layout that also catches early steering at less than top
  // speed. Never trade away the replayable path to eliminate a shortcut.
  let fallback;
  for (let trial = 0; trial < 16; trial++) {
    local = tail.slice();
    bunch(enter);
    bunch(exit);
    for (let i = 0; i < count * 18 && local.length < tail.length + count; i++) {
      place(start + random() * (end - start), random() < 0.5 ? -1 : 1);
    }
    const added = local.slice(tail.length);
    // Lateral metres per metre gained on traffic. Try progressively
    // faster drivers before falling back to the top-speed bound.
    const threshold = [0.37, 0.32, 0.28, slope][Math.floor(trial / 4)];
    if (blocksShortcut(added, Math.max(slope, threshold))) {
      cars.push(...added);
      return;
    }
    if (!fallback && blocksShortcut(added, slope)) fallback = added;
  }
  // Extreme tuning (e.g. very low density) can leave an easier bypass.
  cars.push(...(fallback ?? local.slice(tail.length)));
}
