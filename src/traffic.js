import { separation, lateralImpact } from './collision.js';
import { Scoring } from './scoring.js';
import { flowKmh, camera, freeLook, police, cockpit, handling, rules, startSpeedKmh, traffic, wind } from './config.js';
import { halfWidth, laneCenters, laneWidth } from './highway.js';
import { fork, rollingDrive } from './path.js';
import { between, Sections } from './sections.js';
import { scatter, types } from './scatter.js';

const longest = Math.max(...types.map(t => t.length));
const roadSpan = Math.hypot(2 * halfWidth, Math.max(...types.map(t => t.height)));

function planningHorizon() {
  return Math.max(traffic.viewDistance, traffic.sightMetres + 70, traffic.minimap.lookahead + traffic.minimap.window);
}

export function approachMetres(kmh, profile = traffic.sections.flatOut) {
  const cruise = flowKmh(profile);
  const closing = kmh - cruise;
  return traffic.firstMetres * Math.max(1, closing / (handling.referenceKmh - cruise));
}

// Both views can reverse at any time. Keep a full pursuit gap before the fade.
export function rearFadeStart() {
  return Math.max(...Object.values(police.levels).map(level => level.startGapM)) + freeLook.rearMargin;
}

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

export class Traffic {
  constructor(random = Math.random, forced = null, player = rollingDrive(), setup) {
    this.scoring = new Scoring(setup, forced);
    if (import.meta.env?.DEV && Traffic.startCourse) random = Traffic.startCourse(this, player, random);
    this.random = random;
    this.clock = new Sections(random, forced);
    this.distance = this.time = 0;
    this.nudge = 0;
    this.hit = null;
    this.force(forced, player);
  }

  get score() { return this.scoring.score; }

  get section() { return this.clock.at().name; }
  get pattern() { return this.forks.find(f => f.end + f.offset > this.distance)?.pattern; }

  force(name, player) {
    if (name) this.scoring.eligible = false;
    this.patrol?.resetRoad();
    this.clock.forced = name;
    this.cars = [];
    this.forks = [];
    this.visibility = { checked: 0, rejected: 0, retries: 0, fallback: 0, groups: 0 };
    this.reference = flowKmh(this.clock.at()) / 3.6;
    if (player.speed > 0) this.fill(player);
  }

  fill(player) {
    const horizon = planningHorizon() + 25;
    // Extra trailing bodies take part in contact and following only.
    // Keep the same generator input as the player-only road.
    const active = this.patrol ? this.cars.filter(c => !c.retired) : this.cars;
    while (!this.forks.length || this.tail() < this.distance + horizon) {
      const prev = this.forks.at(-1);
      const driver = prev?.fast.drive ?? player;
      const start = prev?.end ?? this.distance;
      const due = prev ? prev.due + prev.seconds : this.time;
      const eta = Math.max(0, due - this.time);
      // The odometer is in world metres. Layout coordinates move with the
      // traffic. Intersect neighbouring frames at the predicted crossing.
      const ahead = prev ? this.tail() - this.distance + prev.flow * eta : 0;
      const profile = this.clock.at(ahead + (prev ? driver.speed * 2 : 0));
      if (prev) {
        const change = profile.flowSpeed - prev.profile.flowSpeed;
        profile.flowSpeed = prev.profile.flowSpeed +
          Math.max(-traffic.flowStepKmh, Math.min(traffic.flowStepKmh, change));
      }
      const flow = flowKmh(profile) / 3.6;
      if (flow >= handling.topSpeedKmh / 3.6 || (!prev && player.speed <= flow)) return;
      if (!prev) this.reference = flow;

      const from = start + (prev ? traffic.joinBuffer : approachMetres(driver.speed * 3.6, profile));
      const lead = prev ? 0 : traffic.approachSeconds + Math.max(0, startSpeedKmh - driver.speed * 3.6) / 20;
      const quotas = prev?.quotas ?? laneCenters.map(() => this.random());
      let kind = this.random() < profile.brakeChance ? 'brake'
        : this.random() >= profile.threadChance ? 'free'
        : this.random() < profile.requiredShare ? 'required' : 'thread';
      let plan, choices = 0;
      const tries = Math.max(2, Math.floor(traffic.planAttempts));
      for (let i = 0; i < tries; i++) {
        if (i === tries - 1 && !plan) {
          kind = 'free';
          this.visibility.fallback++;
        }
        const duration = Math.max(3, profile.forkSeconds * between(profile.timing, this.random));
        const candidate = fork(this.random, driver, start, profile, lead, duration, kind);
        if (!candidate || candidate.end <= start) continue;
        const offset = prev ? prev.offset + (prev.flow - candidate.flow) * eta : 0;
        Object.assign(candidate, { quotas: quotas.slice(), offset, eta, due });
        if (!scatter(this.random, prev, candidate, from, active, this.visibility)) {
          this.visibility.retries++;
          continue;
        }
        if (!plan || candidate.cost < plan.cost) plan = candidate;
        if (++choices >= traffic.planChoices || kind === 'brake') break;
      }
      if (!plan) throw Error('Could not plan traffic routes in ' + profile.name);
      this.visibility.groups++;
      this.forks.push(plan);
      if (!prev && this.patrol && this.patrol.z < 0) {
        // A manual sector reset can start a fresh road around a passing unit.
        plan.cars = plan.cars.filter(c => Math.abs(c.at - this.distance + this.patrol.z) > 14);
      }
      this.cars.push(...plan.cars);
      if (active !== this.cars) {
        active.push(...plan.cars);
        active.sort((a, b) => a.at - b.at);
      }
      this.cars.sort((a, b) => a.at - b.at);
    }
    for (const car of this.cars) car.ahead = car.at - this.distance;
  }

  tail() {
    const last = this.forks.at(-1);
    return last.end + last.offset;
  }

  // Follow the leader's new position, slowing gradually at the relative
  // stopping distance. The geometric cap also protects unusual long ticks.
  moveCars(dt) {
    const leaders = [];
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const leader = leaders[car.lane];
      const cruise = car.desiredSpeed ?? this.reference;
      let speed = Math.min(cruise, (car.speed ?? cruise) + traffic.followAccel * dt);
      let limit = Infinity;
      if (leader && car.lane != null) {
        const gap = Math.max(car.floor, leader.floor ?? 0, leader.gap);
        limit = leader.at - (car.type.length + leader.type.length) / 2 - gap;
        const room = limit - car.at - (leader.speed - this.reference) * dt;
        const a = Math.max(0.1, traffic.followDecel);
        // Invert the discrete stopping distance for n closing steps.
        // A continuous sqrt(2as) bound leaves an extra half-tick of
        // travel and makes the last approach to a leader abrupt.
        if (dt > 0 && speed > leader.speed && room < (speed - leader.speed) ** 2 / (2 * a) + speed * dt) {
          const steps = Math.max(1, Math.ceil((Math.sqrt(1 + 8 * Math.max(0, room) / (a * dt * dt)) - 1) / 2));
          const allowed = Math.max(0, room) / (steps * dt) + a * dt * (steps - 1) / 2;
          speed = Math.min(speed, leader.speed + allowed);
        }
      }
      const next = Math.min(limit, car.at + (speed - this.reference) * dt);
      car.speed = dt ? this.reference + (next - car.at) / dt : speed;
      car.at = next;
      car.ahead = next - this.distance;
      leaders[car.lane] = car;
    }
    this.cars.sort((a, b) => a.at - b.at);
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
    this.scoring.breakStreak(); // TODO: hook for future trading paint scoring.
    this.onPaint?.(car);
  }

  step(dt, drive, advance, _elapsed = dt, inside = false) {
    if (this.hit || this.patrol?.caught || dt <= 0) return;
    const before = drive.distance;
    const speedKmh = drive.speed * 3.6;
    // Use the unrounded Drive step when it agrees with the supplied displacement.
    // A position reset or teleport cannot contribute extra metres.
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(before));
    let metres = advance;
    if (drive.stepMetres != null) {
      metres = Math.abs(advance - drive.stepMetres) <= tolerance ? drive.stepMetres : 0;
    } else if (metres > drive.speed * dt + tolerance) metres = 0;
    this.time += dt;
    this.distance += advance - this.reference * dt;
    for (const f of this.forks) f.offset += (f.flow - this.reference) * dt;
    this.moveCars(dt);
    if (this.patrol) {
      this.patrol.step(dt, drive, this);
      // Rear contact with a cruiser ahead may shorten the player's step.
      const correction = drive.distance - before;
      advance += correction;
      metres += Math.min(0, correction);
      this.distance += correction;
    }
    this.clock.advance(advance);
    const lane = Math.round((drive.x - laneCenters[0]) / laneWidth);
    // Contacts change the next velocity instantaneously. Only a position
    // correction shortens this tick's already integrated forward movement.
    this.scoring.step(dt, drive.speed * 3.6, this.cars, lane, metres,
      (drive.stepStartSpeed ?? drive.speed) * 3.6, speedKmh);

    // Drive computes a fresh heading each tick. Layer the short contact
    // response over it without changing steering or lateral velocity.
    const heading = drive.yaw;
    this.nudge *= Math.exp(-dt / rules.paint.yawDecay);
    drive.yaw = heading + this.nudge;
    const lateral = drive.lateralSpeed * dt;
    for (const car of this.cars) {
      const dz = car.ahead;
      if (dz > rules.playerLength + longest) break;
      if (car.retired) continue;
      const closing = advance - car.speed * dt;
      const before = dz + closing;
      const dx = car.x - drive.x;
      const body = separation(drive.yaw, car.type, dx, dz);
      this.contact(car, drive, dx, lateral, before, body);
      if (this.hit) {
        this.scoring.breakStreak();
        this.patrol?.capture(dt, drive, this);
        return;
      }
      if (!car.passed) {
        this.scoring.observePass(car, body, closing, dt, drive.speed * 3.6, t =>
          separation(drive.yaw, car.type, dx + lateral * t, dz + closing * t).gap);
      }
    }
    drive.yaw = this.previousYaw = heading + this.nudge;
    this.patrol?.capture(dt, drive, this);
    const { behind, ahead } = recycleLimits(inside);
    // Forward rendering and route history keep their original bounds.
    this.forwardCutoff = behind;
    const retire = Math.max(behind, rearFadeStart() + Math.max(1, freeLook.fadeDistance));
    if (this.patrol) {
      // Keep a continuous road through the active pursuit and an extra
      // local window for a trailing unit, even during distant suspension.
      const z = this.patrol.z;
      for (let i = this.cars.length - 1; i >= 0; i--) {
        const car = this.cars[i];
        if (car.ahead >= -retire) {
          // Re-enter at the outer, transparent edge if the player slowed.
          if (car.retired) car.retired = false;
          continue;
        }
        car.retired = true;
        if (car.ahead < -Math.max(retire, z + 75) ||
            (car.ahead < -800 && car.ahead + z > 320)) this.cars.splice(i, 1);
      }
    } else {
      while (this.cars.length && this.cars[0].ahead < -retire) this.cars.shift();
    }
    while (this.forks.length && this.forks[0].end + this.forks[0].offset < this.distance - behind) this.forks.shift();
    // Batch lookahead checks. A few centimetres of line drift should not
    // change when a new group is seeded in a Lab comparison.
    if (this.forks.length && this.time < this.nextFill) return;
    this.nextFill = this.time + 0.2;
    if (advance > (this.forks.at(-1)?.flow ?? this.reference) * dt &&
        (!this.forks.length || this.tail() < this.distance + planningHorizon() + 25)) {
      this.fill(drive);
    } else if (this.cars[0]?.ahead > ahead) {
      this.cars = [];
      this.forks = [];
    }
  }
}
