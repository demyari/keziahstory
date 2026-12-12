// Cut-and-fill bench pads under buildings, sheds and parked vehicles (1.34).
//
// A builder on a hillside does not tilt the house: it cuts the high side, fills the low side, and leaves a level bench
// with a sloped bank round it. gradeBench does that to the 2 m height grid, before the terrain mesh and the physics
// read it:
//   - inside the footprint (centre p, half sizes hw x hd, turned by yaw like the props' frames): the level datum y
//     (the mean of the ground there, unless given)
//   - the bank: no steeper than BENCH.cap (rise over run, about the angle loose fill stands at), for as far as the hill
//     needs (BENCH.cone metres past the edge, further on a steep hill, never more than BENCH.reachMax); on a hillside already steeper than that, a little steeper than
//     the hill, so it still meets it
//   - the apron: across the first 2.5 to 4 m past the edge the bank's slope eases from level up to the cap (a
//     quintic), so there is no crease at the edge
//   - keep(idx, e) false: that cell (e metres outside the footprint, 0 inside) is left as it is (a road beside it, a
//     tree already standing, another bench), and so is the ground within BENCH.still m of it; past that the cut or fill
//     grows by no more than the cap per metre (no ridge, no step beside what was kept)
// Returns { y, apron, reach } (reach: how far past the edge the ground was actually changed).
import { stampDisc } from './geom.js';

export const BENCH = Object.freeze({ apronMin: 2.5, apronMax: 4.0, cap: 0.7, cone: 12, reachMax: 26, still: 4 });

export const quintic = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
// (its integral from 0 to t: the bank's rise, as a share of the cap times the apron)
const Q = (t) => (t <= 0 ? 0 : t >= 1 ? 0.5 : t * t * t * t * (t * (t - 3) + 2.5));

/** Distance (m) of (dx, dz) from p outside a hw x hd box turned by yaw: 0 inside. */
export function boxDistance(dx, dz, hw, hd, c, s) {
  const a = Math.abs(dx * c - dz * s), b = Math.abs(dx * s + dz * c);
  const ex = a - hw, ez = b - hd;
  return Math.hypot(ex > 0 ? ex : 0, ez > 0 ? ez : 0);
}

/** Bilinear height of the grid at (x, z). */
function sampleGrid(h, grid, x, z) {
  const n = grid.n, fx = Math.min(n - 1.0001, Math.max(0, (x - grid.x0) / grid.cell)), fz = Math.min(n - 1.0001, Math.max(0, (z - grid.x0) / grid.cell));
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i;
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
}

export function gradeBench(h, grid, p, hw, hd, yaw, o = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw), keep = o.keep || null;
  const inner = Math.hypot(hw, hd);
  // the datum: the mean of the ground inside (cut and fill come out about even)
  let sum = 0, cnt = 0, dmax = 0;
  stampDisc(grid, p.x, p.z, inner + 2, (idx, d, dx, dz) => { if (boxDistance(dx, dz, hw, hd, c, s) <= 0.5) { sum += h[idx]; cnt++; } });
  const y = Number.isFinite(o.y) ? o.y : cnt ? sum / cnt : 0;
  // how far the hill strays from the datum just outside: decides the apron (a bigger step gets the longer one)
  stampDisc(grid, p.x, p.z, inner + BENCH.apronMax, (idx, d, dx, dz) => { const e = boxDistance(dx, dz, hw, hd, c, s); if (e <= BENCH.apronMax) dmax = Math.max(dmax, Math.abs(h[idx] - y)); });
  const apron = Math.min(BENCH.apronMax, Math.max(BENCH.apronMin, BENCH.apronMin + dmax / 4));
  // the bank: how far the ground may rise or fall e metres out. Its slope eases from level up to the cap across the
  // apron (a quintic, so there is no crease at the bench's edge) and stays at the cap beyond: never steeper than the cap
  // (on a hillside steeper than the cap no bank at the cap ever meets the hill: there it takes the hill's own slope and
  // a little more, so it still meets the hill inside BENCH.cone instead of leaving a step)
  const R = inner + BENCH.apronMax, hs = (x, z) => sampleGrid(h, grid, x, z);
  const hill = Math.hypot(hs(p.x + R, p.z) - hs(p.x - R, p.z), hs(p.x, p.z + R) - hs(p.x, p.z - R)) / (2 * R);
  const cap = Math.max(BENCH.cap, hill * 1.5);
  const rise = (e) => cap * (e < apron ? apron * Q(e / apron) : e - apron / 2);
  // (as far out as the cone allows: the clamp below only changes ground that stands too high or too low for the bank,
  // so on gentle ground the bench meets the hill a few metres out and nothing beyond is touched)
  // (where a bank at that slope meets a hill of that slope, and 2 m more to ease into it; no further than BENCH.reachMax)
  const meet = hill < cap ? (cap * apron / 2 + hill * inner) / (cap - hill) : BENCH.reachMax;
  let reach = Math.min(BENCH.reachMax, Math.max(BENCH.cone, meet) + 2), out = 0;
  // (worked out on a window of the grid first, then written: a cell that must be kept anchors the ground round it, and
  // the cut or fill tapers to nothing within BENCH.still m of it and then grows by no more than the cap per metre, so a
  // road, a tree or another bench beside the bench is never left standing on a ridge or at the foot of a step)
  const n = grid.n, cell = grid.cell, Rw = inner + reach;
  const i0 = Math.max(0, Math.floor((p.x - Rw - grid.x0) / cell)), i1 = Math.min(n - 1, Math.ceil((p.x + Rw - grid.x0) / cell));
  const j0 = Math.max(0, Math.floor((p.z - Rw - grid.x0) / cell)), j1 = Math.min(n - 1, Math.ceil((p.z + Rw - grid.x0) / cell));
  const W = i1 - i0 + 1, H = j1 - j0 + 1, NW = W * H;
  const tv = new Float32Array(NW), dist = new Float32Array(NW), ev = new Float32Array(NW);
  let anchors = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const w = j * W + i, idx = (j + j0) * n + i + i0, dx = grid.x0 + (i + i0) * cell - p.x, dz = grid.x0 + (j + j0) * cell - p.z;
    const e = boxDistance(dx, dz, hw, hd, c, s), cur = h[idx];
    ev[w] = e; tv[w] = cur; dist[w] = 1e9;
    if (e > reach) continue;
    if (keep && !keep(idx, e)) { dist[w] = 0; anchors++; ev[w] = -1e9; continue; }
    if (e <= 0) { tv[w] = y; continue; }
    const lim = rise(e);
    let v = cur > y + lim ? y + lim : cur < y - lim ? y - lim : cur;
    // (the last 2 m hand back to the hill as it was, so a bank cut short by BENCH.cone leaves no step)
    if (e > reach - 2) v += (cur - v) * quintic((e - reach + 2) / 2);
    tv[w] = v;
  }
  if (anchors) {
    // (chamfer distance, in metres, from the nearest kept cell)
    const d1 = cell, d2 = cell * Math.SQRT2;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const w = j * W + i; let d = dist[w];
      if (i > 0) d = Math.min(d, dist[w - 1] + d1);
      if (j > 0) { d = Math.min(d, dist[w - W] + d1); if (i > 0) d = Math.min(d, dist[w - W - 1] + d2); if (i < W - 1) d = Math.min(d, dist[w - W + 1] + d2); }
      dist[w] = d;
    }
    for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
      const w = j * W + i; let d = dist[w];
      if (i < W - 1) d = Math.min(d, dist[w + 1] + d1);
      if (j < H - 1) { d = Math.min(d, dist[w + W] + d1); if (i < W - 1) d = Math.min(d, dist[w + W + 1] + d2); if (i > 0) d = Math.min(d, dist[w + W - 1] + d2); }
      dist[w] = d;
    }
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const w = j * W + i, e = ev[w];
    if (e > reach || e === -1e9) continue;
    const idx = (j + j0) * n + i + i0, cur = h[idx];
    let v = tv[w];
    if (e > 0 && anchors) {
      const lim = cap * Math.max(0, dist[w] - BENCH.still);
      if (v > cur + lim) v = cur + lim; else if (v < cur - lim) v = cur - lim;
    }
    if (v !== cur && e > out) out = e;
    h[idx] = v;
  }
  reach = out;
  return { y, apron, reach };
}
