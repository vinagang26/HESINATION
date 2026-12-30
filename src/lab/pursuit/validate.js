import { createScenarioSession, decodeInput, DT, runtimeConfig, SCENARIOS } from './scenarios.js';
import { captureFrame } from './replay.js';

// Same build, same engine, same operation order. No epsilon, rounding,
// serialization of Infinity or hashing of floating-point state.
export function firstDifference(expected, actual, field = '') {
  if (Object.is(expected, actual) && !Number.isNaN(expected)) return null;
  if (expected && actual && typeof expected === 'object' && typeof actual === 'object' &&
      Array.isArray(expected) === Array.isArray(actual)) {
    if (Array.isArray(expected) && expected.length !== actual.length) {
      return firstDifference(expected.length, actual.length, field + '.length');
    }
    for (const key of Object.keys(expected)) {
      const path = field ? field + '.' + key : key;
      if (!Object.hasOwn(actual, key)) return { field: path, expected: expected[key], actual: 'missing' };
      const diff = firstDifference(expected[key], actual[key], path);
      if (diff) return diff;
    }
    for (const key of Object.keys(actual)) {
      if (!Object.hasOwn(expected, key)) return { field: field + '.' + key, expected: 'missing', actual: actual[key] };
    }
    return null;
  }
  return { field, expected, actual };
}

export function recreate(experiment, overrides = {}) {
  const { scenarioId, config, driving, inside } = experiment;
  return createScenarioSession(scenarioId, { ...config, ...overrides }, { ...driving, inside });
}

function state({ extraEvents, eventCount, activeFeint, ...physical }) {
  // Exclude presentation and inferred verdicts from the test of physical identity.
  return physical;
}

function divergence(tick, diff) {
  const { field, expected, actual } = diff;
  const time = tick * DT;
  return { status: 'DIVERGED', tick, time, ...diff,
    reason: 'Tick ' + tick + ' · ' + time.toFixed(3) + ' s · ' + field +
      ' · recorded ' + expected + ' · reproduced ' + actual };
}

export function verifyRecording(recording) {
  const { frames, experiment, endTick, termination, invalidReason } = recording;
  const incomplete = reason => ({ status: 'INCOMPLETE RECORDING', reason });
  const unsupported = reason => ({ status: 'UNSUPPORTED COMPARISON', reason });
  if (frames.length < 2) return incomplete('Record at least one input tick.');
  if (frames[0]?.tick !== 0) return incomplete('Start discarded · retained ticks ' + frames[0]?.tick + '–' + endTick + '. Retry with a longer buffer.');
  if (endTick !== frames.length - 1) return incomplete('Missing history through tick ' + endTick);
  if (invalidReason) return unsupported(invalidReason);
  if (!experiment || !SCENARIOS.some(s => s.id === experiment.scenarioId) || experiment.dt !== DT) {
    return unsupported('Missing experiment or incompatible scenario / timestep.');
  }
  const changed = firstDifference(experiment.runtime, runtimeConfig());
  if (changed) return unsupported('Runtime changed · ' + changed.field + ' · retry to start a fresh recording.');

  const session = recreate(experiment);
  let frame;
  for (let tick = 0; tick <= endTick; tick++) {
    const recorded = frames[tick];
    if (recorded?.tick !== tick) return incomplete('Missing tick ' + tick);
    if (tick) {
      if (!Number.isInteger(recorded.mask) || recorded.mask < 0 || recorded.mask > 15) {
        return incomplete('Missing or invalid input at tick ' + tick);
      }
      if (frame.hit || frame.cop.caught) return incomplete('Frames after termination at tick ' + frame.tick);
      session.step(DT, decodeInput(recorded.mask), { recorded: true });
    }
    frame = captureFrame(session);
    const diff = firstDifference(state(recorded), state(frame));
    if (diff) return divergence(tick, diff);
  }
  const outcome = frame.hit ? 'crash' : frame.cop.caught ? 'caught' : 'horizon';
  if (termination !== outcome) return divergence(endTick, { field: 'termination', expected: termination, actual: outcome });
  return { status: 'VERIFIED', tick: endTick, time: frame.time, outcome,
    reason: 'Ticks 0–' + endTick + ' · ' + frame.time.toFixed(3) + ' s · ' + outcome };
}
