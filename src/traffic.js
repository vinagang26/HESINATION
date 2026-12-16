import { handling, traffic, rules } from './config.js';
import { Path } from './path.js';
import { scatter, types } from './scatter.js';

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
  constructor(random = Math.random) {
    this.random = random;
    this.cars = [];
    this.distance = 0;   // relative travel through traffic, can decrease
    this.score = this.combo = this.remaining = this.popup = this.award = 0;
    this.hit = null;
    this.fill();
  }

  get pattern() {
    return this.path?.points.find(p => p.at >= this.distance)?.pattern;
  }

  fill(player) {
    if (traffic.cruiseKmh >= handling.topSpeedKmh) return;
    if (!this.path) {
      this.path = new Path(this.random, this.distance, player);
      this.frontier = this.distance + traffic.firstMetres;
    }
    while (this.frontier < this.distance + traffic.viewDistance) {
      const section = this.path.extend();
      scatter(this.path, this.cars, this.frontier, section);
      this.frontier = section.end;
    }
    this.cars.sort((a, b) => a.at - b.at);
    for (const car of this.cars) car.ahead = car.at - this.distance;
  }

  step(dt, drive, advance) {
    if (this.hit) return;
    this.remaining = Math.max(0, this.remaining - dt);
    if (!this.remaining) this.combo = 0;
    this.popup = Math.max(0, this.popup - dt);
    const closing = advance - traffic.cruiseKmh / 3.6 * dt;
    this.distance += closing;
    for (const car of this.cars) {
      const before = car.ahead;
      const dz = car.ahead = car.at - this.distance;
      if (dz > rules.playerLength + longest) continue;
      const dx = car.x - drive.x;
      if (touches(drive, car.type, dx, dz)) {
        this.hit = car;
        return;
      }
      // A previously passed car can catch up under braking, but pays only once.
      if (car.passed) continue;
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
    while (this.cars.length && this.cars[0].ahead < -14) this.cars.shift();
    if (this.path) {
      const points = this.path.points;
      while (points.length && points[0].at < this.distance - 15) points.shift();
    }
    if (closing > 0 && (!this.path || this.frontier < this.distance + traffic.viewDistance)) {
      this.fill(drive);
    } else if (this.cars[0]?.ahead > traffic.viewDistance) {
      // The pack has driven out of sight. Wait until we're gaining again,
      // then plan from the player's real position with a new clear approach.
      this.cars.length = 0;
      this.path = null;
    }
  }
}
