// node --test tests/pause.test.mjs — pausing a run (game/pause.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPause, PauseControl } from '../js/game/pause.js';

test('only my own single-player run can be paused', () => {
  assert.equal(canPause({ state: 'run', twoPlayer: false }), true);
  assert.equal(canPause({ state: 'run', twoPlayer: true }), false, 'two-player never stops for one phone');
  for (const state of ['boot', 'title', 'aim', 'result', 'garage', 'lobby', 'mpwatch', 'mpwait']) assert.equal(canPause({ state, twoPlayer: false }), false, state);
});

test('pause and resume each happen once, and only when allowed', () => {
  let ok = true; const log = [];
  const p = new PauseControl({ allowed: () => ok, onPause: (why) => log.push('pause:' + why), onResume: () => log.push('resume') });
  assert.equal(p.request('background'), true);
  assert.equal(p.paused, true);
  assert.equal(p.request('button'), false, 'already paused: the second asking does nothing');
  assert.equal(p.why, 'background');
  assert.equal(p.resume(), true);
  assert.equal(p.resume(), false);
  ok = false;
  assert.equal(p.request('back'), false, 'not allowed (say, two-player): stays running');
  assert.equal(p.paused, false);
  ok = true; p.request('button'); p.clear();
  assert.equal(p.paused, false, 'restart / quit: no longer paused');
  assert.deepEqual(log, ['pause:background', 'resume', 'pause:button'], 'clear() does not resume a run that is gone');
});

test('a throwing allowed() or callback does not leave it half paused', () => {
  const p = new PauseControl({ allowed: () => { throw new Error('x'); } });
  const err = console.error; console.error = () => {};
  try {
    assert.equal(p.request(), false);
    const q = new PauseControl({ allowed: () => true, onPause: () => { throw new Error('y'); } });
    assert.equal(q.request(), true); assert.equal(q.paused, true);
  } finally { console.error = err; }
});
