// The combo you can see and hear: a ring that runs down over the chain's window, the multiplier inside it, and a
// chime that climbs a semitone with each hit in the chain. The scoring itself (window, steps, ceiling) is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { comboView, comboPitch, RING_SEGMENTS, litSegments } from '../js/game/combo.js';
import { Scoring, COMBO_WINDOW } from '../js/game/scoring.js';

test('the view of a chain: shown from the second hit, the time left as a share of the window, gone when it runs out', () => {
  assert.equal(comboView(1, 0.1, 3).show, false, 'one hit is not a chain yet');
  assert.equal(comboView(0, 0, 3).show, false);
  const v = comboView(3, 0.75, 3);
  assert.equal(v.show, true); assert.equal(v.count, 3);
  assert.ok(Math.abs(v.frac - 0.75) < 1e-12, 'a quarter of the window gone');
  assert.equal(v.mult, 1.5, 'the scoring\'s own steps (x1.5 on the third hit)');
  assert.equal(comboView(3, 3.01, 3).show, false, 'the window has run out');
  assert.equal(comboView(9, 0, 3).mult, 3, 'never past the ceiling');
  for (const bad of [[NaN, 0, 3], [2, NaN, 3], [2, -Infinity, 3], [2, 0, 0], ['2', 0, 3]]) assert.equal(comboView(...bad).show, false, JSON.stringify(bad));
});

test('the ring: every segment lit at the start of a chain, one going out at a time, none once the window is over', () => {
  assert.ok(RING_SEGMENTS >= 8 && RING_SEGMENTS <= 16);
  assert.equal(litSegments(1), RING_SEGMENTS);
  assert.equal(litSegments(0), 0);
  let last = RING_SEGMENTS;
  for (let f = 1; f >= 0; f -= 0.01) { const n = litSegments(f); assert.ok(n <= last && last - n <= 1); last = n; }
  assert.equal(litSegments(1e-6), 1, 'the last bit of time still shows');
  assert.equal(litSegments(NaN), 0);
});

test('the chime climbs a semitone a hit, from the second, an octave at most', () => {
  assert.equal(comboPitch(2), 1);
  assert.ok(Math.abs(comboPitch(3) / comboPitch(2) - Math.pow(2, 1 / 12)) < 1e-12);
  assert.ok(Math.abs(comboPitch(14) - 2) < 1e-12);
  assert.equal(comboPitch(40), comboPitch(14));
  for (const bad of [NaN, 1, 0, -3]) assert.equal(comboPitch(bad), 1);
});

test('the window the ring shows is the one the scoring counts chains by, read from its clock', () => {
  const sc = new Scoring({ tyreSpec: { mass: 10, outerRadius: 0.3 }, site: { id: 'x' } });
  assert.ok(COMBO_WINDOW > 0);
  sc.start && sc.start();
  sc.time = 5; sc.lastHitTime = 4; sc.comboCount = 2;
  const v = comboView(sc.comboCount, sc.time - sc.lastHitTime, COMBO_WINDOW);
  assert.equal(v.show, true);
  assert.equal(v.mult, sc.comboMultiplier);
  assert.ok(Math.abs(v.frac - (1 - 1 / COMBO_WINDOW)) < 1e-12);
});

test('the chime is the ding at the chain\'s pitch, heard in the middle (not from where the hit was)', async () => {
  const { Sfx } = await import('../js/audio/sfx.js');
  const played = [];
  const fake = Object.create(Sfx.prototype);
  fake._placed = true;
  fake._one = (name, k, pitch) => played.push([name, pitch, fake._placed]);
  fake.comboNote(2); fake.comboNote(5); fake.comboNote(NaN);
  assert.deepEqual(played.map((p) => p[0]), ['ding', 'ding']);
  assert.equal(played[0][1], comboPitch(2)); assert.equal(played[1][1], comboPitch(5));
  assert.ok(played.every((p) => p[2] === false));
  assert.equal(fake._placed, true, 'and the place is left as it was');
});
