// The Marlborough Sounds (Kenepuru, world/areas.js kit 'sounds'). The hill is a sheep station like Awhitu's, so the
// farm is laid out by props.js as usual (paddocks, fences, the woolshed, stock); these are the parts that belong to
// the Sounds and not to Awhitu, each called from one place in props.js and only when the kit is 'sounds':
//
//   soundsBuildings(P, feats, sb)   from _statics: the baches, the boatshed and the jetty; boats on their moorings,
//                                   the mussel farm's floats and the salmon pens (fixed scenery in P.extras)
//   soundsTrees(P, feats, ok)       from _trees, before moreFlora: the pine block, beech and kānuka in the bush
//   soundsStuff(L)                  from layoutStuff, in place of Awhitu's themed stages: what stands about the bay,
//                                   the clear-fell and the station (barrels first), and the birds
//
// Awhitu never comes through here, so its layout (and every seeded draw before and after) stays as it was.
import { mat, pointInPoly, THREE } from './util.js';
import { SHAPES } from './stuff.js';
import { Buildings } from './buildings.js';

const TAU = Math.PI * 2;
const has = (f, t) => f && f.type === t;
const BOATS = [0xf2f2ee, 0xd8402a, 0x2a5a8a, 0xf2c21a, 0x3a7a5a, 0xe8e4d8];
const WEKA = { look: 'weka', name: 'Weka', award: { key: 'weka', pts: 160, hit: 'Bowled a weka!', line: 'Weka bowled', group: 'animal' } };

/** The facing (THREE yaw) of a building whose front (local +Z) looks down toward the water (-Z). */
const seaward = (yaw) => (Math.cos(yaw) > 0 ? yaw + Math.PI : yaw);

/** Bounds of a polygon (to walk a grid over it). */
function bounds(poly) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  return { x0, x1, z0, z1 };
}

// ====================================================================================================== buildings
export function soundsBuildings(P, feats, sb) {
  const T = P.terrain, rng = P.rng, B = new Buildings(sb), X = P.extras;
  const f = (t) => feats.find((q) => has(q, t));
  P.bay = { baches: [], jetty: null, boatshed: null };
  for (const h of (f('baches') || {}).houses || []) {
    const yaw = seaward(h.yaw), col = [0xf2eee4, 0xe8d8b0, 0xc8dce8, 0xe4ece0, 0xf0e0d0][P.bay.baches.length % 5];
    B.bach(h.x, h.z, yaw, h.w || 8, h.d || 6, col);
    P.bay.baches.push({ x: h.x, z: h.z, yaw, w: h.w || 8, d: h.d || 6 });
  }
  const bs = f('boatshed');
  if (bs) { const yaw = (bs.yaw || 0) + Math.PI; B.boatshed(bs.x, bs.z, yaw); P.bay.boatshed = { x: bs.x, z: bs.z, yaw }; }
  const jt = f('jetty');
  if (jt) {
    // the feature's heading points out over the water ((-sin, -cos)); the jetty's own yaw is the direction it runs
    const yaw = (jt.yaw || 0) + Math.PI, J = B.jetty(jt.x, jt.z, yaw, jt.len || 50);
    P.bay.jetty = { x: jt.x, z: jt.z, yaw, len: jt.len || 50, y: J.y, x1: J.x1, z1: J.z1, dx: Math.sin(yaw), dz: Math.cos(yaw) };
  }
  if (!X || !X.fixed) return;
  // boats on their moorings, swung to the same breeze
  const wind = rng.range(0, TAU);
  for (const p of (f('moorings') || {}).points || []) {
    if (T.heightAt(p.x, p.z) > -1.2) continue;
    B.mooredBoat(X.fixed, p.x, p.z, wind + rng.range(-0.25, 0.25), mat, THREE, BOATS[Math.floor(rng.next() * BOATS.length)]);
  }
  // the salmon farm: round pens of black pipe, a walkway between them, the feed barge
  const sf = f('salmonFarm');
  if (sf) {
    for (const [ox, oz] of [[-20, -18], [20, -18], [-20, 18], [20, 18]]) {
      const x = sf.x + ox, z = sf.z + oz;
      if (T.heightAt(x, z) > -1.5) continue;
      X.fixed.add(new THREE.TorusGeometry(12, 0.3, 5, 28).rotateX(Math.PI / 2), mat(x, 0.25, z), 0x1a1a1c);
      X.fixed.add(new THREE.TorusGeometry(12, 0.08, 4, 28).rotateX(Math.PI / 2), mat(x, 1.2, z), 0x2a2a2c);
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; X.fixed.add(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 4), mat(x + Math.cos(a) * 12, 0.75, z + Math.sin(a) * 12), 0x2a2a2c); }
    }
    X.fixed.add(new THREE.BoxGeometry(2, 0.3, 30), mat(sf.x, 0.3, sf.z), 0x8a8e92);
    const barge = SHAPES.boatHull();                             // (Phase 5: the feed barge's hull, bow to +x, not a box)
    X.fixed.add(barge, mat(sf.x + 48.6, 0.6, sf.z, 0, Math.PI / 2, 0, 6, 1.4, 11.2), 0x2a3a4a);
    barge.dispose();
    X.fixed.add(new THREE.BoxGeometry(6, 2.4, 4.4), mat(sf.x + 48, 2.5, sf.z), 0xe8e4d8);
    X.fixed.add(new THREE.CylinderGeometry(0.9, 0.9, 3, 10), mat(sf.x + 46, 4.6, sf.z), 0xd8d8d0);
  }
  // the mussel farm's long lines: a rope along each row, held up by the black floats (the floats are stuff)
  const mf = f('musselFarm');
  if (mf) {
    const ax = Math.sin(mf.yaw ?? Math.PI / 2), az = Math.cos(mf.yaw ?? Math.PI / 2), rows = mf.rows || 6, L = mf.len || 150;
    P.bay.mussels = [];
    for (let r = 0; r < rows; r++) {
      const off = (r - (rows - 1) / 2) * 14, cx = mf.x - az * off, cz = mf.z + ax * off;
      if (T.heightAt(cx, cz) > -1.5) continue;
      X.fixed.add(new THREE.BoxGeometry(0.06, 0.06, L), mat(cx, 0.05, cz, 0, Math.atan2(ax, az), 0), 0xd8c070);
      P.bay.mussels.push({ x: cx, z: cz, ax, az, L });
    }
  }
}

// ====================================================================================================== trees
export function soundsTrees(P, feats, ok) {
  const T = P.terrain, rng = P.rng, ts = P.trees;
  const slope = (x, z) => Math.hypot(T.heightAt(x + 2, z) - T.heightAt(x - 2, z), T.heightAt(x, z + 2) - T.heightAt(x, z - 2)) / 4;
  let pines = 0, natives = 0;
  // the pine block: planted in rows, 8 m apart (the odd gap where one died)
  for (const pl of feats.filter((q) => has(q, 'plantation'))) {
    const poly = pl.polygon; if (!poly || poly.length < 3) continue;
    const bb = bounds(poly);
    for (let z = bb.z0 + 4; z < bb.z1; z += 8) for (let x = bb.x0 + 4; x < bb.x1; x += 8) {
      if (pines >= 900) break;
      const px = x + rng.range(-1.2, 1.2), pz = z + rng.range(-1.2, 1.2);
      if (rng.chance(0.08) || !pointInPoly(px, pz, poly) || slope(px, pz) > 1.1 || !ok(px, pz, 2.5)) continue;
      ts.add('pine', px, pz, pl.name || 'Pine block'); pines++;
    }
  }
  // the bush: red beech on the gully floors and shady faces, kānuka on the dry ridges
  for (const b of feats.filter((q) => has(q, 'bush'))) {
    const poly = b.polygon; if (!poly || poly.length < 3) continue;
    const bb = bounds(poly), kanuka = /k[aā]nuka/i.test(b.name || '');
    for (let z = bb.z0 + 5; z < bb.z1; z += 11) for (let x = bb.x0 + 5; x < bb.x1; x += 11) {
      if (natives >= 900) break;
      const px = x + rng.range(-4, 4), pz = z + rng.range(-4, 4);
      if (!pointInPoly(px, pz, poly) || slope(px, pz) > 1.2 || !ok(px, pz, 2.2)) continue;
      const r = rng.next();
      ts.add(kanuka ? (r < 0.7 ? 'kanuka' : 'manuka') : (r < 0.55 ? 'beech' : r < 0.8 ? 'kanuka' : 'ponga'), px, pz, b.name || 'Native bush'); natives++;
    }
  }
  return { pines, natives };
}

// ====================================================================================================== stuff
export function soundsStuff(L) {
  const { P, T, rng, put, near, stack, pyramid, wallXZ, slopeAt } = L;
  const AN = P.animals, bay = P.bay || { baches: [] };
  const at = (x, z, yaw, lx, lz) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
  const bird = (kind, x, z, r, n, o) => {
    let made = 0;
    for (let t = 0; t < n * 12 && made < n; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
      if (!P._animalOk(bx, bz, true) || P._inLaneStart(bx, bz, 3) || slopeAt(T, bx, bz) > 0.8) continue;
      AN.add(kind, bx, bz, rng.range(-Math.PI, Math.PI), { x, z, r: r + 4 }, null, o);
      made++;
    }
    return made;
  };
  const person = (x, z, yaw, look2) => (P._animalOk(x, z, true) ? AN.add('person', x, z, yaw, { x, z, r: 18 }, null, { look: look2 }) : null);

  // ---------- the baches: the barbecue on the deck, the cray pots and the fish bins, the drums out the back
  bay.baches.forEach((h, i) => {
    const hz = h.d / 2, hx = h.w / 2, y = h.yaw;
    near('bachBbq', ...at(h.x, h.z, y, -hx + 1.2, hz + 4.2), { yaw: y, steep: 0.5 }, 2);
    near('chillyBin', ...at(h.x, h.z, y, 1.5, hz + 5), { steep: 0.5 }, 2);
    stack('crayPot', ...at(h.x, h.z, y, hx + 2.5, hz + 2), 2 + (i % 2), { steep: 0.5 });
    near('crayPot', ...at(h.x, h.z, y, hx + 3.6, hz + 0.8), { steep: 0.5 }, 2);
    near('fishBin', ...at(h.x, h.z, y, hx + 2.8, -0.5), { yaw: y, steep: 0.5 }, 2);
    // the drums: fuel for the boat, and one for the rubbish
    near('redDrum', ...at(h.x, h.z, y, -hx - 1.6, -hz + 0.6), { steep: 0.5 }, 1.5);
    near('redDrum', ...at(h.x, h.z, y, -hx - 1.6, -hz + 1.6), { steep: 0.5 }, 1.5);
    near(i % 3 ? 'oilDrum' : 'burningDrum', ...at(h.x, h.z, y, -hx - 2.8, -hz + 1.1), { steep: 0.5 }, 1.5);
    near('gasBottle', ...at(h.x, h.z, y, -hx - 0.8, hz - 0.4), { steep: 0.5 }, 1);
    if (i % 2 === 0) near('kayak', ...at(h.x, h.z, y, hx + 4, hz + 5), { yaw: y + Math.PI / 2, steep: 0.5 }, 3);
    else near('dinghy', ...at(h.x, h.z, y, hx + 4, hz + 6), { yaw: y + Math.PI / 2, steep: 0.5 }, 3);
    if (i % 3 === 1) near('washingLine', ...at(h.x, h.z, y, 0, -hz - 4), { yaw: y, steep: 0.5 }, 3);
    if (i % 3 === 2) near('picnicTable', ...at(h.x, h.z, y, -2, hz + 7), { yaw: y, steep: 0.5 }, 3);
    near('wheelieBin', ...at(h.x, h.z, y, hx + 1, -hz - 1.2), { steep: 0.5 }, 1);
    if (i % 2) near('campChair', ...at(h.x, h.z, y, 0.5, hz + 2.4), { yaw: y + Math.PI, steep: 0.5 }, 1);
    if (rng.chance(0.6)) person(...at(h.x, h.z, y, -1, hz + 6), y, i % 2 ? 'beachSun' : null);
  });
  // ---------- the boatshed: the slip, a dinghy, the fuel drums stacked against the wall
  if (bay.boatshed) {
    const S = bay.boatshed, y = S.yaw;
    near('dinghy', ...at(S.x, S.z, y, 0, 8), { yaw: y, steep: 0.6 }, 2);
    pyramid('redDrum', ...at(S.x, S.z, y, 5.5, -1), 3, y + Math.PI / 2, { steep: 0.6 });
    near('oilDrum', ...at(S.x, S.z, y, 5.6, 2.2), { steep: 0.6 }, 1.5);
    near('oilDrum', ...at(S.x, S.z, y, -5.4, 1.5), { steep: 0.6 }, 1.5);
    stack('crayPot', ...at(S.x, S.z, y, -5.5, -2), 3, { steep: 0.6 });
    near('palletStack', ...at(S.x, S.z, y, -6, 4.5), { steep: 0.6 }, 2);
  }
  // ---------- the jetty: the day's catch at the end of it (it stands on the deck, out over the water)
  if (bay.jetty) {
    const J = bay.jetty, top = J.y + 0.13, nx = -J.dz, nz = J.dx;
    const on = (type, s, side, o = {}) => put(type, J.x + J.dx * s + nx * side, J.z + J.dz * s + nz * side, { ...o, y: top, force: true });
    on('fishBin', J.len - 4, -0.6, { yaw: J.yaw }); on('fishBin', J.len - 6, 0.5, { yaw: J.yaw + 0.2 });
    on('crayPot', J.len - 2.5, 0.7); on('crayPot', J.len - 9, -0.7); on('crayPot', J.len - 9.9, 0.6);
    on('redDrum', J.len - 12, 0.8); on('redDrum', J.len - 12.8, -0.5); on('oilDrum', J.len - 18, 0.7);
    on('chillyBin', J.len - 3.5, 0.1); on('gasBottle', 6, 0.9);
    bird('seagull', J.x1, J.z1, 18, 6);
  }
  // ---------- the mussel floats: a black float every 7 m along each line
  for (const m of bay.mussels || []) {
    for (let s = -m.L / 2 + 3; s < m.L / 2; s += 7) {
      const x = m.x + m.ax * s, z = m.z + m.az * s;
      if (T.heightAt(x, z) > -1) continue;
      put('musselBuoy', x + rng.range(-0.3, 0.3), z + rng.range(-0.3, 0.3), { y: -0.45, force: true });
    }
  }
  // ---------- the clear-fell: stumps over the whole block, log piles at the landing, the gear left by the crew
  const cfs = (L.feats || []).filter((q) => has(q, 'clearfell'));
  for (const cf of cfs) {
    const poly = cf.polygon; if (!poly || poly.length < 3) continue;
    const bb = bounds(poly);
    let stumps = 0;
    for (let t = 0; t < 900 && stumps < 120; t++) {
      const x = rng.range(bb.x0, bb.x1), z = rng.range(bb.z0, bb.z1);
      if (!pointInPoly(x, z, poly)) continue;
      if (put('pineStump', x, z, { steep: 1.0, pad: 0.9 })) stumps++;
    }
    // the landing: the flattest spot of the block next to a road
    let best = null;
    for (let t = 0; t < 160; t++) {
      const x = rng.range(bb.x0, bb.x1), z = rng.range(bb.z0, bb.z1);
      if (!pointInPoly(x, z, poly)) continue;
      const s = slopeAt(T, x, z, 6) + Math.max(0, P._roadClear(x, z) - 12) * 0.01;
      if (!best || s < best.s) best = { x, z, s };
    }
    if (best) {
      const yaw = rng.range(0, TAU), ax = Math.cos(yaw), az = -Math.sin(yaw);
      for (let k = 0; k < 7; k++) near('logPile', best.x + ax * (k - 3) * 4.2, best.z + az * (k - 3) * 4.2, { yaw, steep: 0.5 }, 3);
      for (let k = 0; k < 3; k++) near('logPile', best.x - az * 7 + ax * (k - 1) * 4.2, best.z + ax * 7 + az * (k - 1) * 4.2, { yaw, steep: 0.5 }, 3);
      pyramid('oilDrum', best.x + az * 8, best.z - ax * 8, 3, yaw, { steep: 0.5 });
      wallXZ('redDrum', best.x + az * 10, best.z - ax * 10, ax, az, 6, 0.9, { steep: 0.5 });
      near('gasBottle', best.x + az * 6, best.z - ax * 11, { steep: 0.5 }, 2);
      near('container', best.x - az * 14, best.z + ax * 14, { yaw, steep: 0.4 }, 6);
      near('portaloo', best.x - az * 14 + ax * 8, best.z + ax * 14 + az * 8, { yaw, steep: 0.4 }, 3);
      stack('oldTyre', best.x - az * 9 - ax * 10, best.z + ax * 9 - az * 10, 4, { twist: 0.4, steep: 0.5 });
    }
  }
  // ---------- round the station: drums at the farmhouse and the trough sites, cray pots in the long grass
  for (const fh of (L.feats || []).filter((q) => has(q, 'farmhouseSite'))) {
    const x = fh.x + 16, z = fh.z - 8;
    pyramid('redDrum', x, z, 3, rng.range(0, TAU), { steep: 0.5 });
    near('oilDrum', x + 3, z + 1, { steep: 0.5 }, 2); near('burningDrum', x - 4, z + 2, { steep: 0.5 }, 2);
  }
  for (const tr of (L.feats || []).filter((q) => has(q, 'troughSite'))) {
    if (rng.chance(0.5)) near('redDrum', tr.x + rng.range(-4, 4), tr.z + rng.range(-4, 4), { steep: 0.6 }, 3);
  }
  // ---------- the birds: weka about the baches and the bush edge, gulls on the beach
  for (const h of bay.baches) bird('pukeko', h.x, h.z, 14, rng.int(0, 2), WEKA);
  for (const b of (L.feats || []).filter((q) => has(q, 'bush'))) if (rng.chance(0.4)) bird('pukeko', b.x, b.z, Math.min(70, b.r || 40), 1, WEKA);
  const beach = bay.jetty || bay.boatshed;
  if (beach) bird('seagull', beach.x - 60, beach.z + 6, 70, 10);
}
