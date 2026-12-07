// The wall round the edge of every map: a tyre never gets out to where the land stops. node --test tests/edgeWall.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { AREAS } from '../js/world/areas.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { EDGE_WALL } from '../js/world/props/edgeWall.js';

// Headings toward each edge (direction = (-sin h, -cos h)).
const SIDES = [
  { name: '+X', h: -Math.PI / 2, at: (u, d) => [d, u] },
  { name: '-X', h: Math.PI / 2, at: (u, d) => [-d, u] },
  { name: '+Z', h: Math.PI, at: (u, d) => [u, d] },
  { name: '-Z', h: 0, at: (u, d) => [u, -d] },
];

/** Roll (or fling) a tyre at the edge; the furthest out it got and how far under the ground it ever was. */
function fling(T, P, kind, x, z, heading, speed, vy) {
  const b = new TyreBody(buildWheelSpec(kind, 'steel', 1));
  b.applyLaunch({ position: { x, y: T.heightAt(x, z), z }, heading, speed, terrain: T });
  if (vy) { b.velocity.y += vy; b.state = 'flying'; }
  let far = 0, under = 0;
  for (let i = 0; i < 60 * 25 && b.state !== 'stopped' && b.state !== 'sunk'; i++) {
    b.step(1 / 60, T, P); P.update(1 / 60);
    const p = b.position;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    far = Math.max(far, Math.abs(p.x), Math.abs(p.z));
    under = Math.max(under, T.heightAt(p.x, p.z) - (p.y + b.R));
  }
  return { far, under };
}

for (const A of AREAS) {
  test(`${A.name}: tyres sent hard at every edge stay inside the edge wall`, () => {
    const T = new Terrain(undefined, { area: A.id }), P = new Props(T);
    const walls = P.colliders.filter((c) => c.kind === 'edgeWall');
    assert.ok(walls.length > 40, `${walls.length} pieces of edge wall`);
    const outer = EDGE_WALL.r + EDGE_WALL.half;
    let tried = 0;
    for (const S of SIDES) {
      for (const u of [-700, -350, 0, 350, 700]) {
        const [x, z] = S.at(u, EDGE_WALL.r - 45);
        if (T.waterLevelAt(x, z) > -Infinity) continue;          // (from land: a tyre in the sea floats where it is)
        for (const [kind, speed, vy] of [['car', 30, 0], ['tractorSteel', 22, 0], ['car', 26, 14]]) {
          const r = fling(T, P, kind, x, z, S.h, speed, vy);
          tried++;
          assert.ok(r.far < outer, `${S.name} u=${u} ${kind} ${speed} m/s${vy ? ' lofted' : ''}: got out to ${r.far.toFixed(1)} m (wall ends at ${outer})`);
          assert.ok(r.under < 0.6, `${S.name} u=${u} ${kind}: ${r.under.toFixed(2)} m under the ground`);
        }
      }
    }
    assert.ok(tried >= 12, `${tried} throws from land`);
    assert.ok(walls.every((c) => !c.broken), 'nothing in the edge wall broke');
  });
}

test('the edge wall cannot be broken, scores nothing and stands through a reset', () => {
  const T = new Terrain(), P = new Props(T);
  const walls = P.colliders.filter((c) => c.kind === 'edgeWall');
  assert.ok(walls.length > 40, `${walls.length} pieces of edge wall`);
  for (const c of walls) {
    assert.equal(c.mass, Infinity);
    assert.equal(c.award, false, 'scored as nothing');
    c.onContact({ force: 5e6, impulse: 5000, dt: 0.001, relSpeed: 40, point: { x: c.cx, y: c.cy, z: c.cz }, normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 40, y: 0, z: 0 } });
  }
  P.update(1 / 60);
  assert.ok(walls.every((c) => !c.broken));
  P.reset(); P.update(1 / 60);
  assert.equal(P.colliders.filter((c) => c.kind === 'edgeWall' && !c.broken).length, walls.length);
  assert.ok(P.wrecks.list.every((w) => !w.colliders.some((c) => c.kind === 'edgeWall')), 'not part of any building');
});
