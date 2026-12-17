import { Drive } from './drive.js';
import { handling, startSpeedKmh, traffic, rules } from './config.js';
import { lateralLimit, laneCenters, startLane } from './highway.js';
import { between } from './sections.js';

export const sampleHz = 40;
const sign = x => x < 0 ? -1 : 1;

export function rollingDrive() {
  const drive = new Drive(handling, lateralLimit);
  drive.x = laneCenters[startLane];
  drive.speed = startSpeedKmh / 3.6;
  return drive;
}

// Simulate every branch independently with continuous key holds. Only
// position targets are shared. No snapping to waypoints or resets mid-turn.
class Route {
  constructor(player, at) {
    this.drive = Object.assign(new Drive(handling, lateralLimit), player);
    this.at = at;
    this.points = [];
    this.brakeTo = 0;
  }

  hold(target, until) {
    const d = this.drive;
    let dir = sign(target - d.x);
    while (this.points.length < Math.round(until * sampleHz)) {
      if (d.speed * 3.6 <= this.brakeTo) this.brakeTo = 0;
      if (dir * (target - d.x) < 0.85) dir = 0;
      const input = { gas: true, left: dir < 0, right: dir > 0, brake: this.brakeTo > 0 };
      const before = d.distance;
      for (let j = 0; j < 3; j++) d.step(1 / 120, input);
      this.at += d.distance - before - traffic.cruiseKmh / 3.6 / sampleHz;
      const w = rules.playerWidth / 2 + rules.playerLength / 2 * Math.abs(Math.sin(d.yaw));
      this.points.push({ at: this.at, x: d.x, w, input, target });
    }
  }
}

export function fork(random, player, start, profile, lead, duration) {
  const { routes, brakeEvery, approachKmh } = profile;
  const spread = between(profile.spread, random);
  const side = -sign(player.x);
  const merge = side * between(profile.merge, random);
  const center = routes === 3 || lead ? 0 : Math.max(-1, Math.min(1,
    (player.x + merge) / 2 + (random() - 0.5) * 0.55));
  const targets = Array.from({ length: routes }, (_, i) =>
    center + spread * (2 * i / (routes - 1) - 1));
  const speed = traffic.cruiseKmh + approachKmh + random() * traffic.speedVariationKmh;
  const half = duration * (0.47 + random() * 0.06);
  const paths = targets.map(target => {
    const path = new Route(player, start);
    path.hold(0, lead);
    if (brakeEvery) path.brakeTo = speed;
    path.hold(path.drive.x, lead + (brakeEvery ? 0.1 : 0));
    path.hold(target, lead + half);
    if (brakeEvery && brakeEvery < duration * 0.75) path.brakeTo = speed;
    path.hold(merge, lead + duration);
    return path;
  });
  const route = paths[0];
  return { start, end: route.at, paths, profile, seconds: route.points.length / sampleHz,
    split: Math.round((lead + half) * sampleHz), center,
    pattern: routes === 3 ? 'stairs' : spread > 5 ? 'jump' : 'zigzag' };
}
