import { camera, handling, laneCount, rules, traffic } from '../src/config.js';
import { visible } from '../src/scatter.js';
import { Traffic } from '../src/traffic.js';
import { rollingDrive, sampleHz, steering } from '../src/path.js';

const seeds = Number(process.env.TRAFFIC_SEEDS ?? 200);
// Process-local diagnostic only. Both Drive and the planner must see the
// same ceiling or the first physics tick will clamp the run back to 325.
if (process.env.TRAFFIC_KMH) {
  const kmh = Number(process.env.TRAFFIC_KMH);
  if (![325, 400].includes(kmh)) throw Error('TRAFFIC_KMH must be 325 or 400');
  handling.topSpeedKmh = kmh;
}
const hz = 120;
const dt = 1 / hz;
const { box, container, bus } = traffic.vehicles;
// In addition to the two continuous solver lines, exercise a real brake
// to a stop from the rolling start. Flat Out has no scheduled braking cues.
function brakeToStop(seed, name) {
  const drive = rollingDrive();
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const run = new Traffic(rng, name, drive);
  for (let tick = 0; tick < 10 * hz && drive.speed > 0; tick++) {
    const before = drive.distance;
    drive.step(dt, { brake: true });
    run.step(dt, drive, drive.distance - before);
    if (run.hit) throw new Error('Collision under braking');
  }
  if (drive.speed) throw new Error('Failed to stop');
}

const capacity = process.env.CAPACITY === '1';
if (capacity) {
  // Even a lane of the shortest cars at the absolute floor cannot exceed
  // this requested density. Saturate the planner to measure its throughput.
  const shortest = Math.min(...Object.values(traffic.vehicles).map(t => t.length));
  for (const s of Object.values(traffic.sections)) s.density = laneCount * 100 / (s.minGap + shortest);
}
for (const stress of capacity ? [false] : [false, true]) {
  if (stress) for (const s of Object.values(traffic.sections)) {
    s.density *= 1.25;
    s.margin *= 0.7;
  }
  for (const name of [...traffic.order, null]) {
    if (capacity && !traffic.sections[name]) continue;
    if (process.env.SECTION && process.env.SECTION !== (name ?? 'auto')) continue;
    for (const fast of capacity ? [true] : [true, false]) {
      let late = 0, encounters = 0, hits = 0, errors = 0, count = 0, metres = 0, heavy = 0, trucks = 0, right = 0;
      let paints = 0, offPace = 0, retries = 0, fallback = 0, brake = 0, threads = 0, required = 0, seconds = 0;
      let checked = 0, rejected = 0, forks = 0, overlaps = 0, min = Infinity, separated = 0;
      const gaps = [], within = [], rests = [];
      let omitted = 0;
      for (let seed = 1; seed <= seeds; seed++) {
        let s = seed;
        const rng = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
        const drive = rollingDrive();
        drive.speed = handling.topSpeedKmh / 3.6;
        drive.throttle = 1;
        let run, f, chaseX = drive.x;
        try {
          if (!fast && traffic.sections[name]) brakeToStop(seed, name);
          run = new Traffic(rng, name, drive);
          run.onPaint = () => paints++;
          f = run.forks[0];
          const last = [], reveal = new Map(), passed = new Set();
          for (let i = 0; i < (traffic.sections[name] ? 6 : 14); i++) {
            const route = fast ? f.fast : f.paths[(seed + i) % f.paths.length];
            if (i) {
              forks++;
              metres += f.end - f.start;
              separated += +(f.paths.length > 1);
              seconds += f.seconds; brake += +!!f.brake; threads += +!!f.thread; required += +!!f.thread?.required;
              for (const c of f.cars) {
                count++;
                if (c.type === box || c.type === container) {
                  trucks++;
                  right += +(c.lane >= 2);
                  heavy++;
                }
                if (c.type === bus) heavy++;
                const a = last[c.lane];
                if (a && traffic.sections[name]) {
                  const gap = c.at - a.at - (c.type.length + a.type.length) / 2;
                  gaps.push(gap);
                  if (c.boundary && gap / f.flow > f.profile.between[1] + 1e-6) omitted++;
                  else (c.boundary ? rests : within).push(gap / f.flow);
                  min = Math.min(min, gap);
                }
                last[c.lane] = c;
              }
            }

            for (const p of route.points) {
              let input = p.input;
              if (!fast) {
                const dir = steering(drive, p.target);
                input = { ...input, left: dir < 0, right: dir > 0 };
              }
              for (let tick = 0; tick < hz / sampleHz; tick++) {
                const before = drive.distance;
                drive.step(dt, input);
                chaseX = drive.x + (chaseX - drive.x) * Math.exp(-dt / camera.followTime);
                run.step(dt, drive, drive.distance - before);
                if (run.hit) break;
                if (fast && name === 'flatOut' && Math.abs(drive.speed * 3.6 - handling.topSpeedKmh) > 1e-6) offPace++;
                const lane = [];
                for (const c of run.cars) {
                  const a = lane[c.lane];
                  if (a) {
                    const gap = c.at - a.at - (a.type.length + c.type.length) / 2;
                    if (gap < Math.max(a.floor, c.floor, c.gap) - 1e-6) overlaps++;
                  }
                  lane[c.lane] = c;
                  if (passed.has(c) || c.ahead <= 0) continue;
                  const eye = { x: drive.x, chaseX, at: run.distance };
                  if (!reveal.has(c) && visible(eye, c, c.at, run.cars, 0, 0, 0)) reveal.set(c, run.time);
                  if (c.ahead > (c.type.length + rules.playerLength) / 2) continue;
                  passed.add(c);
                  encounters++;
                  if (run.time - (reveal.get(c) ?? run.time) < traffic.revealSeconds - 1e-6) {
                    if (++late < 3) console.log('late', name, fast, seed, i, run.time, reveal.get(c), c.type.label);
                  }
                }
              }
              if (run.hit) break;
            }
            if (run.hit) {
              if (++hits <= 2) console.log('hit', name, fast, seed, i, f.profile.name, run.time, run.hit.type.label);
              break;
            }
            f = run.forks[run.forks.indexOf(f) + 1];
          }
          retries += run.visibility.retries; fallback += run.visibility.fallback;
          checked += run.visibility.checked;
          rejected += run.visibility.rejected;
        } catch (e) {
          if (++errors <= 2) console.log('error', name, fast, seed, e.stack);
        }
      }
      const fmt = n => Number.isFinite(n) ? +n.toFixed(4) : null;
      const mean = a => fmt(a.reduce((sum, n) => n + sum, 0) / a.length);
      gaps.sort((a, b) => a - b);
      const mid = gaps.length >> 1;
      const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
      const mode = capacity ? 'capacity' : stress ? 'stress' : 'normal';
      console.log(mode, name ?? 'auto', fast ? 'planned' : 'alternate', JSON.stringify({
        kmh: handling.topSpeedKmh, offPace, paints, retries, fallback, brake, threads, required, seconds: fmt(seconds), late, encounters, hits, errors, overlaps, forks, count, density: fmt(count * 100 / metres),
        heavy: fmt(heavy / count), right: fmt(right / trucks), min: fmt(min), median: fmt(median),
        within: mean(within), rests: mean(rests), omitted, gaps: gaps.length,
        separated: fmt(separated / forks), checked, rejected, rejection: fmt(rejected / checked),
      }));
      if (late || hits || paints || errors || overlaps || offPace) process.exitCode = 1;
    }
  }
}
