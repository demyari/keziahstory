// Shared parts for the terrain builders of the areas other than Awhitu (terrain/kumano.js, ghandruk.js, kenepuru.js).
// Every area is the same 2048 m square on the same 2 m grid as Awhitu (build.js), with its summit at the +Z end and
// its runs falling toward -Z, so everything else in the game (the mesh, the detail patch, physics, props) reads it the
// same way. A builder fills the height grid and a feature-bit grid, then hands both to finishArea(), which classifies
// the ground, makes the road and water distance fields the ground shader draws with, the micro-relief, and the
// clear zones and launch lanes of the launch spots.
//
//   const A = startArea(seed)                -> { h, flags, ground, grid, S(salt), n2, features, ponds }
//   terrace(H0, step, riser, slope)          -> terraced height (flat treads, steep risers) for a smooth height H0
//   flattest(h, cx, cz, range, r) / flattenPad(h, grid, p, r, blend)
//   site(h, def)                             -> a launch site object at a hand-picked place
//   finishArea(A, { classify(idx, x, z, hh, slope, flags) -> ground index, sites, roads, waters, paddocks, extra })
import { Noise2, mulberry32, hashSeed, smoothstep, lerp, clamp } from './noise.js';
import { stampPolyline, stampDisc, polyToPoints, round1 } from './geom.js';
import { GROUNDS } from '../grounds.js';
import { buildMicroFields } from './micro.js';
import { N, CELL, X0, heightAtGrid, rasterPaddocks, applyRoad } from './build.js';

export { N, CELL, X0, heightAtGrid, applyRoad };

// feature bits (same meaning as in build.js, plus PADDY)
export const F = { SCRUB: 1, MUD: 2, SHELL: 4, ROCK: 8, GRAVEL: 16, SEALED: 32, POND: 64, PADDY: 128 };

export const G = {
  pasture: GROUNDS.pasture.index, longGrass: GROUNDS.longGrass.index, mud: GROUNDS.mud.index,
  gravel: GROUNDS.gravelRoad.index, sealed: GROUNDS.sealedRoad.index, sand: GROUNDS.sand.index,
  rock: GROUNDS.rock.index, scrub: GROUNDS.scrub.index, shell: GROUNDS.shell.index, water: GROUNDS.water.index,
  paddy: GROUNDS.paddy.index, ash: GROUNDS.ash.index,
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const round3 = (v) => Math.round(v * 1000) / 1000;

export function startArea(seed) {
  const NN = N * N;
  return {
    t0: now(), seed,
    h: new Float32Array(NN), flags: new Uint8Array(NN), ground: new Uint8Array(NN).fill(G.pasture),
    grid: { n: N, x0: X0, cell: CELL },
    S: (salt) => hashSeed(seed, salt), n2: new Noise2(hashSeed(seed, 1)), rnd: mulberry32(hashSeed(seed, 20)),
    features: [], ponds: [], roads: { gravel: [], sealed: [] }, waters: [],
  };
}

/**
 * Terraces cut into a smooth hillside. H0: the smooth height; step: height of one terrace (m); riser: horizontal
 * width of the bank or wall between two treads (m); slope: |grad H0| there. Treads stay level; on slopes too gentle
 * for the step (wide treads) it simply follows the hill.
 */
export function terrace(H0, step, riser, slope) {
  if (slope < 0.02) return H0;
  const u = H0 / step, k = Math.floor(u), f = u - k;
  const rw = clamp((riser * slope) / step, 0.04, 0.95);         // the riser's share of one terrace, in height
  const R = f < 1 - rw ? 0 : smoothstep(1 - rw, 1, f);
  // (a tread falls a little toward its outer edge, as a real one is built to drain)
  return step * (k + R) + 0.06 * step * (f < 1 - rw ? f / (1 - rw) : 1 - R);
}

/** The flattest place near (cx, cz) for a pad of radius r (searched on a 10 m lattice within `range`). */
export function flattest(h, cx, cz, range, r) {
  let best = { x: cx, z: cz }, bestScore = Infinity;
  for (let a = -range; a <= range; a += 10) {
    for (let b = -range; b <= range; b += 10) {
      const x = cx + a, z = cz + b;
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2, v = heightAtGrid(h, x + Math.cos(ang) * r, z + Math.sin(ang) * r);
        lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
      const score = hi - lo + 0.01 * Math.hypot(a, b);
      if (score < bestScore) { bestScore = score; best = { x, z }; }
    }
  }
  return best;
}

/** Level a round pad (its mean height) and blend it into the hill over `blend` metres. Returns the pad's height. */
export function flattenPad(h, grid, p, r, blend, y) {
  let sum = 0, cnt = 0;
  stampDisc(grid, p.x, p.z, r, (idx) => { sum += h[idx]; cnt++; });
  const ph = Number.isFinite(y) ? y : sum / Math.max(1, cnt);
  stampDisc(grid, p.x, p.z, r + blend, (idx, d) => { h[idx] = lerp(ph, h[idx], smoothstep(r, r + blend, d)); });
  return ph;
}

/** Level a rectangle (centre p, half sizes hw x hd, turned by yaw like the props' yaw) and blend it out. */
export function flattenRect(h, grid, p, hw, hd, yaw, blend, y) {
  const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.hypot(hw, hd) + blend;
  let sum = 0, cnt = 0;
  const local = (idx) => {
    const i = idx % N, j = (idx / N) | 0, dx = X0 + i * CELL - p.x, dz = X0 + j * CELL - p.z;
    return [Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)];
  };
  stampDisc(grid, p.x, p.z, R, (idx) => { const [a, b] = local(idx); if (a <= hw && b <= hd) { sum += h[idx]; cnt++; } });
  const ph = Number.isFinite(y) ? y : sum / Math.max(1, cnt);
  stampDisc(grid, p.x, p.z, R, (idx) => {
    const [a, b] = local(idx), d = Math.hypot(Math.max(0, a - hw), Math.max(0, b - hd));
    h[idx] = lerp(ph, h[idx], smoothstep(0, blend, d));
  });
  return ph;
}

/** A launch site at a hand-picked place: { id, name, description, difficulty, x, z, heading | aim:{x,z}, ...extra }. */
export function site(h, d) {
  const heading = Number.isFinite(d.heading) ? d.heading : fallHeading(h, d.x, d.z, Math.atan2(-(d.aim.x - d.x), -(d.aim.z - d.z)));
  const out = { id: d.id, name: d.name, description: d.description, difficulty: d.difficulty, theme: d.theme,
    position: { x: round1(d.x), y: Math.round(heightAtGrid(h, round1(d.x), round1(d.z)) * 1000) / 1000, z: round1(d.z) }, heading: round3(heading) };
  if (d.road) out.road = true;
  if (d.launch) out.launch = { ...d.launch };          // (its own launch ramp: the Toll Road's, under a tunnel roof)
  if (d.roof) out.roof = d.roof;                       // (a roof that high over the ground: the aim camera stays under it)
  if (d.spotter) out.spotter = { ...d.spotter };       // (where the hilltop view watches from, when not the top: render/cameraRig.js spotterPoint)
  return out;
}

/**
 * The way the ground falls in front of a spot: follow the steepest way down (the slope read over 20 m, so one terrace
 * bank or bump does not decide it) for 150 m and face the point reached, then of the headings near that, the one along
 * which (15-150 m) the slope falls to neither side on average. A spot aimed at a point far down the valley
 * faced up to 40-60 degrees across the slope at its feet, and the tyre then turned hard toward the real fall: on
 * terraces, whose treads look level, that looked like the physics pulling to one side. `hint` (the far aim) only
 * settles which way to go where the ground is too flat to say.
 */
export function fallHeading(h, x0, z0, hint) {
  const e = 10;
  let x = x0, z = z0, dx = -Math.sin(hint), dz = -Math.cos(hint);
  for (let k = 0; k < 30; k++) {
    const gx = (heightAtGrid(h, x + e, z) - heightAtGrid(h, x - e, z)) / (2 * e), gz = (heightAtGrid(h, x, z + e) - heightAtGrid(h, x, z - e)) / (2 * e);
    const g = Math.hypot(gx, gz);
    if (g > 0.03) { dx = -gx / g; dz = -gz / g; }
    x += dx * 5; z += dz * 5;
  }
  const chord = Math.hypot(x - x0, z - z0) > 20 ? Math.atan2(-(x - x0), -(z - z0)) : hint;
  // then, of the headings within 50 degrees of that, the one along whose straight line (15-150 m) the ground falls to
  // neither side on average, among those that still drop at least 60% as far as the best (a fall line that curves away
  // leaves its far end off to one side of where the slope near the spot points; on a saddle the side slope changes
  // sign, so this is a search, not a correction that can run away)
  const line = (hd) => {
    const fx = -Math.sin(hd), fz = -Math.cos(hd);
    let sum = 0, n = 0, sum1 = 0, n1 = 0;
    for (let d = 15; d <= 150; d += 5) {
      const px = x0 + fx * d, pz = z0 + fz * d, q = 8;
      const gx = (heightAtGrid(h, px + q, pz) - heightAtGrid(h, px - q, pz)) / (2 * q), gz = (heightAtGrid(h, px, pz + q) - heightAtGrid(h, px, pz - q)) / (2 * q);
      if (Math.hypot(gx, gz) < 0.05) continue;
      let a = Math.atan2(gx, gz) - hd;
      a -= 2 * Math.PI * Math.round(a / (2 * Math.PI));
      const w = (170 - d) / 155;
      sum += a * w; n += w; sum1 += a; n1++;
    }
    return { skew: n ? Math.max(Math.abs(sum / n), Math.abs(sum1 / n1)) : 0, drop: heightAtGrid(h, x0, z0) - heightAtGrid(h, x0 + fx * 150, z0 + fz * 150) };
  };
  const cands = [];
  for (let k = -25; k <= 25; k++) { const hd = chord + k * Math.PI / 90; cands.push({ hd, k: Math.abs(k), ...line(hd) }); }
  const top = Math.max(...cands.map((c) => c.drop));
  let best = null;
  for (const c of cands) if (c.drop >= 0.6 * top && (!best || c.skew < best.skew - 1e-9 || (Math.abs(c.skew - best.skew) <= 1e-9 && c.k < best.k))) best = c;
  return best ? best.hd : chord;
}

/**
 * Hills all round the edge of the map, so a tyre that heads for the edge rolls back instead of leaving the world.
 * In the band from `from` m to the edge (measured as max(|x|, |z|)), the ground rises to at least the height of the
 * ring at `from` (smoothed along the ring) plus `rise` (with some noise, so it reads as hills, not a wall). Ground that
 * is already higher is left alone; so is sea (the ring under water + 1.5 m) and whatever keep(x, z) scales down
 * (0..1: a river leaving the map keeps its valley).
 */
export function edgeRim(A, { from = 780, rise = 55, water = 0, keep = null } = {}) {
  const { h, n2 } = A, to = -X0;
  // the ring at `from`, smoothed: 512 samples round the square, each the mean of its neighbours within +-40 m
  const M = 512, ring = new Float32Array(M), sm = new Float32Array(M), per = 8 * from;
  const ringPt = (u) => { const t = ((u % per) + per) % per, side = Math.floor(t / (2 * from)), v = t - side * 2 * from - from;
    return side === 0 ? [v, -from] : side === 1 ? [from, v] : side === 2 ? [-v, from] : [-from, -v]; };
  for (let m = 0; m < M; m++) { const [x, z] = ringPt(m / M * per); ring[m] = heightAtGrid(h, x, z); }
  const W = Math.round(40 / (per / M));
  for (let m = 0; m < M; m++) { let a = 0; for (let d = -W; d <= W; d++) a += ring[(m + d + M) % M]; sm[m] = a / (2 * W + 1); }
  const refAt = (x, z) => {
    // the point of the ring on the way out from the middle to (x, z), as a distance round the ring
    const s = Math.max(Math.abs(x), Math.abs(z)), px = x * from / s, pz = z * from / s;
    let u;
    if (Math.abs(pz + from) < 1e-6 && Math.abs(px) <= from) u = px + from;
    else if (Math.abs(px - from) < 1e-6) u = 2 * from + pz + from;
    else if (Math.abs(pz - from) < 1e-6) u = 4 * from + from - px;
    else u = 6 * from + from - pz;
    const f = u / per * M, i0 = Math.floor(f), t = f - i0;
    return sm[((i0 % M) + M) % M] * (1 - t) + sm[((i0 + 1) % M + M) % M] * t;
  };
  // (never above the highest ground inside the ring: a rim is for where the land falls away to the edge)
  let top = -Infinity;
  for (let j = 0; j < N; j++) { const z = X0 + j * CELL; if (Math.abs(z) > from) continue; for (let i = 0; i < N; i++) { const x = X0 + i * CELL; if (Math.abs(x) <= from && h[j * N + i] > top) top = h[j * N + i]; } }
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, s = Math.max(Math.abs(x), Math.abs(z));
      if (s <= from) continue;
      const ref = refAt(x, z);
      if (ref < water + 1.5) continue;
      const k = keep ? keep(x, z) : 1;
      if (k <= 0) continue;
      const t = smoothstep(from, to, s);
      const want = Math.min(top, ref + t * k * rise * (0.8 + 0.4 * n2.noise(x / 160 + 11, z / 160 - 5)));
      const idx = j * N + i;
      if (h[idx] < want) h[idx] = want;
    }
  }
}

/** Make the ground under a launch spot a small level pad, so a throw starts on even ground. */
export function padSite(h, grid, d, r = 7) {
  return flattenPad(h, grid, { x: d.x, z: d.z }, r, 10);
}

/**
 * Finish an area: ground classes, distance fields, micro-relief, clear zones and launch lanes.
 * opts.classify(idx, x, z, hh, slope, flags) -> a ground index for cells with no feature bit deciding it.
 * opts.roads: { gravel: [resampled polylines], sealed: [...] } (already applied to h with applyRoad)
 * opts.waters: [resampled polylines] creeks, drawn as open water within 1.4 m of their line
 * opts.paddies: [{ polygon }] flooded paddy fields, drawn as water (physics: GROUNDS.paddy)
 * opts.paddocks: paddock features for paddockAt (fields, for the ground tint), may be []
 */
export function finishArea(A, opts) {
  const { h, flags, ground, grid, features } = A;
  const timings = {};
  let tm = now();
  const mark = (k) => { const t = now(); timings[k] = Math.round((t - tm) * 10) / 10; tm = t; };
  const sites = opts.sites;
  const paddocks = opts.paddocks || [];
  const paddockMap = rasterPaddocks(paddocks, 4);
  // ---- ground ----
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL, jm = j > 0 ? -N : 0, jp = j < N - 1 ? N : 0;
    for (let i = 0; i < N; i++) {
      const idx = j * N + i, x = X0 + i * CELL, hh = h[idx], f = flags[idx];
      let g;
      if (f & F.POND || hh < 0) g = G.water;
      else if (f & F.SEALED) g = G.sealed;
      else if (f & F.GRAVEL) g = G.gravel;
      else if (f & F.PADDY) g = G.paddy;
      else if (f & F.SHELL) g = G.shell;
      else if (f & F.MUD) g = G.mud;
      else {
        const gx = (h[idx + (i < N - 1 ? 1 : 0)] - h[idx - (i > 0 ? 1 : 0)]) * 0.25, gz = (h[idx + jp] - h[idx + jm]) * 0.25;
        const sl = Math.sqrt(gx * gx + gz * gz);
        g = f & F.ROCK ? G.rock : f & F.SCRUB ? G.scrub : opts.classify(idx, x, z, hh, sl, f);
      }
      ground[idx] = g;
    }
  }
  mark('classify');
  // launch spots: nothing rough right at the start
  const clearR = 26;
  for (const s of sites) {
    stampDisc(grid, s.position.x, s.position.z, 18, (idx) => {
      const g = ground[idx];
      if (g === G.scrub || g === G.water || g === G.mud || g === G.rock || g === G.paddy) ground[idx] = G.pasture;
    });
    features.push({ type: 'clearZone', siteId: s.id, x: round1(s.position.x), z: round1(s.position.z), r: clearR });
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
    features.push({ type: 'launchLane', siteId: s.id, x0: round1(s.position.x), z0: round1(s.position.z),
      x1: round1(s.position.x + fx * 45), z1: round1(s.position.z + fz * 45), width: 14 });
  }
  // ---- distance fields for the ground shader (centimetres within 20 m, FAR beyond) ----
  const NN = N * N, FIELD_R = 20, FAR = 32000;
  const gravelSD = new Int16Array(NN).fill(FAR), sealedSD = new Int16Array(NN).fill(FAR), waterD = new Int16Array(NN).fill(FAR);
  const sealedArc = new Uint16Array(NN);
  const sdStamp = (pl, arr, arcArr) => stampPolyline(grid, pl, FIELD_R, (idx, d, t, side) => {
    const q = Math.round(d * 100 * side);
    if (Math.abs(q) < Math.abs(arr[idx])) { arr[idx] = q; if (arcArr) arcArr[idx] = Math.min(65535, Math.round(t * 10)); }
  });
  for (const pl of opts.roads.gravel) sdStamp(pl, gravelSD);
  for (const pl of opts.roads.sealed) sdStamp(pl, sealedSD, sealedArc);
  for (const pl of opts.waters || []) stampPolyline(grid, pl, FIELD_R, (idx, d) => { const q = Math.round((d - (pl.halfWidth || 1.4)) * 100); if (q < waterD[idx]) waterD[idx] = q; });
  for (const p of A.ponds) stampDisc(grid, p.x, p.z, p.r + FIELD_R, (idx, d) => { const q = Math.round((d - p.r) * 100); if (q < waterD[idx]) waterD[idx] = q; });
  // flooded paddies: water inside; the distance to the nearest dry cell, from a small chamfer pass
  if (opts.paddies) paddyField(ground, waterD);
  mark('fields');
  const micro = buildMicroFields(h, ground, (i, j) => A.n2.noise(i * 0.013, j * 0.013), sites, A.ponds);
  mark('micro');
  features.push(...paddocks);
  return {
    h, ground, features, launchSites: sites, ponds: A.ponds, paddockMap, buildMs: now() - A.t0, timings,
    roads: { gravel: opts.roads.gravel[0] || null, sealed: opts.roads.sealed[0] || null }, stream: null, streamBed: null,
    fields: { gravelSD, sealedSD, sealedArc, waterD }, micro,
  };
}

// Signed distance (cm, <= 0 inside) from each cell to the edge of the flooded paddies, within 20 m, by two chamfer
// sweeps (inside: to the nearest dry cell; outside: to the nearest paddy cell).
function paddyField(ground, waterD) {
  const NN = N * N, P = G.paddy, din = new Float32Array(NN), dout = new Float32Array(NN);
  for (let k = 0; k < NN; k++) { const wet = ground[k] === P; din[k] = wet ? 1e9 : 0; dout[k] = wet ? 0 : 1e9; }
  const S2 = Math.SQRT2 * CELL;
  for (const d of [din, dout]) {
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      if (d[k] === 0) continue;
      d[k] = Math.min(d[k], d[k - 1] + CELL, d[k - N] + CELL, d[k - N - 1] + S2, d[k - N + 1] + S2);
    }
    for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) {
      const k = j * N + i;
      if (d[k] === 0) continue;
      d[k] = Math.min(d[k], d[k + 1] + CELL, d[k + N] + CELL, d[k + N + 1] + S2, d[k + N - 1] + S2);
    }
  }
  for (let k = 0; k < NN; k++) {
    // (the water stops a little short of the bund, as it does in a real paddy)
    const sd = ground[k] === P ? -(din[k] - CELL * 0.5) + 0.3 : dout[k] - CELL * 0.5 + 0.3;
    if (sd > 19.5) continue;
    const q = Math.round(sd * 100);
    if (q < waterD[k]) waterD[k] = q;
  }
}

/** Polyline points for a feature (every `every` samples). */
export const pts = polyToPoints;

/** A road from control points: resampled, cut into the hill, and remembered for the distance fields. */
export function road(A, ctrl, sealed, resample, hw) {
  const pl = resample(ctrl, 4);
  if (sealed) applyRoad(A.h, A.grid, pl, hw || 3.2, 7, 0.08, 14, 1.6, A.flags, F.SEALED);
  else applyRoad(A.h, A.grid, pl, hw || 2.2, hw ? 7 : 6, 0.05, 10, 0.4, A.flags, F.GRAVEL);     // (hw: a wider cut, a road trucks use)
  (sealed ? A.roads.sealed : A.roads.gravel).push(pl);
  return pl;
}
