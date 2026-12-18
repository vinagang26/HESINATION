import { camera, cockpit, handling, rules, startSpeedKmh, traffic, wind } from './config.js';
import { halfWidth } from './highway.js';
import { fork, rollingDrive, sampleHz } from './path.js';
import { between, Sections } from './sections.js';
import { joinBuffer, scatter, types } from './scatter.js';

const longest = Math.max(...types.map(t => t.length));
const roadSpan = Math.hypot(2 * halfWidth, Math.max(...types.map(t => t.height)));

export function approachMetres(kmh) {
  const closing = kmh - traffic.cruiseKmh;
  return traffic.firstMetres * Math.max(1, closing / (handling.referenceKmh - traffic.cruiseKmh));
}

// Bound camera-space depth over the whole road, including pan, tilt and
// suspension travel. Behind the eye or past the far plane is safe at any
// aspect ratio and FOV. Allow five more metres beyond the longest bumper.
function recycleLimits(inside) {
  const pan = Math.abs(camera.panDeg) * Math.PI / 180;
  const tilt = Math.abs(camera.tiltDeg) * Math.PI / 180;
  const depth = Math.cos(pan) * Math.cos(tilt);
  const sweep = (2 * halfWidth + wind.shake) * Math.sin(pan)
    + (camera.height + camera.rise + wind.shake) * Math.sin(tilt);
  const buffer = longest / 2 + 5 + sweep / depth;
  const limits = {
    behind: camera.distance + camera.pullBack + camera.throttleBack + buffer,
    ahead: camera.far / depth - camera.distance + camera.brakeIn + buffer,
  };
  if (!inside) return limits;

  // A head turn adds to body yaw and suspension angles. Bound the full
  // sweep, even when the next frame looks across the entire road.
  const angle = (handling.maxHeadingDeg + handling.oversteer.yawDeg
    + handling.rollDeg + handling.pitchDeg + Math.abs(cockpit.pitchDeg)
    + Math.abs(cockpit.lookLimit)) * Math.PI / 180;
  if (angle >= Math.PI / 2) return { behind: Infinity, ahead: Infinity };
  const eye = Math.hypot(cockpit.eyeRight, cockpit.eyeUp, cockpit.eyeForward)
    + 2 * Math.abs(cockpit.movement) + Math.abs(wind.shake * cockpit.shake) * (2 + camera.passKick);
  const margin = longest / 2 + 5 + (eye + roadSpan * Math.sin(angle)) / Math.cos(angle);
  limits.behind = Math.max(limits.behind, margin);
  limits.ahead = Math.max(limits.ahead, cockpit.far / Math.cos(angle) + margin);
  return limits;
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
      // When rejoining just above traffic speed, allow the player to
      // accelerate through the clear run-in at roughly 20 km/h per second.
      const deficit = Math.max(0, startSpeedKmh - driver.speed * 3.6);
      const lead = prev ? 0 : traffic.approachSeconds + deficit / 20;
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
      const from = prev ? start - joinBuffer : start + approachMetres(driver.speed * 3.6);
      let plan;
      // Compare feasible plans on a busy road. Shorter split limits can
      // leave too little space for Easy's extra metre of side clearance.
      let best = Infinity, choices = 0;
      for (let i = 0; i < 100; i++) {
        const candidate = fork(this.random, driver, start, profile, lead, duration, prev?.fast);
        if (candidate && scatter(this.random, prev, candidate, from)) {
          if (candidate.cost < best) {
            best = candidate.cost;
            plan = candidate;
          }
          if (++choices >= (profile.name === 'hard' ? 5 : 1) || best <= 0) break;
        } else if (!plan && i % 8 === 7) {
          // Vary the rhythm first. If short forks repeatedly fail, allow
          // the longest turn in this section's timing range.
          const timing = i >= 31 ? profile.timing[1] : between(profile.timing, this.random);
          duration = profile.forkSeconds * timing;
          if (traffic.maxSplitSeconds >= 1.5) continue;
          if (i === 7) profile.margin = Math.min(profile.margin, traffic.sections.medium.margin);
          if (i === 15) profile.margin = Math.min(profile.margin, traffic.sections.hard.margin);
        }
      }
      if (!plan) throw new Error('Could not separate traffic routes in ' + profile.name);
      plan.arrival = arrival;
      this.forks.push(plan);
      this.cars.push(...plan.cars);
    }
    this.cars.sort((a, b) => a.at - b.at);
    for (const car of this.cars) car.ahead = car.at - this.distance;
  }

  // Shift predicted arrivals for the next fill. Regenerating any existing
  // forks here could remove cars still visible in front of the driver.
  retime() {
    const current = this.forks.find(f => f.end >= this.distance);
    if (!current || this.clock.forced) return;
    const samples = current.paths[0].points;
    const i = samples.findIndex(p => p.at >= this.distance);
    if (i < 0) return;
    const drift = this.clock.time - (current.arrival + i / sampleHz);
    if (Math.abs(drift) < traffic.retimeSeconds) return;
    for (const f of this.forks) f.arrival += drift;
  }

  step(dt, drive, advance, elapsed = dt, inside = false) {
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
      // At 325 km/h we close over 40 cm per tick. Sample both ends of
      // the part of this tick spent alongside the NPC, including partial
      // ticks at its bumpers. Only pay once our rear bumper clears.
      const half = car.type.length / 2;
      if (closing > 0 && closing >= dt * rules.minPassKmh / 3.6 && before >= -half && dz <= half) {
        const lateral = drive.lateralSpeed * dt;
        const enter = dx + lateral * Math.min(1, (half - dz) / closing);
        const exit = dx + lateral * Math.max(0, (-half - dz) / closing);
        const gap = Math.min(Math.abs(enter), Math.abs(exit)) - (rules.playerWidth + car.type.width) / 2;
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
    const { behind, ahead } = recycleLimits(inside);
    while (this.cars.length && this.cars[0].ahead < -behind) this.cars.shift();
    while (this.forks.length && this.forks[0].end < this.distance - behind) this.forks.shift();
    if (this.clock.time >= (this.nextCheck ?? 0)) {
      this.retime();
      this.nextCheck = this.clock.time + 0.5;
    }
    if (closing > 0 && (!this.forks.length ||
        this.forks.at(-1).end < this.distance + traffic.viewDistance)) {
      this.fill(drive);
    } else if (this.cars[0]?.ahead > ahead) {
      this.cars = [];
      this.forks = [];
    }
  }
}
