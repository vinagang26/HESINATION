import { police } from '../config.js';
import { starsFor } from './stars.js';
import { bumperSpan, patrol, setPerformance } from './patrol.js';
import { clearCorridor, resolveContacts } from './contact.js';
import { Officer } from './driver.js';

export { copLength, copWidth } from './patrol.js';

const pose = d => ({ distance: d.distance, x: d.x, yaw: d.yaw });

export class CopAI {
  caught = false;
  held = 0;
  time = 0;
  trend = 0;
  input = { gas: true };
  zone = 'close';
  touching = new Set();
  stats = { turns: 0, corrections: 0, misreads: 0, emergencies: 0, slides: 0, recoveries: 0,
    playerContacts: 0, trafficContacts: 0 };

  constructor(player, scoring, tune = police, seed = 42) {
    this.tune = tune;
    this.stars = starsFor(scoring.score, 0, tune.thresholds);
    this.drive = patrol(player, tune.patrol, this.level);
    this.previous = pose(player);
    this.officer = new Officer(this.x, seed);
  }

  get level() { return this.tune.levels[this.stars || 1]; }
  get x() { return this.drive.x; }
  get speed() { return this.drive.speed; }
  get z() { return this.previous.distance - this.drive.distance; }
  get gap() { return this.z - bumperSpan(); }
  get range() { return Math.hypot(Math.max(0, Math.abs(this.z) - bumperSpan()), this.x - this.previous.x); }
  get visible() { return this.zone !== 'suspended'; }

  resetRoad() {
    this.officer = new Officer(this.x, this.officer.seed);
    this.input = { gas: true };
    this.touching.clear();
    this.held = 0;
  }

  // Traffic has advanced all bodies to this tick before contact. Only
  // contact can modify Drive's integrated pose, never a pursuit decision.
  step(dt, player, run) {
    if (this.caught || dt <= 0) return;
    if (run.hit) {
      this.held = 0;
      return;
    }
    const range = this.range;
    this.zone = this.z > (this.zone === 'suspended' ? 540 : 640) ? 'suspended' :
      this.z > 270 ? 'distant' : 'close';
    if (this.drive.tune.topSpeedKmh !== this.level.topSpeedKmh) setPerformance(this.drive, this.level);
    const before = pose(this.drive);
    this.drive.step(dt, this.input, { assists: false });
    resolveContacts(this, before, player, run.cars, dt);
    this.previous = pose(player);
    this.time += dt;
    // Sense all participants at the same instant. Apply these pedals and
    // steering on the next fixed step, including any immediate reflex.
    const last = this.officer.lastTurn;
    this.input = this.officer.inputs(this.time, this.drive, player, run.cars, this.tune.driver, this.zone, this.stats);
    if (last !== this.officer.lastTurn) this.onManeuver?.({ kind: 'turn', ...this.officer.lastTurn });
    const delta = this.range - range;
    this.trend = Math.abs(delta) < dt * 0.1 ? 0 : Math.sign(delta);
  }

  capture(dt, player, run) {
    if (this.caught || dt <= 0) return;
    this.stars = starsFor(run.score, this.stars, this.tune.thresholds);
    const valid = !run.hit && this.zone !== 'suspended' && this.gap >= -1e-7 &&
      this.gap < this.level.catchGapM && clearCorridor(this.drive, player, run.cars);
    if (this.held && !valid && !run.hit) {
      this.onManeuver?.({ kind: 'holdLost', time: this.time, duration: this.held, gap: this.gap,
        lateral: player.x - this.x, speed: this.speed, turn: this.officer.lastTurn });
    }
    this.held = valid ? this.held + dt : 0;
    this.caught = valid && this.held + 1e-9 >= this.level.catchHoldSeconds;
  }
}
