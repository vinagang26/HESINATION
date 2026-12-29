import './pauseMenu.css';

export function pauseMenu(settings, game, returnToMenu) {
  const overlay = document.getElementById('pause');
  const menu = document.getElementById('pause-menu');
  const panel = document.getElementById('settings');
  const buttons = [...menu.querySelectorAll('button')];
  const configure = document.getElementById('open-settings');

  function sync() {
    panel.hidden = true;
    menu.hidden = false;
    overlay.hidden = !game.paused;
    if (game.paused) buttons[0].focus();
  }

  function openSettings() {
    overlay.hidden = false;
    menu.hidden = true;
    settings.open();
  }

  function closeSettings() {
    sync();
    if (game.paused) configure.focus();
    else returnToMenu();
  }

  document.getElementById('continue').addEventListener('click', () => game.resume());
  document.getElementById('back').addEventListener('click', () => game.toMenu());
  configure.addEventListener('click', openSettings);
  document.getElementById('close-settings').addEventListener('click', closeSettings);

  window.addEventListener('blur', () => game.pause());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.pause();
  });
  window.addEventListener('keydown', event => {
    if (game.opening && panel.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      if (!panel.hidden) closeSettings();
      else if (game.paused) game.resume();
      else game.pause();
      return;
    }
    if (!game.paused || menu.hidden) return;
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

  return { sync, openSettings };
}
