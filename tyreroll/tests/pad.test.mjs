// node --test tests/pad.test.mjs — keyboard and game controller (ui/pad.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PadReader, PAD_KEYS, nearestInDirection, keyAction } from '../js/game/gamepad.js';

// a standard-mapping pad: buttons[i].pressed, axes [lx, ly, rx, ry]
const pad = (pressed = [], axes = [0, 0, 0, 0]) => ({ mapping: 'standard', connected: true, axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) });

test('a button press is one key, once, on the frame it goes down (A, B, Start, the d-pad)', () => {
  const r = new PadReader();
  assert.deepEqual(r.poll([pad([0])], 0), ['Enter']);
  assert.deepEqual(r.poll([pad([0])], 16), [], 'held: nothing more');
  assert.deepEqual(r.poll([pad([])], 32), []);
  assert.deepEqual(r.poll([pad([1])], 48), ['Escape']);
  assert.deepEqual(r.poll([pad([9])], 64), ['p']);
  assert.deepEqual(r.poll([pad([12, 15])], 80).sort(), ['ArrowRight', 'ArrowUp']);
  assert.equal(PAD_KEYS[0], 'Enter'); assert.equal(PAD_KEYS[1], 'Escape'); assert.equal(PAD_KEYS[9], 'p');
});

test('a held direction repeats (after a pause, then steadily), so aiming can be held down', () => {
  const r = new PadReader();
  let n = 0;
  for (let t = 0; t <= 1000; t += 16) n += r.poll([pad([14])], t).length;
  assert.ok(n >= 6 && n <= 14, `${n} presses in a second`);
  const q = new PadReader();
  let m = 0;
  for (let t = 0; t <= 1000; t += 16) m += q.poll([pad([0])], t).length;
  assert.equal(m, 1, 'A does not repeat: one throw');
});

test('the left stick is a d-pad past a dead zone; no pads, or a pad with no standard layout, is nothing', () => {
  const r = new PadReader();
  assert.deepEqual(r.poll([pad([], [0.2, -0.1, 0, 0])], 0), [], 'resting stick');
  assert.deepEqual(r.poll([pad([], [-0.9, 0, 0, 0])], 16), ['ArrowLeft']);
  assert.deepEqual(r.poll([pad([], [0, 0.9, 0, 0])], 600), ['ArrowDown'], 'up the screen is negative');
  assert.deepEqual(new PadReader().poll([], 0), []);
  assert.deepEqual(new PadReader().poll(null, 0), []);
  assert.deepEqual(new PadReader().poll([null, { mapping: '', buttons: [], axes: [] }], 0), []);
  assert.deepEqual(new PadReader().poll([{ mapping: 'standard', buttons: [{ pressed: true }], axes: [NaN, Infinity] }], 0), ['Enter'], 'bad axes are ignored');
});

test('moving the focus with the arrows: the nearest button that way, and nothing when there is none', () => {
  //  [a]   [b]
  //  [c]   [d]
  //     [e]
  const rects = [{ x: 0, y: 0, w: 100, h: 50 }, { x: 200, y: 0, w: 100, h: 50 }, { x: 0, y: 100, w: 100, h: 50 },
    { x: 200, y: 100, w: 100, h: 50 }, { x: 100, y: 200, w: 100, h: 50 }];
  assert.equal(nearestInDirection(rects, 0, 'ArrowRight'), 1);
  assert.equal(nearestInDirection(rects, 0, 'ArrowDown'), 2);
  assert.equal(nearestInDirection(rects, 3, 'ArrowLeft'), 2);
  assert.equal(nearestInDirection(rects, 3, 'ArrowUp'), 1);
  assert.ok([2, 3].includes(nearestInDirection(rects, 4, 'ArrowUp')));
  assert.equal(nearestInDirection(rects, 0, 'ArrowUp'), -1);
  assert.equal(nearestInDirection(rects, 1, 'ArrowRight'), -1);
  assert.equal(nearestInDirection(rects, -1, 'ArrowDown'), 0, 'nothing focused yet: the first');
  assert.equal(nearestInDirection([], -1, 'ArrowDown'), -1);
});

test('what each key does where: throw and aim on the hill, pause in a run, back everywhere', () => {
  assert.equal(keyAction('Escape', { state: 'run' }), 'back');
  assert.equal(keyAction('Backspace', { state: 'garage' }), 'back');
  assert.equal(keyAction('p', { state: 'run' }), 'pause');
  assert.equal(keyAction('P', { state: 'run', paused: true }), 'resume');
  assert.equal(keyAction('p', { state: 'garage' }), null);
  assert.equal(keyAction(' ', { state: 'aim' }), 'throw');
  assert.equal(keyAction('Enter', { state: 'aim' }), 'throw');
  assert.equal(keyAction('Enter', { state: 'aim', overlay: true }), 'press', 'a panel is open: its button');
  assert.equal(keyAction('ArrowLeft', { state: 'aim' }), null, 'aiming handles its own arrows');
  assert.equal(keyAction('ArrowLeft', { state: 'garage' }), 'focus');
  assert.equal(keyAction('ArrowLeft', { state: 'aim', overlay: true }), 'focus');
  assert.equal(keyAction('Enter', { state: 'garage' }), 'press');
  assert.equal(keyAction(' ', { state: 'result' }), 'press');
  assert.equal(keyAction('x', { state: 'garage' }), null);
  assert.equal(keyAction('Escape', { state: 'aim', typing: true }), null, 'typing in a box: keys are the box\'s');
});
