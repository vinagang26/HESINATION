import {
  SCENARIOS, PARAM_RANGES, DT,
  getScenario, presetConfig, createScenarioSession,
} from './scenarios.js';
import { ReplayBuffer, PLAYBACK_SPEEDS, captureFrame, hydrateCars } from './replay.js';
import { FeintRecognizer, FEINT_LABELS } from './feint.js';
import { PursuitCameras, PURSUIT_CAMERAS } from './cameras.js';
import { PursuitOverlays, OVERLAY_ITEMS } from './overlays.js';
import { buildTelemetry } from './telemetry.js';
import { comparisonUI } from './comparisonUI.js';
import { pursuitInput } from './input.js';

const SLIDER_FIELDS = [
  ['playerSpeedKmh', 'Player km/h'],
  ['policeSpeedKmh', 'Police km/h'],
  ['policeTopSpeedKmh', 'Police cap km/h'],
  ['startGapM', 'Start gap m'],
  ['playerX', 'Player X m'],
  ['policeX', 'Police X m'],
  ['reactionSeconds', 'Reaction s'],
  ['prediction', 'Prediction'],
  ['commitmentSeconds', 'Commitment s'],
  ['reconsider', 'Reconsider'],
  ['precision', 'Precision'],
  ['errorChance', 'Error chance'],
  ['risk', 'Risk'],
  ['recovery', 'Recovery'],
  ['stability', 'Stability'],
  ['perceptionHz', 'Perception Hz'],
  ['memorySeconds', 'Memory s'],
  ['lateralAccel', 'Patrol lat accel'],
  ['turnInTime', 'Patrol turn-in s'],
  ['brakeDeceleration', 'Patrol brake'],
  ['breakaway', 'Slip breakaway'],
  ['drift', 'Oversteer drift'],
  ['yawDeg', 'Slip yaw deg'],
  ['simSpeed', 'Sim speed ×'],
  ['replaySeconds', 'Replay buffer s'],
];

const css = `
  #pursuit-lab {
    position: fixed;
    left: 2vw;
    top: 4dvh;
    width: min(370px, 44vw);
    display: flex;
    flex-direction: column;
    max-height: calc(96dvh - 82px);
    scrollbar-width: thin;
    z-index: 12;
    font-size: 11px;
    line-height: 1.45;
    padding-right: 6px;
    pointer-events: auto;
    text-shadow: 0 1px 6px #000c;
  }
  #pursuit-lab[hidden], body:has(#pause:not([hidden])) #pursuit-lab { display: none !important; }
  #pl-tools { min-height: 0; overflow-y: auto; scrollbar-width: thin; }
  #pursuit-lab .pl-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    border-bottom: 1px solid #fff3; padding-bottom: 4px; margin-bottom: 6px;
  }
  #pursuit-lab .pl-tabs { display: flex; gap: 10px; }
  #pursuit-lab button {
    opacity: 0.45; padding: 2px 0; transition: opacity 150ms ease;
    cursor: pointer; font: inherit; letter-spacing: inherit; text-transform: inherit;
  }
  #pursuit-lab button:hover { opacity: 0.7; }
  #pursuit-lab button[aria-pressed=true], #pursuit-lab button.active { opacity: 1; }
  #pursuit-lab details { border-bottom: 1px solid #fff2; padding: 4px 0; }
  #pursuit-lab summary {
    cursor: pointer; opacity: 0.85; list-style: none; user-select: none;
    display: flex; justify-content: space-between; align-items: center;
  }
  #pursuit-lab summary::after { content: '+'; opacity: 0.5; }
  #pursuit-lab details[open] summary::after { content: '−'; }
  #pursuit-lab .pl-row { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 4px 0; align-items: center; }
  #pursuit-lab select, #pursuit-lab input[type=number] {
    background: #0007; color: #fff; border: 0; border-bottom: 1px solid #fff5;
    font: inherit; padding: 2px 4px; text-transform: none;
  }
  #pursuit-lab select { max-width: 100%; }
  #pursuit-lab input[type=number] { width: 8ch; }
  #pursuit-lab .pl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; margin: 4px 0; }
  #pursuit-lab .pl-param { display: grid; grid-template-columns: 1fr auto; gap: 2px 6px; align-items: center; margin: 2px 0; }
  #pursuit-lab .pl-param input[type=range] {
    grid-column: 1 / -1; width: 100%; height: 14px; margin: 0 0 2px;
  }
  #pursuit-lab .pl-tele { display: grid; grid-template-columns: auto 1fr; gap: 1px 10px; margin: 4px 0; }
  #pursuit-lab .pl-tele span:first-child { opacity: 0.55; }
  #pursuit-lab .pl-tele span:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  #pursuit-lab .pl-check { display: flex; align-items: center; gap: 5px; opacity: 0.75; cursor: pointer; text-transform: none; }
  #pursuit-lab .pl-check input { accent-color: white; }
  #pursuit-lab .pl-result { text-transform: none; letter-spacing: .03em; overflow-wrap: anywhere; }
  #pursuit-lab .pl-comp td:not(:first-child) { text-align: right; }
  #pursuit-lab .pl-comp tr:first-child { font-weight: 800; }
  #pursuit-lab .pl-events { display: flex; flex-direction: column; gap: 4px; margin: 4px 0; max-height: 180px; overflow-y: auto; }
  #pursuit-lab .pl-evt { border-left: 1px solid #fff5; padding-left: 6px; font-size: 10px; text-transform: none; letter-spacing: 0.03em; }
  #pursuit-lab .pl-evt.ok { border-left-color: #fff; }
  #pursuit-lab .pl-evt button { text-align: left; font-size: 10px; opacity: 0.85; text-transform: uppercase; margin-right: 6px; }
  #pursuit-lab .pl-comp { width: 100%; border-collapse: collapse; font-size: 10px; margin: 4px 0; text-transform: none; letter-spacing: 0.02em; }
  #pursuit-lab .pl-comp th, #pursuit-lab .pl-comp td { text-align: left; padding: 2px 4px 2px 0; border-bottom: 1px solid #fff2; }
  #pursuit-lab .pl-note { opacity: 0.65; text-transform: none; letter-spacing: 0.03em; font-size: 10px; margin: 2px 0; }
  #pl-telemetry-dock {
    position: fixed;
    right: 2vw;
    top: 4dvh;
    width: min(310px, 33vw);
    max-height: calc(96dvh - 100px);
    overflow-y: auto;
    z-index: 11;
    pointer-events: none;
    font-size: 10px;
    line-height: 1.4;
    text-shadow: 0 1px 6px #000d;
  }
  #pl-telemetry-dock[hidden], body:has(#pause:not([hidden])) #pl-telemetry-dock { display: none !important; }
  #pl-telemetry-dock .pl-tele { display: grid; grid-template-columns: auto 1fr; gap: 1px 10px; }
  #pl-telemetry-dock .pl-tele span:nth-child(odd) { opacity: .8; }
  #pl-telemetry-dock .pl-tele span:nth-child(even) { text-align: right; font-variant-numeric: tabular-nums; }
  #pl-telemetry-dock, #pursuit-lab, #pl-replay-bar { text-shadow: 0 1px 3px #000, 0 1px 6px #000; }
  body:has(#pursuit-lab:not([hidden])) > canvas { opacity: .76; }
  #pl-telemetry-dock { pointer-events: auto; font-size: 11px; letter-spacing: .065em; }
  #pl-status { letter-spacing: .04em; }
  #pl-rp-speeds { display: flex; gap: 9px; }
  #pl-feint-indicator {
    position: fixed;
    left: 50%;
    top: 26%;
    transform: translateX(-50%);
    text-align: center;
    pointer-events: none;
    z-index: 13;
    transition: opacity 150ms ease;
    text-shadow: 0 2px 12px #000d;
  }
  #pl-feint-indicator[hidden] { display: none !important; }
  #pl-feint-indicator strong {
    display: block;
    font-size: clamp(28px, 4.2vw, 56px);
    font-weight: 800;
    font-style: italic;
    letter-spacing: -0.04em;
    line-height: 1;
  }
  #pl-feint-indicator small {
    display: block;
    margin-top: 4px;
    font-size: 11px;
    opacity: 0.78;
    letter-spacing: 0.1em;
  }
  #pl-replay-bar {
    position: fixed;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    width: min(640px, 90vw);
    z-index: 12;
    pointer-events: auto;
    font-size: 11px;
    text-shadow: 0 1px 6px #000d;
    text-align: center;
  }
  #pl-replay-bar[hidden], body:has(#pause:not([hidden])) #pl-replay-bar { display: none !important; }
  #pl-replay-bar input[type=range] { width: 100%; margin: 2px 0; height: 18px; }
  #pl-replay-bar .pl-row { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; align-items: center; }
  #pl-replay-bar button { opacity: 0.55; cursor: pointer; font: inherit; letter-spacing: inherit; text-transform: inherit; }
  #pl-replay-bar button:hover { opacity: 0.8; }
  #pl-replay-bar button[aria-pressed=true] { opacity: 1; }
`;

export function createPursuitLab(getGame, onSwitchToDriving, onCloseAll) {
  let active = false;
  let scenarioId = 'feint-benchmark';
  let config = presetConfig(scenarioId);
  let session = null;
  const replay = new ReplayBuffer(config.replaySeconds, 120);
  const feint = new FeintRecognizer();
  const cameras = new PursuitCameras();
  let overlays = null;
  let simAccum = 0;
  let lastUiSync = 0;
  let lastFrame = null, lastTimestamp = null;
  let livePaused = false, audioPaused = false;
  const input = pursuitInput({
    active: () => active, canDrive: () => !livePaused && !replay.active,
    shortcut, pause,
  });

  const style = document.createElement('style');
  style.textContent = css;
  const root = document.createElement('aside');
  root.id = 'pursuit-lab';
  root.hidden = true;

  const teleDock = document.createElement('aside');
  teleDock.id = 'pl-telemetry-dock';
  teleDock.hidden = true;
  teleDock.innerHTML = '<div class="pl-tele"></div>';

  const indicator = document.createElement('div');
  indicator.id = 'pl-feint-indicator';
  indicator.hidden = true;
  indicator.innerHTML = '<strong>FEINT</strong><small></small>';

  const replayBar = document.createElement('div');
  replayBar.id = 'pl-replay-bar';
  replayBar.hidden = true;

  root.innerHTML = `
    <div class="pl-head">
      <div class="pl-tabs">
        <button type="button" id="pl-tab-driving">Driving Lab</button>
        <button type="button" id="pl-tab-pursuit" aria-pressed="true">Pursuit Lab</button>
      </div>
      <button type="button" id="pl-close">Close · B</button>
    </div>
    <div class="pl-row">
      <select id="pl-preset" aria-label="Scenario preset"></select>
    </div>
    <div class="pl-row">
      <button type="button" id="pl-restart" aria-pressed="true">Retry · R</button>
      <button type="button" id="pl-pause">Pause · Esc</button>
      <button type="button" id="pl-toggle-replay">Replay</button>
    </div>
    <div id="pl-status"></div>
    <div id="pl-tools">
    <div id="pl-desc" class="pl-note"></div>
    <div class="pl-row">
      <label class="pl-check"><input type="checkbox" id="pl-capture"> Capture</label>
      <label class="pl-check"><input type="checkbox" id="pl-traffic"> Traffic</label>
      <label class="pl-check"><input type="checkbox" id="pl-autoplay"> Scripted</label>
      <select id="pl-sector" aria-label="Traffic sector">
        <option value="flatOut">Flat Out</option>
        <option value="mediumDense">Medium Dense</option>
        <option value="dense">Dense</option>
      </select>
    </div>
    <div class="pl-row">
      <label>Seed <input type="number" id="pl-seed" min="1" max="2147483647"></label>
      <label>Traffic <input type="number" id="pl-tseed" min="1" max="2147483647"></label>
      <span id="pl-setup" class="pl-note"></span>
    </div>
    <details open>
      <summary>Cameras</summary>
      <div class="pl-row" id="pl-cameras"></div>
    </details>
    <details>
      <summary>Overlays</summary>
      <div class="pl-row">
        <button type="button" id="pl-ov-all">All on</button>
        <button type="button" id="pl-ov-none">All off</button>
      </div>
      <div class="pl-grid" id="pl-overlays"></div>
    </details>
    <details>
      <summary>Parameters <span id="pl-pending"></span></summary>
      <div class="pl-note">Vehicle and officer edits apply on Retry. Speed × and buffer apply immediately.</div>
      <div id="pl-params"></div>
    </details>
    <details open>
      <summary>Timeline · seek <span id="pl-feint-count"></span></summary>
      <div class="pl-events" id="pl-events"></div>
    </details>
    <details id="pl-compare" open></details>
    </div>
  `;

  replayBar.innerHTML = `
    <div class="pl-row">
      <button type="button" id="pl-rp-live">Live</button>
      <button type="button" id="pl-rp-pause">Pause</button>
      <button type="button" id="pl-rp-prev">◀</button>
      <button type="button" id="pl-rp-next">▶</button>
      <span id="pl-rp-speeds"></span>
      <span id="pl-rp-info" class="pl-note"></span>
    </div>
    <input type="range" id="pl-rp-scrub" min="0" max="0" value="0" aria-label="Replay timeline">
  `;

  const el = sel => root.querySelector(sel);
  const rEl = sel => replayBar.querySelector(sel);

  const clearComparison = comparisonUI(el('#pl-compare'), replay, pause);

  // Populate scenario selector
  const presetSel = el('#pl-preset');
  for (const s of SCENARIOS) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name;
    presetSel.append(opt);
  }

  // Populate camera buttons
  const camWrap = el('#pl-cameras');
  for (const c of PURSUIT_CAMERAS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = c.label;
    btn.dataset.cam = c.id;
    btn.onclick = () => {
      cameras.setMode(c.id);
      btn.blur();
      syncButtons();
    };
    camWrap.append(btn);
  }

  // Populate overlay checkboxes
  const ovWrap = el('#pl-overlays');
  const ovChecks = new Map();
  for (const item of OVERLAY_ITEMS) {
    const label = document.createElement('label');
    label.className = 'pl-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.onchange = () => {
      overlays?.setFlags({ [item.id]: cb.checked });
      cb.blur();
    };
    ovChecks.set(item.id, cb);
    label.append(cb, ' ', item.label);
    ovWrap.append(label);
  }

  // Populate parameter sliders
  const paramWrap = el('#pl-params');
  const paramControls = new Map();
  for (const [key, labelText] of SLIDER_FIELDS) {
    const [min, max, step] = PARAM_RANGES[key];
    const row = document.createElement('div');
    row.className = 'pl-param';
    const label = document.createElement('span');
    label.textContent = labelText;
    const out = document.createElement('span');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.setAttribute('aria-label', labelText);
    slider.min = min;
    slider.max = max;
    slider.step = step;
    slider.oninput = () => {
      const v = Number(slider.value);
      config[key] = v;
      out.textContent = String(v);
      if (key === 'replaySeconds') {
        replay.setMaxSeconds(v);
        renderEvents();
        clearComparison();
        syncReplayBar();
      } else if (key !== 'simSpeed') {
        el('#pl-pending').textContent = SLIDER_FIELDS.some(([k]) =>
          k !== 'simSpeed' && k !== 'replaySeconds' && config[k] !== session.config[k]) ? 'Retry to apply' : '';
      }
    };
    row.append(label, out, slider);
    paramWrap.append(row);
    paramControls.set(key, { slider, out });
  }

  // Populate replay speed buttons
  const speedsWrap = rEl('#pl-rp-speeds');
  for (const sp of PLAYBACK_SPEEDS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = sp.toFixed(2) + '×';
    btn.dataset.speed = String(sp);
    btn.onclick = () => {
      replay.setSpeed(sp);
      btn.blur();
      syncReplayBar();
    };
    speedsWrap.append(btn);
  }

  function mount() {
    if (root.isConnected) return;
    document.head.append(style);
    document.body.append(root, teleDock, indicator, replayBar);
  }

  function ensureOverlays() {
    const scene = getGame()?.scene;
    if (scene && !overlays) {
      overlays = new PursuitOverlays(scene);
    }
  }

  function recordCurrent(evt) {
    const extra = evt ? [{
      kind: 'inference', label: FEINT_LABELS[evt.classification], classification: evt.classification,
      reason: evt.reason, reversalTime: evt.reversalTime,
    }] : [];
    const first = replay.events[0];
    lastFrame = captureFrame(session, feint.events, feint.activeIndicator, extra);
    replay.record(lastFrame);
    if (lastFrame.extraEvents.length || first !== replay.events[0]) renderEvents();
  }

  function resetScenario(nextId = scenarioId, customOverrides = null) {
    scenarioId = nextId;
    config = presetConfig(scenarioId, customOverrides ?? {
      replaySeconds: config.replaySeconds, simSpeed: config.simSpeed,
    });
    if (!getScenario(scenarioId).script) config.autoPlay = false;
    const game = getGame();
    session = createScenarioSession(scenarioId, config, { ...game.driving, inside: game.inside });
    replay.reset();
    replay.setMaxSeconds(config.replaySeconds);
    feint.reset();
    simAccum = 0;
    lastTimestamp = null;
    livePaused = false;
    input.clear();
    clearComparison();
    el('#pl-tools').scrollTop = 0;
    el('#pl-pending').textContent = '';
    recordCurrent(null);
    syncControls();
    syncReplayBar();
    renderTelemetry(lastFrame);
  }

  function syncControls() {
    presetSel.value = scenarioId;
    const { driving } = session.experiment;
    el('#pl-setup').textContent = (driving.manual ? 'Manual' : 'Auto') + ' · assists ' + (driving.assists ? 'on' : 'off');
    el('#pl-desc').textContent = getScenario(scenarioId).description;
    el('#pl-capture').checked = config.captureEnabled;
    el('#pl-traffic').checked = config.trafficEnabled;
    el('#pl-autoplay').checked = config.autoPlay;
    el('#pl-autoplay').disabled = !getScenario(scenarioId).script;
    el('#pl-sector').value = config.sector;
    el('#pl-seed').defaultValue = el('#pl-seed').value = config.seed;
    el('#pl-tseed').defaultValue = el('#pl-tseed').value = config.trafficSeed;
    for (const [key, { slider, out }] of paramControls) {
      slider.value = config[key];
      out.textContent = String(config[key]);
    }
    syncButtons();
  }

  function syncButtons() {
    for (const btn of camWrap.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', btn.dataset.cam === cameras.mode);
    }
    el('#pl-toggle-replay').textContent = replay.active ? 'Return to live' : 'Replay';
    el('#pl-toggle-replay').setAttribute('aria-pressed', replay.active);
  }

  function syncReplayBar() {
    const ended = lastFrame.hit || lastFrame.cop.caught;
    const paused = replay.active ? replay.paused : livePaused;
    const mode = replay.active ? paused ? 'Replay paused' : 'Replay playing' :
      ended ? lastFrame.hit ? 'Crash' : 'Captured' : paused ? 'Live paused' : 'Live';
    const current = replay.active ? replay.current : lastFrame;
    el('#pl-status').textContent = mode + ' · ' + current.time.toFixed(3) + ' s · tick ' + current.tick +
      (replay.invalidReason ? ' · retry required' : replay.frames[0]?.tick > 0 ? ' · start lost' : '') +
      (cameras.playerOnly(current.cop) ? ' · player view · use Police for patrol' : '');
    el('#pl-pause').disabled = !replay.active && ended;
    el('#pl-pause').textContent = !replay.active && ended ? 'Ended' : paused ? 'Play · Esc' : 'Pause · Esc';
    replayBar.hidden = !active || !replay.active;
    if (replayBar.hidden) return;
    const scrub = rEl('#pl-rp-scrub');
    scrub.max = Math.max(0, replay.length - 1);
    scrub.value = replay.cursor;
    rEl('#pl-rp-pause').textContent = replay.paused ? 'Play' : 'Pause';
    rEl('#pl-rp-pause').setAttribute('aria-pressed', !replay.paused);
    for (const btn of speedsWrap.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', Number(btn.dataset.speed) === replay.speed);
    }
    const cur = replay.current;
    rEl('#pl-rp-info').textContent = cur
      ? `${cur.time.toFixed(2)} s · Frame ${replay.cursor + 1}/${replay.length} · tick ${cur.tick}`
      : 'Empty';
  }

  function renderTelemetry(frame) {
    const rows = buildTelemetry(frame, scenarioId, session.config.seed, session.config.captureEnabled, session.config.trafficSeed);
    const grid = teleDock.querySelector('.pl-tele');
    grid.replaceChildren();
    for (const [k, v] of rows) {
      const a = document.createElement('span');
      a.textContent = k;
      const b = document.createElement('span');
      b.textContent = v;
      grid.append(a, b);
    }
    const ind = frame?.activeFeint;
    indicator.hidden = !active || !ind;
    if (!indicator.hidden) {
      indicator.querySelector('strong').textContent = ind.label;
      indicator.querySelector('small').textContent =
        `Commit ${ind.commitmentDuration.toFixed(2)}s · Corr ${ind.correctionTime == null ? "—" : ind.correctionTime.toFixed(3) + "s"} · ${ind.observedAdvantage} · Conf ${Math.round(ind.confidence * 100)}%`;
    }
  }

  function renderEvents() {
    const list = el('#pl-events');
    list.replaceChildren();
    el('#pl-feint-count').textContent = replay.events.length;
    for (const evt of [...replay.events].reverse()) {
      const div = document.createElement('div');
      div.className = 'pl-evt' + (evt.classification === 'successful_deception' ? ' ok' : '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.tick = evt.tick;
      btn.dataset.kind = evt.kind;
      btn.textContent = evt.time.toFixed(3) + ' s · #' + evt.tick + ' · ' +
        (evt.classification ? 'Inferred · ' : '') + evt.label;
      btn.onclick = () => {
        if (replay.seekTick(evt.tick)) syncTransport();
        btn.blur();
      };
      div.append(btn);
      if (evt.reason) div.append(document.createTextNode(evt.reason));
      list.append(div);
    }
  }

  function syncTransport() {
    input.clear();
    lastTimestamp = null;
    syncButtons();
    syncReplayBar();
    renderTelemetry(replay.active ? replay.current : lastFrame);
  }

  function pause() {
    if (replay.active) replay.paused = true;
    else livePaused = true;
    syncTransport();
  }

  function togglePause() {
    if (replay.active) replay.togglePause();
    else if (!lastFrame.hit && !lastFrame.cop.caught) livePaused = !livePaused;
    syncTransport();
  }

  function toggleReplay() {
    if (replay.active) replay.exit();
    else replay.enter();
    syncTransport();
  }

  // Wire UI handlers
  el('#pl-tab-driving').onclick = () => { close(); onSwitchToDriving(); };
  el('#pl-close').onclick = () => { close(); onCloseAll(); };
  presetSel.onchange = () => { resetScenario(presetSel.value); presetSel.blur(); };
  el('#pl-restart').onclick = () => { resetScenario(scenarioId, config); el('#pl-restart').blur(); };
  el('#pl-toggle-replay').onclick = toggleReplay;
  el('#pl-pause').onclick = togglePause;
  el('#pl-capture').onchange = e => { config.captureEnabled = e.target.checked; resetScenario(scenarioId, config); e.target.blur(); };
  el('#pl-traffic').onchange = e => { config.trafficEnabled = e.target.checked; resetScenario(scenarioId, config); e.target.blur(); };
  el('#pl-autoplay').onchange = e => { config.autoPlay = e.target.checked; resetScenario(scenarioId, config); e.target.blur(); };
  el('#pl-sector').onchange = e => { config.sector = e.target.value; resetScenario(scenarioId, config); e.target.blur(); };
  for (const [selector, key] of [['#pl-seed', 'seed'], ['#pl-tseed', 'trafficSeed']]) {
    const field = el(selector);
    field.onchange = () => {
      const seed = Number(field.value) || 1;
      if (seed !== config[key]) resetScenario(scenarioId, { ...config, [key]: seed });
      else field.value = config[key];
      field.blur();
    };
  }
  el('#pl-ov-all').onclick = () => {
    overlays?.setAll(true);
    for (const cb of ovChecks.values()) cb.checked = true;
  };
  el('#pl-ov-none').onclick = () => {
    overlays?.setAll(false);
    for (const cb of ovChecks.values()) cb.checked = false;
  };
  rEl('#pl-rp-live').onclick = toggleReplay;
  rEl('#pl-rp-pause').onclick = togglePause;
  rEl('#pl-rp-prev').onclick = () => shortcut('BracketLeft');
  rEl('#pl-rp-next').onclick = () => shortcut('BracketRight');
  rEl('#pl-rp-scrub').oninput = e => {
    replay.paused = true;
    replay.seek(Number(e.target.value));
    syncTransport();
  };

  function open() {
    mount();
    ensureOverlays();
    active = true;
    root.hidden = false;
    teleDock.hidden = false;
    overlays?.setVisible(true);
    const game = getGame();
    game.input.clear();
    audioPaused = game.audio.paused;
    game.audio.setPaused(true);
    if (!session) resetScenario(scenarioId, config);
    else { syncControls(); syncTransport(); }
  }

  function close() {
    active = false;
    input.clear();
    root.hidden = teleDock.hidden = indicator.hidden = replayBar.hidden = true;
    overlays?.setVisible(false);
    replay.exit();
    livePaused = true;
    const game = getGame();
    game.input.clear();
    game.restoreView();
    game.audio.setPaused(audioPaused);
  }

  function shortcut(code) {
    if (code === 'KeyB') { close(); onCloseAll(); }
    else if (code === 'KeyR') resetScenario(scenarioId, config);
    else if (code === 'Escape') togglePause();
    else if (code === 'Space') {
      if (replay.active) togglePause();
      else toggleReplay();
    } else if (replay.active && (code === 'BracketLeft' || code === 'BracketRight')) {
      replay.stepFrame(code === 'BracketRight' ? 1 : -1);
      syncTransport();
    }
  }

  function stepSimulation(dt) {
    if (!active || !session || livePaused || replay.active || lastFrame.hit || lastFrame.cop.caught) return;
    simAccum += dt * config.simSpeed;
    if (simAccum >= DT - 1e-9 && el('#pl-compare-out').childElementCount) clearComparison();
    while (simAccum >= DT - 1e-9) {
      simAccum -= DT;
      const ended = session.step(DT, input.state);
      recordCurrent(feint.observe(session));
      if (ended) {
        simAccum = 0;
        syncReplayBar();
        break;
      }
    }
  }

  function getRenderSnapshot(nowMs) {
    if (!active || !session) return null;
    const elapsed = Math.min(0.08, Math.max(0, (nowMs - (lastTimestamp ?? nowMs)) / 1000));
    lastTimestamp = nowMs;
    if (replay.active) replay.advance(elapsed);
    else stepSimulation(elapsed);
    const frame = replay.active ? replay.current : lastFrame;
    if (!frame) return null;

    if (nowMs - lastUiSync > 50) {
      lastUiSync = nowMs;
      renderTelemetry(frame);
      syncReplayBar();
    }

    overlays?.setVisible(true);
    overlays?.update(replay.frames, replay.active ? replay.cursor : Math.max(0, replay.frames.length - 1),
      frame, cameras.tactical && !cameras.playerOnly(frame.cop));

    const cars = replay.active ? hydrateCars(frame) : session.run.cars;
    const copRender = {
      x: frame.cop.x,
      z: frame.cop.z,
      speed: frame.cop.speed,
      gap: frame.cop.gap,
      range: frame.cop.range,
      trend: frame.cop.trend,
      stars: frame.cop.stars,
      caught: frame.cop.caught,
      // A suspended unit still has a physical pose in the Lab.
      visible: true,
      zone: frame.cop.zone,
      input: frame.cop.input,
      drive: frame.cop,
      officer: frame.officer,
    };
    const driveRender = {
      ...frame.player,
      tune: session.drive.tune,
    };
    return { frame, drive: driveRender, cop: copRender, cars };
  }

  return {
    get active() { return active; },
    get replaying() { return replay.active; },
    get config() { return config; },
    get cameras() { return cameras; },
    get replay() { return replay; },
    get feint() { return feint; },
    open,
    close,
    get livePaused() { return livePaused; },
    invalidate(reason) {
      if (!session) return;
      replay.invalidReason = reason;
      clearComparison();
      if (active) pause();
    },
    getRenderSnapshot,
    resetScenario,
  };
}
