import { handling, traffic, rules } from './config.js';
import { fork, rollingDrive, sampleHz } from './path.js';
import { between, Sections } from './sections.js';
import { joinBuffer, scatter, types } from './scatter.js';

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
  constructor(random = Math.random, forced = null, player = rollingDrive()) {
    this.random = random;
    this.clock = new Sections(random, forced);
    this.distance = 0;
    this.score = this.combo = this.remaining = this.popup = this.award = 0;
    this.hit = null;
    this.force(forced, player);
  }

  get section() {
    if (this.clock.forced === 'mix') return this.forks.find(f => f.end > this.distance)?.profile.name ?? 'mix';
    return this.clock.at().name;
  }
  get pattern() { return this.forks.find(f => f.end > this.distance)?.pattern; }

  // Manual test selection starts a fresh clear approach, preserving the
  // running clock, current car state, score and combo.
  force(name, player) {
    this.clock.forced = name;
    this.cars = [];
    this.forks = [];
    if (player.speed * 3.6 > traffic.cruiseKmh) this.fill(player);
  }

  fill(player) {
    if (traffic.cruiseKmh >= handling.topSpeedKmh) return;
    while (!this.forks.length || this.forks.at(-1).end < this.distance + traffic.viewDistance) {
      const prev = this.forks.at(-1);
      const start = prev?.end ?? this.distance;
      const driver = prev?.paths[0].drive ?? player;
      const arrival = prev ? prev.arrival + prev.seconds : this.clock.time;
      const offset = Math.max(0, arrival - this.clock.time);
      const lead = prev ? 0 : traffic.approachSeconds;
      const profile = this.clock.forced === 'mix'
        ? this.clock.shuffle(this.random, prev?.profile.name)
        : this.clock.at(offset + lead + 0.02);
      // Divide the remaining real seconds between whole forks so no timer
      // boundary can cut off a branch. Ease the density at the boundaries.
      let duration = profile.forkSeconds * between(profile.timing, this.random);
      if (!this.clock.forced) {
        const left = profile.remaining + 0.02;
        const count = Math.max(1, Math.round(left / duration));
        if (count === 1 && left > profile.forkSeconds * 0.85) duration = left;
        if (count > 1) duration = Math.min(duration, left - profile.forkSeconds * 0.84);
        const blend = this.clock.at(offset + lead + duration * 0.25);
        profile.density = (profile.density + blend.density) / 2;
        profile.margin = (profile.margin + blend.margin) / 2;
      }
      let plan;
      // On a busy road compare several feasible plans. Do not close off
      // the shoulders to force a particular braking manoeuvre.
      let best = Infinity, choices = 0;
      for (let i = 0; i < 100; i++) {
        const candidate = fork(this.random, driver, start, profile, lead, duration);
        if (candidate && scatter(this.random, prev, candidate, prev ? start - joinBuffer : start + traffic.firstMetres)) {
          if (candidate.cost < best) {
            best = candidate.cost;
            plan = candidate;
          }
          if (++choices >= (profile.name === 'hard' ? 5 : 1) || best <= 0) break;
        } else if (!plan && i % 8 === 7) {
          duration += 0.35;
        }
      }
      if (!plan) throw new Error('Could not separate traffic routes');
      plan.arrival = arrival;
      this.forks.push(plan);
      this.cars.push(...plan.cars);
    }
    this.cars.sort((a, b) => a.at - b.at);
    for (const car of this.cars) car.ahead = car.at - this.distance;
  }

  // Reforecast uncommitted traffic when braking or accelerating changes
  // the estimated encounter time. Leave the immediate choice intact.
  retime() {
    const current = this.forks.find(f => f.end >= this.distance);
    if (!current || this.clock.forced) return;
    const samples = current.paths[0].points;
    const i = samples.findIndex(p => p.at >= this.distance);
    if (i < 0) return;
    const drift = this.clock.time - (current.arrival + i / sampleHz);
    if (Math.abs(drift) < traffic.retimeSeconds) return;
    // When a whole section has elapsed while falling behind the pack,
    // retire it once clear. Never delete a car the driver is negotiating.
    if (this.cars[0]?.ahead >= traffic.firstMetres && current.profile.name !== this.section) {
      this.cars.length = this.forks.length = 0;
      return;
    }
    const cut = this.forks.findIndex(f => f.start - joinBuffer > this.distance + traffic.firstMetres);
    if (cut > 0) {
      const from = this.forks[cut].start - joinBuffer;
      this.cars = this.cars.filter(c => c.at < from);
      this.forks.length = cut;
    }
    for (const f of this.forks) f.arrival += drift;
  }

  step(dt, drive, advance, elapsed = dt) {
    if (this.hit) return;
    this.clock.advance(elapsed);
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
    while (this.forks.length && this.forks[0].end < this.distance - 14) this.forks.shift();
    if (this.clock.time >= (this.nextCheck ?? 0)) {
      this.retime();
      this.nextCheck = this.clock.time + 0.5;
    }
    if (closing > 0 && (!this.forks.length ||
        this.forks.at(-1).end < this.distance + traffic.viewDistance)) {
      this.fill(drive);
    } else if (this.cars[0]?.ahead > traffic.viewDistance) {
      this.cars = [];
      this.forks = [];
    }
  }
}
