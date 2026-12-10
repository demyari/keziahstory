// node --test tests/area-ghandruk.test.mjs
// Nepal, the Khumbu (1.30; the area keeps its old id, 'ghandruk'): the hill builds the same every time, its launch spots
// each have a long clear fall line, and it carries the Dudh Kosi, Namche, Lukla's runway, base camp on the glacier and
// the other features the props read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGhandruk, SITES, LOOK } from '../js/world/terrain/ghandruk.js';
import { heightAtGrid } from '../js/world/terrain/areaKit.js';
import { Noise2 } from '../js/world/terrain/noise.js';

const SEED = 20251;
const t0 = performance.now();
const d = buildGhandruk(SEED);
const buildMs = performance.now() - t0;
const of = (type) => d.features.filter((f) => f.type === type);

function hashH(h) {
  let x = 0x811c9dc5;
  const u = new Uint32Array(h.buffer, h.byteOffset, h.length);
  for (let k = 0; k < u.length; k++) x = Math.imul(x ^ u[k], 0x01000193) >>> 0;
  return x;
}

test('deterministic: two builds give the same hill, ground and features', () => {
  const b = buildGhandruk(SEED);
  assert.equal(hashH(b.h), hashH(d.h));
  assert.deepEqual(Array.from(b.ground.subarray(0, 5000)), Array.from(d.ground.subarray(0, 5000)));
  assert.deepEqual(b.launchSites, d.launchSites);
  assert.equal(JSON.stringify(b.features), JSON.stringify(d.features));
});

test('builds in reasonable time', () => {
  // (generous: a loaded test machine is slow; the target is under 700 ms)
  assert.ok(buildMs < 3000, `${buildMs.toFixed(0)} ms`);
});

test('SITES: the eight spots, in order, with new themes and a description each', () => {
  assert.deepEqual(SITES.map((s) => s.id), ['npRice', 'npAirstrip', 'npMonastery', 'npMoraine', 'npGlacier', 'npLandslide', 'npMuleTrail', 'npSwingBridge']);
  assert.deepEqual(SITES.map((s) => s.difficulty), [1, 2, 2, 4, 3, 3, 3, 3]);
  const awhitu = ['home', 'wreck', 'night', 'camp', 'show', 'farm', 'road', 'paddies', 'shrine', 'pagoda', 'cedar'];
  for (const s of SITES) {
    assert.ok(typeof s.name === 'string' && s.name.length > 2, s.id);
    assert.ok(typeof s.description === 'string' && s.description.length > 30, s.id);
    assert.ok(typeof s.theme === 'string' && !awhitu.includes(s.theme), `${s.id} theme ${s.theme}`);
  }
  assert.equal(SITES.filter((s) => s.road).map((s) => s.id).join(), 'npMuleTrail');
});

test('launch sites from the build: finite, on the ground, inside the square', () => {
  assert.deepEqual(d.launchSites.map((s) => s.id), SITES.map((s) => s.id));
  let lo = Infinity, hi = -Infinity;
  for (const v of d.h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (const s of d.launchSites) {
    const { x, y, z } = s.position;
    assert.ok([x, y, z, s.heading].every(Number.isFinite), s.id);
    assert.ok(Math.abs(x) < 1000 && Math.abs(z) < 1000, s.id);
    assert.ok(y >= lo && y <= hi && y > 5, `${s.id} y ${y}`);
    assert.ok(Math.abs(y - heightAtGrid(d.h, x, z)) < 0.01, `${s.id} y off the ground`);
  }
});

test('every hand-placed spot has a long downhill run along its heading: no rise in it, no cliff off the pad', () => {
  for (const s of d.launchSites) {
    if (s.road) continue;
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
    const y0 = heightAtGrid(d.h, s.position.x, s.position.z);
    let prev = y0, worstRise = -Infinity;
    for (let t = 5; t <= 300; t += 5) {
      const y = heightAtGrid(d.h, s.position.x + fx * t, s.position.z + fz * t);
      worstRise = Math.max(worstRise, y - prev);
      prev = y;
    }
    assert.ok(y0 - prev > 60, `${s.id}: only ${(y0 - prev).toFixed(1)} m down in 300 m`);
    assert.ok(worstRise <= 1.5, `${s.id}: rises ${worstRise.toFixed(2)} m in one 5 m step`);
    // (and the first few metres off the pad are not a cliff)
    const y20 = heightAtGrid(d.h, s.position.x + fx * 20, s.position.z + fz * 20);
    assert.ok(y0 - y20 < 12, `${s.id}: drops ${(y0 - y20).toFixed(1)} m in the first 20 m`);
  }
});

test('the road spot is on the mule trail, heading down it', () => {
  const s = d.launchSites.find((q) => q.id === 'npMuleTrail');
  const trail = of('road').find((r) => r.name === 'Mule trail');
  assert.ok(trail);
  const near = Math.min(...trail.points.map((p) => Math.hypot(p.x - s.position.x, p.z - s.position.z)));
  assert.ok(near < 3, `${near.toFixed(1)} m off the trail`);
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  assert.ok(heightAtGrid(d.h, s.position.x + fx * 12, s.position.z + fz * 12) < s.position.y);
});

test('the hill: big relief, water in the gorge, the Dudh Kosi feature', () => {
  let lo = Infinity, hi = -Infinity, wet = 0;
  for (const v of d.h) { if (v < lo) lo = v; if (v > hi) hi = v; if (v < 0) wet++; }
  assert.ok(wet > 2000, `${wet} wet cells`);
  assert.ok(hi > 400 && hi < 500, `top ${hi}`);
  assert.ok(lo < -1, `bottom ${lo}`);
  const river = of('river');
  assert.equal(river.length, 1);
  assert.equal(river[0].name, 'Dudh Kosi');
  assert.ok(river[0].points.length > 20 && river[0].width > 10);
  // the river's line really is water
  const mid = river[0].points[river[0].points.length >> 1];
  assert.ok(heightAtGrid(d.h, mid.x, mid.z) < 0);
});

test('features: every required type, in the shapes the props read', () => {
  for (const t of ['village', 'bazaar', 'stupa', 'gompa', 'chortens', 'suspensionBridge', 'prayerFlags', 'maniWall', 'forest', 'river', 'road', 'airstrip', 'baseCamp', 'landslide', 'moraine', 'flightPath', 'pond', 'kicker']) {
    assert.ok(of(t).length >= 1, t);
  }
  const r1 = (v) => Number.isFinite(v) && Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
  const village = of('village')[0];
  assert.equal(village.name, 'Namche');
  assert.ok(village.houses.length >= 30 && village.houses.length <= 70, `${village.houses.length} houses`);
  for (const o of village.houses) {
    assert.ok(['stone', 'lodge', 'tin'].includes(o.kind), o.kind);
    assert.ok([o.x, o.z, o.y, o.w, o.d].every(r1) && Number.isFinite(o.yaw), JSON.stringify(o));
    // its pad is level
    const hs = [-1, 1].flatMap((a) => [-1, 1].map((b) => heightAtGrid(d.h, o.x + a * o.w * 0.3, o.z + b * o.d * 0.3)));
    assert.ok(Math.max(...hs) - Math.min(...hs) < 0.6, `house pad at ${o.x},${o.z} not level`);
  }
  assert.ok(village.houses.some((o) => o.kind === 'lodge') && village.houses.some((o) => o.kind === 'tin'));
  const stupa = of('stupa')[0];
  assert.ok([stupa.x, stupa.z, stupa.y].every(r1));
  assert.ok(Math.abs(heightAtGrid(d.h, stupa.x + 5, stupa.z) - stupa.y) < 0.5, 'stupa pad');
  const g = of('gompa')[0];
  assert.ok([g.x, g.z, g.y, g.w, g.d].every(r1) && Number.isFinite(g.yaw));
  const br = of('suspensionBridge')[0];
  assert.ok([br.x0, br.z0, br.y0, br.x1, br.z1, br.y1].every(r1));
  assert.ok(Math.abs(br.y0 - 1 - heightAtGrid(d.h, br.x0, br.z0)) < 0.3 && Math.abs(br.y1 - 1 - heightAtGrid(d.h, br.x1, br.z1)) < 0.3, 'anchors 1 m up');
  assert.ok(br.y0 > 1 && br.y1 > 1, 'anchors on dry banks');
  // the river runs between the anchors
  let wetBetween = false;
  for (let t = 0; t <= 1; t += 0.05) if (heightAtGrid(d.h, br.x0 + (br.x1 - br.x0) * t, br.z0 + (br.z1 - br.z0) * t) < 0) wetBetween = true;
  assert.ok(wetBetween, 'bridge crosses water');
  const flags = of('prayerFlags')[0];
  assert.ok(flags.lines.length >= 8 && flags.lines.length <= 20, `${flags.lines.length} lines`);
  for (const l of flags.lines) {
    const L = Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z);
    assert.ok(L >= 20 && L <= 60 && [l.a.x, l.a.z, l.b.x, l.b.z].every(r1), `line ${L}`);
  }
  for (const w of of('maniWall')) {
    let L = 0;
    for (let k = 1; k < w.points.length; k++) L += Math.hypot(w.points[k].x - w.points[k - 1].x, w.points[k].z - w.points[k - 1].z);
    assert.ok(L >= 15 && L <= 60, `mani wall ${L.toFixed(1)} m`);
  }
  const forests = of('forest');
  for (const f of forests) assert.ok(['rhododendron', 'pine', 'alder', 'bamboo'].includes(f.species) && f.r > 0 && f.name, JSON.stringify(f));
  for (const sp of ['rhododendron', 'pine', 'alder', 'bamboo']) assert.ok(forests.some((f) => f.species === sp), sp);
  const roads = of('road');
  assert.deepEqual(roads.map((r) => r.surface).sort(), ['gravel', 'sealed'], 'the mule trail and the valley highway');
  assert.ok(roads.every((r) => r.points.length > 10 && r.width > 3));
  const hw = roads.find((r) => r.surface === 'sealed');
  assert.ok(Array.isArray(hw.mix) && hw.mix.includes('truck') && hw.mix.includes('bus'), 'trucks and buses on the highway');
  assert.ok(d.areaData && d.areaData.tmask && d.areaData.tmask.length === d.h.length);
});

test('nothing stands in a launch lane: no thing, building, tree, animal or wall piece (the tyre is still slow there)', async () => {
  const { Terrain } = await import('../js/world/terrain.js');
  const { Props } = await import('../js/world/props.js');
  const T = new Terrain(undefined, { area: 'ghandruk' }), P = new Props(T);
  const seg = (x, z, l) => { const vx = l.x1 - l.x0, vz = l.z1 - l.z0, L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - l.x0) * vx + (z - l.z0) * vz) / L2)); return Math.hypot(x - l.x0 - vx * t, z - l.z0 - vz * t); };
  assert.ok(P.lanes.length >= 6, 'the lanes are known');
  const bad = [];
  for (const l of P.lanes) {
    for (const o of P.stuff.list) if (!o.out && !o.T.flush && seg(o.x0, o.z0, l) < l.hw) bad.push(`${o.type} ${o.x0.toFixed(0)},${o.z0.toFixed(0)}`);
    for (const f of P.footprints) if (seg(f.x, f.z, l) < l.hw + (f.r || 0)) bad.push(`building ${f.x.toFixed(0)},${f.z.toFixed(0)}`);
    for (const t of P.trees.trees) if (seg(t.x, t.z, l) < l.hw) bad.push(`tree ${t.x.toFixed(0)},${t.z.toFixed(0)}`);
    for (const a of P.animals.list) if (seg(a.x, a.z, l) < l.hw) bad.push(`animal ${a.x.toFixed(0)},${a.z.toFixed(0)}`);
    for (const q of P.wallSpans || []) if (seg((q.a.x + q.b.x) / 2, (q.a.z + q.b.z) / 2, l) < l.hw) bad.push(`wall ${q.a.x.toFixed(0)},${q.a.z.toFixed(0)}`);
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} things in the launch lanes`);
});

test('LOOK: palette, water, sky, and snowy peaks all round, the highest up the valley behind (Everest, Lhotse)', () => {
  for (const k of [0, 1, 3, 4, 5, 6, 8, 10]) assert.ok(Number.isInteger(LOOK.palette[k]), `palette ${k}`);
  assert.equal(LOOK.sea.length, 3);
  assert.ok(LOOK.sky.sunDir.length === 3 && LOOK.tint.high.length === 2);
  const n2 = new Noise2(7);
  let frontMax = 0, backMax = 0, snowy = 0;
  for (let k = 0; k < 360; k++) {
    const a = (k / 360) * Math.PI * 2;
    let sd = (a * 180) / Math.PI; if (sd > 180) sd -= 360;
    const r = LOOK.skyline(sd, n2, a);
    assert.ok(Number.isFinite(r.h) && Number.isFinite(r.snow), `skyline at ${sd}`);
    if (Math.abs(sd) < 90) { frontMax = Math.max(frontMax, r.h); if (r.snow > 0) snowy++; } else backMax = Math.max(backMax, r.h);
  }
  assert.ok(frontMax > 1800, `front peaks ${frontMax}`);
  assert.ok(backMax > 2500, `the big peaks behind ${backMax}`);
  assert.ok(snowy > 40, `${snowy} snowy bearings`);
  for (const [x, z] of [[1500, 0], [-1500, 500], [0, 1600], [300, -1500]]) {
    const v = LOOK.outer(x, z, n2);
    assert.ok(Number.isFinite(v) && v > 150 && v < 600, `outer ${x},${z} = ${v}`);
  }
});

test('the ground is whole: a height everywhere (1.30: the runway shelf once left a hole of NaN over the airstrip)', () => {
  let bad = 0;
  for (const v of d.h) if (!Number.isFinite(v)) bad++;
  assert.equal(bad, 0, `${bad} cells with no height`);
});

test('Lukla: the runway is a straight even slope down, level across, with the drop past its foot; the plane flies off it', () => {
  const s = of('airstrip')[0];
  assert.ok(s && s.top > s.end && s.hw >= 12);
  let prev = Infinity;
  for (let z = s.top - 2; z >= s.end + 2; z -= 10) {
    const y = heightAtGrid(d.h, s.x, z);
    assert.ok(y < prev, `the runway climbs at z ${z}`);
    prev = y;
    assert.ok(Math.abs(heightAtGrid(d.h, s.x - s.hw + 1, z) - heightAtGrid(d.h, s.x + s.hw - 1, z)) < 0.6, `not level across at z ${z}`);
  }
  const grade = (heightAtGrid(d.h, s.x, s.top - 2) - heightAtGrid(d.h, s.x, s.end + 2)) / (s.top - s.end - 4);
  assert.ok(grade > 0.09 && grade < 0.16, `grade ${grade.toFixed(3)}`);
  assert.ok(heightAtGrid(d.h, s.x, s.end - 30) < heightAtGrid(d.h, s.x, s.end) - 10, 'the drop past the end');
  const fp = of('flightPath')[0];
  assert.equal(fp.points.length, fp.ys.length);
  for (let k = 0; k < fp.points.length; k++) {
    const p = fp.points[k];
    if (Math.abs(p.x) > 1020 || Math.abs(p.z) > 1020) continue;
    assert.ok(fp.ys[k] >= heightAtGrid(d.h, p.x, p.z) - 0.5, `the plane goes through the hill at ${p.x}, ${p.z}`);
  }
});

test('base camp is on the glacier, the lake below its snout, and the glacier is a tongue, not a box (1.30)', () => {
  const ice = d.areaData.ice, N = Math.round(Math.sqrt(ice.length));
  const at = (x, z) => ice[Math.round((z + 1024) / 2) * N + Math.round((x + 1024) / 2)];
  const bc = of('baseCamp')[0];
  assert.ok(at(bc.x, bc.z) > 0.5, 'base camp on the ice');
  const lake = of('pond')[0];
  assert.ok(at(lake.x, lake.z) < 0.5, 'the lake is not under the ice');
  // narrower near the snout than at the top
  const width = (z) => { let n = 0; for (let x = -1020; x <= 1020; x += 2) if (at(x, z) > 0.5) n++; return n * 2; };
  assert.ok(width(700) < width(980) * 0.75, `widths ${width(700)} at 700, ${width(980)} at 980`);
  assert.ok(width(980) > 200, 'a wide icefield at the top');
});

test('jumps all over the open hill: kickers, and ski jumps on the ice and the snow', () => {
  const k = of('kicker');
  assert.ok(k.length >= 150, `${k.length} kickers`);
  assert.ok(k.filter((q) => q.kind === 'ski').length >= 3, 'ski jumps');
  for (const q of k) assert.ok([q.x, q.z, q.dx, q.dz, q.L, q.W, q.lip].every(Number.isFinite) && Math.abs(q.x) < 1000 && Math.abs(q.z) < 1000, JSON.stringify(q));
});
