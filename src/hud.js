import { rules } from './config.js';

const byId = id => document.getElementById(id);
const speed = byId('speed'), score = byId('score'), combo = byId('combo');
const timer = byId('timer'), bar = byId('remaining'), reward = byId('reward');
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
  write(score, points.format(run.score));
  timer.hidden = combo.hidden = run.combo === 0;
  if (run.combo) {
    write(combo, '×' + run.combo);
    bar.style.transform = 'scaleX(' + run.remaining / rules.comboSeconds + ')';
  }
  reward.hidden = !run.popup || canRestart;
  if (!reward.hidden) {
    write(reward, 'Near miss  +' + points.format(run.award));
    reward.style.opacity = Math.min(1, run.popup / rules.popupSeconds * 4);
  }
  crash.hidden = !canRestart;
}
