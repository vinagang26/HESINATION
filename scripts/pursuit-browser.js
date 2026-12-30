// Headless integration smoke test. Inject only into this temporary Vite server.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { checkLab } from './pursuit-lab-check.js';

async function smoke(visual) {
  const check = (ok, name) => { if (!ok) throw Error(name); };
  const press = (code, key = code) => window.dispatchEvent(new KeyboardEvent('keydown',
    { code, key, cancelable: true, bubbles: true }));
  const choose = mode => {
    const buttons = document.querySelectorAll('#main-menu button');
    buttons[0].click();
    buttons[mode === 'main' ? 2 : 3].click();
  };
  let now = performance.now();
  const draw = () => frame(now += 40);
  const samples = {};
  async function measure(mode) {
    const times = [];
    let last;
    input.state.gas = true;
    for (let i = 0; i < 75; i++) {
      const t = await new Promise(requestAnimationFrame);
      if (i >= 15) times.push(t - last);
      last = t;
      frame(now += 1000 / 60);
    }
    times.sort((a, b) => a - b);
    samples[mode] = { median: times[29], p95: times[56], max: times.at(-1), draws: renderer.info.render.calls };
  }
  press('KeyB');
  check(!pursuitLab.active && document.querySelector('#lab').hidden && game.state === 'MENU', 'title owns menu');
  choose('main');
  draw();
  check(game.state === 'CINEMATIC' && opening.cop.visible && siren.tone, 'Main opening');
  press('Enter');
  check(game.playing && drive.speed * 3.6 === 200 && cop.gap === 70, 'rolling launch');
  await measure('main');
  press('KeyF');
  draw();
  check(document.getElementById('pursuit-guide').textContent.includes('Patrol'), 'driver diagnostics');
  press('KeyF');
  press('Backquote');
  check(document.getElementById('tuning').textContent.includes('commitmentSeconds'), 'driver tuning');
  press('Backquote');
  press('KeyC');
  draw();
  check(!mirror.hidden, 'cockpit mirror');
  press('ArrowDown');
  draw();
  check(mirror.hidden && look.down, 'plate view');
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowDown' }));
  press('KeyC');
  press('ArrowLeft');
  draw();
  check(look.angle !== 0, 'chase side view');
  press('Escape');
  const distance = cop.drive.distance;
  draw();
  check(game.paused && distance === cop.drive.distance && audio.paused, 'pause');
  press('KeyB');
  check(!pursuitLab.active && document.querySelector('#lab').hidden && game.paused, 'pause menu owns keys');
  press('Escape');
  draw();
  check(game.playing && !audio.paused, 'resume');
  input.clear();
  input.state.brake = true;
  for (let i = 0; i < 1200 && game.playing; i++) simulate(1 / 120, 1 / 120);
  draw();
  check(cop.caught && game.state === 'END' && !document.getElementById('caught').hidden, 'capture');
  press('KeyB');
  document.querySelector('#open-pursuit').click();
  draw();
  draw();
  check(pursuitLab.replay.endTick > 0 && game.state === 'END', 'Lab clock at gameplay end');
  press('KeyB');
  draw();
  check(game.state === 'END' && !hud.hidden && !document.querySelector('#caught').hidden, 'restore end state');
  press('KeyR');
  check(game.playing && !cop.caught && cop.held === 0 && cop.gap === 70, 'Main retry');
  const mainLab = checkLab({ check, draw, press, visual });
  game.pause();
  game.toMenu();
  choose('endless');
  check(game.playing && drive.speed * 3.6 === 200, 'Endless launch');
  await measure('endless');
  check(!cop && !run.patrol && !siren.tone && document.getElementById('police-stars').hidden &&
    document.getElementById('police-pulse').hidden && document.getElementById('cop-gap').hidden, 'police-free');
  game.pause();
  document.querySelector('input[name=assists][value=off]').click();
  game.resume();
  const endlessLab = checkLab({ check, draw, press });
  game.pause();
  game.toMenu();
  choose('main');
  game.skip();
  draw();
  check(cop && siren.tone && game.playing && !document.getElementById('police-stars').hidden, 'return to Main');
  check(renderer.getContext().getError() === 0, 'WebGL error');
  return { samples, width: innerWidth, height: innerHeight, mainLab, endlessLab };
}

const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = await mkdtemp(join(tmpdir(), 'patrol-check-'));
let browser, timer;
const report = Promise.withResolvers();
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'patrol-check', enforce: 'pre',
    configureServer(server) {
      server.middlewares.use('/__result', async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        res.end();
        report.resolve(body);
      });
    },
    transform(code, id) {
      if (!id.endsWith('/src/main.js')) return;
      // The brake-to-capture fixture needs an open line. Other random
      // roads can legitimately produce a pass or crash before a hold.
      code = "import { seededRandom } from './lab/labCourse.js';\n" +
        code.replace('fromMenu ? opening : null)', 'fromMenu ? opening : null, seededRandom(4))');
      return code.replace('renderer.setAnimationLoop(frame);', `
        const checkLab = ${checkLab.toString()};
        const result = await (${smoke.toString()})(${!!process.env.VISUAL}).catch(error => ({error: error.stack}));
        await fetch('/__result', {method: 'POST', body: JSON.stringify(result)});
      `);
    },
  }],
});
try {
  await server.listen();
  browser = spawn(chrome, ['--headless', '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--window-size=1280,720', '--enable-unsafe-swiftshader', '--user-data-dir=' + profile, server.resolvedUrls.local[0]]);
  browser.stderr.on('data', data => { if (/CONSOLE|WebGL|shader/i.test(data)) console.error(String(data).slice(0, 500)); });
  browser.on('error', report.reject);
  timer = setTimeout(() => report.reject(Error('Browser timeout')), 90000);
  const result = JSON.parse(await report.promise);
  if (result.error) throw Error(result.error);
  if (result.mainLab.preview) {
    console.log(result.mainLab.preview);
    delete result.mainLab.preview;
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  clearTimeout(timer);
  if (browser?.pid && browser.exitCode === null) {
    const closed = new Promise(resolve => browser.once('close', resolve));
    browser.kill();
    await closed;
  }
  await server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
