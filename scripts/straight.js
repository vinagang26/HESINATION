// Reproduce straight-line near-miss farming with the live physics and collisions.
import { handling, traffic } from '../src/config.js';
import { laneCenters, laneWidth, lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { approachMetres, Traffic } from '../src/traffic.js';

const seeds = Number(process.env.TRAFFIC_SEEDS ?? 128);
const limit = 60;
const hz = 120;
const lines = [-lateralLimit, ...laneCenters.slice(1).map(x => x - laneWidth / 2), lateralLimit];

function race(seed, section, x) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const drive = rollingDrive();
  drive.speed = handling.topSpeedKmh / 3.6;
  drive.throttle = 1;
  drive.x = x;
  const run = new Traffic(random, section, drive);
  let ticks = 0;
  while (!run.hit && ticks < limit * hz) {
    const before = drive.distance;
    drive.step(1 / hz, { gas: true });
    run.step(1 / hz, drive, drive.distance - before);
    ticks++;
  }
  return { seconds: ticks / hz, survived: !run.hit, score: run.score };
}

console.log(`${seeds} seeds, ${handling.topSpeedKmh} km/h, ${limit}s cap, including the approach`);
console.log('section x(m) min(s) median(s) max(s) survivors meanScore');
for (const section of traffic.order) {
  const approach = approachMetres(handling.topSpeedKmh, traffic.sections[section]);
  console.log(section, 'approach', approach.toFixed(1), 'm');
  for (const x of lines) {
    const runs = Array.from({ length: seeds }, (_, i) => race(i + 1, section, x));
    const times = runs.map(r => r.seconds).sort((a, b) => a - b);
    const median = (times[Math.floor(seeds / 2)] + times[Math.ceil(seeds / 2) - 1]) / 2;
    console.log(section, x.toFixed(3), times[0].toFixed(3), median.toFixed(3),
      times.at(-1).toFixed(3), runs.filter(r => r.survived).length,
      Math.round(runs.reduce((sum, r) => sum + r.score, 0) / seeds));
  }
}
