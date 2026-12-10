// Fuji 1.29, the independent review's findings: the track kept clear, kickers where a tyre can use them, nothing laid
// down only to be put away, the place's own ramps built once, and blasts that ask only what is near them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import * as RAMPS from '../js/world/ramps.js';
const { RampSet, areaRampDefs } = RAMPS;
import { RAIL, SITES } from '../js/world/terrain/kumano.js';

let W = null;
const world = () => {
  if (W) return W;
  const t = new Terrain(undefined, { area: 'kumano' });
  const P = new Props(t);
  return (W = { t, P, kick: t.features.filter((f) => f.type === 'kicker') });
};
const onTrack = (x, z, pad = 0) => Math.abs(x) < 1024 && Math.abs(z - RAIL.z(x)) < RAIL.hw + pad;

test('Fuji railway: nothing but the masts and signals stands on the track, laid out or dealt each roll (review 1.29)', () => {
  const { P } = world();
  const S = P.stuff, RAILWAY = new Set(['railMast', 'railSignal']);
  const on = S.list.filter((o) => !o.roam && !o.out && o.x0 != null && !RAILWAY.has(o.type) && onTrack(o.x0, o.z0));
  assert.deepEqual(on.map((o) => o.type), [], 'laid on the track');
  const trees = P.trees.trees.filter((q) => onTrack(q.x, q.z));
  assert.equal(trees.length, 0, 'trees on the track');
  for (const seed of [1, 7, 99, 12345]) {
    P.shuffle(seed, 'fjTea');
    const r = S.list.filter((o) => o.roam && !o.out && o.x0 != null && onTrack(o.x0, o.z0, 0.5));
    assert.deepEqual(r.map((o) => o.type), [], `dealt onto the track, seed ${seed}`);
  }
  // the masts stand at the edge of the bed, clear of a train (lanes 2.2 m either side, cars about 3.4 m wide)
  for (const o of S.list) if (o.type === 'railMast' && onTrack(o.x0, o.z0)) assert.ok(Math.abs(o.z0 - RAIL.z(o.x0)) > 3.9, `a mast in the train's way at ${o.x0}`);
  assert.equal(typeof P.trackOut, 'function');
  assert.ok(!P._placeOk(200, RAIL.z(200), 1), 'the track is not a place to set things down');
  assert.ok(P.trackOut(200, RAIL.z(200), 0) && !P.trackOut(-600, RAIL.z(-600) + 60, 1), 'the track, and only the track, is kept clear');
});

test('Fuji kickers: off the roads, the track and the spots, lips a tyre can take, and ski jumps on the snow (review 1.29)', () => {
  const { t, P, kick } = world();
  assert.ok(kick.length >= 120, `kickers ${kick.length}`);
  const ski = kick.filter((k) => k.kind === 'ski');
  assert.ok(ski.length >= 4, `ski jumps ${ski.length}`);
  const rs = new RampSet(t, areaRampDefs(t, []));
  for (const k of kick) {
    for (let s = -2; s <= k.L + 8; s += 2) {
      const x = k.x + k.dx * s, z = k.z + k.dz * s;
      assert.ok(!onTrack(x, z, 10), `kicker at ${k.x}, ${k.z} runs onto the railway`);
      assert.ok(P._roadClear(x, z) > 1, `kicker at ${k.x}, ${k.z} runs onto a road`);
    }
    for (const s of SITES) assert.ok(Math.hypot(s.x - k.x, s.z - k.z) > 40, `kicker at ${k.x}, ${k.z} on spot ${s.id}`);
    let lip = 0;
    for (let s = 0; s <= k.L + 0.01; s += 0.5) { const x = k.x + k.dx * s, z = k.z + k.dz * s, g = t.heightAt(x, z); lip = Math.max(lip, rs.heightAt(x, z, g) - g); }
    assert.ok(lip >= 1 && lip <= (k.kind === 'ski' ? 3.9 : 3.1), `${k.kind} at ${k.x}, ${k.z}: lip ${lip.toFixed(2)} m`);
  }
});

test('Fuji: next to nothing is laid where a jump stands only to be put away again, and that is quick (review 1.29)', () => {
  const { t, P } = world();
  const S = P.stuff, own = areaRampDefs(t, []);
  const t0 = performance.now();
  S.keepOff(own, true);
  const ms = performance.now() - t0;
  const hid = S.list.filter((o) => o.off && !o.roam && !o.out);
  assert.ok(hid.length <= 10, `put away: ${hid.length} (${[...new Set(hid.map((o) => o.type))].join(', ')})`);
  assert.ok(ms < 400, `keepOff took ${ms.toFixed(0)} ms`);
  const t1 = performance.now();
  P.shuffle(3, 'fjTea');
  assert.ok(performance.now() - t1 < 1500, 'a deal takes under 1.5 s');
  S.keepOff([], true);
});

test('RampSet: the place\'s own ramps are built once and kept; they must come last (review 1.29)', () => {
  const { t } = world();
  const own = areaRampDefs(t, []);
  const launch = { kind: 'kicker', x: 0, z: 400, dx: 0, dz: -1, L: 10, W: 6, lip: 0.4 };
  const a = new RampSet(t, [launch, ...own]);
  const b = new RampSet(t, [{ ...launch, x: 30 }, ...own]);
  assert.equal(a.areaKey, b.areaKey);
  assert.ok(a.areaKey.length > 0);
  // the same ramp objects, each knowing its place in the new set
  const k = 5;
  assert.equal(b.ramps[1 + k], a.ramps[1 + k]);
  assert.equal(b.ramps[1 + k].index, 1 + k);
  const q = own[k], x = q.x + q.dx * q.L / 2, z = q.z + q.dz * q.L / 2;
  assert.equal(b.rampAt(x, z), 1 + k);
  assert.throws(() => new RampSet(t, [own[0], launch]), /last/);
});

test('blasts: what is near is found by the grid, the same things in the same order as a look through them all (review 1.29)', () => {
  const { P } = world();
  const S = P.stuff;
  S.reset();
  const brute = (x, z, r) => S.list.filter((o) => (o.x - x) ** 2 + (o.z - z) ** 2 <= r * r);
  const pts = [[0, 0, 12], [-300, -200, 25], [180, RAIL.z(180) + 20, 8], [600, 300, 40], [-900, 900, 15]];
  for (const o of S.list.slice(0, 4000)) if (o.T.boom && !o.gone) { pts.push([o.x, o.z, 9]); if (pts.length > 40) break; }
  for (const [x, z, r] of pts) assert.deepEqual(S._near(x, z, r).map((o) => o.id), brute(x, z, r).map((o) => o.id), `near ${x}, ${z}`);
  // something thrown far from where it stood is found where it is now, not where it was
  const o = S.list.find((q) => q.collider && !q.gone && !q.roam);
  S._wake(o); o.x += 60; o.z -= 45;
  assert.ok(S._near(o.x, o.z, 2).includes(o), 'found where it landed');
  assert.ok(!S._near(o.x0, o.z0, 2).includes(o), 'not where it stood');
  S.reset();
  assert.ok(S._near(o.x0, o.z0, 1).includes(o), 'back home after reset');
});

// ---------- the second review of 1.29
test('RampSet: a kept ramp, reused after a different number of launch ramps, scores as itself (review 2, 1.29)', () => {
  const { t } = world();
  const own = areaRampDefs(t, []);
  const launch = { kind: 'kicker', x: 0, z: 400, dx: 0, dz: -1, L: 10, W: 6, lip: 0.4 };
  const a = new RampSet(t, [launch, ...own]);
  const b = new RampSet(t, [launch, { ...launch, x: 40 }, ...own]);
  assert.equal(b.ramps[2], a.ramps[1], 'the same kept ramp');
  // (the tyre's ground on a ramp names the ramp it is on: main.js scores rampSet.ramps[ground.rampIndex])
  for (const r of b.ramps) assert.equal(r.ground.rampIndex, r.index, `ramp ${r.index} says it is ${r.ground.rampIndex}`);
  for (let k = 0; k < b.count; k++) assert.equal(b.ramps[k].index, k);
});

test('RampSet: leaving a place lets its kept ramps go (review 2, 1.29)', () => {
  const { t } = world();
  const own = areaRampDefs(t, []);
  assert.equal(typeof RAMPS.clearAreaRamps, 'function');
  const a = new RampSet(t, own);
  RAMPS.clearAreaRamps();
  const b = new RampSet(t, own);
  assert.notEqual(b.ramps[0], a.ramps[0], 'built again, not kept');
  RAMPS.clearAreaRamps();
});

test('blasts: the grid is not thrown away by a reset, and finds what is added after it was built (review 2, 1.29)', () => {
  const { P } = world();
  const S = P.stuff;
  S._near(0, 0, 5);
  const grid = S._cells;
  assert.ok(grid, 'built');
  S.reset();
  assert.equal(S._cells, grid, 'a reset moves nothing back from where it stood: the grid still holds (no rebuild at the first bang)');
  const o = S.add('redDrum', -333, 444, 0, {});
  if (o) assert.ok(S._near(-333, 444, 2).includes(o), 'something added later is found');
  else assert.ok(S._cells === null || S._near(-333, 444, 2).every((q) => q.type !== 'redDrum'));
});
