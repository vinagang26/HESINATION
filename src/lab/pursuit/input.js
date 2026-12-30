// Installed before Driving Lab, tuning, menu and gameplay listeners. Own
// keyup too, including releases while a native editor has focus.
export function pursuitInput({ active, canDrive, shortcut, pause }) {
  const keys = { KeyW: 'gas', KeyS: 'brake', KeyA: 'left', KeyD: 'right' };
  const state = {};
  function clear() {
    for (const action of Object.values(keys)) state[action] = false;
  }
  clear();

  window.addEventListener('keydown', e => {
    if (!active()) return;
    e.stopImmediatePropagation();
    const editor = e.target.closest?.('input:not([type=range]),textarea,select,[contenteditable]');
    if (editor) {
      if (e.code === 'Escape' || (e.code === 'Enter' && editor.type === 'number')) {
        e.preventDefault();
        // Blurring an edited number commits a change and restarts the run.
        if (e.code === 'Escape' && editor.type === 'number') editor.value = editor.defaultValue;
        editor.blur();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const action = keys[e.code];
    if (action) {
      e.preventDefault();
      if (!e.repeat && canDrive()) state[action] = true;
    } else if (['KeyB', 'Escape', 'KeyR', 'Space', 'BracketLeft', 'BracketRight'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) shortcut(e.code);
    }
  }, true);
  window.addEventListener('keyup', e => {
    if (!active()) return;
    e.stopImmediatePropagation();
    if (keys[e.code]) state[keys[e.code]] = false;
  }, true);
  window.addEventListener('focusin', e => {
    if (active() && e.target.matches?.('input,select,textarea,[contenteditable]')) clear();
  }, true);
  function suspend(e) {
    if (!active()) return;
    e.stopImmediatePropagation();
    clear();
    pause();
  }
  window.addEventListener('blur', e => {
    if (e.target === window) suspend(e);
  }, true);
  document.addEventListener('visibilitychange', e => {
    if (document.hidden) suspend(e);
  }, true);
  return { state, clear };
}
