// 1.34: everything built stands plumb on the hill: level benches cut and filled under buildings, sheds and parked
// vehicles (terrain/bench.js, terrain.gradePad), timber floors on posts and masonry on plinths (props/footing.js),
// traffic that follows the road's pitch but never leans (traffic.js), fence posts plumb and sunk 0.25 m.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeBench, BENCH, quintic, boxDistance } from '../js/world/terrain/bench.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { AREAS } from '../js/world/areas.js';
import { EMBED } from '../js/world/props/fences.js';
import { FOOT } from '../js/world/props/footing.js';
import { checkArea } from '../tools/check-prop-placement.mjs';

// a small height grid: a plane falling 0.4 m per metre along x (a steep hillside)
const N = 64, CELL = 2, X0 = -64;
const plane = () => { const h = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = -0.4 * (X0 + i * CELL); return h; };
const at = (h, x, z) => h[Math.round((z - X0) / CELL) * N + Math.round((x - X0) / CELL)];

test('a bench is level over its footprint, its datum the mean of the ground there', () => {
  const h = plane(), grid = { n: N, x0: X0, cell: CELL };
  const r = gradeBench(h, grid, { x: 0, z: 0 }, 6, 4, 0.3);
  assert.ok(Math.abs(r.y) < 0.6, `datum ${r.y} near the ground's mean (0)`);
  for (let x = -5; x <= 5; x += 1) for (let z = -3; z <= 3; z += 1) {
    const c = Math.cos(0.3), s = Math.sin(0.3);
    // (sample only grid nodes inside the turned box)
    const gx = Math.round(x / 2) * 2, gz = Math.round(z / 2) * 2;
    if (boxDistance(gx, gz, 6, 4, c, s) > 0) continue;
    assert.equal(at(h, gx, gz), r.y);
  }
});

test('its apron is 2.5 to 4 m and its bank no steeper than the cap', () => {
  const h = plane(), grid = { n: N, x0: X0, cell: CELL };
  const r = gradeBench(h, grid, { x: 0, z: 0 }, 5, 5, 0);
  assert.ok(r.apron >= BENCH.apronMin && r.apron <= BENCH.apronMax, `apron ${r.apron}`);
  // along x, outside the box: each step of 2 m rises or falls no more than the cap allows (plus the quintic's own peak)
  for (let x = 6; x < 5 + r.reach - 2; x += 2) {
    const d = Math.abs(at(h, x + 2, 0) - at(h, x, 0)) / 2;
    assert.ok(d <= BENCH.cap * 1.25 + 1e-6, `slope ${d.toFixed(2)} at x ${x}`);
  }
  // the hill as it was past the bank (the plane, -0.4 x)
  const far = 2 * Math.ceil((5 + r.reach + 2) / 2);              // (a grid node)
  assert.ok(Math.abs(at(h, far, 0) - (-0.4 * far)) < 1e-6);
  assert.equal(quintic(0), 0); assert.equal(quintic(1), 1);
});

test('cells keep() says to leave stay as they were', () => {
  const h = plane(), grid = { n: N, x0: X0, cell: CELL }, before = h.slice();
  const k0 = Math.round((0 - X0) / CELL) * N + Math.round((10 - X0) / CELL);         // x 10, z 0: outside a 4 m box
  gradeBench(h, grid, { x: 0, z: 0 }, 4, 4, 0, { keep: (k) => k !== k0 });
  assert.equal(h[k0], before[k0]);
});

test('terrain.gradePad: a level gravel bench the props stand on; the same one twice is cut once', () => {
  const T = new Terrain(undefined, { area: 'awhitu' });
  // a steep, empty bit of hillside
  const x = 120, z = 300;
  const y = T.gradePad(x, z, 3, 2, 0.4, { kind: 'test' });
  assert.ok(Number.isFinite(y));
  const c = Math.cos(0.4), s = Math.sin(0.4);
  for (const [lx, lz] of [[-3, -2], [3, -2], [3, 2], [-3, 2], [0, 0], [1.5, -1]]) {
    const g = T.heightAt(x + lx * c + lz * s, z - lx * s + lz * c);
    assert.ok(Math.abs(g - y) < 1e-4, `ground ${g} under the footprint, bench ${y}`);
  }
  assert.equal(T.padAt(x, z), 1);
  assert.equal(T.padAt(x + 40, z + 40), 0);
  const n = T.pads.length;
  assert.equal(T.gradePad(x, z, 3, 2, 0.4), y);
  assert.equal(T.pads.length, n);
});

test('fence posts are sunk 0.25 m', () => {
  assert.equal(EMBED, 0.25);
  assert.equal(FOOT.fenceSink, 0.25);
});

for (const a of AREAS) {
  test(`${a.id}: nothing built is tipped, buried or floating (tools/check-prop-placement.mjs)`, () => {
    const r = checkArea(a.id);
    assert.ok(r.counts.structures + r.counts.vehicles + r.counts.fencePosts > 0, 'it found things to check');
    assert.deepEqual(r.fails.slice(0, 8), [], `${r.fails.length} failures`);
  });
}

test('ghandruk: every mani wall course and both bridge towers are written down for the check, level and footed (1.36)', () => {
  const T = new Terrain(undefined, { area: 'ghandruk' });
  const P = new Props(T);
  const walls = P.placements.filter((r) => r.kind === 'maniWall'), towers = P.placements.filter((r) => r.kind === 'bridgeTower');
  assert.ok(walls.length >= 10, `${walls.length} mani wall courses`);
  assert.equal(towers.length, 2);
  for (const r of [...walls, ...towers]) {
    assert.equal(r.pitch, 0); assert.equal(r.roll, 0);
    assert.ok(r.hx * 2 <= 2.2 || r.kind !== 'maniWall', `a course ${2 * r.hx} m long`);
  }
  for (const t of towers) for (const q of t.posts) assert.ok(q.bottom <= T.heightAt(q.x, q.z) - FOOT.sink, 'a tower leg into the bank');
  const r = checkArea('ghandruk');
  assert.deepEqual(r.fails.filter((f) => f.what === 'maniWall' || f.what === 'bridgeTower'), []);
});
