// What stands on the hills of the other places (world/areas.js). Awhitu's farm is laid out by props.js itself (fences
// round paddocks, the woolshed, sheep); a place whose kit is not 'nz' or 'sounds' is laid out here instead, from the
// features its terrain module reports. Everything goes into the same systems as Awhitu's (StaticBuilder, TreeSystem,
// StuffSystem, AnimalSystem, FenceSystem, LooseSystem), so the rest of the game cannot tell the difference.
//
//   layoutKit(P, feats, kit)     in Props._layout, in place of _buildings ... _stuff
//   ROAM_KITS[kit]               the loose stuff dealt out each roll in that place (roam.js)
//
// All of it from the props' own seeded generator: the same seed lays out the same hill on both phones.
import { featurePoints, mat, THREE } from './util.js';
import { layoutHighway } from './highway.js';
import { fujiBuildings, fujiSetPieces } from './fujiExtras.js';
import { FenceSystem } from './fences.js';
import { STUFF } from './stuffData.js';
import { AnimalSystem } from './animals.js';
import { LooseSystem } from './loose.js';
import { StaticBuilder } from './scenery.js';
import { TreeSystem } from './flora.js';
import { Buildings } from './buildings.js';
import { N, CELL, X0 } from '../terrain/areaKit.js';
import { GROUNDS } from '../grounds.js';

const TAU = Math.PI * 2;
const has = (f, t) => f && f.type === t;

/** Occupied ground (so set pieces do not stand inside each other): a coarse hash of discs. */
class Occ {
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

/** The tools every kit's layout uses. */
function kitTools(P) {
  const T = P.terrain, rng = P.rng, S = P.stuff, occ = new Occ();
  const slope = (x, z, e = 1.5) => Math.hypot(T.heightAt(x + e, z) - T.heightAt(x - e, z), T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e);
  const groundId = (x, z) => { const g = T.groundAt(x, z); return g ? g.id : ''; };
  // the fence lines planned so far (the fences are only built at the end, so what is laid out after a line keeps off it)
  const planned = new Map();
  const segDist = (x, z, ax, az, bx, bz) => {
    const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2));
    return Math.hypot(x - ax - vx * t, z - az - vz * t);
  };
  const nearPlanned = (x, z, d) => {
    const ix = Math.floor(x / 16), iz = Math.floor(z / 16), w = Math.ceil(d / 16);
    for (let i = -w; i <= w; i++) for (let j = -w; j <= w; j++) {
      const a = planned.get((ix + i) * 100003 + (iz + j));
      if (a) for (let k = 0; k < a.length; k += 4) if (segDist(x, z, a[k], a[k + 1], a[k + 2], a[k + 3]) < d) return true;
    }
    return false;
  };
  const planFence = (pts) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const A = pts[k], B = pts[k + 1], key = Math.floor((A.x + B.x) / 32) * 100003 + Math.floor((A.z + B.z) / 32);
      let a = planned.get(key); if (!a) planned.set(key, a = []); a.push(A.x, A.z, B.x, B.z);
    }
  };
  // a thing can stand here: dry, out of the clear zones, lanes, buildings and roads, not too steep, and nothing else there
  const ok = (x, z, r = 1, maxSlope = 0.6) => Math.abs(x) < 1000 && Math.abs(z) < 1000 && P._placeOk(x, z, r + 0.5) && !P._nearFenceLine(x, z, r + 0.6) && !nearPlanned(x, z, r + 0.6) && occ.free(x, z, r) && slope(x, z) <= maxSlope;
  const put = (type, x, z, yaw = rng.range(0, TAU), o = {}) => {
    const r = o.r ?? 0.8;
    if (!o.force && !ok(x, z, r, o.maxSlope ?? 0.6)) return null;
    occ.add(x, z, r);
    return S.add(type, x, z, yaw, o.y != null ? { y: o.y, tint: o.tint } : (o.tint != null ? { tint: o.tint } : {}));
  };
  // a frame's local point to the world (THREE yaw: local +X = (cos, -sin), local +Z = (sin, cos))
  const local = (x, z, yaw, lx, lz) => ({ x: x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z: z - Math.sin(yaw) * lx + Math.cos(yaw) * lz });
  const animalHerd = (kind, cx, cz, r, n, o = {}, loose = true) => {
    let made = 0;
    for (let t = 0; t < n * 14 && made < n; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!P._animalOk(x, z, loose) || P._inLaneStart(x, z, 3) || slope(x, z) > (o.maxSlope ?? 0.8)) continue;
      P.animals.add(kind, x, z, rng.range(-Math.PI, Math.PI), { x: cx, z: cz, r: r + 4 }, o.breed, o);
      made++;
    }
    return made;
  };
  // a tree: out of the way of everything solid (trees may stand on steeper ground than stuff)
  const tree = (sp, x, z, label, pad = 2.5, maxSlope = 1.3) => {
    if (!ok(x, z, pad, maxSlope)) return false;
    P.trees.add(sp, x, z, label); occ.add(x, z, pad * 0.6);
    return true;
  };
  // a wall (stuffAreas.js: stoneWall, bambooFence, dryStoneWall, fieldWall) along pts: planned now, laid at the end (buildWalls)
  const wall = (pts, type, name) => { (P.wallLines ||= []).push({ pts, type, name }); planFence(pts); };
  // a fence or a wall, whichever kind says ({ wall: typeId } or { type, hot, name } for wire)
  const barrier = (pts, kind, opts = {}) => {
    if (kind.wall) wall(pts, kind.wall, kind.name);
    else { P.fences.addLine(pts, { type: kind.type, hot: !!kind.hot, name: kind.name, gates: 0, spacing: 5, ...opts }); planFence(pts); }
  };
  return { T, rng, S, occ, slope, groundId, ok, put, local, animalHerd, tree, nearPlanned, planFence, wall, barrier };
}

/**
 * Lay the planned walls (kitTools' wall()) as rows of pieces: 2.4 m each where the line runs level, shorter where it
 * climbs (no piece steps more than 0.45 m), none where blocked(x, z) (a road, water, a building, a clear zone) or
 * where the ground is too steep to stand a wall on. Each piece stands across the slope at the height of its lower
 * end plus a quarter of the step, so its stones go into the hill at the top and its 0.5 m footing covers the bottom.
 * P.wallSpans: the pieces' ends, for _nearFenceLine (nothing else is set down on a wall).
 */
function buildWalls(P, blocked) {
  const T = P.terrain, S = P.stuff, out = P.wallSpans = [];
  for (const ln of P.wallLines || []) {
    const pts = ln.pts, H = 2 * STUFF[ln.type].body[2];
    // along the whole line, so the pieces meet at its bends (each piece is the chord between two points on it)
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
    const total = cum[cum.length - 1];
    let seg = 1;
    const at = (d, o) => {
      while (seg < pts.length - 1 && cum[seg] < d) seg++;
      while (seg > 1 && cum[seg - 1] > d) seg--;
      const A = pts[seg - 1], Bp = pts[seg], t = (d - cum[seg - 1]) / ((cum[seg] - cum[seg - 1]) || 1);
      o.x = A.x + (Bp.x - A.x) * t; o.z = A.z + (Bp.z - A.z) * t;
      return o;
    };
    const p = { x: 0, z: 0 }, q = { x: 0, z: 0 };
    for (let s = 0; s < total - 0.5;) {
      // the piece's length: as long as it can be without stepping more than 0.45 m
      let L = Math.min(2.4, total - s);
      at(s, p); at(s + L, q);
      const hA = T.heightAt(p.x, p.z);
      let hB = T.heightAt(q.x, q.z);
      if (Math.abs(hB - hA) > 0.45) { L = Math.max(0.8, Math.min(L, L * 0.45 / Math.abs(hB - hA))); at(s + L, q); hB = T.heightAt(q.x, q.z); }
      const dx = q.x - p.x, dz = q.z - p.z, c = Math.hypot(dx, dz), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
      const lo = Math.min(hA, hB), hi = Math.max(hA, hB);
      // its foot: no more than 0.45 m above the lower end (the footing covers that) and low enough that 0.3 m of
      // it still shows at the upper end; a quarter of the step up from the lower end when both can be had
      const y = Math.min(lo + 0.45, Math.max(hi + 0.3 - H, lo + (hi - lo) * 0.25));
      if (c > 0.5 && y >= hi + 0.3 - H - 1e-6 && !blocked(mx, mz)) {
        S.add(ln.type, mx, mz, Math.atan2(-dz, dx), { y, sx: c / 2.4 });
        out.push({ a: { x: p.x, z: p.z }, b: { x: q.x, z: q.z }, type: ln.type, name: ln.name });
      }
      s += L;
    }
  }
  return out.length;
}

/**
 * Fences across the runs: below every launch spot, from where its fall line has dropped 40 m (and at least 90 m down, past the ski jump) to
 * ~560 m, a fence every 120-150 m along its own run (as far apart as Awhitu's paddock fences; where two spots' runs lie
 * side by side their fences can come 30-40 m apart), each following the contour up to ~90 m either side of the fall line, the way field and
 * terrace fences run round a hill. A line stops at what it must not cross (spec.stop grounds, water, roads, buildings,
 * clear zones and lanes, ground too steep to stand a post in, or another fence). Jitter from a hash, not the props'
 * generator, so nothing else on the hill moves. kinds: [{ type, hot, name }] taken in turn, one per fence built.
 */
function contourFences(P, K, spec) {
  const T = K.T, stop = spec.stop;
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
  // the top of every run, until it has dropped 40 m: no fence of any run may reach into it (a long contour fence from
  // one run once crossed the next run 23 m below its top, where a tyre is still too slow to get through)
  const early = new Map(), EC = 8;
  for (const fl of P.fallLines) {
    if (!fl || fl.length < 2) continue;
    const yTop = T.heightAt(fl[0].x, fl[0].z);
    for (const q of fl) {
      if (yTop - T.heightAt(q.x, q.z) >= 40) break;
      const k = Math.floor(q.x / EC) + ',' + Math.floor(q.z / EC);
      if (!early.has(k)) early.set(k, []);
      early.get(k).push(q);
    }
  }
  const nearEarly = (x, z) => {
    const cx = Math.floor(x / EC), cz = Math.floor(z / EC);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = early.get((cx + i) + ',' + (cz + j));
      if (c) for (const q of c) if ((q.x - x) ** 2 + (q.z - z) ** 2 < 36) return true;
    }
    return false;
  };
  const lineOk = (x, z) => !nearEarly(x, z) && Math.abs(x) < 990 && Math.abs(z) < 990 && !stop.has(K.groundId(x, z)) && !P._inWater(x, z, 0.4) && !P._inClear(x, z, 2)
    && !P._inLaneStart(x, z, 2) && !P._inBuilding(x, z, 2.5) && P._roadClear(x, z) > 2.5 && K.slope(x, z) < 0.9 && !K.nearPlanned(x, z, 10);
  const at = (fl, s) => {
    for (let k = 1; k < fl.length; k++) if (fl[k].s >= s) { const a = fl[k - 1], b = fl[k], t = (s - a.s) / ((b.s - a.s) || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, fx: (b.x - a.x) / l, fz: (b.z - a.z) / l }; }
    return null;
  };
  const STEP = 5, e = 2;
  // (fx, fz): the fall line's direction there, for a start on flat ground (the fence then runs square across it)
  const trace = (x, z, y0, sgn, half, fx, fz) => {
    const out = [];
    let tx = -fz * sgn, tz = fx * sgn;
    for (let L = 0; L < half; L += STEP) {
      const gx = (T.heightAt(x + e, z) - T.heightAt(x - e, z)) / (2 * e), gz = (T.heightAt(x, z + e) - T.heightAt(x, z - e)) / (2 * e), gl = Math.hypot(gx, gz);
      let ux, uz;
      if (gl > 0.02) {
        ux = (-gz / gl) * sgn; uz = (gx / gl) * sgn;
        if (ux * tx + uz * tz < 0) { ux = -ux; uz = -uz; }
        if (out.length) { ux = ux * 0.5 + tx * 0.5; uz = uz * 0.5 + tz * 0.5; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
      } else { ux = tx; uz = tz; }
      let nx = x + ux * STEP, nz = z + uz * STEP;
      if (gl > 0.02) { const c = Math.max(-2.5, Math.min(2.5, (T.heightAt(nx, nz) - y0) / gl)); nx -= (gx / gl) * c; nz -= (gz / gl) * c; }   // (back onto the contour)
      if (!lineOk(nx, nz)) break;
      const l = Math.hypot(nx - x, nz - z) || 1;
      tx = (nx - x) / l; tz = (nz - z) / l; x = nx; z = nz;
      out.push({ x, z });
    }
    return out;
  };
  let made = 0;
  P.fallLines.forEach((fl, si) => {
    if (!fl || fl.length < 2) return;
    const end = Math.min(fl[fl.length - 1].s, spec.reach || 560);
    // the first fence goes where the hill has dropped 40 m (a tyre is going fast enough there to break through or jump
    // it; these hills start gently, and a fence at 90 m stopped half the throws dead at 30 km/h), and never before 90 m.
    // A run that never drops 40 m gets no cross fences at all (none does today: the furthest such point is at 172 m).
    const yTop = T.heightAt(fl[0].x, fl[0].z), deep = fl.find((q) => q.s >= 90 && yTop - T.heightAt(q.x, q.z) >= 40);
    let s = (deep ? deep.s : Infinity) + 20 * hash(si, 0);
    for (let n = 0, miss = 0, made1 = 0; s < end; n++) {
      const p = at(fl, s);
      let placed = false;
      if (p && lineOk(p.x, p.z)) {
        const y0 = T.heightAt(p.x, p.z), half = (spec.half || 90) * (0.75 + 0.5 * hash(si, n + 7));
        const pts = [...trace(p.x, p.z, y0, -1, half, p.fx, p.fz).reverse(), { x: p.x, z: p.z }, ...trace(p.x, p.z, y0, 1, half, p.fx, p.fz)];
        let len = 0;
        for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
        if (len >= 40) {
          const kind = spec.kinds[(si + made1++) % spec.kinds.length];
          K.barrier(pts, kind);
          made++;
          placed = true;
        }
      }
      // (no room for a fence just there, on a rock or by a paddy: try a little further down before giving up on this one)
      if (!placed && miss < 4) { s += 10; miss++; continue; }
      miss = 0;
      s += spec.gap[0] + (spec.gap[1] - spec.gap[0]) * hash(si, n + 3);
    }
  });
  // ... and the field edges that run down the hill, either side of each run (the sides of the "paddocks" the cross
  // fences close off): a tyre that drifts off the line meets them at a slant. They may meet the cross fences (posts
  // within 1.4 m are shared; where no post happens to be near, the wires cross between posts), so only the other checks
  // apply. One spot's side fence can run near a neighbouring spot's run (at npBridge and npStupa, within 6 m for 35-50 m).
  if (spec.side) {
    const sideOk = (x, z) => !nearEarly(x, z) && Math.abs(x) < 990 && Math.abs(z) < 990 && !stop.has(K.groundId(x, z)) && !P._inWater(x, z, 0.4) && !P._inClear(x, z, 2)
      && !P._inLaneStart(x, z, 2) && !P._inBuilding(x, z, 2.5) && P._roadClear(x, z) > 2.5 && K.slope(x, z) < 0.9;
    P.fallLines.forEach((fl, si) => {
      if (!fl || fl.length < 2) return;
      const end = Math.min(fl[fl.length - 1].s, spec.reach || 560);
      for (const sg of [-1, 1]) {
        const off = spec.side[0] + (spec.side[1] - spec.side[0]) * hash(si, sg + 40);
        let run = [];
        const flush = () => {
          let len = 0;
          for (let k = 1; k < run.length; k++) len += Math.hypot(run[k].x - run[k - 1].x, run[k].z - run[k - 1].z);
          if (len >= 40) { K.barrier(run, spec.sideKind); made++; }
          run = [];
        };
        for (let s = 90; s <= end; s += 5) {
          const p = at(fl, s);
          if (!p) break;
          const x = p.x - p.fz * off * sg, z = p.z + p.fx * off * sg;
          if (sideOk(x, z) && !(run.length === 0 && K.nearPlanned(x, z, 6))) run.push({ x, z }); else flush();
        }
        flush();
      }
    });
  }
  return made;
}

/** Lay out a place that is not Awhitu's farm. */
/**
 * Set pieces ON the runs: a fall line has one every 45-70 m from just below the launch lane (46-54 m; the lane keeps its 45 m clear) to ~560 m, each a row across the line 8-14 m
 * wide, so a tyre going down the hill meets one every few seconds whatever it is (Awhitu's runs have their fire pits,
 * hay walls and pumpkin rows; these hills had only the walls, every 120-150 m, and a throw rolled a long way between
 * hits). menu: [(x, z, ax, az, fx, fz, n) => void], taken in turn along each line (a different start on each), where
 * (fx, fz) is down the line, (ax, az) across it, and n counts the pieces on that line. A piece that has no room (a wall,
 * a road, a building, the lane, water) is left out. Spot ids in skip get none (their runs are roads).
 */
function runPieces(P, K, menu, skip = new Set()) {
  const { rng } = K;
  const at = (fl, s) => {
    for (let k = 1; k < fl.length; k++) if (fl[k].s >= s) {
      const a = fl[k - 1], b = fl[k], t = (s - a.s) / ((b.s - a.s) || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, fx: (b.x - a.x) / l, fz: (b.z - a.z) / l };
    }
    return null;
  };
  let made = 0;
  P.fallLines.forEach((fl, si) => {
    const site = P.sites[si];
    if (!fl || fl.length < 2 || (site && (site.bigAir || skip.has(site.id)))) return;
    const end = Math.min(fl[fl.length - 1].s - 10, 560);
    let pick = si * 3;
    for (let s = 46 + rng.range(0, 8), n = 0; s < end; s += rng.range(45, 70), n++) {
      const p = at(fl, s);
      if (!p) break;
      const off = rng.range(-2.5, 2.5), ax = -p.fz, az = p.fx;
      menu[pick++ % menu.length](p.x + ax * off, p.z + az * off, ax, az, p.fx, p.fz, n);
      made++;
    }
  });
  return made;
}

/** A row of `count` things across (ax, az), `gap` apart, centred on (x, z). */
function rowAcross(K, type, x, z, ax, az, count, gap, o = {}) {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const d = (i - (count - 1) / 2) * gap;
    if (K.put(type, x + ax * d, z + az * d, o.yaw ?? K.rng.range(0, TAU), { r: o.r ?? 0.35, maxSlope: o.maxSlope ?? 0.6 })) n++;
  }
  return n;
}

export function layoutKit(P, feats, kit) {
  P.footprints = [];
  P.paddocks = [];
  P.fences = new FenceSystem(P);
  const sb = P.statics = new StaticBuilder(P);
  P.trees = new TreeSystem(P);
  P.animals = new AnimalSystem(P);
  P.powerGroup = null; P.troughMesh = null; P.rockMesh = null;
  P.roamKit = ROAM_KITS[kit] || null;
  const K = kitTools(P);
  const B = new Buildings(sb);
  const lay = LAYOUTS[kit];
  if (!lay) throw new Error('no layout for kit ' + kit);
  P.wallLines = [];
  P.noWalls = [];                   // (discs [x, z, r] no wall is laid across: a set piece's ground, a jump)
  P.kitMeshes = [];                 // (meshes of its own a layout adds, besides the static one: props.js puts them in)
  lay(P, feats, K, B);
  // the fence lines and walls were added along the way; nothing crosses a road, a building or a clear zone
  const noWall = P.noWalls || [];
  const blocked = (x, z) => noWall.some((d) => (x - d[0]) ** 2 + (z - d[1]) ** 2 < d[2] * d[2]) || P._inWater(x, z, 0.4) || P._inClear(x, z, 0.5) || P._inLaneStart(x, z, 0) || P._inBuilding(x, z, 0) || P._roadClear(x, z) < 0.6;
  P.fences.build(blocked, 2800, []);
  buildWalls(P, blocked);
  P._postGrid = null;
  P.trees.build();
  P.loose = new LooseSystem(P);
  P.loose.build();
  P.staticMesh = sb.build();
  P.animals.build();
}

// ====================================================================================================== Fuji (1.28)
// The north side of Mount Fuji (terrain/kumano.js): mountain huts up the ash, check dams in the Osawa gully, a camp in
// the cinder cone's crater, pines over the old lava, tea on the hills, the village, the shrine and the pagoda, the lake.
// (The kit keeps its old name, 'kumano': saved progress and two-player messages know the place by it.)
function layoutKumano(P, feats, K, B) {
  const { T, rng, put, local, animalHerd, tree, groundId, slope } = K;
  const A = T.areaData || {};
  const at = (arr, x, z) => {
    if (!arr) return 0;
    const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : arr[j * N + i];
  };
  const f = (t) => feats.find((q) => has(q, t));
  const all = (t) => feats.filter((q) => has(q, t));
  const CLIMBER = { look: 'trekker', name: 'Climber', award: { key: 'climber', pts: 150, hit: 'Bowled a climber! Ganbatte!', line: 'Climbers bowled', group: 'animal' } };
  const CROW = { look: 'crow', name: 'Crow', award: { key: 'crow', pts: 150, hit: 'Got the crow!', line: 'Crows got', group: 'animal' }, roast: 'Toasted a crow!' };

  // ---------- 1.29: the railway's track is the train's: nothing is set down on it, and no wall crosses it (review 1.29)
  { const rl = feats.find((q) => q.type === 'railway'), rp = rl ? featurePoints(rl) : null;
    if (rp) for (let k = 0; k + 1 < rp.length; k++) {
      const a = rp[k], b = rp[k + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3));
      for (let i = 0; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; K.occ.add(x, z, rl.hw - 0.5); P.noWalls.push([x, z, rl.hw + 3]); }
    }
    // (and for whatever is dealt out later, each roll: P._placeOk asks this. The line runs across x, so the track's z at
    // each 2 m of x is enough; it is nowhere steeper than 1 in 18, so the gap in z is the distance to within 0.2 %)
    if (rp && rp.length > 1) {
      const x0 = rp[0].x, x1 = rp[rp.length - 1].x, n = Math.ceil((x1 - x0) / 2) + 1, zs = new Float32Array(n);
      for (let i = 0, k = 0; i < n; i++) {
        const x = x0 + i * 2;
        while (k + 2 < rp.length && rp[k + 1].x < x) k++;
        const a = rp[k], b = rp[k + 1], t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x || 1)));
        zs[i] = a.z + (b.z - a.z) * t;
      }
      const hw = rl.hw + 0.5;
      P.trackOut = (x, z, pad = 0) => {
        if (x < x0 - hw - pad || x > x1 + hw + pad) return false;
        const i = Math.min(n - 1, Math.max(0, Math.round((x - x0) / 2)));
        return Math.abs(z - zs[i]) < hw + pad;
      };
    } }
  // ---------- 1.29: the jumps built into the hill: nothing is set down on them. The whole box the ramps' keepOff clears,
  // from just behind the foot to 10 m past the lip, the width and 5 m a side, so nothing is laid there only to be put
  // away again (review 1.29)
  for (const k of all('kicker')) for (let s = -2; s <= k.L + 9; s += 3) K.occ.add(k.x + k.dx * s, k.z + k.dz * s, k.W / 2 + 4.5);
  // ---------- buildings first (their footprints keep everything else off them)
  const shrine = f('shrineSite'), pagoda = f('pagodaSite'), village = f('village'), hutsF = f('huts');
  if (shrine) B.shrine(shrine.x, shrine.z, shrine.yaw || 0);
  if (pagoda) B.pagoda(pagoda.x, pagoda.z, pagoda.yaw || 0, 5);
  // the expressway: its tunnels, the toll plaza and the guard rail along the cliff (props/highway.js)
  const lampMesh = layoutHighway(P, f('highway'), K, B.sb);
  if (lampMesh) P.kitMeshes.push(lampMesh);
  const houses = village ? village.houses || [] : [];
  for (const h of houses) (h.kind === 'thatch' ? B.thatchHouse : B.tileHouse).call(B, h.x, h.z, h.yaw, h.w, h.d);
  const huts = hutsF ? hutsF.huts || [] : [];
  for (const h of huts) B.tileHouse(h.x, h.z, h.yaw, h.w, h.d);
  // the torii up the stairs to the pagoda (the posts either side of it, the beams across)
  const row = f('toriiRow');
  for (const g of row ? row.gates : []) {
    const dx = -Math.sin(g.yaw), dz = -Math.cos(g.yaw);
    B.torii(g.x, g.z, Math.atan2(-dz, dx), 5.6, 5.0);
    P.footprints.push({ x: g.x, z: g.z, r: 1.2 });
  }
  // the red footbridge over the Osawa stream bed, bank to bank
  const br = f('bridge');
  if (br) B.footbridge(br.x0, br.z0, br.x1, br.z1);
  // 1.29: the railway's track and station, the set pieces' buildings, the jumps' ground kept clear (props/fujiExtras.js)
  for (const q of feats) {
    if (q.type === 'kicker') for (let s = 0; s <= q.L + 10; s += 4) P.noWalls.push([q.x + q.dx * s, q.z + q.dz * s, q.W / 2 + 5]);
    else if (q.hw && q.hd && Number.isFinite(q.x)) P.noWalls.push([q.x, q.z, Math.hypot(q.hw, q.hd) + 4]);
  }
  { const stn = f('station'), rl = f('railway'), rp = rl ? featurePoints(rl) : null;
    if (stn && rp) for (let k = 0; k < rp.length; k += 5) if (rp[k].x >= stn.x0 - 10 && rp[k].x <= stn.x1 + 10) P.noWalls.push([rp[k].x, rp[k].z, stn.hw + stn.w + 10]); }
  const fx = fujiBuildings(P, feats, K, B);
  // (the fields too: no wall across a field of flowers or a solar farm)
  for (const q of fx.fields || []) P.noWalls.push([q.x, q.z, Math.hypot(q.hw, q.hd) + 3]);
  // ---------- walls across the runs, before anything else is set down: dry-laid stone walls (ishigaki) along the field
  // edges, bamboo fences down their sides. They smash: stuffAreas.js
  contourFences(P, K, { kinds: [{ wall: 'stoneWall', name: 'Stone wall' }], gap: [100, 130], half: 90, side: [35, 55], sideKind: { wall: 'bambooFence', name: 'Bamboo fence' },
    stop: new Set(['water', 'paddy', 'scrub', 'sand', 'shell', 'ash', 'rock']) });
  // up on the ash and the snow: snow fences, bamboo screens staked across the slope (the stone walls stop where the grass does)
  contourFences(P, K, { kinds: [{ wall: 'bambooFence', name: 'Snow fence' }], gap: [110, 140], half: 70,
    stop: new Set(Object.keys(GROUNDS).filter((g) => g !== 'ash' && g !== 'shell')) });
  // the check dams across the gully: concrete steps the stream falls over (stone wall pieces: they smash)
  for (const d of all('saboDam')) {
    const [a, b] = d.pts, n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 2.4)), pts = [];
    for (let k = 0; k <= n; k++) pts.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
    K.wall(pts, 'stoneWall', 'Sabo dam');
  }
  // ---------- on the runs, between the walls: a set piece every 45-70 m (runPieces). Only things a tyre goes through or
  // knocks flying: a rice rack, a lantern pole or a sake barrel stood across the line stopped a car tyre dead, measured.
  runPieces(P, K, [
    // the tea harvest in its crates
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'kakiCrate', x, z, ax, az, 6, 2.0, { r: 0.31 }); rowAcross(K, 'kakiCrate', x + fx * 3, z + fz * 3, ax, az, 5, 2.2, { r: 0.31 }); },
    // trail works: cones and drums
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'roadCone', x, z, ax, az, 8, 1.6, { r: 0.25 }); rowAcross(K, 'redDrum', x + fx * 3, z + fz * 3, ax, az, 4, 2.4, { r: 0.35 }); },
    // sheaves stood up to dry by the paddies
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'riceStook', x, z, ax, az, 6, 2.2, { r: 0.32 }); rowAcross(K, 'pumpkin', x + fx * 3, z + fz * 3, ax, az, 5, 2.0); },
    // a scarecrow minding the melons
    (x, z, ax, az, fx, fz) => { put('scarecrow', x, z, Math.atan2(-az, ax), { r: 0.6 }); rowAcross(K, 'watermelon', x - fx * 3, z - fz * 3, ax, az, 7, 1.7); },
  ]);

  // ---------- the mountain huts up the ash: drinks, fuel, gas, a vending machine, climbers resting on the benches
  for (const h of huts) {
    const y = h.yaw, hx = h.w / 2, hz = h.d / 2;
    const yard = [[hx + 2, 1, 'vendingMachine'], [hx + 2, -1.5, 'gasBottle'], [-hx - 1.8, 1, 'oilDrum'], [-hx - 1.8, 2, 'oilDrum'], [-hx - 2.6, 1.5, 'redDrum'],
      [0, hz + 2.5, 'picnicTable'], [3, hz + 2.6, 'sakeBarrel'], [-3, hz + 2.6, 'kakiCrate'], [-2.2, hz + 3.2, 'kakiCrate'], [hx + 2.2, hz + 2, 'paperLantern'], [-hx + 1, -hz - 2, 'gasCylinder']];
    for (const [lx, lz, type] of yard) { const p = local(h.x, h.z, y, lx, lz); put(type, p.x, p.z, y, { r: type === 'picnicTable' ? 1.2 : 0.45, maxSlope: 0.9 }); }
    animalHerd('person', h.x, h.z, 14, rng.int(2, 4), CLIMBER, true);
  }
  // climbers on the trail, and the drums and crates carried up it (a bulldozer brings the huts their stock)
  const trail = P.roads.find((r) => /yoshida/i.test(r.name));
  if (trail) {
    for (let i = 6; i < trail.pts.length; i += 7) {
      const p = trail.pts[i];
      if (rng.chance(0.45)) animalHerd('person', p.x, p.z, 4, 1, CLIMBER, true);
      else if (rng.chance(0.5)) put(rng.pick(['redDrum', 'kakiCrate', 'gasBottle', 'roadCone']), p.x + rng.range(-5, 5), p.z + rng.range(-5, 5), rng.range(0, TAU), { r: 0.4, maxSlope: 0.9 });
    }
  }
  // the ash run itself: marker poles and drums every so often down the open slope (a tyre needs something to hit up there)
  for (let t = 0, n = 0; t < 2500 && n < 70; t++) {
    const x = rng.range(-1000, 0), z = rng.range(480, 1000);
    if (groundId(x, z) !== 'ash') continue;
    const type = rng.pick(['redDrum', 'redDrum', 'oilDrum', 'roadCone', 'gasBottle', 'kakiCrate', 'oldTyre']);
    if (put(type, x, z, rng.range(0, TAU), { r: 0.45, maxSlope: 1.1 })) n++;
  }
  // ---------- the crater camp: tents round a fire on the crater's floor, their gear, and the campers
  const camp = f('craterCamp');
  if (camp) {
    put('campfire', camp.x, camp.z, 0, { r: 1.0, maxSlope: 1 });
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * TAU + 0.3, d = camp.r * (0.55 + 0.3 * (k % 2));
      put('tent', camp.x + Math.cos(a) * d, camp.z + Math.sin(a) * d, -a + Math.PI / 2, { r: 1.6, maxSlope: 1 });
      put(rng.pick(['campChair', 'chillyBin', 'gasBottle', 'kakiCrate']), camp.x + Math.cos(a + 0.35) * d * 0.7, camp.z + Math.sin(a + 0.35) * d * 0.7, a, { r: 0.4, maxSlope: 1 });
    }
    put('picnicTable', camp.x + 5, camp.z - 3, 0.4, { r: 1.2, maxSlope: 1 });
    animalHerd('person', camp.x, camp.z, camp.r * 0.6, 4, CLIMBER, true);
    // a ring of Jizo round the rim, watching over it
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, d = camp.r / 0.62 * 1.02; put('jizo', camp.x + Math.cos(a) * d, camp.z + Math.sin(a) * d, -a, { r: 0.25, maxSlope: 1.4 }); }
  }

  // ---------- the shrine at the foot of the knoll: lanterns, the sake barrels offered there, a row of Jizo, the drum
  if (shrine) {
    const y = shrine.yaw || 0;
    for (const s of [-1, 1]) for (const lz of [9, 14]) { const p = local(shrine.x, shrine.z, y, s * 3.6, lz); put('stoneLantern', p.x, p.z, y, { r: 0.5 }); }
    for (let i = 0; i < 6; i++) {
      const p = local(shrine.x, shrine.z, y, 8.5, -3 + i * 0.7), g = T.heightAt(p.x, p.z);
      const o = put('sakeBarrel', p.x, p.z, y, { r: 0.3 });
      if (o) put('sakeBarrel', p.x, p.z, y, { y: g + 0.64, force: true });
    }
    for (let i = 0; i < 6; i++) { const p = local(shrine.x, shrine.z, y, -8 - (i % 2) * 0.1, -2.5 + i * 0.6); put('jizo', p.x, p.z, y + Math.PI / 2, { r: 0.25 }); }
    const d = local(shrine.x, shrine.z, y, 6, 7); put('taiko', d.x, d.z, y, { r: 0.6 });
    for (let k = 0; k < 2; k++) { const p = local(shrine.x, shrine.z, y, -6 + k * 12, 18); put('koiPole', p.x, p.z, 0, { r: 0.3, maxSlope: 0.9 }); }
    animalHerd('person', shrine.x, shrine.z + 12, 6, 2, { look: 'villager', name: 'Shrine visitor' });
  }
  // lanterns up the stairs, on alternate sides, and a stone pair at every other torii
  const path = P.roads.find((r) => /shrine/i.test(r.name));
  if (path) {
    let s = 0, side = 1;
    for (let i = 1; i < path.pts.length; i++) {
      const a = path.pts[i - 1], b = path.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      s += L;
      if (s < 12) continue;
      s = 0; side = -side;
      const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, off = path.hw + 1.3;
      put(i % 3 ? 'paperLantern' : 'stoneLantern', b.x + nx * off * side, b.z + nz * off * side, Math.atan2(-nz, nx), { r: 0.4, maxSlope: 0.9 });
    }
  }
  for (const [k, g] of (row ? row.gates : []).entries()) {
    if (k % 2) continue;
    const dx = -Math.sin(g.yaw), dz = -Math.cos(g.yaw);
    for (const s of [-1, 1]) put('stoneLantern', g.x + dz * 4.6 * s - dx * 2, g.z - dx * 4.6 * s - dz * 2, g.yaw, { r: 0.45, maxSlope: 0.9 });
  }
  // ---------- the pagoda on the knoll: a ring of lanterns, cherry-red maples round it (the famous view: Fuji behind)
  if (pagoda) {
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; put('stoneLantern', pagoda.x + Math.cos(a) * 10.5, pagoda.z + Math.sin(a) * 10.5, -a, { r: 0.45, maxSlope: 0.9 }); }
    for (let k = 0; k < 16; k++) { const a = rng.range(0, TAU), d = rng.range(14, 40); tree('momiji', pagoda.x + Math.cos(a) * d, pagoda.z + Math.sin(a) * d, 'by the pagoda', 2.5); }
    for (let k = 0; k < 4; k++) { const a = rng.range(0, TAU); put('sakeBarrel', pagoda.x + Math.cos(a) * 13, pagoda.z + Math.sin(a) * 13, 0, { r: 0.35, maxSlope: 0.9 }); }
    animalHerd('person', pagoda.x, pagoda.z + 14, 6, 3, { look: 'villager', name: 'Photographer' });
  }

  // ---------- the village: every house with its own clutter (drums and barrels always)
  for (const h of houses) {
    const y = h.yaw, hx = h.w / 2, hz = h.d / 2;
    const spots = [[hx + 1.8, hz - 0.5], [hx + 1.8, -hz + 1], [-hx - 1.8, hz - 0.5], [-hx - 1.8, -hz + 1], [0, -hz - 2.2], [hx - 1, hz + 3.2], [-hx + 1, hz + 3.2], [hx + 3.5, 0], [-hx - 3.5, 0]];
    for (let i = spots.length - 1; i > 0; i--) { const j = rng.int(0, i); const t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
    const kinds = ['sakeBarrel', 'redDrum', rng.chance(0.5) ? 'vendingMachine' : 'oilDrum', rng.chance(0.4) ? 'keiTruck' : 'kakiCrate', 'paperLantern', rng.chance(0.5) ? 'koiPole' : 'wheelieBin', 'gasBottle', 'riceStook'];
    let n = 0;
    for (const [lx, lz] of spots) {
      if (n >= kinds.length) break;
      const type = kinds[n], p = local(h.x, h.z, y, lx, lz);
      const r = type === 'keiTruck' ? 2 : type === 'vendingMachine' ? 0.7 : 0.4;
      if (put(type, p.x, p.z, y + (type === 'keiTruck' ? Math.PI / 2 : 0), { r })) {
        n++;
        if (type === 'redDrum' || type === 'sakeBarrel') for (let k = 0; k < rng.int(1, 3); k++) { const q = local(h.x, h.z, y, lx + rng.range(-1.2, 1.2), lz + rng.range(-1.2, 1.2)); put(type, q.x, q.z, 0, { r: 0.35 }); }
      }
    }
    if (rng.chance(0.5)) animalHerd('person', h.x, h.z, h.w, 1, { look: 'villager', name: 'Villager' });
    if (rng.chance(0.35)) animalHerd('chicken', h.x, h.z, h.w, rng.int(3, 6));
    if (rng.chance(0.25)) animalHerd('dog', h.x, h.z, h.w, 1, { look: 'shiba', name: 'Shiba' });
  }
  // vending machines, kei trucks and Jizo along the roads (the valley road, the lakeside road, the hairpins)
  for (const rd of P.roads.filter((r) => /valley|lakeside|hairpin/i.test(r.name))) {
    for (let k = 0; k < 14; k++) {
      const i = rng.int(1, rd.pts.length - 1), a = rd.pts[i - 1], b = rd.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const side = rng.chance(0.5) ? 1 : -1, nx = -(b.z - a.z) / L * side, nz = (b.x - a.x) / L * side;
      const type = rng.pick(['vendingMachine', 'keiTruck', 'sakeBarrel', 'redDrum', 'jizo', 'roadCone']);
      const off = rd.hw + (type === 'keiTruck' ? 2.4 : 1.4);
      put(type, b.x + nx * off, b.z + nz * off, Math.atan2(-nx, -nz), { r: type === 'keiTruck' ? 2 : 0.6 });
    }
  }
  // ---------- the lake shore: boats pulled up, fishermen, the swan pedal boats' kiosk drums
  for (let t = 0, n = 0; t < 1500 && n < 40; t++) {
    const x = rng.range(-950, 950), z = rng.range(-800, -650);
    if (groundId(x, z) !== 'sand') continue;
    const type = rng.pick(['kayak', 'dinghy', 'chillyBin', 'redDrum', 'oilDrum', 'beachUmbrella']);
    if (put(type, x, z, rng.range(0, TAU), { r: type === 'dinghy' || type === 'kayak' ? 1.6 : 0.5 })) n++;
  }
  for (let t = 0, n = 0; t < 600 && n < 6; t++) {
    const x = rng.range(-900, 900), z = rng.range(-780, -680);
    if (groundId(x, z) === 'sand' && animalHerd('person', x, z, 4, 1, { look: 'farmerJp', name: 'Fisherman' })) n++;
  }

  // ---------- the paddies: drying racks and sheaves beside them, herons in them
  let racks = 0, sheaves = 0, herons = 0;
  for (let t = 0; t < 6000 && (racks < 40 || sheaves < 90); t++) {
    const x = rng.range(-900, 900), z = rng.range(-660, -560);
    if (groundId(x, z) !== 'pasture' || slope(x, z) > 0.2) continue;
    if (racks < 40 && rng.chance(0.4)) { if (put('hasaRack', x, z, rng.chance(0.5) ? 0 : Math.PI / 2, { r: 2.6, maxSlope: 0.2 })) racks++; continue; }
    if (put('riceStook', x, z, rng.range(0, TAU), { r: 0.32, maxSlope: 0.25 })) sheaves++;
  }
  for (let t = 0; t < 4000 && herons < 16; t++) {
    const x = rng.range(-900, 900), z = rng.range(-680, -560);
    if (groundId(x, z) !== 'paddy') continue;
    if (!P._inClear(x, z, 2) && !P._inLaneStart(x, z, 2)) {
      P.animals.add('duck', x, z, rng.range(-Math.PI, Math.PI), { x, z, r: 16 }, undefined,
        { look: 'heron', name: 'Grey heron', award: { key: 'heron', pts: 130, hit: 'Startled a heron!', line: 'Herons startled', group: 'animal' }, roast: 'Singed a heron!' });
      herons++;
    }
  }

  // ---------- tea: rows of clipped bushes round the hills, along the contours (pickers and their crates between)
  const contour = (x, z) => {
    const gx = T.heightAt(x + 2, z) - T.heightAt(x - 2, z), gz = T.heightAt(x, z + 2) - T.heightAt(x, z - 2), l = Math.hypot(gx, gz) || 1;
    return [-gz / l, gx / l];
  };
  let tea = 0;
  for (let t = 0; t < 900 && tea < 1500; t++) {
    const x = rng.range(-950, 950), z = rng.range(-270, 160);
    if (at(A.tea, x, z) < 0.7 || groundId(x, z) !== 'pasture' || slope(x, z) > 0.45) continue;
    // a field: 6 rows 3.2 m apart, each followed along its contour for up to 30 m
    for (let r = 0; r < 6; r++) {
      let [cx, cz] = contour(x, z);
      let px = x - cz * r * 3.2, pz = z + cx * r * 3.2;
      for (let s = 0; s < 22 && tea < 1500; s++) {
        if (at(A.tea, px, pz) < 0.6 || groundId(px, pz) !== 'pasture') break;
        if (tree('tea', px, pz, 'tea field', 0.7, 0.5)) tea++;
        [cx, cz] = contour(px, pz);
        px += cx * 1.45; pz += cz * 1.45;
      }
    }
    if (rng.chance(0.3)) animalHerd('person', x, z, 10, 1, { look: 'farmerJp', name: 'Tea picker' });
    if (rng.chance(0.4)) put('kakiCrate', x + rng.range(-6, 6), z + rng.range(-6, 6), rng.range(0, TAU), { r: 0.35 });
  }

  // ---------- trees: bamboo groves, maples by the roads and houses, then the pine forest over the lava and the woods
  for (const g of all('bamboo')) {
    let n = 0;
    for (let t = 0; t < 600 && n < 75; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * g.r;
      if (tree('bamboo', g.x + Math.cos(a) * d, g.z + Math.sin(a) * d, 'bamboo grove', 1.6, 1.2)) n++;
    }
  }
  for (const r of P.roads) {
    if (/yoshida/i.test(r.name)) continue;
    for (let i = 4; i < r.pts.length; i += 9) {
      const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, side = rng.chance(0.5) ? 1 : -1;
      const off = r.hw + rng.range(3, 7);
      const x = b.x - (b.z - a.z) / L * off * side, z = b.z + (b.x - a.x) / L * off * side;
      if (groundId(x, z) === 'ash' || groundId(x, z) === 'shell') continue;
      tree(rng.chance(0.6) ? 'momiji' : 'blackPine', x, z, 'roadside', 2.5);
    }
  }
  for (const h of houses) for (let k = 0; k < 2; k++) { const a = rng.range(0, TAU), d = rng.range(h.w * 0.8, h.w * 1.4); tree(rng.chance(0.6) ? 'momiji' : 'kaki', h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, 'garden', 2.5); }
  // the forest (Aokigahara's kind: pines and cedars standing thick over the old lava, thinning out up toward the ash)
  const cand = [];
  for (let x = -1000; x <= 1000; x += 12) for (let z = -1000; z <= 1000; z += 12) {
    const px = x + rng.range(-5, 5), pz = z + rng.range(-5, 5), h = T.heightAt(px, pz), g = groundId(px, pz);
    if (h < 9 || !(g === 'longGrass' || g === 'rock' && at(A.lava, px, pz) > 0.4) || slope(px, pz) > 0.5 || Math.max(Math.abs(px), Math.abs(pz)) > 960) continue;   // (not up a cliff, nor against the edge wall)
    const onLava = pz > 120 && pz < 420;
    cand.push(px, pz, rng.next() * (onLava ? 0.25 : 0.6) + (g === 'rock' ? 0.2 : 0));
  }
  const order = [];
  for (let k = 0; k < cand.length; k += 3) order.push(k);
  order.sort((a, b) => cand[a + 2] - cand[b + 2]);
  let nf = 0;
  const FOREST = 2300;
  for (const k of order) {
    if (nf >= FOREST) break;
    const x = cand[k], z = cand[k + 1];
    const sp = T.heightAt(x, z) > 150 ? (rng.chance(0.75) ? 'blackPine' : 'sugi') : rng.chance(0.08) ? 'momiji' : rng.chance(0.45) ? 'blackPine' : 'sugi';
    if (tree(sp, x, z, sp === 'sugi' ? 'cedar forest' : 'pine forest', 3, 1.4)) nf++;
  }
  // a few undergrowth bushes along the forest edge (rhododendron stands in for azalea)
  for (let t = 0, n = 0; t < 1500 && n < 120; t++) {
    const x = rng.range(-900, 900), z = rng.range(-500, 600);
    if (groundId(x, z) === 'longGrass' && slope(x, z) < 1.0 && tree('rhododendron', x, z, 'edge of the woods', 2)) n++;
  }

  // ---------- animals: macaque troops at the forest's edge, sika deer in the woods, crows on the ash
  const MAC = { look: 'macaque', name: 'Japanese macaque', award: { key: 'macaque', pts: 220, hit: 'Monkey bowled!', line: 'Macaques bowled', group: 'animal' },
    pop: { key: 'macaquePop', pts: 380, hit: 'Monkey business!', line: 'Macaques sent flying', group: 'animal' }, roast: 'Singed a monkey!' };
  const DEER = { look: 'sika', name: 'Sika deer', award: { key: 'sika', pts: 200, hit: 'Bowled a deer!', line: 'Deer bowled', group: 'animal' },
    pop: { key: 'sikaPop', pts: 360, hit: 'Oh deer!', line: 'Deer sent flying', group: 'animal' }, roast: 'Venison!' };
  for (let t = 0, troops = 0; t < 800 && troops < 6; t++) {
    const x = rng.range(-900, 900), z = rng.range(-300, 500);
    if (groundId(x, z) !== 'longGrass' || slope(x, z) > 0.6) continue;
    if (animalHerd('goat', x, z, 12, rng.int(5, 8), MAC, true) >= 3) troops++;
  }
  for (let t = 0, herds = 0; t < 800 && herds < 6; t++) {
    const x = rng.range(-950, 950), z = rng.range(-300, 700);
    if (groundId(x, z) !== 'longGrass' || slope(x, z) > 0.6) continue;
    if (animalHerd('goat', x, z, 16, rng.int(3, 5), DEER, true) >= 2) herds++;
  }
  for (let t = 0, n = 0; t < 800 && n < 12; t++) {
    const x = rng.range(-950, 0), z = rng.range(450, 950);
    if (groundId(x, z) === 'ash') n += animalHerd('magpie', x, z, 14, 2, CROW);
  }
  // ---------- 1.29: the set pieces, the speed pads, the launchers and what blows up, all over (props/fujiExtras.js)
  fujiSetPieces(P, feats, K, B, fx);
}

// ====================================================================================================== Ghandruk
function layoutGhandruk(P, feats, K, B) {
  const { T, rng, put, local, animalHerd, tree, groundId, slope } = K;
  const tmask = (T.areaData || {}).tmask;
  const tm = (x, z) => {
    if (!tmask) return 0;
    const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : tmask[j * N + i];
  };
  const f = (t) => feats.find((q) => has(q, t));
  const all = (t) => feats.filter((q) => has(q, t));
  const PEOPLE = {
    villager: { look: 'villager', name: 'Villager' },
    trekker: { look: 'trekker', name: 'Trekker', award: { key: 'trekker', pts: 140, hit: 'Bowled a trekker! Namaste', line: 'Trekkers bowled', group: 'animal' } },
    porter: { look: 'porter', name: 'Porter', award: { key: 'porter', pts: 160, hit: 'Sorry, porter-ji!', line: 'Porters bumped', group: 'animal' } },
  };
  const BUFFALO = { look: 'buffalo', name: 'Water buffalo', award: { key: 'buffalo', pts: 260, hit: 'Bumped a buffalo!', line: 'Buffalo bumped', group: 'animal' },
    pop: { key: 'buffaloPop', pts: 600, hit: 'Buffalo exploded!!', line: 'Buffalo exploded', group: 'animal' }, roast: 'Buffalo momo!' };
  const YAK = { look: 'yak', name: 'Yak', award: { key: 'yak', pts: 280, hit: 'Bowled a yak!', line: 'Yaks bowled', group: 'animal' },
    pop: { key: 'yakPop', pts: 620, hit: 'Yak exploded!!', line: 'Yaks exploded', group: 'animal' }, roast: 'Yak steak!' };
  const MULE = { look: 'mule', name: 'Pack mule', award: { key: 'mule', pts: 200, hit: 'Bumped a mule!', line: 'Mules bumped', group: 'animal' },
    pop: { key: 'mulePop', pts: 380, hit: 'Mule sent flying!', line: 'Mules sent flying', group: 'animal' }, roast: 'Singed a mule!' };

  // ---------- buildings
  const gompa = f('gompa'), stupa = f('stupa'), bridge = f('suspensionBridge'), village = f('village');
  if (gompa) B.gompa(gompa.x, gompa.z, gompa.yaw || 0, gompa.w || 16, gompa.d || 12);
  if (stupa) B.stupa(stupa.x, stupa.z, 0, 1);
  if (bridge) B.suspensionBridge(bridge.x0, bridge.z0, bridge.y0, bridge.x1, bridge.z1, bridge.y1);
  const houses = village ? village.houses || [] : [];
  for (const h of houses) {
    if (h.kind === 'tin') B.tinShed(h.x, h.z, h.yaw, h.w, h.d);
    else B.stoneHouse(h.x, h.z, h.yaw, h.w, h.d, h.kind === 'lodge');
  }
  for (const w of all('maniWall')) { const pts = featurePoints(w); if (pts && pts.length > 1) B.maniWall(pts); }
  // prayer flags (no collider: the tyre goes through them; they are drawn with the other fixed extras)
  const fl = f('prayerFlags');
  for (const l of fl ? fl.lines || [] : []) B.flagLine(P.extras.fixed, l.a, l.b, mat, THREE);
  // ---------- walls across the runs, before anything else is set down: dry stone walls along the terrace lips and field
  // walls down the sides of the fields (the village keeps its goats and buffalo out of the millet). They smash: stuffAreas.js
  contourFences(P, K, { kinds: [{ wall: 'dryStoneWall', name: 'Dry stone wall' }], gap: [120, 150], half: 90, side: [35, 55], sideKind: { wall: 'fieldWall', name: 'Field wall' },
    stop: new Set(['water', 'scrub', 'sand', 'shell']) });
  // ---------- on the runs, between the walls: a set piece every 45-70 m (runPieces). Only things a tyre goes through or
  // knocks flying (pumpkins burst at a touch; baskets, packs and drums are light): a prayer wheel or a millet stack stood
  // across the line stopped a car tyre dead, measured on Kumano's equivalents.
  runPieces(P, K, [
    // pumpkins left out on the terrace edge
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'pumpkin', x, z, ax, az, 7, 1.8); rowAcross(K, 'pumpkin', x + fx * 2.5, z + fz * 2.5, ax, az, 6, 1.8); },
    // porters resting: their doko and the trekkers' packs
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'doko', x, z, ax, az, 5, 2.2, { r: 0.4 }); rowAcross(K, 'trekkerPack', x + fx * 3, z + fz * 3, ax, az, 4, 2.4, { r: 0.3 }); },
    // the water drums carried up for the lodge
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'waterDrum', x, z, ax, az, 6, 2.0, { r: 0.3 }); rowAcross(K, 'pumpkin', x + fx * 3, z + fz * 3, ax, az, 4, 2.4); },
    // the kitchen's gas, waiting to be carried up, with the baskets it came in
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'gasCylinder', x, z, ax, az, 2, 3.0, { r: 0.2 }); rowAcross(K, 'doko', x - fx * 3, z - fz * 3, ax, az, 5, 2.2, { r: 0.4 }); },
  ]);

  // ---------- the gompa: a row of prayer wheels along its front, butter-lamp drums, monks' doko
  if (gompa) {
    const y = gompa.yaw || 0, hz = (gompa.d || 12) / 2;
    for (let k = 0; k < 12; k++) { const p = local(gompa.x, gompa.z, y, -5.5 + k, hz + 2.2); put('prayerWheel', p.x, p.z, 0, { r: 0.3, force: true }); }
    for (const [lx, lz, t] of [[9.5, 2, 'waterDrum'], [9.5, 3, 'waterDrum'], [-9.5, 2, 'doko'], [-9.5, -2, 'gasCylinder'], [10, -3, 'redDrum'], [10.8, -3.4, 'redDrum']]) {
      const p = local(gompa.x, gompa.z, y, lx, lz); put(t, p.x, p.z, 0, { r: 0.4 });
    }
    animalHerd('person', gompa.x, gompa.z + hz + 8, 6, 2, { look: 'porter', name: 'Monk' });
  }
  // the stupa: prayer wheels round its base, butter-lamp drums, trekkers taking photos
  if (stupa) {
    for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; put('prayerWheel', stupa.x + Math.cos(a) * 6.6, stupa.z + Math.sin(a) * 6.6, 0, { r: 0.3, force: true }); }
    animalHerd('person', stupa.x, stupa.z, 14, 3, PEOPLE.trekker);
  }

  // ---------- the village: blue water drums (the barrels of the hills), doko, gas, millet stacks, packs at the lodges
  for (const h of houses) {
    const y = h.yaw, hx = h.w / 2, hz = h.d / 2;
    const spots = [[hx + 1.6, hz - 0.5], [hx + 1.6, -hz + 0.8], [-hx - 1.6, hz - 0.5], [-hx - 1.6, -hz + 0.8], [0, -hz - 2], [hx - 1, hz + 2.6], [-hx + 1, hz + 2.6], [hx + 3.2, 0], [-hx - 3.2, 0]];
    for (let i = spots.length - 1; i > 0; i--) { const j = rng.int(0, i); const t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
    const kinds = h.kind === 'lodge'
      ? ['trekkerPack', 'trekkerPack', 'waterDrum', 'gasCylinder', 'redDrum', 'doko', 'oilDrum']
      : h.kind === 'tin' ? ['waterDrum', 'oilDrum', 'gasCylinder', 'redDrum'] : ['waterDrum', 'doko', 'milletStack', 'redDrum', 'gasCylinder', 'pumpkin'];
    let n = 0;
    for (const [lx, lz] of spots) {
      if (n >= kinds.length) break;
      const type = kinds[n], p = local(h.x, h.z, y, lx, lz);
      if (put(type, p.x, p.z, y, { r: type === 'milletStack' ? 1.0 : 0.35 })) {
        n++;
        if (type === 'waterDrum' || type === 'redDrum') for (let k = 0; k < rng.int(1, 3); k++) { const q = local(h.x, h.z, y, lx + rng.range(-1, 1), lz + rng.range(-1, 1)); put(type, q.x, q.z, 0, { r: 0.3 }); }
      }
    }
    if (h.kind === 'lodge') animalHerd('person', h.x, h.z, h.w, rng.int(1, 3), PEOPLE.trekker);
    else if (rng.chance(0.5)) animalHerd('person', h.x, h.z, h.w, 1, PEOPLE.villager);
    if (rng.chance(0.4)) animalHerd('chicken', h.x, h.z, h.w, rng.int(3, 6));
    if (rng.chance(0.25)) animalHerd('goat', h.x, h.z, h.w + 4, rng.int(2, 3));
    if (rng.chance(0.2)) animalHerd('dog', h.x, h.z, h.w, 1, { name: 'Village dog' });
    if (rng.chance(0.3)) animalHerd('cow', h.x, h.z, h.w + 6, 1, BUFFALO);
  }
  // the trails: porters and mules on them, trekkers resting beside them with their packs
  for (const r of P.roads) {
    for (let k = 0; k < Math.min(10, r.pts.length / 20); k++) {
      const p = r.pts[rng.int(0, r.pts.length - 1)];
      const who = rng.pick(['porter', 'porter', 'trekker', 'mule']);
      if (who === 'mule') animalHerd('alpaca', p.x, p.z, 6, rng.int(2, 4), MULE);
      else animalHerd('person', p.x, p.z, 6, 1, PEOPLE[who]);
      if (rng.chance(0.4)) put(rng.pick(['trekkerPack', 'doko', 'waterDrum']), p.x + rng.range(-8, 8), p.z + rng.range(-8, 8), rng.range(0, TAU), { r: 0.4 });
    }
  }

  // ---------- the terraces: millet stacks on the treads, doko left at the end of a row, buffalo grazing the stubble
  let stacks = 0, dk = 0, people = 0;
  for (let t = 0; t < 7000 && stacks < 110; t++) {
    const x = rng.range(-900, 900), z = rng.range(-700, 600);
    if (tm(x, z) < 0.8 || groundId(x, z) !== 'pasture') continue;
    if (Math.abs(T.heightAt(x + 1.2, z) - T.heightAt(x - 1.2, z)) > 0.5 || Math.abs(T.heightAt(x, z + 1.2) - T.heightAt(x, z - 1.2)) > 0.5) continue;
    if (put('milletStack', x, z, rng.range(0, TAU), { r: 1.0, maxSlope: 0.3 })) {
      stacks++;
      if (dk < 60 && rng.chance(0.5) && put('doko', x + rng.range(-3, 3), z + rng.range(-3, 3), 0, { r: 0.4, maxSlope: 0.35 })) dk++;
      if (people < 12 && rng.chance(0.1)) people += animalHerd('person', x, z, 6, 1, PEOPLE.villager);
      if (rng.chance(0.05)) animalHerd('cow', x, z, 20, rng.int(2, 3), BUFFALO, false);
    }
  }
  // yaks up on the ridge, goats on the steep grass
  for (let t = 0, herds = 0; t < 500 && herds < 4; t++) {
    const x = rng.range(-900, 900), z = rng.range(650, 980);
    if (T.heightAt(x, z) < 380 || slope(x, z) > 0.6) continue;
    if (animalHerd('cow', x, z, 22, rng.int(3, 6), YAK, true) >= 2) herds++;
  }
  for (let t = 0, herds = 0; t < 500 && herds < 6; t++) {
    const x = rng.range(-950, 950), z = rng.range(-650, 900), s = slope(x, z);
    if (s < 0.35 || s > 0.8 || groundId(x, z) !== 'longGrass') continue;
    if (animalHerd('goat', x, z, 14, rng.int(3, 5), {}, true) >= 2) herds++;
  }
  animalHerd('magpie', 0, 200, 300, 10, { look: 'crow', name: 'House crow', award: { key: 'crow', pts: 150, hit: 'Got the crow!', line: 'Crows got', group: 'animal' }, roast: 'Toasted a crow!' });

  // ---------- trees: the forest patches the hill reports, then a sprinkle over the open grass
  const SP = { rhododendron: 'rhododendron', pine: 'deodar', alder: 'alder', bamboo: 'bamboo' };
  const patches = all('forest');
  let area = 0;
  for (const p of patches) area += p.r * p.r;
  const BUDGET = 2100;
  for (const p of patches) {
    const sp = SP[p.species] || 'alder', n = Math.round(BUDGET * (p.r * p.r) / Math.max(1, area));
    const gap = sp === 'bamboo' ? 1.6 : 2.8;
    for (let t = 0, made = 0; t < n * 4 && made < n; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * p.r;
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      // (a few of another kind among them)
      const kind = sp === 'rhododendron' && rng.chance(0.2) ? 'deodar' : sp === 'deodar' && rng.chance(0.15) ? 'rhododendron' : sp;
      if (tree(kind, x, z, p.name ? p.name.toLowerCase() : 'forest', gap, 1.3)) made++;
    }
  }
  for (let t = 0, n = 0; t < 3000 && n < 260; t++) {
    const x = rng.range(-950, 950), z = rng.range(-950, 950);
    if (groundId(x, z) !== 'longGrass' || tm(x, z) > 0.2) continue;
    const hh = T.heightAt(x, z);
    if (tree(hh > 300 ? 'rhododendron' : hh > 120 ? (rng.chance(0.5) ? 'alder' : 'deodar') : 'bamboo', x, z, 'hillside', 3, 1.2)) n++;
  }
  for (const h of houses) if (rng.chance(0.4)) { const a = rng.range(0, TAU), d = rng.range(h.w, h.w * 1.6); tree(rng.chance(0.5) ? 'bamboo' : 'alder', h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, 'garden', 2.5); }

  // ---------- last: every 100 m square of land gets at least two things that blow up and eight things in all (CLAUDE.md
  // 22b and 22c, checked per square: the gorge, the river shingle and the high scrub too). By the ground: drums of fuel and
  // gas cylinders wherever porters and lodges would leave them, fireworks for the festival on the grass, doko and water drums.
  const bangs = new Map(), any = new Map(), key = (x, z) => Math.floor((x + 1000) / 100) * 100 + Math.floor((z + 1000) / 100);
  for (const o of P.stuff.list) {
    any.set(key(o.x0, o.z0), (any.get(key(o.x0, o.z0)) || 0) + 1);
    if (o.T.boom || o.T.rocket) bangs.set(key(o.x0, o.z0), (bangs.get(key(o.x0, o.z0)) || 0) + 1);
  }
  const BANG_BY = { rock: ['redDrum', 'gasCylinder'], scrub: ['redDrum', 'gasCylinder'], shell: ['redDrum', 'gasCylinder'], sand: ['redDrum', 'gasCylinder'],
    longGrass: ['redDrum', 'gasCylinder', 'fireworks'], pasture: ['redDrum', 'gasCylinder', 'fireworks'], gravelRoad: ['redDrum'] };
  const EVERY_BY = {};
  for (const g of Object.keys(BANG_BY)) EVERY_BY[g] = [...BANG_BY[g], 'waterDrum', 'oilDrum', 'doko', ...(g === 'pasture' ? ['pumpkin', 'milletStack'] : g === 'gravelRoad' ? [] : ['trekkerPack'])];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) {
    const x0 = -1000 + i * 100, z0 = -1000 + j * 100, k = i * 100 + j;
    for (const [m, BY, want] of [[bangs, BANG_BY, 2], [any, EVERY_BY, 8]]) {
      for (let t = 0; t < 160 && (m.get(k) || 0) < want; t++) {
        const x = x0 + 4 + rng.next() * 92, z = z0 + 4 + rng.next() * 92;
        if (T.heightAt(x, z) < 0.6) continue;
        const menu = BY[groundId(x, z)];
        if (!menu || !menu.length) continue;
        if (put(rng.pick(menu), x, z, rng.range(0, TAU), { r: 0.6, maxSlope: 1.2 })) { m.set(k, (m.get(k) || 0) + 1); if (m !== any) any.set(k, (any.get(k) || 0) + 1); }
      }
    }
  }
}

const LAYOUTS = { kumano: layoutKumano, ghandruk: layoutGhandruk };

// ====================================================================================================== roaming stuff
/**
 * The loose stuff dealt out each roll, per place (roam.js reads P.roamKit; Awhitu's is roam.js's own).
 * pool: how many of each are dealt down the lines; scenes: the little groups over the rest of the map (FILL_SCENES's
 * form); fill: the stock for those groups; cluster: the chance the next one of a kind goes beside the last.
 * The drums that go bang are in every place.
 */
function fillStock(scenes, cells = 2600) {
  let W = 0;
  for (const s of scenes) W += s[0];
  const out = {};
  for (const s of scenes) for (let e = 1; e < s.length; e++) {
    const [type, lo, hi] = s[e];
    out[type] = (out[type] || 0) + Math.ceil(cells * (s[0] / W) * ((lo + hi) / 2) * 1.15);
  }
  return out;
}

const KUMANO_SCENES = [
  [5, ['redDrum', 2, 4], ['gasBottle', 0, 1]],
  [5, ['sakeBarrel', 2, 4]],
  [3, ['oilDrum', 2, 3], ['redDrum', 0, 1]],
  [4, ['riceStook', 3, 6]],
  [2, ['hasaRack', 1, 1], ['riceStook', 1, 3]],
  [3, ['kakiCrate', 2, 4]],
  [2, ['keiTruck', 1, 1], ['kakiCrate', 0, 2], ['oldTyre', 0, 2]],
  [2, ['vendingMachine', 1, 1], ['wheelieBin', 0, 1]],
  [2, ['jizo', 1, 3], ['paperLantern', 0, 2]],
  [2, ['stoneLantern', 1, 2]],
  [2, ['roadCone', 3, 5]],
  [2, ['fireworks', 1, 2], ['redDrum', 1, 2]],
  [2, ['oldTyre', 2, 4], ['oilDrum', 0, 1]],
  [1, ['taiko', 1, 1]],
];

const GHANDRUK_SCENES = [
  [6, ['waterDrum', 2, 4], ['redDrum', 0, 1]],
  [5, ['redDrum', 2, 4], ['gasCylinder', 0, 1]],
  [3, ['oilDrum', 2, 3], ['waterDrum', 0, 1]],
  [4, ['milletStack', 1, 2], ['doko', 0, 2]],
  [3, ['doko', 2, 3], ['pumpkin', 0, 2]],
  [2, ['trekkerPack', 1, 3], ['waterDrum', 0, 1]],
  [2, ['gasCylinder', 1, 2], ['gasBottle', 0, 1]],
  [2, ['pumpkin', 2, 4]],
  [2, ['oldTyre', 2, 4], ['oilDrum', 0, 1]],
  [2, ['fireworks', 1, 2], ['redDrum', 1, 2]],
  [1, ['prayerWheel', 1, 2]],
];

export const ROAM_KITS = {
  kumano: {
    pool: { redDrum: 80, sakeBarrel: 44, oilDrum: 26, gasBottle: 18, fireworks: 14, burningDrum: 12, riceStook: 30, kakiCrate: 24, paperLantern: 14, roadCone: 24, jizo: 8, taiko: 4, stoneLantern: 6, scarecrow: 6, pumpkin: 16 },
    scenes: KUMANO_SCENES,
    fill: fillStock(KUMANO_SCENES),
    cluster: { redDrum: 0.62, sakeBarrel: 0.6, oilDrum: 0.5, riceStook: 0.75, kakiCrate: 0.6, roadCone: 0.78, gasBottle: 0.3, jizo: 0.6, paperLantern: 0.5, pumpkin: 0.7 },
  },
  ghandruk: {
    pool: { redDrum: 80, waterDrum: 50, oilDrum: 26, gasCylinder: 20, gasBottle: 10, fireworks: 12, burningDrum: 12, doko: 30, milletStack: 16, trekkerPack: 20, pumpkin: 24, roadCone: 10 },
    scenes: GHANDRUK_SCENES,
    fill: fillStock(GHANDRUK_SCENES),
    cluster: { redDrum: 0.62, waterDrum: 0.65, oilDrum: 0.5, doko: 0.6, pumpkin: 0.7, trekkerPack: 0.6, gasCylinder: 0.3, roadCone: 0.78 },
  },
};

