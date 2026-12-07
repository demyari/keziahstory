// Buildings fall down (js/world/props/wrecks.js): every building in every place, hit hard enough, caves in to a heap,
// lets the tyre through, scores, and stands again for the next roll.
// Run: node --test tests/wrecks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { Scoring } from '../js/game/scoring.js';
import { impactFeel } from '../js/game/timeFx.js';

const T = new Terrain(undefined, { area: 'kumano' }), P = new Props(T);
const push = (c, F, n, nx = 1, nz = 0) => {
  const info = { force: F, impulse: F * 0.001, dt: 0.001, relSpeed: 10, point: { x: 0, y: 0, z: 0 }, normal: { x: nx, y: 0, z: nz }, tyreVelocity: { x: nx * 10, y: 0, z: nz * 10 }, collider: c };
  for (let i = 0; i < n && !c.broken; i++) c.onContact(info);
};

test('every place has buildings that can fall, and every house, shed, shrine and stupa is one of them', () => {
  for (const area of [undefined, 'kumano', 'ghandruk', 'kenepuru']) {
    const t = area ? new Terrain(undefined, { area }) : new Terrain(), p = area === 'kumano' ? P : new Props(t);
    assert.ok(p.wrecks && p.wrecks.list.length >= 3, `${area || 'awhitu'}: ${p.wrecks && p.wrecks.list.length} buildings that fall`);
    // no building collider is left solid: a house, a shed, a woolshed, a shrine, a pagoda, a stupa, a gompa, a bach
    const solid = p.colliders.filter((c) => /^(house|shed|woolshed|shrine|pagoda|stupa|gompa|lighthouse|torii)$/.test(c.kind) && !c._wk);
    assert.deepEqual(solid.map((c) => c.name), [], `${area || 'awhitu'}: buildings that never fall`);
    for (const w of p.wrecks.list) { assert.ok(w.J >= 60 && w.J <= 260, w.name + ' ' + w.J); assert.ok(w.v1 > w.v0 && w.pos.length === (w.v1 - w.v0) * 3, w.name); }
  }
});

test('a push short of its strength leaves a house standing; a hard one brings it down: through at once, a heap next frame', () => {
  P.reset();
  const w = P.wrecks.list.find((q) => /farmhouse/i.test(q.name));
  const c = w.colliders[0], ev = [];
  P.onEvent = (type, d) => ev.push([type, d]);
  push(c, (w.J * 0.5) / 0.03, 30);                 // half its strength
  P.update(1 / 60);
  assert.equal(c.broken, false); assert.equal(w.down, false); assert.equal(ev.length, 0);
  for (let i = 0; i < 30; i++) P.update(1 / 60);   // (and pushes that far apart do not add up)
  assert.equal(w.Jacc, 0);
  const pa = P.staticMesh.geometry.attributes.position.array, before = pa.slice(w.v0 * 3, w.v1 * 3);
  push(c, (w.J * 2) / 0.03, 30, 0, 1);
  assert.ok(w.colliders.every((q) => q.broken), 'every part of it lets the tyre through in the same step');
  P.update(1 / 60);
  const col = ev.find(([t, d]) => t === 'stuff' && d.what === 'collapse');
  assert.ok(col, JSON.stringify(ev.map((e) => e[0])));
  const d = col[1];
  assert.equal(d.id, 'bd' + w.id); assert.equal(d.kind, 'building'); assert.ok(d.award && d.award.pts >= 300 && d.award.destructive);
  assert.match(d.award.hit, /farmhouse/i);
  assert.ok(d.snd && Number.isFinite(d.x) && Number.isFinite(d.z));
  // it is down: its highest point is now a fraction of what it was above the ground, and it went the way it was pushed (+z)
  let top0 = -Infinity, top1 = -Infinity, z0 = 0, z1 = 0;
  for (let i = 0; i < before.length; i += 3) { top0 = Math.max(top0, before[i + 1]); top1 = Math.max(top1, pa[w.v0 * 3 + i + 1]); z0 += before[i + 2]; z1 += pa[w.v0 * 3 + i + 2]; }
  assert.ok(top1 - w.y < (top0 - w.y) * 0.35, `heap ${(top1 - w.y).toFixed(1)} m high, was ${(top0 - w.y).toFixed(1)}`);
  assert.ok(z1 > z0, 'it fell the way it was pushed');
  // and the next roll it stands again, exactly as it was, and solid
  P.reset();
  assert.deepEqual(Array.from(pa.slice(w.v0 * 3, w.v1 * 3)), Array.from(before));
  assert.ok(w.colliders.every((q) => !q.broken)); assert.equal(w.down, false);
  P.onEvent = null;
});

test('a fast heavy tyre rolled into a house knocks it down and goes on; a light slow one bounces off', () => {
  const w = P.wrecks.list.find((q) => /farmhouse/i.test(q.name)), c = w.colliders[0];
  const run = (tyre, rim, speed) => {
    P.reset();
    const spec = buildWheelSpec(tyre, rim, 1), b = new TyreBody(spec);
    // 14 m from the house's middle, rolling straight at it
    const ax = -Math.sin(c.yaw), az = -Math.cos(c.yaw);      // (its local -z side)
    const sx = c.cx + ax * (c.hz + 8), sz = c.cz + az * (c.hz + 8);
    b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: sx, y: T.heightAt(sx, sz), z: sz }, heading: Math.atan2(ax, az), terrain: T });
    b.kick(-ax * speed - b.velocity.x, 0, -az * speed - b.velocity.z);
    for (let i = 0; i < 180; i++) { b.step(1 / 60, T, P); P.update(1 / 60); }
    return { down: w.down, past: (b.position.x - c.cx) * -ax + (b.position.z - c.cz) * -az };
  };
  const big = run('truck', 'truckSteel', 16);
  assert.ok(big.down, 'a truck tyre at 58 km/h flattens the farmhouse');
  const small = run('roadBike', 'bikeSpoked', 6);
  assert.ok(!small.down, 'a bicycle wheel at 22 km/h does not');
  P.reset();
});

test('a building coming down scores as wrecking, feels like a big hit, and the next roll can do it again', () => {
  const w = P.wrecks.list[0];
  const sc = new Scoring({ tyreSpec: { mass: 18, outerRadius: 0.32 }, site: { id: 'kmPagoda', name: 'Pagoda', difficulty: 1 } });
  const a = sc.onPropEvent('stuff', { kind: 'building', id: 'bd' + w.id, name: w.name, what: 'collapse', award: w.award, cost: w.cost });
  assert.ok(a && a.points >= w.award.pts, JSON.stringify(a));
  const f = impactFeel('stuff', { what: 'collapse' });
  assert.ok(f && f.stop >= 90 && f.buzz >= 1, JSON.stringify(f));
});

test('watching (two-player), a building does not fall by itself; told, it does', () => {
  P.reset(); P.puppet = true;
  const w = P.wrecks.list[1];
  push(w.colliders[0], (w.J * 3) / 0.03, 30);
  P.update(1 / 60);
  assert.equal(w.down, false);
  assert.equal(P.wrecks.force(w.id, 0, 1), true);
  assert.equal(P.wrecks.force(w.id, 0, 1), false, 'not twice');
  assert.equal(P.wrecks.force(9999), null, 'not one this phone does not have');
  assert.equal(w.down, true);
  P.puppet = false; P.reset();
});
