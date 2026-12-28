import { RearView } from './camera/rearView.js';
import { FreeLook } from './camera/freeLook.js';
import { GameClock } from './clock.js';
import { GameState } from './game/gameState.js';
import { Opening } from './game/opening.js';
import { mainMenu } from './ui/menu.js';
import { settings } from './settings.js';
import { MathUtils, Scene } from 'three';
import { DriveSound } from './sound.js';
import { blurWorld, MotionBlur } from './motionBlur.js';
import { Wind } from './wind.js';
import { easeInSpeed } from './speedCues.js';
import { handling, menu, camera, cockpit, freeLook, wind, sound, rules, scoring, police, traffic, lights, laneCount, cluster } from './config.js';
import { CopAI } from './police/copAI.js';
import { copModel } from './police/copModel.js';
import { Siren } from './police/siren.js';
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
  const game = new GameState(changeState);
  if (import.meta.env.DEV) frame = (await import('./lab/labUI.js')).install(frame, () => ({
    clock, input, audio, streaks, menu: { get paused() { return game.paused || game.opening; } },
    restart: () => game.playing ? restart() : game.restart(performance.now()),
    delay: ms => { game.restartAt += ms; },
  }));
  const scene = new Scene();
  const renderer = setupLighting(scene, document.querySelector('canvas'));
  const look = new FreeLook(freeLook);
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
  audio.setPaused(true);
  const siren = new Siren();
  const opening = new Opening();
  const instruments = loadCluster(cluster);
  let dirty = true, options, menus;
  if (import.meta.hot) {
    import.meta.hot.accept('./config.js', next => {
      if (!next) return;
      if (next.laneCount !== laneCount) return location.reload();
      Object.assign(handling, next.handling);
      if (camera.blur.antialiasSamples !== next.camera.blur.antialiasSamples) blur.disable();
      Object.assign(menu, next.menu);
      menus?.refresh();
      Object.assign(freeLook, next.freeLook);
      Object.assign(camera, next.camera);
      Object.assign(cockpit, next.cockpit);
      options?.refreshCockpit();
      dirty = true;
      Object.assign(wind, next.wind);
      Object.assign(sound, next.sound);
      Object.assign(rules, next.rules);
      Object.assign(scoring, next.scoring);
      Object.assign(police, next.police);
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
  const [{ moveCar, driverAnchor, plateAnchor, glass, toggleWheelDebug }] = await Promise.all([loadAMG(scene), instruments]);
  const seat = new Cockpit(cockpit, driverAnchor);
  const rear = new RearView(plateAnchor);
  const mirror = document.getElementById('rear-mirror');
  const feed = mirror.querySelector('canvas');
  let wasLookingBack = false;
  const world = blurWorld(scene, chase.camera, seat.camera, rear.camera, opening.view);
  const moveRoad = buildHighway(world);
  const moveTraffic = fleet(world);
  const moveCop = copModel(scene);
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
    for (const pane of glass) pane.visible = game.opening || !inside;
    line.visible = !game.opening && showLine && !inside && !hud.classList.contains('hud-hidden');
    dirty = true;
  }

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

  let drive, run, cop, forced = null;
  let best = loadBest();
  const clock = new GameClock();
  options = settings(offset => {
    chase.setFovOffset(offset);
    dirty = true;
  }, level => audio.setSfx(level), () => inside);
  menus = mainMenu(game, options, audio);
  const input = keyboard(() => !game.playing, look, () => game.state === 'END');

  function changeState(next, previous) {
    menus.sync();
    if (next === 'END') return audio.setCrashed(true);
    input.clear();
    clock.resync();
    resetBlur();
    selectView();
    if (next === 'PAUSED') {
      lookFraction = cockpit.lookLimit ? seat.look / cockpit.lookLimit : 0;
      audio.setPaused(true);
    } else if (next === 'MENU') {
      audio.setPaused(true);
      audio.setCrashed(false);
      clock.remainder = 0;
      drive = run = cop = null;
      opening.reset();
      moveTraffic([]);
      streaks.mesh.visible = false;
      vignette.style.opacity = 0;
    } else if (next === 'PLAYING') {
      if (previous === 'PAUSED') audio.setPaused(false);
      else restart(previous === 'CINEMATIC');
    }
  }

  function resetBlur() {
    if (!options.effects.blur) blur.disable();
    else blur.reset();
    resetStats();
  }

  // Keep the scene, preferences, listeners and audio graph across attempts.
  function restart(fromIntro = false) {
    clock.resync();
    blur.reset();
    clock.remainder = 0;
    drive = rollingDrive();
    if (fromIntro) opening.matchPhase(drive);
    run = new Traffic(Math.random, forced, drive, options.driving);
    cop = new CopAI(drive, run.scoring);
    run.scoring.addEventListener('pass', () => {
      best = run.scoring.updateBest(best);
    });
    run.onPaint = car => {
      // Use the existing close-pass pulse once, even before centre crossing.
      chase.kicked.add(car);
      if (wind.shake) chase.passPulse = 1;
    };
    look.reset();
    chase.reset();
    seat.reset();
    chase.x = drive.x;
    chase.update(0, drive);
    audio.setCrashed(false);
  }
  changeState(game.state);
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || !isActionPress(event)) return;
    if (event.code === 'KeyR') return game.restart(performance.now());
    if (!game.playing) return;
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
  });
  document.addEventListener('visibilitychange', () => {
    clock.resync();
    blur.reset();
    resetStats();
  });

  function simulate(dt, elapsed) {
    if (game.opening) {
      opening.step(dt, game.state === 'CINEMATIC');
      if (!audio.paused) audio.update(dt, opening.drive);
      return game.advance(elapsed, menu.cinematic.duration);
    }
    const before = drive.distance, speed = drive.speed, lateral = drive.lateralSpeed;
    drive.step(dt, input.state, options.driving);
    const advance = drive.distance - before;
    run.step(dt, drive, advance, elapsed, inside);
    cop.step(dt, advance, drive.x, run);
    const scale = options.effects.highSpeed / 100;
    const acceleration = (drive.speed - speed) / dt;
    highSpeed.update(dt, drive.speed * 3.6, camera.highSpeed, scale, acceleration);
    if (options.effects.blur) blur.update(dt, drive, camera.blur);
    if (!run.hit && !cop.caught) look.update(dt, inside);
    chase.update(dt, drive, run.hit ? [] : run.cars, look.angle);
    seat.update(dt, drive, acceleration, (drive.lateralSpeed - lateral) / dt);
    if (run.hit || cop.caught) {
      game.end(run.hit ? 'crash' : 'caught', performance.now(), rules.freezeSeconds);
    }
    audio.update(dt, drive, highSpeed.overdrive);
    return run.hit || cop.caught;
  }

  function frame(time) {
    if (game.paused) {
      if (!inside && !dirty) return;
    } else {
      if (game.state !== 'END') clock.advance(time, simulate);
      if (!clock.shouldRender(time, options.fps)) return;
    }
    if (game.opening) {
      const view = opening.pose(game, chase);
      moveRoad(opening.drive.distance, options.effects.roadside);
      moveCar(opening.drive);
      moveCop(opening.cop, game.elapsed);
      siren.update(audio.sfx, opening.cop.gap, game.elapsed);
      renderer.render(scene, view);
      return;
    }
    moveRoad(drive.distance, options.effects.roadside);
    const lookingBack = inside && look.down && !game.paused && !run.hit && !cop.caught;
    if (wasLookingBack !== lookingBack) blur.reset();
    wasLookingBack = lookingBack;
    mirror.hidden = !inside || lookingBack || cop.caught || hud.classList.contains('hud-hidden');
    const showRear = lookingBack || !mirror.hidden || look.angle !== 0;
    moveTraffic(run.cars, showRear ? Infinity : run.forwardCutoff);
    moveCop(cop, run.time, showRear ? run.cars : undefined);
    siren.update(audio.sfx, cop.gap, run.time);
    moveCar(drive, inside);
    if (line.visible) line.update(run);
    showHUD(drive, run, run.hit && game.canRestart(time), best, cop);
    dirty = false;
    const rollScale = options.effects.roll / 100;
    if (chase.rollScale !== rollScale) chase.setRollScale(rollScale);
    if (inside && game.paused) {
      preview.look = lookFraction * cockpit.lookLimit;
      preview.pose(chase, look.angle);
    } else if (inside) seat.pose(chase, look.angle);
    const view = lookingBack ? rear.pose(seat.camera.aspect) : inside ? seat.camera : chase.camera;
    const kmh = drive.speed * 3.6;
    const strength = inside ? easeInSpeed(kmh, wind.cockpitStreaks) : chase.windStrength;
    const windScale = lookingBack ? 0 : 1 - MathUtils.smoothstep(Math.abs(look.angle), 0, 45);
    streaks.update(drive.distance, strength * windScale, highSpeed.overdrive, inside ? view : null);
    vignette.style.opacity = camera.vignette.opacity * easeInSpeed(kmh, camera.vignette);
    if (!debug.hidden) {
      speedGuide.textContent = `${(drive.speed * 3.6).toFixed(1)} km/h · Overdrive ${highSpeed.overdrive.toFixed(2)}`;
    }
    // Include the mirror pass in the HUD's frame totals.
    if (!mirror.hidden) {
      rear.drawMirror(renderer, scene, feed);
      renderer.info.autoReset = false;
    }
    if (!options.effects.blur || game.paused || run.hit || cop.caught) renderer.render(scene, view);
    else blur.render(renderer, scene, view, drive.distance, camera.blur, options.effects.blur, inside, highSpeed.blur);
    if (!mirror.hidden) renderer.info.autoReset = true;
    if (!game.paused) showStats(time, renderer.info.render, run.cars.length, run.scoring.pointsPerMinute);
  }
  frame(performance.now());
  status.remove();
  hud.hidden = false;
  renderer.setAnimationLoop(frame);
  if (import.meta.env.DEV && window.parent !== window && location.search === '?compare') {
    const origin = 'http://127.0.0.1:5173';
    const report = screen => window.parent.postMessage({ screen }, origin);
    window.addEventListener('message', event => {
      if (event.source !== window.parent || event.origin !== origin) return;
      const screen = event.data?.preview;
      if (!['menu', 'crash', 'caught'].includes(screen)) return;
      game.toMenu();
      if (screen !== 'menu') {
        game.play();
        game.skip();
        run.scoring.score = 12840;
        run.scoring.seconds = 94;
        best = { score: 17420, seconds: 122 };
        cop.caught = screen === 'caught';
        if (!cop.caught) run.hit = true;
        game.end(screen, 0, 0);
      }
      requestAnimationFrame(() => {
        const panel = document.getElementById(screen === 'menu' ? 'main-menu' : screen);
        if (panel.getClientRects().length) report(screen);
      });
    });
    report('ready');
  }
}

start().catch(error => {
  status.textContent = 'Unable to start the drive. Check the browser console.';
  console.error(error);
});
