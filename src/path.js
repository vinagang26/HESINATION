import { Drive } from './drive.js';
import { handling, startSpeedKmh, traffic, rules } from './config.js';
import { lateralLimit, laneCenters, startLane } from './highway.js';

const dt = 1 / 120;
const sign = x => x < 0 ? -1 : 1;

// A second Drive runs ahead in the frame of the NPCs. Every sample records
// the actual input for three physics ticks, so the line can be replayed.
export class Path {
  constructor(random, origin, player) {
    this.random = random;
    this.drive = new Drive(handling, lateralLimit);
    this.drive.x = laneCenters[startLane];
    this.drive.speed = startSpeedKmh / 3.6;
    if (player) Object.assign(this.drive, player);
    this.at = origin;
    this.points = [];
    this.pattern = 'jump';
    this.started = false;
    this.floor = 0;
    this.braking = false;

    const side = random() < 0.5 ? -1 : 1;
    this.turn(side * this.edge());
    while (this.at < origin + traffic.firstMetres + 5) this.hold(0, 0.1);
  }

  edge() { return 3.9 + this.random() * 1.6; }

  hold(direction, seconds) {
    const d = this.drive;
    for (let i = 0; i < Math.round(seconds * 40); i++) {
      if (d.speed * 3.6 <= this.floor) this.braking = false;
      const input = { gas: true, left: direction < 0, right: direction > 0, brake: this.braking };
      const before = d.distance;
      for (let j = 0; j < 3; j++) d.step(dt, input);
      this.at += d.distance - before - traffic.cruiseKmh / 3.6 / 40;
      const w = rules.playerWidth / 2 + rules.playerLength / 2 * Math.abs(Math.sin(d.yaw));
      this.points.push({ at: this.at, x: d.x, w, pattern: this.pattern, input });
    }
  }

  turn(target, release = 0.38) {
    const dir = sign(target - this.drive.x);
    // Leave room for the steering to unwind after releasing A/D.
    while (dir * (target - this.drive.x) > 0.86) this.hold(dir, 1 / 40);
    this.hold(0, release);
  }

  extend() {
    const { stairs, zigzag, jump } = traffic.patternWeights;
    const roll = this.random() * (stairs + zigzag + jump);
    // Open with an uninterrupted throw so the rolling start needs a lift too.
    if (this.started && roll < stairs) this.pattern = 'stairs';
    else this.pattern = roll < stairs + zigzag ? 'zigzag' : 'jump';
    const side = sign(this.drive.x);
    const target = -side * this.edge();
    const begin = this.points.length;
    // Start braking just before turning. Keep enough closing speed that
    // NPCs never have to slow down to accommodate the reference drive.
    this.floor = traffic.cruiseKmh + (this.started ? 29 : 26) + this.random() * 5;
    this.started = true;
    this.braking = true;
    this.hold(0, 0.22);
    // Offset the two inside corners for the nose and tail of the car.
    const enter = { at: this.at - 2.7, side: -side };
    if (this.pattern === 'stairs') this.turn(this.random() * 1.6 - 0.8, 0.19);
    this.turn(target);
    const exit = { at: this.at + 1.5, side };
    const end = this.at + 9;

    if (this.pattern === 'zigzag') {
      this.hold(0, 0.34);
      this.turn(target + side * (2.3 + this.random() * 1.2));
      this.turn(-side * this.edge());
    }
    // Vary the recovery, keeping the next braking point within the budget.
    const elapsed = (this.points.length - begin) / 40;
    const budget = traffic.maxFlatOutSeconds * (0.70 + 0.23 * this.random());
    const recovery = this.pattern === 'zigzag' ? 0 : 1.35;
    this.hold(0, Math.max(recovery, budget - elapsed));
    return { enter, exit, end };
  }
}
