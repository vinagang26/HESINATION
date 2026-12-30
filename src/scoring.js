import { handling, scoring as tune } from './config.js';

const clamp = value => Math.max(0, Math.min(1, value));
const bestKeys = { main: 'hesination.best.v2', endless: 'hesination.best.endless.v2' };
const defaults = { ...tune };
const passSettings = ['nearGap', 'minPassKmh', 'closenessMin', 'closenessMax', 'speedStartKmh',
  'speedMax', 'manualPercent', 'assistsOffPercent', 'streakBonusPerPass'];

// Linear speed within a step. Split the actual forward metres in proportion
// to the area under the speed curve, assuming a constant forward share.
function eligibleFraction(start, end, limit) {
  const high = Math.max(start, end), low = Math.min(start, end);
  if (high <= limit) return 0;
  if (low >= limit) return 1;
  return (high - limit) / (high - low) * ((high + limit) / (high + low));
}

export function localSpeed(cars, lane) {
  const speeds = [];
  for (const car of cars) {
    if (car.ahead > tune.ahead) break; // traffic is sorted by increasing distance
    if (car.ahead >= 0 && Math.abs(car.lane - lane) === 1) speeds.push(car.speed * 3.6);
  }
  if (!speeds.length) return null;
  speeds.sort((a, b) => a - b);
  const mid = speeds.length >> 1;
  return speeds.length % 2 ? speeds[mid] : (speeds[mid - 1] + speeds[mid]) / 2;
}

export function passPoints(gap, speed, setup, streak) {
  const close = tune.nearGap > 0 ? 1 - gap / tune.nearGap : 1;
  const closeness = tune.closenessMin + (tune.closenessMax - tune.closenessMin) * close ** 2;
  const range = handling.topSpeedKmh - tune.speedStartKmh;
  const pace = range > 0 ? tune.speedMax * clamp((speed - tune.speedStartKmh) / range) : 0;
  const bonus = streak > 1 ? tune.streakBonusPerPass : 0;
  const percent = 100 + (setup.manual ? tune.manualPercent : 0)
    + (setup.assists === false ? tune.assistsOffPercent : 0);
  return Math.round((closeness + pace + bonus) * percent / 100 + 1e-9);
}

// One instance per attempt. Distances are metres, speeds are km/h and times are seconds.
export class Scoring extends EventTarget {
  distancePoints = 0;
  distanceCarry = 0;
  passPoints = 0;
  debugPoints = 0;
  earnedAt = 0;
  streak = 0;
  seconds = 0;
  popups = [];

  constructor(setup = {}, forced = null) {
    super();
    this.setup = setup;
    this.eligible = !forced;
    this.slow = 0;
  }

  get score() {
    return this.distancePoints + this.passPoints + this.debugPoints;
  }

  // Existing development fixtures can seed a total without inventing passes.
  set score(value) {
    this.debugPoints = Math.max(0, Math.round(value)) - this.distancePoints - this.passPoints;
    this.eligible = false;
  }

  get pointsPerMinute() {
    return this.seconds ? Math.round(this.score * 60 / this.seconds) : 0;
  }

  step(dt, speed, cars, lane, metres = 0, startKmh = speed, endKmh = speed) {
    if (dt <= 0) return;
    this.seconds += dt;
    const { distanceThresholdKmh, distancePointsPerMetre } = tune;
    if (distanceThresholdKmh !== defaults.distanceThresholdKmh ||
        distancePointsPerMetre !== defaults.distancePointsPerMetre) this.eligible = false;
    const fraction = eligibleFraction(startKmh, endKmh, distanceThresholdKmh);
    if (metres > 0 && Number.isFinite(metres) && distancePointsPerMetre > 0 && fraction > 0) {
      const credit = this.distanceCarry + metres * fraction * distancePointsPerMetre;
      const whole = Math.floor(credit + 1e-9);
      // Retain even a tiny negative rounding residual so crossings never mint credit.
      this.distanceCarry = credit - whole;
      this.distancePoints += whole;
      if (whole) this.earnedAt = this.seconds;
    }

    while (this.popups[0]?.until <= this.seconds) this.popups.shift();
    if (!this.streak) return;
    const nearby = localSpeed(cars, lane);
    if (nearby === null || speed >= nearby - 1e-9) {
      this.slow = 0;
      return;
    }
    this.slow += dt;
    if (this.slow + 1e-9 >= tune.slowSeconds) this.breakStreak();
  }

  breakStreak() {
    this.slow = 0;
    if (!this.streak) return;
    this.streak = 0;
    this.dispatchEvent(new Event('streakBroken'));
  }

  // Sample the same signed body separation as collision detection, without insets.
  // t runs backwards from the current position to the start of the tick.
  observePass(car, body, closing, dt, speed, gapAt) {
    const dz = car.ahead;
    if (dz > body.span) {
      car.closest = Infinity;
      car.overlapped = false;
      return;
    }
    if (body.gap < 0) car.overlapped = true;
    if (closing <= 0 || closing + 1e-12 < dt * tune.minPassKmh / 3.6 || dz + closing < -body.span) {
      car.closest = Infinity;
    } else {
      const enter = Math.min(1, (body.span - dz) / closing);
      const exit = Math.max(0, (-body.span - dz) / closing);
      const gap = Math.min(gapAt(enter), exit === 0 ? body.gap : gapAt(exit));
      if (gap < 0) car.overlapped = true;
      car.closest = Math.min(car.closest ?? Infinity, gap);
    }
    if (dz < -body.span) {
      car.passed = true;
      if (!car.overlapped) this.pass(car.closest, speed);
    }
  }

  pass(clearance, speed) {
    if (!Number.isFinite(clearance) || clearance < 0 || clearance > tune.nearGap + 1e-9) return;
    if (++this.streak === 1) this.dispatchEvent(new Event('streakStarted'));
    if (passSettings.some(key => tune[key] !== defaults[key])) this.eligible = false;
    const points = passPoints(clearance, speed, this.setup, this.streak);
    this.passPoints += points;
    this.earnedAt = this.seconds;
    this.popups.push({ type: 'pass', points, until: this.seconds + tune.popupSeconds });
    if (this.popups.length > tune.popupLimit) this.popups.shift();
    this.dispatchEvent(new CustomEvent('pass', { detail: { points, clearance, speed } }));
  }

  adjust(direction) {
    this.score += direction * tune.debugStep;
  }

  liveBest(best) {
    if (!this.eligible || !this.score || (best && best.score >= this.score)) return best;
    const seconds = this.earnedAt;
    return { score: this.score, seconds, pointsPerMinute: seconds ? Math.round(this.score * 60 / seconds) : 0 };
  }

  updateBest(best, storage, mode = 'main') {
    const record = this.liveBest(best);
    if (record === best) return best;
    try {
      (storage ?? localStorage).setItem(bestKeys[mode], JSON.stringify(record));
    } catch {
      // Keep the record for this session even if storage is blocked.
    }
    return record;
  }
}

// Preview on render, commit only on transitions. Capture the mode before
// GameState.toMenu clears it. A blocked write still updates the session best.
export function trackBest(scoring, records, mode, storage) {
  const saved = loadBest(storage, mode);
  if (!records[mode] || saved?.score > records[mode].score) records[mode] = saved;
  return {
    get current() { return scoring.liveBest(records[mode]); },
    flush() {
      records[mode] = scoring.updateBest(records[mode], storage, mode);
    },
  };
}

export function loadBest(storage, mode = 'main') {
  try {
    const best = JSON.parse((storage ?? localStorage).getItem(bestKeys[mode]));
    if (Number.isSafeInteger(best?.score) && best.score >= 0 && Number.isFinite(best.seconds) &&
        best.seconds >= 0) return best;
  } catch {
    // No usable local record.
  }
  return null;
}
