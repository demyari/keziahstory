// Ghandruk: a Gurung village on a ridge shelf in the Annapurna foothills, Nepal, looking across the Modi Khola gorge
// at Annapurna South and Machhapuchhre (Fishtail). Pure data (no THREE), deterministic.
//
// Layout (x east, z; downhill toward -Z). Heights follow the distance d up the hill from the river's line:
//   +Z ............ a rhododendron ridge, crest ~445 m at z ~ 950, with a steep forested face below it
//   the shelf ..... the village, ~250-268 m, z ~ 150-430: stone houses, lodges and tin sheds along a stone trail,
//                   the gompa above it at the foot of the ridge face
//   terraces ...... millet and mustard terraces on the shelf and down the slope below it, to ~140 m
//   the gorge ..... a steepening fall with cliff bands to the Modi Khola (z ~ -700): grey glacial water between
//                   boulder banks, a suspension bridge at the foot of the zig-zag trail
//   the far side .. a steep forested wall rising ~270 m to the -Z edge
//   flanks ........ a stream gully cut down the west side (x ~ -560); a spur on the east (x ~ 520-600) with the stupa
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1, distToSegment } from './geom.js';
import { GridNoise, smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, terrace, flattenPad, flattenRect, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable } from './build.js';

export const STEP = 3.2;          // m: one terrace (big enough for the 2 m ground grid to show the walls)
const RISER = 2.0;                // m: how wide (across) the dry stone wall between two treads is
// (the treads keep at least this share of the hill's own slope, and at least a fall of 1 in 12, so a tyre keeps
// rolling across them instead of stopping on each one: on the steep parts the wall is ~2.3 m and each tread falls the rest)
const KEEP = 0.28;

// The river's line (fixed, so the spots below can be placed without building the hill).
export const riverZ = (x) => -700 + 24 * Math.sin(x / 230 + 0.4) + 10 * Math.sin(x / 97 + 1.3);
const BRIDGE_X = 300;

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'npRidge', name: 'Rhododendron Ridge', difficulty: 4, theme: 'ridge', x: -170, z: 700, aim: { x: -150, z: -600 },
    description: 'Off the top of the ridge through the rhododendrons, down the face, over the village roofs and all the way to the river. Longest drop in the hills.' },
  { id: 'npVillage', name: 'Ghandruk Village', difficulty: 2, theme: 'village', x: 40, z: 66, aim: { x: 20, z: -620 },
    description: 'Out of the village square, past the lodges and straight down the millet terraces. Mind the washing and the buffalo.' },
  { id: 'npTerraces', name: 'Millet Steps', difficulty: 1, theme: 'terraces', x: -300, z: 40, aim: { x: -310, z: -620 },
    description: 'A gentle one. Bump down the terrace staircase one dry stone wall at a time. Every step a little bounce.' },
  { id: 'npStupa', name: 'White Stupa', difficulty: 3, theme: 'stupa', x: 490, z: 40, aim: { x: 575, z: -600 },
    description: 'From beside the white stupa, down the crest of the spur under the prayer flags. Spin her clockwise for luck.' },
  { id: 'npBridge', name: 'Suspension Bridge', difficulty: 3, theme: 'bridge', x: 290, z: 50, aim: { x: BRIDGE_X, z: -700 },
    description: 'Aim for the swing bridge over the Modi Khola. Hit the deck and you are a legend; miss and she goes for a swim in glacier water.' },
  { id: 'npTrail', name: 'Zig-Zag Trail', difficulty: 3, theme: 'trail', road: true, x: 0, z: 0,
    description: 'Start on the stone trail to the river and see how many switchbacks she follows before the gorge takes her. Porters have right of way.' },
];

// height up the hill against d = distance from the river's line (m): [d, height]
const PROFILE = [
  [-400, 2], [0, -1], [26, 1.4], [50, 9], [90, 36], [150, 74], [220, 106], [300, 130], [380, 148], [460, 166],
  [540, 190], [620, 216], [700, 240], [745, 250], [800, 255], [870, 258], [920, 260], [990, 265], [1040, 272],
  [1100, 292], [1180, 332], [1260, 374], [1340, 410], [1400, 434], [1450, 445], [1500, 447], [1570, 434], [1660, 404],
  [1760, 372], [2200, 330],
];
// beyond the shelf (the far east and west), the hill falls in one long concave sweep with no shelf in it
const FLANK = [
  [-400, 2], [0, -1], [26, 1.4], [50, 10], [100, 40], [200, 92], [350, 150], [500, 200], [700, 262], [900, 318], [1100, 370],
  [1300, 418], [1450, 445], [1550, 447], [1700, 410], [2200, 340],
];
const PF = -400, PT = 2200;

// several octaves of grid noise in one field (periods in grid cells)
function field(octs, seed) {
  const out = new Float32Array(N * N);
  let s = 0;
  octs.forEach(([p, a], k) => { new GridNoise(N, p, hashSeed(seed, 100 + k)).addTo(out, a); s += a; });
  for (let k = 0; k < out.length; k++) out[k] /= s;
  return out;
}

export function buildGhandruk(seed) {
  const A = startArea(seed);
  const { h, flags, grid, features, n2 } = A;
  const prof = monotoneTable(PROFILE, PF, PT, 1);
  const flank = monotoneTable(FLANK, PF, PT, 1);
  const P = (s) => { const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0; return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
  const Q = (s) => { const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0; return flank[k] + (flank[k + 1] - flank[k]) * (q - k); };
  const W = field([[140, 1], [70, 0.45]], A.S(2));                 // warp of the contours
  const D = field([[80, 1], [40, 0.5], [20, 0.25]], A.S(3));       // landform detail
  const M = field([[60, 1], [28, 0.4]], A.S(4));                   // patch edges (terraces, scrub)
  const C = field([[45, 1], [22, 0.45]], A.S(5));                  // cliff bands
  const FS = field([[90, 1], [45, 0.4]], A.S(6));                  // spurs and gullies of the far wall
  const RIDGE = SITES[0];
  // the fall-line spurs and gullies (long along z, narrow across): smooth enough to sample every 4th cell
  const NC = (N >> 2) + 2, DN = new Float32Array(NC * NC);
  for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) DN[cj * NC + ci] = n2.noise((X0 + ci * 4 * CELL) / 190 + 7.3, (X0 + cj * 4 * CELL) / 760 + 1.1);
  const RZ = new Float32Array(N);
  for (let i = 0; i < N; i++) RZ[i] = riverZ(X0 + i * CELL);
  const spurX = (z) => 515 + 0.1 * (100 - z);
  const gullyX = (z) => -560 + 50 * Math.sin(z / 190 + 0.5);
  // ---------- 1. the smooth hill ----------
  const H0 = new Float32Array(N * N);
  const tmask = new Float32Array(N * N);   // where terraces are cut, 0..1
  const cmask = new Float32Array(N * N);   // where cliff bands are, 0..1
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    const sx = spurX(z), gxz = gullyX(z);
    const spurA = 34 * smoothstep(240, 80, z) * smoothstep(-650, -480, z);
    const gD = 58 * smoothstep(640, 400, z) * smoothstep(-690, -470, z);
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i, rz = RZ[i], up = z - rz;
      const ax = Math.abs(x);
      // the hill, by distance up from the river (the contours wander a little, more so higher up)
      const d = up + (30 * W[k] + 26 * Math.sin(x / 380 + 0.7)) * smoothstep(60, 320, up);
      const wq = smoothstep(560, 840, ax + 50 * W[k]);
      let north = wq > 0 ? lerp(P(d), Q(d), wq) : P(d);
      // the spur on the east flank
      const ds = (x - sx) / 125;
      const spur = ds * ds < 1 ? spurA * (1 - ds * ds) * (1 - ds * ds) : 0;
      north += spur;
      north += (2.5 + 9 * smoothstep(270, 420, north) + 5 * smoothstep(140, 60, north) * smoothstep(8, 30, north)) * D[k];
      // spurs and gullies running down the fall line: deep in the gorge and on the ridge face, gentle where the
      // terraces follow them round, none on the shelf
      const dis = 36 * smoothstep(20, 50, north) * (1 - smoothstep(130, 175, north)) + 9 * smoothstep(150, 175, north) * (1 - smoothstep(232, 248, north))
        + 20 * smoothstep(285, 315, north) * (1 - smoothstep(405, 432, north));
      const disAll = dis + 34 * wq * smoothstep(30, 60, north) * (1 - smoothstep(400, 430, north));
      if (disAll > 0) {
        const ci = i >> 2, cj = j >> 2, fi = (i & 3) * 0.25, fj = (j & 3) * 0.25, c0 = cj * NC + ci;
        const a = DN[c0] + (DN[c0 + 1] - DN[c0]) * fi, b = DN[c0 + NC] + (DN[c0 + NC + 1] - DN[c0 + NC]) * fi;
        north += disAll * (a + (b - a) * fj);
      }
      // schist tors along the crest (none on the ridge spot's pad)
      if (north > 395 && D[k] > 0.3) {
        const tor = 7 * smoothstep(0.3, 0.6, D[k]) * smoothstep(395, 425, north) * smoothstep(40, 70, Math.hypot(x - RIDGE.x, z - RIDGE.z));
        north += tor;
        if (tor > 2.5) flags[k] |= F.ROCK;
      }
      // the stream gully down the west flank (a V, its floor never below the river flats)
      const tg = Math.abs(x - gxz) / 150;
      let gully = 0;
      if (tg < 1) { gully = Math.min(gD * (1 - tg) * (1 - tg), Math.max(0, north - 3)); north -= gully; }
      // the far side: a steep forested wall cut by spurs and gullies
      let hh = north;
      if (up < 70) {
        const zb = rz - 26, u = clamp((zb - z) / (zb + 1024), 0, 1);
        const cut = 1 - Math.abs(FS[k]);
        const south = 2.2 + 225 * u * (1.12 - 0.12 * u) + 55 * u * (cut * cut - 0.45) + 6 * D[k] * smoothstep(0, 0.15, u);
        hh = lerp(Math.max(1.2, south), north, smoothstep(-10, 60, up));
      }
      H0[k] = hh;
      // terraces: on the shelf and the slope under it, not up the ridge face, not in the gully or on the spur crest
      const edge = 8 * M[k];
      const band = smoothstep(126, 146, hh + edge) * (1 - smoothstep(266, 274, hh + edge));
      // (one terraced hillside, round the Terraces spot: the rest of the shelf is open grazing)
      const sides = smoothstep(-540, -470, x + 40 * M[k]) * (1 - smoothstep(-150, -80, x + 40 * M[k])) * smoothstep(0.35, 0.6, tg) * (1 - spur / 34 * smoothstep(0.5, 0.2, Math.abs(ds)));
      tmask[k] = band * sides * smoothstep(40, 90, up);              // (none on the far side of the river)
      // cliff bands: in the gorge, on the far wall and in patches on the ridge face
      const cm = smoothstep(0.08, 0.32, C[k]);
      if (cm > 0) {
        const gorge = up > 50 ? smoothstep(22, 40, hh) * (1 - smoothstep(110, 128, hh)) : 0;
        const face = up > 1000 ? smoothstep(295, 310, hh) * (1 - smoothstep(392, 405, hh)) * smoothstep(90, 130, Math.abs(x + 165)) : 0;
        // (none where the trail comes down to the bridge)
        const nearBridge = up > 50 ? 1 - smoothstep(60, 110, Math.abs(x - BRIDGE_X)) : 0;
        cmask[k] = cm * Math.max(gorge, face) * (1 - nearBridge);
      }
    }
  }
  // ---------- 2. cliff bands and terraces ----------
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, m = tmask[k], c = cmask[k];
      if (m <= 0.001 && c <= 0.001) { h[k] = H0[k]; continue; }
      const gx = (H0[k + 1] - H0[k - 1]) / (2 * CELL), gz = (H0[k + N] - H0[k - N]) / (2 * CELL);
      const sl = Math.sqrt(gx * gx + gz * gz);
      let v = H0[k];
      if (c > 0.001) v = lerp(v, terrace(v, 11, 3.5, Math.max(sl, 0.05)), 0.7 * c);
      if (m > 0.001) v = lerp(v, lerp(terrace(v, STEP, RISER, Math.max(sl, 0.05)), v, clamp(0.085 / Math.max(sl, 0.01), KEEP, 0.6)), smoothstep(0.2, 0.8, m));
      h[k] = v;
    }
  }
  for (let i = 0; i < N; i++) { h[i] = H0[i]; h[(N - 1) * N + i] = H0[(N - 1) * N + i]; h[i * N] = H0[i * N]; h[i * N + N - 1] = H0[i * N + N - 1]; }
  // hills round the edge of the map (the Modi Khola leaves through its own gorge)
  edgeRim(A, { keep: (x, z) => smoothstep(40, 110, Math.abs(z - riverZ(x))) });
  // ---------- 3. the Modi Khola and the gully stream ----------
  const riverCtrl = [];
  for (let x = -1100; x <= 1100; x += 80) riverCtrl.push({ x, z: riverZ(x) });
  const river = resampleSpline(riverCtrl, 4);
  stampPolyline(grid, river, 34, (idx, d) => {
    const i = idx % N, Wd = 13 + 4 * Math.sin((X0 + i * CELL) / 160);
    if (d < Wd) h[idx] = Math.min(h[idx], lerp(-2.8, 0.3, smoothstep(Wd * 0.4, Wd, d)));
    else h[idx] = Math.min(h[idx], lerp(0.3, h[idx], smoothstep(Wd, 34, d)));
    if (d > Wd - 2 && d < Wd + 9 + 4 * M[idx]) flags[idx] |= F.SHELL;          // boulder banks
  });
  features.push({ type: 'river', name: 'Modi Khola', points: polyToPoints(river, 3), width: 30 });
  const streamCtrl = [];
  for (let z = 720; z >= -640; z -= 40) streamCtrl.push({ x: gullyX(z), z });
  streamCtrl.push({ x: gullyX(-700), z: riverZ(gullyX(-700)) });
  const stream = resampleSpline(streamCtrl, 4);
  stream.halfWidth = 1.5;
  {
    // a bed following the gully floor, always falling
    const bed = new Float32Array(stream.n);
    for (let q = 0; q < stream.n; q++) bed[q] = heightAtGrid(h, stream.x[q], stream.z[q]);
    for (let q = 1; q < stream.n; q++) bed[q] = Math.min(bed[q], bed[q - 1] - 0.05);
    const step = stream.length / (stream.n - 1);
    stampPolyline(grid, stream, 7, (idx, d, t) => {
      const q = Math.min(stream.n - 1, Math.round(t / step)), b = Math.max(0.4, bed[q] - 0.6);
      h[idx] = lerp(b, Math.max(b, h[idx]), smoothstep(1.2, 7, d));
      if (d < 4 + 2 * M[idx]) flags[idx] |= F.SHELL;
    });
  }
  features.push({ type: 'creek', name: 'Gully stream', points: polyToPoints(stream, 3), width: 3 });
  // ---------- 4. trails ----------
  // (the bridge's anchors take the banks' own heights, before the trails are cut up to them)
  const rzb = riverZ(BRIDGE_X);
  const b0 = { x: BRIDGE_X, z: rzb + 44 }, b1 = { x: BRIDGE_X, z: rzb - 36 };
  const bank0 = heightAtGrid(h, b0.x, b0.z), bank1 = heightAtGrid(h, b1.x, b1.z);
  // the stone trail through the village, across the shelf
  const village = [
    { x: -470, z: 160 }, { x: -380, z: 200 }, { x: -280, z: 180 }, { x: -190, z: 210 }, { x: -100, z: 190 }, { x: -20, z: 210 },
    { x: 60, z: 180 }, { x: 140, z: 200 }, { x: 220, z: 165 }, { x: 300, z: 145 }, { x: 380, z: 125 }, { x: 450, z: 110 }, { x: 515, z: 88 },
  ];
  const villageTrail = road(A, village, false, resampleSpline);
  features.push({ type: 'road', name: 'Village trail', surface: 'gravel', points: polyToPoints(villageTrail, 2), width: 4.4 });
  // the zig-zag trail from the village to the bridge
  const zz = [{ x: 220, z: 165 }, { x: 200, z: 100 }, { x: 175, z: 35 }];
  const legs = [[420, -45], [190, -135], [430, -225], [200, -310], [440, -395], [210, -475], [400, -540], [230, -590], [380, -628]];
  for (const [x, z] of legs) zz.push({ x, z });
  zz.push({ x: BRIDGE_X, z: b0.z });
  const zigzag = road(A, zz, false, resampleSpline);
  features.push({ type: 'road', name: 'Zig-zag trail', surface: 'gravel', points: polyToPoints(zigzag, 2), width: 4.4 });
  // up the far side from the bridge into the forest
  const far = [{ x: BRIDGE_X, z: b1.z }, { x: BRIDGE_X + 50, z: rzb - 48 }, { x: BRIDGE_X + 160, z: rzb - 72 }, { x: BRIDGE_X + 260, z: rzb - 110 },
    { x: BRIDGE_X + 170, z: rzb - 150 }, { x: BRIDGE_X + 70, z: rzb - 190 }, { x: BRIDGE_X + 140, z: rzb - 240 }];
  const farTrail = road(A, far, false, resampleSpline);
  features.push({ type: 'road', name: 'Far trail', surface: 'gravel', points: polyToPoints(farTrail, 2), width: 4.4 });
  // ---------- 5. places ----------
  const rnd = mulberry32(hashSeed(seed, 31));
  // the suspension bridge: its two anchors on the banks, a little up out of the flood
  const by0 = flattenPad(h, grid, b0, 5, 6, Math.max(2, bank0)), by1 = flattenPad(h, grid, b1, 5, 6, Math.max(2, bank1));
  features.push({ type: 'suspensionBridge', name: 'Suspension bridge', x0: round1(b0.x), z0: round1(b0.z), y0: round1(by0 + 1), x1: round1(b1.x), z1: round1(b1.z), y1: round1(by1 + 1) });
  // the gompa above the village, at the foot of the ridge face
  const gompa = { x: -60, z: 385 }, gompaYaw = 0.08;
  const gompaY = flattenRect(h, grid, gompa, 13, 10, gompaYaw, 10);
  features.push({ type: 'gompa', name: 'Gompa', x: gompa.x, z: gompa.z, y: round1(gompaY), yaw: gompaYaw, w: 16, d: 12 });
  // the stupa on the spur
  const stupa = { x: round1(spurX(70)), z: 70 };
  const stupaY = flattenPad(h, grid, stupa, 8, 9);
  features.push({ type: 'stupa', name: 'Stupa', x: stupa.x, z: stupa.z, y: round1(stupaY) });
  // where nothing may stand: the launch spots and the first stretch of each throw
  const lanes = SITES.filter((d) => !d.road).map((d) => {
    const L = Math.hypot(d.aim.x - d.x, d.aim.z - d.z);
    return { x0: d.x, z0: d.z, x1: d.x + ((d.aim.x - d.x) / L) * 170, z1: d.z + ((d.aim.z - d.z) / L) * 170 };
  });
  const laneDist = (x, z) => Math.min(...lanes.map((l) => distToSegment(x, z, l.x0, l.z0, l.x1, l.z1)));
  const trailPts = [villageTrail, zigzag].flatMap((pl) => Array.from({ length: pl.n }, (_, q) => ({ x: pl.x[q], z: pl.z[q] })));
  const trailDist = (x, z) => { let b = Infinity; for (const p of trailPts) { const d = Math.hypot(p.x - x, p.z - z); if (d < b) b = d; } return b; };
  // the village: stone houses, lodges and tin sheds on the shelf, most of them near the trail
  const houses = [];
  for (let zq = 85; zq <= 345; zq += 26) {
    for (let xq = -440; xq <= 470; xq += 30) {
      const hx = xq + (rnd() - 0.5) * 18, hz = zq + (rnd() - 0.5) * 14;
      const roll = rnd(), kind = roll < 0.2 ? 'lodge' : roll < 0.36 ? 'tin' : 'stone';
      const w = kind === 'lodge' ? 12 + rnd() * 3 : kind === 'tin' ? 5 + rnd() * 2 : 7 + rnd() * 3;
      const dd = kind === 'lodge' ? 9 + rnd() * 2 : kind === 'tin' ? 4 + rnd() * 1.5 : 5.5 + rnd() * 2;
      const yaw = Math.PI + (rnd() - 0.5) * 0.35;                       // (the front, local +Z, looks down the valley at the range)
      const keep = rnd();
      const td = trailDist(hx, hz);
      if (keep > (td < 40 ? 0.75 : 0.28)) continue;                      // denser along the trail
      if (td < Math.max(w, dd) / 2 + 5) continue;
      const ii = Math.round((hx - X0) / CELL), jj = Math.round((hz - X0) / CELL), k = jj * N + ii;
      if (H0[k] < 244 || H0[k] > 272) continue;
      const g1 = Math.hypot(H0[k + 3] - H0[k - 3], H0[k + 3 * N] - H0[k - 3 * N]) / 12;
      if (g1 > 0.22) continue;
      if (Math.abs(hx - gullyX(hz)) < 170 || Math.hypot(hx - stupa.x, hz - stupa.z) < 30) continue;
      if (Math.abs(hx - gompa.x) < 34 && Math.abs(hz - gompa.z) < 30) continue;
      if (laneDist(hx, hz) < Math.max(w, dd) / 2 + 12 || lanes.some((l) => Math.hypot(l.x0 - hx, l.z0 - hz) < 36)) continue;
      if (houses.some((o) => Math.hypot(o.x - hx, o.z - hz) < (Math.max(o.w, o.d) + Math.max(w, dd)) / 2 + 6)) continue;
      if (houses.length >= 44) continue;
      const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 1.5, dd / 2 + 1.5, yaw, 5);
      houses.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(dd), kind });
    }
  }
  features.push({ type: 'village', name: 'Ghandruk', houses });
  // prayer flags: across the trail, between houses, on the ridge and from the top of the stupa
  const lines = [];
  const line = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); if (L >= 20 && L <= 60) lines.push({ a: { x: round1(ax), z: round1(az) }, b: { x: round1(bx), z: round1(bz) } }); };
  for (const q of [30, 70, 110, 150, 190, 230]) {
    if (q + 1 >= villageTrail.n) break;
    const dx = villageTrail.x[q + 1] - villageTrail.x[q - 1], dz = villageTrail.z[q + 1] - villageTrail.z[q - 1], L = Math.hypot(dx, dz);
    const nx = -dz / L, nz = dx / L;
    line(villageTrail.x[q] + nx * 13, villageTrail.z[q] + nz * 13, villageTrail.x[q] - nx * 13, villageTrail.z[q] - nz * 13);
  }
  let pairs = 0;
  for (let a = 0; a < houses.length && pairs < 4; a += 3) {
    for (let b = a + 1; b < houses.length; b++) {
      const L = Math.hypot(houses[a].x - houses[b].x, houses[a].z - houses[b].z);
      if (L > 24 && L < 50) { line(houses[a].x, houses[a].z, houses[b].x, houses[b].z); pairs++; break; }
    }
  }
  line(-260, 745, -215, 760); line(-110, 760, -60, 745);
  for (let k = 0; k < 4; k++) { const t = 0.5 + k * Math.PI / 2; line(stupa.x, stupa.z, stupa.x + Math.cos(t) * 28, stupa.z + Math.sin(t) * 28); }
  features.push({ type: 'prayerFlags', name: 'Prayer flags', lines });
  // mani walls beside the trail (on its uphill side, a few metres off)
  for (const [q0, len] of [[50, 6], [170, 7]]) {
    if (q0 + len >= villageTrail.n) continue;
    const pts = [];
    for (let q = q0; q <= q0 + len; q++) {
      const dx = villageTrail.x[q + 1] - villageTrail.x[q - 1], dz = villageTrail.z[q + 1] - villageTrail.z[q - 1], L = Math.hypot(dx, dz);
      pts.push({ x: round1(villageTrail.x[q] - (dz / L) * 4.2), z: round1(villageTrail.z[q] + (dx / L) * 4.2) });
    }
    features.push({ type: 'maniWall', name: 'Mani wall', points: pts });
  }
  // forest: rhododendron on the ridge and the upper slopes, pine and alder lower down and over the river, bamboo by
  // the water and in the gully. Undergrowth (scrub) under most of it. Nothing in the launch lanes or the village.
  const patches = [
    ['rhododendron', -620, 700, 115], ['rhododendron', -380, 760, 85], ['rhododendron', 60, 760, 90], ['rhododendron', 330, 700, 120],
    ['rhododendron', 680, 640, 115], ['rhododendron', -830, 520, 95], ['rhododendron', 860, 450, 90], ['rhododendron', -420, 540, 70],
    ['rhododendron', 150, 540, 70], ['rhododendron', 520, 500, 75], ['rhododendron', -60, 900, 110], ['rhododendron', 420, 920, 120],
    ['rhododendron', -520, 940, 110], ['rhododendron', 850, 880, 100],
    ['pine', -860, 120, 90], ['pine', 840, 20, 90], ['pine', -780, -280, 100], ['pine', 820, -330, 95], ['pine', -620, -900, 120],
    ['pine', 320, -930, 120], ['pine', 820, -900, 110], ['pine', -250, -940, 90], ['pine', -160, -420, 70], ['pine', 700, -480, 75],
    ['alder', -330, -470, 75], ['alder', 120, -490, 70], ['alder', 470, -560, 60], ['alder', -880, -560, 80], ['alder', -40, -860, 90],
    ['alder', 640, -780, 70], ['alder', -420, -280, 55], ['alder', 860, -620, 70],
    ['bamboo', -420, -655, 45], ['bamboo', 120, -665, 40], ['bamboo', 620, -670, 45], ['bamboo', -570, -60, 50], ['bamboo', -580, -360, 55],
    ['bamboo', -870, -690, 50],
  ];

  const NAME = { rhododendron: 'Rhododendron forest', pine: 'Pine forest', alder: 'Alder wood', bamboo: 'Bamboo' };
  for (const [species, x, z, r] of patches) {
    if (laneDist(x, z) < r + 14) continue;
    if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < r + 10)) continue;
    if (Math.abs(x - BRIDGE_X) < r + 30 && Math.abs(z - rzb) < r + 50) continue;
    features.push({ type: 'forest', name: NAME[species], species, x, z, r });
    const under = species === 'alder' ? 0.6 : 0.85;
    stampDisc(grid, x, z, r + 10, (idx, d) => {
      if (d < r * under + 14 * M[idx] && h[idx] > 0.5) flags[idx] |= F.SCRUB;
    });
  }
  // ---------- 6. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.road) {
      // the point on the zig-zag, well down from the village, with the longest straight stretch ahead, going down
      let best = -Infinity, pick = null;
      for (let q = 20; q < zigzag.n - 12; q++) {
        const y = heightAtGrid(h, zigzag.x[q], zigzag.z[q]);
        if (y < 120 || y > 215) continue;
        if (heightAtGrid(h, zigzag.x[q + 3], zigzag.z[q + 3]) > y - 0.5) continue;    // (heading down the trail)
        if (laneDist(zigzag.x[q], zigzag.z[q]) < 30) continue;
        const sc = y * 0.01 + Math.hypot(zigzag.x[q + 8] - zigzag.x[q], zigzag.z[q + 8] - zigzag.z[q]) * 0.02;
        if (sc > best) { best = sc; pick = q; }
      }
      const q = pick || 40;
      const hd = Math.atan2(-(zigzag.x[q + 3] - zigzag.x[q]), -(zigzag.z[q + 3] - zigzag.z[q]));
      sites.push(site(h, { ...d, x: zigzag.x[q], z: zigzag.z[q], heading: hd }));
      continue;
    }
    flattenPad(h, grid, { x: d.x, z: d.z }, 6, 9);
    sites.push(site(h, d));
  }
  // ---------- 7. ground ----------
  const out = finishArea(A, {
    sites, roads: A.roads, waters: [stream], paddocks: [],
    classify(idx, x, z, hh, sl) {
      const m = tmask[idx];
      if (m > 0.5) return sl > 0.45 ? G.rock : G.pasture;      // dry stone walls; millet and mustard on the treads
      const rz = RZ[idx % N];
      if (hh < 3.2 && z < rz + 60 && z > rz - 60) return G.sand;   // glacial silt by the river
      if (z < rz - 30) return sl > 1.15 ? G.rock : M[idx] > -0.3 ? G.scrub : G.longGrass;   // the far wall: forest, a few crags
      if (sl > 0.92) return G.rock;                            // cliff bands and crags
      if (sl > 0.7 && cmask[idx] > 0.3) return G.rock;
      // rhododendron undergrowth in patches up on the ridge (not in the ridge spot's lane)
      if (hh > 365 && M[idx] > 0.2 && distToSegment(x, z, RIDGE.x, RIDGE.z, RIDGE.aim.x, RIDGE.aim.z) > 34) return G.scrub;
      return G.longGrass;                                      // hill grass, bracken and forest floor
    },
  });
  out.areaData = { tmask };
  return out;
}

// The look: clear high-altitude light, milky glacial water, the Himalaya on the horizon.
export const LOOK = {
  palette: {
    0: 0x9a9a4a,   // pasture -> terrace crops: millet gold-green
    1: 0x6e7a44,   // long grass -> hill grass and bracken
    2: 0x5a4a38,   // mud -> wet trail mud
    3: 0xa8a49a,   // sand -> glacial silt
    4: 0x8a8780,   // rock -> grey schist, dry stone walls
    5: 0x3e4a2e,   // scrub -> rhododendron undergrowth
    6: 0xb8b4a8,   // shell -> glacial boulders and shingle
    7: 0x6a6a62,   // mudflat -> river bed
    8: 0x9a948a,   // gravel -> stone trail
    9: 0x3e4044,   // asphalt (none here)
    10: 0x8fb0b0,  // water: milky glacial grey-green
    11: 0xe8e4d4,  // road paint
    12: 0x86903c,  // greener millet rows
    13: 0x8a7a5a,  // worn
  },
  sea: [0xa8c4c0, 0x8fb0b0, 0x6a9296],
  ring: { grass: 0x44502e, high: 0x5c6046, sand: 0x9e9a8e, shallow: 0x8fb0b0 },
  // the land beyond the square: high and rugged, with the Modi Khola's gorge running on through it
  outer: (x, z, n2) => {
    const r = 1 - Math.abs(n2.fbm(x / 520, z / 520, 3));
    const hill = 210 + 290 * r * r + 60 * n2.noise(x / 230, z / 230);
    const v = Math.exp(-(((z + 700) / 200) ** 2)) * smoothstep(1000, 1150, Math.abs(x));
    return lerp(hill, -6, v);
  },
  // sd: degrees, 0 = toward -Z (across the gorge). The Annapurna range in front, forested ridges behind.
  skyline: (sd, n2, a) => {
    const ad = Math.abs(sd);
    const front = 1 - smoothstep(80, 112, ad);
    const ridge = 0.5 + 0.5 * n2.fbm(a * 6, 2.3, 4);
    const peaks = Math.pow(Math.abs(n2.noise(a * 26, 1.7)), 0.7);
    const g = (c, w) => Math.exp(-(((sd - c) / w) ** 2));
    // the main range, Annapurna South's massif (left of centre), Hiunchuli, and Machhapuchhre's fishtail (right)
    const range = 650 + 900 * ridge * ridge + 380 * peaks * ridge;
    const massif = 1250 * g(-24, 11) + 650 * g(-8, 5) + 500 * g(-40, 8);
    const fishtail = 700 * g(27, 7) + 520 * g(25.2, 1.1) + 460 * g(29, 1.0);
    const hi = range * smoothstep(100, 60, ad) + massif + fishtail;
    const back = 230 + 260 * ridge * ridge + 90 * peaks * ridge;
    const hgt = lerp(back, Math.max(back, hi), front);
    const snow = hgt > 1050 ? (hgt - 950) * front : 0;
    return { h: hgt, snow, haze: lerp(0.55, 0.32, front) };
  },
  hills: { near: 0x4e5c66, far: 0x6e7c88, haze: 0xc6d6e6, snow: 0xf2f6fc },
  sky: { cloudLift: 750, top: 0x2a62b4, horizon: 0xdbe6f0, fog: 0xcad8e4, near: 600, far: 4000, sunDir: [0.66, 0.68, -0.32],
    sun: 0xfff2dc, sunI: 2.6, hemiSky: 0xd4e2f4, hemiGround: 0x5e5a40, hemiI: 1.0 },
  tint: { high: [340, 440] },
};
