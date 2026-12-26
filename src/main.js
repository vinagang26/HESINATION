import { GameClock } from './clock.js';
import { pauseMenu } from './ui/pauseMenu.js';
import { settings } from './settings.js';
import { MathUtils, Scene } from 'three';
import { DriveSound } from './sound.js';
import { blurWorld, MotionBlur } from './motionBlur.js';
import { Wind } from './wind.js';
import { easeInSpeed } from './speedCues.js';
import { handling, camera, cockpit, wind, sound, rules, scoring, traffic, lights, laneCount, cluster } from './config.js';
import { Cockpit } from './cockpit.js';
import { Chase } from './chase.js';
import { rollingDrive } from './path.js';
import { isActionPress, keyboard } from './input.js';
import { loadAMG } from './amg.js';
import { setupLighting } from './lighting.js';
import { buildHighway } from './highway.js';
import { loadBest } from './scoring.js';
import { Traffic } from './traffic.js';
import { fleet } from './vehicles.js';
import { pathOverlay } from './pathOverlay.js';
import { loadCluster, configureCluster, showHUD, showStats, toggleStats, resetStats, scoreKey } from './hud.js';

const status = document.getElementById('status');

async function start() {
  if (import.meta.env.DEV) frame = (await import('./lab/labUI.js')).install(frame, () => ({ clock, input, audio, menu, streaks, restart, delay: ms => { restartAt += ms; } }));
  const scene = new Scene();
  const renderer = setupLighting(scene, document.querySelector('canvas'));
  const chase = new Chase(camera, wind);
  const blur = new MotionBlur();
  const { highSpeed } = chase;
  const debug = document.getElementById('debug');
  const speedGuide = document.getElementById('speed-guide');
  const vignette = document.getElementById('vignette');
  function configureVignette() {
    vignette.style.setProperty('--clear', camera.vignette.clear * 100 + '%');
  }
  configureVignette();
  scene.add(chase.camera);
  const streaks = new Wind(chase.camera, wind);
  const audio = new DriveSound(sound);
  const instruments = loadCluster(cluster);
  let dirty = true, options;
  if (import.meta.hot) {
    import.meta.hot.accept('./config.js', next => {
      if (!next) return;
      if (next.laneCount !== laneCount) return location.reload();
      Object.assign(handling, next.handling);
      if (camera.blur.antialiasSamples !== next.camera.blur.antialiasSamples) blur.disable();
      Object.assign(camera, next.camera);
      Object.assign(cockpit, next.cockpit);
      options?.refreshCockpit();
      dirty = true;
      Object.assign(wind, next.wind);
      Object.assign(sound, next.sound);
      Object.assign(rules, next.rules);
      Object.assign(scoring, next.scoring);
      // Fleet buffers use class identity as the key. Rebuild only if a
      // model definition changes, preserving the pool on other live edits.
      if (JSON.stringify(traffic.vehicles) !== JSON.stringify(next.traffic.vehicles)) return location.reload();
      Object.assign(traffic, next.traffic, { vehicles: traffic.vehicles });
      Object.assign(lights, next.lights);
      configureCluster(next.cluster);
      streaks.configure();
      configureVignette();
      audio.configure();
    });
  }
  const line = pathOverlay(scene);
  const [{ moveCar, driverAnchor, glass, toggleWheelDebug }] = await Promise.all([loadAMG(scene), instruments]);
  const seat = new Cockpit(cockpit, driverAnchor);
  const world = blurWorld(scene, chase.camera, seat.camera);
  const moveRoad = buildHighway(world);
  const moveTraffic = fleet(world);
  // Preview the same fraction of a turn without advancing the live head motion.
  const preview = Object.create(seat);
  let lookFraction = 0;
  const cameraKey = 'hesination.camera';
  const hud = document.getElementById('hud');
  let inside = false, showLine = false;
  try {
    inside = localStorage.getItem(cameraKey) === 'cockpit';
  } catch {
    // Start in chase when storage is unavailable.
  }

  function selectView() {
    for (const pane of glass) pane.visible = !inside;
    line.visible = showLine && !inside && !hud.classList.contains('hud-hidden');
    dirty = true;
  }
  selectView();

  function toggleHUD() {
    hud.classList.toggle('hud-hidden');
    selectView();
  }
  document.getElementById('hide-hud').addEventListener('click', toggleHUD);

  function resize() {
    blur.reset();
    dirty = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight, false);
    chase.resize(innerWidth / innerHeight);
    seat.resize(innerWidth / innerHeight);
  }
  window.addEventListener('resize', resize);
  resize();

  let drive, run, pausedAt, restartAt, forced = null;
  let best = loadBest();
  const clock = new GameClock();
  options = settings(offset => {
    chase.setFovOffset(offset);
    dirty = true;
  }, level => audio.setSfx(level), () => inside);
  const menu = pauseMenu(options, restart, paused => {
    input.clear();
    audio.setPaused(paused);
    dirty = true;
    if (paused) {
      pausedAt = performance.now();
      lookFraction = cockpit.lookLimit ? seat.look / cockpit.lookLimit : 0;
    } else restartAt += performance.now() - pausedAt;
    clock.resync();
    resetBlur();
  });
  const input = keyboard(() => menu.paused);

  function resetBlur() {
    if (!options.effects.blur) blur.disable();
    else blur.reset();
    resetStats();
  }

  // Keep the scene, preferences, listeners and audio graph across attempts.
  function restart() {
    clock.resync();
    blur.reset();
    clock.remainder = 0;
    restartAt = Infinity;
    drive = rollingDrive();
    run = new Traffic(Math.random, forced, drive, options.driving);
    run.onPaint = car => {
      // Use the existing close-pass pulse once, even before centre crossing.
      chase.kicked.add(car);
      if (wind.shake) chase.passPulse = 1;
    };
    chase.reset();
    seat.reset();
    chase.x = drive.x;
    chase.update(0, drive);
    audio.setCrashed(false);
  }
  restart();
  window.addEventListener('keydown', event => {
    if (menu.paused || !isActionPress(event)) return;
    if (options.driving.manual && !run.hit && (event.code === 'KeyE' || event.code === 'KeyQ')) {
      audio.unlock();
      if (drive.shift(event.code === 'KeyE' ? 1 : -1) === 'grind') audio.playEffect('grind');
    }
    if (event.code === 'KeyW' && !input.state.brake && !run.hit && sound.thump.enabled) {
      const { kneeStart, kneeEnd } = camera.highSpeed;
      audio.playThump(options.effects.highSpeed / 100 * MathUtils.smoothstep(highSpeed.speed, kneeStart, kneeEnd));
    }
    const choice = /^(?:Digit|Numpad)([0-4])$/.exec(event.code);
    if (choice) {
      forced = [null, 'easy', 'medium', 'hard', 'mix'][Number(choice[1])];
      if (!run.hit && forced !== run.clock.forced) {
        run.force(forced, drive);
      }
    }
    if (event.code === 'Digit5' || event.code === 'Numpad5') {
      options.toggleBlur();
      resetBlur();
    }
    if (event.code === 'Digit6' || event.code === 'Numpad6') options.toggleRoll();
    if (event.code === 'KeyF') toggleStats();
    if (!debug.hidden && !hud.classList.contains('hud-hidden') && !run.hit) {
      if (event.code === 'Digit7' || event.code === 'Numpad7') options.toggleHighSpeed();
    }
    if (!run.hit) scoreKey(event.code, run.scoring);
    if (event.code === 'KeyK') toggleWheelDebug();
    if (event.code === 'KeyU') toggleHUD();
    if (event.code === 'KeyC') {
      inside = !inside;
      blur.reset();
      selectView();
      try {
        localStorage.setItem(cameraKey, inside ? 'cockpit' : 'chase');
      } catch {
        // Keep the choice for this session.
      }
    }
    if (event.code === 'KeyL') {
      showLine = !showLine;
      selectView();
    }
    if (event.code === 'KeyP') {
      const pattern = document.getElementById('pattern');
      pattern.hidden = !pattern.hidden;
    }
    if (event.code === 'KeyR' && run.hit && performance.now() >= restartAt) restart();
  });
  document.addEventListener('visibilitychange', () => {
    clock.resync();
    blur.reset();
    resetStats();
  });

  function simulate(dt, elapsed) {
    const before = drive.distance, speed = drive.speed, lateral = drive.lateralSpeed;
    drive.step(dt, input.state, options.driving);
    run.step(dt, drive, drive.distance - before, elapsed, inside);
    const scale = options.effects.highSpeed / 100;
    const acceleration = (drive.speed - speed) / dt;
    highSpeed.update(dt, drive.speed * 3.6, camera.highSpeed, scale, acceleration);
    if (options.effects.blur) blur.update(dt, drive, camera.blur);
    chase.update(dt, drive, run.hit ? [] : run.cars);
    seat.update(dt, drive, acceleration, (drive.lateralSpeed - lateral) / dt);
    if (run.hit) {
      best = run.scoring.finish(best);
      restartAt = performance.now() + rules.freezeSeconds * 1000;
      audio.setCrashed(true);
    }
    audio.update(dt, drive, highSpeed.overdrive);
    return run.hit;
  }

  function frame(time) {
    if (menu.paused) {
      if (!inside && !dirty) return;
    } else {
      if (!run.hit) clock.advance(time, simulate);
      if (!clock.shouldRender(time, options.fps)) return;
    }
    moveRoad(drive.distance, options.effects.roadside);
    moveTraffic(run.cars);
    moveCar(drive, inside);
    if (line.visible) line.update(run);
    showHUD(drive, run, (menu.paused ? pausedAt : time) >= restartAt, best);
    dirty = false;
    const rollScale = options.effects.roll / 100;
    if (chase.rollScale !== rollScale) chase.setRollScale(rollScale);
    if (inside && menu.paused) {
      preview.look = lookFraction * cockpit.lookLimit;
      preview.pose(chase);
    } else if (inside) seat.pose(chase);
    const view = inside ? seat.camera : chase.camera;
    const kmh = drive.speed * 3.6;
    const strength = inside ? easeInSpeed(kmh, wind.cockpitStreaks) : chase.windStrength;
    streaks.update(drive.distance, strength, highSpeed.overdrive, inside ? view : null);
    vignette.style.opacity = camera.vignette.opacity * easeInSpeed(kmh, camera.vignette);
    if (!debug.hidden) {
      speedGuide.textContent = `${(drive.speed * 3.6).toFixed(1)} km/h · Overdrive ${highSpeed.overdrive.toFixed(2)}`;
    }
    if (!options.effects.blur || menu.paused || run.hit) renderer.render(scene, view);
    else blur.render(renderer, scene, view, drive.distance, camera.blur, options.effects.blur, inside, highSpeed.blur);
    if (!menu.paused) showStats(time, renderer.info.render, run.cars.length, run.scoring.pointsPerMinute);
  }
  frame(performance.now());
  status.remove();
  hud.hidden = false;
  renderer.setAnimationLoop(frame);
}

start().catch(error => {
  status.textContent = 'Unable to start the drive. Check the browser console.';
  console.error(error);
});
