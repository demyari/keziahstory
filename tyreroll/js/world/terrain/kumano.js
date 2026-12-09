// Kumano: a valley of rice fields in the hills of the Kii Peninsula, Japan, in autumn (inspired by the senmaida, the
// "thousand paddies", of the Kumano hills). Pure data (no THREE), deterministic.
//
// Layout (x east, z; downhill toward -Z):
//   +Z ............ a cedar-forested ridge, ~270 m, along z ~ 700-800
//   the bowl ...... an amphitheatre of rice fields, |x| < ~470, from ~210 m down to the valley floor (z ~ -440).
//                   Harvested and golden, in long bands round the hill with grass between them. (1.26: no steps. The
//                   terraces were 4 m steps a tyre bounced down one at a time, in the air past everything; the player
//                   hated it. The bowl is one smooth slope now, and the bands are only colour.)
//   the floor ..... flooded paddies on the flat valley floor, where runs end in a splash
//   the spurs ..... forested ridges either side (x ~ ±600), a pagoda on the east one, a shrine on the west shoulder
//                   with a line of red torii down a stone path into the fields.
//   valley floor .. the village and the valley road (z ~ -480), a persimmon farm on the west side, the river
//                   (z ~ -650) under a red bridge, and the forested hills beyond it to the -Z edge.
//   mountain road . climbs the east side in switchbacks from the village to the ridge.
//   expressway .... (1.26) comes over the top of the map through a long tunnel under the cedar ridge (x ~ 200), runs
//                   down to a toll plaza, then bends east into a second tunnel under the spur. Straight on from the
//                   plaza, past the guard rail, is a cliff above the paddy bowl: the Toll Road spot starts in the
//                   tunnel (HIGHWAY below).
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1 } from './geom.js';
import { smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, flattenPad, flattenRect, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable } from './build.js';

export const STEP = 4.0;          // m: the height between two bands of the fields round the bowl (colour only: the ground is smooth)

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'kmSenmaida', name: 'Thousand Paddies', difficulty: 1, theme: 'paddies', x: 0, z: 455, aim: { x: 10, z: -420 },
    description: 'The top of the bowl. One long golden roll down through the rice racks and into the village.' },
  { id: 'kmShrine', name: 'Shrine Steps', difficulty: 2, theme: 'shrine', x: -300, z: 560, aim: { x: -170, z: -380 },
    description: 'From the little shrine on the shoulder, down the path under the red torii and out across the paddies.' },
  { id: 'kmPagoda', name: 'Pagoda Spur', difficulty: 3, theme: 'pagoda', x: 420, z: 470, aim: { x: 300, z: -440 },
    description: 'Off the spur by the old pagoda. The fields drop away fast on this side. Lanterns all the way down.' },
  { id: 'kmCedar', name: 'Cedar Ridge', difficulty: 4, theme: 'cedar', x: 640, z: 700, aim: { x: 560, z: -300 },
    description: 'A lane through the tall cedars, then a long fall down the east ridge to the river road. Mind the trunks.' },
  { id: 'kmPersimmon', name: 'Persimmon Farm', difficulty: 2, theme: 'farm', x: -560, z: 300, aim: { x: -430, z: -460 },
    description: 'Down the west side into the persimmon trees, the drying racks and the farmhouse yard.' },
  { id: 'kmRoad', name: 'Mountain Road', difficulty: 3, theme: 'road', road: true, x: 0, z: 0,
    description: 'Start on the mountain road and see how many hairpins she can follow before the fields take her.' },
  // (1.26, the user's idea: start in a highway tunnel, through the traffic, smash the toll booth, off the cliff, down the hill)
  { id: 'kmHighway', name: 'Toll Road', difficulty: 2, theme: 'highway', highway: true, x: 200, z: 860, heading: 0,
    launch: { H: 2.5, L: 12, W: 4 }, roof: 8.5,         // (roof: HIGHWAY.tubeH, the tunnel's height over the road: the aim camera keeps under it)
    spotter: { x: 200, z: 615, up: 11 },                // (the hilltop view: on a pole at the cliff edge, looking up the road into the tunnel)
    description: 'In the expressway tunnel. Out into the traffic, straight through the toll booth, and over the edge.' },
];

// The expressway (1.26): x of the straight down from the top edge; z of the tunnel mouth, the toll plaza and where the
// road starts to bend east; the road's half width and where the cars drive either side of the middle (the Toll Road
// tyre starts on the middle line, between them); the second tunnel's mouth (x). The road falls 16 % through the tunnel (a
// game's road: steep enough for a tyre to get going), easing to 7 % through the plaza.
export const HIGHWAY = { x: 200, top: 1022, portalZ: 780, plazaZ: 664, bendZ: 640, hw: 7.5, lane: 3.6, portal2X: 412, tubeHW: 8.5, tubeH: 8.5 };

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
  const tmask = new Float32Array(N * N);   // where the rice fields are, 0..1
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i;
      const ax = Math.abs(x);
      // in the rice bowl the hill's small bumps are mostly smoothed away, so its bands of fields run round it in long,
      // smooth arcs (when they were terraces, bumpy contours made every bank meet a run at its own slant and the tyre
      // kept turning). The bowl is the middle of the hill only, round the Senmaida spot: the rest is open hillside.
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
      // the fields round the bowl: in the middle of it, between the floor and the forest
      const low = smoothstep(5, 9, hh), high = 1 - smoothstep(200, 214, hh + 8 * n2.noise(x / 70, z / 70));
      tmask[k] = inBowl * low * high;
    }
  }
  // ---------- 2. the ground as it is: no terraces cut into it ----------
  h.set(H0);
  // paddies that still hold water: fields on the flat valley floor (about 34 x 22 m each, picked by a hash), never
  // on the river flats or right by the river
  const wet = (x, z, hh) => {
    if (hh < 3.6 || hh > 7.5 || z < riverZ(x) + 48 || z > -380 || Math.abs(x) > 900) return false;
    const fx = Math.floor((x + 1100) / 34), fz = Math.floor((z + 1100) / 22);
    const u = (x + 1100) / 34 - fx, v = (z + 1100) / 22 - fz;
    if (u < 0.08 || u > 0.92 || v < 0.1 || v > 0.9) return false;            // (the grass bunds between them)
    const r = (((fx * 73856093) ^ (fz * 19349663) ^ 0x5bd1e995) >>> 0) % 1000;
    return r < 520;
  };
  for (let j = 2; j < N - 2; j++) {
    const z = X0 + j * CELL;
    for (let i = 2; i < N - 2; i++) {
      const k = j * N + i, x = X0 + i * CELL;
      if (!wet(x, z, h[k])) continue;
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
  // a farm path down the west of the bowl
  const path1 = road(A, [{ x: -330, z: 545 }, { x: -300, z: 380 }, { x: -260, z: 220 }, { x: -230, z: 60 }, { x: -210, z: -120 }, { x: -200, z: -300 }, { x: -190, z: valley[17].z + 6 }], false, resampleSpline);
  features.push({ type: 'road', name: 'Shrine path', surface: 'gravel', points: polyToPoints(path1, 2), width: 4.2 });
  // the expressway: built to its own grades (a road() follows the hill)
  const mown = buildHighway(A);           // (the slope below the cliff: mown grass, so a landing keeps its way)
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
  // bamboo groves on the flanks, cedar forest above the fields and beyond the river
  const groves = [{ x: -640, z: 120, r: 70 }, { x: 600, z: -120, r: 60 }, { x: -760, z: -260, r: 55 }, { x: 300, z: -800, r: 70 }];
  for (const b of groves) {
    stampDisc(grid, b.x, b.z, b.r + 12, (idx, d) => { if (d < b.r + 10 * n2.noise(idx * 0.0009, d / 14)) flags[idx] |= F.SCRUB; });
    features.push({ type: 'bamboo', name: 'Bamboo grove', x: b.x, z: b.z, r: b.r });
  }
  // ---------- 6. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.highway) { sites.push(site(h, d)); continue; }        // (in the tunnel, on the road: nothing to flatten)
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
      if (sl > 0.85) return G.rock;                                 // crags
      if (mown[idx]) return G.pasture;
      const m = tmask[idx];
      // the fields round the bowl: rice stubble in long bands along the contours, a strip of grass between each two
      // (the look of the terraces, seen from the top, without the steps)
      if (m > 0.5) { const f = hh / STEP - Math.floor(hh / STEP); return f > 0.74 ? G.longGrass : G.pasture; }
      if (hh < 5.5 && z < riverZ(x) + 40) return G.sand;            // shingle flats by the river
      if (hh < 8) return G.pasture;                                 // the valley floor: fields and gardens
      return G.longGrass;                                           // the woods (litter and undergrowth) and the susuki
    },
  });
  out.areaData = { tmask, riverZ: null };
  return out;
}

/**
 * The expressway and its two tunnels, cut into the hill (h) after the other roads. The road's height is designed, not
 * taken from the hill: 16 % down from the top edge through the tunnel, easing to 7 % through the plaza, then
 * 2.5 % down round the bend into the second tunnel. In a tunnel the ground is cut to the road across the tube's width
 * and left as it was beside it (the tube is drawn over the cut, and a lid at the old ground's height over that:
 * props/highway.js); in the open the sides blend back to the hill as a road's do. Straight on from the bend the ground
 * falls away in a cliff. Pushes the road (sealed, for the cars) and a 'highway' feature with what props/highway.js
 * needs to draw it. Returns where the slope below the cliff is (1 per grid point), mown grass.
 */
function buildHighway(A) {
  const { h, grid, flags, features } = A;
  const W = HIGHWAY, X = W.x;
  const ctrl = [
    { x: X, z: W.top }, { x: X, z: 960 }, { x: X, z: 900 }, { x: X, z: 840 }, { x: X, z: W.portalZ }, { x: X, z: 720 }, { x: X, z: W.plazaZ },
    { x: X + 1, z: W.bendZ }, { x: X + 6, z: 622 }, { x: X + 20, z: 608 }, { x: X + 44, z: 600 }, { x: X + 80, z: 597 }, { x: X + 120, z: 597 },
    { x: X + 160, z: 597 }, { x: W.portal2X, z: 597 }, { x: W.portal2X + 30, z: 597 }, { x: W.portal2X + 70, z: 597 },
  ];
  const pl = resampleSpline(ctrl, 4);
  const n = pl.n;
  // the designed height at each sample: by z down the straight, then by distance along the road from the bend
  let sBend = 0;
  for (let k = 0; k < n; k++) if (pl.z[k] >= W.bendZ) sBend = pl.s[k];
  const yAt = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const z = pl.z[k];
    const u = Math.min(70, z - 690);            // (7 % through the plaza, steepening over 70 m to 16 %, then 16 % on up)
    yAt[k] = pl.s[k] > sBend ? 235 - 0.025 * (pl.s[k] - sBend)
      : z < 690 ? 238.5 - 0.07 * (690 - Math.max(W.bendZ, z))
      : 238.5 + 0.07 * u + (0.09 / 140) * u * u + 0.16 * Math.max(0, z - 760);
  }
  const step = pl.length / (n - 1);
  const yOf = (t) => { const q = clamp(t / step, 0, n - 1.001), k = q | 0; return lerp(yAt[k], yAt[k + 1], q - k); };
  const inTube = (x, z, t) => (t <= sBend && z > W.portalZ) || (t > sBend && x > W.portal2X);
  // the old ground along it, for the lids over the tunnels (before anything is cut)
  const pts = [];
  for (let k = 0; k < n; k += 2) {
    const x = pl.x[k], z = pl.z[k], k1 = Math.min(n - 1, k + 1), dx = pl.x[k1] - pl.x[Math.max(0, k - 1)], dz = pl.z[k1] - pl.z[Math.max(0, k - 1)], L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L, nz = dx / L, e = W.tubeHW + 3;
    pts.push({ x: round1(x), z: round1(z), y: round1(yAt[k]), t: inTube(x, z, pl.s[k]) ? 1 : 0, s: round1(pl.s[k]),
      top: [round1(heightAtGrid(h, x + nx * e, z + nz * e)), round1(heightAtGrid(h, x, z)), round1(heightAtGrid(h, x - nx * e, z - nz * e))] });
  }
  const end2 = W.portal2X + 28;                  // (past this the second tunnel is only a hole the cars go into: no cut)
  const HW = W.hw, SH = 10;
  stampPolyline(grid, pl, W.tubeHW + SH, (idx, d, t) => {
    const x = X0 + (idx % N) * CELL, z = X0 + Math.floor(idx / N) * CELL, y = yOf(t);
    if (inTube(x, z, t)) {
      if (t > sBend && x > end2) return;
      if (d < W.tubeHW) { h[idx] = y; flags[idx] |= F.SEALED; }         // (the walkways too: no grass in a tunnel)
      return;
    }
    if (d < HW + 0.5) { h[idx] = y + 0.06 * (1 - Math.min(1, (d / HW) ** 2)); if (d < HW) flags[idx] |= F.SEALED; }
    else h[idx] = lerp(y, h[idx], smoothstep(HW + 0.5, HW + SH, d));
  });
  pl.heights = yAt;
  A.roads.sealed.push(pl);
  // the cliff: on the outside of the bend, past a strip for the guard rail, the ground drops away 14 m to a slope
  // (22 %, a little gentler than the hill below, so that it runs into the hill without leaving a hollow where it meets
  // it) that carries a tyre on down; never above the hill, and the cut fades out at its far edge and at its two ends
  const RAIL = HW + 2.2, CR = RAIL + 90, mown = new Uint8Array(N * N);
  const c0 = sBend - 8, c1 = sBend + 70;
  const k0 = pl.s.findIndex((s) => s >= c0), k1 = pl.s.findIndex((s) => s >= c1);
  // (measured from the whole road, so that only the outside of the bend itself is cut, not the road on past it)
  stampPolyline(grid, pl, CR, (idx, d, t, side) => {
    if (side !== 1 || t < c0 || t > c1 || d < RAIL + 0.6) return;
    const y = yOf(t) - 14 - 0.22 * (d - RAIL - 0.6);
    const w = smoothstep(c0, c0 + 6, t) * (1 - smoothstep(c1 - 24, c1, t)) * (1 - smoothstep(CR - 24, CR, d));
    if (y < h[idx] && w > 0.3) mown[idx] = 1;
    h[idx] = Math.min(h[idx], lerp(h[idx], y, w));
  });
  // the guard rail along the cliff edge, every 4 m (props/highway.js puts the rail sections and the chevrons there)
  const rail = [];
  for (let k = k0; k <= k1; k += 1) {
    const k2 = Math.min(n - 1, k + 1), dx = pl.x[k2] - pl.x[k - 1], dz = pl.z[k2] - pl.z[k - 1], L = Math.hypot(dx, dz) || 1;
    // (the right of the way the road goes: (dz, -dx) / L)
    rail.push({ x: round1(pl.x[k] + (dz / L) * (HW + 1.4)), z: round1(pl.z[k] - (dx / L) * (HW + 1.4)), y: round1(yOf(pl.s[k])), yaw: Math.round(Math.atan2(-dz, dx) * 1000) / 1000 });
  }
  features.push({ type: 'road', name: 'Kumano Expressway', surface: 'sealed', points: polyToPoints(pl, 2), width: HW * 2,
    lane: W.lane, cars: 8, giveFrac: 0.04,
    // (the cars go out of sight just inside the second tunnel, where they turn: traffic.js)
    // and they start just inside the first tunnel (hidden there), so the tyre has the tunnel to itself: the run-up
    hide: [{ x0: W.portal2X + 6, z0: 597, x1: W.portal2X + 90, z1: 597, hw: 12 }, { x0: X, z0: W.portalZ + 5, x1: X, z1: W.top + 20, hw: 12 }],
    carsFrom: { x: X, z: W.portalZ + 24 } });
  const at = (z) => { let k = 0; while (k < n - 1 && pl.z[k] > z) k++; return k; };
  const kp = at(W.plazaZ);
  features.push({ type: 'highway', name: 'Kumano Expressway', hw: HW, lane: W.lane, tubeHW: W.tubeHW, tubeH: W.tubeH, pts, rail,
    portal: { x: X, z: W.portalZ, y: round1(yOf(pl.s[at(W.portalZ)])) }, portal2: { x: W.portal2X, z: 597, y: round1(yOf(pl.s[pl.x.findIndex((x) => x >= W.portal2X)])) },
    plaza: { x: X, z: W.plazaZ, y: round1(yAt[kp]) }, end2 });
  return mown;
}
