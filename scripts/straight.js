// Compare straight-line attempts with full-throttle blue-route replays.
import { handling, traffic } from '../src/config.js';
import { laneCenters, laneWidth, lateralLimit } from '../src/highway.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { approachMetres, Traffic } from '../src/traffic.js';

const seeds = Number(process.env.TRAFFIC_SEEDS ?? 128);
const limit = 60;
const hz = 120;
const lines = [-lateralLimit, ...laneCenters.slice(1).map(x => x - laneWidth / 2), lateralLimit];

function race(seed, section, { x, launch, perfect }) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const drive = rollingDrive();
  if (!launch) {
    drive.speed = handling.topSpeedKmh / 3.6;
    drive.throttle = 1;
  }
  if (x != null) drive.x = x;
  const run = new Traffic(random, section, drive);
  let ticks = 0, fork = run.forks[0], sample = 0, paints = 0;
  run.scoring.addEventListener('paint', () => paints++);
  while (!run.hit && ticks < limit * hz) {
    const before = drive.distance;
    let input = { gas: true };
    if (perfect) {
      if (sample === fork.fast.points.length) {
        fork = run.forks[run.forks.indexOf(fork) + 1];
        sample = 0;
      }
      input = fork.fast.points[sample].input;
      if ((ticks + 1) % (hz / sampleHz) === 0) sample++;
    }
    drive.step(1 / hz, input);
    run.step(1 / hz, drive, drive.distance - before);
    ticks++;
  }
  return { seconds: ticks / hz, survived: !run.hit, score: run.score, paints };
}

console.log(`${seeds} seeds, ${handling.topSpeedKmh} km/h, ${limit}s cap, including the approach`);
console.log('section x(m) min(s) median(s) max(s) survivors meanScore points/min');
for (const section of traffic.order) {
  const approach = approachMetres(handling.topSpeedKmh, traffic.sections[section]);
  console.log(section, 'approach', approach.toFixed(1), 'm');
  const all = [];
  for (const x of lines) {
    const runs = Array.from({ length: seeds }, (_, i) => race(i + 1, section, { x }));
    all.push(...runs);
    const times = runs.map(r => r.seconds).sort((a, b) => a - b);
    const median = (times[Math.floor(seeds / 2)] + times[Math.ceil(seeds / 2) - 1]) / 2;
    console.log(section, x.toFixed(3), times[0].toFixed(3), median.toFixed(3),
      times.at(-1).toFixed(3), runs.filter(r => r.survived).length,
      Math.round(runs.reduce((sum, r) => sum + r.score, 0) / seeds), rate(runs));
  }
  console.log(section, 'straight points/min', rate(all), 'paint contacts', all.reduce((n, r) => n + r.paints, 0));
  const launch = Array.from({ length: seeds }, (_, i) => race(i + 1, section, { launch: true }));
  console.log(section, 'normal launch straight points/min', rate(launch), 'survivors', launch.filter(r => r.survived).length);
  if (all.some(r => r.paints) || launch.some(r => r.score || r.paints)) {
    throw Error('Unexpected straight-line farming in ' + section);
  }
  const perfect = Array.from({ length: seeds }, (_, i) => race(i + 1, section, { perfect: true }));
  console.log(section, 'perfect points/min', rate(perfect), 'survivors', perfect.filter(r => r.survived).length);
  if (perfect.some(r => !r.survived || r.paints)) throw Error('Full-throttle route failed in ' + section);
}

function rate(runs) {
  return Math.round(60 * runs.reduce((sum, r) => sum + r.score, 0)
    / runs.reduce((sum, r) => sum + r.seconds, 0));
}
