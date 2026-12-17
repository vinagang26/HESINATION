import { Drive } from './drive.js';
import { handling, startSpeedKmh, traffic, rules } from './config.js';
import { lateralLimit, laneCenters, startLane } from './highway.js';

export const sampleHz = 40;
const sign = x => x < 0 ? -1 : 1;
const travel = (a, b) => Math.abs(b - a) / 5 + 0.36;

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
    this.brakes = [];
  }

  hold(target, until) {
    const d = this.drive;
    let dir = sign(target - d.x);
    while (this.points.length < Math.round(until * sampleHz)) {
      if (this.points.length === this.brakes[0]) {
        this.brakes.shift();
        this.brakeTo = this.speed;
      }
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

// Pick separate waypoints across the pavement. The only shared position is
// the next junction. Either route can lead to any choice beyond it.
const edge = lateralLimit - 0.93;
const across = random => (2 * random() - 1) * edge;
const outside = random => (random() < 0.5 ? -1 : 1) * (edge - random() * 1.65);

function waypoints(random, profile) {
  if (profile.routes === 3) {
    const middle = (random() < 0.5 ? -1 : 1) * (1.55 + random() * 0.5);
    return [-edge + random() * 0.65, middle, edge - random() * 0.65];
  }
  // Bias some waypoints outwards to counter the extra time needed to
  // cross the road, which otherwise favours short moves in the middle.
  const gap = 4.6 + 2 * profile.margin;
  for (let i = 0; i < 24; i++) {
    const a = outside(random), b = random() < 0.54 ? outside(random) : across(random);
    if (Math.abs(a - b) > gap) return [Math.min(a, b), Math.max(a, b)];
  }
  return [-edge + random() * 2, edge - random() * 2];
}

export function fork(random, player, start, profile, lead, duration) {
  const targets = waypoints(random, profile);
  const merge = random() < 0.83 ? outside(random) : across(random);
  const speed = traffic.cruiseKmh + profile.approachKmh + random() * traffic.speedVariationKmh;
  const paths = [];
  for (const target of targets) {
    const path = new Route(player, start);
    path.hold(0, lead);
    path.speed = speed;
    if (profile.brakeEvery) {
      path.brakes.push(path.points.length);
      if (profile.brakeEvery * 1.5 < profile.forkSeconds) {
        path.brakes.push(Math.round((lead + duration * 0.5) * sampleHz));
      }
    }
    // Budget time to unwind at both ends. Stagger departures and let a
    // branch take a dogleg when there is time for an extra steering hold.
    const x = path.drive.x;
    const slack = duration - travel(x, target) - travel(target, merge);
    if (slack < 0.06) return null;
    const delay = random() * Math.min(0.85, slack * 0.5);
    const departure = lead + delay;
    const turn = departure + travel(x, target) + (slack - delay) * (0.24 + random() * 0.7);
    path.hold(x, departure);
    if (targets.length === 3 && target === targets[1]) {
      // Leave a window on each side of the midpoint for an inner-lane
      // divider. The middle route threads between them at full throttle.
      const cross = lead + (duration - travel(-target, target)) / 2;
      path.hold(-target, cross);
    } else {
      const bend = random() < 0.6 ? outside(random) : across(random);
      if (travel(x, bend) + travel(bend, target) < turn - departure - 0.15) {
        path.hold(bend, departure + travel(x, bend));
      }
    }
    const returnAt = lead + duration - travel(target, merge);
    path.hold(target, targets.length === 3 ? returnAt : turn);
    path.hold(merge, lead + duration);
    if (Math.abs(path.drive.x - merge) > 0.23) return null;
    paths.push(path);
  }
  // Steering reduces forward travel slightly. Use the average so neither
  // side accumulates all of the longitudinal error over successive joins.
  const end = paths.reduce((sum, p) => sum + p.at, 0) / paths.length;
  return { start, end, paths, profile, seconds: paths[0].points.length / sampleHz,
    pattern: targets.length === 3 ? 'stairs' : targets[1] - targets[0] > 8 ? 'jump' : 'zigzag' };
}
