import { police, rules } from '../config.js';
import { laneCenters } from '../highway.js';
import { starsFor } from './stars.js';

export const copLength = 5, copWidth = 2;
const sideSpeed = 9;
const horizon = 1.2;

export class CopAI {
  caught = false;
  held = 0;
  delay = 0;
  loss = 0;
  recovery = 0;
  savedM = 0;
  visible = true;
  trend = 0;

  constructor(drive, scoring, tune = police) {
    this.tune = tune;
    this.stars = starsFor(scoring.score, 0, tune.thresholds);
    const level = tune.levels[this.stars || 1];
    this.gap = level.startGapM;
    this.speed = this.cruise = Math.min(drive.speed, level.topSpeedKmh / 3.6);
    this.x = this.target = drive.x;
    scoring.addEventListener('pass', ({ detail }) => {
      if (detail.clearance > tune.threadDelayGapM) return;
      const range = tune.threadDelayGapM - tune.threadMaxLossGapM;
      const closeness = range > 0 ? Math.min(1, (tune.threadDelayGapM - detail.clearance) / range) : 1;
      this.loss = tune.threadSpeedLossKmh * (1 + closeness * (tune.threadMaxMultiplier - 1)) / 3.6;
      this.delay = tune.threadDelaySeconds;
      this.recovery = tune.threadRecoverySeconds;
      this.savedM = 0;
    });
  }

  // Positive Z is behind the player. Leave room for body yaw and pitch
  // even when the simulated bumper gap has run all the way down to zero.
  get z() {
    return (rules.playerLength + copLength) / 2 + Math.max(0.4, this.gap);
  }

  step(dt, advance, playerX, run) {
    if (this.caught || dt <= 0) return;
    if (run.hit) {
      this.held = 0;
      return;
    }
    const t = this.tune;
    this.stars = starsFor(run.score, this.stars, t.thresholds);
    const level = t.levels[this.stars || 1];
    // Match the rolling launch at minimum. Only a needle can open the gap.
    this.cruise = Math.min(level.topSpeedKmh / 3.6, Math.max(advance / dt, this.cruise + level.accelMps2 * dt));
    const remaining = this.recovery > 0 && t.threadRecoverySeconds > 0
      ? Math.min(1, this.recovery / t.threadRecoverySeconds) : 0;
    const factor = this.delay > 0 ? 1 : remaining * remaining * (3 - 2 * remaining);
    this.speed = Math.max(0, this.cruise - this.loss * factor);
    this.savedM += (this.cruise - this.speed) * dt;
    if (this.delay > 0) this.delay = this.delay > dt + 1e-9 ? this.delay - dt : 0;
    else this.recovery = Math.max(0, this.recovery - dt);
    const change = advance - this.speed * dt;
    this.trend = Math.abs(change) < 1e-9 ? 0 : Math.sign(change);
    this.gap = Math.max(0, this.gap + change);
    const inRange = this.gap < level.catchGapM;
    this.steer(dt, playerX, run.cars, inRange);
    // Use this tick's position and overlap veto, including the final tick.
    this.held = inRange && this.clearToCapture(playerX, run.cars)
      ? this.held + dt : 0;
    this.caught = this.held > 0 && this.held + 1e-9 >= level.catchHoldSeconds;
  }

  clearToCapture(playerX, cars) {
    if (!this.visible || Math.abs(this.x - playerX) >= (copWidth + rules.playerWidth) / 2) return false;
    // NPC ahead is positive down the road, while cop.z is positive behind.
    // Reserve the full corridor between the two bumpers, including corners
    // of traffic that cut into it without overlapping the cruiser itself.
    const front = -this.z + copLength / 2;
    const rear = -rules.playerLength / 2;
    const left = Math.min(this.x - copWidth / 2, playerX - rules.playerWidth / 2);
    const right = Math.max(this.x + copWidth / 2, playerX + rules.playerWidth / 2);
    return !cars.some(({ ahead, x, type }) =>
      ahead + type.length / 2 >= front && ahead - type.length / 2 <= rear &&
      x + type.width / 2 >= left && x - type.width / 2 <= right);
  }

  // Lane choice affects alignment, but still leaves cruise speed alone.
  steer(dt, playerX, cars, inRange) {
    const z = this.z;
    let best = -Infinity;
    let target = this.target;
    for (const x of laneCenters) {
      let clear = horizon;
      for (const car of cars) {
        const ahead = car.ahead + z;
        const span = (car.type.length + copLength) / 2 + 0.3;
        if (ahead - span > this.speed * horizon) break;
        if (Math.abs(car.x - x) > (car.type.width + copWidth) / 2 + 0.2) continue;
        const closing = this.speed - car.speed;
        if (Math.abs(ahead) <= span) clear = 0;
        else if (ahead * closing > 0) clear = Math.min(clear, (Math.abs(ahead) - span) / Math.abs(closing));
      }
      // Lane loyalty can strand the cruiser just across a divider forever.
      // At the bumper, prefer the nearest equally clear lane and still
      // travel there at the normal steering speed before counting a hold.
      const loyalty = inRange ? 0 : (x === this.target ? 0.08 : 0) - Math.abs(x - this.x) * 0.025;
      const merit = clear - Math.abs(x - playerX) * 0.05 + loyalty;
      if (merit > best) {
        best = merit;
        target = x;
      }
    }
    this.target = target;
    const travel = sideSpeed * dt;
    this.x += Math.max(-travel, Math.min(travel, target - this.x));
    // A boxed-in lane or a late cut across a truck must never show two
    // bodies intersecting. This also invalidates any capture hold.
    this.visible = !cars.some(car => Math.abs(car.ahead + z) <= (car.type.length + copLength) / 2 + 0.1
      && Math.abs(car.x - this.x) <= (car.type.width + copWidth) / 2 + 0.1);
  }
}
