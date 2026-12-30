import test from 'node:test';
import assert from 'node:assert/strict';
import { traffic, police } from '../src/config.js';
import { createScenarioSession, DT, SCENARIOS } from '../src/lab/pursuit/scenarios.js';
import { FeintRecognizer } from '../src/lab/pursuit/feint.js';
import { ReplayBuffer, captureFrame } from '../src/lab/pursuit/replay.js';
import { compareRecording, directMovement, runBenchmarkSweep, survivalDifference } from '../src/lab/pursuit/compare.js';
import { verifyRecording } from '../src/lab/pursuit/validate.js';

function record(id = 'feint-benchmark', ticks = 600, config = {}, setup = {}, input = () => ({})) {
  const session = createScenarioSession(id, config, setup);
  const log = new ReplayBuffer(config.replaySeconds ?? 12);
  const recognizer = new FeintRecognizer();
  log.record(captureFrame(session));
  for (let i = 0; i < ticks; i++) {
    const end = session.step(DT, input(i));
    const event = recognizer.observe(session);
    log.record(captureFrame(session, recognizer.events, recognizer.activeIndicator, event ? [event] : []));
    if (end) break;
  }
  return { session, log, recognizer };
}

test('exact comparison restores driver assists, manual preference, inside recycling and both seeds', () => {
  for (const assists of [true, false]) {
    const setup = { assists, inside: true, manual: false };
    const { log } = record('feint-benchmark', 900, {}, setup);
    setup.assists = !assists;
    const { verification, rows } = compareRecording(log, 'officer', 'normal');
    assert.equal(verification.status, 'VERIFIED');
    assert.equal(verification.tick, assists ? 406 : 487);
    assert.equal(rows[0].tick, rows[1].tick);
    assert.equal(log.experiment.driving.assists, assists);
    assert.equal(log.termination, 'caught');
  }
  for (const { id } of SCENARIOS) {
    const { log } = record(id, 260, { seed: 123, trafficSeed: 201, errorChance: 0.4,
      reactionSeconds: 0.18, lateralAccel: 13, drift: 0.6, playerSpeedKmh: 249, policeTopSpeedKmh: 372 },
    { manual: true, assists: false, inside: true }, i => ({ gas: i < 90, brake: i > 180, right: i < 65 }));
    assert.equal(verifyRecording(log).status, 'VERIFIED', id);
    assert.equal(log.experiment.initial.patrol.tune.lateralAccel, 13);
    assert.equal(log.experiment.tune.driver.reactionSeconds, 0.18);
    assert.equal(log.experiment.inside, true);
  }
});

test('reproduction catches fractional distance drift even with an identical integer score', () => {
  const { log, session } = record('feint-benchmark', 30);
  assert.equal(session.run.scoring.eligible, false);
  assert.ok(log.current.road.distancePoints > 0);
  assert.equal(verifyRecording(log).status, 'VERIFIED');
  log.frames[12].road.distanceCarry += 1e-12;
  const result = verifyRecording(log);
  assert.equal(result.status, 'DIVERGED');
  assert.equal(result.field, 'road.distanceCarry');
  assert.equal(result.tick, 12);
});

test('frozen config cannot be retroactively edited and runtime drift blocks intervention', () => {
  const config = { seed: 29, prediction: 0.34, drift: 0.6 };
  const { session, log } = record('dense', 120, config);
  config.prediction = 1;
  assert.equal(log.experiment.config.prediction, 0.34);
  assert.throws(() => { session.tune.driver.precision = 0; }, TypeError);
  assert.throws(() => { log.experiment.initial.player.tune.gearbox.redlineKmh[1] = 25; }, TypeError);
  assert.throws(() => session.step(DT * 2), RangeError);
  const previous = traffic.followAccel;
  try {
    traffic.followAccel++;
    const result = compareRecording(log, 'officer');
    assert.equal(result.verification.status, 'UNSUPPORTED COMPARISON');
    assert.match(result.verification.reason, /traffic.followAccel/);
    assert.deepEqual(result.rows, []);
  } finally { traffic.followAccel = previous; }
  assert.equal(verifyRecording(log).status, 'VERIFIED');
  log.invalidReason = 'Live edit';
  assert.equal(verifyRecording(log).status, 'UNSUPPORTED COMPARISON');
});

test('the first discrepant tick reports field, expected, actual and time without float tolerance', () => {
  const { log } = record('dense', 120);
  const speed = log.frames[37].cars[0].speed;
  log.frames[37].cars[0].speed += 1e-10;
  log.frames[38].cop.caught = true;
  const result = compareRecording(log, 'player');
  const diff = result.verification;
  assert.equal(result.status, 'UNVERIFIED');
  assert.equal(diff.status, 'DIVERGED');
  assert.equal(diff.field, 'cars.0.speed');
  assert.equal(diff.tick, 37);
  assert.equal(diff.time, 37 * DT);
  assert.equal(diff.expected, speed + 1e-10);
  assert.equal(diff.actual, speed);
  assert.deepEqual(result.rows, []);
  log.frames[37].cars[0].speed = speed;
  assert.equal(verifyRecording(log).field, 'cop.caught');
  log.frames[0].player.x += 1;
  assert.equal(verifyRecording(log).tick, 0);
});

test('missing masks, empty runs and lost tail are incomplete, even for a scripted preset', () => {
  assert.equal(verifyRecording(record('feint-benchmark', 0).log).status, 'INCOMPLETE RECORDING');
  for (const mask of [undefined, null, 1.5, -1, 16]) {
    const { log } = record('feint-benchmark', 30);
    log.frames[6].mask = mask;
    const result = compareRecording(log, 'officer');
    assert.equal(result.verification.status, 'INCOMPLETE RECORDING');
    assert.equal(result.rows.length, 0);
  }
  const { log } = record('feint-benchmark', 30);
  log.frames.pop();
  assert.equal(verifyRecording(log).status, 'INCOMPLETE RECORDING');
});

test('a pending observation diverges before it changes controls, without altering earlier frames', () => {
  const { session, log } = record('feint-benchmark', 1);
  const pending = session.cop.officer.senses.queue[0];
  const first = log.current.officer.queue[0].tracks[0];
  pending.tracks[0].x += 0.1;
  assert.equal(first.x, 0);
  assert.ok(Object.isFrozen(first));
  for (let i = 2; i <= 10; i++) {
    session.step();
    log.record(captureFrame(session));
  }
  const { verification, rows } = compareRecording(log, 'officer');
  assert.equal(verification.status, 'DIVERGED');
  assert.equal(verification.tick, 2);
  assert.equal(verification.field, 'officer.queue.0.tracks.0.x');
  assert.equal(verification.expected, 0.1);
  assert.equal(verification.actual, 0);
  assert.deepEqual(rows, []);
});

test('the timeline, provisional indicator and comparison agree about virtual interruptions', () => {
  const { log, recognizer } = record('feint-benchmark', 406, { captureEnabled: false });
  const loss = log.events.find(e => e.kind === 'interruption');
  assert.equal(loss.tick, 172);
  assert.match(loss.label, /Virtual/);
  const event = recognizer.events[0];
  assert.equal(event.metrics.holdInterrupted, true);
  assert.equal(event.metrics.virtualHold, true);
  assert.match(event.reason, /virtual hold interrupted/);
  assert.equal(log.frames[180].activeFeint.observedAdvantage, 'Virtual hold broken');
  const result = compareRecording(log);
  assert.equal(result.rows[0].captureInterruptions, 1);
  assert.equal(result.rows[0].captureTime, null);
  assert.equal(result.rows[0].outcome, 'horizon');
});

test('exact recording stops at actual horizons, with no extension or truncation', () => {
  for (const n of [1, 244, 599, 600, 1201, 1440, 2400]) {
    const { log } = record('empty-highway', n, { captureEnabled: false, replaySeconds: 20 });
    const { verification, rows } = compareRecording(log, 'officer', 'patient');
    assert.equal(verification.tick, n);
    assert.equal(rows[1].tick, n);
    assert.equal(rows[1].captureTime, null);
    assert.equal(rows[1].delta, null);
  }
});

test('rolling at five seconds retains both endpoints, prunes events and refuses missing launch', () => {
  const { log, session } = record('feint-benchmark', 600, { captureEnabled: false, replaySeconds: 5 });
  assert.equal(verifyRecording(log).tick, 600);
  session.step();
  log.record(captureFrame(session));
  assert.equal(log.frames[0].tick, 1);
  assert.equal(log.events.some(e => e.kind === 'start'), false);
  assert.equal(log.seekTick(0), false);
  for (const e of log.events) {
    assert.ok(log.seekTick(e.tick));
    assert.equal(log.current.time, e.time);
    assert.ok(log.paused);
  }
  log.setMaxSeconds(20);
  assert.equal(verifyRecording(log).status, 'INCOMPLETE RECORDING');
  log.enter();
  log.togglePause();
  assert.equal(log.current.tick, 1);
});

test('replay, seeking and verified comparisons leave live state, input history and recording intact', () => {
  const { session, log } = record();
  const live = captureFrame(session);
  const history = structuredClone([log.frames, log.events]);
  log.enter();
  log.togglePause();
  assert.equal(log.current.tick, 0);
  log.advance(1);
  log.stepFrame(-1);
  assert.equal(log.current.tick, 119);
  log.togglePause();
  log.advance(0.25);
  assert.equal(log.current.tick, 149);
  log.advance(5);
  assert.ok(log.paused);
  log.seek(106);
  for (const op of ['exact', 'officer', 'player']) {
    assert.equal(compareRecording(log, op).status, 'VERIFIED');
    assert.equal(log.current.tick, 106);
  }
  assert.deepEqual([log.frames, log.events], history);
  assert.deepEqual(captureFrame(session), live);
});

test('the benchmark separates steering, commitment, filtered physical opposition and correction', () => {
  const { log, recognizer, session } = record();
  const { frames } = log;
  const byKind = kind => log.events.find(e => e.kind === kind).tick;
  assert.equal(byKind('start'), 0);
  assert.equal(frames.find(f => f.measurements.inputReversal).tick, 91);
  assert.equal(byKind('commitment'), 106);
  assert.equal(byKind('reversal'), 118);
  assert.equal(byKind('interruption'), 172);
  assert.equal(byKind('correction'), 176);
  assert.equal(byKind('movement'), 180);
  assert.equal(byKind('capture'), 406);
  assert.equal(session.rawEvents[0].tick, 106);
  assert.equal(frames[106].measurements.elapsed, 0);
  const deadline = frames[106].officer.until;
  assert.ok(Math.abs(frames[120].measurements.elapsed - 14 * DT) < 1e-12);
  assert.equal(frames[120].measurements.remaining, deadline - frames[120].time);
  const m = recognizer.events[0].metrics;
  assert.ok(Math.abs(m.commitmentDuration - (deadline - frames[106].time)) < 1e-12);
  assert.equal(m.commitmentRemainingAtReversal, 0);
  assert.ok(Math.abs(m.correctionTime - 4 * DT) < 1e-12);
  const raw = frames.filter(f => f.player.lateralSpeed < 0 && f.cop.lateralSpeed > 0);
  const filtered = raw.filter(f => f.player.lateralSpeed < -0.2 && f.cop.lateralSpeed > 0.2);
  assert.equal(raw.length, 61);
  assert.equal(filtered.length, 47);
  assert.equal(m.opposingTicks, filtered.length);
  assert.deepEqual(frames.filter(f => f.measurements.opposing), filtered);
  assert.equal(m.wrongWayDuration, 0.392);
  assert.ok(Math.abs(log.current.measurements.opposingMetres - (frames[164].cop.x - frames[117].cop.x)) < 1e-12);
});

test('a dead band and established trajectory suppress noise, steering alone cannot start opposition', () => {
  const s = createScenarioSession('empty-highway');
  const sample = (p, c) => {
    s.drive.lateralSpeed = p;
    s.cop.drive.lateralSpeed = c;
    s.run.time += DT;
    s.measurements.observe(s, DT, false);
    return s.measurements.sample;
  };
  for (const value of [0.1, -0.1, 0.19, -0.2, 0.2, 0.01, -0.07, 1, 1, 1]) {
    assert.equal(sample(value, 1).reversal, false);
  }
  s.lastPlayerInput.left = true;
  for (const value of [1, 0.6, -0.05]) assert.equal(sample(value, 2).opposing, false);
  assert.equal(sample(-0.4, 0.05).reversal, true);
  assert.equal(sample(-0.6, 0.19).opposingTicks, 0);
  assert.equal(sample(-0.8, 0.22).opposingTicks, 1);
  assert.equal(sample(-1, -1).opposingTicks, 1);
});

test('officer comparison lists only actual driver differences and censors unfinished outcomes', () => {
  const { log } = record();
  const patient = compareRecording(log, 'officer', 'patient');
  assert.deepEqual(patient.changes, ['prediction 0.68 → 0', 'commitmentSeconds 0.44 → 0.05']);
  assert.equal(patient.rows[1].tick, 182);
  const [, alternative] = compareRecording(log, 'officer', 'alternative').rows;
  assert.equal(alternative.outcome, 'horizon');
  assert.equal(alternative.captureTime, null);
  assert.deepEqual(alternative.delta, { seconds: 0, bound: 'lower' });
  const late = { tick: 400, outcome: 'horizon' };
  const early = { tick: 280, outcome: 'crash' };
  assert.deepEqual(survivalDifference(late, early), { seconds: -1, bound: 'upper' });
  const tuned = record('feint-benchmark', 300, { prediction: 0.3, precision: 0.5 }).log;
  assert.equal(compareRecording(tuned, 'officer', 'normal').changes.length, 2);
});

test('player comparison alters only the first steering interval and preserves pedals and timing', () => {
  const { log } = record();
  const result = compareRecording(log, 'player');
  assert.equal(result.rows[1].tick, 182);
  assert.equal(result.rows[0].tick, 406);
  assert.match(result.changes[0], /55–90/);
  const masks = log.frames.slice(1).map(f => f.mask);
  masks[67] = 10;
  masks[68] = 11;
  const copy = masks.slice();
  const direct = directMovement(masks);
  assert.deepEqual(masks, copy);
  assert.equal(direct.start, 55);
  assert.equal(direct.end, 90);
  assert.deepEqual(direct.inputs, copy.map((v, i) => i >= 54 && i < 90 ? v & 3 : v));
  assert.equal(direct.inputs[90], 5);
  for (const invalid of [[], [9, 5], [9, 13, 5], [...masks, 9], Array(240).fill(1)]) {
    assert.equal(directMovement(invalid), null);
  }
  assert.equal(compareRecording(record('steering-spam').log, 'player').status, 'UNSUPPORTED COMPARISON');
});

test('timeline uses applied brakes, measured speed drawdown, civilian route and real crash tick', () => {
  const { log } = record('single-civilian');
  const { frames, events } = log;
  const { rows: [row] } = compareRecording(log);
  assert.equal(row.outcome, 'crash');
  assert.equal(row.captureTime, null);
  assert.ok(events.some(e => e.kind === 'avoidance'));
  const brake = events.find(e => e.kind === 'brake');
  assert.equal(frames[brake.tick].cop.input.brake, true);
  assert.equal(frames[brake.tick].measurements.brakeTicks, 0);
  assert.equal(row.braking, frames.slice(0, -1).filter(f => f.cop.input.brake).length * DT);
  let peak = 0, loss = 0;
  for (const frame of frames) {
    peak = Math.max(peak, frame.cop.speed);
    loss = Math.max(loss, peak - frame.cop.speed);
  }
  assert.equal(row.speedLossKmh, loss * 3.6);
  assert.equal(events.at(-1).kind, 'crash');
  assert.equal(events.at(-1).tick, row.tick);
  assert.ok(events.length < 20);
});

test('resizing the replay preserves the selected tick when available and clamps when discarded', () => {
  const { log } = record('empty-highway', 1350, { captureEnabled: false });
  log.seekTick(1111);
  log.setMaxSeconds(8);
  assert.equal(log.current.tick, 1111);
  log.seekTick(420);
  log.setMaxSeconds(5);
  assert.equal(log.current.tick, 750);
  assert.equal(log.seekTick(420), false);
  assert.equal(log.current.tick, 750);
});

test('timing sweep counts strict outcomes separately from provisional classifications', () => {
  const sweep = runBenchmarkSweep();
  assert.equal(sweep.total, 125);
  assert.equal(sweep.metAllThree, 10);
  assert.deepEqual(sweep.pairs, ['54/36', '54/44']);
  for (const right of [36, 44]) {
    assert.deepEqual(sweep.rows.filter(r => r.metAllThree && r.right === right).map(r => r.left),
      [120, 140, 162, 185, 210]);
  }
});

test('disabling interception follow-through retains the original open-road benchmark', () => {
  const saved = police.driver.interceptSeconds;
  try {
    police.driver.interceptSeconds = 0;
    const { log } = record();
    assert.equal(log.endTick, 403);
    assert.equal(log.events.find(e => e.kind === 'interruption').tick, 174);
    assert.equal(log.current.measurements.opposingTicks, 54);
    assert.deepEqual(runBenchmarkSweep().pairs, ['54/36']);
  } finally {
    police.driver.interceptSeconds = saved;
  }
});
