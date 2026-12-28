import { Drive } from './drive.js';
import { camera, flowKmh, handling, startSpeedKmh, traffic, rules } from './config.js';
import { lateralLimit, laneCenters, laneWidth, startLane } from './highway.js';
import { between } from './sections.js';

export const sampleHz = 40;
const sign = x => x < 0 ? -1 : 1;
const travel = (a, b) => Math.abs(b - a) / 5 + 0.54;

export function rollingDrive() {
  const drive = new Drive(handling, lateralLimit);
  drive.x = laneCenters[startLane];
  drive.speed = startSpeedKmh / 3.6;
  drive.selectAutoGear();
  return drive;
}

// Release early enough for the actual lateral velocity and residual steering.
// This is a driver for planning and replay only. The player's inputs are untouched.
export function steering(drive, target) {
  const drift = 0.1 * drive.lateralSpeed + 0.25 * drive.turn;
  const miss = target - drive.x - drift;
  return Math.abs(miss) < 0.085 ? 0 : Math.sign(miss);
}

export function brakeTravel(kmh, target, flow, reaction = 0) {
  const d = rollingDrive();
  d.speed = kmh / 3.6;
  d.throttle = 1;
  let ticks = 0;
  while (ticks < reaction * 120 || d.speed * 3.6 > target + 1e-8) {
    const brake = ticks >= reaction * 120;
    d.step(1 / 120, { gas: !brake, brake });
    if (++ticks > 30 * 120) throw Error('Check braking configuration');
  }
  return { seconds: ticks / 120, metres: d.distance, closing: d.distance - flow * ticks / 120 };
}

class Route {
  constructor(player, at, flow) {
    this.flow = flow;
    this.drive = Object.assign(new Drive(handling, lateralLimit), player);
    this.at = at;
    this.chaseX = player.x;
    this.points = [];
  }

  get seconds() { return this.points.length / sampleHz; }

  hold(target, until, pedal = 'gas', end = Infinity) {
    const d = this.drive;
    while (this.at < end && this.points.length < Math.round(until * sampleHz)) {
      const dir = steering(d, target);
      const input = { gas: pedal === 'gas', left: dir < 0, right: dir > 0, brake: pedal === 'brake' };
      const before = d.distance;
      for (let j = 0; j < 3; j++) {
        d.step(1 / 120, input);
        this.chaseX = d.x + (this.chaseX - d.x) * Math.exp(-1 / (120 * camera.followTime));
      }
      this.at += d.distance - before - this.flow / sampleHz;
      const w = rules.playerWidth / 2 + rules.playerLength / 2 * Math.abs(Math.sin(d.yaw));
      this.points.push({ at: this.at, x: d.x, chaseX: this.chaseX, w, input, target,
        speed: d.speed, lateral: d.lateralSpeed });
    }
  }
}

// The first opening sweeps the driver to the outside. A second, offset
// group blocks that side. Derive the approach from usable longitudinal
// space, the required lane change and the actual moving traffic speed.
function compression(random, route, lead, profile) {
  const side = sign(route.drive.x || random() - 0.5);
  const entry = side * between([4.01, 4.32], random);
  const exit = -side * between([4.02, 4.36], random);
  const spacing = between(profile.brakeSpacing, random);
  const usable = spacing - rules.playerLength - traffic.vehicles.suv.length - 3.6;
  const target = 3.6 * (route.flow + usable / travel(entry, exit));
  const reaction = traffic.reactionSeconds + traffic.brakeReserve;
  const warning = brakeTravel(handling.topSpeedKmh, target, route.flow, reaction);
  const span = (rules.playerLength + traffic.vehicles.suv.length) / 2;
  route.hold(entry, Math.max(lead, travel(route.drive.x, entry)));
  const reveal = route.points.length - 1;
  if (warning.closing + span + 3 + spacing > traffic.sightMetres) return;
  const first = route.at + warning.closing + span + 3;
  route.hold(entry, route.seconds + reaction);
  // A slower arrival can get closer before braking. Recompute the stopping
  // envelope as it accelerates, never assume it arrives at the limiter.
  while (route.seconds < 25 && first - route.at - span >
    brakeTravel(route.drive.speed * 3.6, target, route.flow).closing + 3) {
    route.hold(entry, route.seconds + 0.1);
  }
  const pedal = route.points.length;
  while (route.drive.speed * 3.6 > target && route.seconds < 30) {
    route.hold(entry, route.seconds + 1 / sampleHz, 'brake');
  }
  route.hold(entry, 32, 'gas', first + span + 1.8);
  route.hold(exit, 35, 'gas', first + spacing + span + traffic.joinBuffer + 4);
  if (route.at < first + spacing + span + traffic.joinBuffer || !route.points[pedal]?.input.brake) return;
  return { side, first, spacing, reveal, pedal, target, warning };
}

export function fork(random, player, start, profile, lead, duration, kind) {
  // A small convoy can have a common pace while the surrounding lanes
  // have different cruise speeds. Randomise its pace between encounters.
  const flow = (flowKmh(profile) + (kind === 'brake' || kind === 'required'
    ? (random() - 0.5) * traffic.speedVariationKmh : 0)) / 3.6;
  const route = new Route(player, start, flow);
  const paths = [route];
  let brake, thread;
  if (kind === 'brake') {
    brake = compression(random, route, lead, profile);
    if (!brake) return;
  } else {
    const side = sign(player.x || random() - 0.5);
    const merge = (random() < 0.65 ? -side : side) * laneWidth / 2;
    const required = kind === 'required';
    const pair = required || kind === 'thread';
    const target = pair ? (required || random() < 0.34 ? 0 : laneWidth * (random() < 0.5 ? -1 : 1))
      : -side * (4.5 + random() * 1.75);
    const leave = lead + random() * Math.max(0, duration - travel(player.x, target) - travel(target, merge) - 0.6);
    const arrive = leave + travel(player.x, target) + (profile.name === 'mediumDense' ? 0.2 : 0);
    const cross = arrive + (pair ? 0.28 + random() * 0.35 : 0);
    const until = Math.max(lead + duration, cross + 0.48 + travel(target, merge));
    const lift = random() < profile.liftChance ? 0.35 + random() * 0.6 : 0;
    function approach(line, x) {
      line.hold(player.x, leave);
      if (lift) line.hold(x, leave + lift, 'lift');
      line.hold(x, cross);
    }
    approach(route, target);
    if (pair) {
      thread = { at: route.at, x: target, index: route.points.length - 1, required };
    }
    const depart = Math.max(cross + 0.48, until - travel(target, merge) - random() * 0.35);
    route.hold(target, depart);
    route.hold(merge, until);
    // A demonstrated bypass for optional pairs. Cross on the opposite
    // side of the nearest car, not on a second stripe inside the opening.
    if (!required) {
      const bypass = target === 0 ? side * 4.95 : -sign(target) * (2.6 + random() * 2.5);
      const alt = new Route(player, start, flow);
      approach(alt, bypass);
      alt.hold(bypass, cross + 0.44);
      alt.hold(merge, until);
      if (Math.abs(alt.drive.x - merge) < 0.16 &&
          Math.abs(alt.points[Math.round(cross * sampleHz) - 1].x - target) > 4.5) paths.push(alt);
    }
  }
  return { start, end: route.at, profile, flow, paths, fast: route, seconds: route.seconds,
    pattern: brake ? 'brake' : thread ? 'split' : 'sweep', brake, thread };
}
