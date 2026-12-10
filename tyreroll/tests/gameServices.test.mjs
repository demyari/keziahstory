// Google Play Games from the page's side (js/game/gameServices.js): nothing at all without the app's bridge, and
// everything the bridge says back checked before it is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameServices, gamesKey, hasProgress, SAVE_EVERY_MS } from '../js/game/gameServices.js';
import { makeCode } from '../js/game/progressCode.js';

function store(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
function app(available = true) {
  const calls = [];
  return { calls, TyreGames: { available: () => available, signIn: () => calls.push(['signIn']), submitScore: (b, s) => calls.push(['score', b, s]),
    unlock: (k) => calls.push(['unlock', k]), saveSnapshot: (c) => calls.push(['save', c]), loadSnapshot: () => calls.push(['load']) } };
}

test('games: no bridge, or a bridge that is not set up, does nothing and never throws', () => {
  for (const w of [{}, null, app(false), { TyreGames: { available: () => { throw new Error('x'); } } }]) {
    const g = new GameServices(w, store());
    assert.equal(g.on, false);
    assert.doesNotThrow(() => { g.start(); g.onEvent('signedIn', '1'); g.runDone({ siteId: 'trig', total: 900, medal: 'gold' }); g.saved(true); });
  }
});

test('games: keys are plain lower-case words the app can look up', () => {
  assert.equal(gamesKey('spot', 'Trig'), 'spot_trig');
  assert.equal(gamesKey('medal', 'gold', 'np-ridge'), 'medal_gold_npridge');
  assert.equal(gamesKey('spot', '../../x'), 'spot_x');
  assert.equal(gamesKey(''), '');
  assert.equal(gamesKey('a'.repeat(80)), '');
});

test('games: signed in, a run sends the spot\'s score and its medal; not signed in, or a run for fun, nothing', () => {
  const w = app(), g = new GameServices(w, store());
  g.runDone({ siteId: 'trig', total: 900, medal: 'gold' });
  assert.equal(w.calls.length, 0, 'not signed in yet');
  g.onEvent('signedIn', '1');
  w.calls.length = 0;
  g.runDone({ siteId: 'trig', total: 900.4, medal: 'gold' });
  assert.deepEqual(w.calls, [['score', 'spot_trig', 900], ['unlock', 'medal_gold'], ['unlock', 'medal_gold_trig']]);
  w.calls.length = 0;
  g.runDone({ siteId: 'trig', total: 900, medal: 'gold', counts: false });
  g.runDone({ siteId: 'trig', total: NaN, medal: 'platinum' });
  assert.deepEqual(w.calls, []);
});

test('games: signed in, the cloud save is read; it is put on a fresh phone, never over a phone\'s own progress', () => {
  const src = store({ 'tyreroll.best.v1': '{"overall":null}' }), code = makeCode(src);
  const w = app(), fresh = store();
  let restored = 0;
  const g = new GameServices(w, fresh, { restored: () => restored++ });
  g.onEvent('signedIn', '1');
  assert.deepEqual(w.calls.at(-1), ['load']);
  g.onEvent('snapshot', 'not a code');
  assert.equal(restored, 0);
  g.onEvent('snapshot', code);
  assert.equal(restored, 1);
  assert.equal(fresh.getItem('tyreroll.best.v1'), '{"overall":null}');
  const mine = store({ 'tyreroll.best.v1': 'mine' }), g2 = new GameServices(app(), mine);
  g2.onEvent('signedIn', '1'); g2.onEvent('snapshot', code);
  assert.equal(mine.getItem('tyreroll.best.v1'), 'mine');
  assert.equal(hasProgress(store()), false);
});

test('games: the cloud save is written at most once a minute', () => {
  let t = 0;
  const w = app(), g = new GameServices(w, store({ 'tyreroll.best.v1': '{}' }), { now: () => t });
  g.onEvent('signedIn', '1');
  g.saved(); g.saved(); t += SAVE_EVERY_MS - 1; g.saved();
  assert.equal(w.calls.filter((c) => c[0] === 'save').length, 1);
  t += 1; g.saved();
  assert.equal(w.calls.filter((c) => c[0] === 'save').length, 2);
  assert.match(w.calls.at(-1)[1], /^TR1-/);
});

// (review, 2026-12-10: a save asked for inside the minute was dropped, so the last runs of a session never reached
// the cloud)
test('games: a save asked for inside the minute is written once the minute is up, or at once when the app goes away', () => {
  let t = 0;
  const w = app(), st = store({ 'tyreroll.best.v1': '{}' }), g = new GameServices(w, st, { now: () => t });
  g.onEvent('signedIn', '1');
  g.saved();
  st.setItem('tyreroll.best.v1', '{"a":1}');
  t += 1000; g.saved();
  const saves = () => w.calls.filter((c) => c[0] === 'save');
  assert.equal(saves().length, 1);
  t += SAVE_EVERY_MS; g.tick();
  assert.equal(saves().length, 2, 'written when the minute is up');
  g.tick();
  assert.equal(saves().length, 2, 'once');
  st.setItem('tyreroll.best.v1', '{"a":2}');
  t += 1000; g.saved(); g.flush();
  assert.equal(saves().length, 3, 'the app going away writes what is waiting');
});

// (review, 2026-12-10: a cloud save arriving mid-throw reloaded the page and lost the throw)
test('games: a cloud save that arrives while playing waits until the game says it may be put back', () => {
  const code = makeCode(store({ 'tyreroll.best.v1': '{}' }));
  let busy = true, restored = 0;
  const g = new GameServices(app(), store(), { restored: () => restored++, canRestore: () => !busy });
  g.onEvent('signedIn', '1');
  g.onEvent('snapshot', code);
  g.tick();
  assert.equal(restored, 0, 'not mid-throw');
  busy = false; g.tick();
  assert.equal(restored, 1);
});
