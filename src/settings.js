import { camera, cockpit } from './config.js';

const storageKey = 'hesination.settings';

// Store the menu units so eye offsets and percentages follow the latest car tuning.
function cockpitControls(group) {
  const sliders = [...group.querySelectorAll('input[type="range"]')];
  const outputs = new Map(sliders.map(input => [input, group.querySelector(`output[for="${input.id}"]`)]));
  let base;

  function configure(defaults, saved = {}) {
    base = { ...defaults };
    const initial = {
      fovOffset: 0, lateral: 0, horizontal: 0, vertical: 0,
      pitchDeg: base.pitchDeg, near: base.near, shake: 100, movement: 100, lookLimit: base.lookLimit,
    };
    for (const slider of sliders) {
      const value = saved?.[slider.name];
      slider.defaultValue = initial[slider.name];
      slider.value = Number.isFinite(value) ? value : slider.defaultValue;
    }
  }

  function changes() {
    const values = {};
    for (const slider of sliders) {
      if (slider.valueAsNumber !== Number(slider.defaultValue)) values[slider.name] = slider.valueAsNumber;
    }
    return values;
  }

  function apply(chaseOffset) {
    const values = {};
    for (const slider of sliders) {
      const n = slider.valueAsNumber;
      values[slider.name] = n;
      let text;
      switch (slider.name) {
        case 'shake': case 'movement': text = n + '%'; break;
        case 'near': text = n.toFixed(2) + ' m'; break;
        case 'lookLimit': text = n + '°'; break;
        case 'pitchDeg': case 'fovOffset': text = (n > 0 ? '+' : '') + n + '°'; break;
        default: text = (n > 0 ? '+' : '') + n + ' cm';
      }
      outputs.get(slider).value = text;
      slider.setAttribute('aria-valuetext', text);
    }
    // Cockpit.pose already adds the chase slider. Cancel that contribution
    // here so each FOV control affects only its own view.
    Object.assign(cockpit, {
      fov: base.fov + values.fovOffset - chaseOffset,
      fovAtSpeed: base.fovAtSpeed + values.fovOffset - chaseOffset,
      eyeRight: base.eyeRight + values.lateral / 100,
      eyeForward: base.eyeForward + values.horizontal / 100,
      eyeUp: base.eyeUp + values.vertical / 100,
      pitchDeg: values.pitchDeg, near: values.near, lookLimit: values.lookLimit,
      shake: base.shake * (values.shake / 100),
      movement: base.movement * (values.movement / 100),
    });
  }

  function reset() {
    for (const slider of sliders) slider.value = slider.defaultValue;
  }

  return { configure, changes, apply, reset };
}

export function settings(onPause, onFov, onSfx, inCockpit = () => false) {
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  const slider = document.getElementById('fov');
  const degrees = document.getElementById('degrees');
  const sfx = document.getElementById('sfx');
  const percent = document.getElementById('sfx-percent');
  const caps = panel.elements.fps;
  const { transmission, assists, glass, roadside } = panel.elements;
  const { motionBlur: blur, highSpeed } = panel.elements;
  const roll = document.getElementById('roll');
  roll.max = camera.roll.maxPercent;
  roll.defaultValue = camera.roll.percent;
  blur.defaultValue = camera.blur.percent;
  highSpeed.defaultValue = camera.highSpeed.percent;
  const effects = {};
  function showEffects() {
    document.getElementById('blur-guide').textContent = '5 Blur ' + effects.blur + '%';
    document.getElementById('high-speed-guide').textContent = '7 High-speed effect ' + effects.highSpeed + '%';
    document.getElementById('roll-guide').textContent = '6 Roll ' + effects.roll + '%';
  }
  const driving = {};
  const shifts = document.getElementById('shifts');

  const group = document.getElementById('cockpit-settings');
  const controls = cockpitControls(group);
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
    // Preserve the old endpoints and move the old default Low to the new default.
    if (saved?.motionBlur === 'off') blur.value = 0;
    if (saved?.motionBlur === 'high') blur.value = 100;
    if (Number.isFinite(saved?.motionBlur)) blur.value = saved.motionBlur;
    if (Number.isFinite(saved?.highSpeed)) highSpeed.value = saved.highSpeed;
    if (Number.isFinite(saved?.roll)) roll.value = saved.roll;
    if (Number.isInteger(saved?.fov)) slider.value = saved.fov;
    if (Number.isInteger(saved?.sfx)) sfx.value = saved.sfx;
    if (Number.isInteger(saved?.fps)) caps.value = String(saved.fps);
    if (saved?.transmission === 'manual') transmission.value = 'manual';
    if (saved?.roadside === 'off') roadside.value = 'off';
    if (saved?.glass === 'off') glass.value = 'off';
    if (saved?.assists === 'off') assists.value = 'off';
  } catch {
    // Keep the HTML defaults when storage is unavailable or corrupt.
  }

  // Older saves used the same FOV offset for both cameras.
  controls.configure(cockpit, saved?.cockpit ?? { fovOffset: slider.valueAsNumber });

  function apply() {
    effects.roadside = roadside.value === 'on';
    effects.blur = blur.valueAsNumber;
    effects.highSpeed = highSpeed.valueAsNumber;
    effects.roll = roll.valueAsNumber;
    showEffects();
    for (const control of [blur, highSpeed, roll]) {
      const text = control.value + '%';
      panel.querySelector(`output[for="${control.id}"]`).value = text;
      control.setAttribute('aria-valuetext', text);
    }
    driving.manual = transmission.value === 'manual';
    driving.assists = assists.value === 'on';
    document.getElementById('cluster').classList.toggle('flat', glass.value === 'off');
    shifts.hidden = !driving.manual;
    const fov = slider.valueAsNumber;
    degrees.value = (fov > 0 ? '+' : '') + fov + '°';
    controls.apply(fov);
    onFov(fov);
    percent.value = sfx.value + '%';
    onSfx(sfx.valueAsNumber / 100);
  }

  function save(event) {
    if (event && group.contains(event.target)) controls.apply(slider.valueAsNumber);
    else apply();
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        transmission: transmission.value, assists: assists.value, glass: glass.value,
        roadside: roadside.value, motionBlur: blur.valueAsNumber, highSpeed: highSpeed.valueAsNumber,
        roll: roll.valueAsNumber,
        cockpit: controls.changes(),
        fov: slider.valueAsNumber, fps: Number(caps.value), sfx: sfx.valueAsNumber,
      }));
    } catch {
      // The controls still work for this session.
    }
  }

  function toggle() {
    panel.hidden = !panel.hidden;
    gear.setAttribute('aria-expanded', String(!panel.hidden));
    onPause(!panel.hidden);
    if (panel.hidden) {
      gear.focus();
    } else {
      const preview = inCockpit();
      panel.classList.toggle('preview', preview);
      panel.scrollTop = 0;
      (preview ? panel.elements.fovOffset : slider).focus({ preventScroll: true });
    }
  }

  gear.addEventListener('click', toggle);
  window.addEventListener('keydown', event => {
    if (!panel.hidden && event.key === 'Escape') toggle();
  });
  panel.addEventListener('input', save);
  document.getElementById('reset-cockpit').addEventListener('click', event => {
    controls.reset();
    save(event);
  });
  document.getElementById('defaults').addEventListener('click', () => {
    panel.reset();
    save();
  });
  apply();
  return {
    driving, effects,
    // Debug comparisons leave the saved settings and form defaults untouched.
    toggleBlur() {
      effects.blur = effects.blur ? 0 : blur.valueAsNumber || camera.blur.percent;
      showEffects();
    },
    toggleHighSpeed() {
      effects.highSpeed = effects.highSpeed ? 0 : highSpeed.valueAsNumber || camera.highSpeed.percent;
      showEffects();
    },
    toggleRoll() {
      effects.roll = effects.roll ? 0 : roll.valueAsNumber || camera.roll.percent;
      showEffects();
    },
    refreshCockpit() {
      controls.configure(cockpit, controls.changes());
      controls.apply(slider.valueAsNumber);
    },
    get paused() { return !panel.hidden; },
    get fps() { return Number(caps.value); },
  };
}
