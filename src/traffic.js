import { laneCenters, laneWidth, startLane } from './highway.js';
import { handling, traffic, rules } from './config.js';

export const types = [
  { width: 1.80, length: 4.52, height: 1.45, roofEnd: 0.72 },
  { width: 1.88, length: 4.68, height: 1.69, roofEnd: 1.55 },
  { width: 1.76, length: 4.14, height: 1.48, roofEnd: 1.24 },
];
const lanes = laneCenters.map((_, i) => i);
const pick = items => items[Math.floor(Math.random() * items.length)];
const longest = Math.max(...types.map(t => t.length));

// Every route starts within one lane of the previous opening. Only start a
// sweep if there is room to keep moving in one direction for at least two steps.
function planGaps(previous) {
  const open = pick(lanes.filter(i => Math.abs(i - previous) <= 1));
  const gaps = [open];
  if (Math.random() >= traffic.sweepChance) return gaps;
  const directions = [-1, 1].filter(d => lanes.includes(open + 2 * d));
  if (!directions.length) return gaps;
  const step = pick(directions);
  while (gaps.length < 4 && lanes.includes(gaps.at(-1) + step)) {
    gaps.push(gaps.at(-1) + step);
  }
  return gaps;
}

function occupiedLanes(open, sweep) {
  const candidates = lanes.filter(i => i !== open);
  // Frame diagonal gaps with cars. Keep a second exit on wider roads.
  const sides = sweep ? candidates.filter(i => Math.abs(i - open) === 1) : [];
  const others = candidates.filter(i => !sides.includes(i) && Math.random() < traffic.density);
  if (lanes.length >= 4 && sides.length + others.length === candidates.length) {
    others.splice(Math.floor(Math.random() * others.length), 1);
  }
  if (!sides.length && !others.length) return [pick(candidates)];
  return sides.concat(others);
}

function rowSpacing(topKmh, sweep) {
  // Match Drive's heading limit and steering fade at the fastest approach.
  const top = topKmh / 3.6;
  const turnScale = handling.lateralSpeed / Math.sin(handling.maxHeadingDeg * Math.PI / 180);
  const lateral = handling.lateralSpeed * top / Math.hypot(top, turnScale) * (1 - handling.highSpeedFade);
  const ramp = Math.max(handling.turnInTime, lateral / (2 * handling.lateralAccel));
  const change = laneWidth / lateral + ramp + handling.lateralTime;
  const cruise = Math.min(traffic.cruiseKmh, topKmh * traffic.lowSpeedRatio);
  const closing = (topKmh - cruise) / 3.6 * 1.1;
  // Leave the full manoeuvre clear even if both rows stagger and drift together.
  const clearance = rules.playerLength + longest + 2 * (traffic.stagger + traffic.drift);
  const seconds = sweep ? change : Math.max(change, traffic.laneChangeSeconds);
  return clearance + closing * seconds + (sweep ? 0 : Math.random() * traffic.extraSpacing);
}

// Overlap on all four axes of the two cars' oriented rectangles.
// Ignore mirrors and inset bumpers so a close cut can still succeed.
function touches(drive, other, dx, dz) {
  const w = rules.playerWidth / 2 - rules.sideInset;
  const l = rules.playerLength / 2 - rules.endInset;
  const a = other.width / 2 - rules.sideInset;
  const b = other.length / 2 - rules.endInset;
  const sin = Math.sin(drive.yaw), cos = Math.cos(drive.yaw);
  const s = Math.abs(sin);
  return Math.abs(dx) < a + w * cos + l * s &&
    Math.abs(dz) < b + w * s + l * cos &&
    Math.abs(dx * cos - dz * sin) < w + a * cos + b * s &&
    Math.abs(dx * sin + dz * cos) < l + a * s + b * cos;
}

export class Traffic {
  constructor(topKmh) {
    this.rows = [];
    this.gaps = [];
    this.distance = 0;   // relative travel through traffic
    this.flow = 0;       // metres travelled by the cruising traffic
    this.score = this.combo = this.remaining = this.popup = this.award = 0;
    this.hit = null;
    this.fill(topKmh);
  }

  fill(topKmh) {
    let last = this.rows.at(-1);
    while (!last || last.at - this.distance < traffic.viewDistance) {
      // Keep the first overtake simple. Carry pending sweep steps across fills.
      const continuing = this.gaps.length > 0;
      if (last && !continuing) this.gaps = planGaps(last.open);
      const at = last ? last.at + rowSpacing(topKmh, continuing) : traffic.firstMetres;
      const open = last ? this.gaps.shift() : pick(lanes.filter(i => Math.abs(i - startLane) === 1));
      const blocked = last ? occupiedLanes(open, continuing || this.gaps.length > 0) : [startLane];
      const cars = blocked.map(lane => {
        const type = pick(types);
        const phase = Math.random() * Math.PI * 2;
        const base = at + (Math.random() * 2 - 1) * traffic.stagger;
        return {
          type, x: laneCenters[lane], phase, base,
          ahead: base - this.distance + traffic.drift * Math.sin(phase + this.flow * this.rate),
          closest: Infinity, passed: false, paint: Math.random(),
        };
      });
      last = { at, open, cars };
      this.rows.push(last);
    }
  }

  // Vary individual speeds by at most 8% without letting a passed car
  // catch up from behind when the player brakes.
  get rate() { return 0.08 / Math.max(traffic.drift, 1); }

  step(dt, drive, advance) {
    if (this.hit) return;
    this.remaining = Math.max(0, this.remaining - dt);
    if (!this.remaining) this.combo = 0;
    this.popup = Math.max(0, this.popup - dt);
    const flow = Math.min(traffic.cruiseKmh / 3.6 * dt, advance * traffic.lowSpeedRatio);
    this.flow += flow;
    this.distance += advance - flow;
    for (const row of this.rows) {
      for (const car of row.cars) {
        const before = car.ahead;
        const drift = traffic.drift * Math.sin(car.phase + this.flow * this.rate);
        const dz = car.ahead = car.base - this.distance + drift;
        if (car.passed || dz > rules.playerLength + longest) continue;
        const dx = car.x - drive.x;
        if (touches(drive, car.type, dx, dz)) {
          this.hit = car;
          return;
        }
        // Track the closest side-by-side clearance. The trailing bumper
        // must pass cleanly before this car can pay out, once.
        if (Math.abs(dz) <= car.type.length / 2 && before - dz >= dt * rules.minPassKmh / 3.6) {
          const gap = Math.abs(dx) - (rules.playerWidth + car.type.width) / 2;
          car.closest = Math.min(car.closest, gap);
        }
        if (dz < -(rules.playerLength + car.type.length) / 2) {
          car.passed = true;
          if (car.closest <= rules.nearGap) {
            this.award = ++this.combo * rules.points;
            this.score += this.award;
            this.remaining = rules.comboSeconds;
            this.popup = rules.popupSeconds;
          }
        }
      }
    }
    if (this.rows[0].at < this.distance - traffic.stagger - traffic.drift - 14) this.rows.shift();
    this.fill(drive.tune.topSpeedKmh);
  }
}
