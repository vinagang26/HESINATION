import { menu } from '../config.js';
import { isActionPress } from '../input.js';
import { pauseMenu } from './pauseMenu.js';
import './menu.css';

export function mainMenu(game, settings, audio) {
  const hud = document.getElementById('hud');
  const root = document.createElement('section');
  root.id = 'main-menu';
  root.innerHTML = `
    <h1><span></span><img hidden alt=""></h1>
    <nav><button type="button"></button><button type="button" aria-controls="settings"></button></nav>`;
  document.body.append(root);
  const title = root.querySelector('span');
  const logo = root.querySelector('img');
  const buttons = [...root.querySelectorAll('button')];
  const [play, configure] = buttons;
  const pause = pauseMenu(settings, game, () => {
    root.hidden = false;
    configure.focus();
  });

  function refresh() {
    title.textContent = logo.alt = menu.strings.title;
    play.textContent = menu.strings.play;
    configure.textContent = menu.strings.settings;
    title.hidden = false;
    logo.hidden = true;
    if (menu.logoImage) logo.src = menu.logoImage;
    else logo.removeAttribute('src');
  }
  logo.onload = () => {
    title.hidden = true;
    logo.hidden = false;
  };
  refresh();

  function sync() {
    hud.classList.toggle('opening', game.opening);
    root.hidden = game.state !== 'MENU';
    pause.sync();
    if (!root.hidden) {
      document.getElementById('caught').hidden = true;
      document.getElementById('crash').hidden = true;
      play.focus();
    }
  }

  function unlock() {
    audio.setPaused(false);
    audio.unlock();
  }
  document.getElementById('crash-restart').addEventListener('click', () => game.restart(performance.now()));
  document.getElementById('crash-menu').addEventListener('click', () => game.toMenu());
  play.addEventListener('click', () => {
    if (audio.paused) unlock();
    game.play();
  });
  configure.addEventListener('click', () => {
    root.hidden = true;
    pause.openSettings();
  });

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || !game.opening || !isActionPress(event)) return;
    const activate = event.key === 'Enter' || event.code === 'Space';
    if (game.state === 'CINEMATIC') {
      if (activate) {
        event.preventDefault();
        game.skip();
      }
      return;
    }
    if (activate && audio.paused) unlock();
    if (root.hidden) return; // Settings owns keyboard focus.
    const index = Math.max(0, buttons.indexOf(document.activeElement));
    if (activate) {
      event.preventDefault();
      buttons[index].click();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = event.key === 'ArrowUp' ? -1 : 1;
      buttons[(index + step + buttons.length) % buttons.length].focus();
    }
  });

  return { sync, refresh };
}
