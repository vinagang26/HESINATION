import test from 'node:test';
import assert from 'node:assert/strict';
import { police, traffic } from '../src/config.js';
import { rollingDrive } from '../src/path.js';
import { patrol, bumperSpan } from '../src/police/patrol.js';
import { clearance, resolveContacts } from '../src/police/contact.js';
import { reflex } from '../src/police/control.js';

const dt = 1 / 120;
function fixture() {
  const player = rollingDrive(), drive = patrol(player, police.patrol, police.levels[1]);
  const unit = { drive, previous: { ...player }, touching: new Set(), stats: { playerContacts: 0, trafficContacts: 0 } };
  return { player, drive, unit };
}

test('reflex interrupts an unsafe turn and brakes for a suddenly exposed truck', () => {
  const { drive } = fixture();
  const truck = { ...traffic.vehicles.box, x: drive.x, distance: drive.distance + 13, speed: 22 };
  assert.ok(reflex(drive, [truck], 0).emergency);
  truck.distance = drive.distance;
  truck.x += 2.3;
  drive.lateralSpeed = 3;
  assert.equal(reflex(drive, [truck], 1).direction, -1);
});

test('a closing patrol cannot cross a moving truck or stack impact impulses', () => {
  const { unit, player, drive } = fixture();
  const car = { type: traffic.vehicles.container, x: drive.x, ahead: drive.distance + 13, speed: 25 };
  for (let i = 0; i < 360; i++) {
    const before = { ...drive };
    unit.previous = { ...player };
    player.step(dt, { gas: true });
    car.ahead += car.speed * dt - (player.distance - unit.previous.distance);
    drive.step(dt, { gas: true });
    resolveContacts(unit, before, player, [car], dt);
    assert.ok(player.distance + car.ahead - drive.distance >= 11.5 - 1e-7);
  }
  assert.equal(unit.stats.trafficContacts, 1);
  assert.ok(drive.speed <= 25.001 && drive.speed > 24.5);
});

test('both rear contact directions constrain the follower without accelerating the leader', () => {
  for (const sign of [-1, 1]) {
    const { unit, player, drive } = fixture();
    drive.distance = -sign * (bumperSpan() + 0.01);
    const follower = sign > 0 ? drive : player;
    const leader = sign > 0 ? player : drive;
    follower.speed = 80;
    const before = { ...drive };
    player.step(dt, {});
    drive.step(dt, {});
    const speed = leader.speed;
    resolveContacts(unit, before, player, [], dt);
    assert.ok(leader.distance - follower.distance >= bumperSpan() - 1e-8);
    assert.ok(leader.speed <= speed && follower.speed <= speed);
    assert.equal(unit.stats.playerContacts, 1);
  }
});

test('a glancing blow between yawed vehicles settles without a lateral launch', () => {
  const { unit, player, drive } = fixture();
  drive.distance = 0;
  drive.x -= 2.02;
  drive.lateralSpeed = 3;
  const before = { ...drive };
  drive.step(dt, { right: true });
  player.step(dt, { left: true });
  resolveContacts(unit, before, player, [], dt);
  assert.equal(unit.stats.playerContacts, 1);
  assert.equal(drive.lateralSpeed, 0);
  assert.ok(clearance(drive, { width: 2.02, length: 4.6 }, player.x - drive.x,
    player.distance - drive.distance, player.yaw).gap >= -1e-7);
});
