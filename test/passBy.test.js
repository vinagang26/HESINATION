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
  assert.equal(passLevel(50, .5, tune), 0);
  close(passLevel(50, .499, tune), 1 - .32 * .499);
  assert.equal(passLevel(-1, .2, tune), 0);
  assert.ok(passLevel(5, 0, tune) > .3);
  assert.ok(passLevel(5, 0, tune) < passLevel(10, 0, tune));
  assert.ok(passLevel(50, .4, tune) < passLevel(50, .1, tune));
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
    const { high, low, rate, lead, offset, tail } = timing(sample.peakTime, available, 50, tune, .9);
    assert.ok(high > rate && low < rate);
    assert.ok(lead <= available);
    close(offset + lead * (high + rate) / 2, sample.peakTime);
    close(sample.peakTime + low * tail + (rate - low) * tune.pitchFall / 2, .9);
    if (!offset) close(lead + tail, tune.duration);
  }
});

// Capture the Web Audio automation on the real scheduler without a device.
function scheduler(t) {
  const sources = [], gains = [];
  class Param {
    events = [];
    setValueAtTime(value, time) { this.events.push(['set', value, time]); }
    linearRampToValueAtTime(value, time) { this.events.push(['ramp', value, time]); }
    setTargetAtTime(value, time, fade) { this.events.push(['target', value, time, fade]); }
    cancelScheduledValues(time) { this.events = this.events.filter(e => e[2] < time); }
  }
  class Node {
    frequency = new Param();
    delayTime = new Param();
    gain = new Param();
    playbackRate = new Param();
    connect(node) { return node; }
    disconnect() {}
    start(time) { this.startTime = time; }
    stop(time) { this.endTime = time; }
  }
  for (const key of ['AudioBufferSourceNode', 'DelayNode', 'BiquadFilterNode', 'GainNode', 'StereoPannerNode']) {
    const old = globalThis[key];
    globalThis[key] = class extends Node {
      constructor(ctx, options) {
        super();
        if (key === 'AudioBufferSourceNode') sources.push(this);
        if (key === 'GainNode' && options.gain === 0) gains.push(this.gain);
      }
    };
    t.after(() => { if (old) globalThis[key] = old; else delete globalThis[key]; });
  }
  const ctx = { state: 'running', currentTime: 3, baseLatency: .004, outputLatency: .01 };
  const fx = new PassBy(ctx, new Node(), new Node(), new Node());
  for (const band of ['soft', 'mid', 'rip']) {
    for (const path of tune[band].files) {
      fx.samples.set(path, { peakTime: .345, buffer: { duration: .9 }, loopStart: .41, loopEnd: .58 });
    }
  }
  fx.configure(tune);
  return { fx, ctx, sources, gains };
}

test('a split has one voice per side, compensating latency and fractional simulation time', t => {
  const { fx, sources } = scheduler(t);
  const cars = [car(.15, 5, -1), car(.3, 5.6), car(.1, 6), car(.25, 7, -1)];
  fx.update(cars, drive, .003);
  fx.update(cars, drive, .003);
  assert.equal(sources.length, 2);
  assert.equal(fx.voices.get(-1).band, 'rip');
  assert.equal(fx.voices.get(1).band, 'mid');
  close(fx.voices.get(-1).peak, 3 + 5 / 50 - .017);
  close(fx.voices.get(1).peak, 3 + 5.6 / 50 - .017);
  assert.equal(fx.bed.gain.events.length, 2);
  fx.clear();
  assert.equal(fx.bed.gain.events.at(-1)[1], 1);
});

test('same-side chains extend one buffer, with no extra attack, gain or duck', t => {
  const { fx, ctx, sources, gains } = scheduler(t);
  fx.update([car(.35, 5.7)], drive);
  const originalEnd = sources[0].endTime;
  const attack = gains[0].events[1];
  ctx.currentTime = 3.12;
  fx.update([car(.1, 29.7)], drive); // 3.70, exactly 0.60 after the first
  assert.equal(sources[0].loop, true);
  close(sources[0].endTime, originalEnd + .6);
  ctx.currentTime = 3.72;
  fx.update([car(.24, 24.7)], drive); // 4.20
  close(sources[0].endTime, originalEnd + 1.1);
  assert.equal(sources.length, 1);
  const events = gains[0].events;
  assert.deepEqual(events[1], attack);
  for (let i = 2; i < events.length; i++) assert.ok(events[i][1] <= events[i - 1][1]);
  const duck = fx.bed.gain.events;
  assert.equal(duck.length, 2);
  close(duck[0][1], 10 ** (-8 / 20));
  close(duck[1][2], 4.2 + tune.duckHold);
});

test('a later pass cannot overlap and only a gap below 20 cm bypasses same-side cooldown', t => {
  const { fx, ctx, sources } = scheduler(t);
  fx.update([car(.25, 5.7)], drive);
  ctx.currentTime = 3.3;
  fx.update([car(.19, 21)], drive); // more than 0.6 s after first crossing
  assert.equal(sources.length, 1);
  assert.ok(!sources[0].loop);
  ctx.currentTime = sources[0].endTime;
  sources[0].onended();
  ctx.currentTime += .1;
  fx.update([car(.2, 2), car(.35, 2, -1)], drive);
  assert.ok(!fx.voices.has(1));
  assert.ok(fx.voices.has(-1));
  fx.update([car(.199, 2)], drive);
  assert.ok(fx.voices.has(1));
});

test('ordinary passes resume after 250 ms and half a metre is excluded', t => {
  const { fx, ctx, sources } = scheduler(t);
  fx.update([car(.1, 1)], { ...drive, speed: 10 });
  fx.update([car(.1, -1), car(.5, 2), { ...car(.1, 3), passed: true }], drive);
  assert.equal(sources.length, 0);
  fx.update([car(.499, 3)], drive);
  assert.equal(sources.length, 1);
  sources[0].onended();
  ctx.currentTime = sources[0].endTime + .249;
  fx.update([car(.3, 4)], drive);
  assert.equal(sources.length, 1);
  ctx.currentTime = sources[0].endTime + .25;
  fx.update([car(.3, 4)], drive);
  assert.equal(sources.length, 2);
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
