import { inputMask } from './scenarios.js';
import { traffic } from '../../config.js';

const TYPE_LIST = Object.values(traffic.vehicles);
const TYPE_INDEX = new Map(TYPE_LIST.map((t, i) => [t, i]));

export const PLAYBACK_SPEEDS = [0.1, 0.25, 0.5, 1, 2];

// Perception keeps the same scalar observations in successive frames and
// in more than one pending decision. Share only immutable copies. A changed
// sample must be visible immediately, even before the reaction delay expires.
const observations = new WeakMap();
function observation(track) {
  const copy = observations.get(track);
  if (copy && Object.keys(track).length === Object.keys(copy).length &&
      Object.keys(copy).every(key => Object.is(copy[key], track[key]))) return copy;
  const next = Object.freeze({ ...track });
  observations.set(track, next);
  return next;
}

export function captureFrame(session, feintEvents = [], activeFeint = null, extraEvents = []) {
  const { drive, run, cop, tick, lastPlayerInput, virtualHeld } = session;
  const o = cop.officer;
  const trace = o.trace;
  const seenSet = new Set(o.senses.lastSeen ?? []);
  const cars = new Array(run.cars.length);
  for (let i = 0; i < run.cars.length; i++) {
    const c = run.cars[i];
    cars[i] = {
      x: c.x,
      ahead: c.ahead,
      at: c.at,
      speed: c.speed,
      typeIdx: TYPE_INDEX.get(c.type) ?? 0,
      paint: c.paint ?? 0,
      lane: c.lane, desiredSpeed: c.desiredSpeed, floor: c.floor, gap: c.gap,
      passed: c.passed, rubbing: c.rubbing, painted: c.painted, closest: c.closest, overlapped: c.overlapped,
      retired: Boolean(c.retired),
      seen: seenSet.has(c),
    };
  }
  return {
    tick,
    time: run.time,
    experiment: tick === 0 ? session.experiment : undefined,
    mask: tick ? inputMask(lastPlayerInput) : null,
    measurements: { ...session.measurements.sample },
    trafficState: session.trafficState,
    road: { section: run.clock.forced, distance: run.clock.distance, nudge: run.nudge,
      sections: run.clock.events.map(event => ({ ...event })), previousYaw: run.previousYaw,
      crashCar: run.hit ? run.cars.indexOf(run.hit) : null,
      nextFill: run.nextFill, score: run.score, streak: run.scoring.streak, slow: run.scoring.slow,
      distancePoints: run.scoring.distancePoints, distanceCarry: run.scoring.distanceCarry,
      passPoints: run.scoring.passPoints, debugPoints: run.scoring.debugPoints, earnedAt: run.scoring.earnedAt,
      groups: run.forks.length, tail: run.forks.length ? run.tail() : null },
    distance: run.distance,
    reference: run.reference,
    hit: Boolean(run.hit),
    playerInput: {
      gas: Boolean(lastPlayerInput.gas),
      brake: Boolean(lastPlayerInput.brake),
      left: Boolean(lastPlayerInput.left),
      right: Boolean(lastPlayerInput.right),
    },
    player: {
      distance: drive.distance,
      x: drive.x,
      speed: drive.speed,
      lateralSpeed: drive.lateralSpeed,
      yaw: drive.yaw,
      roll: drive.roll,
      pitch: drive.pitch,
      steer: drive.steer,
      turn: drive.turn,
      slip: drive.slip,
      throttle: drive.throttle,
      brake: drive.brake,
      travel: drive.travel,
      gear: drive.gear,
      pendingGear: drive.pendingGear, shiftElapsed: drive.shiftElapsed, grindRemaining: drive.grindRemaining,
      kickRemaining: drive.kickRemaining, limiterRemaining: drive.limiterRemaining, ignitionCut: drive.ignitionCut,
      rpm: drive.rpm,
      redlineRpm: drive.redlineRpm,
      limiting: drive.limiting,
      manual: Boolean(drive.manual),
    },
    cop: {
      distance: cop.drive.distance,
      x: cop.drive.x,
      speed: cop.drive.speed,
      lateralSpeed: cop.drive.lateralSpeed,
      yaw: cop.drive.yaw,
      roll: cop.drive.roll,
      pitch: cop.drive.pitch,
      steer: cop.drive.steer,
      turn: cop.drive.turn,
      slip: cop.drive.slip,
      throttle: cop.drive.throttle,
      brake: cop.drive.brake,
      gear: cop.drive.gear, travel: cop.drive.travel,
      touching: [...cop.touching].map(body => body === drive ? 'player' : run.cars.indexOf(body)),
      held: cop.held,
      virtualHeld,
      caught: cop.caught,
      zone: cop.zone,
      z: cop.z,
      gap: cop.gap,
      range: cop.range,
      trend: cop.trend,
      stars: cop.stars,
      visible: cop.visible,
      input: {
        gas: Boolean(cop.input?.gas),
        brake: Boolean(cop.input?.brake),
        left: Boolean(cop.input?.left),
        right: Boolean(cop.input?.right),
      },
      stats: { ...cop.stats },
      level: {
        topSpeedKmh: cop.level.topSpeedKmh,
        catchGapM: cop.level.catchGapM,
        catchHoldSeconds: cop.level.catchHoldSeconds,
      },
    },
    officer: {
      seed: o.seed,
      nextSample: o.senses.next,
      target: o.target,
      interception: o.interception ? { ...o.interception } : null,
      until: o.until,
      cap: o.cap,
      reason: o.reason,
      bias: o.bias,
      pushing: o.pushing,
      recovering: o.recovering,
      emergency: o.emergency,
      repositioning: Boolean(o.repositioning),
      lastTurn: o.lastTurn ? { ...o.lastTurn } : null,
      playerVisible: Boolean(o.senses.lastPlayerVisible),
      queueLength: o.senses.queue.length,
      trackCount: o.senses.tracks.size,
      queue: o.senses.queue.map(({ ready, tracks }) => ({ ready, tracks: tracks.map(observation) })),
      tracks: Array.from(o.senses.tracks, ([id, track]) => ({
        id: id === 'player' ? id : run.cars.indexOf(id), sample: observation(track),
      })),
      trace: trace ? {
        time: trace.time,
        committed: trace.committed,
        urgent: trace.urgent,
        reversal: trace.reversal,
        change: trace.change,
        candidate: trace.candidate ? { ...trace.candidate } : null,
        player: trace.player ? { ...trace.player } : null,
        traffic: trace.traffic ? trace.traffic.map(v => ({ ...v })) : [],
      } : null,
    },
    cars,
    activeFeint: activeFeint ? { ...activeFeint } : null,
    eventCount: feintEvents.length,
    extraEvents: [...session.measurements.events, ...extraEvents],
  };
}

export function hydrateCars(frame) {
  return frame.cars.map(c => ({
    x: c.x,
    ahead: c.ahead,
    at: c.at,
    speed: c.speed,
    type: TYPE_LIST[c.typeIdx] ?? TYPE_LIST[0],
    paint: c.paint,
    retired: c.retired,
    seen: c.seen,
  }));
}

export class ReplayBuffer {
  constructor(maxSeconds = 12, hz = 120) {
    this.hz = hz;
    this.maxSeconds = maxSeconds;
    this.frames = [];
    this.speed = 1;
    this.events = [];
    this.reset();
  }

  get maxFrames() {
    // N intervals require N + 1 endpoints, including the launch pose.
    return Math.max(60, Math.round(this.maxSeconds * this.hz)) + 1;
  }

  get length() {
    return this.frames.length;
  }

  get duration() {
    if (this.frames.length < 2) return 0;
    return this.frames.at(-1).time - this.frames[0].time;
  }

  get current() {
    if (!this.frames.length) return null;
    const idx = Math.max(0, Math.min(this.frames.length - 1, this.cursor));
    return this.frames[idx];
  }

  setMaxSeconds(seconds) {
    this.maxSeconds = Math.max(5, Math.min(20, Math.round(seconds)));
    const tick = this.current?.tick;
    while (this.frames.length > this.maxFrames) {
      const removed = this.frames.shift();
      this.carTotal -= removed.cars.length;
    }
    this.seek(this.length ? tick - this.frames[0].tick : 0);
    this.pruneEvents();
  }

  reset() {
    this.experiment = null;
    this.invalidReason = null;
    this.endTick = null;
    this.termination = 'empty';
    this.frames.length = 0;
    this.events.length = 0;
    this.carTotal = 0;
    this.active = false;
    this.paused = false;
    this.cursor = 0;
    this.accumulator = 0;
  }

  record(frame) {
    if (this.active) throw Error('Cannot record during replay');
    if (!this.length) this.experiment = frame.experiment;
    this.endTick = frame.tick;
    this.termination = frame.hit ? 'crash' : frame.cop.caught ? 'caught' : 'horizon';
    this.frames.push(frame);
    this.carTotal += frame.cars.length;
    if (frame.extraEvents) {
      for (const e of frame.extraEvents) this.events.push({ ...e, time: frame.time, tick: frame.tick });
    }
    while (this.frames.length > this.maxFrames) {
      const removed = this.frames.shift();
      this.carTotal -= removed.cars.length;
    }
    this.pruneEvents();
    if (!this.active) this.cursor = this.frames.length - 1;
  }

  pruneEvents() {
    if (!this.frames.length) return;
    const minTick = this.frames[0].tick;
    while (this.events.length && this.events[0].tick < minTick) this.events.shift();
  }

  enter(startIndex) {
    if (!this.frames.length) return false;
    this.active = true;
    this.paused = true;
    this.accumulator = 0;
    this.cursor = startIndex === undefined
      ? Math.max(0, this.frames.length - 1)
      : Math.max(0, Math.min(this.frames.length - 1, startIndex));
    return true;
  }

  exit() {
    this.active = false;
    this.paused = false;
    this.accumulator = 0;
    this.cursor = Math.max(0, this.frames.length - 1);
  }

  togglePause() {
    if (!this.active || this.length < 2) return;
    if (this.paused && this.cursor === this.length - 1) this.seek(0);
    this.paused = !this.paused;
  }

  seekTick(tick) {
    const index = tick - this.frames[0]?.tick;
    if (this.frames[index]?.tick !== tick) return false;
    return this.enter(index);
  }

  setSpeed(mult) {
    this.speed = PLAYBACK_SPEEDS.includes(mult) ? mult : Math.max(0.1, Math.min(2, Number(mult) || 1));
  }

  seek(index) {
    if (!this.frames.length) return;
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, Math.round(index)));
    this.accumulator = 0;
  }

  seekTime(targetTime) {
    if (!this.frames.length) return;
    let lo = 0, hi = this.frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].time < targetTime) lo = mid + 1;
      else hi = mid;
    }
    this.cursor = lo;
    this.accumulator = 0;
  }

  stepFrame(delta = 1) {
    if (!this.frames.length) return;
    this.paused = true;
    this.seek(this.cursor + delta);
  }

  // Advance playback clock using real elapsed seconds without touching live simulation.
  advance(elapsedSeconds) {
    if (!this.active || this.paused || this.frames.length < 2) return;
    this.accumulator += elapsedSeconds * this.speed * this.hz;
    const steps = Math.floor(this.accumulator);
    if (steps <= 0) return;
    this.accumulator -= steps;
    const next = this.cursor + steps;
    if (next >= this.frames.length - 1) {
      this.cursor = this.frames.length - 1;
      this.paused = true;
    } else {
      this.cursor = next;
    }
  }

  // Approximate heap footprint for diagnostics and tests (bytes).
  estimateBytes() {
    const perFrameOverhead = 1440;
    const perCarBytes = 152;
    const eventBytes = this.events.length * 160;
    const samples = new Set();
    let perceptionBytes = 0;
    for (const { officer } of this.frames) {
      for (const { sample } of officer.tracks) samples.add(sample);
      for (const { tracks } of officer.queue) {
        perceptionBytes += 32 + tracks.length * 8;
        for (const sample of tracks) samples.add(sample);
      }
      perceptionBytes += 24 * officer.tracks.length;
    }
    return this.frames.length * perFrameOverhead + this.carTotal * perCarBytes + eventBytes +
      perceptionBytes + samples.size * 96;
  }
}
