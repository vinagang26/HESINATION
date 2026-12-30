import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { verifyRecording } from '../src/lab/pursuit/validate.js';
import { compareRecording, runBenchmarkSweep } from '../src/lab/pursuit/compare.js';
import { createScenarioSession, DT, scriptedInputForTick } from '../src/lab/pursuit/scenarios.js';
import { ReplayBuffer, captureFrame } from '../src/lab/pursuit/replay.js';
import { FeintRecognizer } from '../src/lab/pursuit/feint.js';

// 1. Reproduce the 125-combination timing sweep (wait x right x left)
const t0 = performance.now();
const sweep = runBenchmarkSweep();
const sweepMs = performance.now() - t0;
console.log({
  grid: JSON.stringify(sweep.grid), officerSeed: 3, trafficSeed: 42, traffic: false,
  sweep: { total: sweep.total, metAllThree: sweep.metAllThree, pairs: sweep.pairs, wallMs: Number(sweepMs.toFixed(1)) },
  successes: sweep.rows.filter(row => row.metAllThree),
});

// 2. Keep the strict Standard vs Patient criterion above separate from
// the same-officer control. End each recording at its actual last input.
const matched = sweep.rows.map(({ wait, right, left, standardSeconds, standardClass, metAllThree }) => {
  const script = { kind: 'feint', wait, right, left };
  const session = createScenarioSession('feint-benchmark', { autoPlay: false });
  const replay = new ReplayBuffer();
  replay.record(captureFrame(session));
  for (let tick = 0; tick < 900; tick++) {
    const ended = session.step(DT, scriptedInputForTick(script, tick));
    replay.record(captureFrame(session));
    if (ended) break;
  }
  const result = compareRecording(replay, 'player');
  assert.equal(result.status, 'VERIFIED', result.reason ?? result.verification.reason);
  const [original, direct] = result.rows;
  assert.equal(+original.survivalDuration.toFixed(3), standardSeconds);
  return { wait, right, left, metAllThree, standardClass, original: original.tick,
    direct: direct.tick, outcome: direct.outcome,
    gainTicks: direct.delta?.bound === 'exact' ? original.tick - direct.tick : null };
});
const labelled = matched.filter(r => r.standardClass === 'successful_deception');
console.log({
  verifiedPairs: matched.length,
  exactDeltas: matched.filter(r => r.gainTicks !== null).length,
  provisionalSuccesses: labelled.length,
  equalTimeDespiteLabel: labelled.filter(r => r.gainTicks === 0).length,
  labelledPairs: labelled,
});

// 3. Measure replay buffer memory and recording overhead across full 10-20 s buffers (120 Hz)
// Use Dense traffic with planned inputs so the car survives the entire buffer window.
import { sampleHz } from '../src/path.js';

for (const seconds of [10, 12, 15, 20]) {
  const session = createScenarioSession('dense', { captureEnabled: false, replaySeconds: seconds, startGapM: 18 });
  const feint = new FeintRecognizer();
  const replay = new ReplayBuffer(seconds, 120);
  replay.record(captureFrame(session));
  const ticks = seconds * 120;
  let fork = session.run.forks[0], index = 0, input = { gas: true };
  const start = performance.now();
  for (let i = 0; i < ticks && !session.run.hit; i++) {
    if (i % (120 / sampleHz) === 0 && fork) {
      if (index >= fork.fast.points.length) {
        fork = session.run.forks[session.run.forks.indexOf(fork) + 1];
        index = 0;
      }
      if (fork) input = fork.fast.points[index++].input;
    }
    session.step(DT, input);
    const evt = feint.observe(session);
    replay.record(captureFrame(session, feint.events, feint.activeIndicator, evt ? [evt] : []));
  }
  const elapsedMs = performance.now() - start;
  const verification = verifyRecording(replay);
  assert.equal(verification.status, 'VERIFIED', verification.reason);
  assert.equal(verification.tick, ticks);
  console.log({
    bufferSeconds: seconds,
    framesRecorded: replay.length,
    avgCarsPerFrame: Number((replay.carTotal / Math.max(1, replay.length)).toFixed(1)),
    estimatedMiB: Number((replay.estimateBytes() / (1024 * 1024)).toFixed(2)),
    msPerTick: Number((elapsedMs / Math.max(1, session.tick)).toFixed(4)),
    events: feint.events.length,
    survivedSeconds: Number(session.run.time.toFixed(2)),
  });
}
