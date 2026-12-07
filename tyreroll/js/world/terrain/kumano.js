// Kumano: a terraced valley in the hills of the Kii Peninsula, Japan, in autumn (inspired by the senmaida, the
// "thousand paddies", of the Kumano hills). Pure data (no THREE), deterministic.
//
// Layout (x east, z; downhill toward -Z):
//   +Z ............ a cedar-forested ridge, ~270 m, along z ~ 700-800
//   the bowl ...... an amphitheatre of rice terraces, |x| < ~470, from ~210 m down to the valley floor (z ~ -440).
//                   Harvested and golden; a few low paddies still hold water. Stone and grass banks between them.
//   the spurs ..... forested ridges either side (x ~ ±600), a pagoda on the east one, a shrine on the west shoulder
//                   with a line of red torii down a stone path into the terraces.
//   valley floor .. the village and the valley road (z ~ -480), a persimmon farm on the west side, the river
//                   (z ~ -650) under a red bridge, and the forested hills beyond it to the -Z edge.
//   mountain road . climbs the east side in switchbacks from the village to the ridge.
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1 } from './geom.js';
import { smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, terrace, flattenPad, flattenRect, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable } from './build.js';

export const STEP = 4.0;          // m: one terrace (finer than this the ground mesh, 4 m squares over most of the bowl, cannot show the banks)
const RISER = 3.0;                // m: how wide (across) the bank between two treads is

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'kmSenmaida', name: 'Thousand Paddies', difficulty: 1, theme: 'paddies', x: 0, z: 455, aim: { x: 10, z: -420 },
    description: 'The top of the bowl. Straight down a thousand golden terraces, one bank at a time, and into the village.' },
  { id: 'kmShrine', name: 'Shrine Steps', difficulty: 2, theme: 'shrine', x: -300, z: 560, aim: { x: -170, z: -380 },
    description: 'From the little shrine on the shoulder, down the path under the red torii and out across the paddies.' },
  { id: 'kmPagoda', name: 'Pagoda Spur', difficulty: 3, theme: 'pagoda', x: 420, z: 470, aim: { x: 300, z: -440 },
    description: 'Off the spur by the old pagoda. The terraces drop away fast on this side. Lanterns all the way down.' },
  { id: 'kmCedar', name: 'Cedar Ridge', difficulty: 4, theme: 'cedar', x: 640, z: 700, aim: { x: 560, z: -300 },
    description: 'A lane through the tall cedars, then a long fall down the east ridge to the river road. Mind the trunks.' },
  { id: 'kmPersimmon', name: 'Persimmon Farm', difficulty: 2, theme: 'farm', x: -560, z: 300, aim: { x: -430, z: -460 },
    description: 'Down the west side into the persimmon trees, the drying racks and the farmhouse yard.' },
  { id: 'kmRoad', name: 'Mountain Road', difficulty: 3, theme: 'road', road: true, x: 0, z: 0,
    description: 'Start on the mountain road and see how many hairpins she can follow before the terraces take her.' },
];

// downhill profile of the north hill along s = z + bowl(x): [s, height]
const PROFILE = [
  [-1100, 3], [-470, 3], [-420, 6], [-360, 14], [-280, 30], [-160, 58], [-20, 92], [120, 128], [260, 163],
  [400, 198], [520, 228], [620, 252], [720, 268], [800, 272], [900, 262], [1100, 248], [1500, 240],
];
const PF = -1100, PT = 1500;

export function buildKumano(seed) {
  const A = startArea(seed);
  const { h, flags, grid, n2, features } = A;
  const prof = monotoneTable(PROFILE, PF, PT, 1);
  const P = (s) => { const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0; return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
  const riverZ = (x) => -652 + 18 * Math.sin(x / 210 + 0.6) + 9 * Math.sin(x / 83);
  const bowl = (x) => -150 * Math.exp(-((x / 330) ** 2));          // the middle of the bowl lies further up the hill
  // ---------- 1. the smooth hill ----------
  const H0 = new Float32Array(N * N);
  const tmask = new Float32Array(N * N);   // where terraces are cut, 0..1
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i;
      const ax = Math.abs(x);
      // where the terraces are cut, the hill's small bumps are mostly smoothed away: terraces follow the contours, and
      // bumpy contours made every bank meet a run at its own slant (20-40 degrees, all one way for a stretch), so the
      // tyre kept turning while the treads looked level. Real terraced bowls run in long, smooth arcs.
      // (the terraced rice bowl is the middle of the hill only, round the Senmaida spot: the rest is open hillside)
      const inBowl = 1 - smoothstep(170, 250, ax + 30 * n2.noise(x / 120, z / 120 + 2));
      const flank = smoothstep(-470, -400, z) * (1 - smoothstep(-160, -60, z)) * (1 - smoothstep(820, 900, ax));
      const calm = 1 - 0.8 * Math.max(inBowl, flank);
      const warp = 24 * calm * n2.fbm(x / 260, z / 260, 2);
      const s = z + bowl(x) + warp;
      // spurs either side of the bowl, rising toward the ridge
      const spur = 70 * smoothstep(360, 640, ax) * smoothstep(-470, 60, z) * (1 - 0.35 * smoothstep(700, 1000, ax));
      let north = P(s) + spur;
      north += calm * (4 + 10 * smoothstep(40, 200, north)) * n2.fbm(x / 140 + 3.1, z / 140, 3);
      // the valley floor and the river, and the hills beyond it
      const rz = riverZ(x);
      const plain = 3.2 + 0.8 * n2.noise(x / 90, z / 90);
      let hh = Math.max(plain, north);
      if (z < rz + 40) {
        // (spurs and gullies running down to the river, so the far bank is a row of forested ridges, not one face)
        const up = Math.pow(smoothstep(rz - 40, -1024, z), 0.85), cut = 1 - Math.abs(n2.noise(x / 150 + 4.2, z / 380));
        const south = 3 + 150 * up + 70 * up * (cut * cut - 0.45) + 14 * n2.fbm(x / 160, z / 160 + 7, 3) * smoothstep(rz - 40, rz - 140, z);
        hh = lerp(Math.max(plain, south), hh, smoothstep(rz - 20, rz + 40, z));
      }
      H0[k] = hh;
      // terraces: in the middle of the bowl, between the floor and the forest
      const low = smoothstep(5, 9, hh), high = 1 - smoothstep(200, 214, hh + 8 * n2.noise(x / 70, z / 70));
      tmask[k] = inBowl * low * high;
    }
  }
  // ---------- 2. terraces (flat treads, banks between) ----------
  for (let j = 1; j < N - 1; j++) {
    for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, m = tmask[k];
      if (m <= 0.001) { h[k] = H0[k]; continue; }
      const gx = (H0[k + 1] - H0[k - 1]) / (2 * CELL), gz = (H0[k + N] - H0[k - N]) / (2 * CELL);
      const sl = Math.sqrt(gx * gx + gz * gz);
      const T = terrace(H0[k], STEP, RISER, Math.max(sl, 0.05));
      h[k] = lerp(H0[k], T, smoothstep(0.2, 0.8, m));
    }
  }
  for (let i = 0; i < N; i++) { h[i] = H0[i]; h[(N - 1) * N + i] = H0[(N - 1) * N + i]; h[i * N] = H0[i * N]; h[i * N + N - 1] = H0[i * N + N - 1]; }
  // paddies that still hold water: whole treads, the low ones, picked by terrace and by stretch along it
  const wet = (k, x, z) => {
    const m = tmask[k];
    if (m < 0.9 || H0[k] > 95) return false;
    const lev = Math.floor(H0[k] / STEP), seg = Math.floor((Math.atan2(x, z + 300) * 180) / Math.PI / 9);
    const r = (((lev * 73856093) ^ (seg * 19349663) ^ 0x5bd1e995) >>> 0) % 1000;
    return r < 230;
  };
  for (let j = 2; j < N - 2; j++) {
    const z = X0 + j * CELL;
    for (let i = 2; i < N - 2; i++) {
      const k = j * N + i, x = X0 + i * CELL;
      if (!wet(k, x, z)) continue;
      // a tread cell: level with its neighbours (not on a bank)
      const d = Math.max(Math.abs(h[k + 1] - h[k]), Math.abs(h[k - 1] - h[k]), Math.abs(h[k + N] - h[k]), Math.abs(h[k - N] - h[k]));
      if (d < 0.25) flags[k] |= F.PADDY;
    }
  }
  // hills round the edge of the map (the river leaves through its own valley)
  edgeRim(A, { keep: (x, z) => smoothstep(40, 110, Math.abs(z - riverZ(x))) });
  // ---------- 3. the river ----------
  const riverCtrl = [];
  for (let x = -1100; x <= 1100; x += 80) riverCtrl.push({ x, z: riverZ(x) });
  const river = resampleSpline(riverCtrl, 4);
  stampPolyline(grid, river, 26, (idx, d) => {
    const W = 15 + 3 * Math.sin(idx * 0.0003);
    if (d < W) h[idx] = Math.min(h[idx], lerp(-2.6, 0.4, smoothstep(W * 0.45, W, d)));
    else h[idx] = Math.min(h[idx], lerp(0.4, h[idx], smoothstep(W, 26, d)));
    if (d > W - 3 && d < W + 4) flags[idx] |= F.SHELL;                      // river shingle along the edges
  });
  features.push({ type: 'river', name: 'Kitayama River', points: polyToPoints(river, 3), width: 30 });
  // ---------- 4. roads ----------
  const valley = [];
  for (let x = -1080; x <= 1080; x += 60) valley.push({ x, z: riverZ(x) + 175 + 10 * Math.sin(x / 170) });
  const valleyRoad = road(A, valley, true, resampleSpline);
  features.push({ type: 'road', name: 'Valley road', surface: 'sealed', points: polyToPoints(valleyRoad, 2), width: 6.4 });
  const mtn = [
    { x: 520, z: -470 }, { x: 610, z: -400 }, { x: 760, z: -330 }, { x: 800, z: -250 }, { x: 700, z: -170 }, { x: 640, z: -90 },
    { x: 700, z: -10 }, { x: 820, z: 60 }, { x: 860, z: 150 }, { x: 780, z: 230 }, { x: 700, z: 300 }, { x: 720, z: 400 },
    { x: 830, z: 470 }, { x: 880, z: 560 }, { x: 820, z: 650 }, { x: 760, z: 760 }, { x: 800, z: 880 }, { x: 860, z: 1060 },
  ];
  const mtnRoad = road(A, mtn, true, resampleSpline);
  features.push({ type: 'road', name: 'Mountain road', surface: 'sealed', points: polyToPoints(mtnRoad, 2), width: 6.4 });
  // farm paths: one down the west of the bowl, one across the foot of the terraces
  const path1 = road(A, [{ x: -330, z: 545 }, { x: -300, z: 380 }, { x: -260, z: 220 }, { x: -230, z: 60 }, { x: -210, z: -120 }, { x: -200, z: -300 }, { x: -190, z: valley[17].z + 6 }], false, resampleSpline);
  features.push({ type: 'road', name: 'Shrine path', surface: 'gravel', points: polyToPoints(path1, 2), width: 4.2 });
  // ---------- 5. places ----------
  // the shrine on the west shoulder; the pagoda on the east spur; the farmhouse on the west side of the floor
  const shrine = { x: -320, z: 600 };
  const shrineY = flattenPad(h, grid, shrine, 16, 12);
  stampDisc(grid, shrine.x, shrine.z, 14, (idx) => { flags[idx] |= F.SHELL; });          // raked gravel
  // (its front, local +Z, looks down the path through the torii: review 12)
  const shrineYaw = Math.atan2(path1.x[0] - shrine.x, path1.z[0] - shrine.z);
  features.push({ type: 'shrineSite', name: 'Shrine', x: shrine.x, z: shrine.z, y: round1(shrineY), yaw: Math.round(shrineYaw * 1000) / 1000 });
  const torii = [];
  for (let k = 0; k < 10; k++) {
    const t = (k + 1) / 11, q = Math.min(path1.n - 2, Math.round(t * 0.42 * (path1.n - 1)));
    const yaw = Math.atan2(-(path1.x[q + 1] - path1.x[q]), -(path1.z[q + 1] - path1.z[q]));
    torii.push({ x: round1(path1.x[q]), z: round1(path1.z[q]), yaw: Math.round(yaw * 1000) / 1000 });
  }
  features.push({ type: 'toriiRow', name: 'Torii path', gates: torii });
  const pagoda = { x: 470, z: 410 };
  const pagodaY = flattenPad(h, grid, pagoda, 9, 10);
  features.push({ type: 'pagodaSite', name: 'Pagoda', x: pagoda.x, z: pagoda.z, y: round1(pagodaY), yaw: 0.4 });
  const farm = { x: -470, z: -380 };
  const farmY = flattenRect(h, grid, farm, 24, 16, 0.12, 10);
  features.push({ type: 'farmhouseSite', name: 'Farmhouse', x: farm.x, z: farm.z, y: round1(farmY), yaw: 0.12, w: 14, d: 10 });
  features.push({ type: 'orchard', name: 'Persimmon orchard', x: -470, z: -250, r: 90 });
  // the village: houses along the valley road
  const houses = [];
  const rnd = mulberry32(hashSeed(seed, 31));
  for (let q = 4; q < valleyRoad.n - 4; q += 3) {
    const x = valleyRoad.x[q], z = valleyRoad.z[q];
    if (x < -260 || x > 520) continue;
    if (rnd() < 0.42) continue;
    const dx = valleyRoad.x[q + 1] - valleyRoad.x[q - 1], dz = valleyRoad.z[q + 1] - valleyRoad.z[q - 1], L = Math.hypot(dx, dz);
    const side = rnd() < 0.55 ? 1 : -1, off = 15 + rnd() * 6;
    const hx = x - (dz / L) * off * side, hz = z + (dx / L) * off * side;
    if (houses.some((o) => Math.hypot(o.x - hx, o.z - hz) < 22)) continue;
    const yaw = Math.atan2(dx, dz) + Math.PI / 2 + (side < 0 ? Math.PI : 0);      // (the front, local +Z, to the road)
    const w = 9 + rnd() * 4, d = 7 + rnd() * 3;
    const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 2, d / 2 + 2, yaw, 6);
    houses.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(d), kind: rnd() < 0.3 ? 'thatch' : 'tile' });
  }
  features.push({ type: 'village', name: 'Village', houses });
  // the red bridge where the mountain road meets the river (a footbridge to the far bank)
  const bq = river.n >> 1;
  features.push({ type: 'bridge', name: 'Red bridge', x: round1(river.x[bq] + 120), z: round1(riverZ(river.x[bq] + 120)), yaw: 0, len: 40 });
  // bamboo groves on the flanks, cedar forest above the terraces and beyond the river
  const groves = [{ x: -640, z: 120, r: 70 }, { x: 600, z: -120, r: 60 }, { x: -760, z: -260, r: 55 }, { x: 300, z: -800, r: 70 }];
  for (const b of groves) {
    stampDisc(grid, b.x, b.z, b.r + 12, (idx, d) => { if (d < b.r + 10 * n2.noise(idx * 0.0009, d / 14)) flags[idx] |= F.SCRUB; });
    features.push({ type: 'bamboo', name: 'Bamboo grove', x: b.x, z: b.z, r: b.r });
  }
  // ---------- 6. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.road) {
      // the point on the mountain road, well up, with the longest clear view along it, already going down
      let best = -Infinity, pick = null;
      for (let q = 30; q < mtnRoad.n - 12; q++) {
        const y = heightAtGrid(h, mtnRoad.x[q], mtnRoad.z[q]);
        if (y < 150 || y > 230) continue;
        const qx = mtnRoad.x[q - 3], qz = mtnRoad.z[q - 3];
        if (heightAtGrid(h, qx, qz) > y - 1) continue;                     // (heading down the road toward the village)
        const sc = y * 0.01 + Math.hypot(mtnRoad.x[q - 8] - mtnRoad.x[q], mtnRoad.z[q - 8] - mtnRoad.z[q]) * 0.02;
        if (sc > best) { best = sc; pick = q; }
      }
      const q = pick || 60;
      const hd = Math.atan2(-(mtnRoad.x[q - 3] - mtnRoad.x[q]), -(mtnRoad.z[q - 3] - mtnRoad.z[q]));
      sites.push(site(h, { ...d, x: mtnRoad.x[q], z: mtnRoad.z[q], heading: hd }));
      continue;
    }
    flattenPad(h, grid, { x: d.x, z: d.z }, 6, 9);
    sites.push(site(h, d));
  }
  // ---------- 7. ground ----------
  const out = finishArea(A, {
    sites, roads: A.roads, waters: [], paddies: true, paddocks: [],
    classify(idx, x, z, hh, sl) {
      if (sl > 0.85) return G.rock;                                 // stone terrace walls, crags
      const m = tmask[idx];
      if (m > 0.5) return sl > 0.32 ? G.longGrass : G.pasture;      // banks are grass; treads are rice stubble
      if (hh < 5.5 && z < riverZ(x) + 40) return G.sand;            // shingle flats by the river
      if (hh < 8) return G.pasture;                                 // the valley floor: fields and gardens
      return G.longGrass;                                           // the woods (litter and undergrowth) and the susuki
    },
  });
  out.areaData = { tmask, riverZ: null };
  return out;
}
