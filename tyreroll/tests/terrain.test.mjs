// node --test tests/terrain.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, DEFAULT_SEED } from '../js/world/terrain.js';
import { GROUNDS, GROUND_LIST } from '../js/world/grounds.js';
import { distToSegment } from '../js/world/terrain/geom.js';

const t0 = performance.now();
const terrain = new Terrain();
const coldMs = performance.now() - t0;

test('GROUNDS entries have every field with sane values', () => {
  const fields = ['id', 'name', 'mu', 'rollRes', 'restitution', 'stiffness', 'damping', 'sinkage', 'drag', 'isWater', 'color'];
  for (const id of ['pasture', 'longGrass', 'mud', 'gravelRoad', 'sealedRoad', 'sand', 'rock', 'scrub', 'water']) assert.ok(GROUNDS[id], id);
  for (const [key, g] of Object.entries(GROUNDS)) {
    for (const f of fields) assert.ok(f in g, `${key}.${f}`);
    assert.equal(g.id, key);
    assert.equal(typeof g.isWater, 'boolean');
    assert.ok(g.mu > 0 && g.mu < 1.2, `${key}.mu`);
    assert.ok(g.restitution >= 0 && g.restitution <= 1, `${key}.restitution`);
    assert.ok(g.rollRes >= 0 && g.sinkage >= 0 && g.drag >= 0 && g.stiffness > 0 && g.damping > 0, key);
    assert.equal(GROUND_LIST[g.index], g);
  }
  assert.ok(GROUNDS.sealedRoad.mu > GROUNDS.gravelRoad.mu && GROUNDS.gravelRoad.mu > GROUNDS.mud.mu);
  assert.ok(GROUNDS.sand.rollRes > GROUNDS.pasture.rollRes && GROUNDS.pasture.rollRes > GROUNDS.sealedRoad.rollRes);
  assert.ok(GROUNDS.scrub.drag > GROUNDS.longGrass.drag && GROUNDS.longGrass.drag > GROUNDS.pasture.drag);
  assert.equal(GROUNDS.water.isWater, true);
});

test('build is deterministic', () => {
  const b = new Terrain(DEFAULT_SEED);
  assert.equal(b._h.length, 1025 * 1025);
  let same = true;
  for (let k = 0; k < b._h.length; k += 97) if (b._h[k] !== terrain._h[k] || b._g[k] !== terrain._g[k]) { same = false; break; }
  assert.ok(same, 'height/ground grids identical');
  assert.deepEqual(b.launchSites, terrain.launchSites);
  assert.equal(JSON.stringify(b.features), JSON.stringify(terrain.features));
  const other = new Terrain(12345);
  assert.notEqual(other.heightAt(100, 100), terrain.heightAt(100, 100));
});

test('build time', () => {
  // warm build (the cold one also includes module JIT warm-up)
  const t = performance.now();
  const b = new Terrain();
  const warm = performance.now() - t;
  console.log(`  terrain build: cold ${coldMs.toFixed(0)} ms, warm ${warm.toFixed(0)} ms (internal ${b.buildMs.toFixed(0)} ms)`, JSON.stringify(b.buildTimings));
  assert.ok(warm < 400, `warm build ${warm.toFixed(0)} ms`);
  assert.ok(coldMs < 900, `cold build ${coldMs.toFixed(0)} ms`);
});

test('heightAt / sample consistency, unit normals', () => {
  const out = {};
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 4000; k++) {
    const x = -1100 + rnd() * 2200, z = -1100 + rnd() * 2200;
    terrain.sample(x, z, out);
    assert.ok(Math.abs(out.h - terrain.heightAt(x, z)) < 1e-9);
    assert.ok(Math.abs(Math.hypot(out.nx, out.ny, out.nz) - 1) < 1e-6);
    assert.ok(out.ny > 0);
    assert.ok(out.ground && typeof out.ground.mu === 'number');
    assert.equal(out.ground, terrain.groundAt(x, z));
    if (out.ground.isWater) assert.ok(Number.isFinite(out.waterY) && out.waterY > out.h - 1e-6);
    // the normal matches the slope of heightAt (finite differences inside the cell)
    if (Math.abs(x) < 1020 && Math.abs(z) < 1020) {
      const e = 0.01;
      const gx = (terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e);
      const gz = (terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e)) / (2 * e);
      const ix = (x + 1024) / 2, iz = (z + 1024) / 2;
      const nearEdge = Math.abs(ix - Math.round(ix)) < 0.02 || Math.abs(iz - Math.round(iz)) < 0.02;
      if (!nearEdge) {
        assert.ok(Math.abs(-out.nx / out.ny - gx) < 1e-3, 'dh/dx');
        assert.ok(Math.abs(-out.nz / out.ny - gz) < 1e-3, 'dh/dz');
      }
    }
  }
  // out of bounds clamps, no NaN
  for (const [x, z] of [[-5000, -5000], [5000, 5000], [0, -99999], [1e9, 0]]) assert.ok(Number.isFinite(terrain.heightAt(x, z)));
  assert.ok(terrain.groundAt(-3000, -3000).isWater);
});

test('summit and harbour', () => {
  let max = -Infinity, mx = 0, mz = 0;
  for (let z = -1024; z <= 1024; z += 4) for (let x = -1024; x <= 1024; x += 4) {
    const h = terrain.heightAt(x, z);
    if (h > max) { max = h; mx = x; mz = z; }
  }
  assert.ok(max >= 170 && max <= 200, `summit ${max.toFixed(1)}`);
  assert.ok(mz >= 600 && mz <= 850 && Math.abs(mx) < 300, `summit at ${mx},${mz}`);
  // harbour: well below sea level at the -Z end, water ground
  for (let x = -900; x <= 900; x += 60) {
    assert.ok(terrain.heightAt(x, -1000) < -1, `harbour bed at x=${x}`);
    assert.ok(terrain.groundAt(x, -1000).isWater);
    assert.equal(terrain.waterLevelAt(x, -1000), 0);
  }
  // shore roughly at z -600..-760, land above it
  assert.ok(terrain.heightAt(0, -500) > 1);
  // west coast is sea
  assert.ok(terrain.heightAt(-1010, 200) < 0);
  assert.equal(terrain.waterLevel, 0);
});

test('pond holds water above sea level', () => {
  const pond = terrain.features.find((f) => f.type === 'pond');
  assert.ok(pond);
  const s = terrain.sample(pond.x, pond.z, {});
  assert.ok(s.ground.isWater);
  assert.ok(s.waterY > s.h && s.waterY > 20);
  assert.ok(Math.abs(s.waterY - pond.waterY) < 0.1);
  // bank around it is above the water level all the way round
  for (let a = 0; a < Math.PI * 2; a += 0.2) {
    const bx = pond.x + Math.cos(a) * (pond.r + 4), bz = pond.z + Math.sin(a) * (pond.r + 4);
    assert.ok(terrain.heightAt(bx, bz) > pond.waterY, 'bank');
  }
});

test('launch sites', () => {
  const sites = terrain.launchSites;
  assert.ok(sites.length >= 6 && sites.length <= 8);
  const ids = new Set();
  for (const s of sites) {
    assert.ok(s.id && s.name && s.description && s.difficulty >= 1 && s.difficulty <= 5, s.id);
    assert.ok(!ids.has(s.id)); ids.add(s.id);
    const p = s.position;
    assert.ok(p.y > 120, `${s.id} height ${p.y}`);
    assert.ok(Math.abs(p.y - terrain.heightAt(p.x, p.z)) < 0.01, `${s.id} on ground`);
    assert.ok(p.z > 450 && p.z < 850, `${s.id} near the top`);
    // heading points downhill: ground 30 m ahead is lower (and keeps falling)
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
    const h30 = terrain.heightAt(p.x + fx * 30, p.z + fz * 30);
    const h80 = terrain.heightAt(p.x + fx * 80, p.z + fz * 80);
    assert.ok(h30 < p.y - 3, `${s.id} downhill 30 m (${(p.y - h30).toFixed(1)} m drop)`);
    assert.ok(h80 < h30, `${s.id} downhill 80 m`);
    // clear zone: no water / scrub, and it is listed in features
    const cz = terrain.features.find((f) => f.type === 'clearZone' && f.siteId === s.id);
    assert.ok(cz && cz.r >= 20, `${s.id} clearZone`);
    for (let r = 0; r <= cz.r; r += 2) {
      for (let a = 0; a < Math.PI * 2; a += 0.3) {
        const g = terrain.groundAt(cz.x + Math.cos(a) * r, cz.z + Math.sin(a) * r);
        assert.ok(!g.isWater && g !== GROUNDS.scrub, `${s.id} clear zone has ${g.id}`);
      }
    }
    assert.ok(terrain.features.some((f) => f.type === 'launchLane' && f.siteId === s.id));
  }
  // sites are spread out (genuinely different runs)
  for (let a = 0; a < sites.length; a++) for (let b = a + 1; b < sites.length; b++) {
    const d = Math.hypot(sites[a].position.x - sites[b].position.x, sites[a].position.z - sites[b].position.z);
    assert.ok(d > 40, `${sites[a].id} vs ${sites[b].id} ${d.toFixed(0)} m`);
  }
});

test('features: required types and shapes; fences keep out of launch areas', () => {
  const F = terrain.features;
  const of = (type) => F.filter((f) => f.type === type);
  const roads = of('road');
  assert.ok(roads.some((r) => r.surface === 'gravel') && roads.some((r) => r.surface === 'sealed'));
  for (const r of roads) { assert.ok(r.points.length > 20 && r.width > 3); }
  assert.ok(of('pond').length >= 1);
  assert.ok(of('stream')[0].points.length > 20);
  assert.ok(of('gully').length === 1);
  const paddocks = of('paddock');
  assert.ok(paddocks.length >= 20);
  for (const p of paddocks) { assert.ok(p.polygon.length >= 4 && p.id && (p.grass === 'short' || p.grass === 'long')); }
  assert.ok(of('shelterbelt').length >= 3);
  for (const t of ['fence', 'woolshedSite', 'farmhouseSite', 'harbourEdge', 'gate', 'troughSite', 'treeLine', 'mangroves', 'trig', 'coastline']) {
    assert.ok(of(t).length >= 1, t);
  }
  // no paddock fence or shelterbelt runs through a launch clear zone
  for (const cz of of('clearZone')) {
    for (const p of paddocks) {
      const poly = p.polygon;
      for (let k = 0; k < poly.length; k++) {
        const A = poly[k], B = poly[(k + 1) % poly.length];
        assert.ok(distToSegment(cz.x, cz.z, A.x, A.z, B.x, B.z) > cz.r, `fence of ${p.id} in clear zone ${cz.siteId}`);
      }
    }
    for (const f of of('fence')) {
      for (let k = 0; k < f.points.length - 1; k++) {
        const A = f.points[k], B = f.points[k + 1];
        assert.ok(distToSegment(cz.x, cz.z, A.x, A.z, B.x, B.z) > cz.r, `fence ${f.id} in clear zone ${cz.siteId}`);
      }
    }
    for (const b of of('shelterbelt')) for (const q of b.points) assert.ok(Math.hypot(q.x - cz.x, q.z - cz.z) > cz.r, `belt in ${cz.siteId}`);
  }
  // woolshed / farmhouse pads are flat
  for (const s of [...of('woolshedSite'), ...of('farmhouseSite')]) {
    const hs = [];
    for (let a = 0; a < 6.28; a += 0.5) hs.push(terrain.heightAt(s.x + Math.cos(a) * 10, s.z + Math.sin(a) * 10));
    assert.ok(Math.max(...hs) - Math.min(...hs) < 1.0, `${s.type} pad flat`);
  }
});

test('ground map has every major ground type and roads where the road features are', () => {
  const counts = new Map();
  for (let k = 0; k < terrain._g.length; k += 3) counts.set(terrain._g[k], (counts.get(terrain._g[k]) || 0) + 1);
  for (const id of ['pasture', 'longGrass', 'mud', 'gravelRoad', 'sealedRoad', 'sand', 'rock', 'scrub', 'water']) {
    assert.ok(counts.get(GROUNDS[id].index) > 0, id);
  }
  for (const r of terrain.features.filter((f) => f.type === 'road')) {
    let onRoad = 0;
    for (const p of r.points) if (terrain.isRoad(p.x, p.z) === r.surface) onRoad++;
    assert.ok(onRoad / r.points.length > 0.9, `${r.name} centreline on ${r.surface}`);
  }
});

test('mesh: budget, structure, render surface close to physics surface', () => {
  const t = performance.now();
  const mesh = terrain.mesh;
  const ms = performance.now() - t;
  console.log(`  mesh build ${ms.toFixed(0)} ms, land triangles ${terrain.triangles}`, JSON.stringify(mesh.userData.timings));
  assert.ok(mesh.isObject3D);
  let total = 0, draws = 0;
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    draws++;
    total += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
    const pos = o.geometry.attributes.position.array;
    for (let k = 0; k < pos.length; k++) assert.ok(Number.isFinite(pos[k]), o.name);
  });
  assert.ok(terrain.triangles <= 130000, `land triangles ${terrain.triangles}`);
  assert.ok(total <= 160000, `all terrain triangles ${total}`);
  assert.ok(draws <= 8, `draw calls ${draws}`);
  const land = mesh.children.find((o) => o.name === 'terrainLand');
  assert.ok(land.geometry.attributes.color && land.geometry.attributes.normal);
  // vertices lie on the physics surface (except edge-welded ones, which are interpolated along edges)
  const p = land.geometry.attributes.position.array;
  let exact = 0, n = 0;
  for (let k = 0; k < p.length; k += 3 * 7) { n++; if (Math.abs(p[k + 1] - terrain.heightAt(p[k], p[k + 2])) < 1e-3) exact++; }
  assert.ok(exact / n > 0.9, `vertices on surface ${(exact / n).toFixed(2)}`);
  // near the launch sites the rendered surface is within ~0.3 m of physics (sampled at triangle centroids)
  const idx = land.geometry.index.array;
  const errs = [];
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const cx = (p[a] + p[b] + p[c]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    if (!terrain.launchSites.some((s) => Math.hypot(s.position.x - cx, s.position.z - cz) < 120)) continue;
    errs.push(Math.abs((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - terrain.heightAt(cx, cz)));
  }
  errs.sort((x, y) => x - y);
  const p90 = errs[Math.floor(errs.length * 0.9)];
  assert.ok(errs.length > 1000 && p90 < 0.3, `p90 render error near sites ${p90}`);
  // second access returns the same object; update() is safe
  assert.equal(terrain.mesh, mesh);
  terrain.update(12.5);
});
