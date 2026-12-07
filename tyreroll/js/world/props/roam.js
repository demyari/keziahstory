// The loose stuff that is somewhere new every roll: explosive drums, gas bottles, boxes of fireworks, pumpkins, hay,
// trampolines and so on. The set pieces (layout.js, layout2.js) stay where they are; these are dealt out again, from a
// seed, each time a new roll is set up (props.shuffle(seed, siteId)). Two players are sent the same seed, so both see
// the same hill.
//
// Where they go: most of them down the hill below the spot that is being thrown from (the corridor a tyre from there
// can reach: its fall line, fanning out the further down), some down the other spots' lines, the rest anywhere on the farm
// that is dry, open and not too steep. Explosive drums, pumpkins, cones and the like often come in little groups.
// Down a line they are spread about as thickly at the bottom as near the top (1.17: before, the corridor's widening
// thinned them to almost nothing where long throws end), all the way to the end of the line and a little past it.
// And some go around the places where throws from this spot were seen to stop in the simulation (endData.js, made by
// tools/plan-ends.mjs), which is where a long throw ends up even when it leaves the fall line.
import { STUFF } from './stuffData.js';
import { END_DATA } from './endData.js';
import { Rng } from './util.js';

/** How many of each kind there are to deal out. */
export const ROAM_POOL = {
  redDrum: 92, gasBottle: 24, fireworks: 18, burningDrum: 14, oilDrum: 30, trampoline: 10, pumpkin: 40, watermelon: 18,
  hayBale: 36, gnome: 16, wheelieBin: 20, roadCone: 36, scarecrow: 9, couch: 8, beachBall: 12, mattress: 8,
};
/**
 * The rest of the farm (1.18): a tyre blasted or rolled off its own hill ends up on someone else's, or out in the
 * paddocks between, which were bare. These are dealt over the whole map wherever nothing stands already: a little
 * group (a junk pile, a stack of hay, a heap of drums, a wreck with its tyres...) to each FILL_CELL square, a new
 * spread every roll. Only the ones near the camera or the tyre are drawn (stuff.cull()).
 */
export const FILL_CELL = 34;
/** What the groups are: [weight, [kind, fewest, most], ...]. */
export const FILL_SCENES = [
  [5, ['redDrum', 2, 4], ['gasBottle', 0, 1]],                           // drums that go off
  [3, ['oilDrum', 2, 3], ['palletStack', 0, 1]],
  [5, ['hayBale', 2, 4], ['woolBale', 0, 1]],
  [3, ['fridge', 0, 1], ['couch', 0, 1], ['mattress', 0, 1], ['tv', 1, 2], ['oldTyre', 0, 2]],   // someone's dumped junk
  [2, ['carWreck', 1, 1], ['oldTyre', 1, 3]],
  [3, ['oldTyre', 3, 5]],
  [2, ['bathtub', 0, 1], ['toilet', 1, 1], ['wheelieBin', 1, 2]],
  [2, ['gnome', 2, 3], ['pumpkin', 1, 3], ['scarecrow', 0, 1]],
  [3, ['roadCone', 3, 5], ['wheelieBin', 0, 1]],
  [2, ['wheelbarrow', 1, 1], ['palletStack', 1, 2], ['oldTyre', 0, 2]],
  [2, ['fireworks', 1, 2], ['redDrum', 1, 2]],
  [2, ['picnicTable', 1, 1], ['chillyBin', 1, 2], ['gasBottle', 0, 1]],
  [3, ['pumpkin', 3, 5]],
];
/** How many of each kind there are for the groups: enough for every square on the map (roam.test checks it). */
export const FILL_POOL = {
  redDrum: 1110, gasBottle: 210, oilDrum: 530, palletStack: 295, hayBale: 1020, woolBale: 145, fridge: 100, couch: 95,
  mattress: 95, tv: 285, oldTyre: 1240, carWreck: 140, bathtub: 70, toilet: 135, wheelieBin: 295, gnome: 300,
  pumpkin: 1080, scarecrow: 68, roadCone: 770, wheelbarrow: 133, fireworks: 192, picnicTable: 138,
  chillyBin: 198,
};
/** How far from a place where throws stop the stuff dealt around it lands (m, the typical distance). */
export const END_SPREAD = 16;
/** How far down a fall line stuff is dealt (m), and how far past its end (where the slope runs out, the tyre rolls on). */
export const ROAM_REACH = 1000, ROAM_RUNOUT = 40;
// the chance that the next one of a kind is set down beside the last one
const CLUSTER = { redDrum: 0.62, oilDrum: 0.5, pumpkin: 0.7, watermelon: 0.6, hayBale: 0.55, roadCone: 0.78, gasBottle: 0.3, gnome: 0.5 };
const TAU = Math.PI * 2;
// small things that do not make a square of farm look like it has anything in it (dealFill)
const NOT_A_TARGET = new Set(['shockSign', 'bullSign', 'cowPat', 'roadSign', 'priceSign', 'flag', 'paintTin', 'sandcastle']);
// the ones that go off: twice as many of them are dealt where throws end, so a long throw can still finish with a bang
const BANG = new Set(['redDrum', 'gasBottle', 'fireworks', 'burningDrum']);
const DEFAULT_SEED = 0x51ed;
// Awhitu's own; another place brings its own (P.roamKit, from props/kits.js ROAM_KITS)
const NZ_KIT = { pool: ROAM_POOL, scenes: FILL_SCENES, fill: FILL_POOL, cluster: CLUSTER };
const kitOf = (P) => P.roamKit || NZ_KIT;

const radius = (type) => {
  const b = STUFF[type].body;
  if (!b) return 1.2;
  return b[0] === 'box' ? Math.hypot(b[1], b[3]) * 0.85 : b[1];
};
// (the hill itself, never the ramps on it: which ramps are up differs between phones, and the deal must not)
const ground = (T, x, z) => (T.groundHeightAt ? T.groundHeightAt(x, z) : T.heightAt(x, z));
const slopeAt = (T, x, z) => Math.hypot(ground(T, x + 1.5, z) - ground(T, x - 1.5, z), ground(T, x, z + 1.5) - ground(T, x, z - 1.5)) / 3;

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

/** Make the pool (before stuff.build()). They start put away; the first shuffle sets them out. */
export function addRoamers(P) {
  const S = P.stuff, K = kitOf(P);
  const p0 = P.sites[0] ? P.sites[0].position : { x: 0, z: 0 };
  for (const [type, n] of Object.entries(K.pool)) {
    if (!STUFF[type]) continue;
    for (let i = 0; i < n; i++) { const o = S.add(type, p0.x, p0.z, 0, { roam: true }); S.place(o, null); }
  }
  for (const [type, n] of Object.entries(K.fill)) {
    if (!STUFF[type]) continue;
    for (let i = 0; i < n; i++) { const o = S.add(type, p0.x, p0.z, 0, { roam: true }); o.fill = true; S.place(o, null); }
  }
  // what is in the way and never moves: the set-piece stuff, the trees, and every small solid thing (poles, troughs, rocks)
  const occ = P._roamTaken = new Taken();
  for (const o of S.list) if (!o.roam && !o.never) occ.add(o.x0, o.z0, Math.min(6, radius(o.type)));
  for (const t of P.trees.trees) occ.add(t.x, t.z, 1.6);
  for (const c of P.colliders) {
    if (c._o) continue;                                               // (stuff: done above)
    if (c.type === 'cylinder') occ.add(c.x, c.z, Math.min(4, c.r));
    else if (c.type === 'sphere') occ.add(c.cx, c.cz, Math.min(4, c.r));
    else if (c.type === 'box' && Math.max(c.hx, c.hz) < 4) occ.add(c.cx, c.cz, Math.hypot(c.hx, c.hz));
  }
}

const TOP_REACH = 620;     // (the weighted-to-the-top share is spread over the first 620 m, as it was before 1.17)
const W_GROW = 0.34;       // the corridor is 6 m + 0.34 m per metre down, either side
/**
 * How far down a line, from two random numbers: half the time weighted toward the top as it always was (where every
 * throw goes past); three times in ten as evenly per square metre of the widening corridor as near the top; and one
 * time in five somewhere in the bottom 45 % of the line and its run-out, where long throws end.
 */
export function alongLine(u, pick, s0, s1) {
  if (!(s1 > s0)) return s0;
  if (pick < 0.5) { const top = Math.min(s1, TOP_REACH); return s0 + (top - s0) * Math.pow(u, 0.85); }
  if (pick >= 0.8) { const b0 = Math.max(s0, s1 * 0.55); return b0 + (s1 - b0) * u; }      // the bottom: where long throws end
  // pdf in proportion to the corridor's width a + b s: invert its integral
  const a = 6, b = W_GROW, Z = a * (s1 - s0) + (b / 2) * (s1 * s1 - s0 * s0);
  const c = a * s0 + (b / 2) * s0 * s0 + u * Z;
  return Math.min(s1, Math.max(s0, (-a + Math.sqrt(a * a + 2 * b * c)) / b));
}

const lineAt = (fl, s) => {
  const i = Math.max(0, Math.min(fl.length - 2, Math.floor(s / 4))), a = fl[i], b = fl[i + 1];
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = Math.max(0, Math.min(1, (s - a.s) / l));
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
};

/**
 * Deal the pool out again. seed: any integer (0 / null = put them all away); siteId: the spot being thrown from.
 * Returns how many are out on the hill. The caller resets the props afterwards (props.shuffle does).
 */
export function shuffleRoamers(P, seed, siteId) {
  const S = P.stuff, T = P.terrain, pool = S.roamers;
  if (!pool.length) return 0;
  if (!seed) { for (const o of pool) S.place(o, null); return 0; }
  const rng = new Rng((seed >>> 0) * 2 + 1);
  const si = P.sites.findIndex((s) => s.id === siteId);
  const mine = si >= 0 ? P.fallLines[si] : null;
  const lines = P.fallLines.filter((fl) => fl && fl.length > 12);
  const mineLen = mine && mine.length > 12 ? mine[mine.length - 1].s : 0;
  const mine2 = mineLen > 60 ? mine : null;
  const ends = END_DATA[siteId] && END_DATA[siteId].length ? END_DATA[siteId] : null;
  const cluster = kitOf(P).cluster;
  const here = new Taken();                                           // this deal's own
  const ok = (x, z, r) => {
    if (Math.abs(x) > 960 || Math.abs(z) > 960) return false;
    // (the cheap tests first: most spots that fail are already taken)
    if (!here.free(x, z, r + 0.3) || !P._roamTaken.free(x, z, r + 0.4)) return false;
    if (!P._placeOk(x, z, r + 0.6) || P._nearFenceLine(x, z, r + 0.6)) return false;
    return !(ground(T, x, z) < (P.waterLevel || 0) + 0.6 || slopeAt(T, x, z) > 0.55);
  };
  // somewhere to try: down my hill, down someone else's, or anywhere at all
  const spot = (bang) => {
    const u = rng.next();
    let fl = null;
    if (ends && u >= 0.42 && u < (bang ? 0.74 : 0.58)) {
      // around a place where throws from here stop (a long one more often than not: the far half of the list)
      const k = Math.min(ends.length - 1, Math.floor(Math.sqrt(rng.next()) * ends.length)), e = ends[k];
      const a = rng.range(0, TAU), d = END_SPREAD * Math.sqrt(-2 * Math.log(1 - rng.next() * 0.999));
      return [e[0] + Math.cos(a) * d, e[1] + Math.sin(a) * d];
    }
    if (mine2 && u < 0.5) fl = mine2;
    else if (lines.length && u < (mine2 ? 0.66 : 0.45)) fl = rng.pick(lines);
    if (fl) {
      // (nothing in the first 30 m: that is where you are standing, and where the first ski jump goes)
      const end = Math.min(fl[fl.length - 1].s, ROAM_REACH) + ROAM_RUNOUT;
      const s = alongLine(rng.next(), rng.next(), 30, end);
      // (as wide as a throw can be turned: a third of the way along it, either side)
      const a = lineAt(fl, s), w = 6 + s * W_GROW, off = (rng.next() + rng.next() - 1) * w;
      return [a.x - a.dz * off, a.z + a.dx * off];
    }
    return [rng.range(-900, 900), rng.range(-900, 900)];
  };
  // deal them in a shuffled order, so that what misses out when the hill is full is not always the same kind
  const order = pool.filter((o) => !o.fill);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  const last = {};
  let out = 0;
  for (const o of order) {
    const r = radius(o.type);
    let done = false;
    const near = last[o.type];
    if (near && rng.next() < (cluster[o.type] || 0)) {
      for (let k = 0; k < 6 && !done; k++) {
        const a = rng.range(0, TAU), d = r * 2 + rng.range(0.25, 1.6);
        const x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
        if (ok(x, z, r)) { S.place(o, x, z, rng.range(0, TAU)); here.add(x, z, r); last[o.type] = { x, z }; done = true; }
      }
    }
    for (let k = 0; k < 14 && !done; k++) {
      const [x, z] = spot(BANG.has(o.type));
      if (ok(x, z, r)) { S.place(o, x, z, rng.range(0, TAU)); here.add(x, z, r); last[o.type] = { x, z }; done = true; }
    }
    if (done) out++; else S.place(o, null);
  }
  return out + dealFill(P, rng, ok, here);
}

/** The rest of the farm: a little group (FILL_SCENES) to each FILL_CELL square that has nothing in it yet. */
function dealFill(P, rng, ok, here) {
  const S = P.stuff, T = P.terrain, C = FILL_CELL;
  const fill = S.roamers.filter((o) => o.fill);
  if (!fill.length) return 0;
  // each kind's stock, in a shuffled order
  const stock = new Map();
  for (const o of fill) { let a = stock.get(o.type); if (!a) stock.set(o.type, a = []); a.push(o); S.place(o, null); }
  for (const a of stock.values()) for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  // the squares to fill: dry land without a few things to hit in it already (a fence's warning sign or a cow pat is not
  // something to hit, and one hay bale on its own still leaves the square looking bare) and without animals. Worked out
  // once, from what never changes (where things and animals were set out, not where they are now or whether this
  // round's ramps put them away): the same seed must deal the same hill on both phones.
  if (!P._fillCells) {
    const key = (x, z) => Math.floor(x / C) * 1000 + Math.floor(z / C);
    const has = new Set(), seen = new Map();
    for (const o of S.list) {
      if (o.roam || o.never || !o.collider || NOT_A_TARGET.has(o.type)) continue;
      const k = key(o.x0, o.z0), n = (seen.get(k) || 0) + 1;
      seen.set(k, n); if (n >= 3) has.add(k);
    }
    for (const a of P.animals.list) has.add(key(a.x0, a.z0));
    const free = P._fillCells = [], n = Math.floor(960 / C);
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      if (has.has(i * 1000 + j) || ground(T, (i + 0.5) * C, (j + 0.5) * C) < (P.waterLevel || 0) + 0.6) continue;
      free.push(i, j);
    }
  }
  const cells = P._scratchCells || (P._scratchCells = []);
  cells.length = 0;
  for (const v of P._fillCells) cells.push(v);
  // (in a shuffled order: if a kind runs out, the squares that go without it are anywhere)
  for (let k = cells.length / 2 - 1; k > 0; k--) {
    const m = Math.floor(rng.next() * (k + 1));
    const a = cells[2 * k], b = cells[2 * k + 1]; cells[2 * k] = cells[2 * m]; cells[2 * k + 1] = cells[2 * m + 1]; cells[2 * m] = a; cells[2 * m + 1] = b;
  }
  const scenes = kitOf(P).scenes;
  let total = 0;
  for (const sc of scenes) total += sc[0];
  let out = 0;
  for (let c = 0; c < cells.length; c += 2) {
    let w = rng.next() * total, sc = scenes[0];
    for (const s of scenes) { if ((w -= s[0]) < 0) { sc = s; break; } }
    // where the group stands: somewhere in the square that is dry, open and not too steep
    let ax = NaN, az = NaN;
    for (let t = 0; t < 5; t++) {
      const x = (cells[c] + 0.15 + 0.7 * rng.next()) * C, z = (cells[c + 1] + 0.15 + 0.7 * rng.next()) * C;
      if (ok(x, z, 1.5)) { ax = x; az = z; break; }
    }
    if (ax !== ax) continue;
    let ring = 0;
    for (let e = 1; e < sc.length; e++) {
      const [type, lo, hi] = sc[e], a = stock.get(type);
      const k = lo + Math.floor(rng.next() * (hi - lo + 1));
      for (let q = 0; q < k && a && a.length; q++) {
        const o = a[a.length - 1], r = radius(type);
        // the first stands where the group does; the rest around it, a little further out each time
        for (let t = 0; t < 4; t++) {
          const ang = rng.range(0, TAU), d = ring === 0 && t === 0 ? 0 : 1.2 + ring * 0.9 + rng.range(0, 1.4) + r;
          const x = ax + Math.cos(ang) * d, z = az + Math.sin(ang) * d;
          if (!ok(x, z, r)) continue;
          S.place(o, x, z, rng.range(0, TAU)); here.add(x, z, r); a.pop(); out++; ring++;
          break;
        }
      }
    }
  }
  return out;
}

export { DEFAULT_SEED as ROAM_DEFAULT_SEED };
