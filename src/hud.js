const byId = id => document.getElementById(id);
const speed = byId('speed'), score = byId('score'), combo = byId('combo');
const gear = byId('current-gear'), rpm = byId('rpm');
const cluster = byId('cluster'), segments = byId('segments'), tick = byId('shift-tick');
const timer = byId('timer'), reward = byId('reward');
const crash = byId('crash'), pattern = byId('pattern');
const section = byId('section');
const modes = document.querySelectorAll('[data-mode]');
let selected;
const points = new Intl.NumberFormat('en-US');

function write(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

let layout, lit, lastTick;

function polar(angle, radius) {
  const [x, y] = layout.arc.center;
  const radians = angle * Math.PI / 180;
  return [x + radius * Math.cos(radians), y + radius * Math.sin(radians)];
}

// Build the paths only on startup or a live config edit.
export function configureCluster(config) {
  layout = config;
  const a = config.arc;
  const style = cluster.style;
  style.width = config.width;
  byId('hud').style.setProperty('--bottom', config.bottom);
  style.setProperty('--speed-size', config.speedSize);
  style.setProperty('--gear-size', config.gearSize);
  style.setProperty('--gear-box', config.gearBox);
  style.setProperty('--readout-gap', config.readoutGap);
  style.setProperty('--fade-ms', config.fadeMs + 'ms');
  style.setProperty('--unlit', a.unlitOpacity);
  style.setProperty('--flash', a.flashOpacity);
  rpm.setAttribute('viewBox', a.viewBox.join(' '));
  segments.setAttribute('stroke-width', a.strokeWidth);
  tick.setAttribute('stroke-width', a.tickWidth);
  const step = a.sweepDeg / a.segments;
  const gapDeg = Math.min(step, a.gap / a.radius * 180 / Math.PI);
  segments.replaceChildren();
  for (let i = 0; i < a.segments; i++) {
    const start = a.startDeg + i * step + gapDeg / 2;
    const end = a.startDeg + (i + 1) * step - gapDeg / 2;
    const path = document.createElementNS(rpm.namespaceURI, 'path');
    path.setAttribute('d', `M${polar(start, a.radius)} A${a.radius} ${a.radius} 0 0 1 ${polar(end, a.radius)}`);
    segments.append(path);
  }
  lit = 0;
  lastTick = undefined;
}

function showCluster(drive) {
  write(speed, String(Math.round(drive.speed * 3.6)));
  const number = String(drive.gear);
  if (gear.textContent !== number) {
    if (gear.textContent) gear.animate({ opacity: [0, 1] }, layout.fadeMs);
    write(gear, number);
  }

  const a = layout.arc;
  const revs = drive.rpm;
  const fraction = revs / drive.redlineRpm;
  rpm.setAttribute('aria-valuenow', Math.round(revs));
  rpm.setAttribute('aria-valuemax', drive.redlineRpm);
  const count = Math.round(fraction * a.segments);
  while (lit < count) segments.children[lit++].classList.add('lit');
  while (lit > count) segments.children[--lit].classList.remove('lit');
  const bright = fraction >= 1 ? 1 : Math.max(0, (fraction - a.redlineStart) / (1 - a.redlineStart));
  segments.style.setProperty('--lit', a.litOpacity + (1 - a.litOpacity) * bright);
  segments.classList.toggle('limiting', drive.limiting);

  const shift = drive.manual ? drive.upshiftRpm : null;
  const position = shift === null ? null : shift / drive.redlineRpm;
  if (position !== lastTick) {
    lastTick = position;
    if (position === null) tick.removeAttribute('d');
    else {
      const angle = a.startDeg + a.sweepDeg * position;
      const inner = polar(angle, a.radius - a.tickLength / 2);
      const outer = polar(angle, a.radius + a.tickLength / 2);
      tick.setAttribute('d', `M${inner} L${outer}`);
    }
  }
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
  showCluster(drive);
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
