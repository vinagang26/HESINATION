import assert from 'node:assert/strict';
import test from 'node:test';
import { handling, startSpeedKmh } from '../src/config.js';
import { rollingDrive } from '../src/path.js';

const dt = 1 / 120;
const { redlineKmh, upshift, downshift, idleRpm } = handling.gearbox;

for (const manual of [false, true]) {
  test(`${manual ? 'Manual' : 'Auto'} braking from a rolling start through standstill`, () => {
    const drive = rollingDrive();
    assert.equal(drive.speed * 3.6, startSpeedKmh);
    assert.equal(drive.gear, 5);
    let saw64 = false;
    for (let i = 0; i < 600; i++) {
      drive.step(dt, { brake: true }, { manual });
      const kmh = drive.speed * 3.6;
      if (Math.round(kmh) === 64) {
        saw64 = true;
        assert.equal(drive.gear, manual ? 5 : 2);
      }
      const brakingGear = 1 + redlineKmh.slice(0, 4).filter(limit => kmh >= limit * downshift).length;
      assert.equal(drive.gear, manual ? 5 : brakingGear);
    }
    assert.ok(saw64);
    assert.equal(drive.speed, 0);
    assert.equal(drive.gear, manual ? 5 : 1);
    assert.equal(drive.rpm, idleRpm);
  });
}

test('Auto retains either gear inside each hysteresis band', () => {
  const drive = rollingDrive();
  for (let gear = 1; gear < redlineKmh.length; gear++) {
    const lower = redlineKmh[gear - 1];
    const middle = lower * (upshift + downshift) / 2;
    drive.gear = gear;
    for (const [kmh, expected] of [
      [middle, gear], [lower * upshift + 0.01, gear + 1],
      [middle, gear + 1], [lower * downshift - 0.01, gear],
    ]) {
      drive.speed = kmh / 3.6;
      drive.selectAutoGear();
      assert.equal(drive.gear, expected);
    }
  }
});

test('Manual holds a selected lower gear at rest until switching to Auto', () => {
  const drive = rollingDrive();
  for (let i = 0; i < 600; i++) {
    if (i === 120) drive.shift(-1);
    drive.step(dt, { brake: true }, { manual: true });
  }
  assert.equal(drive.speed, 0);
  assert.equal(drive.gear, 4);
  drive.step(dt, { brake: true }, { manual: false });
  assert.equal(drive.gear, 1);
});
