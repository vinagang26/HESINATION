import assert from 'node:assert/strict';
import test from 'node:test';
import { Chase } from '../src/chase.js';
import { camera, rules, sound, traffic, wind } from '../src/config.js';
import { PassBy, clearance, closingSpeed, passLevel, prepare, tier, timing } from '../src/passBy.js';
import { rollingDrive } from '../src/path.js';

const tune = sound.passBy;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' differs from ' + b);
const drive = { speed: traffic.cruiseKmh / 3.6 + 50, x: 0, lateralSpeed: 0 };
const car = (gap, ahead, side = 1) => Object.freeze({
  x: side * (gap + (rules.playerWidth + 1.8) / 2), type: { width: 1.8 }, ahead,
});

test('visible side clearance and relative forward speed determine the pass', () => {
  for (const [gap, band] of [[1, 'soft'], [.5, 'soft'], [.499, 'mid'], [.2, 'mid'], [.199, 'rip']]) {
    assert.equal(tier(clearance(car(gap, 2, -1), drive, 0), tune), band);
  }
  const turning = { ...drive, speed: Math.hypot(drive.speed, 4), lateralSpeed: 4 };
  close(closingSpeed(turning), 50);
  close(clearance(car(.6, 5), turning, .1), .2);
  assert.equal(passLevel(50, 1.001, tune), 0);
  assert.equal(passLevel(-1, .2, tune), 0);
  assert.ok(passLevel(5, 0, tune) < .02);
  assert.ok(passLevel(50, 1, tune) < passLevel(50, .1, tune));
  assert.ok(passLevel(25, .1, tune) < passLevel(50, .1, tune));
  assert.equal(passLevel(50, 0, tune), 1);
  assert.equal(passLevel(60, -.05, tune), 1);
});

test('peak is measured after downmix and aligned through Doppler, including a late frame', () => {
  const data = [[1, .1, -.8, 0], [-1, .2, -.4, 0]];
  const mono = new Float32Array(4);
  const ctx = { createBuffer: () => ({ getChannelData: () => mono, sampleRate: 40 }) };
  const sample = prepare(ctx, { length: 4, numberOfChannels: 2, sampleRate: 40,
    getChannelData: i => data[i] });
  assert.equal(sample.peakTime, .05);
  assert.equal(mono[2], -1);
  for (const available of [.15, .018]) {
    const { high, low, lead, offset } = timing(sample.peakTime, available, 50, tune);
    assert.ok(high > tune.playbackRate && low < tune.playbackRate);
    assert.ok(lead <= available);
    close(offset + lead * (high + tune.playbackRate) / 2, sample.peakTime);
  }
});

// Capture scheduling without requiring an audio device or a browser.
function scheduler() {
  const samples = new Map();
  for (const band of ['soft', 'mid', 'rip']) {
    for (const path of tune[band].files) samples.set(path, { peakTime: .05 });
  }
  return Object.assign(Object.create(PassBy.prototype), {
    ctx: { state: 'running', currentTime: 3, baseLatency: .004, outputLatency: .01 },
    tune, samples, next: { soft: 0, mid: 0, rip: 0 }, played: new WeakSet(), voices: new Set(),
    play(car, buffer, plan, peak, closing, level, band, side) {
      this.voices.add({ car, peak, band, side });
    },
  });
}

test('a split schedules each side once, compensating latency and fractional simulation time', () => {
  const fx = scheduler();
  const cars = [car(.15, 5, -1), car(.55, 5.6), car(.3, 30)];
  fx.update(cars, drive, .003);
  const [left, right] = fx.voices;
  assert.deepEqual([...fx.voices].map(v => [v.side, v.band]), [[-1, 'rip'], [1, 'soft']]);
  close(left.peak, 3 + 5 / 50 - .017);
  close(right.peak, 3 + 5.6 / 50 - .017);
  fx.voices.clear();
  fx.update(cars, drive);
  assert.equal(fx.voices.size, 0);
});

test('ignore receding, distant and passed cars and bound simultaneous voices', () => {
  const fx = scheduler();
  fx.update([car(.1, 1)], { ...drive, speed: 10 });
  fx.update([car(.1, -1), car(1.01, 2), { ...car(.1, 3), passed: true }], drive);
  assert.equal(fx.voices.size, 0);
  fx.update(Array.from({ length: tune.voices + 1 }, () => car(.1, 4)), drive);
  assert.equal(fx.voices.size, tune.voices);
});

test('camera kick crosses the 30 cm threshold once and respects disabled shake', () => {
  const player = Object.assign(rollingDrive(), drive);
  const dt = 1 / 120;
  const chase = new Chase(camera, wind);
  const other = car(.299, -.2);
  chase.update(dt, player, [car(.3, -.2)]);
  assert.equal(chase.passPulse, 0);
  chase.update(dt, player, [other]);
  const peak = chase.passPulse;
  assert.ok(peak > 0);
  chase.update(dt, player, [other]);
  assert.ok(chase.passPulse < peak);
  chase.reset();
  assert.equal(chase.passPulse, 0);
  const still = new Chase(camera, { ...wind, shake: 0 });
  still.update(dt, player, [other]);
  assert.equal(still.passPulse, 0);
});
