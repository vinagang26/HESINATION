import { camera, cockpit, flowKmh, traffic, rules } from './config.js';
import { laneCenters, laneWidth } from './highway.js';
import { sampleHz } from './path.js';
import { between } from './sections.js';

export const types = Object.values(traffic.vehicles);
export const joinBuffer = traffic.joinBuffer;

export function headway(random, profile, boundary) {
  if (boundary) return between(profile.between, random);
  const sigma = traffic.headwaySigma;
  const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return profile.headway * Math.exp(sigma * normal - sigma * sigma / 2);
}

function nextType(random, profile, lane, quotas) {
  const { sedan, suv, box, container, bus } = traffic.vehicles;
  const right = lane >= laneCenters.length - 2;
  const share = right ? traffic.truckRightShare : 1 - traffic.truckRightShare;
  const lanes = right ? 2 : laneCenters.length - 2;
  // Carry fractional vehicles across draws. A long vehicle that fails
  // a clearance check keeps its place in the queue for the next opening.
  const buses = profile.heavyShare * traffic.busShare;
  const rate = buses + (profile.heavyShare - buses) * share * laneCenters.length / lanes;
  quotas[lane] += rate;
  if (quotas[lane] >= 1) {
    quotas[lane]--;
    if (random() < buses / rate) return bus;
    return random() < traffic.containerShare ? container : box;
  }
  return random() < traffic.suvShare ? suv : sedan;
}

// Each route sample comes from three 120 Hz Drive steps, including steering
// lag, speed fade, edge easing and yaw. Find the first possible bumper contact.
function contact(points, at) {
  let lo = 0, hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Intersect a sight ray to the rear face with the full depth of the
// intervening box. Both the near and far edges can hide a turning player.
function blocked(x, y, distance, target, other, near, height) {
  const far = Math.min(distance, near + other.type.length);
  near = Math.max(0, near);
  if (near >= far) return false;
  const dx = target.x - x, dy = height - y;
  const half = other.type.width / 2;
  let a = near / distance, b = far / distance;
  if (dx) {
    const l = (other.x - half - x) / dx, r = (other.x + half - x) / dx;
    a = Math.max(a, Math.min(l, r));
    b = Math.min(b, Math.max(l, r));
  } else if (Math.abs(other.x - x) > half) return false;
  return a <= b && y + dy * (dy < 0 ? b : a) <= other.type.height;
}

// Require an unobstructed roof-centre ray at the warning deadline. This
// also rejects a brief earlier glimpse followed by another occlusion.
export function visible(p, target, at, cars, seconds, flow, offset, panel = false) {
  const rear = at - target.type.length / 2;
  const height = target.type.height * (panel ? 0.75 : 1);
  for (const other of cars) {
    if (panel && other.type.height < traffic.vehicles.suv.height) continue;
    const z = other.at - offset + (other.speed - flow) * seconds - other.type.length / 2;
    if (z >= rear || z + other.type.length < p.at - camera.distance) continue;
    if (blocked(p.chaseX ?? p.x, camera.height, rear - p.at + camera.distance, target, other,
      z - p.at + camera.distance, height)) return false;
    if (blocked(p.x + cockpit.eyeRight, cockpit.eyeUp, rear - p.at - cockpit.eyeForward,
      target, other, z - p.at - cockpit.eyeForward, height)) return false;
  }
  return true;
}

function warning(fork, previous, route, index, car, local) {
  // A glimpse of roof can disappear behind a taller neighbour as the
  // driver turns. Sample the rear panel through the next part of the turn.
  const deadline = index - Math.ceil((traffic.revealSeconds + traffic.revealReserve) * sampleHz) - 1;
  if (!sightline(fork, previous, route, deadline, car, local, false)) return false;
  for (let i = 0; i <= 2; i++) {
    const lead = traffic.revealSeconds - i * traffic.panelWindow / 2;
    const j = index - Math.max(1, Math.round(lead * sampleHz));
    if (j >= deadline && !sightline(fork, previous, route, j, car, local, true)) return false;
  }
  return true;
}

function sightline(fork, previous, route, j, car, local, panel) {
  const fast = route === fork.fast;
  const eta = fast ? fork.fastEta : fork.eta;
  const seconds = eta + (j + 1) / sampleHz;
  const at = car.at - fork.offset + (car.speed - fork.flow) * seconds;
  if (j >= 0) return visible(route.points[j], car, at, local, seconds, fork.flow, fork.offset, panel);
  if (!previous) return false;
  // A short approach can put the deadline in the previous fork. Check
  // every way into this join, in the incoming flow's moving coordinates.
  const incoming = fast ? [previous.fast] : previous.paths;
  const shift = fork.offset - previous.offset + (fork.flow - previous.flow) * seconds;
  return incoming.every(path => {
    const p = path.points.at(j);
    return p && visible(p, car, at + shift, local, seconds, previous.flow, previous.offset, panel);
  });
}

function offsets(fork, previous, at, type, speed, lane) {
  const center = laneCenters[lane];
  const limit = Math.min(traffic.laneOffset, (laneWidth - type.width) / 2 - traffic.mirrorSpace);
  let left = center - limit, right = center + limit;
  const reach = (rules.playerLength + type.length) / 2 + traffic.sweepMargin;
  const checks = [];
  for (const path of [...fork.paths, fork.fast]) {
    const fast = path === fork.fast;
    const eta = fast ? fork.fastEta : fork.eta;
    const margin = fast ? traffic.fullThrottleMargin : fork.profile.margin;
    const delta = speed - fork.flow;
    const first = at + delta * eta;
    const last = first + delta * path.points.length / sampleHz;
    const index = contact(path.points, Math.min(first, last) - reach);
    if (index === path.points.length || Math.max(first, last) + reach > path.at) return;
    let low = Infinity, high = -Infinity;
    for (let i = index; i < path.points.length; i++) {
      const p = path.points[i];
      if (p.at > Math.max(first, last) + reach) break;
      const width = p.w + margin + type.width / 2;
      low = Math.min(low, p.x - width);
      high = Math.max(high, p.x + width);
    }
    if (center < (low + high) / 2) right = Math.min(right, low);
    else left = Math.max(left, high);
    if (left > right) return;
    checks.push({ path, index, low, high });
  }
  // Across a same-flow join the reserved tail is available to the next
  // draw. Protect the outgoing AND incoming branch sweeps at the seam.
  // A sampled path can overshoot the nominal junction by nearly a
  // full step. Use its actual last point when checking bumper contact.
  if (previous && at - reach <= Math.max(previous.fast.at, ...previous.paths.map(p => p.at))) {
    if (previous.flow !== fork.flow || speed !== fork.flow) return;
    for (const path of [...previous.paths, previous.fast]) {
      const margin = path === previous.fast ? traffic.fullThrottleMargin : previous.profile.margin;
      const index = contact(path.points, at - reach);
      for (let i = index; i < path.points.length; i++) {
        const p = path.points[i];
        if (p.at > at + reach) break;
        const width = p.w + margin + type.width / 2;
        if (center < p.x) right = Math.min(right, p.x - width);
        else left = Math.max(left, p.x + width);
        if (left > right) return;
      }
      if (index < path.points.length) {
        const check = checks[path === previous.fast ? fork.paths.length : previous.paths.indexOf(path)];
        if (check) check.index = Math.min(check.index, index - path.points.length);
      }
    }
  }
  return { left, right, checks };
}

function staggered(cars, at) {
  let near = 0;
  for (const car of cars) {
    const dz = Math.abs(car.at - at);
    if (dz < traffic.rowOffset || (dz < traffic.rowSpan && ++near > 1)) return false;
  }
  return true;
}

// Rank feasible layouts only. Allow a couple of ordinary spacings for a
// breather, then prefer the layout with less dead road. Include the join
// and the unfilled tail, so meeting the quota early doesn't win by default.
function formationCost(fork, previous, start, existing) {
  const { cars, end, offset, profile } = fork;
  const tail = existing.at(-1);
  let last = tail ? tail.at + (tail.speed - fork.flow) * fork.fastEta : start + offset;
  let longest = 0;
  for (const car of cars) {
    longest = Math.max(longest, car.at - last);
    last = car.at;
  }
  longest = Math.max(longest, end + offset - last);
  const repeat = previous && cars.length >= 2 &&
    cars.slice(0, 2).every((c, i) => c.lane === previous.cars[i]?.lane);
  return Math.max(0, longest * profile.density / 100 - traffic.openSpacings) + (repeat ? 1 : 0);
}

export function scatter(random, previous, fork, start, existing, stats) {
  const { flow, offset, profile, paths, quotas } = fork;
  const end = fork.end - joinBuffer;
  const cars = [], local = existing.slice();
  const separated = new Set(), deadlines = new Map();
  let alongside = false;
  const [min, max] = traffic.platoonSize;
  const platoon = () => min + Math.floor(random() * (max - min + 1));

  // The type and next headway survive a join, even when the next member
  // of a platoon lies several forks away. Never mutate a previous plan.
  function schedule(lane, last, remaining, pending) {
    const type = pending?.type ?? nextType(random, profile, lane, quotas);
    const speed = flowKmh(profile, type) / 3.6;
    const boundary = !last || (pending?.boundary ?? !remaining);
    const size = pending?.size ?? (remaining || platoon());
    const seconds = pending?.seconds ?? headway(random, profile, boundary);
    const cushion = last ? Math.max(0, last.speed - speed) * Math.max(fork.eta, fork.fastEta) : 0;
    const base = last ? last.at - offset + (type.length + last.type.length) / 2 + cushion : start;
    const floor = Math.max(profile.minGap, last?.floor ?? 0);
    const at = last ? base + Math.max(floor, seconds * flow) : start + random() * profile.headway * flow;
    return { lane, type, speed, boundary, size, seconds, base, floor, at, initial: !last };
  }

  const lanes = laneCenters.map((_, lane) => {
    const pending = previous?.lanes[lane];
    const last = existing.findLast(c => c.lane === lane);
    // A speed change doesn't end all four platoons at once. Carry the
    // remaining group size, drawing the headway from the incoming profile.
    if (pending && previous.profile.name !== profile.name) {
      return schedule(lane, last, pending.boundary ? 0 : pending.size);
    }
    return schedule(lane, last, 0, pending);
  });

  function attempt(slot) {
    const { lane, at, type, speed, boundary, floor, seconds } = slot;
    if (at < start || !staggered(local, at + offset)) return;
    const site = offsets(fork, previous, at, type, speed, lane);
    if (!site) return;
    const { left, right, checks } = site;
    const x = between([left, right], random);
    const car = { type, at: at + offset, x, lane, speed, desiredSpeed: speed, floor: profile.minGap,
      gap: Math.max(floor, seconds * flow), boundary, omitted: slot.omitted,
      closest: Infinity, passed: false, paint: random() };
    stats.checked++;
    if (!checks.every(({ path, index }) => warning(fork, previous, path, index, car, local))) {
      stats.rejected++;
      return;
    }
    // A redraw may precede another lane's accepted site. Protect its
    // warning too, including the rear overhang of a long trailer.
    for (const [other, prior] of deadlines) {
      if (other.at - other.type.length / 2 <= car.at - type.length / 2 && speed === other.speed) continue;
      if (!prior.every(({ path, index }) => warning(fork, previous, path, index, other, [car]))) {
        stats.rejected++;
        return;
      }
    }
    deadlines.set(car, checks);
    // Prefer one close overtaking line alongside the reserved sweep.
    // Never move a car into it or require a close pass to clear the fork.
    const fast = checks.at(-1);
    if (Math.max(fast.low - x, x - fast.high) < laneWidth / 10) alongside = true;
    for (let i = 1; i < paths.length; i++) {
      if (at >= fork.start && x >= checks[i - 1].high && x <= checks[i].low) {
        separated.add(i);
        car.divider = true;
      }
    }
    return car;
  }

  const length = previous ? fork.end - fork.start : end - start;
  const budget = Math.max(0, length) * profile.density / 100 + (previous?.balance ?? 0);
  while (cars.length < Math.ceil(budget)) {
    const slot = lanes.reduce((a, b) => a.at < b.at ? a : b);
    if (slot.at > end) break;
    const car = attempt(slot);
    if (car) {
      cars.push(car);
      local.push(car);
      lanes[slot.lane] = schedule(slot.lane, car, slot.size - 1);
    } else if (slot.initial) {
      slot.at += traffic.siteStep;
    } else if (slot.scan) {
      // Search the remaining rest window before dropping an unsafe site.
      // Beyond it, restart at the first safe point, without adding another
      // whole rest interval to the hole left by the removed vehicle.
      slot.at += traffic.siteStep;
      slot.seconds = Math.min(profile.between[1], (slot.at - slot.base) / flow);
      slot.omitted = slot.at > slot.base + profile.between[1] * flow;
    } else {
      slot.tries = (slot.tries ?? 0) + 1;
      if (slot.tries >= traffic.gapAttempts) {
        if (slot.boundary) {
          slot.scan = true;
          slot.seconds = profile.between[0];
          slot.at = Math.max(start, slot.base + Math.max(slot.floor, slot.seconds * flow));
          slot.omitted = slot.at > slot.base + profile.between[1] * flow;
          continue;
        }
        slot.boundary = true;
        slot.size = platoon();
        slot.tries = 0;
      }
      slot.seconds = headway(random, profile, slot.boundary);
      slot.at = slot.base + Math.max(slot.floor, slot.seconds * flow);
    }
  }
  fork.lanes = lanes;
  fork.cars = cars.sort((a, b) => a.at - b.at);
  fork.balance = Math.max(-1, Math.min(1, budget - cars.length));
  const missing = paths.length - 1 - separated.size;
  fork.cost = cars.filter(c => c.omitted).length + missing * laneCenters.length + Math.abs(budget - cars.length)
    + formationCost(fork, previous, start, existing) + (alongside ? 0 : traffic.passPreference);
}
