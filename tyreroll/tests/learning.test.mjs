// The first run teaches by doing: a new player's first Play goes straight to the car tyre on the easiest hill, with
// only aim and flick on the screen; the other controls arrive after a few throws. Players from older builds (which
// only remembered "has thrown once") are not sent back to the beginner's screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimStage, unlocksNow, firstRunPick, throwsFromText, LEARN_THROWS, FIRST_SITE, FIRST_TYRE } from '../js/game/learning.js';
import { TYRES } from '../js/data/tyres.js';

test('the simple aim screen for the first few throws, then the full one', () => {
  assert.ok(LEARN_THROWS >= 2 && LEARN_THROWS <= 5);
  for (let n = 0; n < LEARN_THROWS; n++) assert.equal(aimStage(n), 'first', String(n));
  assert.equal(aimStage(LEARN_THROWS), 'full');
  assert.equal(aimStage(500), 'full');
  for (const bad of [NaN, -1, '0', null, undefined, Infinity]) assert.equal(aimStage(bad), 'full', `${bad}: never trap a player on the simple screen`);
  assert.equal(unlocksNow(LEARN_THROWS), true);
  assert.equal(unlocksNow(LEARN_THROWS - 1), false);
  assert.equal(unlocksNow(LEARN_THROWS + 1), false, 'the note shows once');
  assert.equal(unlocksNow(NaN), false);
});

test('the first Play: the car tyre on the easiest hill, with the garage\'s own defaults', () => {
  const p = firstRunPick(TYRES);
  const car = TYRES.find((t) => t.id === FIRST_TYRE);
  assert.ok(car);
  assert.equal(p.tyreId, 'car'); assert.equal(p.siteId, FIRST_SITE);
  assert.equal(p.rimId, car.preferredRim);
  assert.equal(p.sizeIndex, Math.floor((car.sizes.length - 1) / 2));
  assert.equal(p.ramps, false); assert.equal(p.psi, 1); assert.deepEqual(p.weights, { kind: 'none', amount: 0 });
  assert.equal(firstRunPick([]), null);
  assert.equal(firstRunPick(undefined), null);
});

test('the first hill is one of the easiest spots', async () => {
  const src = await import('node:fs').then((fs) => fs.readFileSync(new URL('../js/world/terrain/build.js', import.meta.url), 'utf8'));
  const m = src.match(new RegExp(`id: '${FIRST_SITE}'[^\\n]*difficulty: (\\d)`));
  assert.ok(m, 'the spot exists');
  const all = [...src.matchAll(/difficulty: (\d)/g)].map((x) => +x[1]);
  assert.equal(+m[1], Math.min(...all));
});

test('?throws= for checks: whole numbers only', () => {
  assert.equal(throwsFromText('0'), 0);
  assert.equal(throwsFromText('12'), 12);
  for (const bad of [null, undefined, '', '-1', '1.5', 'x', '99999', '1e3']) assert.equal(throwsFromText(bad), null, String(bad));
});

test('the aim screen keeps the count: saved, a page-only override for checks, and older builds\' players past the beginner\'s screen', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  try {
    const { throwCount, overrideThrows } = await import('../js/game/throws.js');
    assert.equal(throwCount(), 0, 'a new player');
    store.set('tyreroll.thrownOnce', '1');
    assert.equal(aimStage(throwCount()), 'full', 'an older build\'s player has thrown before');
    store.set('tyreroll.throws', '2'); store.set('tyreroll.learn', '1');      // (counted from the start in this build)
    assert.equal(throwCount(), 2);
    overrideThrows(0);
    assert.equal(throwCount(), 0);
    overrideThrows(null);
    assert.equal(throwCount(), 2);
    overrideThrows(-3);
    assert.equal(throwCount(), 2, 'a bad override is ignored');
  } finally { delete globalThis.localStorage; }
});

test('a player of 1.10-1.15 with one or two saved throws is not sent back to the beginner\'s screen (review 11)', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  try {
    const { throwCount, countThrow, overrideThrows } = await import('../js/game/throws.js');
    overrideThrows(null);
    store.set('tyreroll.throws', '1'); store.set('tyreroll.thrownOnce', '1');
    assert.equal(aimStage(throwCount()), 'full', 'saved by an older build: past the first-run screen');
    store.set('tyreroll.throws', '2');
    assert.equal(aimStage(throwCount()), 'full');
    // a new player of this build learns as before, and keeps learning across restarts
    store.clear();
    assert.equal(countThrow(), 1); assert.equal(aimStage(throwCount()), 'first', 'after the first throw, reloaded');
    assert.equal(countThrow(), 2); assert.equal(aimStage(throwCount()), 'first');
    assert.equal(countThrow(), 3); assert.equal(aimStage(throwCount()), 'full');
  } finally { delete globalThis.localStorage; }
});
