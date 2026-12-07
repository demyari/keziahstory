// node --test tests/vegetation.test.mjs
// Grass (js/render/grass.js) and Tracks (js/render/tracks.js) against the real Terrain, without WebGL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { GROUNDS } from '../js/world/grounds.js';
import { Grass } from '../js/render/grass.js';
import { Tracks } from '../js/render/tracks.js';

const terrain = new Terrain();
const site = terrain.getSite('trig');

/** The detail patch's surface: heightAt at the vertices of a `cell` m lattice, cells split along (0,0)-(1,1). */
function lattice(x, z, cell) {
  const fx = (x + 1024) / cell, fz = (z + 1024) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const x0 = i * cell - 1024, z0 = j * cell - 1024, H = (a, b) => terrain.heightAt(a, b);
  const y00 = H(x0, z0), y11 = H(x0 + cell, z0 + cell);
  if (u >= v) { const y10 = H(x0 + cell, z0); return y00 + (y10 - y00) * u + (y11 - y10) * v; }
  const y01 = H(x0, z0 + cell);
  return y00 + (y11 - y01) * u + (y01 - y00) * v;
}

test('budget: grass + clutter + tracks <= 60k triangles and <= 4 draw calls', () => {
  const grass = new Grass(terrain), tracks = new Tracks(terrain);
  let meshes = 0;
  grass.mesh.traverse((o) => { if (o.isMesh) meshes++; });
  assert.equal(meshes, grass.drawCalls);
  const gt = grass.blades.geometry.index.count / 3 * grass.bladeCount + grass.clutter.geometry.index.count / 3 * grass.clutterCount;
  assert.equal(gt, grass.triangles);
  assert.equal(tracks.mesh.geometry.index.count / 3, tracks.triangles);
  console.log(`  grass ${grass.triangles} tris (${grass.bladeCount} blade patches x ${grass.bladeTriangles}, ${grass.clutterCount} clutter x ${grass.clutterTriangles}), tracks ${tracks.triangles} tris; ${grass.drawCalls + tracks.drawCalls} draw calls`);
  assert.ok(grass.triangles + tracks.triangles <= 60000, `${grass.triangles + tracks.triangles} triangles`);
  assert.ok(grass.drawCalls + tracks.drawCalls <= 4);
  assert.ok(grass.mesh.isObject3D && tracks.mesh.isObject3D);
});

test('instances are inside the radius and sit on the terrain (render lattice of heightAt)', () => {
  const grass = new Grass(terrain);
  grass.update(0.016, 0, site.position, null);
  const f = grass._bf, u = grass._bu;
  let alive = 0, worst = 0, worstPhys = 0, far = 0;
  for (let k = 0; k < grass.bladeCount; k++) {
    const o = k * 8, x = f[o], y = f[o + 1], z = f[o + 2], sy = f[o + 5], fade = f[o + 7];
    if (!(sy > 0)) continue;
    alive++;
    assert.ok(Number.isFinite(x + y + z));
    const d = Math.hypot(x - site.position.x, z - site.position.z);
    if (d < fade) far = Math.max(far, d);           // visible instances only (the shader hides d >= fade)
    assert.ok(fade <= grass.radius + 1e-6);
    worst = Math.max(worst, Math.abs(y + 0.012 - lattice(x, z, 0.5)));
    const dy = (u[k * 12 + 11] / 255 - 0.5) * 0.6;   // offset to the 2 m lattice, used outside the fine patch
    assert.ok(Math.abs(y + 0.012 + dy - lattice(x, z, 2)) < 0.004 || Math.abs(dy) > 0.29);
    worstPhys = Math.max(worstPhys, Math.abs(lattice(x, z, 0.5) - terrain.heightAt(x, z)));
  }
  const c = grass._cf;
  for (let k = 0; k < grass.clutterCount; k++) {
    const o = k * 8;
    if (!(c[o + 5] > 0)) continue;
    assert.ok(Math.abs(c[o + 1] - lattice(c[o], c[o + 2], 0.5)) < 0.2, 'clutter near the ground');
  }
  console.log(`  ${alive}/${grass.bladeCount} blade patches alive on pasture; root vs 0.5 m lattice ${worst.toExponential(1)} m; lattice vs heightAt up to ${worstPhys.toFixed(3)} m; farthest visible ${far.toFixed(1)} m`);
  assert.ok(alive > grass.bladeCount * 0.8, 'pasture is covered');
  assert.ok(worst < 1e-3);
  assert.ok(worstPhys < 0.25, 'the lattice stays close to the physics surface');
  assert.ok(far <= grass.radius);
});

test('ground types get different dressing; sealed road and open water stay bare', () => {
  const grass = new Grass(terrain);
  const count = (x, z) => {
    grass.rebuild({ x, y: terrain.heightAt(x, z), z });
    let blades = 0, clutter = 0;
    const lv = grass.levels[0];
    for (let k = 0; k < lv.N * lv.N * lv.bn; k++) if (grass._bf[k * 8 + 5] > 0) blades++;
    for (let k = 0; k < lv.N * lv.N * lv.cn; k++) if (grass._cf[k * 8 + 5] > 0) clutter++;
    return { blades, clutter };
  };
  const pasture = count(0, 600), long = count(-468, 348), sand = count(-957, -580), sea = count(-1000, -1000);
  console.log('  level-0 instances', JSON.stringify({ pasture, long, sand, sea }));
  assert.ok(pasture.blades > 1000 && long.blades > 1000);
  assert.ok(sand.blades < pasture.blades * 0.5 && sand.clutter > 20);
  assert.equal(sea.blades + sea.clutter, 0);
  // straight along Awhitu Road: nothing grows on the seal itself
  let onSeal = 0, grown = 0;
  grass.rebuild({ x: 149.5, y: 5, z: -351 });
  for (let k = 0; k < grass.bladeCount; k++) {
    const o = k * 8;
    if (terrain.groundAt(grass._bf[o], grass._bf[o + 2]) === GROUNDS.sealedRoad) { onSeal++; if (grass._bf[o + 5] > 0) grown++; }
  }
  assert.ok(onSeal > 20 && grown === 0, `${grown}/${onSeal} grown on the seal`);
});

test('update(): deterministic, amortised, fast and allocation-free while rolling', () => {
  const a = new Grass(terrain), b = new Grass(terrain);
  a.update(0.016, 0, site.position, null); b.update(0.016, 0, site.position, null);
  assert.deepEqual(a._bf.subarray(0, 4000), b._bf.subarray(0, 4000));
  const grass = a, tracks = new Tracks(terrain);
  const tyre = { position: { x: 0, y: 0, z: 0 }, radius: 0.33, width: 0.22, speed: 20, onGround: true };
  const focus = tyre.position, cam = { position: { x: 0, y: 0, z: 0 } };
  const run = (frames, speed) => {
    let maxFill = 0, total = 0;
    for (let i = 0; i < frames; i++) {
      focus.x += 0.3 * speed * 0.016; focus.z -= speed * 0.016;
      focus.y = terrain.heightAt(focus.x, focus.z) + 0.33;
      cam.position.x = focus.x; cam.position.z = focus.z + 6; cam.position.y = focus.y + 2;
      grass.update(0.016, i * 0.016, focus, tyre, cam);
      tracks.addPoint(focus.x, focus.z, 0.22, terrain.groundAt(focus.x, focus.z), 0.4);
      tracks.update(0.016, focus);
      maxFill = Math.max(maxFill, grass.lastFill); total += grass.lastFill;
    }
    return { maxFill, avgFill: total / frames };
  };
  focus.x = site.position.x; focus.z = site.position.z;
  run(600, 20);                                        // warm up the JIT
  const t0 = performance.now();
  const r = run(3000, 20);                             // 50 s at 20 m/s (72 km/h) = 1 km
  const ms = (performance.now() - t0) / 3000;
  console.log(`  rolling at 20 m/s: ${ms.toFixed(4)} ms per frame (grass.update + tracks.addPoint), re-seeding ${r.avgFill.toFixed(0)} instances/frame avg, ${r.maxFill} max`);
  assert.ok(r.maxFill <= 400, 're-seeding is capped per frame');
  assert.ok(ms < 0.5, `${ms.toFixed(3)} ms per frame`);
  // standing still costs next to nothing and re-seeds nothing
  const t1 = performance.now();
  for (let i = 0; i < 2000; i++) { grass.update(0.016, i * 0.016, focus, tyre, cam); assert.equal(grass.lastFill, 0); }
  const still = (performance.now() - t1) / 2000;
  console.log(`  standing still: ${still.toFixed(4)} ms per frame`);
  assert.ok(still < 0.05);
  // allocation: a long roll must not grow the heap (generous bound; typed arrays are preallocated)
  if (globalThis.gc) globalThis.gc();
  const h0 = process.memoryUsage().heapUsed;
  run(4000, 20);
  const grown = process.memoryUsage().heapUsed - h0;
  console.log(`  heap change over 4000 frames: ${(grown / 1024).toFixed(0)} KiB`);
  assert.ok(grown < 3 * 1024 * 1024, `${grown} bytes`);
  // the GPU update lists stay bounded even though nothing ever uploads them here
  for (const st of [grass._sbf, grass._sbu, grass._scf, grass._scu]) assert.ok(st.buffer.updateRanges.length <= 24);
  for (const st of tracks._ranges) assert.ok(st.attr.updateRanges.length <= 1);
});

test('the trail map remembers the tyre, wraps cleanly and recovers', () => {
  const grass = new Grass(terrain);
  const p = { x: site.position.x, y: site.position.y, z: site.position.z };
  const tyre = { position: p, radius: 0.33, width: 0.22, onGround: true };
  grass.update(0.016, 0, p, tyre);
  const at = (x, z) => grass._trail[(Math.floor(z / 0.4) & 255) * 256 + (Math.floor(x / 0.4) & 255)];
  for (let i = 0; i < 100; i++) { p.z -= 0.25; grass.update(0.016, i * 0.016, p, tyre); }
  assert.ok(at(p.x, p.z + 5) > 200, 'pressed where it rolled');
  assert.equal(at(p.x + 5, p.z + 5), 0, 'untouched beside the lane');
  assert.ok(grass.uniforms.uGTyre.value.w > 0);
  tyre.onGround = false;
  grass.update(0.016, 2, p, tyre);
  assert.equal(grass.uniforms.uGTyre.value.w, 0, 'no press while airborne');
  for (let i = 0; i < 60 * 100; i++) grass.update(1 / 60, i / 60, p, tyre);   // 100 s later
  assert.equal(at(p.x, p.z + 5), 0, 'the lane has stood back up');
  // roll far away: everything that wrapped is wiped, so no ghost lanes 102.4 m on
  tyre.onGround = true;
  for (let i = 0; i < 2000; i++) { p.z -= 0.3; grass.update(0.016, i * 0.016, p, tyre); }
  let lit = 0;
  for (let k = 0; k < grass._trail.length; k++) if (grass._trail[k]) lit++;
  assert.ok(lit > 100 && lit < 256 * 12, `${lit} texels lit: one lane across the window`);
  grass.clearTrail();
  assert.equal(grass._trail.reduce((a, v) => a + v, 0), 0);
});

test('tracks: ribbon follows the ground, breaks on take-off, reuses its ring buffer', () => {
  const tracks = new Tracks(terrain, { segments: 256 });
  assert.equal(tracks.triangles, 256 * 6);
  let x = site.position.x, z = site.position.z;
  for (let i = 0; i < 40; i++) { z -= 0.3; x += Math.sin(i * 0.4) * 0.08; tracks.addPoint(x, z, 0.22, terrain.groundAt(x, z), 0.4); }
  const used = tracks._count;
  assert.ok(used >= 5 && used <= 42, `${used} segments for 12 m`);
  assert.equal(tracks.mesh.geometry.drawRange.count, used * 18);
  assert.ok(Math.abs(tracks.length - 12) < 1.5);
  for (let s = 0; s < used; s++) {
    for (let v = 0; v < 8; v++) {
      const o = (s * 8 + v) * 3, px = tracks._pos[o], py = tracks._pos[o + 1], pz = tracks._pos[o + 2];
      const lift = py - lattice(px, pz, 0.5);
      assert.ok(lift > 0.02 && lift < 0.06, `lift ${lift}`);
      assert.ok(Math.abs(tracks._age[o + 2] - (lattice(px, pz, 2) - lattice(px, pz, 0.5))) < 1e-4);
      assert.ok(Math.hypot(px - site.position.x, pz - site.position.z) < 14);
    }
    // feathered: the outer vertices are transparent, the core is not (except on the caps)
    const c = s * 32;
    assert.equal(tracks._col[c + 3], 0); assert.equal(tracks._col[c + 15], 0);
    assert.ok(tracks._col[c + 16 + 7] > 0 || tracks._col[c + 7] > 0);
  }
  // a hop: nothing is drawn across the gap
  tracks.breakLine();
  const afterBreak = tracks._count;
  assert.equal(afterBreak, used + 1, 'end cap');
  z -= 8;
  tracks.addPoint(x, z, 0.22, terrain.groundAt(x, z), 1);          // landing
  tracks.breakLine();                                              // ... and straight back up: a lone divot
  assert.equal(tracks._count, afterBreak + 2);
  for (let s = afterBreak; s < tracks._count; s++) for (let v = 0; v < 8; v++) {
    const o = (s * 8 + v) * 3;
    assert.ok(Math.hypot(tracks._pos[o] - x, tracks._pos[o + 2] - z) < 1.2, 'the divot is local');
  }
  // water leaves nothing; a gentle roll on the seal leaves nothing, a skid does
  const n0 = tracks._count;
  tracks.addPoint(0, 0, 0.22, GROUNDS.water, 1); tracks.addPoint(0.5, 0, 0.22, GROUNDS.water, 1);
  tracks.addPoint(0, 0, 0.22, GROUNDS.sealedRoad, 0.2); tracks.addPoint(0.5, 0, 0.22, GROUNDS.sealedRoad, 0.2);
  tracks.breakLine();
  assert.equal(tracks._count, n0);
  tracks.addPoint(0, 0, 0.22, GROUNDS.sealedRoad, 0.9); tracks.addPoint(0.5, 0, 0.22, GROUNDS.sealedRoad, 0.9);
  assert.ok(tracks._count > n0);
  // ring buffer: a long roll never exceeds its segments, and clear() empties it
  for (let i = 0; i < 3000; i++) { z -= 0.3; x += Math.sin(i * 0.3) * 0.1; tracks.addPoint(x, z, 0.22, GROUNDS.pasture, 0.4); }
  assert.equal(tracks._count, 256);
  assert.equal(tracks.mesh.geometry.drawRange.count, 256 * 18);
  tracks.clear();
  assert.equal(tracks.mesh.geometry.drawRange.count, 0);
  assert.equal(tracks.length, 0);
});

test('lattice planting matches Terrain.renderHeightAt inside the detail patch (when the terrain has one)', (t) => {
  if (typeof terrain.setFocus !== 'function' || typeof terrain.renderHeightAt !== 'function') { t.skip('no detail patch'); return; }
  terrain.mesh;                       // builds the patch (no WebGL needed)
  terrain.setFocus(site.position.x, site.position.z);
  let fine = 0, coarse = 0;
  for (let k = 0; k < 400; k++) {
    const a = k * 2.399, r = 0.5 + (k % 40) * 0.3, x = site.position.x + Math.cos(a) * r, z = site.position.z + Math.sin(a) * r;
    fine = Math.max(fine, Math.abs(terrain.renderHeightAt(x, z) - lattice(x, z, 0.5)));
    const R = 26 + (k % 40) * 0.5, X = site.position.x + Math.cos(a) * R, Z = site.position.z + Math.sin(a) * R;
    coarse = Math.max(coarse, Math.abs(terrain.renderHeightAt(X, Z) - lattice(X, Z, 2)));
  }
  console.log(`  rendered ground vs lattice: fine ${fine.toExponential(1)} m (within 12 m), 2 m ${coarse.toExponential(1)} m (26-46 m)`);
  assert.ok(fine < 0.01, `fine ${fine}`);
  assert.ok(coarse < 0.02, `coarse ${coarse}`);
});

test("another place's grass tufts take that place's ground colours, not Awhitu's greens (review 12)", () => {
  const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  const T = new Terrain(undefined, { area: 'kumano' }), pal = T.look.palette;
  const g = new Grass(T);
  assert.deepEqual(g.tuftBase.pasture.map((v) => v.toFixed(3)), hex(pal[0]).map((v) => v.toFixed(3)));
  assert.deepEqual(g.tuftBase.long.map((v) => v.toFixed(3)), hex(pal[1]).map((v) => v.toFixed(3)));
  assert.equal(g.tuftBase.tints, false, "Awhitu's high-country and wet-flat greens are not mixed into another place's tufts");
  const a = new Grass(new Terrain());
  assert.deepEqual(a.tuftBase.pasture.map((v) => v.toFixed(3)), hex(0x6c9a3c).map((v) => v.toFixed(3)));
  assert.equal(a.tuftBase.tints, true);
});
