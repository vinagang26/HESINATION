// Deterministic pursuit and road diagnostics. Use DETAIL=1 for seed records.
import { handling, police, rules, traffic } from '../src/config.js';
import { seededRandom } from '../src/lab/labCourse.js';
import { rollingDrive, sampleHz, steering } from '../src/path.js';
import { CopAI, copLength, copWidth } from '../src/police/copAI.js';
import { clearance } from '../src/police/contact.js';
import { Traffic } from '../src/traffic.js';
import { hz, needleGap, recovery, snapshot, survey } from './roadSurvey.js';

const dt = 1 / hz, stride = hz / sampleHz;
const { SCENARIO, DETAIL, SEED, TRAFFIC_SEEDS, DENSITY, SURVEY, GAMEPLAY_SECONDS } = process.env;
const ticks = Math.round(Number(GAMEPLAY_SECONDS ?? 60) * hz);
const seeds = Number(TRAFFIC_SEEDS ?? (SEED ? 1 : 64));
if (process.env.SECTION && !traffic.order.includes(process.env.SECTION)) throw Error('Unknown fixed sector');
const modes = ['launch', 'exact', 'delay50', 'delay100', 'offset', 'correct', 'lift', 'resync', 'brake', 'early', 'late', 'recover', 'flatPedal', ...traffic.order];
const density = DENSITY?.split(',').map(Number);
if (!Number.isSafeInteger(seeds) || seeds < 1 || !Number.isSafeInteger(ticks) || ticks < 1) {
  throw Error('Expected a positive seed count and duration');
}
if (density && (![1, traffic.order.length].includes(density.length) ||
    density.some(n => !Number.isFinite(n) || n <= 0))) throw Error('Invalid density multipliers');
if (density) traffic.order.forEach((name, i) => {
  traffic.sections[name].density *= density[i] ?? density[0];
});

function capture(drive, run, cop) {
  const dx = Math.abs(cop.x - drive.x);
  const obstructed = run.cars.some(c => c.ahead + c.type.length / 2 >= -cop.z + copLength / 2
    && c.ahead - c.type.length / 2 <= -rules.playerLength / 2
    && c.x + c.type.width / 2 >= Math.min(cop.x - copWidth / 2, drive.x - rules.playerWidth / 2)
    && c.x - c.type.width / 2 <= Math.max(cop.x + copWidth / 2, drive.x + rules.playerWidth / 2));
  return { dx, gap: cop.gap, centres: cop.z, visible: cop.visible, obstructed,
    reason: cop.zone === 'suspended' ? 'inactive' : obstructed ? 'blocked'
      : dx >= (copWidth + rules.playerWidth) / 2 ? 'lateral' : 'hold' };
}

function controls(seed, mode, drive, run, road) {
  const delay = mode.startsWith('delay') ? Number(mode.slice(5)) * sampleHz / 1000 : 0;
  const queue = Array(delay).fill({ gas: true });
  let fork = run.forks[0], branch = 0, index = 0;
  road?.group(fork);
  let lift = 0, late = 0, braking, released;
  const byDistance = mode === 'resync' || mode === 'recover';
  const route = () => mode === 'brake' ? fork.paths[(seed + branch) % fork.paths.length] : fork.fast;
  return () => {
    // After lifting, wait for the actual moving waypoint instead of
    // assuming we are still travelling at the original closing speed.
    if (byDistance && index && route().points[index - 1].at + fork.offset > run.distance + 0.5) index--;
    if (index >= route().points.length) {
      fork = run.forks[run.forks.indexOf(fork) + 1];
      road?.group(fork);
      index = 0;
      branch++;
      braking = undefined;
      released = false;

      if (mode === 'lift' || mode === 'resync') lift = sampleHz / 4;
    }
    if (byDistance) {
      while (index + 1 < route().points.length && route().points[index].at + fork.offset <= run.distance) index++;
    }
    const p = route().points[index++];
    queue.push(p.input);
    let input = queue.shift();
    if (mode === 'flatPedal') input = { ...input, gas: true, brake: false };
    if (['brake', 'correct', 'lift', 'resync', 'early', 'late', 'recover'].includes(mode)) {
      const dir = steering(drive, p.target);
      if (fork.brake && (mode === 'early' || mode === 'late')) {
        const shift = (mode === 'early' ? 1 : -1) * 0.15 * sampleHz;
        const pedal = route().points[index - 1 + shift]?.input ?? input;
        input = { ...input, gas: pedal.gas, brake: pedal.brake };
      }
      if (mode === 'recover' && fork.brake) {
        // Misjudge the start by 150 ms, then use the actual car speed
        // and the distance to the opening to unwind and cross.
        if (index > fork.brake.pedal) braking ??= run.time + 0.15;
        if (run.time >= braking && drive.speed * 3.6 <= fork.brake.target) released = true;
        const brake = run.time >= braking && !released;
        input = { ...input, gas: !brake, brake };
      }
      // Skip the start of each turn, then steer to the actual waypoint.
      if (mode === 'correct' && (p.input.left || p.input.right) &&
          !route().points[index - 2]?.input.left && !route().points[index - 2]?.input.right) {
        late = 0.1 * sampleHz;
      }
      const steer = late ? 0 : dir;
      input = { ...input, gas: !lift && input.gas, left: steer < 0, right: steer > 0 };
      if (lift) lift--;
      if (late) late--;
    }
    return input;
  };
}

function race(seed, mode) {
  const section = traffic.sections[mode] ? mode : process.env.SECTION || null;
  const drive = rollingDrive();
  if (mode !== 'launch') {
    drive.speed = handling.topSpeedKmh / 3.6;
    drive.throttle = 1;
    drive.selectAutoGear();
  }
  const run = new Traffic(seededRandom(seed), section, drive);
  if (mode === 'offset') drive.x += seed % 2 ? 0.25 : -0.25;
  if (traffic.sections[mode]) run.scoring.score = police.thresholds[2];
  const cop = new CopAI(drive, run.scoring, police, seed);
  if (process.env.POLICE !== '0') run.patrol = cop;
  const road = SURVEY && survey(drive, run, SURVEY === 'full');
  const nextInput = controls(seed, mode, drive, run, road);
  const passes = [], needles = [];
  run.scoring.addEventListener('pass', ({ detail }) => {
    passes.push(run.time);
    if (detail.clearance <= needleGap) needles.push(run.time);
  });
  let paints = 0, invalid = 0, hidden = 0;
  run.onPaint = () => paints++;
  let input, hold, result, braking, firstBrake;
  let overlaps = 0, maxZ = 0, lateral = 0, suspended = 0;
  for (let tick = 0; tick < ticks; tick++) {
    if (tick % stride === 0) input = nextInput();
    if (input.brake) {
      firstBrake ??= run.time;
      braking = run.time;
    }
    const { distance, speed, lateralSpeed } = drive;
    drive.step(dt, input);
    const advance = drive.distance - distance;
    run.step(dt, drive, advance, dt, mode === 'brake');
    if (run.patrol && !result) {
      maxZ = Math.max(maxZ, cop.z);
      lateral += Math.abs(drive.x - cop.x);
      if (cop.zone === 'suspended') suspended++;
      if (run.cars.some(c => Math.abs(c.ahead + cop.z) < 14 &&
        clearance(cop.drive, c.type, c.x - cop.x, c.ahead + cop.z).gap < -1e-6)) overlaps++;
      if (clearance(cop.drive, { width: rules.playerWidth, length: rules.playerLength },
        drive.x - cop.x, cop.z, drive.yaw).gap < -1e-6) overlaps++;
      if (process.env.TRACE && tick % 30 === 0) console.log([run.time, drive.speed * 3.6, cop.z, cop.speed * 3.6,
        drive.x, cop.x, cop.officer.target, cop.officer.cap * 3.6, cop.officer.reason, cop.input.brake ? 'B' : cop.input.gas ? 'G' : '-',
        cop.stats.trafficContacts].map(n => typeof n === 'number' ? +n.toFixed(2) : n).join(' '));
    }
    road?.update(tick + 1, speed, lateralSpeed);
    if (!result) {
      if (!cop.visible) hidden++;
      if (cop.held && !run.hit) {
        if (cop.held === dt) {
          hold = snapshot(drive, run, cop);
        }
        if (capture(drive, run, cop).reason !== 'hold' || cop.gap < -1e-7 || cop.gap >= cop.level.catchGapM) invalid++;
      }
      if (run.hit || cop.caught || tick + 1 === ticks) {
        result = { seed, firstBrake, sinceBrake: braking == null ? null : run.time - braking, seconds: run.time, metres: drive.distance, x: drive.x, section: run.section,
          ...cop.stats, overlaps, suspended, maxZ, endZ: cop.z, meanX: lateral / (tick + 1),
          stars: cop.stars, score: run.score, distancePoints: run.scoring.distancePoints,
          passPoints: run.scoring.passPoints, debugPoints: run.scoring.debugPoints,
          hidden, invalid, paints, passes: passes.slice(), needles: needles.slice(),
          outcome: run.hit ? 'crash' : cop.caught ? 'caught' : 'survived' };
        if (cop.caught) Object.assign(result, capture(drive, run, cop), { recovery: recovery(hold) });
        if (run.hit) result.hit = run.hit.type.label;
        if (!road) break;
        run.patrol = null;
      }
    }
    if (run.hit) break;
  }
  // Continue road-only measurement beyond arrest to avoid survival bias.
  if (road) result.road = { ...road.finish(), crash: !!run.hit, paints, passes, needles };
  return result;
}

const sum = a => a.reduce((x, y) => x + y, 0);
function distribution(values) {
  values.sort((a, b) => a - b);
  return [0.5, 0.95, 1].map(q => values[Math.ceil(q * values.length) - 1] ?? null);
}
function intervals(times) {
  return times.slice(1).map((time, i) => time - times[i]);
}
function summarize(runs) {
  const caught = runs.filter(r => r.outcome === 'caught');
  const stats = { seeds, police: process.env.POLICE !== '0', braked: runs.filter(r => r.firstBrake != null).length,
    caughtDuringOrSoonAfterBrake: caught.filter(r => r.sinceBrake != null && r.sinceBrake < 3).length, caught: caught.length, crashes: runs.filter(r => r.outcome === 'crash').length,
    seconds: sum(runs.map(r => r.seconds)) / seeds, paints: sum(runs.map(r => r.paints)),
    lateral: caught.filter(r => r.dx >= (rules.playerWidth + copWidth) / 2).length,
    hidden: caught.filter(r => !r.visible).length, blocked: caught.filter(r => r.obstructed).length,
    invalidTicks: sum(runs.map(r => r.invalid)), hiddenTicks: sum(runs.map(r => r.hidden)),
    recoverable: caught.filter(r => r.recovery).length,
    ...Object.fromEntries(['overlaps','suspended','turns','corrections','misreads','emergencies','slides','recoveries',
      'playerContacts','trafficContacts'].map(k => [k, sum(runs.map(r => r[k]))])),
    maxZ: Math.max(...runs.map(r => r.maxZ)), endZ: sum(runs.map(r => r.endZ)) / seeds,
    meanX: sum(runs.map(r => r.meanX)) / seeds,
    passes: sum(runs.map(r => r.passes.length)), needles: sum(runs.map(r => r.needles.length)),
    zeroPass: runs.filter(r => !r.passes.length).length,
    zeroPassCaught: caught.filter(r => !r.passes.length).length };
  if (!SURVEY) return stats;
  const roads = runs.map(r => r.road);
  const encounters = roads.flatMap(r => r.encounters);
  const sight = roads.flatMap(r => r.obscured);
  let repeats = 0, pairs = 0;
  for (const { groups } of roads) {
    for (let i = 1; i < groups.length; i++) {
      const a = groups[i - 1].lanes, b = groups[i].lanes;
      if (a.length < 2 || b.length < 2) continue;
      pairs++;
      if (a[0] === b[0] && a[1] === b[1]) repeats++;
    }
  }
  const joins = {};
  for (const r of roads) for (const t of r.transitions) {
    const before = r.encounters.findLast(c => c.time <= t.time);
    const after = r.encounters.find(c => c.time > t.time);
    if (before && after) (joins[t.from + '-' + t.to] ??= []).push(after.time - before.time);
  }
  return { ...stats, roadCrashes: roads.filter(r => r.crash).length, roadPaints: sum(roads.map(r => r.paints)),
    density: sum(roads.map(r => r.density * r.samples)) / sum(roads.map(r => r.samples)),
    encounters: encounters.length, pairs, repeats, walls: sum(roads.map(r => r.walls)),
    empty: distribution(roads.map(r => r.longestEmpty)), encounterGap: distribution(roads.flatMap(r => intervals(r.encounters.map(c => c.time)))),
    ...(SURVEY === 'full' && {
      possible: encounters.filter(c => c.possible).length,
      missed: encounters.filter(c => c.possible && !c.taken).length,
      unproven: encounters.filter(c => c.checked && !c.possible).length,
      opportunityGap: distribution(roads.flatMap(r => intervals(r.encounters.filter(c => c.possible).map(c => c.time)))),
    }),
    passGap: distribution(roads.flatMap(r => intervals(r.passes))), needleGap: distribution(roads.flatMap(r => intervals(r.needles))),
    chase: sight.filter(s => s.view === 'chase').length, cockpit: sight.filter(s => s.view === 'cockpit').length,
    brakingWarnings: sum(roads.map(r => r.warnings)),
    brakeObscured: sum(roads.map(r => r.brakeObscured.length)),
    joins: Object.fromEntries(Object.entries(joins).map(([key, gaps]) => [key, [gaps.length, ...distribution(gaps)]])) };
}

for (const mode of SCENARIO?.split(',') ?? modes) {
  if (!modes.includes(mode)) throw Error('Unknown scenario ' + mode);
  const runs = Array.from({ length: seeds }, (_, i) => race(Number(SEED ?? 1) + i, mode));
  if (DETAIL) for (const r of runs) console.log(JSON.stringify({ mode, ...r }));
  console.log(JSON.stringify({ mode, ...summarize(runs) }, (_, n) => typeof n === 'number' ? +n.toFixed(4) : n));
}
