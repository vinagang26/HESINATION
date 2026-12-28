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

// Intersect a sight ray to the rear face with the full depth of the
// intervening box. Both the near and far edges can hide a turning player.
function blocked(x, y, distance, target, other, near, height) {
  const far = Math.min(distance, near + other.type.length);
  near = Math.max(0, near);
  if (near >= far) return false;
  const dx = target.x - x, dy = height - y;
  const half = other.type.width / 2 + traffic.sightPadding;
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
    if (other === target) continue;
    if (panel && !target.feature && other.type.height < traffic.vehicles.suv.height) continue;
    const z = other.at - offset + (other.speed - flow) * seconds - other.type.length / 2;
    if (z >= rear || z + other.type.length < p.at - camera.distance) continue;
    if (blocked(p.chaseX ?? p.x, camera.height, rear - p.at + camera.distance, target, other,
      z - p.at + camera.distance, height)) return false;
    if (blocked(p.x + cockpit.eyeRight, cockpit.eyeUp, rear - p.at - cockpit.eyeForward,
      target, other, z - p.at - cockpit.eyeForward, height)) return false;
  }
  return true;
}

// Car positions in the moving frame of a fork, projected to the time of
// each input. No nominal-speed approximation for individual overtakes.
function sightline(f, previous, path, j, car, cars, panel) {
  const seconds = f.eta + (j + 1) / sampleHz;
  function check(frame, point) {
    const at = car.at - frame.offset + (car.speed - frame.flow) * seconds;
    return point && visible(point, car, at, cars, seconds, frame.flow, frame.offset, panel);
  }
  if (j >= 0) return check(f, path.points[j]);
  return previous && previous.paths.every(line => check(previous, line.points.at(j)));
}

function warning(f, previous, path, index, car, cars) {
  const deadline = index - Math.ceil((traffic.revealSeconds + traffic.revealReserve) * sampleHz) - 1;
  if (!sightline(f, previous, path, deadline, car, cars, false)) return false;
  for (let i = -1; i <= traffic.panelWindow * sampleHz + 1; i++) {
    const lead = traffic.revealSeconds - i / sampleHz;
    const j = index - Math.max(1, Math.round(lead * sampleHz));
    if (j >= deadline && !sightline(f, previous, path, j, car, cars, true)) return false;
  }
  if (car.feature) {
    const begin = f.brake?.reveal ?? index - Math.ceil((traffic.reactionSeconds +
      Math.max(0, Math.abs(path.points[index].x - path.points[0].x) / 5 - 0.45)) * sampleHz);
    for (let j = begin; j <= begin + traffic.panelWindow * sampleHz; j++) {
      if (!sightline(f, previous, path, j, car, cars, false) ||
          !sightline(f, previous, path, j, car, cars, true)) return false;
    }
  }
  return true;
}

function sweep(f, path, car, margin) {
  const guard = car.feature ? 0 : traffic.timingReserve * Math.max(0, path.drive.speed - car.speed);
  const reach = (rules.playerLength + car.type.length) / 2 + traffic.sweepMargin;
  const delta = car.speed - f.flow;
  const start = car.at - f.offset + delta * f.eta;
  const dz = i => start + delta * (i + 1) / sampleHz - path.points[i].at;
  let lo = 0, hi = path.points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (dz(mid) > reach) lo = mid + 1;
    else hi = mid;
  }
  if (lo === path.points.length || dz(path.points.length - 1) >= -reach) return;
  let begin = lo;
  while (begin > 0 && dz(begin - 1) < reach + guard) begin--;
  for (let j = Math.max(0, begin - 1); j < path.points.length; j++) {
    const p = path.points[j];
    if (Math.abs(p.x - car.x) < p.w + margin + car.type.width / 2) return;
    if (dz(j) < -reach - guard) break;
  }
  return lo;
}

function staggered(cars, at) {
  let min = Infinity, max = -Infinity;
  for (const car of cars) {
    const dz = car.at - at;
    if (Math.abs(dz) < traffic.rowOffset) return false;
    if (Math.abs(dz) >= traffic.rowSpan) continue;
    if ((dz >= 0 && max >= 0) || (dz < 0 && min < 0) ||
        Math.abs(dz - min) < traffic.rowSpan || Math.abs(dz - max) < traffic.rowSpan) return false;
    min = Math.min(min, dz);
    max = Math.max(max, dz);
  }
  return true;
}

// Make space for the actual closing rate as well as the bumper floor.
// This keeps the speed controller inactive through the validated passage.
function spaced(a, b, seconds) {
  const closing = a.speed - b.speed;
  const cushion = Math.max(0, closing) ** 2 / (2 * Math.max(0.1, traffic.followDecel));
  const gap = b.at - a.at - (a.type.length + b.type.length) / 2;
  return gap >= Math.max(a.floor, b.floor, b.gap) + Math.max(0, closing * seconds) + cushion;
}

function formation(random, f) {
  const { suv, sedan, box } = traffic.vehicles;
  const sites = [];
  function add(x, at, type = suv, speed = f.flow, pair = false) {
    const lane = Math.round((x - laneCenters[0]) / laneWidth);
    sites.push({ x, at, lane, type, speed, feature: true, pair });
  }
  if (f.brake) {
    const { first, side, spacing } = f.brake;
    // Viewed from the outside lane. Three vehicles cover the inside,
    // then three cover the outside. Mirror the entire bend on either side.
    const truck = random() < 0.65;
    const inner = truck ? between([2.09, 2.28], random) : between([2.32, 2.38], random);
    const tip = between([1.16, Math.min(1.38, 3.55 - inner)], random);
    const outer = truck ? between([5.62, inner + 3.74], random) : between([5.81, inner + 3.55], random);
    add(-side * outer, first - (truck ? 3.1 : 2.31), truck ? box : suv);
    add(-side * inner, first + between([-0.9, 0.25], random));
    add(side * tip, first + (truck ? 1.95 : 2.31));
    const second = between([2.31, 2.38], random);
    add(side * second, first + spacing + random());
    const exitTip = between([1.16, 3.55 - second], random);
    add(side * between([5.82, second + 3.55], random), first + spacing - 2.31);
    add(-side * exitTip, first + spacing + 2.31);
    // At both transverse planes, the collision-inset half-width fits
    // inside the rotated player for every yaw. Each blocked interval
    // overlaps its neighbour, leaving this minimum lateral transfer.
    f.brake.shift = tip + exitTip + rules.playerWidth + suv.width - 4 * rules.sideInset;
  } else if (f.thread) {
    const { at, x, required, index } = f.thread;
    const mirror = random() < 0.5 ? -1 : 1;
    const [min, max] = traffic.threadClearance;
    const stagger = required ? between([1.85, 3.2], random)
      : between([0.9, Math.min(traffic.threadStagger, 7.4)], random);
    const crossing = f.eta + (index + 1) / sampleHz;
    for (const side of [-1, 1]) {
      const type = required || random() < traffic.suvShare ? suv : sedan;
      const width = (rules.playerWidth + type.width) / 2;
      const low = f.profile.name === 'mediumDense' ? min + (max - min) * 0.3 : min;
      const gap = required ? between([Math.max(low, 0.335), Math.min(max, 0.55)], random)
        : between([low, max], random);
      const z = at + side * mirror * stagger / 2;
      const drift = required ? 0 : (random() - 0.5) * traffic.speedVariationKmh / 3.6;
      add(x + side * (width + gap), z - drift * crossing, type, f.flow + drift, true);
      if (required) {
        const edge = between([5.82, width + gap + 3.55], random);
        // Slower arrivals can wait for the outside car to separate.
        const peel = side * mirror * random() * traffic.speedVariationKmh / 3.6;
        add(side * edge, z + side * mirror * between([2.8, 3.7], random) - peel * crossing, suv, f.flow + peel);
      }
    }
  }
  return sites;
}

export function scatter(random, previous, f, start, existing, stats) {
  const { flow, offset, profile, paths, quotas } = f;
  const end = f.end - joinBuffer;
  const cars = [], local = existing.slice();
  const deadlines = new Map();
  const horizon = f.eta + f.seconds;
  const [min, max] = traffic.platoonSize;
  const platoon = () => min + Math.floor(random() * (max - min + 1));

  function attempt(site) {
    const { type, speed, lane, feature, pair } = site;
    const center = laneCenters[lane];
    if (feature && type.speed != null && Math.abs(flowKmh(profile, type) / 3.6 - speed) > 1e-6) return;
    const limit = Math.min(traffic.laneOffset, (laneWidth - type.width) / 2 - traffic.mirrorSpace);
    const x = site.x ?? center + (random() * 2 - 1) * limit;
    if (Math.abs(x - center) > limit || site.at < start || site.at > end) return;
    const at = site.at + offset;
    if (!staggered(local, at)) return;
    if (!feature && f.brake && site.at + (speed - flow) * horizon > f.brake.first - 28) return;
    const car = { type, at, spawn: site.at, flow, x, lane, speed, desiredSpeed: speed, floor: profile.minGap,
      gap: site.gap ?? profile.minGap, boundary: site.boundary ?? true, omitted: site.omitted,
      closest: Infinity, passed: false, paint: random(), feature, pair };
    for (const other of local) {
      if (other.lane !== lane) continue;
      if (!(other.at < at ? spaced(other, car, horizon) : spaced(car, other, horizon))) return;
    }
    const first = site.at + (speed - flow) * f.eta;
    if (first < f.start + (type.length + rules.playerLength) / 2 + traffic.sweepMargin) return;
    const margin = feature ? traffic.threadClearance[0] * 0.65 : profile.margin;
    const indices = [];
    for (const path of paths) {
      const index = sweep(f, path, car, margin);
      if (index == null) return;
      indices.push(index);
    }
    stats.checked++;
    for (const [other, saved] of deadlines) {
      if (other.at - other.type.length / 2 <= car.at - type.length / 2 && speed === other.speed) continue;
      if (!paths.every((path, i) => warning(f, previous, path, saved[i], other, [car]))) {
        stats.rejected++;
        return;
      }
    }
    if (!paths.every((path, i) => warning(f, previous, path, indices[i], car, local))) {
      stats.rejected++;
      return;
    }
    deadlines.set(car, indices);
    local.push(car);
    cars.push(car);
    return car;
  }

  for (const site of formation(random, f)) {
    if (!attempt(site)) return false;
  }

  function schedule(lane, last, remaining, pending) {
    const type = pending?.type ?? nextType(random, profile, lane, quotas);
    const variation = (random() * 2 - 1) * traffic.speedVariationKmh
      - (type.height > traffic.vehicles.suv.height ? traffic.heavySlowKmh : 0);
    const speed = Math.max(0, flowKmh(profile, type) + (type.speed == null ? variation : 0)) / 3.6;
    const size = pending?.size ?? (remaining || platoon());
    const boundary = !last || (pending?.boundary ?? !remaining);
    const seconds = pending?.seconds ?? headway(random, profile, boundary);
    const gap = Math.max(profile.minGap, seconds * flow);
    const closing = last ? Math.max(0, last.speed - speed) : 0;
    const cushion = closing * horizon + closing ** 2 / (2 * Math.max(0.1, traffic.followDecel));
    const base = last ? last.at - offset + (type.length + last.type.length) / 2 + cushion : start;
    const at = last ? Math.max(start, base + gap) : start + random() * profile.headway * flow;
    return { lane, type, speed, boundary, size, seconds, base, gap, at };
  }

  const lanes = laneCenters.map((_, lane) => {
    const pending = previous?.lanes[lane];
    const last = existing.findLast(c => c.lane === lane);
    return schedule(lane, last, pending?.boundary ? 0 : pending?.size,
      previous?.profile.name === profile.name ? pending : undefined);
  });

  const length = previous ? f.end - f.start : end - start;
  const budget = Math.max(0, length) * profile.density / 100 + (previous?.balance ?? 0);

  while (cars.length < Math.ceil(budget)) {
    const slot = lanes.reduce((a, b) => a.at < b.at ? a : b);
    if (slot.at > end) break;
    const car = attempt(slot);
    if (car) {
      lanes[slot.lane] = schedule(slot.lane, car, slot.size - 1);
    } else {
      slot.at += Math.max(0.5, traffic.siteStep);
      slot.omitted = slot.at > slot.base + profile.between[1] * flow;
    }
  }
  f.lanes = lanes;
  f.cars = cars.sort((a, b) => a.at - b.at);
  f.balance = Math.max(-1, Math.min(1, budget - cars.length));
  f.cost = Math.abs(budget - cars.length) + cars.filter(c => c.omitted).length * 0.25
    + (paths.length === 1 && !f.brake && !f.thread?.required ? 1 : 0);
  return true;
}
