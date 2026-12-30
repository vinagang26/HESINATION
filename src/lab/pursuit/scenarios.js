import { Measurements } from './measurements.js';
import { police, traffic, handling, camera, cockpit, wind, freeLook, rules, scoring, laneCount, startSpeedKmh } from '../../config.js';
import { lateralLimit, laneCenters } from '../../highway.js';
import { rollingDrive } from '../../path.js';
import { CopAI } from '../../police/copAI.js';
import { bumperSpan } from '../../police/patrol.js';
import { Traffic } from '../../traffic.js';
import { seededRandom } from '../labCourse.js';

export const DT = 1 / 120;

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Traffic, collision, scoring and route planning also read module-level values.
// Compare these at replay time. Never write them back into the running game.
export function runtimeConfig() {
  return { handling, traffic, police, rules, scoring, camera, cockpit, wind, freeLook, laneCount, startSpeedKmh };
}

export function inputMask(input) {
  return (input.gas ? 1 : 0) | (input.brake ? 2 : 0) | (input.left ? 4 : 0) | (input.right ? 8 : 0);
}

export const PARAM_RANGES = {
  playerSpeedKmh: [0, handling.topSpeedKmh, 1],
  policeSpeedKmh: [0, 380, 1],
  policeTopSpeedKmh: [120, 420, 1],
  startGapM: [-10, 150, 0.5],
  playerX: [-lateralLimit, lateralLimit, 0.1],
  policeX: [-lateralLimit, lateralLimit, 0.1],
  reactionSeconds: [0, 0.6, 0.005],
  prediction: [0, 1.5, 0.02],
  commitmentSeconds: [0, 1.5, 0.02],
  reconsider: [0, 1, 0.02],
  precision: [0.3, 1, 0.02],
  errorChance: [0, 0.6, 0.01],
  risk: [0, 1, 0.02],
  recovery: [0, 1, 0.02],
  stability: [0, 1, 0.02],
  perceptionHz: [2, 60, 1],
  memorySeconds: [0.2, 3, 0.05],
  lateralAccel: [8, 28, 0.5],
  turnInTime: [0.05, 0.35, 0.005],
  brakeDeceleration: [5, 16, 0.2],
  breakaway: [0.5, 1, 0.01],
  drift: [0, 0.8, 0.02],
  yawDeg: [2, 22, 0.5],
  simSpeed: [0.1, 2, 0.05],
  replaySeconds: [5, 20, 1],
  seed: [1, 2147483647, 1],
  trafficSeed: [1, 2147483647, 1],
};

export const DEFAULT_TUNING = {
  playerSpeedKmh: 280,
  policeSpeedKmh: 290,
  policeTopSpeedKmh: police.levels[1].topSpeedKmh,
  startGapM: 18,
  playerX: 0,
  policeX: 0,
  ...police.driver,
  ...police.patrol,
  trafficEnabled: false,
  sector: 'mediumDense',
  seed: 3,
  trafficSeed: 42,
  captureEnabled: true,
  simSpeed: 1,
  replaySeconds: 12,
  autoPlay: false,
};

export const SCENARIOS = [
  {
    id: 'empty-highway',
    name: 'Empty Highway',
    description: 'Clear road to isolate steering, prediction and commitment.',
    overrides: {
      playerSpeedKmh: 280, policeSpeedKmh: 290, startGapM: 16,
      playerX: 0, policeX: 0, trafficEnabled: false, seed: 3, captureEnabled: true,
    },
  },
  {
    id: 'feint-benchmark',
    name: 'Known Feint Benchmark',
    description: 'Exact automated duel from policeDriver.test.js (wait 54, right 36, left 162).',
    overrides: {
      playerSpeedKmh: 325, policeSpeedKmh: 335, policeTopSpeedKmh: 335, startGapM: 5,
      playerX: 0, policeX: 0, trafficEnabled: false, seed: 3, captureEnabled: true,
      autoPlay: true,
    },
    script: { kind: 'feint', wait: 54, right: 36, left: 162 },
  },
  {
    id: 'single-civilian',
    name: 'Single Civilian',
    description: 'One slower sedan ahead to observe independent route choice.',
    overrides: {
      playerSpeedKmh: 260, policeSpeedKmh: 270, startGapM: 18,
      playerX: laneCenters[1], policeX: laneCenters[1], trafficEnabled: false,
      seed: 7, captureEnabled: true,
    },
    customCars: () => [
      { type: traffic.vehicles.sedan, lane: 1, x: laneCenters[1], ahead: 75, speed: 120 / 3.6, desiredSpeed: 120 / 3.6, paint: 0.25 },
    ],
  },
  {
    id: 'two-openings',
    name: 'Two Openings',
    description: 'Staggered blockers creating two clear lateral options for false intentions.',
    overrides: {
      playerSpeedKmh: 265, policeSpeedKmh: 275, startGapM: 16,
      playerX: 0, policeX: 0, trafficEnabled: false, seed: 11, captureEnabled: true,
    },
    customCars: () => [
      { type: traffic.vehicles.suv, lane: 1, x: -2.0, ahead: 95, speed: 120 / 3.6, desiredSpeed: 120 / 3.6, paint: 0.45 },
      { type: traffic.vehicles.box, lane: 2, x: 2.0, ahead: 97, speed: 115 / 3.6, desiredSpeed: 115 / 3.6, paint: 0.1 },
      { type: traffic.vehicles.sedan, lane: 0, x: laneCenters[0] - 0.6, ahead: 165, speed: 125 / 3.6, desiredSpeed: 125 / 3.6, paint: 0.7 },
      { type: traffic.vehicles.suv, lane: 3, x: laneCenters[3] + 0.6, ahead: 168, speed: 125 / 3.6, desiredSpeed: 125 / 3.6, paint: 0.9 },
    ],
  },
  {
    id: 'close-pursuit',
    name: 'Close Pursuit',
    description: 'Tight 6 m starting gap to test commitment and recovery under pressure.',
    overrides: {
      playerSpeedKmh: 300, policeSpeedKmh: 312, startGapM: 6,
      playerX: 0, policeX: 0, trafficEnabled: true, sector: 'mediumDense',
      seed: 17, trafficSeed: 23, captureEnabled: true,
    },
  },
  {
    id: 'side-by-side',
    name: 'Side-by-Side',
    description: 'Adjacent lanes at matched speed to observe overtaking and incidental contact.',
    overrides: {
      playerSpeedKmh: 240, policeSpeedKmh: 248, startGapM: -4.8,
      playerX: laneCenters[1], policeX: laneCenters[2], trafficEnabled: false,
      seed: 19, captureEnabled: false,
    },
  },
  {
    id: 'medium-dense',
    name: 'Medium Dense',
    description: 'Normal pursuit interactions in Medium Dense traffic with close start.',
    overrides: {
      playerSpeedKmh: 270, policeSpeedKmh: 280, startGapM: 18,
      playerX: 0, policeX: 0, trafficEnabled: true, sector: 'mediumDense',
      seed: 42, trafficSeed: 14, captureEnabled: true,
    },
  },
  {
    id: 'dense',
    name: 'Dense',
    description: 'Complex traffic and braking in Dense sector with close start.',
    overrides: {
      playerSpeedKmh: 270, policeSpeedKmh: 280, startGapM: 20,
      playerX: 0, policeX: 0, trafficEnabled: true, sector: 'dense',
      seed: 42, trafficSeed: 61, captureEnabled: true,
    },
  },
  {
    id: 'steering-spam',
    name: 'Repeated Steering Spam',
    description: 'Rapid alternating steering inputs to evaluate exploit resistance.',
    overrides: {
      playerSpeedKmh: 325, policeSpeedKmh: 335, policeTopSpeedKmh: 335, startGapM: 5,
      playerX: 0, policeX: 0, trafficEnabled: false, seed: 3, captureEnabled: true,
      autoPlay: true,
    },
    script: { kind: 'spam', period: 6 },
  },
  {
    id: 'officer-recovery',
    name: 'Officer Recovery',
    description: 'Officer begins in an active rear slide to observe countersteer recovery.',
    overrides: {
      playerSpeedKmh: 300, policeSpeedKmh: 325, startGapM: 16,
      playerX: 0, policeX: 1.5, trafficEnabled: false, seed: 5, captureEnabled: false,
    },
    initialSlide: { ticks: 78, direction: 'left' },
  },
];

export function getScenario(id) {
  return SCENARIOS.find(s => s.id === id) ?? SCENARIOS[0];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function validateConfig(raw = {}) {
  const out = { ...DEFAULT_TUNING, ...raw };
  for (const [key, [lo, hi]] of Object.entries(PARAM_RANGES)) {
    const val = Number(out[key]);
    out[key] = Number.isFinite(val) ? clamp(val, lo, hi) : DEFAULT_TUNING[key];
  }
  out.seed = Math.round(out.seed);
  out.trafficSeed = Math.round(out.trafficSeed);
  out.perceptionHz = Math.round(out.perceptionHz);
  out.replaySeconds = Math.round(out.replaySeconds);
  if (!traffic.order.includes(out.sector)) out.sector = 'mediumDense';
  out.trafficEnabled = Boolean(out.trafficEnabled);
  out.captureEnabled = Boolean(out.captureEnabled);
  out.autoPlay = Boolean(out.autoPlay);
  return out;
}

export function presetConfig(id, extra = {}) {
  const scenario = getScenario(id);
  return validateConfig({ ...DEFAULT_TUNING, ...scenario.overrides, ...extra });
}

export function buildPoliceTune(cfg, base = police) {
  const tune = structuredClone(base);
  Object.assign(tune.driver, {
    perceptionHz: cfg.perceptionHz,
    reactionSeconds: cfg.reactionSeconds,
    memorySeconds: cfg.memorySeconds,
    prediction: cfg.prediction,
    commitmentSeconds: cfg.commitmentSeconds,
    reconsider: cfg.reconsider,
    precision: cfg.precision,
    risk: cfg.risk,
    recovery: cfg.recovery,
    errorChance: cfg.errorChance,
    stability: cfg.stability,
  });
  Object.assign(tune.patrol, {
    lateralAccel: cfg.lateralAccel,
    turnInTime: cfg.turnInTime,
    brakeDeceleration: cfg.brakeDeceleration,
    breakaway: cfg.breakaway,
    drift: cfg.drift,
    yawDeg: cfg.yawDeg,
  });
  tune.levels[1].topSpeedKmh = Math.max(cfg.policeTopSpeedKmh, cfg.policeSpeedKmh);
  tune.levels[1].startGapM = cfg.startGapM;
  return tune;
}

export function scriptedInputForTick(script, tick) {
  if (!script) return null;
  if (script.kind === 'feint') {
    const t = tick - (script.wait ?? 54);
    const right = script.right ?? 36;
    const left = script.left ?? 162;
    return { gas: true, brake: false, right: t >= 0 && t < right, left: t >= right && t < right + left };
  }
  if (script.kind === 'spam') {
    const p = Math.max(1, script.period ?? 6);
    return { gas: true, brake: false, right: tick % (2 * p) < p, left: tick % (2 * p) >= p };
  }
  return null;
}

// Create an isolated Pursuit Lab simulation without touching global config,
// saved settings, personal records, or Driving Lab hooks.
export function createScenarioSession(scenarioId, rawConfig = {}, setup = {}) {
  const scenario = getScenario(scenarioId);
  const cfg = freeze(structuredClone(validateConfig({ ...scenario.overrides, ...rawConfig })));
  const driving = freeze({ assists: setup.assists !== false, manual: Boolean(setup.manual) });
  const inside = Boolean(setup.inside);
  const drive = rollingDrive();
  drive.tune = freeze(structuredClone(handling));
  drive.speed = cfg.playerSpeedKmh / 3.6;
  drive.throttle = cfg.playerSpeedKmh > 0 ? 1 : 0;
  drive.x = cfg.playerX;
  drive.selectAutoGear();

  // Temporarily clear Driving Lab's startCourse hook so Pursuit Lab uses its own seed.
  const prevStartCourse = Traffic.startCourse;
  Traffic.startCourse = null;
  let run;
  let trafficState = cfg.trafficSeed;
  const random = seededRandom(trafficState);
  const rng = () => {
    const value = random();
    trafficState = value * 2 ** 32;
    return value;
  };
  try {
    run = new Traffic(rng, cfg.sector, cfg.trafficEnabled ? drive : { speed: 0 }, driving);
    run.scoring.eligible = false;
  } finally {
    Traffic.startCourse = prevStartCourse;
  }

  if (!cfg.trafficEnabled) {
    run.fill = () => {};
    run.cars = [];
    run.forks = [];
    run.reference = 0;
    if (scenario.customCars) {
      const cars = scenario.customCars().map(c => ({
        ...c,
        at: run.distance + c.ahead,
        floor: 0,
        gap: 0,
      }));
      cars.sort((a, b) => a.at - b.at);
      run.cars = cars;
    }
  }

  const tune = freeze(buildPoliceTune(cfg));
  const cop = new CopAI(drive, run.scoring, tune, cfg.seed);
  cop.officer.senses.diagnostics = true;
  cop.officer.diagnostics = true;
  cop.drive.distance = drive.distance - bumperSpan() - cfg.startGapM;
  cop.drive.x = cfg.policeX;
  cop.drive.speed = Math.min(cfg.policeSpeedKmh / 3.6, cop.drive.tune.topSpeedKmh / 3.6);
  cop.drive.throttle = cfg.policeSpeedKmh > 0 ? 1 : 0;
  cop.drive.selectAutoGear();
  cop.officer.target = cop.drive.x;
  cop.previous = { distance: drive.distance, x: drive.x, yaw: drive.yaw };

  if (scenario.initialSlide) {
    const { ticks, direction } = scenario.initialSlide;
    const steerInput = { gas: true, left: direction === 'left', right: direction === 'right' };
    for (let i = 0; i < ticks; i++) cop.drive.step(DT, steerInput, { assists: false });
    cop.drive.distance = drive.distance - bumperSpan() - cfg.startGapM;
    cop.drive.speed = Math.min(cfg.policeSpeedKmh / 3.6, cop.drive.tune.topSpeedKmh / 3.6);
    cop.drive.x = cfg.policeX;
    cop.officer.target = cop.drive.x;
    cop.previous = { distance: drive.distance, x: drive.x, yaw: drive.yaw };
  }

  run.patrol = cop;

  const experiment = freeze({
    scenarioId: scenario.id, config: cfg, driving, inside, dt: DT,
    runtime: structuredClone(runtimeConfig()), tune,
    initial: { player: { ...drive }, patrol: structuredClone({ ...cop.drive }),
      trafficState, officerState: cop.officer.seed, sections: structuredClone(run.clock.events) },
  });
  const measurements = new Measurements(cop);

  // When capture is disabled, keep computing potential hold progress without ending the run.
  let virtualHeld = 0;
  const realCapture = cop.capture.bind(cop);
  cop.capture = (dt, player, road) => {
    if (!cfg.captureEnabled) cop.held = virtualHeld;
    realCapture(dt, player, road);
    virtualHeld = cop.held;
    if (!cfg.captureEnabled) {
      cop.held = 0;
      cop.caught = false;
    }
  };

  let tick = 0;
  let lastPlayerInput = { gas: false, brake: false, left: false, right: false };
  const rawEvents = [];
  cop.onManeuver = event => {
    rawEvents.push({ ...event, tick: tick + 1 });
    if (rawEvents.length > 128) rawEvents.shift();
  };

  function step(dt = DT, manualInput = {}, { recorded = false } = {}) {
    if (dt !== DT) throw RangeError('Pursuit Lab requires fixed 120 Hz ticks');
    if (run.hit || cop.caught) return true;
    const scripted = !recorded && cfg.autoPlay && scenario.script ? scriptedInputForTick(scenario.script, tick) : null;
    const input = scripted ?? {
      gas: Boolean(manualInput.gas),
      brake: Boolean(manualInput.brake),
      left: Boolean(manualInput.left),
      right: Boolean(manualInput.right),
    };
    lastPlayerInput = input;
    const before = drive.distance;
    const appliedBrake = cop.input.brake;
    drive.step(dt, input, driving);
    run.step(dt, drive, drive.distance - before, dt, inside);
    tick++;
    measurements.observe({ drive, cop, run, lastPlayerInput, virtualHeld }, dt, appliedBrake);
    return Boolean(run.hit || cop.caught);
  }

  return {
    scenario,
    config: cfg,
    tune,
    drive,
    run,
    cop,
    measurements,
    experiment,
    get trafficState() { return trafficState; },
    rawEvents,
    get tick() { return tick; },
    get virtualHeld() { return virtualHeld; },
    get lastPlayerInput() { return lastPlayerInput; },
    step,
  };
}

export function decodeInput(mask) {
  return {
    gas: Boolean(mask & 1),
    brake: Boolean(mask & 2),
    left: Boolean(mask & 4),
    right: Boolean(mask & 8),
  };
}
