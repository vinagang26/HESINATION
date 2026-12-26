import { Scoring } from './scoring.js';
import { flowKmh, scoring, camera, cockpit, handling, rules, startSpeedKmh, traffic, wind } from './config.js';
import { halfWidth, laneCenters } from './highway.js';
import { fork, rollingDrive, sampleHz } from './path.js';
import { between, Sections } from './sections.js';
import { joinBuffer, scatter, types } from './scatter.js';

const longest = Math.max(...types.map(t => t.length));
const roadSpan = Math.hypot(2 * halfWidth, Math.max(...types.map(t => t.height)));

export function approachMetres(kmh, profile = traffic.sections.easy) {
  const cruise = flowKmh(profile);
  const closing = kmh - cruise;
  return traffic.firstMetres * Math.max(1, closing / (handling.referenceKmh - cruise));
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

// Signed separation along all four rectangle normals. Measure visible gaps
// with the full bodies and apply forgiveness only when testing for impact.
function separation(yaw, other, dx, dz, inset = false) {
  const side = inset ? rules.sideInset : 0, end = inset ? rules.endInset : 0;
  const w = rules.playerWidth / 2 - side, l = rules.playerLength / 2 - end;
  const a = other.width / 2 - side, b = other.length / 2 - end;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const s = Math.abs(sin), c = Math.abs(cos);
  const span = b + w * s + l * c;
  const x = Math.abs(dx) - (a + w * c + l * s);
  const z = Math.abs(dz) - span;
  const across = Math.abs(dx * cos - dz * sin) - (w + a * c + b * s);
  const along = Math.abs(dx * sin + dz * cos) - (l + a * s + b * c);
  return { x, z, across, along, span, gap: Math.max(x, z, across, along) };
}

// At highway speeds a single tick can bury a bumper deeper than the
// lateral overlap. The last axis to close gives the initial contact normal.
function lateralImpact(prev, now, yaw) {
  const threshold = Math.cos(rules.paint.normalDeg * Math.PI / 180);
  const entry = axis => prev.gap < 0 ? now[axis]
    : prev[axis] < 0 ? -Infinity : prev[axis] / (prev[axis] - now[axis]);
  const x = entry('x'), z = entry('z'), across = entry('across'), along = entry('along');
  const last = Math.max(x, z, across, along);
  if (last === z) return false;
  if (last === x) return true;
  return Math.abs(last === across ? Math.cos(yaw) : Math.sin(yaw)) >= threshold;
}

export class Traffic {
  constructor(random = Math.random, forced = null, player = rollingDrive(), setup) {
    if (import.meta.env?.DEV && Traffic.startCourse) random = Traffic.startCourse(this, player, random);
    this.random = random;
    this.clock = new Sections(random, forced);
    this.distance = this.time = 0;
    this.scoring = new Scoring(setup, forced);
    this.nudge = 0;
    this.hit = null;
    this.force(forced, player);
  }

  get score() { return this.scoring.score; }

  get section() {
    if (this.clock.forced === 'mix') return this.forks.find(f => f.end + f.offset > this.distance)?.profile.name ?? 'mix';
    return this.clock.at().name;
  }
  get pattern() { return this.forks.find(f => f.end + f.offset > this.distance)?.pattern; }

  // Manual test selection starts a fresh clear approach, preserving the
  // running clock, current car state, score and streak.
  force(name, player) {
    this.clock.forced = name;
    this.trailing = [];
    this.cars = [];
    this.forks = [];
    this.visibility = { checked: 0, rejected: 0 };
    this.reference = flowKmh(traffic.sections[name] ?? (name === 'mix' ? traffic.sections.easy : this.clock.at())) / 3.6;
    if (player.speed > 0) this.fill(player);
  }

  fill(player) {
    while (!this.forks.length || this.tail() < this.distance + traffic.viewDistance) {
      const prev = this.forks.at(-1);
      const start = prev?.end ?? this.distance;
      const driver = prev?.paths[0].drive ?? player;
      const arrival = prev ? prev.arrival + prev.seconds : this.clock.time;
      const offset = Math.max(0, arrival - this.clock.time);
      const deficit = Math.max(0, startSpeedKmh - driver.speed * 3.6);
      const lead = prev ? 0 : traffic.approachSeconds + deficit / 20;
      const profile = this.clock.forced === 'mix'
        ? this.clock.shuffle(this.random, prev?.profile.name)
        : this.clock.at(offset + lead + 0.02);
      const flow = flowKmh(profile) / 3.6;
      if (flow >= handling.topSpeedKmh / 3.6 || (!prev && player.speed <= flow)) return;
      if (!prev) this.reference = flow;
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

      // Intersect the incoming and outgoing moving frames at the guided
      // driver's arrival. The faster driver sees the same cars earlier,
      // so carry its exit position through that change of coordinates too.
      const due = prev ? prev.due + prev.seconds : this.time;
      const fastDue = prev ? prev.fastDue + prev.fast.points.length / sampleHz : this.time;
      let eta = Math.max(0, due - this.time);
      let fastEta = Math.max(0, fastDue - this.time);
      // After the player has taken a branch, discard timing drift from
      // the other simulation. Both clocks are possible on the initial fill.
      const position = (path, due) => {
        const active = this.forks.find(f => f[due] + path(f).points.length / sampleHz >= this.time);
        if (!active) return Infinity;
        const index = Math.round((this.time - active[due]) * sampleHz) - 1;
        return active.offset + (index < 0 ? active.start : path(active).points[index].at);
      };
      if (prev) {
        const guided = position(f => f.paths[0], 'due');
        const flat = position(f => f.fast, 'fastDue');
        if (this.time < this.forks[0].due || this.distance > guided + joinBuffer) eta = fastEta;
        else if (this.distance < flat - joinBuffer) fastEta = eta;
      }
      const delta = prev ? prev.flow - flow : 0;
      const shift = prev ? prev.offset + delta * eta : 0;
      const fast = prev && { drive: prev.fast.drive, at: prev.fast.at + delta * (fastEta - eta) };
      const from = prev ? (delta ? Math.max(start, fast.at) + joinBuffer : start - joinBuffer)
        : start + approachMetres(driver.speed * 3.6, profile);
      const quotas = prev?.profile.name === profile.name ? prev.quotas : laneCenters.map(() => this.random());
      let plan, choices = 0;
      for (let i = 0; i < traffic.planAttempts; i++) {
        const candidate = fork(this.random, driver, start, profile, lead, duration, fast);
        if (candidate) {
          Object.assign(candidate, { quotas: quotas.slice(), flow, offset: shift, arrival, eta, fastEta, due, fastDue });
          scatter(this.random, prev, candidate, from, this.cars, this.visibility);
          if (!plan || candidate.cost < plan.cost) plan = candidate;
          if (++choices >= traffic.planChoices) break;
        } else if (!plan && (i + 1) % traffic.retryEvery === 0) {
          // Coming out of a slow turn into faster traffic, the fast driver
          // can already be past the nominal merge. Give the guided driver
          // time to reach a junction that both simulations can steer to.
          const batch = (i + 1) / traffic.retryEvery;
          const timing = batch < traffic.planChoices ? between(profile.timing, this.random) : profile.timing[1];
          duration = profile.forkSeconds * timing
            + Math.max(0, batch - traffic.planChoices) * traffic.retryExtension;
        }
      }
      if (!plan) throw new Error('Could not plan traffic routes in ' + profile.name);
      this.forks.push(plan);
      this.cars.push(...plan.cars);
      this.cars.sort((a, b) => a.at - b.at);
    }
    for (const car of this.cars) car.ahead = car.at - this.distance;
  }

  tail() {
    const last = this.forks.at(-1);
    return last.end + last.offset;
  }

  // Advance leaders first, independently in every lane. A faster follower
  // takes its leader's pace before consuming the reserved bumper interval.
  moveCars(dt) {
    const leaders = [];
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const leader = leaders[car.lane];
      const speed = car.desiredSpeed ?? this.reference;
      let next = car.at + (speed - this.reference) * dt;
      if (leader && car.lane != null) {
        const gap = Math.max(car.floor, leader.gap);
        next = Math.min(next, leader.at - (car.type.length + leader.type.length) / 2 - gap);
      }
      car.speed = dt ? this.reference + (next - car.at) / dt : speed;
      car.at = next;
      car.ahead = next - this.distance;
      leaders[car.lane] = car;
    }
    this.cars.sort((a, b) => a.at - b.at);
  }

  // Shift predicted arrivals for the next fill. Regenerating any existing
  // forks here could remove cars still visible in front of the driver.
  retime() {
    const current = this.forks.find(f => f.end + f.offset >= this.distance);
    if (!current || this.clock.forced) return;
    const samples = current.paths[0].points;
    const i = samples.findIndex(p => p.at + current.offset >= this.distance);
    if (i < 0) return;
    const drift = this.clock.time - (current.arrival + i / sampleHz);
    if (Math.abs(drift) < traffic.retimeSeconds) return;
    for (const f of this.forks) f.arrival += drift;
  }

  contact(car, drive, dx, lateral, before, body) {
    const paint = rules.paint;
    if (body.gap > paint.resetGap + 1e-9) car.painted = false;
    const hit = separation(drive.yaw, car.type, dx, car.ahead, true);
    if (hit.gap >= 0) {
      car.rubbing = false;
      return;
    }
    // Keep the entry normal while sliding past a corner, including at
    // the exit bumper. A deeper intrusion is still a crash on every tick.
    if (!car.rubbing) {
      const prev = separation(this.previousYaw ?? drive.yaw, car.type, dx + lateral, before, true);
      car.rubbing = lateralImpact(prev, hit, drive.yaw);
    }
    if (!car.rubbing || -hit.gap >= paint.depth - 1e-9) {
      this.hit = car;
      return;
    }
    if (car.painted) return;
    car.painted = true;
    drive.speed = Math.max(0, drive.speed - paint.speedLossKmh / 3.6);
    this.nudge -= Math.sign(dx) * paint.yawDeg * Math.PI / 180;
    this.scoring.paint();
    this.onPaint?.(car);
  }

  step(dt, drive, advance, elapsed = dt, inside = false) {
    if (this.hit) return;
    this.clock.advance(elapsed);
    this.time += dt;
    this.distance += advance - this.reference * dt;
    for (const f of this.forks) f.offset += (f.flow - this.reference) * dt;
    this.moveCars(dt);
    // Some cars leave the camera pool inside the median's rear window.
    // Advance just their samples without changing traffic or rendering.
    for (const sample of this.trailing) sample.ahead += sample.speed * dt - advance;
    if (this.trailing.length) {
      this.trailing = this.trailing.filter(sample => sample.ahead >= -scoring.behind && sample.ahead < 0);
    }
    const profile = traffic.sections[this.section];
    this.scoring.step(dt, drive.speed * 3.6, this.cars, this.trailing, profile ? flowKmh(profile) : this.reference * 3.6);

    // Drive computes a fresh heading each tick. Layer the short contact
    // response over it without changing steering or lateral velocity.
    const heading = drive.yaw;
    this.nudge *= Math.exp(-dt / rules.paint.yawDecay);
    drive.yaw = heading + this.nudge;
    const lateral = drive.lateralSpeed * dt;
    for (const car of this.cars) {
      const dz = car.ahead;
      if (dz > rules.playerLength + longest) break;
      const closing = advance - car.speed * dt;
      const before = dz + closing;
      const dx = car.x - drive.x;
      const body = separation(drive.yaw, car.type, dx, dz);
      this.contact(car, drive, dx, lateral, before, body);
      if (this.hit) return;
      if (car.passed) continue;
      if (dz > body.span) {
        car.closest = Infinity;
        continue;
      }
      if (closing > 0 && closing + 1e-12 >= dt * rules.minPassKmh / 3.6 && before >= -body.span) {
        // Include the fractional ticks at entry and exit, while the two
        // longitudinal projections overlap.
        const enter = Math.min(1, (body.span - dz) / closing);
        const exit = Math.max(0, (-body.span - dz) / closing);
        const gapAt = t => t === 0 ? body.gap
          : separation(drive.yaw, car.type, dx + lateral * t, dz + closing * t).gap;
        car.closest = Math.max(0, Math.min(car.closest ?? Infinity, gapAt(enter), gapAt(exit)));
      }
      if (dz < -body.span) {
        car.passed = true;
        this.scoring.pass(car.closest ?? Infinity, drive.speed * 3.6);
      }
    }
    drive.yaw = this.previousYaw = heading + this.nudge;
    const { behind, ahead } = recycleLimits(inside);
    while (this.cars.length && this.cars[0].ahead < -behind) {
      const { ahead, speed } = this.cars.shift();
      if (ahead >= -scoring.behind) this.trailing.push({ ahead, speed });
    }
    while (this.forks.length && this.forks[0].end + this.forks[0].offset < this.distance - behind) this.forks.shift();
    if (this.clock.time >= (this.nextCheck ?? 0)) {
      this.retime();
      this.nextCheck = this.clock.time + 0.5;
    }
    if (advance > (this.forks.at(-1)?.flow ?? this.reference) * dt &&
        (!this.forks.length || this.tail() < this.distance + traffic.viewDistance)) {
      this.fill(drive);
    } else if (this.cars[0]?.ahead > ahead) {
      this.cars = [];
      this.forks = [];
    }
  }
}
