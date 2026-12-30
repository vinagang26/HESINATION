// Repeatable check of full recordings under different player preferences.
// Run with node scripts/pursuit-reproduction-stress.js
import assert from 'node:assert/strict';
import { SCENARIOS, createScenarioSession, DT } from '../src/lab/pursuit/scenarios.js';
import { ReplayBuffer, captureFrame, PLAYBACK_SPEEDS } from '../src/lab/pursuit/replay.js';
import { compareRecording } from '../src/lab/pursuit/compare.js';
import { FeintRecognizer } from '../src/lab/pursuit/feint.js';
import { seededRandom } from '../src/lab/labCourse.js';

function record(id, settings, config, ticks) {
  const run = createScenarioSession(id, config, settings);
  const replay = new ReplayBuffer(20);
  const feint = new FeintRecognizer();
  const random = seededRandom(config.seed ?? 3);
  let input = {};
  replay.record(captureFrame(run));
  for (let i = 0; i < ticks; i++) {
    if (i % 24 === 0) {
      const side = random();
      input = { gas: true, left: side < 0.25, right: side > 0.75, brake: random() < 0.1 };
    }
    const end = run.step(DT, input);
    feint.observe(run);
    const m = run.measurements.sample;
    if (m.opposing) {
      assert.ok(m.reversalTime <= run.run.time);
      assert.ok(run.drive.lateralSpeed * run.cop.drive.lateralSpeed < 0);
    }
    replay.record(captureFrame(run, feint.events, feint.activeIndicator));
    if (end) break;
  }
  return replay;
}

function verify(replay) {
  const { verification, rows } = compareRecording(replay, 'officer', 'normal');
  assert.equal(verification.status, 'VERIFIED', verification.reason);
  assert.equal(verification.tick, replay.endTick);
  // Default tuning is identical to the standard officer for these presets.
  const [{ name: original, ...a }, { name: variant, delta, ...b }] = rows;
  assert.deepEqual(a, b, original + ' vs ' + variant);
}

const outcomes = { horizon: 0, caught: 0, crash: 0 };
let total = 0;
for (const { id } of SCENARIOS) {
  for (let i = 0; i < 16; i++) {
    const settings = { manual: !!(i & 1), assists: !!(i & 2), inside: !!(i & 4) };
    const config = { seed: i + 1, trafficSeed: i + 1, captureEnabled: !!(i & 8) };
    const replay = record(id, settings, config, 720);
    replay.enter();
    const terminal = replay.current;
    for (const speed of PLAYBACK_SPEEDS) {
      replay.setSpeed(speed);
      replay.togglePause();
      assert.equal(replay.cursor, 0);
      replay.advance(0.1);
      assert.ok(replay.cursor > 0);
      replay.advance(100);
      assert.equal(replay.current, terminal);
      assert.ok(replay.paused);
    }
    replay.seek(Math.floor(replay.length / 2));
    const selected = replay.current;
    verify(replay);
    assert.equal(replay.current, selected);
    outcomes[replay.termination]++;
    total += replay.endTick;
  }
}
console.log({ outcomes, totalTicks: total });

for (const assists of [true, false]) {
  const replay = record('feint-benchmark', { assists }, {}, 900);
  assert.equal(replay.endTick, assists ? 406 : 487);
  verify(replay);
  console.log({ assists, seconds: replay.endTick * DT });
}
for (const ticks of [1, 30, 599, 600, 1200, 1201, 1600, 2399]) {
  const replay = record('empty-highway', {}, { captureEnabled: false }, ticks);
  verify(replay);
  const changedTick = Math.ceil(ticks / 2);
  replay.frames[changedTick].officer.target += 0.001;
  const { rows, verification } = compareRecording(replay, 'officer', 'patient');
  assert.equal(rows.length, 0);
  assert.equal(verification.tick, changedTick);
  assert.equal(verification.field, 'officer.target');
}
const long = record('empty-highway', {}, { captureEnabled: false }, 120 * 600);
assert.equal(long.endTick, 72000);
assert.ok(long.length <= 2401);
assert.equal(compareRecording(long).verification.status, 'INCOMPLETE RECORDING');
for (let i = 0; i < 1000; i++) {
  long.enter();
  long.togglePause();
  long.advance(0.15);
  long.stepFrame(-1);
  long.exit();
  assert.equal(long.current.tick, long.endTick);
}
console.log('Checked eight horizons, first divergence, ten minutes of rolling history and 1,000 replay cycles.');
