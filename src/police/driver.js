import { Perception, project } from './perception.js';
import { route } from './route.js';
import { reflex, steer } from './control.js';
import { bumperSpan } from './patrol.js';

export class Officer {
  senses = new Perception();
  until = 0;
  cap = Infinity;
  reason = 'launch';
  bias = 0;
  pushing = false;
  recovering = false;
  emergency = false;
  interception = null;

  constructor(x, seed) {
    this.target = x;
    this.seed = seed;
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  steeringLine(time) {
    const turn = this.interception;
    return turn && time + 1e-8 < turn.release ? turn.line : this.target;
  }

  decide(time, car, view, skill, stats) {
    const p = view.player;
    const committed = time < this.until;
    const candidate = route(car, view, skill, { target: this.target, committed, bias: this.bias });
    // A side-by-side target is occupied space until both bumpers clear.
    const z = p ? p.distance - car.distance : Infinity;
    const gap = z - bumperSpan();
    const side = p && Math.sign(car.x - p.x);
    if (p && z < bumperSpan() + 0.75 && side && candidate.reason === 'intercept') {
      const clear = p.x + side * 2.85;
      if ((candidate.target - clear) * side < 0) candidate.target = Math.max(-car.limit, Math.min(car.limit, clear));
    }
    const change = Math.abs(candidate.target - this.target);
    this.cap = candidate.cap;
    // A reachable adjacent route can be urgent even without a speed cap.
    const { opening } = candidate;
    const outside = x => opening && (x < opening.lo || x > opening.hi);
    const urgent = Number.isFinite(this.cap) || Math.abs(z) < bumperSpan() + 0.75 ||
      Boolean(outside(this.target) || outside(this.steeringLine(time)));
    this.pushing = candidate.reason === 'late transfer' && Math.abs(candidate.target - car.x) > 2;
    // Passing the held line by a few centimetres doesn't turn a retreating
    // prediction into a fresh interception in the other direction.
    const heading = this.interception?.release && this.reason === 'committed'
      ? this.interception.side : this.target - car.x;
    const reversal = (candidate.target - car.x) * heading < 0;
    if (this.diagnostics) {
      this.trace = {
        time,
        candidate: { target: candidate.target, cap: candidate.cap, reason: candidate.reason },
        committed,
        urgent,
        reversal,
        change,
        player: p ? { x: p.x, distance: p.distance, lateral: p.lateral, speed: p.speed,
          confidence: p.confidence, aim: p.aim, age: time - p.time } : null,
        traffic: view.traffic.map(v => ({ x: v.x, distance: v.distance, width: v.width,
          length: v.length, speed: v.speed, age: v.age })),
      };
    }
    const fresh = p && time - p.time <= skill.reactionSeconds + 1 / 120 + 1e-8;
    if (!committed || !fresh || urgent || this.recovering || z <= 0) this.interception = null;
    if (committed && !urgent && reversal && change < 1 + 5 * (1 - skill.reconsider)) {
      this.reason = 'committed';
    } else {
      const predicts = p?.confidence > 0.45 && Math.abs(candidate.target - car.x) > 1.4;
      if ((change > 1.2 || predicts) && (!committed || reversal)) {
        const correcting = reversal && (Math.abs(car.lateralSpeed) > 1.2 || this.reason === 'committed');
        if (correcting) stats.corrections++;
        stats.turns++;
        this.until = time + skill.commitmentSeconds * (0.65 + (p?.confidence ?? 0));
        // Require a fresh, close prediction and actual movement into it.
        // A turn taken solely for traffic cannot arm a delayed correction.
        const dir = Math.sign(candidate.target - car.x);
        const pursuing = skill.interceptSeconds > 0 && predicts && fresh && !urgent &&
          !this.recovering && z > 0 && z < 24 && dir * car.lateralSpeed > 1.2 &&
          dir * p.lateral > 0.8 && dir * (p.aim - car.x) > 1.4;
        this.interception = pursuing ? { side: dir, release: 0 } : null;
        // A misread is a biased estimate of the usable opening. Its cost
        // depends on clearance and momentum, never on a timer or a pass.
        this.bias = this.random() < skill.errorChance ?
          (2 * this.random() - 1) * (1.12 - skill.precision) * 1.5 : 0;
        if (this.bias) stats.misreads++;
        this.lastTurn = { time, from: this.target, to: candidate.target, correcting,
          reason: candidate.reason, confidence: p?.confidence ?? 0 };
      } else if (this.interception && !this.interception.release) {
        // Steering can unwind while the new target is still on the same
        // side. Keep the last safe line once, never a fixed wheel input.
        const dir = this.interception.side;
        if (dir * car.lateralSpeed <= 0 || reversal) {
          this.interception = null;
        } else if (dir * car.lateralSpeed > 1.2 && dir * (this.target - car.x) > 0 &&
            dir * (this.target - candidate.target) > 0.3 && dir * (this.target - p.aim) > 0.3 &&
            steer(car, this.target, skill.precision) !== steer(car, candidate.target, skill.precision)) {
          this.interception.line = this.target;
          this.interception.release = Math.min(this.until, time + skill.interceptSeconds);
        }
      }
      this.target = candidate.target;
      this.reason = candidate.reason;
    }
    if (!p) {
      if (this.repositioning) {
        this.cap = 0;
        this.reason = 'reposition';
      }
      return;
    }
    this.repositioning = z < 0;
    const aligned = Math.abs(p.x - car.x) < 2.2;
    // Trail the observed rear bumper on a closing line. An open passing
    // lane can carry us past. Lift to tuck back in after an overshoot.
    const passing = !aligned && Math.abs(this.target - p.x) > 2.8 && car.speed - p.speed > 10;
    if (z < 0 || (gap < 0 && !passing)) {
      this.cap = Math.min(this.cap, Math.max(0, p.speed - 5));
      this.reason = 'reposition';
    } else if (!passing) {
      const room = Math.max(0, gap - 1.15);
      this.cap = Math.min(this.cap, p.speed + Math.min(room * 1.6 + 0.22, Math.sqrt(12 * room) + 0.22));
      if (gap < 6 && this.reason === 'intercept') this.reason = 'follow';
    }
  }

  inputs(time, car, player, cars, skill, zone, stats) {
    const { snapshot, near } = this.senses.sample(time, car, player, cars, skill, zone);
    if (zone === 'suspended') {
      // Only passive lane keeping and collision avoidance remain active.
      this.target = car.x;
      // Cruise just below the slowest ordinary traffic. Keep a physical
      // stopping buffer instead of gaining ground across discarded road.
      this.cap = 23;
      this.reason = 'suspended';
      this.until = 0;
      this.interception = null;
      this.repositioning = this.pushing = false;
      this.bias = 0;
      if (this.diagnostics) this.trace = null;
    } else if (snapshot) {
      this.decide(time, car, project(snapshot.tracks, time, car.limit, skill), skill, stats);
    }
    const line = this.steeringLine(time);
    let direction = steer(car, line, skill.precision);
    const slip = Math.abs(car.slip);
    if (!this.recovering && slip > 0.52 - skill.recovery * 0.36) {
      this.recovering = true;
      stats.slides++;
    }
    if (this.recovering) {
      direction = -Math.sign(car.slip);
      if (slip < 0.045) {
        this.recovering = false;
        stats.recoveries++;
      }
    } else if (car.turn * direction > car.tune.oversteer.breakaway + 0.08 - skill.stability * 0.13 +
        (this.pushing ? 0.1 : 0)) {
      direction = 0;
    }
    const hazard = reflex(car, near, direction);
    if (hazard.emergency && !this.emergency) stats.emergencies++;
    if (hazard.emergency || hazard.direction !== direction) {
      if (hazard.emergency && line !== this.target && hazard.direction === direction && !this.recovering) {
        hazard.direction = 0;
      }
      this.until = 0;
      this.interception = null;
    }
    if (this.recovering) this.interception = null;
    this.emergency = hazard.emergency;
    const brake = hazard.emergency || car.speed > this.cap + 0.55;
    const gas = !brake && !this.recovering && car.speed < this.cap;
    return { gas, brake, left: hazard.direction < 0, right: hazard.direction > 0 };
  }
}
