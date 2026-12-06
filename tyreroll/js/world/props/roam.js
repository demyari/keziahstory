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
/** How far from a place where throws stop the stuff dealt around it lands (m, the typical distance). */
export const END_SPREAD = 16;
/** How far down a fall line stuff is dealt (m), and how far past its end (where the slope runs out, the tyre rolls on). */
export const ROAM_REACH = 1000, ROAM_RUNOUT = 40;
// the chance that the next one of a kind is set down beside the last one
const CLUSTER = { redDrum: 0.62, oilDrum: 0.5, pumpkin: 0.7, watermelon: 0.6, hayBale: 0.55, roadCone: 0.78, gasBottle: 0.3, gnome: 0.5 };
const TAU = Math.PI * 2;
// the ones that go off: twice as many of them are dealt where throws end, so a long throw can still finish with a bang
const BANG = new Set(['redDrum', 'gasBottle', 'fireworks', 'burningDrum']);
const DEFAULT_SEED = 0x51ed;

const radius = (type) => {
  const b = STUFF[type].body;
  if (!b) return 1.2;
  return b[0] === 'box' ? Math.hypot(b[1], b[3]) * 0.85 : b[1];
};
const slopeAt = (T, x, z) => Math.hypot(T.heightAt(x + 1.5, z) - T.heightAt(x - 1.5, z), T.heightAt(x, z + 1.5) - T.heightAt(x, z - 1.5)) / 3;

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
  const S = P.stuff;
  const p0 = P.sites[0] ? P.sites[0].position : { x: 0, z: 0 };
  for (const [type, n] of Object.entries(ROAM_POOL)) {
    if (!STUFF[type]) continue;
    for (let i = 0; i < n; i++) { const o = S.add(type, p0.x, p0.z, 0, { roam: true }); S.place(o, null); }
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
  const here = new Taken();                                           // this deal's own
  const ok = (x, z, r) => {
    if (Math.abs(x) > 960 || Math.abs(z) > 960) return false;
    if (!P._placeOk(x, z, r + 0.6) || P._nearFenceLine(x, z, r + 0.6)) return false;
    if (T.heightAt(x, z) < (P.waterLevel || 0) + 0.6 || slopeAt(T, x, z) > 0.55) return false;
    return P._roamTaken.free(x, z, r + 0.4) && here.free(x, z, r + 0.3);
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
  const order = pool.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  const last = {};
  let out = 0;
  for (const o of order) {
    const r = radius(o.type);
    let done = false;
    const near = last[o.type];
    if (near && rng.next() < (CLUSTER[o.type] || 0)) {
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
  return out;
}

export { DEFAULT_SEED as ROAM_DEFAULT_SEED };
