// node --test tests/area-kenepuru.test.mjs   (Node 22)
// Kenepuru Sound (Marlborough Sounds): the terrain builder's promises, and that the farm props build on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKenepuru, SITES, LOOK } from '../js/world/terrain/kenepuru.js';
import { heightAtGrid, N, X0, CELL } from '../js/world/terrain/areaKit.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { GROUNDS } from '../js/world/grounds.js';

const SEED = 20251;
const t0 = performance.now();
const d = buildKenepuru(SEED);
const buildMs = performance.now() - t0;
const H = (x, z) => heightAtGrid(d.h, x, z);
const byType = (t) => d.features.filter((f) => f.type === t);

function hashH(h) {
  let a = 2166136261 >>> 0;
  const u = new Uint32Array(h.buffer, h.byteOffset, h.length);
  for (let k = 0; k < u.length; k++) { a ^= u[k]; a = Math.imul(a, 16777619) >>> 0; }
  return a;
}

test('kenepuru: deterministic (two builds, the same hill)', () => {
  const e = buildKenepuru(SEED);
  assert.equal(hashH(e.h), hashH(d.h));
  assert.deepEqual(e.launchSites, d.launchSites);
  assert.equal(e.features.length, d.features.length);
});

test('kenepuru: builds in reasonable time', () => {
  // (first build in this process, so it includes the JIT warming up; the game's own budget is ~700 ms)
  assert.ok(buildMs < 2500, `build took ${buildMs.toFixed(0)} ms`);
});

test('kenepuru: the launch spots, in order, each on the ground', () => {
  const ids = ['msSaddle', 'msBush', 'msClearfell', 'msBach', 'msRidge', 'msRoad'];
  assert.deepEqual(SITES.map((s) => s.id), ids);
  assert.deepEqual(d.launchSites.map((s) => s.id), ids);
  const awhituThemes = new Set(['beach', 'camp', 'show', 'home', 'wreck', 'night']);
  for (const s of d.launchSites) {
    const def = SITES.find((q) => q.id === s.id);
    assert.ok(Number.isFinite(s.position.x) && Number.isFinite(s.position.y) && Number.isFinite(s.position.z) && Number.isFinite(s.heading), s.id);
    assert.ok(Math.abs(s.position.x) < 1000 && Math.abs(s.position.z) < 1000, s.id);
    assert.ok(Math.abs(s.position.y - H(s.position.x, s.position.z)) < 0.01, `${s.id} y on the ground`);
    assert.ok(s.position.y > 20, `${s.id} is up the hill`);
    assert.ok(s.difficulty >= 1 && s.difficulty <= 5 && s.name && s.description && s.theme, s.id);
    assert.equal(s.difficulty, def.difficulty);
    assert.ok(!awhituThemes.has(s.theme), `${s.id}: a theme of its own`);
  }
  assert.ok(d.launchSites.find((s) => s.id === 'msRoad').road, 'the road spot is on the road');
  // the ridge spot is the highest
  const top = d.launchSites.reduce((a, b) => (b.position.y > a.position.y ? b : a));
  assert.equal(top.id, 'msRidge');
});

test('kenepuru: every spot (but the road) has 300 m of downhill along its heading', () => {
  for (const s of d.launchSites) {
    if (s.road) continue;
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
    let prev = H(s.position.x, s.position.z), worst = -Infinity;
    for (let q = 5; q <= 300; q += 5) {
      const y = H(s.position.x + fx * q, s.position.z + fz * q);
      worst = Math.max(worst, y - prev);
      prev = y;
    }
    const drop = s.position.y - prev;
    assert.ok(drop > 60, `${s.id}: drop over 300 m ${drop.toFixed(1)} m`);
    assert.ok(worst <= 1.5, `${s.id}: a 5 m step rises ${worst.toFixed(2)} m`);
  }
});

test('kenepuru: the road spot starts on a straight, so the gravel stays under the tyre for 90 m (it used to leave the road at about 60 m)', () => {
  const s = d.launchSites.find((q) => q.id === 'msRoad');
  const road = d.features.find((f) => f.type === 'road' && f.name === 'Kenepuru Road').points.map((p) => (Array.isArray(p) ? { x: p[0], z: p[p.length - 1] } : p));
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  // the furthest point straight ahead that the road still runs within 3 m of
  let k0 = 0;
  for (let k = 1; k < road.length; k++) if (Math.hypot(road[k].x - s.position.x, road[k].z - s.position.z) < Math.hypot(road[k0].x - s.position.x, road[k0].z - s.position.z)) k0 = k;
  let straight = 0;
  for (let k = k0; k < road.length; k++) {
    const rx = road[k].x - s.position.x, rz = road[k].z - s.position.z, along = rx * fx + rz * fz;
    if (Math.abs(rx * fz - rz * fx) > 3 || along < straight - 1) break;
    straight = along;
  }
  assert.ok(straight >= 90, `the road runs straight for only ${straight.toFixed(0)} m ahead of the spot`);
  assert.ok(s.position.y - H(s.position.x + fx * 300, s.position.z + fz * 300) > 30, 'the road spot does not run downhill');
});

test('kenepuru: the sea fills the -Z end; big hills at the +Z end', () => {
  let wet = 0, tot = 0, hi = -Infinity;
  for (let j = 0; j < N; j += 4) {
    const z = X0 + j * CELL;
    for (let i = 0; i < N; i += 4) {
      const v = d.h[j * N + i];
      hi = Math.max(hi, v);
      if (z < -800) { tot++; if (v < 0) wet++; }
    }
  }
  assert.ok(wet / tot > 0.6, `sea over ${(100 * wet / tot).toFixed(0)}% of the -Z end`);
  assert.ok(H(0, -950) < -15, 'deep water out in the sound');
  assert.ok(hi > 330 && hi < 420, `the tops: ${hi.toFixed(0)} m`);
});

test('kenepuru: farm features in the shapes the props read', () => {
  const paddocks = byType('paddock');
  assert.ok(paddocks.length >= 8, `${paddocks.length} paddocks`);
  for (const p of paddocks) {
    assert.ok(p.id && p.name && Array.isArray(p.polygon) && p.polygon.length >= 4, p.id);
    assert.ok(['short', 'long'].includes(p.grass) && ['sheep', 'cattle', 'none'].includes(p.stock), p.id);
    for (const q of p.polygon) assert.ok(Number.isFinite(q.x) && Number.isFinite(q.z), p.id);
  }
  const ws = byType('woolshedSite');
  assert.equal(ws.length, 1);
  assert.ok(Number.isFinite(ws[0].x) && Number.isFinite(ws[0].yaw) && ws[0].yards && Number.isFinite(ws[0].yards.x));
  const fh = byType('farmhouseSite');
  assert.equal(fh.length, 1);
  assert.ok(fh[0].letterbox && Number.isFinite(fh[0].letterbox.x));
  assert.ok(byType('fence').length > 10 && byType('gate').length > 5 && byType('troughSite').length > 5);
  for (const b of byType('shelterbelt')) assert.ok(['pine', 'macrocarpa'].includes(b.species) && b.points.length >= 2, b.name);
  for (const b of byType('bush')) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z) && b.r > 0 && b.polygon.length >= 3, b.name);
  const roads = byType('road');
  assert.ok(roads.some((r) => r.name === 'Kenepuru Road' && r.surface === 'gravel' && r.points.length > 100));
});

test('kenepuru: the bay and the water', () => {
  const jetty = byType('jetty')[0];
  assert.ok(jetty && Number.isFinite(jetty.yaw) && jetty.len >= 40 && jetty.len <= 60);
  assert.ok(Math.abs(H(jetty.x, jetty.z)) < 2.5, 'the jetty starts at the shore');
  const end = { x: jetty.x - Math.sin(jetty.yaw) * jetty.len, z: jetty.z - Math.cos(jetty.yaw) * jetty.len };
  assert.ok(H(end.x, end.z) < -2, 'and runs out over the water');
  assert.ok(byType('boatshed').length === 1);
  const baches = byType('baches')[0];
  assert.ok(baches && baches.houses.length >= 6, 'baches');
  for (const b of baches.houses) {
    assert.ok(H(b.x, b.z) > 1, 'a bach on dry land');
    assert.ok(Math.abs(H(b.x, b.z) - b.y) < 0.6, 'on its pad');
  }
  const moor = byType('moorings')[0];
  assert.ok(moor.points.length >= 5 && moor.points.every((p) => H(p.x, p.z) < -2), 'moorings in the water');
  const mf = byType('musselFarm')[0];
  assert.ok(mf && mf.rows > 0 && mf.len > 0 && H(mf.x, mf.z) < -10, 'mussel farm out in deep water');
  assert.ok(byType('plantation').length === 1 && byType('plantation')[0].polygon.length >= 3);
  assert.ok(byType('clearfell').length === 1 && byType('clearfell')[0].polygon.length >= 3);
  // sand at the waterline (where the game puts the beachgoers)
  let sand = 0;
  for (let x = -460; x <= -220; x += 4) for (let z = -620; z <= -480; z += 4) {
    const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL);
    if (d.ground[j * N + i] === GROUNDS.sand.index && d.h[j * N + i] > 0) sand++;
  }
  assert.ok(sand * 16 > 2000, `a beach at the bay head (${sand * 16} m² of sand)`);
});

test('kenepuru: a look of its own', () => {
  assert.ok(LOOK && LOOK.palette && LOOK.sea.length === 3 && LOOK.sky && LOOK.hills);
  // the sound goes on past the -Z side; hills at the sides and behind
  const n2 = { fbm: () => 0, noise: () => 0 };
  assert.ok(LOOK.outer(0, -1600, n2) < 0, 'water beyond the -Z edge');
  assert.ok(LOOK.outer(0, 1600, n2) > 150 && LOOK.outer(-1600, 300, n2) > 150, 'hills beyond the other edges');
  for (let sd = -180; sd <= 180; sd += 30) {
    const r = LOOK.skyline(sd, n2, ((sd + 360) % 360) * Math.PI / 180);
    assert.ok(r.h >= 150 && r.h <= 650 && !r.snow, `skyline at ${sd}`);
  }
});

test('kenepuru: the farm props build on it, with sheep and fences', () => {
  const terrain = new Terrain(undefined, { area: 'kenepuru' });
  assert.equal(terrain.area.id, 'kenepuru');
  const props = new Props(terrain);
  assert.ok(props.animals.count('sheep') > 50, `${props.animals.count('sheep')} sheep`);
  assert.ok(props.fences.spans.length > 100, `${props.fences.spans.length} fence spans`);
  assert.ok(props.woolshed && props.farmhouse, 'woolshed and farmhouse placed');
});
