const keys = { KeyW: 'gas', KeyS: 'brake', KeyA: 'left', KeyD: 'right' };

export function isActionPress(event) {
  return !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function keyboard(isPaused) {
  const state = { gas: false, brake: false, left: false, right: false };
  const clear = () => {
    for (const action of Object.values(keys)) state[action] = false;
  };
  window.addEventListener('keydown', (event) => {
    const action = keys[event.code];
    if (isPaused() || !action || !isActionPress(event)) return;
    state[action] = true;
  });
  window.addEventListener('keyup', ({ code }) => {
    if (keys[code]) state[keys[code]] = false;
  });
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  return { state, clear };
}
