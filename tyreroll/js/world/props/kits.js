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
import { FenceSystem } from './fences.js';
import { STUFF } from './stuffData.js';
import { AnimalSystem } from './animals.js';
import { LooseSystem } from './loose.js';
import { StaticBuilder } from './scenery.js';
import { TreeSystem } from './flora.js';
import { Buildings } from './buildings.js';
import { N, CELL, X0 } from '../terrain/areaKit.js';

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
  P.kitMeshes = [];                 // (meshes of its own a layout adds, besides the static one: props.js puts them in)
  lay(P, feats, K, B);
  // the fence lines and walls were added along the way; nothing crosses a road, a building or a clear zone
  const blocked = (x, z) => P._inWater(x, z, 0.4) || P._inClear(x, z, 0.5) || P._inLaneStart(x, z, 0) || P._inBuilding(x, z, 0) || P._roadClear(x, z) < 0.6;
  P.fences.build(blocked, 2800, []);
  buildWalls(P, blocked);
  P._postGrid = null;
  P.trees.build();
  P.loose = new LooseSystem(P);
  P.loose.build();
  P.staticMesh = sb.build();
  P.animals.build();
}

// ====================================================================================================== Kumano
function layoutKumano(P, feats, K, B) {
  const { T, rng, put, local, animalHerd, tree, groundId, slope } = K;
  const A = T.areaData || {};
  const tmask = A.tmask;
  const tm = (x, z) => {
    if (!tmask) return 0;
    const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : tmask[j * N + i];
  };
  const f = (t) => feats.find((q) => has(q, t));
  const all = (t) => feats.filter((q) => has(q, t));

  // ---------- buildings first (their footprints keep everything else off them)
  const shrine = f('shrineSite'), pagoda = f('pagodaSite'), farm = f('farmhouseSite'), village = f('village');
  if (shrine) B.shrine(shrine.x, shrine.z, shrine.yaw || 0);
  if (pagoda) B.pagoda(pagoda.x, pagoda.z, pagoda.yaw || 0, 5);
  if (farm) B.thatchHouse(farm.x, farm.z, farm.yaw || 0, farm.w || 14, farm.d || 10);
  // the expressway: its tunnels, the toll plaza and the guard rail along the cliff (props/highway.js)
  const lampMesh = layoutHighway(P, f('highway'), K, B.sb);
  if (lampMesh) P.kitMeshes.push(lampMesh);
  const houses = village ? village.houses || [] : [];
  for (const h of houses) (h.kind === 'thatch' ? B.thatchHouse : B.tileHouse).call(B, h.x, h.z, h.yaw, h.w, h.d);
  // the torii down the shrine path (the posts either side of it, the beams across)
  const row = f('toriiRow');
  for (const g of row ? row.gates : []) {
    const dx = -Math.sin(g.yaw), dz = -Math.cos(g.yaw);
    B.torii(g.x, g.z, Math.atan2(-dz, dx), 5.6, 5.0);
    P.footprints.push({ x: g.x, z: g.z, r: 1.2 });
  }
  // the red footbridge over the river, bank to bank
  const br = f('bridge');
  if (br) {
    let a = 10, b = 10;
    while (a < 60 && T.heightAt(br.x, br.z - a) < 0.8) a += 2;
    while (b < 60 && T.heightAt(br.x, br.z + b) < 0.8) b += 2;
    B.footbridge(br.x, br.z - a - 1, br.x, br.z + b + 1);
  }
  // ---------- walls across the runs, before anything else is set down: dry-laid stone walls (ishigaki) along the field
  // and terrace edges, and bamboo fences (yotsume-gaki) down the sides of the fields. They smash: stuffAreas.js
  contourFences(P, K, { kinds: [{ wall: 'stoneWall', name: 'Stone wall' }], gap: [120, 150], half: 90, side: [35, 55], sideKind: { wall: 'bambooFence', name: 'Bamboo fence' },
    stop: new Set(['water', 'paddy', 'scrub', 'sand', 'shell']) });
  // ---------- on the runs, between the walls: a harvest set piece every 45-70 m (runPieces). Only things a tyre goes
  // through or knocks flying (pumpkins and melons burst at a touch; sheaves, crates and scarecrows are light): a rice rack,
  // a lantern pole or a sake barrel stood across the line stopped a car tyre dead, measured.
  runPieces(P, K, [
    // kabocha laid out to ripen
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'pumpkin', x, z, ax, az, 7, 1.8); rowAcross(K, 'pumpkin', x + fx * 2.5, z + fz * 2.5, ax, az, 6, 1.8); },
    // sheaves stood up to dry, in two staggered rows
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'riceStook', x, z, ax, az, 6, 2.2, { r: 0.32 }); rowAcross(K, 'riceStook', x + fx * 3, z + fz * 3, ax, az, 5, 2.2, { r: 0.32 }); },
    // persimmon crates off the trees
    (x, z, ax, az, fx, fz) => { rowAcross(K, 'kakiCrate', x, z, ax, az, 6, 2.0, { r: 0.31 }); rowAcross(K, 'pumpkin', x + fx * 3, z + fz * 3, ax, az, 4, 2.4); },
    // a scarecrow minding the melons
    (x, z, ax, az, fx, fz) => { put('scarecrow', x, z, Math.atan2(-az, ax), { r: 0.6 }); rowAcross(K, 'watermelon', x - fx * 3, z - fz * 3, ax, az, 7, 1.7); },
  ]);

  // ---------- the shrine: lanterns, the sake barrels offered there, a row of Jizo, the drum
  if (shrine) {
    const y = shrine.yaw || 0;
    for (const s of [-1, 1]) for (const lz of [9, 14]) { const p = local(shrine.x, shrine.z, y, s * 3.6, lz); put('stoneLantern', p.x, p.z, y, { r: 0.5 }); }
    // the barrels: a wall of them two high beside the hall
    for (let i = 0; i < 6; i++) {
      const p = local(shrine.x, shrine.z, y, 8.5, -3 + i * 0.7), g = T.heightAt(p.x, p.z);
      const o = put('sakeBarrel', p.x, p.z, y, { r: 0.3 });
      if (o) put('sakeBarrel', p.x, p.z, y, { y: g + 0.64, force: true });
    }
    for (let i = 0; i < 6; i++) { const p = local(shrine.x, shrine.z, y, -8 - (i % 2) * 0.1, -2.5 + i * 0.6); put('jizo', p.x, p.z, y + Math.PI / 2, { r: 0.25 }); }
    const d = local(shrine.x, shrine.z, y, 6, 7); put('taiko', d.x, d.z, y, { r: 0.6 });
    for (let k = 0; k < 2; k++) { const p = local(shrine.x, shrine.z, y, -6 + k * 12, 18); put('koiPole', p.x, p.z, 0, { r: 0.3 }); }
    animalHerd('person', shrine.x, shrine.z + 12, 6, 2, { look: 'villager', name: 'Shrine visitor' });
  }
  // lanterns down the shrine path, on alternate sides, and a stone pair at every other torii
  const path = P.roads.find((r) => /shrine/i.test(r.name));
  if (path) {
    let s = 0, side = 1;
    for (let i = 1; i < path.pts.length; i++) {
      const a = path.pts[i - 1], b = path.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      s += L;
      if (s < 16) continue;
      s = 0; side = -side;
      const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, off = path.hw + 1.3;
      put(i % 3 ? 'paperLantern' : 'stoneLantern', b.x + nx * off * side, b.z + nz * off * side, Math.atan2(-nz, nx), { r: 0.4 });
    }
  }
  for (const [k, g] of (row ? row.gates : []).entries()) {
    if (k % 2) continue;
    const dx = -Math.sin(g.yaw), dz = -Math.cos(g.yaw);
    for (const s of [-1, 1]) put('stoneLantern', g.x + dz * 4.6 * s - dx * 2, g.z - dx * 4.6 * s - dz * 2, g.yaw, { r: 0.45 });
  }

  // ---------- the pagoda: a ring of lanterns and the maples round it
  if (pagoda) {
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; put('stoneLantern', pagoda.x + Math.cos(a) * 10.5, pagoda.z + Math.sin(a) * 10.5, -a, { r: 0.45 }); }
    for (let k = 0; k < 10; k++) { const a = rng.range(0, TAU), d = rng.range(14, 30); tree('momiji', pagoda.x + Math.cos(a) * d, pagoda.z + Math.sin(a) * d, 'by the pagoda', 2.5); }
    for (let k = 0; k < 4; k++) { const a = rng.range(0, TAU); put('sakeBarrel', pagoda.x + Math.cos(a) * 13, pagoda.z + Math.sin(a) * 13, 0, { r: 0.35 }); }
  }

  // ---------- the farmhouse yard and the persimmon orchard
  if (farm) {
    const y = farm.yaw || 0;
    const yard = [[10, 2, 'keiTruck'], [-10, 3, 'hasaRack'], [0, 9, 'sakeBarrel'], [1, 9.8, 'sakeBarrel'], [2, 9, 'sakeBarrel'], [-4, 9, 'kakiCrate'], [-4.8, 9.2, 'kakiCrate'], [-4.4, 9.8, 'kakiCrate'],
      [9, -6, 'oilDrum'], [9.8, -6.4, 'redDrum'], [-9, -6, 'gasBottle'], [6, 10, 'koiPole'], [-11, -2, 'riceStook'], [-12, -3, 'riceStook'], [-11.5, -4, 'riceStook']];
    for (const [lx, lz, type] of yard) { const p = local(farm.x, farm.z, y, lx, lz); put(type, p.x, p.z, y + (type === 'keiTruck' ? 0.3 : 0), { r: type === 'keiTruck' ? 2 : type === 'hasaRack' ? 2.6 : 0.4 }); }
    animalHerd('chicken', farm.x - 6, farm.z + 14, 7, 8);
    animalHerd('dog', farm.x + 8, farm.z + 12, 3, 1, { look: 'shiba', name: 'Shiba' });
    animalHerd('person', farm.x + 4, farm.z + 14, 5, 1, { look: 'farmerJp', name: 'Farmer' });
  }
  for (const o of all('orchard')) {
    // rows of persimmon trees 8.5 m apart, crates between them
    const r = o.r || 80;
    for (let x = o.x - r; x <= o.x + r; x += 8.5) for (let z = o.z - r; z <= o.z + r; z += 8.5) {
      if ((x - o.x) ** 2 + (z - o.z) ** 2 > r * r) continue;
      tree('kaki', x + rng.range(-0.8, 0.8), z + rng.range(-0.8, 0.8), 'orchard', 2.2, 0.7);
    }
    for (let k = 0; k < 26; k++) { const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * r; put('kakiCrate', o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, rng.range(0, TAU), { r: 0.4 }); }
    animalHerd('person', o.x, o.z, r * 0.6, 2, { look: 'farmerJp', name: 'Persimmon picker' });
    animalHerd('magpie', o.x, o.z, r, 5, { look: 'crow', name: 'Crow', award: { key: 'crow', pts: 150, hit: 'Got the crow!', line: 'Crows got', group: 'animal' }, roast: 'Toasted a crow!' });
    // a bamboo fence round it
    const pts = [];
    for (let k = 0; k <= 28; k++) { const a = k / 28 * TAU; pts.push({ x: o.x + Math.cos(a) * (r + 6), z: o.z + Math.sin(a) * (r + 6) }); }
    K.wall(pts, 'bambooFence', 'Bamboo fence');
  }

  // ---------- the village: every house with its own clutter (drums and barrels always)
  for (const h of houses) {
    const y = h.yaw, hx = h.w / 2, hz = h.d / 2;
    const spots = [[hx + 1.8, hz - 0.5], [hx + 1.8, -hz + 1], [-hx - 1.8, hz - 0.5], [-hx - 1.8, -hz + 1], [0, -hz - 2.2], [hx - 1, hz + 3.2], [-hx + 1, hz + 3.2], [hx + 3.5, 0], [-hx - 3.5, 0]];
    for (let i = spots.length - 1; i > 0; i--) { const j = rng.int(0, i); const t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
    const kinds = ['sakeBarrel', 'redDrum', rng.chance(0.5) ? 'vendingMachine' : 'oilDrum', rng.chance(0.4) ? 'keiTruck' : 'kakiCrate', 'paperLantern', rng.chance(0.3) ? 'koiPole' : 'wheelieBin', 'gasBottle', 'riceStook'];
    let n = 0;
    for (const [lx, lz] of spots) {
      if (n >= kinds.length) break;
      const type = kinds[n], p = local(h.x, h.z, y, lx, lz);
      const r = type === 'keiTruck' ? 2 : type === 'vendingMachine' ? 0.7 : 0.4;
      if (put(type, p.x, p.z, y + (type === 'keiTruck' ? Math.PI / 2 : 0), { r })) {
        n++;
        // the drums and barrels come in twos and threes
        if (type === 'redDrum' || type === 'sakeBarrel') for (let k = 0; k < rng.int(1, 3); k++) { const q = local(h.x, h.z, y, lx + rng.range(-1.2, 1.2), lz + rng.range(-1.2, 1.2)); put(type, q.x, q.z, 0, { r: 0.35 }); }
      }
    }
    if (rng.chance(0.5)) animalHerd('person', h.x, h.z, h.w, 1, { look: 'villager', name: 'Villager' });
    if (rng.chance(0.35)) animalHerd('chicken', h.x, h.z, h.w, rng.int(3, 6));
    if (rng.chance(0.25)) animalHerd('dog', h.x, h.z, h.w, 1, { look: 'shiba', name: 'Shiba' });
  }
  // vending machines and kei trucks along the valley road, out of the village too
  const valley = P.roads.find((r) => /valley/i.test(r.name));
  if (valley) {
    for (let k = 0; k < 26; k++) {
      const i = rng.int(1, valley.pts.length - 1), a = valley.pts[i - 1], b = valley.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const side = rng.chance(0.5) ? 1 : -1, nx = -(b.z - a.z) / L * side, nz = (b.x - a.x) / L * side;
      const type = rng.pick(['vendingMachine', 'keiTruck', 'sakeBarrel', 'redDrum', 'jizo', 'roadCone']);
      const off = valley.hw + (type === 'keiTruck' ? 2.4 : 1.4);
      // (the machine's front, local +Z, faces the road)
      put(type, b.x + nx * off, b.z + nz * off, Math.atan2(-nx, -nz), { r: type === 'keiTruck' ? 2 : 0.6 });
    }
  }

  // ---------- the terraces: drying racks along the treads, sheaves, scarecrows, herons in the wet paddies
  const flatAt = (x, z, yaw, hl, hd) => {
    const g = T.heightAt(x, z);
    for (const [lx, lz] of [[hl, hd], [hl, -hd], [-hl, hd], [-hl, -hd]]) { const p = local(x, z, yaw, lx, lz); if (Math.abs(T.heightAt(p.x, p.z) - g) > 0.3) return false; }
    return true;
  };
  const contourYaw = (x, z) => {
    const gx = T.heightAt(x + 2, z) - T.heightAt(x - 2, z), gz = T.heightAt(x, z + 2) - T.heightAt(x, z - 2);
    const cx = -gz, cz = gx;              // along the contour
    return Math.atan2(-cz, cx);           // (THREE yaw with local +X along it)
  };
  let racks = 0, sheaves = 0, crows = 0, herons = 0, farmers = 0, scare = 0;
  for (let t = 0; t < 9000 && (racks < 150 || sheaves < 240); t++) {
    const x = rng.range(-560, 560), z = rng.range(-480, 560);
    if (tm(x, z) < 0.85 || groundId(x, z) !== 'pasture') continue;
    const y = contourYaw(x, z);
    if (racks < 150 && rng.chance(0.45)) {
      if (!flatAt(x, z, y, 2.6, 0.7)) continue;
      if (put('hasaRack', x, z, y, { r: 2.6, maxSlope: 0.25 })) racks++;
      continue;
    }
    // a little row of sheaves standing along the tread
    const n = rng.int(3, 6);
    for (let k = 0; k < n && sheaves < 240; k++) { const p = local(x, z, y, k * 1.1, 0); if (Math.abs(T.heightAt(p.x, p.z) - T.heightAt(x, z)) < 0.25 && put('riceStook', p.x, p.z, rng.range(0, TAU), { r: 0.32, maxSlope: 0.25 })) sheaves++; }
    if (scare < 24 && rng.chance(0.1) && put('scarecrow', x + 3, z, y, { r: 0.6, maxSlope: 0.25 })) scare++;
    if (crows < 14 && rng.chance(0.06)) crows += animalHerd('magpie', x, z, 14, 2, { look: 'crow', name: 'Crow', award: { key: 'crow', pts: 150, hit: 'Got the crow!', line: 'Crows got', group: 'animal' }, roast: 'Toasted a crow!' });
    if (farmers < 10 && rng.chance(0.05)) farmers += animalHerd('person', x, z, 6, 1, { look: 'farmerJp', name: 'Rice farmer' });
  }
  for (let t = 0; t < 4000 && herons < 16; t++) {
    const x = rng.range(-520, 520), z = rng.range(-460, 300);
    if (groundId(x, z) !== 'paddy') continue;
    if (!P._inClear(x, z, 2) && !P._inLaneStart(x, z, 2)) {
      P.animals.add('duck', x, z, rng.range(-Math.PI, Math.PI), { x, z, r: 16 }, undefined,
        { look: 'heron', name: 'Grey heron', award: { key: 'heron', pts: 130, hit: 'Startled a heron!', line: 'Herons startled', group: 'animal' }, roast: 'Singed a heron!' });
      herons++;
    }
  }

  // ---------- trees: bamboo groves, then the cedar forest over everything that is not field, village or river
  for (const g of all('bamboo')) {
    let n = 0;
    for (let t = 0; t < 600 && n < 75; t++) {
      const a = rng.range(0, TAU), d = Math.sqrt(rng.next()) * g.r;
      if (tree('bamboo', g.x + Math.cos(a) * d, g.z + Math.sin(a) * d, 'bamboo grove', 1.6, 1.2)) n++;
    }
  }
  // maples along the roads and by the houses, for the autumn red; black pines on the river banks
  for (const r of P.roads) {
    for (let i = 4; i < r.pts.length; i += 9) {
      const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, side = rng.chance(0.5) ? 1 : -1;
      const off = r.hw + rng.range(3, 7);
      const x = b.x - (b.z - a.z) / L * off * side, z = b.z + (b.x - a.x) / L * off * side;
      if (tm(x, z) > 0.5) continue;
      tree(rng.chance(0.75) ? 'momiji' : 'blackPine', x, z, 'roadside', 2.5);
    }
  }
  for (const h of houses) for (let k = 0; k < 2; k++) { const a = rng.range(0, TAU), d = rng.range(h.w * 0.8, h.w * 1.4); tree(rng.chance(0.6) ? 'momiji' : 'kaki', h.x + Math.cos(a) * d, h.z + Math.sin(a) * d, 'garden', 2.5); }
  const river = feats.find((q) => has(q, 'river'));
  const rpts = river ? featurePoints(river) : null;
  if (rpts) for (let i = 0; i < rpts.length; i += 6) {
    const p = rpts[i], s = rng.chance(0.5) ? 1 : -1, x = p.x + rng.range(-6, 6), z = p.z + s * rng.range(22, 34);
    if (T.heightAt(x, z) > 1.2) tree('blackPine', x, z, 'river bank', 3);
  }
  // the forest: a jittered grid over the woods, thinned to the budget, thicker near the bowl than at the map's edge
  const cand = [];
  for (let x = -1000; x <= 1000; x += 13) for (let z = -1000; z <= 1000; z += 13) {
    const px = x + rng.range(-5, 5), pz = z + rng.range(-5, 5), h = T.heightAt(px, pz);
    if (h < 9 || tm(px, pz) > 0.3 || groundId(px, pz) !== 'longGrass') continue;
    const near = Math.hypot(px * 0.8, (pz - 150) * 0.9);
    cand.push(px, pz, rng.next() * (0.25 + (near / 700) ** 2));
  }
  const order = [];
  for (let k = 0; k < cand.length; k += 3) order.push(k);
  order.sort((a, b) => cand[a + 2] - cand[b + 2]);
  let nf = 0;
  const FOREST = 2300;
  for (const k of order) {
    if (nf >= FOREST) break;
    const x = cand[k], z = cand[k + 1];
    const sp = rng.chance(0.08) ? 'momiji' : rng.chance(0.1) ? 'blackPine' : 'sugi';
    if (tree(sp, x, z, sp === 'sugi' ? 'cedar forest' : 'woods', 3, 1.4)) nf++;
  }
  // a few undergrowth bushes along the forest edge (rhododendron stands in for azalea)
  for (let t = 0, n = 0; t < 1200 && n < 120; t++) {
    const x = rng.range(-900, 900), z = rng.range(-900, 900);
    if (tm(x, z) > 0.2 || tm(x, z) < 0.01 && rng.chance(0.7)) continue;
    if (groundId(x, z) === 'longGrass' && slope(x, z) < 1.0 && tree('rhododendron', x, z, 'edge of the woods', 2)) n++;
  }

  // ---------- animals of the hills: macaque troops at the forest's edge, sika deer in the woods
  const MAC = { look: 'macaque', name: 'Japanese macaque', award: { key: 'macaque', pts: 220, hit: 'Monkey bowled!', line: 'Macaques bowled', group: 'animal' },
    pop: { key: 'macaquePop', pts: 380, hit: 'Monkey business!', line: 'Macaques sent flying', group: 'animal' }, roast: 'Singed a monkey!' };
  const DEER = { look: 'sika', name: 'Sika deer', award: { key: 'sika', pts: 200, hit: 'Bowled a deer!', line: 'Deer bowled', group: 'animal' },
    pop: { key: 'sikaPop', pts: 360, hit: 'Oh deer!', line: 'Deer sent flying', group: 'animal' }, roast: 'Venison!' };
  for (let t = 0, troops = 0; t < 600 && troops < 6; t++) {
    const x = rng.range(-700, 700), z = rng.range(-300, 700), m = tm(x, z);
    if (m < 0.02 || m > 0.4) continue;                                     // (just outside the fields)
    if (animalHerd('goat', x, z, 12, rng.int(5, 8), MAC, true) >= 3) troops++;
  }
  for (let t = 0, herds = 0; t < 600 && herds < 6; t++) {
    const x = rng.range(-950, 950), z = rng.range(-950, 950);
    if (groundId(x, z) !== 'longGrass' || tm(x, z) > 0.1 || slope(x, z) > 0.6) continue;
    if (animalHerd('goat', x, z, 16, rng.int(3, 5), DEER, true) >= 2) herds++;
  }
  // stone walls along the foot of some terraces
  for (let t = 0, nfz = 0; t < 400 && nfz < 6; t++) {
    const x = rng.range(-420, 420), z = rng.range(-440, -250);
    if (tm(x, z) < 0.6) continue;
    const y = contourYaw(x, z), pts = [];
    for (let k = -6; k <= 6; k++) pts.push(local(x, z, y, k * 6, 0));
    if (pts.every((p) => K.ok(p.x, p.z, 0.5, 0.5))) { K.wall(pts, 'stoneWall', 'Stone wall'); nfz++; }
  }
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

