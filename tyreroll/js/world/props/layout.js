// Where everything new goes: the extra trees and bushes, the new animals, and all the stuff (stuffData.js) — round the
// farm in general, and the set dressing of the five themed stages (terrain.js EXTRA_SITES). Called from props.js.
import { featurePoints, featurePos, featureRadius, pointInPoly, distToPolyline, Rng } from './util.js';
import { layoutMore } from './layout2.js';
import { STUFF } from './stuffData.js';

const TAU = Math.PI * 2;
// yaw that points a thing's length (local z) along (dx, dz), and one that sets it square across that line
const yawAlong = (dx, dz) => Math.atan2(dx, dz);
const yawAcross = (dx, dz) => Math.atan2(dx, dz) + Math.PI / 2;

/** Places already taken (so trees do not grow through tents). 8 m cells. */
class Taken {
  constructor() { this.m = new Map(); }
  add(x, z, r) { const k = Math.floor(x / 8) * 100003 + Math.floor(z / 8); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(x, z, r); }
  free(x, z, r) {
    const ix = Math.floor(x / 8), iz = Math.floor(z / 8);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.m.get((ix + i) * 100003 + (iz + j));
      if (a) for (let k = 0; k < a.length; k += 3) if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 < (a[k + 2] + r) ** 2) return false;
    }
    return true;
  }
}

function taken(P) {
  if (P._taken) return P._taken;
  const t = P._taken = new Taken();
  for (const c of P.colliders) {
    if (c.kind === 'trough' || c.kind === 'rock' || c.kind === 'pole') t.add(c.x ?? c.cx, c.z ?? c.cz, (c.r || 1) + 0.3);
  }
  return t;
}

const slopeAt = (T, x, z, e = 2) => Math.hypot(T.heightAt(x + e, z) - T.heightAt(x - e, z), T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e);

// the direction a fall line is heading at arc length s, and the point there
function lineAt(fl, s) {
  let k = fl.findIndex((p) => p.s >= s);
  if (k < 1) k = fl.length - 1;
  if (k < 1) return null;
  const p = fl[k], q = fl[k - 1];
  const dx = p.x - q.x, dz = p.z - q.z, l = Math.hypot(dx, dz) || 1;
  return { x: p.x, z: p.z, dx: dx / l, dz: dz / l, s: p.s, end: k === fl.length - 1 && p.s < s };
}

// ====================================================================================================== trees and bushes
/** More trees and bushes than the shelterbelts: called from props._trees before the meshes are built. */
export function moreFlora(P, feats, budget) {
  const T = P.terrain, rng = P.rng, ts = P.trees, occ = taken(P);
  for (const t of ts.trees) occ.add(t.x, t.z, t.S.bush ? 1.2 : 2.2);
  let nTree = 0, nBush = 0;
  const tree = (sp, x, z, label, pad = 2.5, steep = 0.7) => {
    if (nTree >= budget.trees) return null;
    // (the first stretch below each launch spot stays open: that is where the ski jumps go when Ramps is on)
    if (P._nearFall(x, z, 80) < 14) return null;
    if (!P._placeOk(x, z, pad) || P._nearFenceLine(x, z, 1.4) || slopeAt(T, x, z) > steep || !occ.free(x, z, pad)) return null;
    occ.add(x, z, pad); nTree++;
    return ts.add(sp, x, z, label);
  };
  const bush = (sp, x, z, pad = 1.2) => {
    if (nBush >= budget.bushes) return null;
    if (P._nearFall(x, z, 80) < 12) return null;
    if (!P._placeOk(x, z, pad) || P._nearFenceLine(x, z, 1.0) || !occ.free(x, z, pad * 0.7)) return null;
    occ.add(x, z, pad * 0.7); nBush++;
    return ts.add(sp, x, z);
  };

  // small trees right beside the popular lines: these are the ones that get bent, stripped and felled
  const small = ['kowhai', 'cabbage', 'manuka', 'ponga', 'nikau', 'cabbage', 'kowhai', 'deadTree', 'poplar'];
  P.fallLines.forEach((fl, i) => {
    for (let s = 85 + rng.range(0, 30); s < 520; s += rng.range(32, 58)) {
      const a = lineAt(fl, s);
      if (!a || a.end) break;
      const side = rng.chance(0.5) ? 1 : -1, off = rng.range(1.5, 11) * side;
      tree(small[(i + Math.floor(s / 40)) % small.length], a.x - a.dz * off, a.z + a.dx * off, null, 2);
    }
  });

  // tōtara: the big shade tree in the middle of a paddock (stock camp under them)
  let n = 0;
  for (let tries = 0; tries < 300 && n < 30; tries++) {
    const pd = rng.pick(P.paddocks);
    const x = pd.c.x + rng.range(-45, 45), z = pd.c.z + rng.range(-45, 45);
    if (!pointInPoly(x, z, pd.poly) || distToPolyline(x, z, pd.poly, true) < 8 || P._nearFall(x, z, 200) < 14) continue;
    if (tree('totara', x, z, pd.name, 5, 0.35)) n++;
  }

  // poplars in rows along the farm track
  for (const road of P.roads) {
    if (road.sealed) continue;
    let acc = 0, on = false, row = 0;
    for (let i = 1; i < road.pts.length; i++) {
      const A = road.pts[i - 1], B = road.pts[i], L = Math.hypot(B.x - A.x, B.z - A.z);
      if (L < 1e-3) continue;
      acc += L;
      if (acc < 9) continue;
      acc = 0;
      if (row <= 0) { on = rng.chance(0.3); row = on ? rng.int(6, 12) : rng.int(8, 16); }
      row--;
      if (!on) continue;
      const nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
      tree('poplar', B.x + nx * (road.hw + 3.5), B.z + nz * (road.hw + 3.5), 'track', 2.5);
    }
  }

  // willows, flax and toetoe along the stream; flax and toetoe round the dam
  for (const f of feats) {
    if (!/stream/i.test(f.type || '')) continue;
    const pts = featurePoints(f) || [];
    for (let i = 2; i < pts.length; i += 2) {
      const p = pts[i], side = rng.chance(0.5) ? 1 : -1;
      const r = rng.next();
      if (r < 0.32) tree('willow', p.x + side * rng.range(5, 9), p.z + rng.range(-4, 4), 'stream', 3.5);
      else if (r < 0.7) bush('flax', p.x + side * rng.range(3.5, 7), p.z + rng.range(-4, 4));
      else bush('toetoe', p.x + side * rng.range(3.5, 8), p.z + rng.range(-4, 4));
      if (rng.chance(0.35)) bush('flax', p.x - side * rng.range(3.5, 7), p.z + rng.range(-4, 4));
    }
  }
  for (const p of P.ponds) {
    for (let k = 0; k < 14; k++) {
      const a = rng.range(0, TAU), d = p.r + rng.range(2.5, 6);
      if (k % 5 === 0) tree('willow', p.x + Math.cos(a) * (d + 2), p.z + Math.sin(a) * (d + 2), 'dam', 3.5);
      else bush(k % 2 ? 'flax' : 'toetoe', p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
    }
  }
  // toetoe and flax in the dunes behind the Tasman beach
  for (const f of feats) {
    if (!/dune/i.test(f.type || '')) continue;
    const pts = featurePoints(f) || [];
    for (let i = 0; i < pts.length; i++) {
      for (let k = 0; k < 2; k++) bush(rng.chance(0.7) ? 'toetoe' : 'flax', pts[i].x + rng.range(-22, 30), pts[i].z + rng.range(-10, 10));
    }
  }
  // the bush patches and the gully: mānuka, ponga, kōwhai, nīkau (and the odd dead one)
  const scrub = (cx, cz, r, k = 1) => {
    const mix = ['manuka', 'manuka', 'manuka', 'ponga', 'manuka', 'ponga', 'kowhai', 'nikau', 'manuka', 'deadTree'];
    const cnt = Math.round(r * 0.75 * k);
    for (let i = 0; i < cnt; i++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r;
      tree(mix[i % mix.length], cx + Math.cos(a) * d, cz + Math.sin(a) * d, 'bush', 1.8, 0.9);
    }
  };
  for (const f of feats) {
    if (!/bush|scrub/i.test(f.type || '')) continue;
    const p = featurePos(f); if (!p) continue;
    scrub(p.x, p.z, featureRadius(f, 30));
  }
  for (const f of feats) {
    if (!/gully/i.test(f.type || '')) continue;
    const pts = featurePoints(f) || [];
    for (let i = 1; i < pts.length; i += 2) scrub(pts[i].x + rng.range(-12, 12), pts[i].z + rng.range(-8, 8), 14, 0.5);
  }
  // gorse grows in clumps (which is why it burns so well)
  const clump = (x, z, m) => { for (let k = 0; k < m; k++) bush('gorse', x + rng.range(-3.2, 3.2), z + rng.range(-3.2, 3.2), 1.1); };
  for (let tries = 0, made = 0; tries < 500 && made < 22; tries++) {
    const x = rng.range(-850, 850), z = rng.range(-650, 900);
    const s = slopeAt(T, x, z, 4);
    if (s < 0.3 || s > 0.75 || T.heightAt(x, z) < 6) continue;
    clump(x, z, rng.int(3, 5)); made++;
  }
  // ... and a clump beside most popular lines, for the tyre that is on fire
  for (const fl of P.fallLines) {
    const a = lineAt(fl, rng.range(150, 380));
    if (!a || a.end) continue;
    const off = rng.range(3, 9) * (rng.chance(0.5) ? 1 : -1);
    clump(a.x - a.dz * off, a.z + a.dx * off, 4);
  }
  // an orchard beside the homestead, and hebes round the buildings
  if (P.farmhouse) {
    const F = P.farmhouse;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) tree('apple', F.x + 30 + i * 7, F.z - 12 - j * 7, 'orchard', 2.2, 0.4);
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; bush('hebe', F.x + Math.cos(a) * (F.w / 2 + 3.5), F.z + Math.sin(a) * (F.d / 2 + 3.5), 1); }
  }
  if (P.woolshed) for (let k = 0; k < 6; k++) { const a = rng.range(0, TAU); bush('hebe', P.woolshed.x + Math.cos(a) * 21, P.woolshed.z + Math.sin(a) * 15, 1); }
  // a few bleached dead trees on the tops
  for (let tries = 0, made = 0; tries < 200 && made < 10; tries++) {
    const x = rng.range(-420, 260), z = rng.range(560, 940);
    if (P._nearFall(x, z, 300) < 6) continue;
    if (tree('deadTree', x, z, null, 3)) made++;
  }
  // trees along the fences: a run of them down one side of a fence line, the way they are planted (or come up) on a farm
  const along = ['macrocarpa', 'pine', 'totara', 'kowhai', 'cabbage', 'manuka', 'poplar', 'pohutukawa', 'cabbage', 'totara'];
  let runs = 0;
  for (const ln of P.fences.lines) {
    if (runs >= 46 || !rng.chance(0.2)) continue;
    const pts = ln.points;
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (len < 45) continue;
    const sp = along[runs % along.length], big = /macro|pine|totara|pohutu|poplar/.test(sp);
    const gap = big ? rng.range(9, 14) : rng.range(6, 10), side = rng.chance(0.5) ? 1 : -1;
    const s0 = rng.range(0, len * 0.4), s1 = Math.min(len, s0 + rng.range(40, 110));
    let acc = 0, next = s0, made = 0;
    for (let i = 1; i < pts.length && next < s1; i++) {
      const A = pts[i - 1], B = pts[i], L = Math.hypot(B.x - A.x, B.z - A.z);
      if (L < 1e-3) continue;
      while (next < acc + L && next < s1) {
        const u = (next - acc) / L, nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L, off = (big ? 3.4 : 2.4) * side + rng.range(-0.5, 0.5);
        if (tree(sp, A.x + (B.x - A.x) * u + nx * off, A.z + (B.z - A.z) * u + nz * off, 'fence line', big ? 2.6 : 1.8)) made++;
        next += gap * rng.range(0.8, 1.25);
      }
      acc += L;
    }
    if (made) runs++;
  }
  // a stand of trees in the corner of a paddock (shade for the stock, and firewood one day)
  const stand = ['totara', 'macrocarpa', 'kowhai', 'cabbage', 'pohutukawa', 'pine', 'nikau', 'manuka'];
  for (let tries = 0, made = 0; tries < 160 && made < 30; tries++) {
    const pd = rng.pick(P.paddocks), v = rng.pick(pd.poly);
    const l = Math.hypot(pd.c.x - v.x, pd.c.z - v.z) || 1, d = rng.range(12, 24);
    const cx = v.x + (pd.c.x - v.x) / l * d, cz = v.z + (pd.c.z - v.z) / l * d;
    if (P._nearFall(cx, cz, 420) < 22 || !pointInPoly(cx, cz, pd.poly)) continue;
    const sp = stand[made % stand.length], cnt = rng.int(4, 8);
    let got = 0;
    for (let k = 0; k < cnt * 3 && got < cnt; k++) {
      const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * 11;
      if (tree(k % 5 === 4 ? 'cabbage' : sp, cx + Math.cos(a) * r, cz + Math.sin(a) * r, pd.name, 2.4)) got++;
    }
    if (got) { made++; for (let k = 0; k < 3; k++) bush(rng.chance(0.5) ? 'flax' : 'hebe', cx + rng.range(-12, 12), cz + rng.range(-12, 12)); }
  }
  // the rough country outside the fences (the coast to the west, the tops): mānuka, cabbage trees, flax and toetoe
  for (let tries = 0, made = 0; tries < 900 && made < 110; tries++) {
    const x = rng.range(-930, 930), z = rng.range(-640, 940);
    if (T.heightAt(x, z) < 2.5 || P._nearFall(x, z, 420) < 16) continue;
    if (P.paddocks.some((pd) => pointInPoly(x, z, pd.poly))) continue;
    const r = rng.next();
    const ok = r < 0.3 ? tree('manuka', x, z, null, 1.8, 0.9) : r < 0.45 ? tree('cabbage', x, z, null, 2, 0.8) : r < 0.52 ? tree('ponga', x, z, null, 2, 0.9)
      : bush(r < 0.78 ? 'flax' : 'toetoe', x, z);
    if (!ok) continue;
    made++;
    // (they come in twos and threes)
    for (let k = rng.int(0, 2); k > 0; k--) { const x2 = x + rng.range(-5, 5), z2 = z + rng.range(-5, 5); if (r < 0.52) tree(r < 0.3 ? 'manuka' : 'cabbage', x2, z2, null, 1.6, 0.9); else bush(r < 0.78 ? 'flax' : 'toetoe', x2, z2); }
  }
  return { trees: nTree, bushes: nBush };
}

// ====================================================================================================== the venues
// Where each themed stage's mess is (worked out from simulated throws: tools/lib/throws.mjs). o = origin, (fx, fz) = the
// way the tyres are travelling through it.
// spread = how far apart the mess is laid out (1 = as first drawn): sideways by all of it, along the run by a third of it.
const WALL_GAP = 1.1;      // every row of things across a line, everywhere, is this much looser than first drawn
export const VENUES = {
  home: { x: 305, z: -290, fx: -0.2, fz: -0.98 },
  show: { x: 650, z: 190, fx: 0.95, fz: 0.3, spread: 1.3 },
  camp: { x: -672, z: -478, fx: 1, fz: 0.04, spread: 1.25 },
  beach: { x: -832, z: 842, fx: -1, fz: -0.06, spread: 1.25 },
  wreck: { x: -705, z: 303, fx: -0.96, fz: -0.28, spread: 1.3 },
};

// ====================================================================================================== animals
export function moreAnimals(P) {
  const rng = P.rng, A = P.animals, T = P.terrain;
  const herd = (kind, cx, cz, r, n, loose = false) => {
    let made = 0;
    for (let t = 0; t < n * 14 && made < n; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!P._animalOk(x, z, loose) || P._inLaneStart(x, z, 3) || P._nearFenceLine(x, z, 1.5) || slopeAt(T, x, z) > 0.8) continue;
      A.add(kind, x, z, rng.range(-Math.PI, Math.PI), { x: cx, z: cz, r: r + 4 });
      made++;
    }
    return made;
  };
  const V = VENUES;
  // the homestead: chooks by the chook house, the dog, alpacas in the house paddock
  herd('chicken', V.home.x - 28, V.home.z - 18, 9, 9, true);
  herd('dog', V.home.x + 38, V.home.z + 12, 4, 1, true);
  herd('alpaca', 345, -150, 22, 5);
  herd('pig', 325, -190, 7, 3);
  // show day: the pens
  herd('pig', V.show.x + 28, V.show.z + 62, 6, 4);
  herd('goat', V.show.x + 44, V.show.z + 56, 6, 4);
  herd('alpaca', V.show.x + 60, V.show.z + 48, 6, 3);
  herd('chicken', V.show.x + 14, V.show.z + 66, 5, 5);
  // the camp, the beach and the shore: gulls (and a camp dog)
  herd('seagull', V.camp.x, V.camp.z, 60, 8, true);
  herd('pukeko', V.camp.x + 60, V.camp.z + 20, 30, 4, true);
  herd('seagull', V.beach.x, V.beach.z, 70, 12, true);
  herd('seagull', V.beach.x + 5, V.beach.z - 130, 40, 5, true);
  herd('seagull', V.wreck.x, V.wreck.z, 45, 6, true);
  herd('dog', V.wreck.x + 30, V.wreck.z + 10, 5, 1, true);
  if (P.woolshed) herd('dog', P.woolshed.x + 14, P.woolshed.z + 14, 5, 1, true);
  // ducks and pūkeko on the dam; goats on the steep faces; pigs in the gully
  for (const p of P.ponds) { herd('duck', p.x, p.z, p.r + 8, 7, true); herd('pukeko', p.x + p.r + 14, p.z, 12, 4, true); }
  for (let tries = 0, mobs = 0; tries < 200 && mobs < 4; tries++) {
    const x = rng.range(-620, 480), z = rng.range(250, 900);
    const s = slopeAt(T, x, z, 5);
    if (s < 0.4 || s > 0.75) continue;
    if (herd('goat', x, z, 14, 4) >= 2) mobs++;
  }
  P.fallLines.forEach((fl, i) => {
    if (i % 3 !== 1) return;
    const a = lineAt(fl, 300 + rng.range(0, 120));
    if (a && !a.end) herd('pukeko', a.x - a.dz * 14, a.z + a.dx * 14, 10, 3, true);
  });
}

// ====================================================================================================== stuff
export function layoutStuff(P, feats) {
  const T = P.terrain, S = P.stuff, occ = taken(P);
  let rng = P.rng;
  const radius = (type) => {
    const t = STUFF[type], b = t.body;
    if (t.zone) return Math.min(t.zone.r, 2.5);
    if (!b) return t.flamR || 1.2;
    return b[0] === 'box' ? Math.hypot(b[1], b[3]) * 0.8 : b[1];
  };
  /** Put one thing down if there is room. o: { yaw, road (may stand on a road), steep, force, pad, ...add() options } */
  const can = (x, z, r, o) => {
    if (o.force) return true;
    if (P._inWater(x, z, 0.25) || P._inClear(x, z, r) || P._inLaneStart(x, z, r) || P._inBuilding(x, z, Math.min(r, 1.5))) return false;
    if (!o.road && P._roadClear(x, z) < r + 0.4) return false;
    return !(P._nearFenceLine(x, z, r + 0.5) || slopeAt(T, x, z) > (o.steep ?? 0.38) || !occ.free(x, z, r));
  };
  const put = (type, x, z, o = {}) => {
    const r = o.pad ?? radius(type);
    if (!can(x, z, r, o)) return null;
    occ.add(x, z, r);
    return S.add(type, x, z, o.yaw ?? rng.range(0, TAU), o);
  };
  /** Try a few spots near (x, z) until one takes. */
  const near = (type, x, z, o = {}, spread = 3) => {
    let it = put(type, x, z, o);
    // (ten goes close by, then ten a bit further out, then ten further still: one-off things should end up somewhere)
    for (let k = 0; k < 30 && !it; k++) { const sp = spread * (1 << Math.floor(k / 10)); it = put(type, x + rng.range(-sp, sp), z + rng.range(-sp, sp), o); }
    return it;
  };
  const scatter = (type, cx, cz, rx, rz, n, o = {}) => {
    let made = 0;
    for (let t = 0; t < n * 8 && made < n; t++) if (put(type, cx + rng.range(-rx, rx), cz + rng.range(-rz, rz), { ...o })) made++;
    return made;
  };
  /** n of them piled straight up, or laid as a pyramid `wide` across. They come down together. */
  const stack = (type, x, z, n, o = {}) => {
    const first = near(type, x, z, o);
    if (!first) return null;
    const group = [first]; first.group = group;
    const h = first.hy * 2;
    for (let i = 1; i < n; i++) {
      const it = S.add(type, first.x0, first.z0, first.yaw0 + (o.twist ? rng.range(-o.twist, o.twist) : 0), { ...o, y: first.base + h * i, group });
      group.push(it);
    }
    return first;
  };
  const pyramid = (type, x, z, wide, yaw, o = {}) => {
    const t = STUFF[type], w = t.body[1] * 2 + 0.04, h = t.body[2] * 2;
    const cx = Math.cos(yaw), sz = -Math.sin(yaw);
    if (!can(x, z, wide * w * 0.5, o)) return;
    occ.add(x, z, wide * w * 0.5);
    const group = [];
    const base = T.heightAt(x, z);
    for (let row = 0; row < wide; row++) for (let i = 0; i < wide - row; i++) {
      const off = (i - (wide - row - 1) / 2) * w;
      group.push(S.add(type, x + cx * off, z + sz * off, yaw, { ...o, y: base + row * h, group }));
    }
  };
  /** A frame at a venue: local (a = along the tyres' travel, b = to their right) to world. */
  const frame = (v) => {
    const l = Math.hypot(v.fx, v.fz), fx = v.fx / l, fz = v.fz / l;
    const sb = v.spread || 1, sa = 1 + (sb - 1) / 3;
    const at = (a, b) => [v.x + fx * a * sa - fz * b * sb, v.z + fz * a * sa + fx * b * sb];
    return { at, along: yawAlong(fx, fz), across: yawAcross(fx, fz), fx, fz, spread: sb };
  };
  /** A row of n things across a line of travel (dx, dz), centred on (x, z), `gap` apart: something a tyre cannot miss. */
  const wallXZ = (type, x, z, dx, dz, n, gap, o = {}) => {
    let made = 0;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * gap * WALL_GAP;
      if (put(type, x - dz * off + rng.range(-0.15, 0.15), z + dx * off + rng.range(-0.15, 0.15), { ...o })) made++;
    }
    return made;
  };
  const ring = (type, x, z, r, n, o = {}) => { for (let k = 0; k < n; k++) { const a = k / n * TAU + rng.range(-0.2, 0.2); put(type, x + Math.cos(a) * r, z + Math.sin(a) * r, { ...o, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }); } };

  // ------------------------------------------------------------------ all over the farm
  // cow pats (where the stock is)
  for (let tries = 0, made = 0; tries < 900 && made < 70; tries++) {
    const pd = rng.pick(P.paddocks);
    if (pd.stock === 'none') continue;
    const x = pd.c.x + rng.range(-70, 70), z = pd.c.z + rng.range(-70, 70);
    if (!pointInPoly(x, z, pd.poly) || P._nearFall(x, z, 600) > 30) continue;
    if (put('cowPat', x, z, { steep: 0.6 })) made++;
  }
  // along every popular line: a fire pit, hay, a scarecrow, a mud wallow ... (a different mix on each)
  const sideOf = (a, off) => [a.x - a.dz * off, a.z + a.dx * off];
  P.fallLines.forEach((fl, i) => {
    const site = P.sites[i];
    if (site && site.bigAir) return;
    const pick = (s0, s1) => { const a = lineAt(fl, rng.range(s0, s1)); return a && !a.end ? a : null; };
    let a;
    // the fire pit sits ON the line (roll through it and the tyre is alight), with something to set fire to after it
    if ((a = pick(120, 230))) {
      const [x, z] = sideOf(a, rng.range(-2.5, 2.5));
      if (near('firePit', x, z, {}, 4)) {
        const b = lineAt(fl, a.s + rng.range(35, 60));
        if (b && !b.end) { const [hx, hz] = sideOf(b, rng.range(-2, 2)); wallXZ('hayBale', hx, hz, b.dx, b.dz, 12, 1.0, { yaw: yawAlong(b.dx, b.dz), steep: 0.6 }); pyramid('hayBale', hx + b.dx * 2, hz + b.dz * 2, 3, yawAlong(b.dx, b.dz), { steep: 0.6 }); }
      }
    }
    if ((a = pick(240, 330)) && i % 2 === 0) { const [x, z] = sideOf(a, rng.range(-3, 3)); near('scarecrow', x, z, { steep: 0.6 }, 4); wallXZ('pumpkin', x + a.dx * 3, z + a.dz * 3, a.dx, a.dz, 9, 1.1, { steep: 0.6 }); wallXZ('watermelon', x + a.dx * 5, z + a.dz * 5, a.dx, a.dz, 7, 1.3, { steep: 0.6 }); }
    if ((a = pick(260, 420)) && i % 3 === 0) { const [x, z] = sideOf(a, rng.range(-5, 5)); near('mudWallow', x, z, { yaw: 0, steep: 0.2 }, 10); }
    if ((a = pick(330, 460)) && i % 3 === 1) { const [x, z] = sideOf(a, rng.range(-8, 8)); for (let k = 0; k < 4; k++) near('beehive', x + k * 1.4, z, { yaw: 0 }, 2); }
    if ((a = pick(180, 300)) && i % 4 === 2) { const [x, z] = sideOf(a, rng.range(-4, 4)); near('longDrop', x, z, { yaw: yawAlong(a.dx, a.dz) }, 5); }
    if ((a = pick(380, 520)) && i % 4 === 3) { const [x, z] = sideOf(a, rng.range(-3, 3)); near('trampoline', x, z, {}, 6); }
    if ((a = pick(200, 420)) && i % 2 === 1) { const [x, z] = sideOf(a, rng.range(-7, 7)); stack('oldTyre', x, z, 4, { twist: 0.4 }); near('oilDrum', x + 1.5, z + 1, {}, 2); near('gasBottle', x - 1.2, z + 1.4, {}, 2); }
  });
  // giant toadstools in the bush
  for (const f of feats) {
    if (!/bush|scrub/i.test(f.type || '')) continue;
    const p = featurePos(f); if (!p) continue;
    scatter('toadstool', p.x, p.z, 24, 24, 3, { steep: 0.6 });
  }
  // the woolshed: fuel store, tyres, a woodpile, the sheep dip; gnome on the trig
  if (P.woolshed) {
    const W = P.woolshed, ax = Math.cos(W.yaw), az = -Math.sin(W.yaw), bx = Math.sin(W.yaw), bz = Math.cos(W.yaw);
    const w = (lx, lz) => [W.x + ax * lx + bx * lz, W.z + az * lx + bz * lz];
    let [x, z] = w(W.w / 2 + 4, 0);
    near('redDrum', x, z, {}, 2); near('redDrum', x + 0.8, z + 0.7, {}, 2); near('oilDrum', x - 0.8, z + 1, {}, 2); near('oilDrum', x + 0.2, z - 1.2, {}, 2);
    [x, z] = w(-W.w / 2 - 3, W.d / 2 + 3); near('woodpile', x, z, { yaw: W.yaw }, 3);
    [x, z] = w(0, -W.d / 2 - 4); stack('oldTyre', x, z, 5, { twist: 0.4 }); stack('oldTyre', x + 1, z + 0.6, 3, { twist: 0.4 });
    if (P.yards) near('sheepDip', P.yards.x - P.yards.r - 3, P.yards.z, { yaw: W.yaw }, 4);
  }
  if (P.trigPos) near('gnome', P.trigPos.x + 1.4, P.trigPos.z + 0.6, { steep: 1 }, 1);
  if (P.lighthouse) near('gnome', P.lighthouse.x + 7.5, P.lighthouse.z + 1, { steep: 1, force: true }, 0);
  // Awhitu Road: a speed camera wherever a popular line crosses it, road works, wheelie bins
  const sealed = P.roads.filter((r) => r.sealed);
  // speed cameras along Awhitu Road, where the tyres come across it
  for (const road of sealed) {
    let acc = 60;
    for (let i = 1; i < road.pts.length; i++) {
      const A = road.pts[i - 1], B = road.pts[i];
      acc += Math.hypot(B.x - A.x, B.z - A.z);
      if (acc < 120 || B.x < -460 || B.x > 520) continue;
      acc = 0;
      // the camera post stands on the verge (the model puts it 6.5 m along the thing's own x axis)
      S.add('speedCamera', B.x, B.z, yawAlong(B.x - A.x, B.z - A.z));
    }
  }
  for (const road of sealed) {
    for (let k = 0; k < 3; k++) {
      const i = Math.floor(rng.range(0.15, 0.85) * (road.pts.length - 1));
      const A = road.pts[i], B = road.pts[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z) || 1;
      const dx = (B.x - A.x) / L, dz = (B.z - A.z) / L, nx = -dz, nz = dx;
      // road works: a line of cones up the middle, signs on the verge, the portaloo
      for (let c = 0; c < 7; c++) put('roadCone', A.x + dx * c * 4, A.z + dz * c * 4, { road: true });
      put('roadSign', A.x - dx * 8 + nx * (road.hw + 1.2), A.z - dz * 8 + nz * (road.hw + 1.2), { yaw: yawAlong(dx, dz), road: true });
      put('roadSign', A.x + dx * 34 - nx * (road.hw + 1.2), A.z + dz * 34 - nz * (road.hw + 1.2), { yaw: yawAlong(-dx, -dz), road: true });
      near('portaloo', A.x + dx * 12 + nx * (road.hw + 3), A.z + dz * 12 + nz * (road.hw + 3), { yaw: yawAcross(dx, dz) }, 2);
    }
  }
  for (const b of P.loose.list) if (b.kind === 'letterbox') near('wheelieBin', b.x0 + 1.6, b.z0 + 0.4, { road: true }, 1.2);
  // rugby posts on the flats: line up a conversion from the trig
  for (const [x, z] of [[40, -95], [40, -190], [-160, -120]]) near('rugbyPosts', x, z, { yaw: 0, pad: 3.5, steep: 0.2 }, 8);
  // blowholes on the harbour shore
  for (const f of feats) {
    if (!/shellbank/i.test(f.type || '')) continue;
    const pts = featurePoints(f) || [];
    for (const i of [4, 14]) if (pts[i]) near('blowhole', pts[i].x, pts[i].z + 14, { steep: 0.5 }, 8);
  }

  // ------------------------------------------------------------------ caves: down a tomo, out of a hillside further on
  P.caves = [];
  P.fallLines.forEach((fl, i) => {
    const site = P.sites[i];
    if (!site || site.bigAir || !['gully', 'teHihi', 'lighthouse', 'hamiltonsGap', 'wreckers', 'trig', 'switchback'].includes(site.id)) return;
    let a = null;
    for (let s = 105; s < 190 && !a; s += 12) {
      const c = lineAt(fl, s);
      if (c && !c.end && !P._inClear(c.x, c.z, 4) && !P._nearFenceLine(c.x, c.z, 4) && P._roadClear(c.x, c.z) > 5 && occ.free(c.x, c.z, 3)) a = c;
    }
    if (!a) return;
    // the way out: the steepest bit of hillside further down the line
    let b = null, best = 0;
    for (let s = a.s + 90; s < a.s + 300; s += 8) {
      const c = lineAt(fl, s);
      if (!c || c.end) break;
      const sl = slopeAt(T, c.x, c.z, 4);
      if (sl > best && !P._inWater(c.x, c.z, 1) && P._roadClear(c.x, c.z) > 8 && !P._nearFenceLine(c.x, c.z, 5) && occ.free(c.x, c.z, 4)) { best = sl; b = c; }
    }
    if (!b) return;
    // it faces straight down the slope
    const gx = T.heightAt(b.x + 3, b.z) - T.heightAt(b.x - 3, b.z), gz = T.heightAt(b.x, b.z + 3) - T.heightAt(b.x, b.z - 3), gl = Math.hypot(gx, gz);
    const dx = gl > 0.05 ? -gx / gl : b.dx, dz = gl > 0.05 ? -gz / gl : b.dz;
    const to = { x: b.x + dx * 2.5, z: b.z + dz * 2.5, dx, dz };
    occ.add(a.x, a.z, 3.2); occ.add(b.x, b.z, 4);
    const tomo = S.add('tomo', a.x, a.z, rng.range(0, TAU), { to });
    S.add('caveMouth', b.x, b.z, Math.atan2(-dx, -dz));
    P.caves.push({ from: { x: a.x, z: a.z }, to, site: site.id, tomo });
  });

  // ------------------------------------------------------------------ Homestead Run: the farmhouse garden
  {
    const H = P.farmhouse || { x: 360, z: -260, w: 16, d: 12 };
    const gx = H.x - 68, gz = H.z - 30;                 // the middle of the back garden (west of the house, away from the road)
    const g = (dx, dz) => [gx + dx, gz + dz];
    near('rainTank', H.x - H.w / 2 - 1.6, H.z - 2, { force: true }, 0);
    // the gnome guard: a line of them across the lawn
    wallXZ('gnome', gx - 6, gz + 22, 0, -1, 16, 1.6);
    near('washingLine', ...g(8, 12), {}, 3);
    near('washingLine', ...g(-12, 14), {}, 3);
    near('trampoline', ...g(-4, 4), {}, 3);
    near('paddlingPool', ...g(8, -4), {}, 3);
    near('slipSlide', ...g(-14, -6), { yaw: 0, pad: 2.5 }, 3);
    near('bbq', ...g(20, -6), { yaw: 0 }, 3);
    near('picnicTable', ...g(16, -12), {}, 3);
    near('gasBottle', ...g(21.5, -5), {}, 2);
    near('chillyBin', ...g(18, -10), {}, 2);
    near('kennel', ...g(30, 6), {}, 3);
    near('chickenCoop', ...g(-22, -18), {}, 4);
    near('glasshouse', ...g(-2, -24), { yaw: Math.PI / 2, pad: 3 }, 4);
    near('gardenShed', ...g(22, -24), { yaw: 0 }, 4);
    near('woodpile', ...g(34, -14), {}, 3);
    const fp = near('firePit', ...g(-30, -4), {}, 4);
    if (fp) ring('campChair', fp.x0, fp.z0, 2.3, 4);
    scatter('gnome', gx, gz - 8, 26, 18, 6);
    near('piano', ...g(6, 22), {}, 3);
    near('couch', ...g(-26, -9), {}, 3);
    wallXZ('campChair', gx - 4, gz - 14, 0, -1, 8, 1.4);
    // the vege patch and the hives, in the paddock on the way down (the tyres come straight through it)
    const px = (z) => 379 + (z + 4) * 0.267;              // where the tyres are, coming down off the knoll
    wallXZ('beehive', px(-36), -36, -0.26, -0.97, 8, 1.4, { yaw: 0, steep: 0.6 });
    near('scarecrow', px(-50), -50, { steep: 0.6 }, 3);
    for (let r = 0; r < 3; r++) wallXZ('pumpkin', px(-56 - r * 2.2), -56 - r * 2.2, -0.26, -0.97, 14, 1.05, { steep: 0.6 });
    wallXZ('watermelon', px(-66), -66, -0.26, -0.97, 12, 1.2, { steep: 0.6 });
    near('wheelbarrow', px(-52) - 7, -52, { steep: 0.6 }, 2);
    near('manureHeap', px(-74), -74, { steep: 0.6 }, 3);
    wallXZ('hayBale', px(-82), -82, -0.26, -0.97, 14, 1.0, { yaw: yawAlong(-0.26, -0.97), steep: 0.6 });
    // (and again below the first fence, for the tyres that get that far)
    near('scarecrow', 344, -124, {}, 4);
    wallXZ('pumpkin', 344, -130, -0.3, -0.95, 12, 1.1);
    wallXZ('watermelon', 342, -136, -0.3, -0.95, 10, 1.3);
    near('mudWallow', 325, -190, { yaw: 0, steep: 0.2 }, 6);
    near('gumboot', H.x + 26, H.z + 14, {}, 3);
  }

  // ------------------------------------------------------------------ A&P Show Day
  {
    const F = frame(VENUES.show), at = F.at;
    const wall = (type, a, b, n, gap, o = {}) => wallXZ(type, ...at(a, b), F.fx, F.fz, n, gap * (1 + (F.spread - 1) / 2), o);
    // the gate, up the hill before the first fence (even a pushbike tyre gets this far)
    wall('flag', -196, 0, 9, 2.2, { steep: 0.6 });
    wall('roadCone', -188, 0, 14, 1.2, { steep: 0.6 });
    wall('hayBale', -178, 0, 14, 1.0, { yaw: F.along, steep: 0.6 });
    wall('pumpkin', -170, 0, 12, 1.1, { steep: 0.6 });
    near('portaloo', ...at(-164, -9), { yaw: F.along, steep: 0.6 }, 2);
    near('wheelieBin', ...at(-164, 7), { steep: 0.6 }, 2);
    near('balloonArch', ...at(-112, 0), { yaw: F.along, pad: 1 }, 2);
    wall('flag', -104, 0, 11, 2.4);
    wall('barrier', -86, 0, 8, 2.4, { yaw: F.along });
    wall('roadCone', -72, 0, 16, 1.3);
    // giant skittles: three racks of ten, point first
    for (const b0 of [0, -9, 9]) for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) put('skittle', ...at(-58 + row * 0.75, b0 + (i - row / 2) * 0.8), { pad: 0.25, yaw: 0 });
    near('foodStall', ...at(-36, -16), { yaw: F.along - Math.PI / 2 }, 3);
    near('gasBottle', ...at(-34, -18.5), {}, 1.5);
    near('bbq', ...at(-38.5, -13), { yaw: F.along }, 2);
    for (let k = 0; k < 3; k++) near('canStack', ...at(-26 + k * 1.6, -16), { yaw: F.along - Math.PI / 2, pad: 0.5 }, 1);
    for (let k = 0; k < 3; k++) near('teddy', ...at(-20.5 + k * 1.3, -17), {}, 1);
    wall('campChair', -44, 0, 14, 1.2);
    wall('hayBale', -30, 0, 18, 1.0, { yaw: F.along });
    near('bouncyCastle', ...at(-12, 4), { yaw: F.along, pad: 3.6 }, 3);
    near('trampoline', ...at(-12, -8), {}, 2);
    near('dunkTank', ...at(4, -10), {}, 3);
    near('gazebo', ...at(4, 10), {}, 3);
    near('gazebo', ...at(40, 24), {}, 3);
    // the produce: a long table's worth of pumpkins, and the prize ones on their bales
    wall('pumpkin', 14, 0, 20, 0.95);
    wall('watermelon', 16.5, 0, 14, 1.3);
    for (let k = 0; k < 3; k++) { const [x, z] = at(24, -5 + k * 5); pyramid('hayBale', x, z, 2, F.along); near('giantPumpkin', x + F.fx * 1.8, z + F.fz * 1.8, {}, 1); }
    { const [x, z] = at(36, 0); pyramid('hayBale', x, z, 5, F.along); pyramid('hayBale', x + F.fx * 2.4, z + F.fz * 2.4, 4, F.along); }
    wall('paintTin', 44, 0, 10, 1.2);
    near('vintageTractor', ...at(52, -12), { yaw: F.along + 0.5 }, 3);
    near('vintageTractor', ...at(58, 8), { yaw: F.along + 0.9 }, 3);
    near('iceCreamVan', ...at(6, 30), { yaw: F.along + Math.PI / 2 }, 4);
    for (let k = 0; k < 3; k++) near('portaloo', ...at(-44 + k * 1.5, 30), { yaw: F.along }, 1);
    wall('barrier', 68, 0, 8, 2.4, { yaw: F.along });
    near('rugbyPosts', ...at(84, 0), { yaw: F.along, pad: 3.5 }, 6);
    near('gumboot', ...at(64, 20), {}, 3);
    near('fireworks', ...at(98, 2), {}, 4);
    near('fireworks', ...at(76, -8), {}, 4);
    scatter('picnicTable', ...at(-4, 18), 10, 8, 3);
    scatter('wheelieBin', ...at(0, 0), 46, 20, 4);
    scatter('chillyBin', ...at(-30, 0), 20, 12, 4);
  }

  // ------------------------------------------------------------------ Camp Chaos
  {
    // the camp is on the flat at the foot of the lighthouse hill: everything a tyre can reach is packed into the first
    // 70 m (x -708..-642), with the overflow paddock beyond the fence for the big wheels that get through it
    const F = frame(VENUES.camp), at = F.at;
    const wall = (type, a, b, n, gap, o = {}) => wallXZ(type, ...at(a, b), F.fx, F.fz, n, gap * (1 + (F.spread - 1) / 2), o);
    wall('flag', -41, 0, 12, 3.4);
    wall('campChair', -35, 0, 24, 1.6);
    wall('tent', -29, -1, 9, 4.4);
    wall('chillyBin', -23, 0, 14, 2.6);
    wall('beachBall', -19, 1, 13, 2.8);
    wall('tent', -14, 1.5, 9, 4.4);
    wall('gasBottle', -9, 0, 9, 4.2);
    wall('picnicTable', -5, 2, 7, 5.6, { yaw: F.along });
    const cf = near('campfire', ...at(-9, 6), {}, 3);
    if (cf) { ring('campChair', cf.x0, cf.z0, 2.2, 5); near('chillyBin', cf.x0 + 3, cf.z0 + 1.5, {}, 1); }
    const cf2 = near('firePit', ...at(-20, -14), {}, 3);
    if (cf2) ring('campChair', cf2.x0, cf2.z0, 2.4, 4);
    wall('tent', 1, -1, 9, 4.4);
    wall('wheelieBin', 6, 0, 12, 3.0);
    wall('bbq', 10, 1, 6, 6.0);
    wall('tent', 15, 1.5, 9, 4.4);
    wall('surfboard', 20, 0, 12, 3.0);
    for (let i = 0; i < 5; i++) near('portaloo', ...at(24, (i - 2) * 8), { yaw: F.along }, 1);
    for (let i = 0; i < 4; i++) near('caravan', ...at(27 + (i % 2) * 2, (i - 1.5) * 12 + 4), { yaw: F.along + rng.range(-0.2, 0.2), pad: 3.2 }, 2);
    near('gazebo', ...at(-32, 24), {}, 4);
    near('gazebo', ...at(4, -26), {}, 4);
    near('washingLine', ...at(-16, 27), {}, 3);
    near('trampoline', ...at(-26, -26), {}, 4);
    near('paddlingPool', ...at(10, 27), {}, 4);
    near('longDrop', ...at(-38, 30), { yaw: F.along }, 4);
    scatter('gasBottle', ...at(-6, 0), 30, 24, 4);
    // the overflow paddock
    let k = 0;
    for (let a = 44; a <= 128; a += 28) {
      wall('tent', a + (k % 2) * 3, (k % 2) * 2 - 1, 7, 4.6);
      near('caravan', ...at(a + 8, (k % 2 ? 1 : -1) * 24), { yaw: F.along + rng.range(-0.2, 0.2), pad: 3.2 }, 3);
      k++;
    }
    wall('campChair', 58, 0, 12, 1.8);
    wall('chillyBin', 86, 0, 9, 2.4);
    for (let i = 0; i < 5; i++) near('kayak', ...at(112, -6 + i * 2.6), { yaw: F.along, pad: 0.6 }, 1);
    near('dinghy', ...at(120, 10), { yaw: F.along + 0.3 }, 3);
    near('longDrop', ...at(70, 14), { yaw: F.along }, 4);
    near('fireworks', ...at(64, -6), {}, 5);
    near('fireworks', ...at(-12, -8), {}, 4);
  }

  // ------------------------------------------------------------------ Hamiltons Gap: the beach
  {
    const F = frame(VENUES.beach), at = F.at;
    // (tyres come off 170 m of escarpment anywhere along a 90 m front: the rows are long)
    const wall = (type, a, b, n, gap, o = {}) => wallXZ(type, ...at(a, b), F.fx, F.fz, Math.round(n * 1.5), gap * (1 + (F.spread - 1) / 2), { steep: 0.5, ...o });
    // the car park at the back of the dunes, on the way down
    wall('roadCone', -84, 0, 16, 1.4, { steep: 0.8 });
    wall('wheelieBin', -70, 0, 8, 2.2, { steep: 0.7 });
    near('roadSign', ...at(-90, 8), { yaw: F.along, steep: 0.8 }, 3);
    near('picnicTable', ...at(-60, 10), { steep: 0.6 }, 4);
    near('picnicTable', ...at(-60, -12), { steep: 0.6 }, 4);
    near('portaloo', ...at(-56, 20), { steep: 0.6 }, 3);
    near('portaloo', ...at(-56, 22), { steep: 0.6 }, 3);
    // along the sand, in lines the way people set up: chairs, umbrellas, balls, sandcastles, boards
    near('lifeguardTower', ...at(-40, 0), { yaw: F.along + Math.PI }, 3);
    put('flag', ...at(-40, -30), { tint: 0xe8c21a }); put('flag', ...at(-40, 30), { tint: 0xe84a3a });
    wall('campChair', -32, 0, 24, 1.5);
    wall('beachUmbrella', -27, 0, 18, 2.4);
    wall('beachBall', -21, 0, 18, 1.8);
    wall('sandcastle', -15, 0, 26, 1.5);
    wall('chillyBin', -12, 0.7, 12, 3.1);
    wall('beachUmbrella', -8, 1.2, 14, 3.0);
    wall('surfboard', -3, 0, 18, 1.7);
    wall('sandcastle', 3, 0.7, 20, 1.9);
    wall('beachBall', 9, 0.9, 12, 2.6);
    wall('kayak', 16, 0, 6, 6, { yaw: F.across });
    near('dinghy', ...at(22, -22), { yaw: F.across + 0.2 }, 4);
    near('dinghy', ...at(21, 26), { yaw: F.across - 0.3 }, 4);
    const bf = near('bonfire', ...at(-46, 14), { pad: 1.6 }, 4);
    if (bf) { ring('campChair', bf.x0, bf.z0, 3.2, 5); near('chillyBin', bf.x0 + 4, bf.z0, {}, 1); }
    near('bonfire', ...at(-24, -44), { pad: 1.6 }, 5);
    near('blowhole', ...at(12, -12), { steep: 0.5 }, 3);
    near('blowhole', ...at(8, 16), { steep: 0.5 }, 3);
    near('gazebo', ...at(-48, -18), {}, 4);
    near('bbq', ...at(-46, -14), {}, 2);
    near('fireworks', ...at(-18, 6), {}, 4);
    near('fireworks', ...at(26, -2), {}, 4);
  }

  // ------------------------------------------------------------------ The Wreckers
  {
    const F = frame(VENUES.wreck), at = F.at;
    const wall = (type, a, b, n, gap, o = {}) => wallXZ(type, ...at(a, b), F.fx, F.fz, n, gap * (1 + (F.spread - 1) / 2), o);
    const shut = (a, b, yaw, up = 0) => { const it = near('container', ...at(a, b), { yaw, pad: 3.4 }, 2); if (it && up) S.add('container', it.x0, it.z0, yaw + 0.05, { y: it.base + 2.6, tint: 0x3a7a4a }); return it; };
    shut(74, -30, F.along, 1); shut(76, 26, F.along + 0.1); shut(40, 46, F.across, 1); shut(14, -46, F.across + 0.08);
    // on the way down the face: cones, signs, pallets
    wall('roadCone', -104, 0, 14, 1.4, { steep: 0.8 });
    wall('palletStack', -90, 0, 8, 2.0, { steep: 0.7 });
    near('roadSign', ...at(-98, -12), { yaw: F.along, steep: 0.8 }, 3);
    near('roadSign', ...at(-98, 12), { yaw: F.along, steep: 0.8 }, 3);
    // the light stuff first (it all goes flying), the heavy iron behind it
    wall('roadCone', -70, 0, 16, 1.3, { steep: 0.6 });
    for (let i = 0; i < 12; i++) stack('oldTyre', ...at(-62, (i - 5.5) * 1.5), 3 + (i % 3), { twist: 0.5, pad: 0.4, steep: 0.6 });
    for (let i = 0; i < 18; i++) put(i % 3 === 1 ? 'redDrum' : 'oilDrum', ...at(-54, (i - 8.5) * 1.05), { pad: 0.35, steep: 0.6 });
    wall('toilet', -47, 0, 14, 0.95, { yaw: F.along + Math.PI, pad: 0.3 });
    wall('tv', -42, 0, 14, 1.0, { pad: 0.35 });
    wall('trolley', -36, 0, 10, 1.5);
    wall('paintTin', -30, 0, 14, 1.0);
    wall('palletStack', -25, 0, 8, 1.9);
    for (let i = 0; i < 7; i++) stack('fridge', ...at(-19, (i - 3) * 1.6), 1 + (i % 2), { pad: 0.4 });
    wall('mattress', -12, 0, 5, 2.6, { yaw: F.along });
    wall('bathtub', -5, 0, 5, 2.6);
    wall('couch', 1, 0, 4, 3.0, { yaw: F.along });
    wall('oilDrum', 7, 0, 12, 1.2);
    // rows of wrecks at the back (some two high)
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      const it = near('carWreck', ...at(16 + r * 20, (c - 1.5) * 4.6 + (r % 2 ? 2.3 : 0)), { yaw: F.along + rng.range(-0.2, 0.2), pad: 1.2 }, 1);
      if (it && rng.chance(0.3)) S.add('carWreck', it.x0, it.z0, it.yaw0 + rng.range(-0.3, 0.3), { y: it.base + 1.24, tint: 0x6a6a62 });
    }
    scatter('oldTyre', ...at(-20, 0), 40, 22, 10);
    scatter('redDrum', ...at(26, 0), 22, 22, 3);
    near('burningDrum', ...at(-58, -15), {}, 2);
    near('burningDrum', ...at(-33, 12), {}, 2);
    near('piano', ...at(-44, 16), {}, 3);
    near('portaloo', ...at(50, 24), {}, 3);
    near('caravan', ...at(52, -32), { yaw: F.along + 0.4, pad: 3.2 }, 3);
    near('gasBottle', ...at(-54, 11), {}, 2);
    near('gasBottle', ...at(-40, -10), {}, 2);
    near('wheelieBin', ...at(-50, 20), {}, 3);
  }
  // ------------------------------------------------------------------ everything added since (layout2.js)
  // (laid out with its own dice, so that nothing above moves when something is added below)
  P._addLate(feats);
  rng = new Rng(P.seed * 7919 + 1140);
  layoutMore({ P, T, S, rng, occ, feats, can, put, near, scatter, stack, pyramid, frame, wallXZ, ring, lineAt, slopeAt, yawAlong, yawAcross, VENUES });
}
