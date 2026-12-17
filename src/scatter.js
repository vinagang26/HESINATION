import { traffic } from './config.js';
import { laneCenters } from './highway.js';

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
    if (dz < 0.6) return true;
    // No three silhouettes may overlap at the same longitudinal position.
    if (dz < 4.6) {
      if (near.some(z => Math.abs(c.at - z) < 4.6)) return true;
      near.push(c.at);
    }
    if (dz < (type.length + c.type.length) / 2 + 0.45 &&
        Math.abs(c.x - x) < (type.width + c.type.width) / 2 + 0.22) return true;
  }
  return false;
}

// Rank a few random sites by how much of each lane is already occupied.
// No side of the road needs a wall, and unused space can stay empty.
export function scatter(random, previous, fork, start) {
  const { profile, paths } = fork;
  const end = fork.end - joinBuffer;
  const local = previous?.cars.filter(c => c.at > start - 6) ?? [];
  const count = Math.round((end - start) * profile.density / 100);
  const cars = [];
  // Keep a short, decaying history so one long clump does not push
  // traffic into the same lane at the next few choices.
  const load = laneCenters.map((_, i) => (previous?.load[i] ?? 0) * 0.7);

  // Pick the lane before testing clearance, including for route dividers.
  const position = lane => laneCenters[lane] + (2 * random() - 1) * traffic.laneOffset;

  function spansAt(at) {
    const spans = paths.map(p => bounds(p.points, at, profile.margin));
    if (previous && at < fork.start + 6) {
      for (const p of previous.paths) spans.push(bounds(p.points, at, previous.profile.margin));
    }
    return spans;
  }

  function clear(spans, x) {
    return spans.every(([a, b]) => x <= a || x >= b);
  }

  function add({ at, x, lane }, type, divider) {
    const car = { type, at, x, lane, divider, closest: Infinity, passed: false, paint: random() };
    local.push(car);
    cars.push(car);
    load[lane]++;
  }

  // Search along both trajectories. The widest gap between one pair may
  // happen well before the next pair has even separated.
  for (let i = 1; i < paths.length; i++) {
    const type = types[Math.floor(random() * types.length)];
    let best;
    for (let at = Math.max(fork.start, start) + random(); at < end; at += 0.6) {
      const spans = spansAt(at);
      const lo = spans[i - 1][1], hi = spans[i][0];
      if (hi < lo || !Number.isFinite(hi - lo)) continue;
      for (let lane = 0; lane < laneCenters.length; lane++) {
        const x = position(lane);
        if (x < lo || x > hi) continue;
        const score = random() + Math.min(hi - lo, 2) * 0.12;
        if ((!best || score > best.score) && clear(spans, x) && !crowded(local, at, x, type)) {
          best = { at, x, lane, score };
        }
      }
    }
    if (!best) return false;
    add(best, type, true);
  }

  // Sample each lane at irregular distances, independently of the others.
  const sites = [];
  for (let lane = 0; lane < laneCenters.length; lane++) {
    for (let at = start + random(); at < end; at += 0.7 + 0.7 * random()) {
      const x = position(lane);
      if (clear(spansAt(at), x)) {
        sites.push({ at, x, lane, priority: random() });
      }
    }
  }
  while (cars.length < count) {
    const type = types[Math.floor(random() * types.length)];
    let best, score = Infinity;
    for (const c of sites) {
      const next = load[c.lane] + c.priority * traffic.chaos;
      if (next < score && !crowded(local, c.at, c.x, type)) {
        best = c;
        score = next;
      }
    }
    if (!best) break;
    add(best, type, false);
  }
  const outer = load[0] + load[3], inner = load[1] + load[2];
  const imbalance = Math.max(...load) - Math.min(...load);
  fork.cost = (count - cars.length) * 3 + imbalance + Math.abs(outer + 2 - inner);
  fork.load = load;
  fork.cars = cars;
  return true;
}
