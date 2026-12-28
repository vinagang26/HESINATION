const keys = { KeyW: 'gas', KeyS: 'brake', KeyA: 'left', KeyD: 'right' };

export function isActionPress(event) {
  return !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function keyboard(isPaused, look, ended) {
  const state = { gas: false, brake: false, left: false, right: false };
  const clear = () => {
    look.clear();
    for (const action of Object.values(keys)) state[action] = false;
  };
  window.addEventListener('keydown', (event) => {
    if (isPaused() || !isActionPress(event)) return;
    const action = keys[event.code];
    if (action) state[action] = true;
    else if (!ended() && !event.target.closest?.('input, textarea, select, [contenteditable]')
        && look.key(event.code, true)) event.preventDefault();
  });
  window.addEventListener('keyup', ({ code }) => {
    look.key(code, false);
    if (keys[code]) state[keys[code]] = false;
  });
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  return { state, clear };
}
