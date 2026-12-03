// The loose stuff that is somewhere new every roll: explosive drums, gas bottles, boxes of fireworks, pumpkins, hay,
// trampolines and so on. The set pieces (layout.js, layout2.js) stay where they are; these are dealt out again, from a
// seed, each time a new roll is set up (props.shuffle(seed, siteId)). Two players are sent the same seed, so both see
// the same hill.
//
// Where they go: most of them down the hill below the spot that is being thrown from (the corridor a tyre from there
// can reach: its fall line, fanning out the further down), some down the other spots' lines, the rest anywhere on the farm
// that is dry, open and not too steep. Explosive drums, pumpkins, cones and the like often come in little groups.
import { STUFF } from './stuffData.js';
import { Rng } from './util.js';

/** How many of each kind there are to deal out. */
export const ROAM_POOL = {
  redDrum: 46, gasBottle: 16, fireworks: 12, burningDrum: 8, oilDrum: 16, trampoline: 9, pumpkin: 28, watermelon: 16,
  hayBale: 26, gnome: 14, wheelieBin: 14, roadCone: 24, scarecrow: 9, couch: 7, beachBall: 12, mattress: 7,
};
// the chance that the next one of a kind is set down beside the last one
const CLUSTER = { redDrum: 0.62, oilDrum: 0.5, pumpkin: 0.7, watermelon: 0.6, hayBale: 0.55, roadCone: 0.78, gasBottle: 0.3, gnome: 0.5 };
const TAU = Math.PI * 2;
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
  const here = new Taken();                                           // this deal's own
  const ok = (x, z, r) => {
    if (Math.abs(x) > 960 || Math.abs(z) > 960) return false;
    if (!P._placeOk(x, z, r + 0.6) || P._nearFenceLine(x, z, r + 0.6)) return false;
    if (T.heightAt(x, z) < (P.waterLevel || 0) + 0.6 || slopeAt(T, x, z) > 0.55) return false;
    return P._roamTaken.free(x, z, r + 0.4) && here.free(x, z, r + 0.3);
  };
  // somewhere to try: down my hill, down someone else's, or anywhere at all
  const spot = () => {
    const u = rng.next();
    let fl = null;
    if (mine2 && u < 0.46) fl = mine2;
    else if (lines.length && u < (mine2 ? 0.62 : 0.45)) fl = rng.pick(lines);
    if (fl) {
      const end = Math.min(fl[fl.length - 1].s, 620);
      // (nothing in the first 30 m: that is where you are standing, and where the first ski jump goes)
      const s = 30 + (end - 30) * Math.pow(rng.next(), 0.85);
      // (as wide as a throw can be turned: a third of the way along it, either side)
      const a = lineAt(fl, s), w = 6 + s * 0.34, off = (rng.next() + rng.next() - 1) * w;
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
      const [x, z] = spot();
      if (ok(x, z, r)) { S.place(o, x, z, rng.range(0, TAU)); here.add(x, z, r); last[o.type] = { x, z }; done = true; }
    }
    if (done) out++; else S.place(o, null);
  }
  return out;
}

export { DEFAULT_SEED as ROAM_DEFAULT_SEED };
