import { handling, scoring as tune } from './config.js';

const clamp = value => Math.max(0, Math.min(1, value));
const bestKeys = { main: 'hesination.best', endless: 'hesination.best.endless' };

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
  score = 0;
  streak = 0;
  seconds = 0;
  popups = [];

  constructor(setup = {}, forced = null) {
    super();
    this.setup = setup;
    this.eligible = !forced;
    this.slow = 0;
  }

  get pointsPerMinute() {
    return this.seconds ? Math.round(this.score * 60 / this.seconds) : 0;
  }

  step(dt, speed, cars, lane) {
    this.seconds += dt;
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
    const points = passPoints(clearance, speed, this.setup, this.streak);
    this.score += points;
    this.popups.push({ type: 'pass', points, until: this.seconds + tune.popupSeconds });
    if (this.popups.length > tune.popupLimit) this.popups.shift();
    this.dispatchEvent(new CustomEvent('pass', { detail: { points, clearance, speed } }));
  }

  adjust(direction) {
    this.score = Math.max(0, this.score + direction * tune.debugStep);
    this.eligible = false;
  }

  updateBest(best, storage, mode = 'main') {
    if (!this.eligible || (best && best.score >= this.score)) return best;
    const record = { score: this.score, seconds: this.seconds, pointsPerMinute: this.pointsPerMinute };
    try {
      (storage ?? localStorage).setItem(bestKeys[mode], JSON.stringify(record));
    } catch {
      // Keep the record for this session even if storage is blocked.
    }
    return record;
  }
}

// Each attempt owns its pass listener. Keep a higher session best if a write failed.
export function trackBest(scoring, records, mode, storage) {
  const saved = loadBest(storage, mode);
  if (!records[mode] || saved?.score > records[mode].score) records[mode] = saved;
  scoring.addEventListener('pass', () => {
    records[mode] = scoring.updateBest(records[mode], storage, mode);
  });
}

export function loadBest(storage, mode = 'main') {
  try {
    const best = JSON.parse((storage ?? localStorage).getItem(bestKeys[mode]));
    if (best && [best.score, best.seconds].every(n => Number.isFinite(n) && n >= 0)) return best;
  } catch {
    // No usable local record.
  }
  return null;
}
