// Run with node scripts/gear-hud.js. Set CHROME if Chrome is installed elsewhere.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';
import { startSpeedKmh } from '../src/config.js';

// Injected into start() in memory so the test exercises the real frame and R handlers.
async function trace() {
  const rows = [];
  const paths = await Promise.all(handling.gearbox.redlineKmh.map(async (_, i) => {
    const svg = await (await fetch('/hud/digit-' + (i + 1) + '.svg')).text();
    return new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('path').getAttribute('d');
  }));
  function sample(label) {
    const gear = document.getElementById('current-gear');
    rows.push({
      label, kmh: drive.speed * 3.6, gear: drive.gear,
      digit: paths.indexOf(gear.querySelector('path').getAttribute('d')) + 1,
      aria: gear.getAttribute('aria-label'), hit: !!run.hit,
    });
  }
  let time = performance.now();
  clock.resync();
  frame(time);
  sample('start');
  input.state.brake = true;
  for (let i = 1; i <= 600; i++) {
    frame(time + i * 1000 / 120);
    if (i % 60 === 0) sample(i / 120);
    else if (Math.round(drive.speed * 3.6) === 64 && !rows.some(r => r.label === '64 km/h')) sample('64 km/h');
  }
  input.state.brake = false;
  input.state.gas = true;
  time += 5000;
  for (let i = 1; i <= 1200 && !run.hit; i++) frame(time + i * 50);
  if (!run.hit) throw Error('No collision');
  sample('impact');
  frame(restartAt - rules.freezeSeconds * 500);
  sample('mid-freeze');
  frame(restartAt);
  sample('end-freeze');
  const ready = restartAt;
  performance.now = () => ready;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
  delete performance.now;
  frame(performance.now());
  sample('restart');
  document.body.textContent = JSON.stringify(rows);
}

const server = await createServer({
  server: { host: '127.0.0.1' },
  plugins: [{
    name: 'gear-hud-test', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.js')) return;
      // Skip 3D assets and rendering, keep simulation, settings and the SVG cluster.
      return code
        .replace('const scene =', `localStorage.setItem('hesination.settings', JSON.stringify({
          transmission: location.search.slice(1), motionBlur: 'off', fps: 0
        }))
        const scene =`)
        .replace('new Traffic(Math.random', 'new Traffic(() => 0.42')
        .replace('loadAMG(scene)', '({moveCar(){}, driverAnchor: scene, glass: [], toggleWheelDebug(){}})')
        .replace('dirty = false;', 'return;')
        .replace('renderer.setAnimationLoop(frame);', 'await (' + trace.toString() + ')();');
    },
  }],
});
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
await server.listen();
const profile = await mkdtemp(join(tmpdir(), 'gear-hud-'));
try {
  for (const mode of ['auto', 'manual']) {
    const { stdout } = await promisify(execFile)(chrome, [
      '--headless', '--no-first-run', '--no-default-browser-check', '--enable-unsafe-swiftshader',
      '--user-data-dir=' + join(profile, mode), '--dump-dom', '--virtual-time-budget=20000',
      server.resolvedUrls.local[0] + '?' + mode,
    ], { timeout: 60000 });
    const rows = JSON.parse(stdout.match(/<body>(\[.*\])<\/body>/)?.[1] ?? 'null');
    assert.ok(rows, 'Headless HUD trace did not finish');
    console.log(mode);
    console.table(rows);
    const at = label => rows.find(row => row.label === label);
    for (const row of rows) {
      assert.equal(row.digit, row.gear);
      assert.equal(row.aria, 'Gear ' + row.gear);
    }
    assert.equal(at('64 km/h').gear, mode === 'auto' ? 2 : 5);
    assert.equal(at(5).kmh, 0);
    assert.equal(at(5).gear, mode === 'auto' ? 1 : 5);
    assert.ok(at('impact').hit);
    for (const label of ['mid-freeze', 'end-freeze']) {
      assert.deepEqual(at(label), { ...at('impact'), label });
    }
    assert.equal(at('start').kmh, startSpeedKmh);
    assert.equal(at('start').gear, 5);
    assert.deepEqual(at('restart'), { ...at('start'), label: 'restart', hit: false });
  }
} finally {
  await server.close();
  await rm(profile, { recursive: true, force: true });
}
