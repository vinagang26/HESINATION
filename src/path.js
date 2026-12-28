import { Drive } from './drive.js';
import { camera, flowKmh, handling, startSpeedKmh, traffic, rules } from './config.js';
import { lateralLimit, laneCenters, laneWidth, startLane } from './highway.js';

export const sampleHz = 40;
const sign = x => x < 0 ? -1 : 1;
const travel = (a, b) => Math.abs(b - a) / 5 + 0.36;

export function rollingDrive() {
  const drive = new Drive(handling, lateralLimit);
  drive.x = laneCenters[startLane];
  drive.speed = startSpeedKmh / 3.6;
  drive.selectAutoGear();
  return drive;
}

// Simulate every branch independently with continuous key holds. Only
// position targets are shared. No snapping to waypoints or resets mid-turn.
class Route {
  constructor(player, at, profile) {
    this.flow = flowKmh(profile) / 3.6;
    this.drive = Object.assign(new Drive(handling, lateralLimit), player);
    this.at = at;
    this.chaseX = player.x;
    this.points = [];
    this.brakeTo = 0;
    this.brakes = [];
  }

  hold(target, until, end = Infinity) {
    const d = this.drive;
    let dir = sign(target - d.x);
    while (this.at < end && this.points.length < Math.round(until * sampleHz)) {
      if (this.points.length === this.brakes[0]) {
        this.brakes.shift();
        this.brakeTo = this.speed;
      }
      if (d.speed * 3.6 <= this.brakeTo) this.brakeTo = 0;
      if (dir * (target - d.x) < 0.85) dir = 0;
      const input = { gas: true, left: dir < 0, right: dir > 0, brake: this.brakeTo > 0 };
      const before = d.distance;
      for (let j = 0; j < 3; j++) {
        d.step(1 / 120, input);
        this.chaseX = d.x + (this.chaseX - d.x) * Math.exp(-1 / (120 * camera.followTime));
      }
      this.at += d.distance - before - this.flow / sampleHz;
      const w = rules.playerWidth / 2 + rules.playerLength / 2 * Math.abs(Math.sin(d.yaw));
      this.points.push({ at: this.at, x: d.x, chaseX: this.chaseX, w, input, target });
    }
  }
}

// A driver who skips the braking cues reaches each junction sooner. Reserve
// one continuous steering line for that case as well. Carry its actual exit
// state and distance across forks, even when it outruns the guided routes.
function fullThrottle(random, player, previous, plan, entry, merge, lead) {
  const path = new Route(previous?.drive ?? player, previous?.at ?? plan.start, plan.profile);
  const until = plan.seconds + 1;
  if (plan.profile.routes === 3) {
    // Keep the relaxed middle route, but vary where the fast line crosses.
    // Sometimes approach the outside divider before cutting back through
    // the middle. The other three lines retain their full cruising margins.
    const middle = plan.paths[1].points;
    const turn = middle.findIndex(p => p.target === merge);
    const jitter = Math.round((random() - 0.5) * traffic.easyTimingSpread * sampleHz);
    const crossing = middle[Math.max(0, Math.min(middle.length - 1, turn + jitter))].at;
    path.hold(entry, lead + random() * traffic.easyTimingSpread, crossing);
    const bend = random() < traffic.easyBendShare
      ? Math.sign(entry) * (traffic.easyBendMetres + random() * traffic.easyBendVariation) : 0;
    path.hold(entry + bend, until, crossing);
  } else {
    path.hold(entry, lead);
    const x = path.drive.x;
    const closing = (handling.topSpeedKmh - flowKmh(plan.profile)) / 3.6;
    const slack = (plan.end - path.at) / closing - travel(x, merge);
    // Limit the wait at the rail so the next edge blocker still fits.
    const wait = Math.abs(x) > laneWidth ? Math.min(slack, 0.6) : slack;
    path.hold(x, lead + random() * Math.max(0, wait));
  }
  path.hold(merge, until, plan.end);
  return path.at >= plan.end && Math.abs(path.drive.x - merge) < 0.3 ? path : null;
}

// Pick separate waypoints across the pavement. The only shared position is
// the next junction. Either route can lead to any choice beyond it.
const edge = lateralLimit - 0.93;
const across = random => (2 * random() - 1) * edge;
const outside = random => (random() < 0.5 ? -1 : 1) * (edge - random() * 1.65);

function waypoints(random, profile) {
  // Bias some waypoints outwards to counter the extra time needed to
  // cross the road, which otherwise favours short moves in the middle.
  const gap = 4.6 + 2 * profile.margin;
  for (let i = 0; i < 24; i++) {
    const a = outside(random), b = random() < 0.54 ? outside(random) : across(random);
    if (Math.abs(a - b) > gap) return [Math.min(a, b), Math.max(a, b)];
  }
  return [-edge + random() * 2, edge - random() * 2];
}

export function fork(random, player, start, profile, lead, duration, previousFast) {
  // Start and rejoin near lane centres. A route parked on the paint
  // through a junction would prevent a blocker on either side of it.
  const inner = laneWidth / 2;
  const side = sign(player.x);
  // A short steering tap inside the release distance won't move the car.
  // On a fresh approach, aim across if we would stop short of the lane.
  const error = Math.abs(Math.abs(player.x) - inner);
  const cross = lead > 0 && error < 1.15 && error > 0.25;
  const entry = (cross ? -side : side) * inner;
  const stairs = profile.routes === 3;
  const targets = stairs ? [-edge + random() * 0.65, entry, edge - random() * 0.65]
    : waypoints(random, profile);
  // At full closing speed a short fork may only allow one lane change.
  const outsideStart = !lead && Math.abs(player.x) > laneWidth;
  const merge = stairs ? -entry : outsideStart ? entry
    : random() < 0.7 ? -entry : sign(entry) * (edge - 0.4);
  const speed = flowKmh(profile) + profile.approachKmh + random() * traffic.speedVariationKmh;
  const paths = [];
  for (const target of targets) {
    const path = new Route(player, start, profile);
    path.hold(entry, lead);
    path.speed = speed;
    if (profile.brakeEvery) {
      path.brakes.push(path.points.length);
      if (profile.brakeEvery * 1.5 < profile.forkSeconds) {
        path.brakes.push(Math.round((lead + duration * 0.5) * sampleHz));
      }
    }
    const x = path.drive.x;
    if (stairs) {
      // Stagger the outside turns around the middle crossing. This leaves
      // room to plug each line while three routes pass at full throttle.
      const leave = lead + (duration - travel(entry, merge)) / 2;
      path.hold(x, lead + random() * 0.35);
      if (target === entry) {
        path.hold(entry, leave);
      } else if (sign(target) === sign(entry)) {
        path.hold(entry, leave - 0.4 - random() * 0.6);
        path.hold(target, lead + duration - travel(target, merge));
      } else {
        path.hold(target, leave + 0.4 + random() * 0.6);
      }
    } else {
      // Budget time to unwind at both ends and take a dogleg when it fits.
      const slack = duration - travel(x, target) - travel(target, merge);
      if (slack < 0.06) return null;
      const delay = random() * Math.min(0.85, slack * 0.5);
      const departure = lead + delay;
      const turn = departure + travel(x, target) + (slack - delay) * (0.24 + random() * 0.7);
      path.hold(x, departure);
      const bend = random() < 0.6 ? outside(random) : across(random);
      if (travel(x, bend) + travel(bend, target) < turn - departure - 0.15) {
        path.hold(bend, departure + travel(x, bend));
      }
      path.hold(target, turn);
    }
    path.hold(merge, lead + duration);
    if (Math.abs(path.drive.x - merge) > 0.23) return null;
    // Opposite doglegs can put the two cars on the same line at different
    // times despite distant waypoints. Require an actual split before merge.
    const left = paths.at(-1);
    if (left && !path.points.some((p, i) => p.x - left.points[i].x > rules.playerWidth)) return null;
    paths.push(path);
  }
  // Steering reduces forward travel slightly. Use the average so neither
  // side accumulates all of the longitudinal error over successive joins.
  const end = paths.reduce((sum, p) => sum + p.at, 0) / paths.length;
  const plan = { start, end, paths, profile, seconds: paths[0].points.length / sampleHz,
    pattern: targets.length === 3 ? 'stairs' : targets[1] - targets[0] > 8 ? 'jump' : 'zigzag' };
  plan.fast = fullThrottle(random, player, previousFast, plan, entry, merge, lead);
  return plan.fast ? plan : null;
}
