import test from 'node:test';
import assert from 'node:assert/strict';
import { pursuitInput } from '../src/lab/pursuit/input.js';

test('Pursuit owns keys before gameplay, settings, pause and dev tools in live, paused and replay modes', t => {
  const win = globalThis.window = new EventTarget();
  const doc = globalThis.document = new EventTarget();
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  let active = true, driving = true, blurred = false, pauses = 0;
  const local = [], gameplay = [];
  const input = pursuitInput({
    active: () => active, canDrive: () => driving, shortcut: code => local.push(code), pause: () => pauses++,
  });
  const key = (code, type = 'keydown', repeat = false) =>
    win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
  win.addEventListener('keydown', e => gameplay.push(e.code));
  win.addEventListener('keyup', e => gameplay.push(e.code));
  win.addEventListener('blur', () => gameplay.push('pause'));
  doc.addEventListener('visibilitychange', () => gameplay.push('visibility'));
  for (const code of ['KeyC', 'Digit3', 'Numpad3', 'KeyM', 'Digit5', 'Digit6', 'KeyF', 'KeyL',
    'Backquote', 'KeyQ', 'KeyE', 'KeyU', 'KeyX', 'Enter', 'ArrowUp']) {
    key(code);
    key(code, 'keyup');
  }
  key('KeyW');
  assert.ok(input.state.gas);
  win.dispatchEvent(new Event('blur'));
  assert.equal(input.state.gas, false);
  key('KeyW', 'keydown', true);
  assert.equal(input.state.gas, false);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(pauses, 2);
  driving = false;
  key('KeyA');
  assert.equal(input.state.left, false);
  for (const code of ['Escape', 'Space', 'BracketLeft', 'KeyR', 'KeyB']) key(code);
  assert.deepEqual(local, ['Escape', 'Space', 'BracketLeft', 'KeyR', 'KeyB']);
  const editor = { type: 'number', value: '37', defaultValue: '3', blur() { blurred = true; } };
  win.closest = () => editor;
  assert.ok(key('Digit3'));
  assert.ok(key('KeyB'));
  assert.equal(key('Escape'), false);
  assert.ok(blurred);
  assert.equal(editor.value, '3');
  editor.value = '47';
  assert.equal(key('Enter'), false);
  assert.equal(editor.value, '47');
  assert.equal(local.length, 5);
  assert.deepEqual(gameplay, []);
  active = false;
  for (const code of ['KeyC', 'Digit3', 'Escape']) key(code);
  assert.deepEqual(gameplay, ['KeyC', 'Digit3', 'Escape']);
});
