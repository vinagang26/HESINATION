import { rules } from '../config.js';
import { lateralImpact, separation } from '../collision.js';
import { copLength, copWidth } from './patrol.js';

const playerBody = {
  get width() { return rules.playerWidth; },
  get length() { return rules.playerLength; },
};

// Express the two rectangles in the other body's frame. Use full visible
// bodies for settling contact so even a shallow scrape has a finite end.
export function clearance(car, other, dx, dz, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return separation(car.yaw - yaw, other, dx * c - dz * s, dx * s + dz * c, false, copWidth, copLength);
}

// Resolve on the entry side, even when the next sample is already past a
// corner. A pure longitudinal constraint must never kick a car sideways.
function settle(unit, before, player, other, cars, dt, first) {
  const car = unit.drive;
  const rival = other === player;
  const type = rival ? playerBody : other.type;
  const dx = other.x - car.x;
  const dz = player.distance - car.distance + (rival ? 0 : other.ahead);
  if (Math.abs(dz) > type.length / 2 + 4 || Math.abs(dx) > type.width / 2 + 3) return;
  const yaw = rival ? player.yaw : 0;
  const now = clearance(car, type, dx, dz, yaw);
  if (now.gap >= -1e-8) return;
  const oldX = (rival ? unit.previous.x : other.x) - before.x;
  const oldZ = (rival ? unit.previous.distance : player.distance + other.ahead - other.speed * dt) - before.distance;
  const prev = clearance(before, type, oldX, oldZ, rival ? unit.previous.yaw : 0);
  const side = lateralImpact(prev, now, car.yaw - yaw);
  const sign = Math.sign(side ? dx : dz) || 1;
  const gap = n => clearance(car, type, dx + (side ? sign * n : 0), dz + (side ? 0 : sign * n), yaw).gap;
  let lo = 0, hi = -now.gap + 1e-6;
  while (hi < 16 && gap(hi) < 0) hi *= 2;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) < 0) lo = mid;
    else hi = mid;
  }
  if (side) {
    // Stop inward lateral motion. Do not transfer it as a free shove.
    const inward = Math.max(0, sign * car.lateralSpeed);
    const opposing = rival ? Math.max(0, -sign * player.lateralSpeed) : 0;
    const share = opposing / (opposing + inward || 1);
    const take = Math.min(player.limit - sign * player.x, Math.max(hi * share, hi - car.limit - sign * car.x));
    car.x = Math.max(-car.limit, Math.min(car.limit, car.x - sign * (hi - (rival ? take : 0))));
    car.lateralSpeed -= sign * inward;
    if (rival) {
      player.x = Math.max(-player.limit, Math.min(player.limit, player.x + sign * take));
      player.lateralSpeed += sign * opposing;
    }
  } else if (sign > 0) {
    car.distance -= hi;
    car.speed = Math.min(car.speed, other.speed);
  } else if (rival) {
    player.distance -= hi;
    player.speed = Math.min(player.speed, car.speed);
    for (const npc of cars) npc.ahead += hi;
  } else {
    // A following civilian yields instead of launching the cruiser forward.
    other.at -= hi;
    other.ahead -= hi;
    other.speed = Math.max(0, other.speed - hi / dt);
  }
  if (first) {
    car.speed = Math.max(0, car.speed - (side ? 0.9 : 0.35));
    if (rival) player.speed = Math.max(0, player.speed - 0.35);
    unit.stats[rival ? 'playerContacts' : 'trafficContacts']++;
  }
  return true;
}

export function resolveContacts(unit, before, player, cars, dt) {
  const car = unit.drive;
  for (const other of unit.touching) {
    const rival = other === player;
    if ((!rival && !cars.includes(other)) || clearance(car, rival ? playerBody : other.type,
      other.x - car.x, player.distance - car.distance + (rival ? 0 : other.ahead),
      rival ? player.yaw : 0).gap > 0.5) unit.touching.delete(other);
  }
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    const z = player.distance - car.distance;
    for (let i = -1; i < cars.length; i++) {
      const other = i < 0 ? player : cars[i];
      if (i >= 0 && other.ahead + z > 14) break;
      if (i >= 0 && other.ahead + z < -14) continue;
      if (settle(unit, before, player, other, cars, dt, !unit.touching.has(other))) {
        unit.touching.add(other);
        changed = true;
      }
    }
    if (!changed) break;
  }
}

export function clearCorridor(car, player, cars) {
  const z = player.distance - car.distance;
  if (Math.abs(car.x - player.x) >= (copWidth + rules.playerWidth) / 2) return false;
  if (clearance(car, playerBody, player.x - car.x, z, player.yaw).gap < -1e-7) return false;
  const left = Math.min(car.x - copWidth / 2, player.x - rules.playerWidth / 2);
  const right = Math.max(car.x + copWidth / 2, player.x + rules.playerWidth / 2);
  for (const { ahead, type, x } of cars) {
    if (ahead + z < -14) continue;
    if (ahead > 14) break;
    if (clearance(car, type, x - car.x, ahead + z).gap < -1e-7) return false;
    if (ahead + type.length / 2 >= -z + copLength / 2 && ahead - type.length / 2 <= -rules.playerLength / 2 &&
        x + type.width / 2 >= left && x - type.width / 2 <= right) return false;
  }
  return true;
}
