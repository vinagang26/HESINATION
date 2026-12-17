import { handling, traffic, rules } from './config.js';
import { halfWidth, lateralLimit } from './highway.js';

// Leave the final metres of each path for the next pass. Cars placed
// across a join must also clear every outgoing route.
export const joinBuffer = 11;

export const types = [
  { width: 1.80, length: 4.52, height: 1.45, roofEnd: 0.72 },
  { width: 1.76, length: 4.14, height: 1.48, roofEnd: 1.24 },
];

// Sweep the entire turning body past both bumpers. The extra longitudinal
// margin covers yaw and the space between consecutive path samples.
function bounds(points, at, margin) {
  const reach = 5;
  let lo = Infinity, hi = -Infinity;
  for (const p of points) {
    if (p.at < at - reach) continue;
    if (p.at > at + reach) break;
    lo = Math.min(lo, p.x - p.w - margin - 0.9);
    hi = Math.max(hi, p.x + p.w + margin + 0.9);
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
export function blocksShortcut(cars, slope) {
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

export function scatter(random, previous, fork, start) {
  const { profile, paths, split } = fork;
  const end = fork.end - joinBuffer;
  const tail = previous?.cars.filter(c => c.at > start - 6) ?? [];
  const count = Math.round((end - start) * profile.density / 100);
  const limit = halfWidth - 1.45;
  const top = handling.topSpeedKmh / 3.6;
  const lateral = handling.lateralSpeed * (1 - handling.highSpeedFade);
  const slope = lateral / (Math.sqrt(top ** 2 - lateral ** 2) - traffic.cruiseKmh / 3.6);
  const peak = paths[0].points[split - 1].at;
  const margin = profile.margin;
  let local;

  function spans(at) {
    if (at < fork.start && previous) return previous.paths.map(p =>
      bounds(p.points, at, previous.profile.margin));
    return paths.map(path => bounds(path.points, at, margin));
  }

  function place(at, x, divider = false) {
    if (at < start || at >= end || !Number.isFinite(x) || Math.abs(x) > limit) return;
    const type = types[Math.floor(random() * types.length)];
    if (crowded(local, at, x, type)) return;
    for (const path of paths) {
      const [a, b] = bounds(path.points, at, margin);
      if (x > a && x < b) return;
    }
    if (at < fork.start + 6 && previous) {
      for (const path of previous.paths) {
        const [a, b] = bounds(path.points, at, previous.profile.margin);
        if (x > a && x < b) return;
      }
    }
    const car = { type, at, x, divider, closest: Infinity, passed: false, paint: random() };
    local.push(car);
    return car;
  }

  // A fork only counts when each adjacent pair passes a physical car on
  // opposite sides. Find room for its full length on both trajectories.
  function divide(i) {
    let best, width = -Infinity;
    for (let at = Math.max(start, peak - 8); at < Math.min(end, peak + 6); at += 0.4) {
      const ranges = spans(at);
      const lo = ranges[i][1], hi = ranges[i + 1][0];
      if (hi < lo || local.some(c => Math.abs(c.at - at) < 0.85)) continue;
      const score = hi - lo + random() * 0.24;
      if (score > width) {
        width = score;
        best = { at, lo, hi };
      }
    }
    if (!best) return false;
    const { at, lo, hi } = best;
    if (paths.length === 2) {
      if (hi - lo > 4.6) {
        const pivot = at - 1.5;
        const l = spans(pivot)[0][1], r = spans(pivot + 1)[1][0];
        if (r - l > 4.6 && place(pivot, l, true) && place(pivot + 1, r, true)) {
          return place(pivot + 5.2, (r + l) / 2, true);
        }
      }

      const direction = random() < 0.5 ? -1 : 1;
      for (let d = 0.9; d < 2; d += 0.25) {
        const other = spans(at + d);
        const left = Math.max(direction > 0 ? lo : other[i][1], fork.center - 1.47);
        const right = Math.min(direction > 0 ? other[i + 1][0] : hi, fork.center + 1.47);
        if (right - left < 2.3 || other[i][1] > right || other[i + 1][0] < left) continue;
        if (place(at, direction > 0 ? left : right, true)) {
          return place(at + d, direction > 0 ? right : left, true);
        }
      }
    }
    return place(at, (lo + hi) / 2, true);
  }

  // Pin the inside edges before growing the clumps toward the shoulders.
  // This keeps a route around each side of the divider while closing off
  // the straight shortcut through the centre at the join.
  function inside(side) {
    for (let i = 0; i < 16; i++) {
      const at = fork.start - profile.entryOffset + random() * 2.7;
      const ranges = spans(at);
      if (at < fork.start) ranges.push(...paths.map(p => bounds(p.points, at, margin)));
      const edge = side < 0 ? Math.min(...ranges.map(r => r[0])) : Math.max(...ranges.map(r => r[1]));
      const car = place(at, edge);
      if (car) return car;
    }
  }

  function bunch(side, last) {
    for (let i = 0; last && side * last.x < lateralLimit - 1.5 && i < 40; i++) {
      const dz = i < 10 && side * last.x < 4 ? -4.6 - random() * 1.2 :
        (random() < 0.4 ? -1 : 1) * (1.5 + random() * 5.6);
      const x = side * Math.min(6.25 + random(), side * last.x + 2.35 + random() * 0.6);
      last = place(last.at + dz, x) ?? last;
    }
  }

  let best = [];
  for (let trial = 0; trial < 12; trial++) {
    local = tail.slice();
    for (let i = 0; i < paths.length - 1; i++) if (!divide(i)) return false;
    if (previous) {
      const left = inside(-1), right = inside(1);
      bunch(-1, left);
      bunch(1, right);
    }
    for (let i = 0; i < count * 24 && local.length < tail.length + count; i++) {
      const at = start + random() * (end - start);
      const ranges = spans(at);
      const index = Math.floor(random() * (ranges.length + 1));
      const lo = index === 0 ? -limit : ranges[index - 1][1];
      const hi = index === ranges.length ? limit : ranges[index][0];
      if (lo > hi) continue;
      const t = random() < traffic.chaos ? random() : random() < 0.5 ? 0 : 1;
      place(at, lo + (hi - lo) * t);
    }
    const added = local.slice(tail.length);
    if (added.length > best.length || (added.length === best.length && blocksShortcut(added, 0.12))) best = added;
    if (!profile.brakeEvery || !previous || blocksShortcut(added, slope)) {
      best = added;
      break;
    }
  }
  fork.cars = best;
  fork.constrained = blocksShortcut(best, slope);
  return true;
}
