import { createScenarioSession, decodeInput, DT, inputMask, scriptedInputForTick } from './scenarios.js';
import { FeintRecognizer } from './feint.js';
import { captureFrame } from './replay.js';
import { recreate, verifyRecording } from './validate.js';

const patient = { prediction: 0, commitmentSeconds: 0.05 };
export const COMPARE_VARIANTS = [
  { id: 'normal', name: 'Standard', overrides: {} },
  { id: 'patient', name: 'Patient', overrides: patient },
  { id: 'reduced-prediction', name: 'No prediction', overrides: { prediction: 0 } },
  { id: 'reduced-commitment', name: 'Short commit', overrides: { commitmentSeconds: 0.05 } },
  { id: 'alternative', name: 'Experimental', overrides: { reactionSeconds: 0.22, reconsider: 0.25, commitmentSeconds: 0.7 } },
];

export function summarize(frame) {
  const { player, cop, tick, measurements: m } = frame;
  const outcome = frame.hit ? 'crash' : cop.caught ? 'caught' : 'horizon';
  return {
    outcome, tick, survivalDuration: tick * DT, captureTime: cop.caught ? tick * DT : null,
    distance: player.distance, finalSeparation: cop.gap, range: cop.range,
    speedLossKmh: m.speedLossKmh, braking: m.brakeTicks * DT,
    commitment: m.committedSeconds, firstCommitment: m.firstCommitment,
    wrongWayTicks: m.opposingTicks, opposingMetres: m.opposingMetres,
    correctionTime: m.correctiveMotion === null ? null : m.correctiveMotion - m.correctionDecision,
    recoveryDuration: m.recoveryTicks * DT, corrections: cop.stats.corrections,
    captureInterruptions: m.interruptions, civilianContacts: cop.stats.trafficContacts,
    playerContacts: cop.stats.playerContacts,
  };
}

// Detect exactly one unambiguous, sustained two-part maneuver. Indices
// in the UI are one-based post-step ticks, inclusive at both ends.
export function directMovement(masks) {
  const runs = [];
  for (let i = 0; i < masks.length; i++) {
    const steering = masks[i] & 12;
    if (!steering) continue;
    if (steering === 12) return null;
    const last = runs.at(-1);
    if (last?.steering === steering && last.end === i) last.end++;
    else runs.push({ steering, start: i + 1, end: i + 1 });
  }
  const [sell, move] = runs;
  if (runs.length !== 2 || sell.steering === move.steering || sell.end + 1 !== move.start ||
      runs.some(r => r.end - r.start + 1 < 12)) return null;
  const inputs = masks.slice();
  for (let tick = sell.start; tick <= sell.end; tick++) inputs[tick - 1] &= ~12;
  const side = sell.steering === 8 ? 'right' : 'left';
  return { inputs, start: sell.start, end: sell.end,
    description: 'Neutral instead of ' + side + ' on ticks ' + sell.start + '–' + sell.end +
      ' (' + ((sell.start - 1) * DT).toFixed(3) + '–' + (sell.end * DT).toFixed(3) +
      ' s). Opposite turn still starts at tick ' + move.start + '. Pedals unchanged.' };
}

function playInputs(session, masks, recognizer) {
  for (const mask of masks) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 15) throw RangeError('Expected a recorded input mask');
    const ended = session.step(DT, decodeInput(mask), { recorded: true });
    recognizer?.observe(session);
    if (ended) break;
  }
  return summarize(captureFrame(session));
}

export function survivalDifference(baseline, alternative) {
  const delta = (alternative.tick - baseline.tick) * DT;
  if (baseline.outcome === 'horizon' && alternative.outcome === 'horizon') return null;
  return { seconds: delta, bound: alternative.outcome === 'horizon' ? 'lower' :
    baseline.outcome === 'horizon' ? 'upper' : 'exact' };
}

// A comparison never consumes the cursor or steps the live session. Each
// intervention starts from a fresh copy after the unchanged run has passed.
export function compareRecording(recording, kind = 'exact', variantId = 'patient') {
  const verification = verifyRecording(recording);
  if (verification.status !== 'VERIFIED') return { verification, rows: [], status: 'UNVERIFIED' };
  const { frames, experiment } = recording;
  const baseline = { name: 'Original', ...summarize(frames.at(-1)) };
  const result = { verification, status: 'VERIFIED', rows: [baseline], changes: [] };
  if (kind === 'exact') return result;
  const unsupported = reason => ({ ...result, status: 'UNSUPPORTED COMPARISON', reason });
  let inputs = frames.slice(1).map(f => f.mask);
  let overrides = {}, name;
  if (kind === 'officer') {
    const variant = COMPARE_VARIANTS.find(v => v.id === variantId);
    if (!variant) return unsupported('Unknown officer.');
    name = variant.name;
    overrides = variant.id === 'normal' ? experiment.runtime.police.driver : variant.overrides;
  } else if (kind === 'player') {
    const direct = directMovement(inputs);
    if (!direct) return unsupported('Requires a single uninterrupted reversal with at least 12 ticks each way.');
    name = 'Direct';
    inputs = direct.inputs;
    result.changes.push(direct.description);
  } else return unsupported('Unknown comparison.');
  const session = recreate(experiment, overrides);
  if (kind === 'officer') {
    for (const [key, after] of Object.entries(session.tune.driver)) {
      const before = experiment.tune.driver[key];
      if (before !== after) result.changes.push(key + ' ' + before + ' → ' + after);
    }
    if (!result.changes.length) result.changes.push('No officer settings differ.');
  }
  const alternative = { name, ...playInputs(session, inputs) };
  alternative.delta = survivalDifference(baseline, alternative);
  result.rows.push(alternative);
  return result;
}

// Scripted benchmarks own their entire input sequence, independently of
// recordings. No continuation, fallback, or duration cap in playInputs.
export function simulateVariant(scenarioId, config, masks, overrides = {}) {
  const session = createScenarioSession(scenarioId, { ...config, ...overrides });
  const recognizer = new FeintRecognizer();
  const result = playInputs(session, masks, recognizer);
  const successful = recognizer.events.filter(e => e.classification === 'successful_deception');
  return { ...result, feintCount: successful.length,
    topFeint: successful[0]?.classification ?? recognizer.events.at(-1)?.classification ?? 'none' };
}

export function runBenchmarkSweep(waits = [30, 42, 54, 66, 78], rights = [20, 28, 36, 44, 52], lefts = [120, 140, 162, 185, 210]) {
  const rows = [];
  const pairs = new Set();
  for (const wait of waits) for (const right of rights) for (const left of lefts) {
    const script = { kind: 'feint', wait, right, left };
    const masks = Array.from({ length: 900 }, (_, i) => inputMask(scriptedInputForTick(script, i)));
    const std = simulateVariant('feint-benchmark', {}, masks);
    const pat = simulateVariant('feint-benchmark', {}, masks, patient);
    const ok = std.captureInterruptions > 0 && std.corrections > 0 && std.tick - pat.tick > 120;
    if (ok) pairs.add(wait + '/' + right);
    rows.push({ wait, right, left, standardSeconds: +std.survivalDuration.toFixed(3),
      patientSeconds: +pat.survivalDuration.toFixed(3), interrupted: std.captureInterruptions > 0,
      corrections: std.corrections, metAllThree: ok, standardClass: std.topFeint, patientClass: pat.topFeint });
  }
  return { total: rows.length, metAllThree: rows.filter(r => r.metAllThree).length,
    pairs: [...pairs], grid: { waits, rights, lefts }, rows };
}
