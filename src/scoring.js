import { rules, scoring as tune } from './config.js';

const clamp = value => Math.max(0, Math.min(1, value));
const bestKey = 'hesination.best';

export function localSpeed(cars, trailing, fallback) {
  const speeds = [];
  for (const group of [cars, trailing]) {
    for (const car of group) {
      if (car.ahead >= -tune.behind && car.ahead <= tune.ahead) speeds.push(car.speed * 3.6);
    }
  }
  if (!speeds.length) return fallback;
  speeds.sort((a, b) => a - b);
  const mid = speeds.length >> 1;
  return speeds.length % 2 ? speeds[mid] : (speeds[mid - 1] + speeds[mid]) / 2;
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
    this.modifier = this.setupPercent();
  }

  setupPercent() {
    return (this.setup.manual ? tune.manualPercent : 0)
      + (this.setup.assists === false ? tune.assistsOffPercent : 0);
  }

  get pointsPerMinute() {
    return this.seconds ? Math.round(this.score * 60 / this.seconds) : 0;
  }

  step(dt, speed, cars, trailing, flowKmh) {
    this.seconds += dt;
    this.modifier = Math.min(this.modifier, this.setupPercent());
    while (this.popups[0]?.until <= this.seconds) this.popups.shift();
    if (!this.streak) return;
    const threshold = localSpeed(cars, trailing, flowKmh) + tune.aboveFlowKmh;
    this.slow = speed < threshold - 1e-9 ? this.slow + dt : 0;
    if (this.seconds - this.lastPass >= tune.streakSeconds - 1e-9 || this.slow > tune.slowSeconds + 1e-9) {
      this.streak = 0;
      this.dispatchEvent(new Event('streakBroken'));
    }
  }

  award(type, amount, data) {
    const points = Math.round(amount * (100 + this.modifier) / 100 + 1e-9);
    this.score += points;
    this.popups.push({ type, points, until: this.seconds + tune.popupSeconds });
    if (this.popups.length > tune.popupLimit) this.popups.shift();
    this.dispatchEvent(new CustomEvent(type, { detail: { points, ...data } }));
  }

  pass(clearance, speed) {
    if (clearance > rules.nearGap + 1e-9) return;
    clearance = Math.max(0, Math.min(rules.nearGap, clearance));
    const thread = tune.thread * (1 - clearance / rules.nearGap);
    const pace = tune.speed * clamp((speed - tune.speedStartKmh) / (tune.speedFullKmh - tune.speedStartKmh));
    this.lastPass = this.seconds;
    if (++this.streak === 1) {
      this.slow = 0;
      this.dispatchEvent(new Event('streakStarted'));
    }
    this.award('pass', tune.base + thread + pace, { clearance, speed });
  }

  paint() {
    this.award('paint', tune.paint);
  }

  adjust(direction) {
    this.score = Math.max(0, this.score + direction * tune.debugStep);
    this.eligible = false;
  }

  finish(best, storage) {
    if (!this.eligible || (best && best.score >= this.score)) return best;
    const record = { score: this.score, seconds: this.seconds, pointsPerMinute: this.pointsPerMinute };
    try {
      (storage ?? localStorage).setItem(bestKey, JSON.stringify(record));
    } catch {
      // Keep the record for this session even if storage is blocked.
    }
    return record;
  }
}

export function loadBest(storage) {
  try {
    const best = JSON.parse((storage ?? localStorage).getItem(bestKey));
    if (best && [best.score, best.seconds, best.pointsPerMinute].every(n => Number.isFinite(n) && n >= 0)) return best;
  } catch {
    // No usable local record.
  }
  return null;
}
