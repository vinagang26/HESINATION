import { traffic, rules } from './config.js';
import { halfWidth, laneCenters } from './highway.js';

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
  const limit = halfWidth - 1.45;
  const cars = [];
  const span = (rules.playerWidth + Math.max(...types.map(t => t.width))) / 2;
  // Keep a short, decaying history so one long clump does not push
  // traffic into the same lane at the next few choices.
  const load = laneCenters.map((_, i) => (previous?.load[i] ?? 0) * 0.7);
  function account(car) {
    for (let i = 0; i < load.length; i++) {
      if (Math.abs(laneCenters[i] - car.x) < (rules.playerWidth + car.type.width) / 2) load[i]++;
    }
  }


  function site(at) {
    const spans = paths.map(p => bounds(p.points, at, profile.margin));
    if (previous && at < fork.start + 6) {
      for (const p of previous.paths) spans.push(bounds(p.points, at, previous.profile.margin));
    }
    return { at, spans };
  }

  function available({ at, spans }, x, type) {
    return Math.abs(x) <= limit && spans.every(([a, b]) => x <= a || x >= b)
      && !crowded(local, at, x, type);
  }

  function add(at, x, type, divider) {
    const car = { type, at, x, divider, closest: Infinity, passed: false, paint: random() };
    local.push(car);
    cars.push(car);
    account(car);
  }

  // Search along both trajectories. The widest gap between one pair may
  // happen well before the next pair has even separated.
  for (let i = 1; i < paths.length; i++) {
    const type = types[Math.floor(random() * types.length)];
    let best;
    for (let at = Math.max(fork.start, start) + random(); at < end; at += 0.6) {
      const s = site(at);
      const lo = s.spans[i - 1][1], hi = s.spans[i][0];
      if (hi < lo || !Number.isFinite(hi - lo)) continue;
      const x = lo + random() * (hi - lo);
      const score = random() + Math.min(hi - lo, 2) * 0.12;
      if ((!best || score > best.score) && available(s, x, type)) best = { at, x, score };
    }
    if (!best) return false;
    add(best.at, best.x, type, true);
  }

  // Subtract the swept bodies from the road at irregular distances.
  // Sample vacancies first, then select only up to the density budget.
  const sites = [];
  for (let at = start + random(); at < end; at += 0.27 + 0.25 * random()) {
    const s = site(at);
    const intervals = s.spans.filter(([lo, hi]) => lo < hi).sort((a, b) => a[0] - b[0]);
    let left = -limit;
    for (const [a, b] of [...intervals, [limit, limit]]) {
      if (left < a) {
        const right = Math.min(a, limit);
        if (right > left) {
          const x = left + random() * (right - left);
          const lane = laneCenters.findIndex(center => Math.abs(center - x) < span);
          if (lane >= 0) sites.push({ at, x, lane, priority: random() });
        }
      }
      left = Math.max(left, b);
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
    add(best.at, best.x, type, false);
  }
  const outer = load[0] + load[3], inner = load[1] + load[2];
  const imbalance = Math.max(...load) - Math.min(...load);
  fork.cost = (count - cars.length) * 3 + imbalance + Math.abs(outer + 2 - inner);
  fork.load = load;
  fork.cars = cars;
  return true;
}
