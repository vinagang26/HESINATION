import { COMPARE_VARIANTS, compareRecording } from './compare.js';
import { DT } from './scenarios.js';

const seconds = value => value == null ? '—' : value.toFixed(3) + ' s';
const metres = value => value.toFixed(2) + ' m';

function survival(row) {
  if (!row.delta) return '—';
  const { bound, seconds: value } = row.delta;
  const sign = bound === 'lower' ? '≥ ' : bound === 'upper' ? '≤ ' : '';
  return sign + (value > 0 ? '+' : '') + seconds(value);
}

const metrics = [
  ['Outcome', r => r.outcome === 'horizon' ? 'Still driving' : r.outcome],
  ['Observed to', r => seconds(r.survivalDuration)],
  ['Capture', r => seconds(r.captureTime)],
  ['Δ survival', survival],
  ['Player distance', r => metres(r.distance)],
  ['End bumper gap', r => metres(r.finalSeparation)],
  ['End range', r => metres(r.range)],
  ['Peak speed loss', r => r.speedLossKmh.toFixed(1) + ' km/h'],
  ['Officer brake', r => seconds(r.braking)],
  ['First commitment', r => seconds(r.firstCommitment)],
  ['All commitments', r => seconds(r.commitment)],
  ['Opposing motion', r => seconds(r.wrongWayTicks * DT)],
  ['Opposing travel', r => metres(r.opposingMetres)],
  ['Corrections', r => r.corrections],
  ['Last correction to motion', r => seconds(r.correctionTime)],
  ['Slide recovery', r => seconds(r.recoveryDuration)],
  ['Hold breaks', r => r.captureInterruptions],
  ['Contacts · player / civ', r => r.playerContacts + ' / ' + r.civilianContacts],
];

export function comparisonUI(root, replay, pause) {
  root.innerHTML = `
    <summary>Compare recording</summary>
    <div class="pl-row">
      <button id="pl-verify">Exact reproduction</button>
      <button id="pl-direct">Player · omit sell</button>
    </div>
    <div class="pl-row">
      <select id="pl-variant" aria-label="Officer variant"></select>
      <button id="pl-run-compare">Compare officer</button>
    </div>
    <div class="pl-note">Pauses here. Compares the full recording through the last live tick.</div>
    <div id="pl-compare-out" aria-live="polite"></div>`;
  const output = root.querySelector('#pl-compare-out');
  const variant = root.querySelector('select');
  for (const v of COMPARE_VARIANTS) variant.add(new Option(v.name, v.id));
  variant.value = 'patient';

  function line(text, style = 'pl-note') {
    const node = document.createElement('div');
    node.className = style;
    node.textContent = text;
    output.append(node);
  }
  function run(kind) {
    pause();
    const result = compareRecording(replay, kind, variant.value);
    const { verification, rows } = result;
    output.replaceChildren();
    line('Baseline ' + verification.status + ' · ' + verification.reason, 'pl-result');
    if (result.status !== 'VERIFIED') {
      line(result.status + ' · ' + (result.reason ?? 'No dependent results.'));
      root.scrollIntoView({ block: 'start' });
      return;
    }
    for (const change of result.changes) line(change, 'pl-result');
    const table = document.createElement('table');
    table.className = 'pl-comp';
    function row(title, values) {
      const tr = table.insertRow();
      for (const value of [title, ...values]) tr.insertCell().textContent = value;
    }
    row('Measure', rows.map(r => r.name));
    for (const [title, read] of metrics) row(title, rows.map(read));
    output.append(table);
    if (rows.some(r => r.outcome === 'horizon')) {
      line('Observed horizon only. Future inputs unknown. ≥ and ≤ mark survival bounds.');
    }
    if (!replay.experiment.config.captureEnabled) line('Capture disabled · holds are virtual.');
    if (kind === 'officer') line('Officer effect across the full run. Use Player to test the sell.');
    if (kind === 'player') line('One steering alternative. Later traffic and contact may differ.');
    root.scrollIntoView({ block: 'start' });
  }
  root.querySelector('#pl-verify').onclick = () => run('exact');
  root.querySelector('#pl-direct').onclick = () => run('player');
  root.querySelector('#pl-run-compare').onclick = () => run('officer');
  variant.onchange = () => { variant.blur(); output.replaceChildren(); };
  return () => output.replaceChildren();
}
