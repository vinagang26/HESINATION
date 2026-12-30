import { install as installPanel } from '../dev/devPanel.js';
import { handling, startSpeedKmh } from '../config.js';
import { Traffic } from '../traffic.js';
import { fields, loadVariants, resume, at } from './variantLoader.js';
import { createLab } from './labState.js';
import { courseStart, courseSeed, seededRandom } from './labCourse.js';
import { logVerdict } from './verdictLog.js';
import { createPursuitLab } from './pursuit/pursuitLabUI.js';

const files = import.meta.glob('../../lab/variants/*.json', { eager: true, import: 'default' });

export function install(frame, getGame) {
  let lab, game, panel, busy = false;
  let variants = [], error = '';
  try { variants = loadVariants(files); }
  catch (e) { error = e.message; }

  const pursuit = createPursuitLab(
    () => game,
    () => {
      if (!lab?.state.open) lab = createLab(variants, getGame);
      draw();
    },
    () => {
      // A course or challenger may restart/reload the game on lab.close().
      // Return to that trial intact. A plain launcher can close directly.
      if (lab?.state.open && !lab.state.course && lab.active.id === 'baseline') lab.close();
      draw();
    },
  );

  // Module constants have now been evaluated. Give the panel the original
  // defaults and let its usual startup path restore edits before scene setup.
  const edits = resume && {};
  if (resume) for (const [path, field] of fields) {
    field.object[field.key] = field.initial;
    const value = at(resume.config, path);
    if (value !== field.initial) edits[path] = value;
  }
  if (resume?.state.open) lab = createLab(variants, getGame, resume);
  Traffic.startCourse = (run, player, random) => {
    if (!lab?.state.open) return random;
    run.scoring.eligible = false;
    if (lab.state.course) return courseStart(run, player, lab.reference, lab.state.kmh);
    const { state } = lab;
    if (!state.repeatSeed || state.seed === null) state.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    state.repeatSeed = false;
    draw();
    return seededRandom(state.seed);
  };

  const root = document.createElement('aside');
  root.id = 'lab';
  root.hidden = true;
  root.innerHTML = `
    <style>
      #lab { position:fixed; left:2vw; top:22%; width:min(45vw,490px); z-index:10; }
      #lab div { margin: 6px 0; }
      #lab button { margin-right:12px; opacity:.45; }
      #lab button:hover { opacity:.7; }
      #lab button[aria-pressed=true] { opacity:1; }
      #lab strong { display:block; font-size:16px; font-weight:800; font-style:italic; }
      #lab input[type=number] { width:6ch; }
      #lab input { cursor:text; width:95%; border-bottom:1px solid #fff7; text-transform:none; padding:4px 0; }
      #lab small { font-size:inherit; opacity:.7; }
      body:has(#pause:not([hidden])) #lab { display:none; }
    </style>
    <b></b>
    <label hidden><input aria-label="Course speed" type="number" min="${startSpeedKmh}" max="${handling.topSpeedKmh}"> km/h</label>
    <div><button id="course">Course</button><button id="retry">Restart</button><button id="blind">Blind</button><button id="open-pursuit">Pursuit Lab</button><button id="close-lab">Close · B</button></div>
    <button id="champion"></button>
    <div aria-live="polite"><strong></strong><span></span></div>
    <small></small>
    <div><input aria-label="Verdict note" placeholder="Note (optional)" maxlength="1000"></div>
    <output></output>`;
  const el = selector => root.querySelector(selector);
  const note = el('input[maxlength]');
  const speed = el('input[type=number]');
  function draw(message = '') {
    root.hidden = !lab?.state.open || pursuit.active;
    if (root.hidden) return;
    const { champion, active, state, challengers } = lab;
    const competing = champion !== active;
    const label = v => state.blind ? (v === champion ? 'Current' : 'Trial ' + (variants.indexOf(v) + 1)) : v.name;
    el('b').textContent = state.course ? 'Lab · Seed ' + courseSeed + ' · '
      : 'Lab · Free run' + (state.seed === null ? '' : ' · Seed ' + state.seed);
    el('label').hidden = !state.course;
    speed.value = state.kmh;
    el('#course').setAttribute('aria-pressed', state.course);
    el('#blind').setAttribute('aria-pressed', state.blind);
    el('#champion').textContent = 'Champion · ' + label(champion);
    el('#champion').setAttribute('aria-pressed', !competing);
    el('strong').textContent = (competing ? 'Challenger · ' : '') + label(active) + (active.restart ? ' · Needs restart' : '');
    el('span').textContent = state.blind ? '' : active.hypothesis ?? '';
    el('small').textContent = challengers.length ? '[ ] or swipe · ' + (competing ? 'Enter promote · X discard' : 'Choose challenger') : 'No challengers left';
    note.hidden = !competing;
    el('output').textContent = error || message;
  }

  function action(fn) {
    if (busy || game.menu.paused) return;
    try { fn(); draw(); }
    catch (e) { draw(e.message); }
  }
  function toggle() {
    if (panel.visible()) return;
    note.value = '';
    if (lab?.state.open) lab.close();
    else lab = createLab(variants, getGame);
  }
  function openPursuit() {
    if (panel.visible()) return;
    root.hidden = true;
    pursuit.open();
  }
  function step(direction) {
    action(() => { note.value = ''; lab.step(direction); });
  }
  async function decide(verdict) {
    if (busy || lab.active === lab.champion) return;
    busy = note.disabled = true;
    try {
      await logVerdict(lab.active.id, lab.champion.id, verdict, note.value);
    } catch {
      draw('Save failed · Retry verdict');
      return;
    } finally {
      busy = note.disabled = false;
    }
    note.value = '';
    try {
      lab.decide(verdict);
      draw('Verdict saved');
    } catch (e) { draw('Verdict saved · ' + e.message); }
  }
  speed.onfocus = note.onfocus = () => game.input.clear();
  speed.onchange = () => action(() => {
    if (!speed.value || !speed.validity.valid) return;
    lab.state.kmh = speed.valueAsNumber;
    lab.restart();
  });
  for (const [id, fn] of Object.entries({
    course: () => lab.toggleCourse(), retry: () => lab.restart(),
    blind: () => { lab.state.blind = !lab.state.blind; },
    champion: () => { note.value = ''; lab.compare(); },
    'open-pursuit': openPursuit, 'close-lab': toggle,
  })) el('#' + id).onclick = event => { event.target.blur(); action(fn); };

  window.addEventListener('keydown', e => {
    if (!game || game.menu.paused) return;
    if (e.target === note || e.target === speed) {
      e.stopImmediatePropagation();
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        if (e.key === 'Escape') speed.value = lab.state.kmh;
        e.target.blur();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,textarea,[contenteditable]')) return;
    const open = lab?.state.open;
    const key = e.code;
    if (key !== 'KeyB' && !(open && ['BracketLeft', 'BracketRight', 'Enter', 'KeyX', 'Backquote'].includes(key))) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat || busy) return;
    if (key === 'KeyB') action(toggle);
    else if (key === 'Backquote') draw('Close Lab with B to use tuning');
    else if (key === 'Enter' || key === 'KeyX') decide(key === 'Enter' ? 'promote' : 'discard');
    else step(key === 'BracketRight' ? 1 : -1);
  }, true);

  let total = 0, last = -Infinity, cooldown = 0;
  window.addEventListener('wheel', e => {
    if (!game || pursuit.active || !lab?.state.open || game.menu.paused || e.ctrlKey || e.target === note || e.target === speed || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    const now = performance.now();
    if (now - last > 160 || total * e.deltaX < 0) total = 0;
    last = now;
    if (now < cooldown) return;
    total += e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerWidth : 1);
    if (Math.abs(total) >= 80) {
      step(Math.sign(total));
      total = 0;
      cooldown = now + 550;
    }
  }, { passive: false });

  const wrapped = installPanel(frame, getGame, {
    edits,
    get open() { return lab?.state.open || pursuit.active; },
    mount(g, p) {
      game = g;
      panel = p;
      document.body.append(root);
      draw();
    },
  });
  wrapped.pursuit = pursuit;
  return wrapped;
}
