// Run on either revision. Detect the same moving geometries on both roads,
// independently of what the planner called a formation.
import { handling, rules, traffic } from '../src/config.js';
import { cannotCoast, clean, opening, outsideBlocked, probe, reach } from './threads.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { Traffic } from '../src/traffic.js';
import { seededRandom } from '../src/lab/labCourse.js';

const hz = 120, dt = 1 / hz;
const seeds = Number(process.env.TRAFFIC_SEEDS ?? 64);
const duration = Number(process.env.GAMEPLAY_SECONDS ?? 60);
const fmt = n => Number.isFinite(n) ? +n.toFixed(3) : null;
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => fmt(sum(a) / a.length);
const range = a => a.length ? [fmt(Math.min(...a)), mean(a), fmt(Math.max(...a))] : [];
const span = c => (c.type.length + rules.playerLength) / 2;
const stagger = traffic.threadStagger ?? 8;
const decision = traffic.commitmentSeconds ?? 0.8;

for (const name of [...traffic.order, null]) {
  if (process.env.SECTION && process.env.SECTION !== (name ?? 'auto')) continue;
  const counts = { geometries: 0, reachable: 0, executed: 0, staggered: 0,
    optional: 0, required: 0, requiredAtThrottle: 0, committed: 0, brakeGroups: 0, atLimit: 0, mandatory: 0, consecutive: 0, missedDesigned: 0, hits: 0 };
  const reductions = [], minima = [], warnings = [], intervals = [], empty = [], sizes = {}, times = {};
  const ticks = [], elapsed = [], views = [], joins = {};
  let physics = 0, groups = 0;
  let roadSeconds = 0, metres = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const drive = rollingDrive();
    drive.speed = 325 / 3.6;
    drive.throttle = 1;
    const started = performance.now();
    const road = new Traffic(seededRandom(seed), name, drive);
    const pairs = new Map(), probes = new Map(), history = [], features = new Map();
    let f = road.forks[0], index = 0, input, last = 0, clear = 0, longest = 0;
    let old = road.section, start = 0, from = 0, next = road.clock.at().remaining;
    let priorBrake = false;
    for (let tick = 0; tick < duration * hz && !road.hit; tick++) {
      if (tick % (hz / sampleHz) === 0) {
        if (index >= f.fast.points.length) {
          f = road.forks[road.forks.indexOf(f) + 1];
          index = 0;
        }
        if (!index) {
          groups++;
          for (const car of f.cars) features.set(car, f);
          if (f.brake && road.time + f.seconds <= duration) {
            counts.brakeGroups++;
            const reveal = f.fast.points[f.brake.reveal];
            if (cannotCoast(f, handling.topSpeedKmh)) counts.atLimit++;
            if (cannotCoast(f, reveal.speed * 3.6)) {
              counts.mandatory++;
              if (process.env.DETAIL) console.log('mandatory', name, seed, fmt(road.time), fmt(f.brake.spacing), fmt(f.brake.shift));
            }
            if (priorBrake) counts.consecutive++;
            const slow = Math.min(...f.fast.points.map(p => p.speed)) * 3.6;
            minima.push(slow);
            reductions.push(3.6 * f.fast.points[f.brake.pedal - 1].speed - slow);
            warnings.push(f.brake.warning.closing);
          }
          priorBrake = !!f.brake;
        }
        input = f.fast.points[index++].input;
      }
      const before = drive.distance;
      const stamp = performance.now();
      drive.step(dt, input);
      road.step(dt, drive, drive.distance - before);
      const cost = performance.now() - stamp;
      physics += cost;
      if (cost > 0.1 || tick % 120 === 0) ticks.push(cost);
      if (tick % 3 !== 0) continue;
      if (!name && road.clock.distance >= next) {
        const sector = road.section;
        (sizes[old] ??= []).push(next - from);
        (times[old] ??= []).push(road.time - start);
        joins[old + '→' + sector] = (joins[old + '→' + sector] ?? 0) + 1;
        old = sector;
        from = next;
        start = road.time;
        next = road.clock.distance + road.clock.at().remaining;
      }
      history.push({ x: drive.x, v: drive.lateralSpeed, speed: drive.speed });
      if (history.length > Math.ceil(decision * sampleHz) + 1) history.shift();
      const near = road.cars.filter(c => c.ahead >= -span(c) && c.ahead < 140);
      clear = near.some(c => c.ahead - span(c) <= 80) ? 0 : clear + 1 / sampleHz;
      longest = Math.max(longest, clear);
      views.push(near.filter(c => c.ahead >= 0 && c.ahead <= 100).length);
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
        const a = near[i], b = near[j];
        if (b.at - a.at > stagger + 12) break;
        if (a.lane === b.lane) continue;
        const [l, r] = a.x < b.x ? [a, b] : [b, a];
        const eta = a.ahead / Math.max(1, drive.speed - a.speed);
        if (eta < 1.5 && eta > 1.4 && opening(l, r, l.at - r.at + eta * (l.speed - r.speed))) {
          if (!probes.has(l)) probes.set(l, new Map());
          const map = probes.get(l);
          if (!map.has(r)) map.set(r, probe(drive, road, l, r));
        }
        if (a.ahead + b.ahead > 0 || a.ahead > span(a) || b.ahead > span(b) || !opening(l, r, l.at - r.at)) continue;
        if (!pairs.has(l)) pairs.set(l, new Map());
        if (pairs.get(l).has(r)) continue;
        const p = history[0];
        const inside = l.x < drive.x && drive.x < r.x;
        const inset = rules.playerWidth / 2 - 2 * rules.sideInset;
        const committed = p.x - reach(p, -1, l, drive) > l.x - l.type.width / 2 - inset &&
          p.x + reach(p, 1, r, drive) < r.x + r.type.width / 2 + inset;
        const group = features.get(l);
        const designed = l.pair && r.pair && group === features.get(r);
        const required = designed && group.thread.required && outsideBlocked(l, r, group.cars);
        const atThrottle = required && drive.throttle > 0.99 && !input.brake;
        const bypass = designed && group.paths.length > 1;
        pairs.get(l).set(r, { inside, committed, required, atThrottle, bypass, designed, time: road.time,
          staggered: Math.abs(l.at - r.at) > (l.type.length + r.type.length) / 2 });

      }
    }
    elapsed.push(performance.now() - started);
    if (road.hit) {
      counts.hits++;
      console.log('collision', seed, name, road.time);
    }
    const events = [];
    for (const [l, row] of pairs) for (const [r, p] of row) {
      if (!l.passed || !r.passed) continue;
      counts.geometries++;
      const executed = p.inside && clean(l, r);
      if (!executed && p.designed) counts.missedDesigned++;
      if (!executed && !probes.get(l)?.get(r)) continue;
      counts.reachable++;
      if (p.atThrottle) counts.requiredAtThrottle++;
      if (p.required) counts.required++;
      else if (p.bypass || !p.inside) counts.optional++;
      if (p.committed && executed) counts.committed++;
      if (executed) counts.executed++;
      if (p.staggered) counts.staggered++;
      events.push(p.time);
    }
    for (const t of events.sort((a, b) => a - b)) {
      intervals.push(t - last);
      last = t;
    }
    intervals.push(road.time - last);
    empty.push(longest);
    roadSeconds += road.time;
    metres += drive.distance;
  }
  const stats = o => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, range(v)]));
  console.log(JSON.stringify({ name, seeds, roadSeconds: fmt(roadSeconds), km: fmt(metres / 1000), groups, ...counts,
    every: fmt(roadSeconds / counts.reachable), maxInterval: fmt(Math.max(...intervals)), longestEmpty: fmt(Math.max(...empty)),
    density: mean(views), reductions: range(reductions), minima: range(minima), warnings: range(warnings),
    sectorMetres: stats(sizes), sectorSeconds: stats(times), joins, simulationMsPerSecond: fmt(physics / roadSeconds), wallMsPerRun: mean(elapsed), maxStepMs: fmt(Math.max(...ticks)) }));
}
