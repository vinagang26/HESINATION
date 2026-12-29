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
    <nav><button type="button"></button><button type="button" aria-controls="settings"></button></nav>
    <nav hidden><button type="button"></button><button type="button"></button><button type="button"></button></nav>`;
  document.body.append(root);
  const title = root.querySelector('span');
  const logo = root.querySelector('img');
  const [home, modes] = root.querySelectorAll('nav');
  const [play, configure] = home.children;
  const [main, endless, back] = modes.children;
  const pause = pauseMenu(settings, game, () => {
    root.hidden = false;
    configure.focus();
  });

  function refresh() {
    title.textContent = logo.alt = menu.strings.title;
    play.textContent = menu.strings.play;
    configure.textContent = menu.strings.settings;
    main.textContent = menu.strings.main;
    endless.textContent = menu.strings.endless;
    back.textContent = menu.strings.back;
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

  function showModes(open) {
    home.hidden = open;
    modes.hidden = !open;
    (open ? main : play).focus();
  }

  function sync() {
    hud.classList.toggle('opening', game.opening);
    root.hidden = game.state !== 'MENU';
    pause.sync();
    if (!root.hidden) {
      document.getElementById('caught').hidden = true;
      document.getElementById('crash').hidden = true;
      showModes(false);
    }
  }

  function start(mode) {
    audio.setPaused(false);
    audio.unlock();
    game.play(mode);
  }
  document.getElementById('crash-restart').addEventListener('click', () => game.restart(performance.now()));
  document.getElementById('crash-menu').addEventListener('click', () => game.toMenu());
  play.addEventListener('click', () => showModes(true));
  back.addEventListener('click', () => showModes(false));
  main.addEventListener('click', () => start('main'));
  endless.addEventListener('click', () => start('endless'));
  configure.addEventListener('click', () => {
    root.hidden = true;
    pause.openSettings();
  });

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || !game.opening) return;
    const activate = event.key === 'Enter' || event.code === 'Space';
    if (activate && event.repeat && !root.hidden) event.preventDefault();
    if (!isActionPress(event)) return;
    if (game.state === 'CINEMATIC') {
      if (activate) {
        event.preventDefault();
        game.skip();
      }
      return;
    }
    if (root.hidden) return; // Settings owns keyboard focus.
    if (event.key === 'Escape' && !modes.hidden) {
      event.preventDefault();
      showModes(false);
      return;
    }
    const buttons = [...(modes.hidden ? home : modes).children];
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
