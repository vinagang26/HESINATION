import { describe } from './configHelp.js';
import GUI from 'lil-gui';
import * as config from '../config.js';
import { walkConfig } from './configWalker.js';
import { macros, targets, speedTarget } from './feelMacros.js';
import { createSlots, snapshot, loadPreset, savePreset } from './abSlots.js';

const storageKey = 'hesination.dev.restart';

// Restore scene settings before constructors run. Consume the edits once so
// an ordinary browser refresh always goes back to the file.
export function install(frame, getGame, lab) {
  const fields = [...walkConfig(config)];
  const base = snapshot(config, {}).config;
  let edits = {}, saved;
  try {
    edits = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
    saved = edits.slots;
    if (saved) edits = edits.changes;
    sessionStorage.removeItem(storageKey);
  } catch { /* Live tuning also works without storage. */ }
  if (lab?.edits) edits = lab.edits;
  for (const field of fields) {
    const { path, object, key, initial } = field;
    if (initial === null ? Number.isFinite(edits[path]) : typeof edits[path] === typeof initial) {
      object[key] = edits[path];
    }
    field.loaded = object[key];
  }

  let panel;
  return time => {
    // The first frame runs after the game and saved preferences are ready.
    if (!panel) {
      const game = getGame();
      panel = createPanel(fields, edits, game, base, saved);
      lab?.mount(game, panel);
    }
    if (!panel.frozen) {
      if (!lab?.open) panel.updateSpeed();
      frame(time);
    }
  };
}

function exportConfig(data) {
  const json = JSON.stringify(data, null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hesination-config.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createPanel(fields, edits, game, base, saved) {
  const gui = new GUI({ title: 'Tuning', width: 400 }).hide();
  const root = gui.domElement;
  root.id = 'tuning';
  const style = document.createElement('style');
  style.textContent = `
    #tuning { text-transform: none; letter-spacing: normal; max-width: 96vw; right: 1vw; }
    #tuning, #tuning .lil-gui {
      --font-family: Inter, sans-serif; --number-color: white; --string-color: white;
      --slider-input-width: 40%; --name-width: 50%;
    }
    #tuning button { opacity: 1; }
    #tuning .tuning-actions { display: grid; grid-template-columns: 1fr 1fr; }
    #tuning .lil-name { white-space: normal; width: var(--name-width); line-height: 1.25; }
    #tuning input[type=text] { cursor: text; }
    #tuning .feel-row { --name-width: 42%; --slider-input-width: 38px; }
    #tuning .feel-row .lil-widget { min-width: 0; }
    #tuning .feel-row .lil-slider { background: linear-gradient(white, white) center/100% 1px no-repeat; }
    #tuning .feel-row .lil-fill { border: 0; position: relative; }
    #tuning .feel-row .lil-fill::after {
      content: ''; position: absolute; top: 50%; right: -3px; transform: translateY(-50%);
      width: 6px; height: 6px; border-radius: 50%; background: white;
    }
    #tuning .feel-row button { color: white; background: none; border: none; cursor: pointer; font: inherit; }
    #tuning-help {
      position: fixed; z-index: 1002; box-sizing: border-box; max-height: calc(100dvh - 16px);
      overflow: auto; padding: 12px 14px; background: #151515; color: white;
      font: 12px/1.45 Inter, sans-serif; text-transform: none; letter-spacing: normal;
      text-shadow: none; overflow-wrap: anywhere; border: 1px solid #ffffff30;
    }
    #tuning-help strong { font-size: 13px; }
    #tuning-help p { margin: 6px 0 0; }
    #tuning-help b { display: inline-block; width: 5.5em; font-weight: 500; color: #ffffffb3; }
    #tuning-help small { display: block; margin-top: 9px; color: #ffffffad; font-size: 11px; }

  `;
  root.append(style);

  let frozenAt;
  const state = { frozen: false, search: '' };
  function freeze(value) {
    if (value) frozenAt = performance.now();
    else {
      game.delay(performance.now() - frozenAt);
      game.clock.resync();
    }
    game.input.clear();
    if (!game.menu.paused) game.audio.setPaused(value);
  }
  const byPath = new Map(fields.map(field => [field.path, field]));
  const owners = new Map();
  const feel = {};
  const sliders = new Map();
  const section = gui.addFolder('FEEL');
  const speed = document.getElementById('speed');
  const kmh = () => Number(speed?.getAttribute('aria-label') ?? config.startSpeedKmh);

  function display(name, value) {
    feel[name] = value;
    const slider = sliders.get(name);
    slider.name(value === null ? name + ' · custom' : name);
    slider.object[name] = value ?? 1;
    slider.updateDisplay();
  }

  function apply(name, value) {
    display(name, value);
    for (const [path, next] of targets(name, value, base, kmh())) {
      const { object, key, control } = byPath.get(path);
      object[key] = next;
      control.updateDisplay();
    }
  }

  // The dev hook exposes no Drive instance. The HUD publishes rounded km/h.
  state.updateSpeed = () => {
    const target = speedTarget(feel, base, kmh);
    if (!target) return;
    const [path, next] = target;
    const field = byPath.get(path);
    if (field.object[field.key] !== next) {
      field.object[field.key] = next;
      field.control.updateDisplay();
    }
  };

  for (const [name, mapping] of Object.entries(macros)) {
    for (const path in mapping) owners.set(path, name);
    const slider = section.add({ [name]: 1 }, name, 0.5, 1.5, 0.01)
      .decimals(2).onChange(value => apply(name, value));
    sliders.set(name, slider);
    slider.domElement.classList.add('feel-row');
    slider.domElement.title = ['m = ' + name, ...Object.entries(mapping)
      .map(([path, rule]) => path + ' = ' + rule.hint)].join('\n');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'reset';
    button.setAttribute('aria-label', 'Reset ' + name);
    button.onclick = () => apply(name, 1);
    slider.domElement.append(button);
    display(name, saved ? saved[saved.active].feel[name] : 1);
  }

  function pair(first, second) {
    const actions = document.createElement('div');
    actions.className = 'tuning-actions';
    first.domElement.before(actions);
    actions.append(first.domElement, second.domElement);
  }
  const action = (name, run) => gui.add({ [name]: run }, name);
  pair(action('copy current → A', () => slots.copy('A')),
    action('copy current → B', () => slots.copy('B')));
  const checkbox = gui.add(state, 'frozen').name('freeze game').onChange(freeze);
  pair(checkbox, action('export JSON', () => exportConfig(capture().config)));
  state.preset = '';
  gui.add(state, 'preset').name('preset name');
  pair(action('Save preset', () => preset(true)), action('Load preset', () => preset(false)));
  pair(action('restart run', restart), action('reset to file values', reset));
  gui.add(state, 'search').onChange(filter);
  const advanced = gui.addFolder('advanced').close();
  const folders = new Map();
  for (const field of fields) {
    const { object, key, parents, path, cache, range } = field;
    let folder = advanced;
    const names = [];
    for (const name of parents) {
      names.push(name);
      const id = names.join('.');
      if (!folders.has(id)) folders.set(id, folder.addFolder(name).close());
      folder = folders.get(id);
    }
    // Saved cockpit preferences can change live values during startup.
    if (path.startsWith('cockpit.') && Object.hasOwn(edits, path)) object[key] = field.loaded;
    field.start = object[key];
    const control = field.binding ? folder.add(field.binding, 'value') : folder.add(object, key, ...(range ?? []));
    if (field.binding) {
      control.$input.placeholder = 'inherit';
      control.$input.addEventListener('blur', () => control.updateDisplay());
    }
    field.control = control;
    control.name(key + (cache ? ' (needs restart)' : ''));
    control.domElement.dataset.path = path;
    if (range) {
      // lil-gui normally clamps typed values to the drag range.
      control.$input.addEventListener('input', event => {
        event.stopImmediatePropagation();
        const text = event.target.value.trim();
        if (text && Number.isFinite(Number(text))) control.setValue(Number(text));
      }, true);
    }
    if (owners.has(path)) control.onChange(() => display(owners.get(path), null));
    if (path === 'wind.count' || path === 'wind.streakScale') {
      // Wind.update indexes the preallocated tracks using the live count.
      control.onChange(() => game.streaks.configure());
    }
  }

  attachHelp(root, fields);

  function capture() {
    return snapshot(config, feel);
  }

  function restore(data) {
    for (const { path, initial, control, binding } of fields) {
      const value = path.split('.').reduce((obj, key) => obj?.[key], data.config);
      if (binding && (value === null || Number.isFinite(value))) control.setValue(String(value ?? ''));
      else if (typeof value === typeof initial && initial !== null) control.setValue(value);
    }
    for (const name in macros) {
      const value = data.feel[name];
      display(name, Number.isFinite(value) && value >= 0.5 && value <= 1.5 ? value : null);
    }
    state.updateSpeed();
  }

  const slots = createSlots(capture, restore, saved);
  function header(message = '') {
    gui.title('Tuning · ' + slots.active + (message ? ' — ' + message : ''));
  }
  header();

  function preset(save) {
    const name = state.preset.trim();
    if (!name) return header('Enter a preset name');
    try {
      if (save) savePreset(name, capture());
      else restore(loadPreset(name));
      header(save ? 'Preset saved' : 'Preset loaded');
    } catch {
      header(save ? 'Cannot save preset' : 'Preset unavailable');
    }
  }

  function filter(text) {
    const query = text.trim().toLowerCase();
    advanced.open(Boolean(query));
    const visible = new Set();
    for (const { path, control } of fields) {
      const match = path.toLowerCase().includes(query);
      control.show(match);
      if (match) for (let f = control.parent; f !== gui; f = f.parent) visible.add(f);
    }
    for (const folder of folders.values()) {
      folder.show(visible.has(folder)).open(Boolean(query) && visible.has(folder));
    }
  }

  function restart() {
    game.input.clear();
    if (fields.some(f => f.cache === 'scene' && f.object[f.key] !== f.loaded)) {
      const changes = {};
      for (const { object, key, path, initial, start } of fields) {
        if (object[key] !== (Object.hasOwn(edits, path) ? initial : start)) changes[path] = object[key];
      }
      try {
        sessionStorage.setItem(storageKey, JSON.stringify({ changes, slots: slots.save() }));
      } catch {
        header('Restart needs session storage');
        return;
      }
      location.reload();
    } else game.restart();
  }

  function reset() {
    for (const { control, initial } of fields) control.setValue(initial ?? '').updateDisplay();
    for (const name in macros) display(name, 1);
    header();
  }

  function toggle() {
    if (!gui._hidden) {
      if (state.frozen) checkbox.setValue(false);
      if (root.contains(document.activeElement)) document.activeElement.blur();
      gui.hide();
    } else {
      for (const { control } of fields) control.updateDisplay();
      gui.open().show();
    }
  }

  // Handle Escape before the pause menu, even from a focused editor.
  window.addEventListener('keydown', event => {
    if (event.code === 'Backquote' || event.key === '`' || (event.key === 'Escape' && !gui._hidden)) {
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!event.repeat) toggle();
    } else if (['[', ']'].includes(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey
      && !event.target.closest?.('input, textarea, [contenteditable]')) {
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!event.repeat) {
        slots.switchTo(event.key === '[' ? 'A' : 'B');
        header();
      }
    } else if (state.frozen && !root.contains(event.target)) {
      event.stopImmediatePropagation();
    }
  }, true);
  // lil-gui stops editor key events, including keyup. Release held keys
  // when entering an editor and return driving focus after button clicks.
  root.addEventListener('focusin', event => {
    if (event.target.matches('input:not([type=checkbox])')) game.input.clear();
  });
  root.addEventListener('click', event => {
    if (event.target.matches('button, input[type=checkbox]')) event.target.blur();
  });
  state.visible = () => !gui._hidden;
  return state;
}

function attachHelp(root, fields) {
  const byRow = new Map(fields.map(field => [field.control.domElement, field]));
  const tip = document.createElement('aside');
  tip.id = 'tuning-help';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  let active, timer;

  function dismiss() {
    clearTimeout(timer);
    active?.removeAttribute('aria-describedby');
    active = null;
    tip.hidden = true;
  }

  function show(row) {
    dismiss();
    active = row;
    const field = byRow.get(row);
    const [purpose, up, down] = describe(field);
    const labels = typeof field.initial === 'boolean' ? ['On', 'Off'] : ['Increase', 'Decrease'];
    tip.replaceChildren();
    function line(tag, text, label) {
      const el = document.createElement(tag);
      if (label) {
        const prefix = document.createElement('b');
        prefix.textContent = label;
        el.append(prefix);
      }
      el.append(text);
      tip.append(el);
    }
    line('strong', field.path.replace(/\.(\d+)/g, '[$1]'));
    line('p', purpose);
    line('p', up, down ? labels[0] : '');
    if (down) line('p', down, labels[1]);
    if (field.cache === 'scene') line('small', 'Restart run to rebuild cached resources.');
    if (field.cache === 'run') line('small', 'Restart run for the full effect.');
    row.setAttribute('aria-describedby', tip.id);

    // Touch the panel edge so the pointer can cross without a dead zone.
    const rect = row.getBoundingClientRect();
    const edge = root.getBoundingClientRect().left;
    const beside = edge >= 240;
    tip.style.width = Math.min(330, (beside ? edge : innerWidth) - 16) + 'px';
    tip.style.right = (beside ? Math.floor(innerWidth - edge) : 8) + 'px';
    tip.hidden = false;
    const height = tip.offsetHeight;
    const y = beside ? rect.top + (rect.height - height) / 2
      : rect.top > innerHeight / 2 ? rect.top - height : rect.bottom;
    tip.style.top = Math.max(8, Math.min(y, innerHeight - height - 8)) + 'px';
  }

  // A brief grace period lets the pointer travel diagonally across adjacent
  // rows or the folder indent on its way to the explanation.
  root.addEventListener('pointerover', event => {
    if (event.buttons || event.pointerType === 'touch') return;
    const row = event.target.closest('[data-path]');
    if (!byRow.has(row) || row.contains(event.relatedTarget)) return;
    clearTimeout(timer);
    if (row !== active) timer = setTimeout(() => show(row), 150);
  });
  root.addEventListener('pointerout', event => {
    const row = event.target.closest('[data-path]');
    if (!row || row.contains(event.relatedTarget)) return;
    clearTimeout(timer);
    timer = setTimeout(dismiss, 180);
  });
  tip.addEventListener('pointerenter', () => clearTimeout(timer));
  tip.addEventListener('pointerleave', dismiss);
  for (const action of ['pointerdown', 'keydown', 'wheel', 'scroll', 'input', 'resize', 'blur']) {
    window.addEventListener(action, dismiss, { capture: true, passive: true });
  }
}
