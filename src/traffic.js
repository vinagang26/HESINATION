import { laneWidth } from './highway.js';
import { traffic, rules } from './config.js';

export const types = [
  { width: 1.80, length: 4.52, height: 1.45, roofEnd: 0.72 },
  { width: 1.88, length: 4.68, height: 1.69, roofEnd: 1.55 },
  { width: 1.76, length: 4.14, height: 1.48, roofEnd: 1.24 },
];
const lanes = [-1, 0, 1];
const pick = items => items[Math.floor(Math.random() * items.length)];
const longest = Math.max(...types.map(t => t.length));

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
    this.distance = 0;   // relative travel through traffic
    this.flow = 0;       // metres travelled by the cruising traffic
    this.score = this.combo = this.remaining = this.popup = this.award = 0;
    this.hit = null;
    this.fill(topKmh);
  }

  fill(topKmh) {
    let last = this.rows.at(-1);
    while (!last || last.at - this.distance < traffic.viewDistance) {
      // All cars share one moving reference. Their bounded excursions cannot
      // close this much space, even if two neighbouring rows drift together.
      const cruise = Math.min(traffic.cruiseKmh, topKmh * traffic.lowSpeedRatio);
      const closing = (topKmh - cruise) / 3.6 * 1.1;
      const clearance = rules.playerLength + longest + 2 * (traffic.stagger + traffic.drift);
      const spacing = clearance + closing * traffic.laneChangeSeconds;
      const at = !last ? traffic.firstMetres :
        last.at + spacing + Math.random() * traffic.extraSpacing;
      const open = last ? pick(lanes.filter(i => Math.abs(i - last.open) <= 1)) : pick([-1, 1]);
      const occupied = lanes.filter(i => i !== open);
      // Start with one readable overtake. The next group leaves an adjacent exit.
      const blocked = !last ? [0] :
        Math.random() < traffic.doubleChance ? occupied : [pick(occupied)];
      const cars = blocked.map(lane => {
        const type = pick(types);
        const phase = Math.random() * Math.PI * 2;
        const base = at + (Math.random() * 2 - 1) * traffic.stagger;
        return {
          type, x: lane * laneWidth, phase, base,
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
