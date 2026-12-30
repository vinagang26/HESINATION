// Runs inside the temporary browser harness in pursuit-browser.js. No test
// globals or special controls are exposed by the development or release app.
export function checkLab({ check, draw, press, visual }) {
  const $ = selector => document.querySelector(selector);
  const click = selector => $(selector).click();
  const choose = value => {
    $('#pl-preset').value = value;
    $('#pl-preset').dispatchEvent(new Event('change'));
  };
  const up = code => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  const open = () => { press('KeyB'); click('#open-pursuit'); draw(); };
  const lab = pursuitLab;
  const log = lab.replay;
  const snapshot = () => JSON.stringify([game.state, inside, forced, run.clock.forced, run.distance, run.score,
    drive.speed, drive.x, drive.gear, cop?.time, chase.x, options.effects, options.driving, records,
    audio.muted, debug.hidden, hud.className, $('#pattern').hidden, localStorage]);
  const initial = snapshot();
  function isolated() {
    for (const key of ['KeyC', 'Digit3', 'Numpad2', 'Digit5', 'Digit6', 'Digit7', 'KeyF', 'KeyL',
      'KeyK', 'KeyM', 'KeyP', 'KeyQ', 'KeyE', 'KeyU', 'Backquote', 'ArrowDown', 'Enter', 'KeyX']) press(key);
    window.dispatchEvent(new WheelEvent('wheel', { deltaX: 125, cancelable: true }));
    check(snapshot() === initial && !look.down && $('#pause').hidden && !$('#tuning').getClientRects().length,
      'Lab key or wheel leak');
  }

  press('KeyW');
  open();
  check(lab.active && !input.state.gas && hud.hidden, 'entry cleared held inputs');
  up('KeyW');
  choose('feint-benchmark');
  isolated();
  press('Escape');
  draw();
  check(lab.livePaused && $('#pl-status').textContent.includes('Live paused') && game.playing, 'visible local pause');
  isolated();
  const seed = $('#pl-seed');
  seed.focus();
  seed.value = '371';
  for (const code of ['KeyC', 'Digit3', 'KeyW', 'KeyR', 'KeyB', 'Escape']) {
    seed.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }));
  }
  check(document.activeElement !== seed && seed.value === '3' && lab.active && lab.livePaused &&
    snapshot() === initial, 'cancel seed edit without losing recording');
  press('Escape');
  window.dispatchEvent(new Event('blur'));
  check(lab.livePaused && game.playing, 'focus loss');
  press('KeyR');
  for (let i = 0; i < 120 && !log.current.cop.caught; i++) draw();
  const expected = options.driving.assists ? 403 : 487;
  check(log.current.tick === expected && log.current.cop.caught, 'scripted benchmark');
  click('#pl-verify');
  const output = () => $('#pl-compare-out').textContent;
  check(output().startsWith('Baseline VERIFIED'), 'exact reproduction · ' + output());
  click('#pl-run-compare');
  check(output().includes('1.517 s') && output().includes('prediction'), 'patient');
  click('#pl-direct');
  check(output().includes('55–90') && output().includes('Direct'), 'player control');
  check($('#pl-compare-out').getBoundingClientRect().top < innerHeight &&
    $('#pl-restart').getBoundingClientRect().top >= 0, 'results and retry stay accessible');
  press('Space');
  check(log.active && log.paused && log.current.tick === expected, 'replay end');
  isolated();
  click('#pl-rp-pause');
  draw();
  draw();
  check(!log.paused && log.current.tick > 0 && log.current.tick < 10, 'play from end');
  $('#pl-rp-scrub').value = 100;
  $('#pl-rp-scrub').dispatchEvent(new Event('input'));
  press('BracketLeft');
  check(log.paused && log.current.tick === 99, 'scrub / prev');
  press('BracketRight');
  press('Space');
  draw();
  draw();
  check(log.current.tick > 100 && log.current.tick < 110 && log.endTick === expected, 'play from middle');
  click('#pl-events [data-kind="reversal"]');
  check(log.paused && log.current.measurements.reversal, 'seek reversal');
  click('#pl-events [data-kind="inference"]');
  check(!$('#pl-feint-indicator').hidden, 'provisional indicator');
  click('#pl-restart');
  check(!log.active && log.current.tick === 0, 'immediate retry');
  for (let i = 0; i < 120 && !log.current.cop.caught; i++) draw();
  check(log.current.tick === expected, 'deterministic retry');
  press('KeyB');
  draw();
  check(!lab.active && !hud.hidden && !audio.paused && snapshot() === initial, 'exit to normal drive');
  open();
  check(lab.livePaused, 'safe reopen');
  const prediction = $('#pl-params input[aria-label="Prediction"]');
  prediction.value = '0.2';
  prediction.dispatchEvent(new Event('input'));
  check(log.experiment.tune.driver.prediction !== 0.2 && $('#pl-pending').textContent, 'staged setting');
  click('#pl-verify');
  check(output().startsWith('Baseline VERIFIED'), 'staged setting did not change recording');
  press('KeyR');
  check(log.experiment.tune.driver.prediction === 0.2 && !$('#pl-pending').textContent, 'retry applied setting');

  const pixels = {};
  let preview;
  if (game.pursuit) {
    // Pass a real civilian so it is in front for the forward views and
    // behind for Rear. Compare pixels with each mesh group suppressed.
    choose('single-civilian');
    click('#pl-ov-none');
    press('KeyW');
    press('KeyD');
    draw();
    for (let i = 0; i < 25 && log.current.tick < 80; i++) draw();
    up('KeyD');
    for (let i = 0; i < 35 && log.current.tick < 197; i++) draw();
    check(log.current.tick >= 197, 'reached traffic');
    const canvas = document.createElement('canvas');
    canvas.width = 1440;
    canvas.height = 9 * 356;
    const ctx = canvas.getContext('2d');
    const sample = document.createElement('canvas');
    sample.width = 640;
    sample.height = 316;
    const reader = sample.getContext('2d', { willReadFrequently: true });
    const read = () => {
      reader.drawImage(renderer.domElement, 0, 0, 640, 316);
      return reader.getImageData(0, 0, 640, 316).data;
    };
    function checkViews(modes, startRow = 0) {
      const ticks = {};
      for (const replay of [false, true]) {
        if (replay) press('Space');
        for (const [i, mode] of modes.entries()) {
          if (replay) log.seekTick(ticks[mode]);
          else if (mode === 'rear') {
            for (let j = 0; j < 18 && log.current.tick < 247; j++) draw();
          }
          click('[data-cam="' + mode + '"]');
          const density = scene.fog.density;
          let view, centre, fog;
          const original = scene.onBeforeRender;
          scene.onBeforeRender = (renderer, scene, camera) => {
            view = camera;
            centre = world.position.z;
            fog = scene.fog.density;
          };
          draw();
          scene.onBeforeRender = original;
          check(world.position.z === 0 && scene.fog.density === density, 'camera changed gameplay world');
          ticks[mode] = log.current.tick;
          const frame = read();
          if (visual) ctx.drawImage(renderer.domElement, replay ? 720 : 0, (i + startRow) * 356, 720, 356);
          const fleet = world.children.filter(mesh => mesh.visible && mesh.isInstancedMesh &&
            String(mesh.material.onBeforeCompile).includes('rearZ'));
          function difference(meshes) {
            world.position.z = centre;
            scene.fog.density = fog;
            for (const mesh of meshes) mesh.visible = false;
            renderer.render(scene, view);
            for (const mesh of meshes) mesh.visible = true;
            world.position.z = 0;
            scene.fog.density = density;
            const without = read();
            let changed = 0;
            for (let j = 0; j < frame.length; j += 4) {
              if (Math.abs(frame[j] - without[j]) + Math.abs(frame[j + 1] - without[j + 1]) > 24) changed++;
            }
            return changed;
          }
          const road = difference([world.children[0]]), traffic = difference(fleet);
          const barriers = difference([world.children[1]]);
          const key = (startRow ? 'distant ' : '') + mode + (replay ? ' replay' : ' live');
          pixels[key] = { road, traffic, barriers };
          check(road > 500 && (startRow || traffic > 12) && barriers > 12, key + ' missing meshes · ' + JSON.stringify(pixels));
        }
      }
    }
    checkViews(['chase', 'cockpit', 'police', 'overhead', 'wide', 'rear']);
    up('KeyW');
    click('#pl-ov-all');
    draw();
    const visibleOverlay = scene.children.some(group => group.visible &&
      group.children.some(child => child.isLine && child.visible && child.geometry.drawRange.count > 1));
    check(visibleOverlay, 'visible trajectory overlay');
    click('#pl-verify');
    check(output().startsWith('Baseline VERIFIED'), 'manual traffic reproduction');
    // A reachable gap beyond the end of a player-centred road strip.
    choose('empty-highway');
    click('#pl-ov-none');
    const adjust = (label, value) => {
      const field = $('#pl-params input[aria-label="' + label + '"]');
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    adjust('Start gap m', 150);
    adjust('Police km/h', 120);
    adjust('Police cap km/h', 120);
    adjust('Player km/h', 325);
    adjust('Sim speed ×', 2);
    press('KeyR');
    press('KeyW');
    for (let i = 0; i < 105 && log.current.cop.z < 575; i++) draw();
    check(log.current.cop.z >= 575 && log.current.cop.visible, 'distant active officer');
    for (const box of $('#pl-overlays').querySelectorAll('input')) {
      if (box.parentElement.textContent.includes('path')) box.click();
    }
    checkViews(['police', 'overhead', 'wide'], 6);
    up('KeyW');
    adjust('Sim speed ×', 1);
    click('#pl-ov-all');
    if (visual) preview = canvas.toDataURL('image/jpeg', 0.84);
  }
  for (const id of ['dense', 'side-by-side']) {
    choose(id);
    press('KeyW');
    for (let i = 0; i < 30; i++) draw();
    up('KeyW');
    check(log.endTick > 100 && (id !== 'dense' || log.current.cars.length > 0), id + ' running');
    click('#pl-verify');
    check(output().startsWith('Baseline VERIFIED'), id + ' exact');
    press('Space');
    click('#pl-events [data-kind="start"]');
    check(log.paused && log.current.tick === 0, id + ' replay start');
  }
  choose('empty-highway');
  press('KeyW');
  draw();
  draw();
  check(log.current.playerInput.gas, 'manual throttle');
  window.dispatchEvent(new Event('blur'));
  press('Escape');
  draw();
  draw();
  check(!log.current.playerInput.gas && !game.paused, 'focus released throttle');
  press('KeyA');
  click('#pl-close');
  draw();
  check(!input.state.left && snapshot() === initial && !hud.hidden, 'close while held');
  up('KeyA');
  up('KeyW');
  check(renderer.getContext().getError() === 0, 'Lab WebGL');
  return { expected, pixels, preview };
}
