import { rules } from '../config.js';

// A glimpse of either rear corner or the roof is enough. Clip three sight
// lines against the full depth of closer vehicles, also in the mirrors.
function visible(eye, target, bodies) {
  const dz = target.distance - eye.distance;
  const depth = Math.abs(dz) - target.length / 2;
  if (depth < 1) return true;
  for (const part of [0, -0.45, 0.45]) {
    const slope = (target.x + part * target.width - eye.x) / depth;
    const rise = (target.height - 1.28) / depth;
    let clear = true;
    for (const body of bodies) {
      if (body === target) continue;
      const z = (body.distance - eye.distance) * Math.sign(dz);
      let start = Math.max(0, z - body.length / 2), end = Math.min(depth, z + body.length / 2);
      if (start >= end) continue;
      const x = body.x - eye.x;
      if (slope) {
        const a = x / slope, w = body.width / (2 * Math.abs(slope));
        start = Math.max(start, a - w);
        end = Math.min(end, a + w);
      } else if (Math.abs(x) > body.width / 2) continue;
      if (start <= end && 1.28 + rise * (rise < 0 ? end : start) <= body.height) {
        clear = false;
        break;
      }
    }
    if (clear) return true;
  }
  return false;
}

// Only this boundary samples the world. References are identity keys for
// tracking, never handed to the planner or stored in a driving instruction.
export function observe(eye, player, cars, range, rear) {
  const bodies = [], ids = [];
  const offset = player.distance - eye.distance;
  if (offset >= -rear && offset <= range) {
    bodies.push({ player: true, distance: player.distance, x: player.x, speed: player.speed,
      lateral: player.lateralSpeed, width: rules.playerWidth, length: rules.playerLength, height: 1.3 });
    ids.push('player');
  }
  for (const npc of cars) {
    const z = offset + npc.ahead;
    if (z < -rear - npc.type.length / 2) continue;
    if (z > range) break;
    const { width, length, height } = npc.type;
    bodies.push({ distance: player.distance + npc.ahead, x: npc.x, speed: npc.speed, width, length, height });
    ids.push(npc);
  }
  const seen = new Map();
  for (let i = 0; i < bodies.length; i++) {
    if (visible(eye, bodies[i], bodies)) seen.set(ids[i], bodies[i]);
  }
  return seen;
}

export class Perception {
  tracks = new Map();
  queue = [];
  next = 0;

  sample(time, eye, player, cars, skill, zone) {
    if (zone === 'suspended') {
      if (this.tracks.size || this.queue.length) {
        this.tracks.clear();
        this.queue.length = 0;
        this.next = time;
      }
      const nearSeen = observe(eye, player, cars, 52, 14);
      if (this.diagnostics) {
        this.lastSeen = [...nearSeen.keys()];
        this.lastPlayerVisible = nearSeen.has('player');
      }
      return { near: nearSeen.values() };
    }
    const full = time + 1e-8 >= this.next;
    const seen = observe(eye, player, cars, full ? 300 : 52, full ? 110 : 14);
    if (this.diagnostics) {
      this.lastSeen = [...seen.keys()];
      this.lastPlayerVisible = seen.has('player');
    }
    if (full) {
      this.next = time + (zone === 'distant' ? 2 : 1) / Math.max(1, skill.perceptionHz);
      for (const [key, value] of seen) {
        const last = this.tracks.get(key);
        if (value.player) {
          // A brief twitch, an impossible jump or rapidly reversing movement
          // is poor evidence of an intended lane change.
          const age = time - last?.time;
          const plausible = age > 0 && Math.abs(value.x - last.x) < age * 9 + 0.04;
          const consistent = plausible && last.lateral * value.lateral > 0 && Math.abs(value.lateral) > 0.8;
          value.confidence = consistent ? Math.min(1, last.confidence + age * 3) : 0;
        }
        this.tracks.set(key, { ...value, time });
      }
      for (const [key, v] of this.tracks) {
        if (time - v.time > skill.memorySeconds) this.tracks.delete(key);
      }
      this.queue.push({ ready: time + skill.reactionSeconds, tracks: [...this.tracks.values()] });
    }
    let snapshot;
    while (this.queue[0]?.ready <= time + 1e-8) snapshot = this.queue.shift();
    return { near: seen.values(), snapshot };
  }
}

export function project(tracks, time, limit, skill) {
  let player;
  const traffic = [];
  for (const v of tracks) {
    const age = time - v.time;
    if (age > skill.memorySeconds) continue;
    const distance = v.distance + age * v.speed;
    if (!v.player) {
      traffic.push({ ...v, distance, age });
      continue;
    }
    const confidence = v.confidence * Math.max(0, 1 - age / skill.memorySeconds);
    const lead = Math.min(age, 0.26) + 0.52 * confidence * skill.prediction;
    const aim = v.x + Math.max(-7, Math.min(7, v.lateral)) * lead;
    player = { ...v, distance, confidence, aim: Math.min(limit, Math.max(-limit, aim)) };
  }
  return { traffic, player };
}
