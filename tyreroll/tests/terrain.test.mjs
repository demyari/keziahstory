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
    // the normal matches the slope of heightAt: finite differences at 5 cm, away from the base triangles' edges
    if (Math.abs(x) < 1020 && Math.abs(z) < 1020) {
      const e = 0.05;
      const ix = (x + 1024) / 2, iz = (z + 1024) / 2, u = ix - Math.floor(ix), v = iz - Math.floor(iz);
      const m = e / 2 + 0.005;
      const nearEdge = u < m || u > 1 - m || v < m || v > 1 - m || Math.abs(u - v) < 2 * m;
      if (!nearEdge) {
        const gx = (terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e);
        const gz = (terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e)) / (2 * e);
        assert.ok(Math.abs(-out.nx / out.ny - gx) < 0.05, `dh/dx at ${x},${z}: ${-out.nx / out.ny} vs ${gx}`);
        assert.ok(Math.abs(-out.nz / out.ny - gz) < 0.05, `dh/dz at ${x},${z}`);
        // and exactly (1e-3) with a tiny step
        const t = 1e-4;
        const gx2 = (terrain.heightAt(x + t, z) - terrain.heightAt(x - t, z)) / (2 * t);
        assert.ok(Math.abs(-out.nx / out.ny - gx2) < 2e-3, 'dh/dx (fine)');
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
  assert.ok(sites.length >= 6 && sites.length <= 16);
  assert.equal(sites.filter((s) => s.theme).length, 6, 'six themed stages away from the hilltop (one of them at night)');
  const ids = new Set();
  for (const s of sites) {
    assert.ok(s.id && s.name && s.description && s.difficulty >= 1 && s.difficulty <= 5, s.id);
    assert.ok(!ids.has(s.id)); ids.add(s.id);
    const p = s.position;
    assert.ok(Math.abs(p.y - terrain.heightAt(p.x, p.z)) < 0.01, `${s.id} on ground`);
    if (s.theme) {
      // the themed stages start wherever their mess is: on a rise of their own, well above whatever is below it
      assert.ok(p.y > 50, `${s.id} height ${p.y}`);
    } else {
      assert.ok(p.y > 120, `${s.id} height ${p.y}`);
      assert.ok(p.z > 450 && p.z < 850, `${s.id} near the top`);
    }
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
  assert.ok(total <= 165000, `all terrain triangles ${total}`);
  assert.ok(draws <= 6, `draw calls ${draws}`);
  const land = mesh.children.find((o) => o.name === 'terrainLand');
  assert.ok(land.geometry.attributes.color && land.geometry.attributes.normal);
  // vertices lie on the physics surface (except edge-welded ones, which are interpolated along edges)
  const p = land.geometry.attributes.position.array;
  let exact = 0, n = 0;
  for (let k = 0; k < p.length; k += 3 * 7) { n++; if (Math.abs(p[k + 1] - terrain.baseHeightAt(p[k], p[k + 2])) < 1e-3) exact++; }
  assert.ok(exact / n > 0.9, `vertices on surface ${(exact / n).toFixed(2)}`);
  // near the launch sites the rendered surface is within ~0.3 m of physics (sampled at triangle centroids)
  const idx = land.geometry.index.array;
  const errs = [];
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const cx = (p[a] + p[b] + p[c]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    if (!terrain.launchSites.some((s) => Math.hypot(s.position.x - cx, s.position.z - cz) < 120)) continue;
    errs.push(Math.abs((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - terrain.baseHeightAt(cx, cz)));
  }
  errs.sort((x, y) => x - y);
  const p90 = errs[Math.floor(errs.length * 0.9)];
  assert.ok(errs.length > 1000 && p90 < 0.3, `p90 render error near sites ${p90}`);
  // second access returns the same object; update() is safe
  assert.equal(terrain.mesh, mesh);
  terrain.update(12.5);
});

test('base surface is the two-triangle split of each 2 m cell', () => {
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 2000; k++) {
    const i = 1 + Math.floor(rnd() * 1020), j = 1 + Math.floor(rnd() * 1020), u = rnd(), v = rnd();
    const h = terrain._h, kk = j * 1025 + i;
    const exp = u >= v ? h[kk] + (h[kk + 1] - h[kk]) * u + (h[kk + 1026] - h[kk + 1]) * v
      : h[kk] + (h[kk + 1026] - h[kk + 1025]) * u + (h[kk + 1025] - h[kk]) * v;
    assert.ok(Math.abs(terrain.baseHeightAt(-1024 + (i + u) * 2, -1024 + (j + v) * 2) - exp) < 1e-4);
  }
});

// RMS deviation of the surface from straight 1 m chords (10 points per chord), per ground type
function chordRms(filter, n = 60000) {
  let seed = 11, ss = 0, c = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < n * 20 && c < n; k++) {
    const x = -900 + rnd() * 1800, z = -700 + rnd() * 1600, a = rnd() * 6.283, dx = Math.cos(a), dz = Math.sin(a);
    if (!filter(x + dx * 0.5, z + dz * 0.5)) continue;
    const h0 = terrain.heightAt(x, z), h1 = terrain.heightAt(x + dx, z + dz);
    let s2 = 0;
    for (let q = 1; q < 10; q++) { const f = q / 10, d = terrain.heightAt(x + dx * f, z + dz * f) - (h0 + (h1 - h0) * f); s2 += d * d; }
    ss += s2 / 9; c++;
  }
  return Math.sqrt(ss / c);
}

test('micro-relief: roughness by ground type', () => {
  const on = (id) => (x, z) => terrain.groundAt(x, z) === GROUNDS[id];
  const rep = {};
  for (const id of ['pasture', 'longGrass', 'mud', 'gravelRoad', 'sand', 'rock', 'scrub']) rep[id] = chordRms(on(id), 6000);
  const f = terrain._fields;
  rep.sealedRoadCentre = chordRms((x, z) => {
    const k = Math.round((z + 1024) / 2) * 1025 + Math.round((x + 1024) / 2);
    return Math.abs(f.sealedSD[k]) < 250 && Math.abs(f.sealedSD[(Math.round((z + 1024) / 2) + 1) * 1025 + Math.round((x + 1024) / 2)]) < 250;
  }, 3000);
  console.log('  RMS deviation from 1 m chords (cm):', Object.entries(rep).map(([k, v]) => `${k} ${(v * 100).toFixed(2)}`).join(', '));
  assert.ok(rep.pasture > 0.02 && rep.pasture < 0.08, `pasture ${rep.pasture}`);
  assert.ok(rep.sealedRoadCentre < 0.005, `sealed ${rep.sealedRoadCentre}`);
  assert.ok(rep.scrub > rep.pasture && rep.longGrass > rep.pasture && rep.gravelRoad < rep.pasture);
  // launch spots are gentle
  for (const s of terrain.launchSites) {
    if (s.bigAir) continue;       // (the ski-jump stage starts on a tower; the hill under it is as it comes)
    assert.ok(terrain.microAmplitudeAt(s.position.x, s.position.z) < 1e-6, s.id);
    assert.ok(Math.abs(terrain.heightAt(s.position.x, s.position.z) - terrain.baseHeightAt(s.position.x, s.position.z)) < 1e-6);
  }
  // dam is flat water
  const pond = terrain.features.find((p) => p.type === 'pond');
  assert.ok(Math.abs(terrain.heightAt(pond.x + 3, pond.z - 4) - terrain.heightAt(pond.x - 5, pond.z + 2)) < 1e-6);
  const s = terrain.sample(0, 0, {});
  assert.ok(typeof s.rough === 'number' && s.rough >= 0);
});

test('sample cost', () => {
  const out = {};
  let acc = 0;
  for (let k = 0; k < 200000; k++) { terrain.sample(-300 + (k % 997) * 0.31, 200 + ((k / 997) | 0) * 0.07, out); acc += out.h; }
  const N = 500000, t = performance.now();
  for (let k = 0; k < N; k++) { terrain.sample(-300 + (k % 997) * 0.31, 200 + ((k / 997) | 0) * 0.07, out); acc += out.h; }
  const ns = ((performance.now() - t) / N) * 1e6;
  console.log(`  sample(): ${ns.toFixed(0)} ns per call`);
  assert.ok(Number.isFinite(acc));
  assert.ok(ns < 1500, `sample ${ns} ns`);
});

test('detail patch: exactly the physics surface, re-centres at speed, budgets', () => {
  const mesh = terrain.mesh;
  const patch = mesh.userData.patch;
  assert.ok(patch.triangles <= 30000, `patch tris ${patch.triangles}`);
  let meshes = 0;
  mesh.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes <= 6, `draw calls ${meshes}`);
  const site = terrain.getSite('woolshedRidge');
  terrain.setAnchor(site.position.x, site.position.z);
  const fx = -Math.sin(site.heading), fz = -Math.cos(site.heading);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let x = site.position.x, z = site.position.z, cost = 0, frames = 0;
  terrain.setFocus(x, z);
  const check = () => {
    // vertices of every active grid (inside its rim) are on heightAt
    for (const g of [patch.fine, patch.focus, patch.anchor]) {
      if (!g.active) continue;
      const n1 = g.n + 1, rim = g.cell === 2 ? 3 : 2;
      for (let t = 0; t < 300; t++) {
        const i = rim + Math.floor(rnd() * (g.n - 2 * rim)), j = rim + Math.floor(rnd() * (g.n - 2 * rim));
        const v = g.vOff + j * n1 + i, P = patch.pos;
        assert.ok(Math.abs(P[v * 3 + 1] - terrain.heightAt(P[v * 3], P[v * 3 + 2])) < 1e-4, `${g.kind} vertex`);
      }
    }
    // between vertices: the rendered surface is the same two-triangle split of heightAt at the grid corners
    for (const g of [patch.fine, patch.focus]) {
      const [x0, z0, x1, z1] = g.rect(), m = (g.cell === 2 ? 3 : 2) * g.cell + 0.01;
      for (let t = 0; t < 200; t++) {
        const px = x0 + m + rnd() * (x1 - x0 - 2 * m), pz = z0 + m + rnd() * (z1 - z0 - 2 * m);
        if (g === patch.focus) { const fr = patch.fine.rect(); if (px > fr[0] && px < fr[2] && pz > fr[1] && pz < fr[3]) continue; }
        const c = g.cell, fi = (px + 1024) / c, fj = (pz + 1024) / c, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
        const H = (a, b) => terrain.heightAt(-1024 + a * c, -1024 + b * c);
        const exp = u >= v ? H(i, j) + (H(i + 1, j) - H(i, j)) * u + (H(i + 1, j + 1) - H(i + 1, j)) * v
          : H(i, j) + (H(i + 1, j + 1) - H(i, j + 1)) * u + (H(i, j + 1) - H(i, j)) * v;
        assert.ok(Math.abs(terrain.renderHeightAt(px, pz) - exp) < 1e-3, `${g.kind} interior`);
      }
    }
    // around the focus the rendered ground is within a few cm of the physics ground (micro-relief between 0.5 m vertices)
    let ss = 0, n = 0;
    for (let t = 0; t < 400; t++) {
      const a = rnd() * 6.283, d = rnd() * 12, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      const e = terrain.renderHeightAt(px, pz) - terrain.heightAt(px, pz); ss += e * e; n++;
    }
    assert.ok(Math.sqrt(ss / n) < 0.03, `RMS render error near focus ${Math.sqrt(ss / n)}`);
    const fr = patch.fine.rect();
    assert.ok(x - fr[0] > 12 && fr[2] - x > 12 && z - fr[1] > 12 && fr[3] - z > 12, 'fine grid covers >= 12 m around the focus');
    const r = patch.focus.rect();
    assert.ok(x - r[0] > 48 && r[2] - x > 48 && z - r[1] > 48 && r[3] - z > 48, 'exact patch covers >= 48 m');
  };
  check();
  for (let k = 0; k < 900; k++) { // 15 s at 30 m/s, wandering a little
    x += fx * 0.5 + Math.sin(k / 40) * 0.2; z += fz * 0.5;
    const t = performance.now(); terrain.setFocus(x, z); cost += performance.now() - t; frames++;
    if (k % 150 === 149) check();
  }
  console.log(`  setFocus: ${(cost / frames).toFixed(3)} ms/frame avg at 30 m/s, ${patch.stats.recentres} re-centres`);
  assert.ok(cost / frames < 0.5);
  terrain.setAnchor(null);
  assert.ok(Number.isFinite(terrain.renderHeightAt(5000, 5000)));
});
