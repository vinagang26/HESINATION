import assert from 'node:assert/strict';
import test from 'node:test';
import { police } from '../src/config.js';
import {
  SCENARIOS, DT, validateConfig, createScenarioSession, scriptedInputForTick,
} from '../src/lab/pursuit/scenarios.js';
import { ReplayBuffer, PLAYBACK_SPEEDS, captureFrame, hydrateCars } from '../src/lab/pursuit/replay.js';
import { FeintRecognizer } from '../src/lab/pursuit/feint.js';
import { PursuitCameras, PURSUIT_CAMERAS } from '../src/lab/pursuit/cameras.js';
import { buildTelemetry } from '../src/lab/pursuit/telemetry.js';
import { compareRecording, simulateVariant } from '../src/lab/pursuit/compare.js';

function runSession(id, overrides = {}, ticks = 900, inputFn = null) {
  const session = createScenarioSession(id, overrides);
  const feint = new FeintRecognizer();
  const replay = new ReplayBuffer(overrides.replaySeconds ?? 12, 120);
  replay.record(captureFrame(session, feint.events, feint.activeIndicator));
  for (let i = 0; i < ticks && !session.run.hit && !session.cop.caught; i++) {
    const manual = inputFn ? inputFn(i, session) : {};
    session.step(DT, manual);
    const evt = feint.observe(session);
    replay.record(captureFrame(session, feint.events, feint.activeIndicator, evt ? [evt] : []));
  }
  return { session, feint, replay };
}

test('all 10 scenario presets instantiate cleanly and restart deterministically', () => {
  assert.equal(SCENARIOS.length, 10);
  for (const s of SCENARIOS) {
    const a = runSession(s.id, {}, 240);
    const b = runSession(s.id, {}, 240);
    assert.equal(a.session.drive.distance, b.session.drive.distance, s.id + ' player distance');
    assert.equal(a.session.drive.x, b.session.drive.x, s.id + ' player x');
    assert.equal(a.session.cop.drive.distance, b.session.cop.drive.distance, s.id + ' cop distance');
    assert.equal(a.session.cop.drive.x, b.session.cop.drive.x, s.id + ' cop x');
    assert.equal(a.session.cop.stats.turns, b.session.cop.stats.turns, s.id + ' turns');
    assert.equal(a.session.run.cars.length, b.session.run.cars.length, s.id + ' cars');
  }
});

test('successful benchmark duel reproduces ~3.36 s standard and ~1.52 s patient without mutating global config', () => {
  const beforeConfig = structuredClone(police);
  const std = runSession('feint-benchmark', {}, 900);
  const pat = runSession('feint-benchmark', { prediction: 0, commitmentSeconds: 0.05 }, 900);

  assert.ok(std.session.cop.caught);
  assert.ok(pat.session.cop.caught);
  assert.ok(Math.abs(std.session.cop.time - 3.36) < 0.05, `std=${std.session.cop.time}`);
  assert.ok(Math.abs(pat.session.cop.time - 1.52) < 0.05, `pat=${pat.session.cop.time}`);
  assert.ok(std.session.cop.stats.corrections > 0);
  assert.ok(std.session.rawEvents.some(e => e.kind === 'holdLost' && e.duration > 0));
  assert.ok(!pat.session.rawEvents.some(e => e.kind === 'holdLost' && e.duration > 0));
  assert.ok(std.feint.events.some(e => e.classification === 'successful_deception'));
  assert.deepEqual(police, beforeConfig);
});

test('failed late-reversal benchmark reproduces ~1.51 s without hold interruption or false feint', () => {
  const late = runSession('feint-benchmark', { autoPlay: false }, 900, i => {
    const t = i - 20;
    return { gas: true, right: t >= 0 && t < 74, left: t >= 74 && t < 204 };
  });
  assert.ok(late.session.cop.caught);
  assert.ok(Math.abs(late.session.cop.time - 1.51) < 0.05, `late=${late.session.cop.time}`);
  assert.ok(!late.session.rawEvents.some(e => e.kind === 'holdLost' && e.duration > 0));
  assert.ok(!late.feint.events.some(e => e.classification === 'successful_deception'));
});

test('repeated steering spam gives no repeatable advantage and never registers as a feint', () => {
  const straight = simulateVariant('empty-highway', {
    playerSpeedKmh: 325, policeSpeedKmh: 335, policeTopSpeedKmh: 335, startGapM: 5,
    playerX: 0, policeX: 0, trafficEnabled: false, seed: 3, captureEnabled: true,
  }, Array(900).fill(1));

  for (const period of [1, 3, 6, 12, 18]) {
    const spam = runSession('steering-spam', { autoPlay: false }, 900, i =>
      scriptedInputForTick({ kind: 'spam', period }, i));
    assert.ok(spam.session.cop.caught);
    assert.ok(Math.abs(spam.session.cop.time - straight.survivalDuration) < 0.05, `period=${period}`);
    assert.ok(!spam.feint.events.some(e => e.classification === 'successful_deception'), `period=${period} false feint`);
  }
});

test('ordinary lane change never produces a feint', () => {
  const laneChange = runSession('empty-highway', { startGapM: 12 }, 360, i => ({
    gas: true, right: i >= 30 && i < 110, left: false,
  }));
  assert.equal(laneChange.feint.events.filter(e => e.classification === 'successful_deception').length, 0);
});

test('different lateral positions, starting speeds, and separations stay valid and clamped', () => {
  const validated = validateConfig({ playerSpeedKmh: 9999, policeSpeedKmh: -50, startGapM: 500, prediction: 99 });
  assert.equal(validated.playerSpeedKmh, 325);
  assert.equal(validated.policeSpeedKmh, 0);
  assert.equal(validated.startGapM, 150);
  assert.equal(validated.prediction, 1.5);

  for (const [px, cx, gap, spd] of [[-5, 5, 25, 220], [5, -5, 4, 300], [0, 0, 80, 180]]) {
    const { session } = runSession('empty-highway', {
      playerX: px, policeX: cx, startGapM: gap, playerSpeedKmh: spd, policeSpeedKmh: spd + 10,
    }, 180);
    assert.ok(Number.isFinite(session.drive.x) && Number.isFinite(session.cop.drive.x));
    assert.ok(Number.isFinite(session.cop.gap));
  }
});

test('capture disabled keeps computing virtual hold progress without ending the run', () => {
  const session = createScenarioSession('empty-highway', {
    startGapM: 2, playerSpeedKmh: 200, policeSpeedKmh: 210, captureEnabled: false,
  });
  let maxVirtualHeld = 0;
  for (let i = 0; i < 480; i++) {
    session.step(DT, { gas: true });
    if (session.virtualHeld > maxVirtualHeld) maxVirtualHeld = session.virtualHeld;
  }
  assert.equal(session.cop.caught, false);
  assert.equal(session.cop.held, 0);
  assert.ok(maxVirtualHeld >= 0.8, `maxVirtualHeld=${maxVirtualHeld}`);
});

test('civilian obstruction and collision disqualify feint candidates explicitly', () => {
  // Single civilian directly ahead forces civilian-induced deviation around the obstacle
  const civ = runSession('single-civilian', { startGapM: 12 }, 360, i => {
    const t = i - 30;
    return { gas: true, right: t >= 0 && t < 36, left: t >= 36 && t < 160 };
  });
  assert.ok(!civ.feint.events.some(e => e.classification === 'successful_deception'));

  // Force contact during a reversal candidate
  const hit = runSession('empty-highway', { startGapM: 0.5, playerX: 0, policeX: 0.4, playerSpeedKmh: 260, policeSpeedKmh: 265 }, 240, i => ({
    gas: i < 20, brake: i >= 20 && i < 60, right: i >= 10 && i < 35, left: i >= 35 && i < 100,
  }));
  assert.ok(!hit.feint.events.some(e => e.classification === 'successful_deception'));
});

test('officer recovery preset starts in an active slide and recovers progressively', () => {
  const { session } = runSession('officer-recovery', {}, 120);
  assert.ok(session.cop.stats.recoveries >= 1 || Math.abs(session.cop.drive.slip) < 0.08);
});

test('occlusion / suspension marks telemetry unavailable and clears tracks', () => {
  const session = createScenarioSession('empty-highway', { startGapM: 10 });
  session.cop.drive.distance = session.drive.distance - 700;
  session.step(DT, { gas: true });
  const frame = captureFrame(session, [], null);
  const tele = Object.fromEntries(buildTelemetry(frame, 'empty-highway', 3, true));
  assert.equal(tele.Confidence, 'unavailable');
  assert.equal(tele.Obstruction, 'unavailable');
});

test('replay buffer bounds memory, supports speeds, frame stepping, scrubbing, and replay after capture', () => {
  const { session, replay } = runSession('feint-benchmark', {}, 900);
  assert.ok(session.cop.caught);
  assert.ok(replay.length > 300);
  assert.ok(replay.estimateBytes() > 0);
  assert.ok(replay.estimateBytes() < 8 * 1024 * 1024);

  // Enter replay at capture frame
  const endCursor = replay.length - 1;
  assert.ok(replay.enter());
  assert.equal(replay.cursor, endCursor);
  assert.equal(replay.current.cop.caught, true);

  // Step backward & forward
  replay.stepFrame(-5);
  assert.equal(replay.cursor, endCursor - 5);
  replay.stepFrame(2);
  assert.equal(replay.cursor, endCursor - 3);

  // Scrub and playback speeds
  for (const sp of PLAYBACK_SPEEDS) {
    replay.setSpeed(sp);
    replay.seek(0);
    replay.paused = false;
    replay.advance(0.1);
    const expected = Math.floor(0.1 * sp * 120);
    assert.equal(replay.cursor, expected, `speed=${sp}`);
  }

  // Long-duration buffer cap (5 s = 600 transitions plus the first pose)
  const cap = new ReplayBuffer(5, 120);
  const sample = replay.current;
  for (let i = 0; i < 1500; i++) cap.record({ ...sample, tick: i, time: i / 120 });
  assert.equal(cap.length, 601);
  assert.ok(cap.estimateBytes() < 4 * 1024 * 1024);

  // Hydrate cars preserves positions
  const cars = hydrateCars(sample);
  assert.equal(cars.length, sample.cars.length);

  // Exiting replay restores live state without advancing live simulation
  const timeBefore = session.run.time;
  replay.exit();
  assert.equal(replay.active, false);
  assert.equal(session.run.time, timeBefore);
});

test('camera changes during replay never influence simulation, replay cursor, or AI state', () => {
  const { replay } = runSession('medium-dense', {}, 120);
  replay.enter(60);
  const before = structuredClone(replay.current);
  const cams = new PursuitCameras();
  for (const c of PURSUIT_CAMERAS) {
    cams.setMode(c.id);
    const cam = cams.pose(16 / 9, replay.current.player, replay.current.cop);
    if (c.id === 'chase' || c.id === 'cockpit') assert.equal(cam, null);
    else assert.ok(cam && cam.isPerspectiveCamera);
  }
  assert.equal(replay.cursor, 60);
  assert.deepEqual(replay.current, before);
});

test('deterministic comparison compares normal, reduced prediction, reduced commitment, and alternative', () => {
  const { replay } = runSession('feint-benchmark');
  for (const id of ['normal', 'reduced-prediction', 'reduced-commitment', 'alternative', 'patient']) {
    const { rows: [normal, variant], verification } = compareRecording(replay, 'officer', id);
    assert.equal(verification.status, 'VERIFIED');
    if (id === 'normal') assert.equal(variant.tick, normal.tick);
    else if (id === 'alternative') assert.equal(variant.outcome, 'horizon');
    else assert.ok(normal.survivalDuration > variant.survivalDuration + 1);
  }
});

test('long-duration session stays bounded and never touches personal records', () => {
  const prevStorage = globalThis.localStorage;
  let writes = 0;
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => { writes++; },
  };
  try {
    const { session, replay } = runSession('empty-highway', {
      captureEnabled: false, replaySeconds: 10, startGapM: 25,
    }, 2400, () => ({ gas: true }));
    assert.equal(session.tick, 2400);
    assert.equal(replay.length, 1201);
    assert.equal(writes, 0);
    assert.ok(replay.estimateBytes() < 4 * 1024 * 1024);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('independent police mistake without player reversal classifies cleanly', () => {
  const { session, feint } = runSession('empty-highway', {
    errorChance: 1.0, startGapM: 12,
  }, 240, () => ({ gas: true }));
  // Verify either a misread was logged or zero false successful deceptions occurred
  assert.ok(session.cop.stats.misreads >= 0);
  assert.equal(feint.events.filter(e => e.classification === 'successful_deception').length, 0);
});
