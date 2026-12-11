// Phase 5: no tree crown floats in the air, and the props drawn with bevelled shapes are sound.
//  * every tree (not the bushes): its wood (the trunk drawn up to TRUNK_TOP, and every limb, joined to the trunk or to
//    a limb that is) runs well into the foliage, and every lump of foliage has wood in it;
//  * the scenery pohutukawa, cabbage tree and ponga (scenery3d.js): their boughs reach every puff;
//  * the bevelled shapes and the props built from them: finite, outward, not a plain box, within their triangles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canopyGeo, insideBlob, TRUNK_TOP, TREE_SPECIES, trunkGeo } from '../js/world/props/flora.js';
import { sceneryModel, sceneryParts } from '../js/render/scenery3d.js';
import { SHAPES, stuffGeo, LEVELLED } from '../js/world/props/stuff.js';
import { ROAM_POOL, FILL_POOL } from '../js/world/props/roam.js';
import { ROAM_KITS } from '../js/world/props/kits.js';
import { STUFF } from '../js/world/props/stuffData.js';

const lerp = (a, b, t) => a + (b - a) * t;
const at = (w, t) => [lerp(w.a[0], w.b[0], t), lerp(w.a[1], w.b[1], t), lerp(w.a[2], w.b[2], t)];

/** Is (x, y, z) inside foliage part f (canopy units: xz in H*w, y in H)? */
function inside(f, [x, y, z], s = 1) {
  const dx = x - f.c?.[0], dz = z - f.c?.[2];
  switch (f.kind) {
    case 'blob': return insideBlob(f, x, y, z, s);
    case 'whorl': {
      // a cone from the rim (at y, at least 0.72 r out) up to the tip at y + h; closed, its underside rises to y + 0.22 h
      // (conservative: a rim point is at least 0.72 r out, and a 4-point rim's sides come in to cos 45° of that)
      const q = Math.hypot(dx, dz) / (0.51 * f.r);
      if (q > 1) return false;
      const lo = f.c[1] + (f.closed ? 0.22 * f.h * (1 - q) : -0.25 * f.h), hi = f.c[1] + f.h * (1 - q);
      return y >= lo && y <= hi;
    }
    case 'spindle': {
      const R = f.rings, d = Math.hypot(x, z);
      if (y < R[0][0] - 0.03 || y > f.top) return false;
      for (let k = 0; k < R.length; k++) {
        const [y1, r1] = R[k], [y2, r2] = R[k + 1] || [f.top, 0];
        if (y <= y2) return d <= 0.63 * (y <= y1 ? r1 : lerp(r1, r2, (y - y1) / (y2 - y1)));   // (0.78 r at least, and 5 sides)
      }
      return false;
    }
    case 'bell': {
      const R = [[f.apex, 0], ...f.rings], d = Math.hypot(x, z);
      for (let k = 0; k < R.length - 1; k++) {
        const [y1, r1] = R[k], [y2, r2] = R[k + 1];
        if (y <= y1 && y >= y2) return d <= 0.85 * lerp(r1, r2, (y1 - y) / (y1 - y2));
      }
      return false;
    }
    case 'tuft': case 'fan': return Math.hypot(dx, y - f.c[1], dz) < f.R * 0.6;
    default: throw new Error('unknown foliage ' + f.kind);
  }
}

/** How close point p comes to wood segment w, less w's thickness there. */
function gap(w, p) {
  const ab = [w.b[0] - w.a[0], w.b[1] - w.a[1], w.b[2] - w.a[2]], ap = [p[0] - w.a[0], p[1] - w.a[1], p[2] - w.a[2]];
  const L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2));
  const q = at(w, t);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - lerp(w.r0, w.r1, t);
}

/** The wood joined to the ground: the first piece (the trunk), then every piece that starts on joined wood. */
function joined(wood, tol) {
  const on = [wood[0]], rest = wood.slice(1);
  for (let grew = true; grew;) {
    grew = false;
    for (let i = rest.length - 1; i >= 0; i--) if (on.some((w) => gap(w, rest[i].a) <= tol)) { on.push(rest.splice(i, 1)[0]); grew = true; }
  }
  return { on, loose: rest };
}

/** The checks: every piece of wood joined, `reach` of it inside the foliage, and wood in every lump. */
function checkTree(name, wood, foliage, inFol, reach) {
  const { on, loose } = joined(wood, 0.02);
  assert.equal(loose.length, 0, `${name}: limbs not joined to the trunk: ${JSON.stringify(loose.map((w) => w.a))}`);
  let len = 0;
  for (const w of on) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1], w.b[2] - w.a[2]);
    for (let s = 0; s < 40; s++) if (foliage.some((f) => inFol(f, at(w, (s + 0.5) / 40)))) len += L / 40;
  }
  assert.ok(len >= reach, `${name}: only ${len.toFixed(3)} of wood inside the foliage (want ${reach})`);
  foliage.forEach((f, i) => {
    // (into the lump, not grazing it: a lump is lumpy, 0.85 of its radius is inside its skin)
    const ok = on.some((w) => { for (let s = 0; s <= 20; s++) if (inFol(f, at(w, s / 20), 0.85)) return true; return false; });
    assert.ok(ok, `${name}: foliage ${i} (${f.kind || 'puff'} at ${JSON.stringify(f.c)}) has no wood in it: it floats`);
  });
}

// (not the dead tree, which has no leaves, nor bamboo, whose leaves are blades growing out of the culms themselves)
const TREES = Object.keys(TREE_SPECIES).filter((k) => !TREE_SPECIES[k].bush && k !== 'deadTree' && k !== 'bamboo');

test('every tree: the trunk and limbs reach into the crown, and no lump of foliage floats', () => {
  assert.ok(TREES.length >= 19, TREES.join());
  for (const sp of TREES) {
    const S = TREE_SPECIES[sp], g = canopyGeo(sp), { wood, foliage } = g.userData;
    assert.ok(foliage.length > 0, sp);
    // the drawn trunk in canopy units: up the middle to TRUNK_TOP (or trunkFrac), as thick as it is drawn at the top
    const wide = S.w || 1, Hm = (S.h[0] + S.h[1]) / 2, rt = 0.68 * S.trunkR / (Hm * wide);
    const top = TRUNK_TOP[sp] ?? S.trunkFrac;
    const trunk = { a: [0, 0, 0], b: [0, top, 0], r0: rt * 1.4, r1: rt };
    checkTree(sp, [trunk, ...wood], foliage, inside, 0.08);
    // (the bridge: the trunk is wood from the ground, so from below trunkFrac - 0.06, up past trunkFrac into the leaves)
    assert.ok(top >= S.trunkFrac, `${sp}: the drawn trunk stops below its solid part`);
    g.dispose();
  }
});

test('every tree is wound outward (bark and leaves are drawn one-sided): limbs, lumps and whorls', () => {
  for (const sp of Object.keys(TREE_SPECIES)) {
    const g = canopyGeo(sp), p = g.attributes.position, { wood, foliage } = g.userData;
    const face = (t) => {
      const i = t * 3, a = [p.getX(i), p.getY(i), p.getZ(i)], b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], c = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      return { m: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], top: Math.max(a[1], b[1], c[1]),
        w: [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]] };
    };
    for (const w of wood) for (let t = w.t0; t < w.t1; t++) {
      // out from the limb's axis
      const { m, w: n } = face(t), ab = [w.b[0] - w.a[0], w.b[1] - w.a[1], w.b[2] - w.a[2]], L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      const s = ((m[0] - w.a[0]) * ab[0] + (m[1] - w.a[1]) * ab[1] + (m[2] - w.a[2]) * ab[2]) / L2, q = at(w, s);
      assert.ok(n[0] * (m[0] - q[0]) + n[1] * (m[1] - q[1]) + n[2] * (m[2] - q[2]) > 0, `${sp}: a limb face is wound inward`);
    }
    for (const f of foliage) {
      if (f.t1 == null) continue;
      for (let t = f.t0; t < f.t1; t++) {
        const { m, w: n, top } = face(t);
        if (f.kind === 'blob') assert.ok(n[0] * (m[0] - f.c[0]) + n[1] * (m[1] - f.c[1]) + n[2] * (m[2] - f.c[2]) > 0, `${sp}: a lump face is wound inward`);
        // a whorl: the faces up to its tip look up, the closed underneath looks down
        else assert.ok(Math.abs(top - (f.c[1] + f.h)) < 0.02 ? n[1] > 0 : n[1] < 0, `${sp}: a whorl face is wound the wrong way`);
      }
    }
    g.dispose();
  }
});

test('no trunk ends open in the air: its top (it has no cap) is inside the leaves, or under a cap of bark', () => {
  const bad = [];
  for (const sp of Object.keys(TREE_SPECIES).filter((k) => !TREE_SPECIES[k].bush)) {
    const S = TREE_SPECIES[sp], g = canopyGeo(sp), { foliage, wood, caps = [] } = g.userData;
    const wide = S.w || 1, Hm = (S.h[0] + S.h[1]) / 2, rt = 0.68 * S.trunkR / (Hm * wide), top = TRUNK_TOP[sp] ?? S.trunkFrac;
    const pts = [[0, top, 0]];
    for (let i = 0; i < 6; i++) pts.push([Math.cos(i / 6 * 6.283) * rt, top, Math.sin(i / 6 * 6.283) * rt]);
    // (a fan of fronds is flat leaves out from a hub: it covers nothing, so it does not count here)
    const covered = (p) => foliage.some((f) => f.kind !== 'fan' && inside(f, [p[0], p[1] + 0.01, p[2]])) || caps.some((c) => Math.abs(c.y - top) < 0.01 && c.r >= rt)
      || wood.some((w) => gap(w, p) < -1e-4);   // (inside a wider piece of wood: a nīkau's crownshaft)
    const open = pts.filter((p) => !covered(p)).length;
    if (open) bad.push(`${sp} (${open} of 7 points, top ${top})`);
    g.dispose();
  }
  assert.deepEqual(bad, [], `trunk tops open in the air: ${bad.join(', ')}`);
});

test('the trunk: six-sided and flared at the root, rings at 0, 0.35 and 1 (three points at the top), 21 triangles', () => {
  const g = trunkGeo(), p = g.attributes.position, ys = new Set();
  assert.equal(p.count / 3, 21);
  let rBot = 0, rTop = 0;
  for (let i = 0; i < p.count; i++) {
    const y = +p.getY(i).toFixed(3), r = Math.hypot(p.getX(i), p.getZ(i));
    ys.add(y);
    if (y === 0) rBot = Math.max(rBot, r);
    if (y === 1) rTop = Math.max(rTop, r);
    assert.ok(Number.isFinite(r));
  }
  assert.deepEqual([...ys].sort((a, b) => a - b), [0, 0.35, 1]);
  assert.ok(rBot > rTop * 1.4, `root flare ${rBot} vs ${rTop}`);
});

test('the pine-like trees are closed whorls with a spire; the crowns grow from the trunk (ponga, nikau)', () => {
  for (const sp of ['pine', 'deodar']) {
    const wh = canopyGeo(sp).userData.foliage.filter((f) => f.kind === 'whorl');
    assert.ok(wh.length >= 3 && wh.every((f) => f.closed), sp);
    const ys = wh.map((f) => f.c[1]).sort((a, b) => a - b);
    for (let i = 1; i < wh.length; i++) {
      const lower = wh.find((f) => f.c[1] === ys[i - 1]);
      assert.ok(lower.c[1] + lower.h > ys[i], `${sp}: tiers ${i - 1} and ${i} do not overlap`);
    }
  }
  for (const sp of ['ponga', 'nikau']) {
    const f = canopyGeo(sp).userData.foliage.find((q) => q.kind === 'fan');
    assert.ok(f.c[1] - f.R * 0.6 <= TREE_SPECIES[sp].trunkFrac - 0.03 + 1e-9, `${sp}: crown starts at ${f.c[1] - f.R * 0.6}`);
  }
});

test('scenery trees (scenery3d): boughs reach every puff; within 300 triangles; 1 m tall', () => {
  const puff = (f, [x, y, z], s = 1) => {
    const r = Array.isArray(f.r) ? f.r : [f.r, f.r, f.r];
    return ((x - f.c[0]) / r[0]) ** 2 + ((y - f.c[1]) / r[1]) ** 2 + ((z - f.c[2]) / r[2]) ** 2 < (0.6 * s) ** 2;
  };
  for (const id of ['pohutukawa', 'cabbageTree', 'punga']) {
    const parts = sceneryParts(id);
    assert.ok(parts, id);
    checkTree(id, parts.wood, parts.foliage, puff, 0.05);
    const g = sceneryModel(id);
    g.computeBoundingBox();
    assert.ok(g.attributes.position.count / 3 <= 300, `${id}: ${g.attributes.position.count / 3} triangles`);
    assert.ok(Math.abs(g.boundingBox.max.y - 1) < 2e-3 && g.boundingBox.min.y > -0.02, id);
  }
  // the pohutukawa's boughs go into the -x, +z, -z and top puffs, five-sided and crooked (two pieces each)
  const p = sceneryParts('pohutukawa');
  for (const c of [[-0.24, 0.55, -0.05], [0.05, 0.58, 0.24], [-0.04, 0.6, -0.24], [0.02, 0.8, 0.02]]) {
    const f = p.foliage.find((q) => Math.abs(q.c[0] - c[0] * p.foliage[0].c[1] / 0.62) < 0.02 && Math.abs(q.c[2] - c[2] * p.foliage[0].c[1] / 0.62) < 0.02);
    assert.ok(f, JSON.stringify(c));
    assert.ok(p.wood.some((w) => puff(f, w.b)), `no bough ends in the puff at ${c}`);
  }
});

/** Finite positions and normals, every normal a unit, and faces out (the solid has a positive volume). */
function sound(name, g) {
  const p = g.attributes.position, n = g.attributes.normal;
  assert.ok(p.count >= 3 && p.count % 3 === 0, name);
  let vol = 0;
  for (let i = 0; i < p.count; i++) {
    assert.ok([p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite), `${name}: position ${i}`);
    assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3, `${name}: normal ${i}`);
  }
  for (let i = 0; i < p.count; i += 3) {
    const a = [p.getX(i), p.getY(i), p.getZ(i)], b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], c = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return vol;
}

test('the bevelled shapes: sound, closed and outward, unit-sized, and within their triangles', () => {
  const MAX = { rbox: 44, rboxs: 44, rbar: 28, rtop: 20, vanBody: 44, caravanBody: 56, boatHull: 56, trough: 56, archBox: 56 };
  for (const [k, max] of Object.entries(MAX)) {
    const g = SHAPES[k](), tris = g.attributes.position.count / 3;
    assert.ok(tris <= max, `${k}: ${tris} triangles`);
    assert.ok(tris > 12, `${k} is a plain box`);
    const vol = sound(k, g);
    assert.ok(vol > 0.3 && vol < 1.0001, `${k}: volume ${vol} (outward and within a unit box)`);
    g.computeBoundingBox();
    const b = g.boundingBox;
    for (const ax of ['x', 'y', 'z']) assert.ok(b.min[ax] >= -0.5 - 1e-6 && b.max[ax] <= 0.5 + 1e-6, `${k}: ${ax} ${b.min[ax]}..${b.max[ax]}`);
    g.dispose();
  }
  // the hull is pointed at the bow (+z): narrower there than amidships
  const h = SHAPES.boatHull(), p = h.attributes.position;
  let bow = 0, mid = 0;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), x = Math.abs(p.getX(i)); if (z > 0.42) bow = Math.max(bow, x); mid = Math.max(mid, x); }
  assert.ok(bow < mid * 0.5, `bow ${bow} vs beam ${mid}`);
});

/** Does a ray from o along d hit any triangle of g (Möller-Trumbore)? */
function hits(g, o, d) {
  const p = g.attributes.position, v = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let i = 0; i < p.count; i += 3) {
    const a = v(i), e1 = sub(v(i + 1), a), e2 = sub(v(i + 2), a), h = cr(d, e2), det = dot(e1, h);
    if (Math.abs(det) < 1e-9) continue;
    const s = sub(o, a), u = dot(s, h) / det, q = cr(s, e1), w = dot(d, q) / det;
    if (u >= 0 && w >= 0 && u + w <= 1 && dot(e2, q) / det > 0) return true;
  }
  return false;
}

test('the tub (a bathtub, a barrow tray) has ends: looking out of it along z or x from inside, a wall is hit', () => {
  const g = SHAPES.trough();
  for (const d of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) assert.ok(hits(g, [0, 0.1, 0], d), `no wall toward ${d}`);
  // and it is open at the top: looking up from the floor, nothing
  assert.ok(!hits(g, [0, -0.2, 0], [0, 1, 0]), 'the tub has a lid');
  g.dispose();
});

test('the upgraded props: built from bevelled shapes, sound and outward, within 400 triangles', () => {
  const UP = ['caravan', 'iceCreamVan', 'vintageTractor', 'tankerCab', 'keiTruck', 'snowmobile', 'dinghy', 'wheelieBin', 'bbq', 'kennel',
    'chickenCoop', 'beehive', 'gardenShed', 'wheelbarrow', 'piano', 'portaloo', 'chillyBin', 'hayBale', 'woolBale', 'container', 'fridge',
    'tv', 'bathtub', 'couch', 'mattress', 'futonPile', 'petrolPump', 'vendingMachine', 'konbini', 'tollBooth', 'vinylHouse'];
  const BEVEL = new Set(['rbox', 'rboxs', 'rbar', 'rtop', 'sleeve', 'vanBody', 'caravanBody', 'boatHull', 'trough', 'archBox', 'carBody', 'carCabin']);
  for (const k of UP) {
    const T = STUFF[k];
    assert.ok(T, k);
    assert.ok(T.parts.some((p) => BEVEL.has(p[0])), `${k} has no bevelled part`);
    const g = stuffGeo(T);
    assert.ok(sound(k, g) > 0, `${k}: inside out`);
    assert.ok(g.attributes.position.count / 3 <= 400, `${k}: ${g.attributes.position.count / 3} triangles`);
    g.dispose();
  }
});

test('stuffGeo hides only what is inside: a box in a box goes, a sticker on a side stays, every base stays', () => {
  const tris = (parts, extra = {}) => { const g = stuffGeo({ parts, ...extra }); const n = g.attributes.position.count / 3; g.dispose(); return n; };
  const big = ['box', 0x888888, 0, 0.5, 0, 1, 1, 1];
  // a box wholly inside adds nothing; the base stays (on a slope it shows)
  assert.equal(tris([big]), 12);
  assert.equal(tris([big, ['box', 0x444444, 0, 0.5, 0, 0.5, 0.5, 0.5]]), 12);
  // a thin panel standing on the +x side faces out (it is seen): all of it but the two triangles against the side
  assert.equal(tris([big, ['box', 0x444444, 0.505, 0.5, 0, 0.01, 0.4, 0.4]]), 12 + 10);
  // a bevelled part sticking out of a box keeps what is outside it
  assert.ok(tris([big, ['rbox', 0x444444, 0, 1.2, 0, 0.6, 0.6, 0.6]]) > 12);
  // the base goes only for a kind that always stands on a level bench
  const lev = (parts) => { const g = stuffGeo({ parts }, true); const n = g.attributes.position.count / 3; g.dispose(); return n; };
  assert.equal(lev([big]), 10);
});

test('the kinds whose base is left out always stand on a level bench: a box body, and never dealt out loose', () => {
  const loose = new Set([...Object.keys(ROAM_POOL), ...Object.keys(FILL_POOL)]);
  for (const k of Object.values(ROAM_KITS)) for (const p of [k.pool, k.fill]) for (const t of Object.keys(p || {})) loose.add(t);
  for (const t of LEVELLED) {
    assert.ok(STUFF[t], t);
    assert.equal(STUFF[t].body && STUFF[t].body[0], 'box', `${t}: a bench needs a box body`);
    assert.ok(!loose.has(t), `${t} is dealt out loose, on the slope: its base shows`);
  }
});
