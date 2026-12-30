// Node simulation only. Copy this file unchanged to 5486107 to time v1.
import { performance } from 'node:perf_hooks';
import { startAttempt } from '../src/game/attempt.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { sampleHz } from '../src/path.js';

const long = Number(process.env.LONG_SECONDS ?? 0);
const seeds = Number(process.env.TRAFFIC_SEEDS ?? 32);
const first = Number(process.env.SEED ?? (long ? 4 : 1));
const hz = 120, dt = 1 / hz;
const now = () => performance.now();
const metrics = () => ({ frames: [], physics: 0, sample: 0, decide: 0, patrol: 0, traffic: 0,
  ticks: 0, cpu: 0, maxCars: 0, maxForks: 0, maxMemory: 0, maxSeparation: 0, heapMiB: [] });

function measure(object, name, totals, field) {
  const fn = object[name];
  object[name] = function (...args) {
    const start = now();
    const result = fn.apply(this, args);
    totals[field] += now() - start;
    return result;
  };
}

function run(seed, main, totals, limit) {
  const { drive, run, cop } = startAttempt({ pursuit: main }, {}, null, null, seededRandom(seed));
  const legacy = cop && !cop.drive;
  if (cop) {
    measure(cop, 'step', totals, 'patrol');
    if (!legacy) {
      measure(cop, 'capture', totals, 'patrol');
      measure(cop.drive, 'step', totals, 'physics');
      measure(cop.officer.senses, 'sample', totals, 'sample');
      measure(cop.officer, 'decide', totals, 'decide');
    }
  }
  measure(run, 'moveCars', totals, 'traffic');
  let fork = run.forks[0], index = 0, input, frameStart;
  let ticks = 0;
  while (ticks < limit && !run.hit && !cop?.caught) {
    if (ticks % 2 === 0) frameStart = now();
    if (ticks % (hz / sampleHz) === 0) {
      if (index === fork.fast.points.length) {
        fork = run.forks[run.forks.indexOf(fork) + 1];
        index = 0;
      }
      input = fork.fast.points[index++].input;
    }
    const before = drive.distance;
    drive.step(dt, input);
    const advance = drive.distance - before;
    run.step(dt, drive, advance);
    if (legacy) cop.step(dt, advance, drive.x, run);
    ticks++;
    if (ticks % 2) continue;
    const elapsed = now() - frameStart;
    totals.cpu += elapsed;
    if (!long) totals.frames.push(elapsed);
    totals.maxCars = Math.max(totals.maxCars, run.cars.length);
    totals.maxForks = Math.max(totals.maxForks, run.forks.length);
    if (cop?.drive) {
      totals.maxSeparation = Math.max(totals.maxSeparation, cop.z);
      totals.maxMemory = Math.max(totals.maxMemory, cop.officer.senses.tracks.size);
    }
    if (long && ticks % (hz * 120) === 0) {
      global.gc?.();
      totals.heapMiB.push(+(process.memoryUsage().heapUsed / 2 ** 20).toFixed(2));
    }
  }
  totals.ticks += ticks;
  if (long && limit > 10 * hz) console.log({ seed, main, seconds: ticks / hz, hit: !!run.hit, caught: cop?.caught, zone: cop?.zone });
  return ticks;
}

for (const mode of [true, false]) run(first, mode, metrics(), 10 * hz);
const main = metrics(), endless = metrics();
for (let i = 0; i < (long ? 1 : seeds); i++) {
  const n = run(first + i, true, main, (long || 60) * hz);
  run(first + i, false, endless, long ? long * hz : n);
}
for (const [mode, data] of Object.entries({ main, endless })) {
  const { frames, ticks, maxCars, maxForks, maxMemory, maxSeparation, heapMiB, ...cost } = data;
  frames.sort((a, b) => a - b);
  const us = Object.fromEntries(Object.entries(cost).map(([key, ms]) => [key, +(ms * 1000 / ticks).toFixed(3)]));
  console.log({ mode, ticks, meanMicrosecondsPerTick: us, maxCars, maxForks, maxMemory,
    maxSeparation: Math.round(maxSeparation), heapMiB, frameMs: [0.5, 0.95, 1].map(q =>
      frames.length ? +frames[Math.ceil(q * frames.length) - 1].toFixed(5) : null) });
}
