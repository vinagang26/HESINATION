import assert from 'node:assert/strict';
import test from 'node:test';
import { Chase } from '../src/chase.js';
import { camera, handling, sound, wind } from '../src/config.js';
import { rollingDrive } from '../src/path.js';
import { DriveSound } from '../src/sound.js';

const dt = 1 / 120;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8,
  actual + ' differs from ' + expected);

test('original launch and steering through 200, then a reachable 325 km/h limiter', t => {
  const car = rollingDrive();
  car.speed = 0;
  // Recorded before the speed change. Alternate steering taps during launch.
  const samples = new Map([
    [197, [13.892273072879057, 2.6768548664733047]],
    [387, [27.78867120350843, 2.993039132470344]],
    [614, [41.71252680184906, 2.966039283215491]],
    [815, [50.016856051248745, 2.9561558694738475]],
    [993, [55.57515794871298, 3.083442125324]],
  ]);
  let reached;
  for (let i = 1; i <= 40 * 120; i++) {
    const phase = i % 200;
    car.step(dt, { gas: true, left: phase < 50, right: phase >= 100 && phase < 150 });
    if (samples.has(i)) {
      const [speed, x] = samples.get(i);
      close(car.speed, speed);
      close(car.x, x);
    }
    if (i < 993) assert.ok(car.speed * 3.6 < 200);
    assert.ok(car.speed <= 325 / 3.6);
    if (car.speed === 325 / 3.6) reached ??= i;
    if (reached) assert.equal(car.speed, 325 / 3.6);
  }
  assert.equal(handling.topSpeedKmh, 325);
  assert.ok(reached);
  t.diagnostic('0–200 in ' + 993 * dt + ' s, 0–325 in ' + (reached * dt).toFixed(3) + ' s');
  car.step(dt, { gas: true, brake: true });
  assert.ok(car.speed < 325 / 3.6);
});

test('FOV follows the speed curve while wind and audio preserve their 200 km/h response', () => {
  const car = rollingDrive();
  const chase = new Chase(camera, wind);
  chase.setFovOffset(5);
  // Capture Web Audio targets without a browser or an audio device.
  const param = () => ({ setTargetAtTime(value) { this.value = value; } });
  const audio = Object.assign(Object.create(DriveSound.prototype), {
    tune: sound, ctx: { currentTime: 0 }, gear: 0, shiftRemaining: 0,
    note: { frequency: param() }, rumble: { frequency: param() },
    tone: { frequency: param() }, lowpass: { frequency: param() },
    engine: { gain: param() }, air: { gain: param() }, windBass: { gain: param() },
  });
  let fov = 0, gain = 0, rpm = 0, cutoff = 0;
  for (const kmh of [200, 285, 300, 310, 320, 325]) {
    car.speed = kmh / 3.6;
    chase.update(20, car);
    audio.update(dt, car);
    assert.ok(chase.dynamicFov > fov && audio.air.gain.value > gain);
    fov = chase.dynamicFov;
    gain = audio.air.gain.value;
    assert.ok(audio.lowpass.frequency.value > cutoff);
    cutoff = audio.lowpass.frequency.value;
    close(chase.camera.fov, fov + 5);
    if (kmh === 200) {
      close(fov, 55 + 33 * (200 / 325) ** 2.2);
      close(gain, 0.2947002297134936);
      close(audio.note.frequency.value * 60, 6400);
    } else {
      assert.ok(audio.note.frequency.value * 60 > rpm);
      rpm = audio.note.frequency.value * 60;
    }
  }
  close(fov, camera.fovAtSpeed);
  close(chase.windStrength, 1);
  close(gain, sound.windLevel);
  close(audio.lowpass.frequency.value, sound.windTopHz);
  assert.ok(rpm < sound.redlineRpm);
  close(audio.windBass.gain.value, 0);
  audio.update(dt, car, 1);
  close(audio.windBass.gain.value, sound.windBassLevel);
  close(audio.air.gain.value, gain * (1 + sound.windBoost));
  close(audio.lowpass.frequency.value, cutoff + sound.windExtraHz);
  close(audio.note.frequency.value * 60, rpm);
});
