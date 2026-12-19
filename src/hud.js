import { scoring } from './config.js';

const byId = id => document.getElementById(id);
const speed = byId('speed'), score = byId('score'), streak = byId('streak');
const gear = byId('current-gear'), rpm = byId('rpm');
const cluster = byId('cluster'), segments = byId('segments'), tick = byId('shift-tick');
const rewards = byId('rewards');
const crash = byId('crash'), pattern = byId('pattern');
const section = byId('section');
const modes = document.querySelectorAll('[data-mode]');
let selected;
const points = new Intl.NumberFormat('en-US');

function write(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

let layout, lit = 0, lastTick;

const glyphs = [];
const cells = [...speed.querySelectorAll('path'), gear.querySelector('path')];

async function artwork(name) {
  const response = await fetch('/hud/' + name + '.svg');
  if (!response.ok) throw new Error('Missing HUD art: ' + name);
  return new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
}

export async function loadCluster(config) {
  const [panel, reference, arc, ...digits] = await Promise.all([
    artwork('panel-shape'), artwork('cluster-layout'),
    artwork('rev-arc'), ...Array.from({ length: 10 }, (_, i) => artwork('digit-' + i)),
  ]);
  const { width, height } = panel.viewBox.baseVal;
  cluster.style.aspectRatio = width + ' / ' + height;
  byId('instruments').setAttribute('viewBox', panel.getAttribute('viewBox'));
  byId('panel-edge').setAttribute('d', panel.querySelector('path').getAttribute('d'));
  byId('kmh').replaceChildren(...reference.querySelector('#kmh').children);
  glyphs.push(...digits.map(svg => svg.querySelector('path').getAttribute('d')));
  rpm.setAttribute('viewBox', arc.getAttribute('viewBox'));
  segments.replaceChildren(...arc.children);
  configureCluster(config);
}

export function configureCluster(config) {
  layout = config;
  const { arc, panel } = config;
  if (segments.childElementCount !== arc.segments) throw new Error('Check cluster.arc.segments against rev-arc.svg');
  cluster.style.width = config.width;
  byId('hud').style.setProperty('--bottom', config.bottom);
  const elements = { rpm, speed, gear, divider: byId('divider'), kmh: byId('kmh') };
  for (const [name, bounds] of Object.entries(config.positions)) {
    for (const [attr, value] of Object.entries(bounds)) elements[name].setAttribute(attr, value + '%');
  }
  const properties = {
    'fade-ms': config.fadeMs + 'ms',
    unlit: arc.unlitOpacity, flash: arc.flashOpacity,
    blur: panel.blur, saturation: panel.saturation, darkness: panel.darkness,
    'flat-darkness': panel.flatDarkness, 'border-opacity': panel.borderOpacity,
  };
  for (const [key, value] of Object.entries(properties)) cluster.style.setProperty('--' + key, value);
  tick.setAttribute('stroke-width', arc.tickWidth);
  lastTick = undefined;
}

let lastSpeed, lastGear;

function showCluster(drive) {
  const kmh = Math.round(drive.speed * 3.6);
  if (kmh !== lastSpeed) {
    lastSpeed = kmh;
    speed.setAttribute('aria-label', kmh);
    const digits = String(kmh).padStart(3);
    for (let i = 0; i < 3; i++) {
      if (digits[i] === ' ') cells[i].removeAttribute('d');
      else cells[i].setAttribute('d', glyphs[digits[i]]);
    }
  }
  if (drive.gear !== lastGear) {
    if (lastGear !== undefined) gear.animate({ opacity: [0, 1] }, layout.fadeMs);
    lastGear = drive.gear;
    gear.setAttribute('aria-label', 'Gear ' + drive.gear);
    cells[3].setAttribute('d', glyphs[drive.gear]);
  }

  const a = layout.arc;
  const revs = drive.rpm;
  const fraction = Math.min(1, Math.max(0, revs / drive.redlineRpm));
  rpm.setAttribute('aria-valuenow', Math.round(revs));
  rpm.setAttribute('aria-valuemax', drive.redlineRpm);
  const count = Math.round(fraction * a.segments);
  while (lit < count) segments.children[lit++].classList.add('lit');
  while (lit > count) segments.children[--lit].classList.remove('lit');
  const bright = fraction >= 1 ? 1 : Math.max(0, (fraction - a.redlineStart) / (1 - a.redlineStart));
  segments.style.filter = bright ? `drop-shadow(0 0 3px rgb(255 255 255 / ${bright}))` : 'none';
  segments.classList.toggle('limiting', drive.limiting);

  const shift = drive.manual ? drive.upshiftRpm : null;
  const position = shift === null ? null : shift / drive.redlineRpm;
  // The first frame runs while the HUD is display:none, before SVG bounds exist.
  if (position !== lastTick && !byId('hud').hidden) {
    lastTick = position;
    if (position === null) tick.removeAttribute('d');
    else {
      // Follow the actual exported curve, even at the last shift point.
      const slot = Math.round((position + a.tickOffset) * (a.segments - 1));
      const path = segments.children[Math.max(0, Math.min(a.segments - 1, slot))];
      const { x, y, width, height } = path.getBBox();
      tick.setAttribute('d', `M${x + width / 2} ${y + (height - a.tickLength) / 2}v${a.tickLength}`);
    }
  }
}

function duration(seconds) {
  const tenths = Math.round(seconds * 10);
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
}

export function showHUD(drive, run, canRestart, best) {
  const mode = run.clock.forced ?? 'auto';
  if (mode !== selected) {
    for (const hint of modes) hint.classList.toggle('selected', hint.dataset.mode === mode);
    selected = mode;
  }
  const suffix = mode === 'auto' ? '' : mode === 'mix' ? ' · mix' : ' · manual';
  write(section, run.section === 'mix' ? 'mix' : run.section + suffix);
  if (!pattern.hidden) write(pattern, run.pattern ?? '');
  showCluster(drive);
  const { score: total, streak: count, popups, seconds, pointsPerMinute } = run.scoring;
  write(score, points.format(total));
  streak.hidden = !count;
  if (count) write(streak, 'Streak ' + count);
  rewards.hidden = !popups.length || canRestart;
  while (rewards.childElementCount > popups.length) rewards.lastChild.remove();
  for (const [i, popup] of popups.entries()) {
    const line = rewards.children[i] ?? rewards.appendChild(document.createElement('div'));
    const label = popup.type === 'paint' ? 'Trading paint' : 'Near miss';
    write(line, label + ' +' + points.format(popup.points));
    line.style.opacity = Math.min(1, (popup.until - seconds) / 0.15);
  }
  crash.hidden = !canRestart;
  if (canRestart) {
    write(byId('result'), 'Score ' + points.format(total) + ' · Time ' + duration(seconds));
    write(byId('best'), best ? 'Best ' + points.format(best.score) + ' · Time ' + duration(best.seconds) : 'Best —');
    write(byId('rate'), points.format(pointsPerMinute) + ' points per minute');
  }
}

const debug = byId('debug'), stats = byId('stats');
let sampleStart, frames;

export function resetStats() {
  sampleStart = undefined;
  frames = 0;
}

export function toggleStats() {
  debug.hidden = !debug.hidden;
  write(byId('subtract-score'), '[ −' + points.format(scoring.debugStep));
  write(byId('add-score'), '] +' + points.format(scoring.debugStep));
  resetStats();
}

export function scoreKey(code, runScore) {
  if (debug.hidden || byId('hud').classList.contains('hud-hidden')) return;
  if (code === 'BracketLeft') runScore.adjust(-1);
  if (code === 'BracketRight') runScore.adjust(1);
}

// Use animation timestamps independently of the capped physics clock and crashes.
export function showStats(time, render, activeCars, pointsPerMinute) {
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
    `${render.calls} draw calls · ${points.format(render.triangles)} triangles · ${activeCars} active NPCs\n` +
    `${points.format(pointsPerMinute)} points per minute`);
  sampleStart = time;
  frames = 0;
}
