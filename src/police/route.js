import { responseKmh } from '../drive.js';
import { copLength, copWidth } from './patrol.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const space = (x, interval) => clamp(x, interval.lo, interval.hi);
const apart = (a, b) => Math.max(0, a.lo - b.hi, b.lo - a.hi);

// Project the observed vehicles into intervals of simultaneous body overlap
// along the road. Re-evaluate as closing speeds and visibility change.
function crossings(car, traffic, risk) {
  const encounters = [];
  const yawMargin = Math.abs(Math.sin(car.yaw)) * copLength / 2;
  for (const v of traffic) {
    const z = v.distance - car.distance;
    const span = (copLength + v.length) / 2 + 0.5;
    if (z < -span) continue;
    const closing = car.speed - v.speed;
    if (closing < -3 && z > span) continue;
    const pace = Math.max(2, closing + clamp((70 - car.speed) / 8, 0, 5));
    const enter = Math.max(0, (z - span) / pace);
    if (enter > 4.2) continue;
    const exit = (z + span) / pace;
    const pad = 0.24 - risk * 0.16 + Math.min(0.08, v.age * 0.08);
    const half = (copWidth + v.width) / 2 + Math.max(pad, yawMargin * Math.max(0, 1 - enter));
    encounters.push({ enter, exit, room: z - span, speed: v.speed, lo: v.x - half, hi: v.x + half });
  }
  encounters.sort((a, b) => a.enter - b.enter);
  const gates = [];
  for (const e of encounters) {
    let gate = gates.at(-1);
    if (!gate || e.enter > gate.exit + 0.055) {
      gate = { ...e, openings: [{ lo: -car.limit, hi: car.limit }] };
      gates.push(gate);
    }
    gate.exit = Math.max(gate.exit, e.exit);
    const remaining = [];
    for (const { lo, hi } of gate.openings) {
      if (e.lo > lo) remaining.push({ lo, hi: Math.min(hi, e.lo) });
      if (e.hi < hi) remaining.push({ lo: Math.max(lo, e.hi), hi });
    }
    gate.openings = remaining;
  }
  return gates;
}

// Propagate reachable lateral intervals through the moving openings. Keep
// a low-cost predecessor for each opening and backtrack to the first turn.
export function route(car, view, skill, decision) {
  const { traffic, player } = view;
  const { target, committed, bias } = decision;
  const t = car.tune;
  const fade = responseKmh(car.speed * 3.6, t) / t.referenceKmh;
  const side = t.lateralSpeed * (1 - t.highSpeedFade * fade ** 2) * (0.84 + skill.risk * 0.14);
  const playerGap = player ? player.distance - car.distance : Infinity;
  const aim = player ? player.aim : target;
  const pressure = playerGap < 24 && playerGap > 0 ? 1.5 : 0.23;
  const gates = crossings(car, traffic, skill.risk);
  const first = gates[0];
  if (!first) return { target: aim, cap: Infinity, reason: player ? 'intercept' : 'open road' };

  const lead = Math.min(first.enter, 0.22);
  const origin = clamp(car.x + car.lateralSpeed * lead, -car.limit, car.limit);
  let paths = [{ lo: origin, hi: origin, cost: 0, x: origin }];
  let prior, cap = Infinity, reason = 'opening';
  for (const gate of gates) {
    const available = gate.enter - (prior?.exit ?? 0);
    const lag = prior ? 0.17 : t.turnInTime + t.lateralTime;
    const seconds = Math.max(0, available - lag);
    const ramp = Math.min(seconds, side / t.lateralAccel);
    const reach = side * (seconds - ramp) + 0.5 * t.lateralAccel * ramp ** 2;
    const next = [];
    let shift = Infinity;
    for (const opening of gate.openings) {
      let best;
      for (const path of paths) {
        const delta = apart(path, opening);
        shift = Math.min(shift, delta);
        if (delta > reach + 0.04) continue;
        const lo = Math.max(opening.lo, path.lo - reach - 0.04);
        const hi = Math.min(opening.hi, path.hi + reach + 0.04);
        const x = clamp(path.x, lo, hi);
        const narrow = 1 / (0.25 + opening.hi - opening.lo);
        const cost = path.cost + Math.abs(x - path.x) * 0.45 + narrow * (1 - skill.risk) +
          Math.abs(x - aim) * pressure / (1 + gate.enter) +
          (prior ? 0 : Math.abs(space(target, opening) - target) * (committed ? 1.2 : 0.2));
        if (!best || cost < best.cost) best = { lo, hi, x, cost, parent: path, opening };
      }
      if (best) next.push(best);
    }
    if (!next.length) {
      // A closing route needs more time between the two openings. Brake
      // before entering the first, even when its own lane looks clear.
      const obstacle = prior ?? gate;
      const transfer = shift / side + lag + 0.1;
      const extra = Math.max(0, available * (car.speed - obstacle.speed) / transfer);
      const room = Math.max(0, obstacle.room - 4 - (car.speed - obstacle.speed) * 0.2);
      cap = obstacle.speed + Math.sqrt(extra ** 2 + 2 * t.brakeDeceleration * room);
      reason = Number.isFinite(shift) ? 'late transfer' : 'blocked';
      if (!prior) {
        // A late reveal still deserves an attempt at the nearest opening.
        let escape = origin;
        for (const hole of gate.openings) {
          if (apart(paths[0], hole) === shift) escape = space(aim, hole);
        }
        return { target: escape, cap, reason };
      }
      break;
    }
    paths = next;
    prior = gate;
  }
  let choice = paths.reduce((a, b) => a.cost < b.cost ? a : b);
  let line = aim, opening;
  while (choice.opening) {
    opening = choice.opening;
    const { lo, hi } = opening;
    const pad = Math.min(0.32, (hi - lo) / 2);
    // Reach constrains the path, not the steering target. Clipping the
    // target to this instant's reach makes the officer lift off the wheel
    // in the middle of a wide opening instead of setting up the next one.
    line = clamp(line, lo + pad, hi - pad);
    if (player && !choice.parent.opening) line = space(line + bias, choice.opening);
    choice = choice.parent;
  }
  return { target: line, cap, reason, opening };
}
