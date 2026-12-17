import { Scene } from 'three';
import { DriveSound } from './sound.js';
import { Wind } from './wind.js';
import { handling, camera, wind, sound, rules, traffic, lights, laneCount } from './config.js';
import { Chase } from './chase.js';
import { rollingDrive } from './path.js';
import { keyboard } from './input.js';
import { loadAMG } from './amg.js';
import { setupLighting } from './lighting.js';
import { buildHighway } from './highway.js';
import { Traffic } from './traffic.js';
import { fleet } from './vehicles.js';
import { pathOverlay } from './pathOverlay.js';
import { showHUD } from './hud.js';

const status = document.getElementById('status');

async function start() {
  const scene = new Scene();
  const renderer = setupLighting(scene, document.querySelector('canvas'));
  const chase = new Chase(camera, wind);
  scene.add(chase.camera);
  const streaks = new Wind(chase.camera, wind);
  const audio = new DriveSound(sound);
  if (import.meta.hot) {
    import.meta.hot.accept('./config.js', next => {
      if (!next) return;
      if (next.laneCount !== laneCount) return location.reload();
      Object.assign(handling, next.handling);
      Object.assign(camera, next.camera);
      Object.assign(wind, next.wind);
      Object.assign(sound, next.sound);
      Object.assign(rules, next.rules);
      Object.assign(traffic, next.traffic);
      Object.assign(lights, next.lights);
      streaks.configure();
      audio.configure();
    });
  }
  const input = keyboard();
  const moveRoad = buildHighway(scene);
  const moveTraffic = fleet(scene);
  const line = pathOverlay(scene);
  const moveCar = await loadAMG(scene);

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight, false);
    chase.resize(innerWidth / innerHeight);
  }
  window.addEventListener('resize', resize);
  resize();

  // Restart only the run state. Keep the GLB, renderer, pooled cars, key
  // listeners and audio graph alive across attempts.
  let drive, run, last, restartAt, forced = null;
  function restart() {
    last = undefined;
    restartAt = Infinity;
    drive = rollingDrive();
    run = new Traffic(Math.random, forced, drive);
    chase.reset();
    chase.x = drive.x;
    audio.setCrashed(false);
  }
  restart();
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const choice = /^(?:Digit|Numpad)([0-4])$/.exec(event.code);
    if (choice) {
      forced = [null, 'easy', 'medium', 'hard', 'mix'][Number(choice[1])];
      if (!run.hit && forced !== run.clock.forced) run.force(forced, drive);
    }
    if (event.code === 'KeyL') line.visible = !line.visible;
    if (event.code === 'KeyP') {
      const pattern = document.getElementById('pattern');
      pattern.hidden = !pattern.hidden;
    }
    if (event.code === 'KeyR' && run.hit && performance.now() >= restartAt) restart();
  });
  document.addEventListener('visibilitychange', () => { last = undefined; });

  function frame(time) {
    if (!run.hit) {
      const elapsed = last === undefined ? 0 : Math.max(0, (time - last) / 1000);
      const dt = Math.min(elapsed, 0.08);
      last = time;
      // Test every physics substep, stopping at the first overlap.
      const steps = Math.ceil(dt * 120);
      for (let i = 0; i < steps; i++) {
        const before = drive.distance;
        drive.step(dt / steps, input);
        run.step(dt / steps, drive, drive.distance - before, elapsed / steps);
        if (run.hit) {
          restartAt = performance.now() + rules.freezeSeconds * 1000;
          audio.setCrashed(true);
          break;
        }
      }
      moveRoad(drive.distance);
      moveTraffic(run.cars);
      moveCar(drive);
      chase.update(dt, drive);
      streaks.update(drive.distance, chase.windStrength);
      audio.update(dt, drive);
    }
    if (line.visible) line.update(run);
    showHUD(drive, run, time >= restartAt);
    renderer.render(scene, chase.camera);
  }
  frame(performance.now());
  status.remove();
  document.getElementById('hud').hidden = false;
  renderer.setAnimationLoop(frame);
}

start().catch(error => {
  status.textContent = 'Unable to start the drive. Check the browser console.';
  console.error(error);
});
