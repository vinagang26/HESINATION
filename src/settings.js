const storageKey = 'hesination.settings';

export function settings(onPause, onFov, onSfx) {
  const gear = document.getElementById('gear');
  const panel = document.getElementById('settings');
  const slider = document.getElementById('fov');
  const degrees = document.getElementById('degrees');
  const sfx = document.getElementById('sfx');
  const percent = document.getElementById('sfx-percent');
  const caps = panel.elements.fps;

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Number.isInteger(saved?.fov)) slider.value = saved.fov;
    if (Number.isInteger(saved?.sfx)) sfx.value = saved.sfx;
    if (Number.isInteger(saved?.fps)) caps.value = String(saved.fps);
  } catch {
    // Keep the HTML defaults when storage is unavailable or corrupt.
  }

  function apply() {
    const fov = slider.valueAsNumber;
    degrees.value = (fov > 0 ? '+' : '') + fov + '°';
    onFov(fov);
    percent.value = sfx.value + '%';
    onSfx(sfx.valueAsNumber / 100);
  }

  function save() {
    apply();
    try {
      localStorage.setItem(storageKey, JSON.stringify({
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
    (panel.hidden ? gear : slider).focus();
  }

  gear.addEventListener('click', toggle);
  window.addEventListener('keydown', event => {
    if (!panel.hidden && event.key === 'Escape') toggle();
  });
  panel.addEventListener('input', save);
  document.getElementById('defaults').addEventListener('click', () => {
    panel.reset();
    save();
  });
  apply();
  return {
    get paused() { return !panel.hidden; },
    get fps() { return Number(caps.value); },
  };
}
