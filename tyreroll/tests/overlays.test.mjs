// node --test tests/overlays.test.mjs — the pause sheet, Settings and About as one stack (ui/overlays.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverlayStack } from '../js/ui/overlays.js';

// a panel like the game's: show()/hide(), and hide() tells whoever is listening that it closed
function panel(name, log) {
  const p = { name, visible: false, onClose: null,
    show() { this.visible = true; log.push('show ' + name); },
    hide() { const was = this.visible; this.visible = false; log.push('hide ' + name); if (was && this.onClose) this.onClose(); } };
  return p;
}
const shown = (...ps) => ps.filter((p) => p.visible).map((p) => p.name);

test('only the top panel shows; closing it brings back the one beneath (pause > settings > about)', () => {
  const log = [], s = new OverlayStack();
  const pause = panel('pause', log), settings = panel('settings', log), about = panel('about', log);
  for (const p of [pause, settings, about]) p.onClose = () => s.closed(p);
  s.open(pause);
  s.open(settings);
  assert.deepEqual(shown(pause, settings, about), ['settings'], 'the pause sheet is under Settings, not on top of it');
  s.open(about);
  assert.deepEqual(shown(pause, settings, about), ['about'], 'About alone: the pause sheet does not come back over it');
  assert.equal(s.top, about);
  about.hide();                                  // About's own Done
  assert.deepEqual(shown(pause, settings, about), ['settings']);
  settings.hide();                               // Settings' own Done
  assert.deepEqual(shown(pause, settings, about), ['pause']);
  pause.hide();                                  // Resume
  assert.equal(s.top, null);
  assert.deepEqual(shown(pause, settings, about), []);
});

test('opening the panel already on top, or one already in the stack, does not duplicate it', () => {
  const log = [], s = new OverlayStack();
  const a = panel('a', log), b = panel('b', log);
  for (const p of [a, b]) p.onClose = () => s.closed(p);
  s.open(a); s.open(a);
  assert.equal(s.size, 1);
  s.open(b); s.open(a);                          // a again: moves to the top, b goes under it
  assert.equal(s.size, 2); assert.equal(s.top, a);
  assert.deepEqual(shown(a, b), ['a']);
  a.hide();
  assert.deepEqual(shown(a, b), ['b']);
});

test('a panel closed from underneath leaves the top one alone; clear() closes everything quietly', () => {
  const log = [], s = new OverlayStack();
  const a = panel('a', log), b = panel('b', log), c = panel('c', log);
  for (const p of [a, b, c]) p.onClose = () => s.closed(p);
  s.open(a); s.open(b); s.open(c);
  s.closed(a);                                   // (say, the run under it was quit)
  assert.equal(s.size, 2); assert.deepEqual(shown(a, b, c), ['c']);
  s.clear();
  assert.equal(s.size, 0); assert.deepEqual(shown(a, b, c), []);
});

test('a panel that throws does not leave the stack half changed', () => {
  const log = [], s = new OverlayStack();
  const a = panel('a', log), bad = panel('bad', log);
  bad.show = () => { throw new Error('x'); };
  const err = console.error; console.error = () => {};
  try { s.open(a); s.open(bad); } finally { console.error = err; }
  assert.equal(s.top, bad, 'it is still on the stack, so Back can close it');
});
