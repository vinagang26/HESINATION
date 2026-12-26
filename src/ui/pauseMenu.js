import './pauseMenu.css';

export function pauseMenu(settings, restart, onPause) {
  const overlay = document.getElementById('pause');
  const menu = document.getElementById('pause-menu');
  const panel = document.getElementById('settings');
  const buttons = [...menu.querySelectorAll('button')];
  const openSettings = document.getElementById('open-settings');

  function pause() {
    if (!overlay.hidden) return;
    overlay.hidden = false;
    onPause(true);
    buttons[0].focus();
  }

  function resume() {
    overlay.hidden = true;
    onPause(false);
  }

  function back() {
    restart();
    resume();
  }

  function closeSettings() {
    panel.hidden = true;
    menu.hidden = false;
    openSettings.focus();
  }

  document.getElementById('continue').addEventListener('click', resume);
  document.getElementById('back').addEventListener('click', back);
  openSettings.addEventListener('click', () => {
    menu.hidden = true;
    settings.open();
  });
  document.getElementById('close-settings').addEventListener('click', closeSettings);

  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (overlay.hidden) pause();
      else if (!panel.hidden) closeSettings();
      else resume();
      return;
    }
    if (overlay.hidden || menu.hidden) return;
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) buttons[Math.max(index, 0)].click();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = event.key === 'ArrowUp' ? -1 : 1;
      buttons[(Math.max(index, 0) + step + buttons.length) % buttons.length].focus();
    }
  });

  return { get paused() { return !overlay.hidden; } };
}
