// Offline Main input trials. Only the test driver reads the generated route.
// Every run launches from the normal rolling start with its own traffic and AI.
import { startAttempt } from '../src/game/attempt.js';
import { GameState } from '../src/game/gameState.js';
import { rules } from '../src/config.js';
import { steering } from '../src/path.js';
import { seededRandom } from '../src/lab/labCourse.js';

function trial(seed, sector, ms) {
  const game = new GameState();
  game.play('main');
  game.skip();
  const setup = { manual: false, assists: true };
  const { drive, run, cop } = startAttempt(game, setup, sector, null, seededRandom(seed));
  cop.tune = structuredClone(cop.tune);
  cop.tune.driver.interceptSeconds = ms / 1000;
  const o = cop.officer;
  o.diagnostics = true;
  const frames = [];
  let fork = run.forks[0], point = 0;
  function step(input, record = false) {
    const z = drive.distance, held = cop.held, turn = o.lastTurn, trace = o.trace;
    drive.step(1 / 120, input, setup);
    run.step(1 / 120, drive, drive.distance - z);
    if (record) frames.push({
      tick: frames.length + 1, gap: cop.gap, range: cop.range, x: drive.x, vx: drive.lateralSpeed,
      patrol: cop.x, lateral: cop.drive.lateralSpeed, target: o.target, aim: o.trace?.player?.aim,
      turn: turn !== o.lastTurn ? o.lastTurn : null, lost: held > 0 && !cop.held && !run.hit,
      line: o.steeringLine(cop.time), reason: o.reason, decision: trace !== o.trace,
      route: o.trace?.candidate.reason, urgent: o.trace?.urgent, committed: o.trace?.committed,
      pedal: cop.input.brake ? 'brake' : cop.input.gas ? 'gas' : 'lift',
      steer: Number(cop.input.right) - Number(cop.input.left),
    });
    return !run.hit && !cop.caught;
  }
  function approach(ticks) {
    for (let i = 0; i < ticks; i++) {
      if (!step(fork.fast.points[point].input)) throw Error('Approach terminated on seed ' + seed);
      if (i % 3 === 2 && ++point === fork.fast.points.length) {
        fork = run.forks[run.forks.indexOf(fork) + 1];
        point = 0;
      }
    }
  }
  function split(index) {
    for (let i = 0; i < index; i++) approach(fork.fast.points.length * 3);
    return fork;
  }
  function outcome() {
    return { frames, end: run.hit ? 'crash' : cop.caught ? 'caught' : 'horizon',
      contacts: cop.stats.playerContacts + cop.stats.trafficContacts };
  }
  return { drive, run, cop, step, approach, split, outcome };
}

const pedal = (side, gas) => ({ gas, left: side < 0, right: side > 0 });

export function thread(seed, sector, index, cut, kind, ms) {
  const { drive, run, step, split, outcome } = trial(seed, sector, ms);
  const fork = split(index);
  const pair = fork.cars.filter(c => c.pair);
  const lane = drive.x, line = fork.thread.x;
  const ticks = (fork.thread.index + 1) * 3;
  const lead = Math.min(ticks, Math.abs(lane - line) > 4 ? 280 : 210);
  for (let i = lead; i < ticks; i++) {
    if (!step(pedal(steering(drive, lane), true))) throw Error('Could not reach split');
  }
  const start = Math.round(run.time * 120);
  let between = false, painted = false;
  run.onPaint = () => { painted = true; };
  for (let t = 0; t < lead + 96; t++) {
    const dir = t >= cut || kind === 'early' ? steering(drive, line)
      : kind === 'sell' ? Math.sign(lane - line) : 0;
    const ok = step(pedal(dir, t >= 48), true);
    if (pair.length === 2 && pair.every(c => Math.abs(c.ahead) < (c.type.length + rules.playerLength) / 2) &&
        (pair[0].x - drive.x) * (pair[1].x - drive.x) < 0) between = true;
    if (!ok) break;
  }
  return { ...outcome(), start, clean: between && !painted &&
    pair.every(c => c.passed && !c.overlapped && c.closest >= 0) };
}

export function openRoad(seed, start, side, cut, ticks, ms, sell = true) {
  const { approach, step, outcome } = trial(seed, null, ms);
  approach(start);
  for (let t = 0; t < ticks; t++) {
    const dir = t < cut ? (sell ? side : 0) : t < cut + 120 ? -side : 0;
    if (!step(pedal(dir, true), true)) break;
  }
  return outcome();
}

export function repeated(legs, ms, omit = -1) {
  const { step, outcome, drive } = trial(12, null, ms);
  // Set up close pursuit on a clear stretch by braking, then accelerate.
  for (let t = 0; t < 430; t++) {
    if (!step({ brake: t < 320, gas: t >= 320 })) throw Error('Approach terminated');
  }
  const kmh = drive.speed * 3.6;
  outer: for (const [index, duration] of legs.entries()) {
    const dir = index === omit ? 0 : index % 2 ? 1 : -1;
    for (let i = 0; i < duration; i++) if (!step(pedal(dir, true), true)) break outer;
  }
  return { ...outcome(), kmh };
}
