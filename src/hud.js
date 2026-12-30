import { sectorLabel } from './sections.js';
import { trafficMap } from './ui/trafficMap.js';
import { copLength } from './police/patrol.js';
import { police, rules, scoring } from './config.js';

const byId = id => document.getElementById(id);
const speed = byId('speed'), score = byId('score'), streak = byId('streak');
const gear = byId('current-gear'), rpm = byId('rpm');
const cluster = byId('cluster'), segments = byId('segments'), tick = byId('shift-tick');
const rewards = byId('rewards');
const crash = byId('crash'), pattern = byId('pattern');
const section = byId('section');
const map = byId('traffic-map');
const drawTraffic = map && trafficMap(map);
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
  for (const svg of [byId('instruments'), byId('rear-mirror').querySelector('svg')]) {
    svg.setAttribute('viewBox', panel.getAttribute('viewBox'));
  }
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
  for (const [key, value] of Object.entries(properties)) byId('hud').style.setProperty('--' + key, value);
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

const stars = byId('police-stars'), pulse = byId('police-pulse'), caught = byId('caught');
let lastStars;

function showPolice(cop, run, drive) {
  caught.hidden = !cop.caught;
  const beside = Math.abs(cop.z) < (rules.playerLength + copLength) / 2;
  const relation = beside ? (cop.x < drive.x ? 'Left' : 'Right') : cop.z < 0 ? 'Ahead'
    : cop.trend < 0 ? 'Closing' : cop.trend > 0 ? 'Opening' : 'Steady';
  write(byId('cop-distance'), 'Cop ' + Math.round(cop.range) + ' m');
  write(byId('cop-trend'), relation);
  stars.style.top = police.stars.top;
  stars.style.right = police.stars.right;
  if (lastStars !== cop.stars) {
    stars.setAttribute('aria-label', cop.stars + ' of 5 police stars');
    for (const [index, star] of Array.from(stars.children).entries()) {
      star.classList.toggle('earned', index < cop.stars);
      if (lastStars !== undefined && index >= lastStars && index < cop.stars) {
        star.animate({ opacity: [1, 0.45, 1] }, 300);
      }
    }
    lastStars = cop.stars;
  }

  const near = cop.range < police.pulseRangeM && !run.hit && !cop.caught;
  pulse.hidden = !near;
  if (near) {
    const edge = beside ? (cop.x < drive.x ? 'left' : 'right') : cop.z < 0 ? 'top' : 'bottom';
    pulse.style.maskImage = 'linear-gradient(to ' + edge + ', #0003, #000)';
    const wave = Math.sin(run.time * Math.PI * 4);
    pulse.style.opacity = 0.22 * (1 - cop.range / police.pulseRangeM) * Math.abs(wave);
    pulse.classList.toggle('blue', wave < 0);
  }
}

export function showHUD(drive, run, canRestart, best, cop) {
  const hidePolice = !cop;
  if (stars.hidden !== hidePolice) {
    stars.hidden = byId('cop-gap').hidden = hidePolice;
    pulse.hidden = caught.hidden = true;
    lastStars = undefined;
  }
  if (cop) showPolice(cop, run, drive);
  const mode = run.clock.forced ?? 'auto';
  if (mode !== selected) {
    for (const hint of modes) hint.classList.toggle('selected', hint.dataset.mode === mode);
    selected = mode;
  }
  if (!debug.hidden) write(section, sectorLabel(run.section) + (mode === 'auto' ? '' : ' · manual'));
  if (map) {
    map.hidden = !!(run.hit || cop?.caught);
    if (!map.hidden && !byId('hud').classList.contains('hud-hidden')) drawTraffic(run);
  }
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
    write(line, 'Near miss +' + points.format(popup.points));
    line.style.opacity = Math.min(1, (popup.until - seconds) / 0.15);
  }
  const elapsed = Math.floor(best?.seconds ?? 0);
  const record = best ? 'BEST ' + points.format(best.score) + ' · '
    + Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0') : 'BEST —';
  write(byId('live-best'), record);
  crash.hidden = !canRestart;
  if (canRestart || cop?.caught) {
    const prefix = cop?.caught ? 'caught-' : '';
    const { distancePoints, passPoints, debugPoints } = run.scoring;
    const debugText = debugPoints ? ' · Debug ' + (debugPoints > 0 ? '+' : '') + points.format(debugPoints) : '';
    write(byId(cop?.caught ? 'caught-score' : 'result'), 'Score ' + points.format(total) + ' · Time ' + duration(seconds));
    write(byId(prefix + 'breakdown'), 'Distance ' + points.format(distancePoints) + ' pts · Passes '
      + points.format(passPoints) + ' pts' + debugText);
    write(byId(prefix + 'best'), record);
    write(byId(prefix + 'rate'), points.format(pointsPerMinute) + ' points per minute');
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
