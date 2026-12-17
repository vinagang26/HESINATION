import { traffic, handling, rules } from './config.js';
import { laneCenters, laneWidth, lateralLimit } from './highway.js';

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

// Each line can be closed from either adjacent lane. At the steering
// limits only the outside lane can reach the player.
const dividers = laneCenters.slice(1).map((x, i) => ({
  x: x - laneWidth / 2, lanes: [i, i + 1],
}));
const lines = [...dividers, { x: -lateralLimit, lanes: [0] },
  { x: lateralLimit, lanes: [laneCenters.length - 1] }];
const widest = Math.max(...types.map(t => t.width));
const reach = (rules.playerLength + Math.min(...types.map(t => t.length))) / 2 - 2 * rules.endInset;

function clear(spans, x) {
  return spans.every(([a, b]) => x <= a || x >= b);
}

// Work backwards from the deadline, preferring a less occupied lane when
// both sides fit. Try the ends of the offset range for tight clearances.
function blocker(random, grid, line, after, deadline, type, maxOffset, load, local) {
  let best;
  const overlap = (rules.playerWidth + type.width) / 2 - 2 * rules.sideInset;
  for (let j = grid.length - 1; j >= 0; j--) {
    const { at, spans } = grid[j];
    if (at > deadline) continue;
    if (at <= after || (best && at < best.at - 4)) break;
    for (const lane of line.lanes) {
      const dx = line.x - laneCenters[lane];
      const min = Math.abs(dx) - overlap + 0.06;
      if (min > maxOffset) continue;
      for (const shift of [min + random() * (maxOffset - min), min, maxOffset]) {
        const x = laneCenters[lane] + Math.sign(dx) * shift;
        if (!clear(spans, x) || crowded(local, at, x, type)) continue;
        const score = at - load[lane] * 1.5 + random() * 3;
        if (!best || score > best.score) best = { at, x, lane, score };
        break;
      }
    }
  }
  return best;
}

export function scatter(random, previous, fork, start) {
  const { profile, paths } = fork;
  const end = fork.end - joinBuffer;
  const local = previous?.cars.filter(c => c.at > start - 6) ?? [];
  const count = Math.round((end - start) * profile.density / 100);
  const cars = [];
  // Keep a short, decaying history so one long clump does not push
  // traffic into the same lane at the next few choices.
  const load = laneCenters.map((_, i) => (previous?.load[i] ?? 0) * 0.7);

  // Keep the mirrors in the lane even if the configured spread is raised.
  const maxOffset = Math.min(traffic.laneOffset, (laneWidth - widest) / 2 - 0.1);
  const position = lane => laneCenters[lane] + (2 * random() - 1) * maxOffset;

  function spansAt(at) {
    const spans = paths.map(p => bounds(p.points, at, profile.margin));
    spans.push(bounds(fork.fast.points, at, traffic.fullThrottleMargin));
    if (previous && at < fork.start + 6) {
      spans.push(bounds(previous.fast.points, at, traffic.fullThrottleMargin));
      for (const p of previous.paths) spans.push(bounds(p.points, at, previous.profile.margin));
    }
    return spans;
  }

  function add({ at, x, lane }, type, divider) {
    const car = { type, at, x, lane, divider, closest: Infinity, passed: false, paint: random() };
    local.push(car);
    cars.push(car);
    load[lane]++;
  }

  // Cache the swept bounds once for all three placement passes.
  const grid = [];
  for (let at = start + random() * 0.5; at < end; at += 0.5) {
    grid.push({ at, spans: spansAt(at) });
  }

  // The whole player car must fit between collision intervals. Use the
  // shortest NPC for a conservative bound, and carry the last obstruction
  // forward across joins, even when a section changes.
  const closing = (handling.topSpeedKmh - traffic.cruiseKmh) / 3.6;
  const last = previous?.lastBlock.slice() ?? lines.map(() => start - reach);
  for (const [i, line] of lines.entries()) {
    const edge = line.lanes.length === 1;
    const seconds = edge ? traffic.maxEdgeSeconds : traffic.maxSplitSeconds;
    const stride = seconds * closing + 2 * reach;
    // Allow room for the next fork's first car. When merging next to a
    // rail we also need time to steer back out of the outside lane.
    const nearRail = edge && Math.abs(paths[0].drive.x - line.x) < 3;
    const reserve = nearRail ? 1.75 * closing : joinBuffer + 3;
    while (last[i] + stride < end + reserve) {
      const type = types[Math.floor(random() * types.length)];
      const site = blocker(random, grid, line, last[i] + reach, last[i] + stride,
        type, maxOffset, load, local);
      if (!site) return false;
      add(site, type, false);
      last[i] = site.at;
    }
  }
  fork.lastBlock = last;

  // Reuse a blocker when it already separates two planned routes.
  for (let i = 1; i < paths.length; i++) {
    const existing = cars.find(({ at, x }) => {
      if (at < fork.start) return false;
      const spans = spansAt(at);
      return x >= spans[i - 1][1] && x <= spans[i][0];
    });
    if (existing) {
      existing.divider = true;
      continue;
    }
    const type = types[Math.floor(random() * types.length)];
    let best;
    for (const { at, spans } of grid) {
      if (at < fork.start) continue;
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

  // Fill the remaining budget with ordinary in-lane traffic.
  const sites = [];
  for (let lane = 0; lane < laneCenters.length; lane++) {
    for (const { at, spans } of grid) {
      const x = position(lane);
      if (clear(spans, x)) {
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
  fork.cost = Math.abs(count - cars.length) * 3 + imbalance + Math.abs(outer + 2 - inner);
  fork.load = load;
  fork.cars = cars;
  return true;
}
