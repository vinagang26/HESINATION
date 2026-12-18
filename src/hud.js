import { upshiftRpm } from './drive.js';

const byId = id => document.getElementById(id);
const speed = byId('speed'), score = byId('score'), combo = byId('combo');
const gear = byId('current-gear'), rpm = byId('rpm');
const revLine = byId('rev-line');
const timer = byId('timer'), reward = byId('reward');
const crash = byId('crash'), pattern = byId('pattern');
const section = byId('section');
const modes = document.querySelectorAll('[data-mode]');
let selected;
const points = new Intl.NumberFormat('en-US');

function write(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

export function showHUD(drive, run, canRestart) {
  const mode = run.clock.forced ?? 'auto';
  if (mode !== selected) {
    for (const hint of modes) hint.classList.toggle('selected', hint.dataset.mode === mode);
    selected = mode;
  }
  const suffix = mode === 'auto' ? '' : mode === 'mix' ? ' · mix' : ' · manual';
  write(section, run.section === 'mix' ? 'mix' : run.section + suffix);
  if (!pattern.hidden) write(pattern, run.pattern ?? '');
  write(speed, String(Math.round(drive.speed * 3.6)));
  write(gear, String(drive.gear));
  const revs = drive.rpm;
  write(rpm, String(Math.round(revs)));
  const g = drive.tune.gearbox;
  const shift = drive.manual ? upshiftRpm(drive.gear, g) : null;
  revLine.hidden = shift === null;
  if (!revLine.hidden) {
    revLine.style.setProperty('--revs', revs / g.redlineRpm);
    revLine.style.setProperty('--shift', (100 * shift / g.redlineRpm) + '%');
    revLine.classList.toggle('ready', revs >= shift);
    revLine.classList.toggle('limiting', drive.limiterRemaining > 0);
  }
  write(score, points.format(run.score));
  timer.hidden = combo.hidden = run.combo === 0;
  if (run.combo) {
    write(combo, '×' + run.combo);
    write(timer, run.remaining.toFixed(1) + ' s');
  }
  reward.hidden = !run.popup || canRestart;
  if (!reward.hidden) {
    write(reward, 'Near miss  +' + points.format(run.award));
    reward.style.opacity = Math.min(1, run.popup / 0.15);
  }
  crash.hidden = !canRestart;
}

const debug = byId('debug'), stats = byId('stats');
let sampleStart, frames;

export function resetStats() {
  sampleStart = undefined;
  frames = 0;
}

export function toggleStats() {
  debug.hidden = !debug.hidden;
  resetStats();
}

// Use animation timestamps independently of the capped physics clock and crashes.
export function showStats(time, render, activeCars) {
  if (debug.hidden) return;
  if (sampleStart === undefined) {
    sampleStart = time;
    write(stats, 'Measuring FPS…');
    return;
  }
  frames++;
  const elapsed = time - sampleStart;
  if (elapsed < 250) return;
  const ms = elapsed / frames;
  write(stats, `${(1000 / ms).toFixed(1)} FPS · ${ms.toFixed(1)} ms/frame\n` +
    `${render.calls} draw calls · ${points.format(render.triangles)} triangles · ${activeCars} active NPCs`);
  sampleStart = time;
  frames = 0;
}
