// Nepal: Solukhumbu, the Everest region (1.29; it replaced the Ghandruk ridge village). One valley side from the ice
// down to the river, everything a trek to Everest passes on the way. Pure data (no THREE), deterministic. The area's id
// stays 'ghandruk' (saves, the menu and two-player know it by that).
//
// Layout (x east, z; downhill toward -Z). Heights follow d, the distance up the hill from the river's line:
//   the ice ........ the top of the map: snow, and in the north-west a glacier coming down off the range, its tongue
//                    ending at a milky glacial lake; base camp's tents on the ice
//   the moraine .... a knife-edge lateral moraine down the glacier's east side (x ~ -520): a ridge a tyre must stay on
//   the airstrip ... in the north-east, a runway like Lukla's: 240 m of tarmac sloping 12 % down the hill, on a shelf
//                    that ends in a sheer drop. The Twin Otter lands up it and takes off down it, off the end
//   the monastery .. on a knoll in the forest (Tengboche): the gompa, chortens, mani walls, prayer flags over the runs
//   the landslide .. in the east, a raw scar of loose scree down the hill, a fast chute
//   the village .... stone lodges and tin roofs on a shelf across the middle (Namche), the mule trail through it
//   rice terraces .. the long slope below: bands of rice along the contours (colour only: the ground is smooth. 1.26:
//                    no steps, the player hates them)
//   the highway .... along the valley floor: painted Tata trucks and buses, tea houses, wet paddies beside it
//   the gorge ...... the Dudh Kosi in a gorge 40 m deep, rafts on it, and a swing bridge high across it
//   the far side ... a steep forested wall to the -Z edge
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1, distToSegment } from './geom.js';
import { GridNoise, smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, flattenPad, flattenRect, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable } from './build.js';

export const STEP = 3.2;          // m: the height between two bands of rice (colour only: the ground is smooth)

// The river's line (fixed, so the spots below can be placed without building the hill).
export const riverZ = (x) => -655 + 20 * Math.sin(x / 260 + 0.4) + 8 * Math.sin(x / 97 + 1.3);
// the swing bridge across the gorge, and how far up the bank (from the river's line) each end is
export const BRIDGE = { x: 380, north: 62, south: 58 };
// the runway: its middle line (x), the top (z), where it ends over the drop (z), half width, and its fall (12 %, Lukla's)
export const RUNWAY = { x: 560, top: 890, end: 650, hw: 15, grade: 0.12 };
// the knoll with the monastery on it
const KNOLL = { x: -220, z: 430, r: 85, up: 28 };
// the lateral moraine: its crest line, top and bottom, height over the hill, half width (a gaussian's)
const MORAINE = { x: (z) => -520 + 12 * Math.sin(z / 160 + 0.5), z0: 1060, z1: 420, up: 24, w: 22 };
// the glacier (west of the moraine, the top of the map) and the lake at its snout
// (a tongue: its centre line wanders down from the top of the map to its snout above the lake; its half width grows from
// nothing at the snout to 230 m at the top, its edges ragged)
const GLACIER = { x: (z) => -770 + 26 * Math.sin(z / 150 + 0.4) + 0.12 * (z - 640), snout: 610, hw: (z) => 230 * Math.sqrt(clamp((z - 610) / 414, 0, 1)) };
export const LAKE = { x: -660, z: 545, r: 34 };
// the landslide: its line down the hill, the top and bottom, half width, depth of the scoop
const SLIDE = { x: (z) => 805 + 22 * Math.sin(z / 210 + 1.1), z0: 640, z1: -250, w: 66, deep: 7 };

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'npRice', name: 'Rice Terraces', difficulty: 1, theme: 'rice', x: -380, z: -80, aim: { x: -380, z: -600 },
    description: 'A gentle one. Down the rice terraces, over the stone walls, across the highway and into the gorge.' },
  { id: 'npAirstrip', name: 'Lukla Airstrip', difficulty: 2, theme: 'airstrip', x: RUNWAY.x, z: RUNWAY.top - 10, heading: 0,
    description: 'The most dangerous airport in the world. Down the sloping runway, off the end and over the drop. Watch for the plane.' },
  { id: 'npMonastery', name: 'Tengboche Monastery', difficulty: 2, theme: 'monastery', x: -220, z: 420, aim: { x: -220, z: -100 },
    description: 'From the monastery on its knoll, through the chortens and prayer flags and down through the rhododendrons.' },
  { id: 'npMoraine', name: 'Moraine Ridge', difficulty: 4, theme: 'moraine', x: -526, z: 950, aim: { x: -526, z: 420 },
    description: 'A knife edge of rubble beside the glacier. Stay on the crest. Fall off either side and that is that.' },
  { id: 'npGlacier', name: 'Khumbu Icefall', difficulty: 3, theme: 'glacier', x: -800, z: 945, aim: { x: -800, z: 400 },
    description: 'Off the ice, through base camp and down the glacier to the lake. It is a long way down.' },
  { id: 'npLandslide', name: 'Landslide', difficulty: 3, theme: 'landslide', x: 810, z: 560, aim: { x: 810, z: -200 },
    description: 'The hill fell down here. Ride the loose scree all the way to the highway. Fast and rough.' },
  { id: 'npMuleTrail', name: 'Mule Trail', difficulty: 3, theme: 'trail', road: true, x: 0, z: 0,
    description: 'Start on the stone trail with the mule trains. See how many switchbacks she follows. Mules have right of way.' },
  { id: 'npSwingBridge', name: 'Swing Bridge', difficulty: 3, theme: 'bridge', x: BRIDGE.x, z: -150, aim: { x: BRIDGE.x, z: -660 },
    description: 'Across the highway and onto the swing bridge, high over the Dudh Kosi. Miss the deck and she goes for a swim.' },
];

// height up the hill against d = distance from the river's line (m): [d, height]. The gorge, the valley floor, the rice
// slope, the village shelf, the forest, the high pastures, the ice.
const PROFILE = [
  [-400, 2], [0, -1], [16, 1.5], [26, 6], [40, 21], [54, 35], [66, 41], [90, 44], [140, 47], [200, 51],
  [250, 58], [320, 76], [420, 102], [540, 134], [660, 166], [730, 183], [790, 190], [860, 196], [910, 205],
  [1000, 236], [1100, 272], [1200, 308], [1280, 334], [1380, 362], [1480, 392], [1580, 420], [1680, 442],
  [1780, 458], [1900, 472], [2200, 495],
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

// a smooth max: the larger of a and b, rounded over about k metres where they meet (no crease in the ground)
const smax = (a, b, k) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;

export function buildGhandruk(seed) {
  const A = startArea(seed);
  const { h, flags, grid, features, n2 } = A;
  const prof = monotoneTable(PROFILE, PF, PT, 1);
  const P = (s) => { const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0; return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
  const W = field([[140, 1], [70, 0.45]], A.S(2));                 // warp of the contours
  const D = field([[80, 1], [40, 0.5], [20, 0.25]], A.S(3));       // landform detail
  const M = field([[60, 1], [28, 0.4]], A.S(4));                   // patch edges (fields, scrub)
  const FS = field([[90, 1], [45, 0.4]], A.S(6));                  // spurs and gullies of the far wall
  // the fall-line spurs and gullies (long along z, narrow across): smooth enough to sample every 4th cell
  const NC = (N >> 2) + 2, DN = new Float32Array(NC * NC);
  for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) DN[cj * NC + ci] = n2.noise((X0 + ci * 4 * CELL) / 170 + 7.3, (X0 + cj * 4 * CELL) / 700 + 1.1);
  const RZ = new Float32Array(N);
  for (let i = 0; i < N; i++) RZ[i] = riverZ(X0 + i * CELL);
  const NN = N * N;
  const tmask = new Float32Array(NN);    // the rice terraces, 0..1
  const iceM = new Float32Array(NN);     // the glacier, 0..1
  const morM = new Float32Array(NN);     // the moraine ridge, 0..1
  const slideM = new Float32Array(NN);   // the landslide's scree, 0..1
  // ---------- 1. the hill ----------
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    const mx = MORAINE.x(z), mA = MORAINE.up * smoothstep(MORAINE.z1, MORAINE.z1 + 160, z);
    const sx = SLIDE.x(z), sU = (SLIDE.z0 - z) / (SLIDE.z0 - SLIDE.z1);
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i, rz = RZ[i], up = z - rz;
      // the hill, by distance up from the river (the contours wander a little, more so higher up)
      const d = up + (24 * W[k] + 18 * Math.sin(x / 380 + 0.7)) * smoothstep(90, 320, up);
      let north = P(d);
      // the glacier: smooth ice, a little domed across its width, no rock showing through it
      const gx = GLACIER.x(z), ghw = GLACIER.hw(z), across = (x - gx) / Math.max(1, ghw);
      const ice = smoothstep(0, 34, ghw - Math.abs(x - gx) + 26 * M[k] + 12 * D[k]);
      iceM[k] = ice;
      north += ice * 7 * Math.max(0, 1 - across * across);
      north += (1 - 0.8 * ice) * (1.6 + 4 * smoothstep(330, 430, north)) * D[k];
      // spurs and gullies down the fall line: gentle where the rice follows them round, more in the forest, none on
      // the shelves or the ice
      const dis = 12 * smoothstep(64, 84, north) * (1 - smoothstep(168, 182, north)) + 20 * smoothstep(210, 236, north) * (1 - smoothstep(330, 360, north))
        + 10 * smoothstep(360, 400, north) * (1 - ice);
      if (dis > 0) {
        const ci = i >> 2, cj = j >> 2, fi = (i & 3) * 0.25, fj = (j & 3) * 0.25, c0 = cj * NC + ci;
        const a = DN[c0] + (DN[c0 + 1] - DN[c0]) * fi, b = DN[c0 + NC] + (DN[c0 + NC + 1] - DN[c0 + NC]) * fi;
        north += dis * (a + (b - a) * fj);
      }
      // the knoll
      const dk = Math.hypot(x - KNOLL.x, z - KNOLL.z);
      if (dk < KNOLL.r * 2.5) north += KNOLL.up * Math.exp(-((dk / KNOLL.r) ** 2) * 1.6);
      // the moraine: a sharp rounded ridge of rubble
      if (mA > 0) {
        const q = (x - mx) / MORAINE.w;
        if (q * q < 9) { const g = Math.exp(-q * q), r = mA * g * (1 + 0.3 * D[k]) + 3.2 * g * n2.noise(x / 7 + 3.1, z / 7 - 1.7) + 1.6 * g * n2.noise(x / 3.3, z / 3.3); north += r; morM[k] = Math.max(morM[k], smoothstep(4, 10, r) * (1 - ice)); }
      }
      // the landslide: a scoop down the hill (deepest high up, under its head scarp), faded out at both ends
      if (sU > -0.05 && sU < 1.05) {
        const q = Math.abs(x - sx) / SLIDE.w;
        if (q < 1.25) {
          const along = smoothstep(-0.04, 0.05, sU) * (1 - smoothstep(0.88, 1.02, sU));
          const deep = SLIDE.deep * (1 + 1.2 * (1 - smoothstep(0.02, 0.25, sU)));
          north -= along * deep * Math.max(0, 1 - q * q) ** 2;
          slideM[k] = along * (1 - smoothstep(0.75, 1.0, q + 0.15 * M[k]));
        }
      }
      // the far side: a steep forested wall cut by spurs and gullies, rising from the gorge
      let hh = north;
      if (up < 70) {
        const zb = rz - 20, u = clamp((zb - z) / (zb + 1024), 0, 1);
        const cut = 1 - Math.abs(FS[k]);
        const south = 2.2 + 34 * smoothstep(0, 46, zb - z) + 200 * u * (1.12 - 0.12 * u) + 50 * u * (cut * cut - 0.45) + 5 * D[k] * smoothstep(0, 0.15, u);
        hh = lerp(Math.max(1.2, south), north, smoothstep(-8, 40, up));
      }
      h[k] = hh;
      // the rice: the long slope under the village shelf, all across but the landslide and the glacier stream
      const edge = 6 * M[k];
      tmask[k] = smoothstep(60, 72, hh + edge) * (1 - smoothstep(176, 184, hh + edge)) * smoothstep(200, 260, up) * (1 - slideM[k]);
    }
  }
  // hills round the edge of the map (the river leaves through its own gorge)
  edgeRim(A, { keep: (x, z) => smoothstep(50, 120, Math.abs(z - riverZ(x))) });
  // ---------- 2. the Dudh Kosi in its gorge ----------
  const riverCtrl = [];
  for (let x = -1100; x <= 1100; x += 80) riverCtrl.push({ x, z: riverZ(x) });
  const river = resampleSpline(riverCtrl, 4);
  stampPolyline(grid, river, 30, (idx, d) => {
    const i = idx % N, Wd = 12 + 3 * Math.sin((X0 + i * CELL) / 160);
    if (d < Wd) h[idx] = Math.min(h[idx], lerp(-2.8, 0.3, smoothstep(Wd * 0.4, Wd, d)));
    else h[idx] = Math.min(h[idx], lerp(0.3, h[idx], smoothstep(Wd, 30, d)));
    if (d > Wd - 2 && d < Wd + 7 + 4 * M[idx]) flags[idx] |= F.SHELL;          // the boulder banks
  });
  features.push({ type: 'river', name: 'Dudh Kosi', points: polyToPoints(river, 3), width: 26 });
  // the glacial lake at the glacier's snout: a level basin with a low lip of moraine round it
  {
    const L = LAKE;
    let lo = Infinity;
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; lo = Math.min(lo, heightAtGrid(h, L.x + Math.cos(a) * L.r, L.z + Math.sin(a) * L.r)); }
    const Lp = lo - 0.4;
    stampDisc(grid, L.x, L.z, L.r + 30, (idx, d) => {
      let target;
      if (d < L.r) target = Lp - 1.2 * (1 - (d / L.r) ** 2) - 0.05;
      else if (d < L.r + 4) target = lerp(Lp - 0.05, Lp + 1.0, (d - L.r) / 4);
      else target = Lp + 1.0;
      if (d < L.r + 4) h[idx] = target;
      else h[idx] = lerp(target, h[idx], smoothstep(L.r + 4, L.r + 30, d));
      if (d < L.r) flags[idx] |= F.POND;
      else if (d < L.r + 5) flags[idx] |= F.SHELL;
    });
    A.ponds.push({ x: L.x, z: L.z, r: L.r, level: Lp });
    features.push({ type: 'pond', name: 'Glacial lake', x: L.x, z: L.z, r: L.r, waterY: round1(Lp), depth: 1.2, bankR: L.r + 5 });
  }
  // the meltwater stream from the lake to the river, always falling
  const streamCtrl = [{ x: LAKE.x - 10, z: LAKE.z - LAKE.r - 2 }];
  for (let z = LAKE.z - 80; z > riverZ(-700) + 30; z -= 60) streamCtrl.push({ x: -680 - 40 * Math.sin(z / 170), z });
  streamCtrl.push({ x: -700, z: riverZ(-700) });
  const stream = resampleSpline(streamCtrl, 4);
  stream.halfWidth = 1.4;
  {
    const bed = new Float32Array(stream.n);
    for (let q = 0; q < stream.n; q++) bed[q] = heightAtGrid(h, stream.x[q], stream.z[q]);
    for (let q = 1; q < stream.n; q++) bed[q] = Math.min(bed[q], bed[q - 1] - 0.05);
    const step = stream.length / (stream.n - 1);
    stampPolyline(grid, stream, 9, (idx, d, t) => {
      // (it only ever cuts: where it meets the river, whose bed is deeper, it leaves the river as it is)
      const q = Math.min(stream.n - 1, Math.round(t / step)), b = Math.max(0.4, bed[q] - 0.8);
      h[idx] = Math.min(h[idx], lerp(b, Math.max(b, h[idx]), smoothstep(1.2, 9, d)));
      if (d < 3.5 + 2 * M[idx]) flags[idx] |= F.SHELL;
    });
  }
  features.push({ type: 'creek', name: 'Meltwater stream', points: polyToPoints(stream, 3), width: 3 });
  // ---------- 3. the airstrip ----------
  const strip = buildRunway(A);
  // ---------- 4. roads and trails ----------
  // the highway along the valley floor
  const hwCtrl = [];
  for (let x = -1090; x <= 1090; x += 60) hwCtrl.push({ x, z: riverZ(x) + 128 + 10 * Math.sin(x / 170) });
  const highway = road(A, hwCtrl, true, resampleSpline);
  features.push({ type: 'road', name: 'Valley highway', surface: 'sealed', points: polyToPoints(highway, 2), width: 6.4, cars: 6, mix: ['truck', 'bus', 'car', 'truck', 'car', 'bus'] });
  // the bridge's ends take the banks' own heights, before the trail is cut up to the northern one
  const rzb = riverZ(BRIDGE.x);
  const b0 = { x: BRIDGE.x, z: rzb + BRIDGE.north }, b1 = { x: BRIDGE.x, z: rzb - BRIDGE.south };
  const bank0 = heightAtGrid(h, b0.x, b0.z), bank1 = heightAtGrid(h, b1.x, b1.z);
  // the mule trail: from the airstrip's apron, down beside the runway's shelf, through the village and down the rice
  // in switchbacks to the swing bridge
  const mule = [
    { x: 470, z: 905 }, { x: 452, z: 840 }, { x: 395, z: 790 }, { x: 470, z: 730 }, { x: 395, z: 670 }, { x: 465, z: 610 },
    { x: 390, z: 545 }, { x: 460, z: 480 }, { x: 395, z: 410 }, { x: 455, z: 340 }, { x: 400, z: 270 }, { x: 430, z: 205 },
    { x: 360, z: 160 }, { x: 270, z: 130 }, { x: 205, z: 90 }, { x: 260, z: 20 }, { x: 175, z: -50 }, { x: 260, z: -130 },
    { x: 180, z: -210 }, { x: 265, z: -290 }, { x: 190, z: -370 }, { x: 280, z: -440 }, { x: 340, z: -500 }, { x: BRIDGE.x - 8, z: b0.z + 14 }, { x: b0.x, z: b0.z },
  ];
  const muleTrail = road(A, mule, false, resampleSpline);
  features.push({ type: 'road', name: 'Mule trail', surface: 'gravel', points: polyToPoints(muleTrail, 2), width: 4.4, cars: 0 });
  // ---------- 5. places ----------
  const rnd = mulberry32(hashSeed(seed, 31));
  // the swing bridge high over the gorge
  const by0 = flattenPad(h, grid, b0, 5, 6, Math.max(2, bank0)), by1 = flattenPad(h, grid, b1, 5, 6, Math.max(2, bank1));
  features.push({ type: 'suspensionBridge', name: 'Swing bridge', x0: round1(b0.x), z0: round1(b0.z), y0: round1(by0 + 1), x1: round1(b1.x), z1: round1(b1.z), y1: round1(by1 + 1) });
  // the monastery on the knoll: the gompa on a level top, its front to the valley; chortens down the slope in front
  const gompa = { x: KNOLL.x, z: KNOLL.z + 34 }, gompaYaw = Math.PI;
  const gompaY = flattenRect(h, grid, gompa, 12, 9, gompaYaw, 12);
  features.push({ type: 'gompa', name: 'Tengboche Monastery', x: gompa.x, z: gompa.z, y: round1(gompaY), yaw: Math.round(gompaYaw * 1000) / 1000, w: 18, d: 13 });
  const chortens = [];
  for (const [cx, cz] of [[-262, 372], [-176, 366], [-290, 300], [-148, 292], [-250, 214], [-186, 150]]) {
    const y = flattenPad(h, grid, { x: cx, z: cz }, 2.5, 4);
    chortens.push({ x: cx, z: cz, y: round1(y) });
  }
  features.push({ type: 'chortens', name: 'Chortens', list: chortens });
  // the big stupa by the village (Namche's), at the top of the rice
  const stupa = { x: 90, z: 150 };
  const stupaY = flattenPad(h, grid, stupa, 8, 9);
  features.push({ type: 'stupa', name: 'Stupa', x: stupa.x, z: stupa.z, y: round1(stupaY) });
  // the airstrip's buildings: the terminal and the tower beside the top of the runway, a hangar by the apron
  features.push({ type: 'airstrip', name: 'Tenzing-Hillary Airport', ...strip.meta });
  // where nothing may stand: the launch spots and the first stretch of each throw
  const lanes = SITES.filter((d) => !d.road).map((d) => {
    const hd = Number.isFinite(d.heading) ? d.heading : Math.atan2(-(d.aim.x - d.x), -(d.aim.z - d.z));
    return { x0: d.x, z0: d.z, x1: d.x - Math.sin(hd) * 170, z1: d.z - Math.cos(hd) * 170 };
  });
  const laneDist = (x, z) => Math.min(...lanes.map((l) => distToSegment(x, z, l.x0, l.z0, l.x1, l.z1)));
  const trailPts = [muleTrail, highway].flatMap((pl) => Array.from({ length: pl.n }, (_, q) => ({ x: pl.x[q], z: pl.z[q] })));
  const trailDist = (x, z) => { let b = Infinity; for (const p of trailPts) { const d = Math.hypot(p.x - x, p.z - z); if (d < b) b = d; } return b; };
  const flatAt = (x, z) => Math.hypot(heightAtGrid(h, x + 6, z) - heightAtGrid(h, x - 6, z), heightAtGrid(h, x, z + 6) - heightAtGrid(h, x, z - 6)) / 12;
  // the village on the shelf: stone houses, lodges and tin sheds, most of them by the trail
  const houses = [];
  const house = (hx, hz, kind, list, near, max) => {
    const w = kind === 'lodge' ? 12 + rnd() * 3 : kind === 'tin' ? 5 + rnd() * 2 : 7 + rnd() * 3;
    const dd = kind === 'lodge' ? 9 + rnd() * 2 : kind === 'tin' ? 4 + rnd() * 1.5 : 5.5 + rnd() * 2;
    const yaw = Math.PI + (rnd() - 0.5) * 0.35;                       // (the front, local +Z, looks down the valley at the range)
    const td = near();
    if (td < Math.max(w, dd) / 2 + 5) return;
    if (flatAt(hx, hz) > 0.3) return;
    if (laneDist(hx, hz) < Math.max(w, dd) / 2 + 12 || lanes.some((l) => Math.hypot(l.x0 - hx, l.z0 - hz) < 36)) return;
    if (Math.hypot(hx - stupa.x, hz - stupa.z) < 26 || Math.abs(hx - SLIDE.x(hz)) < SLIDE.w + 10) return;
    if (Math.abs(hx - RUNWAY.x) < RUNWAY.hw + 40 && hz > RUNWAY.end - 80) return;
    if ([...houses, ...list].some((o) => Math.hypot(o.x - hx, o.z - hz) < (Math.max(o.w, o.d) + Math.max(w, dd)) / 2 + 6)) return;
    if (list.length >= max) return;
    const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 1.5, dd / 2 + 1.5, yaw, 5);
    list.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(dd), kind });
  };
  for (let zq = 95; zq <= 250; zq += 24) {
    for (let xq = -20; xq <= 720; xq += 28) {
      const hx = xq + (rnd() - 0.5) * 16, hz = zq + (rnd() - 0.5) * 12, roll = rnd(), keep = rnd();
      const kind = roll < 0.25 ? 'lodge' : roll < 0.42 ? 'tin' : 'stone';
      const td = trailDist(hx, hz);
      if (keep > (td < 45 ? 0.8 : 0.35)) continue;                     // (denser along the trail)
      house(hx, hz, kind, houses, () => td, 40);
    }
  }
  // and Lukla: lodges along the top of the airstrip
  for (let k = 0; k < 40; k++) {
    const hx = 400 + rnd() * 330, hz = 905 + rnd() * 70;
    house(hx, hz, rnd() < 0.5 ? 'lodge' : rnd() < 0.5 ? 'tin' : 'stone', houses, () => trailDist(hx, hz), 52);
  }
  features.push({ type: 'village', name: 'Namche', houses });
  // the tea houses along the highway, their fronts to the road
  const bazaar = [];
  for (let q = 8; q < highway.n - 8; q += 5) {
    const x = highway.x[q], z = highway.z[q];
    if (rnd() < 0.55) continue;
    const dx = highway.x[q + 1] - highway.x[q - 1], dz = highway.z[q + 1] - highway.z[q - 1], L = Math.hypot(dx, dz);
    const side = rnd() < 0.65 ? 1 : -1, off = 12 + rnd() * 4;
    const hx = x - (dz / L) * off * side, hz = z + (dx / L) * off * side;
    if (Math.abs(hx) > 950 || Math.abs(hz) > 950 || laneDist(hx, hz) < 16 || bazaar.some((o) => Math.hypot(o.x - hx, o.z - hz) < 18) || flatAt(hx, hz) > 0.3) continue;
    if (Math.abs(hz - riverZ(hx)) < 50 || Math.hypot(hx - b0.x, hz - b0.z) < 30 || distToSegment(hx, hz, mule[mule.length - 4].x, mule[mule.length - 4].z, b0.x, b0.z) < 12) continue;
    const yaw = Math.atan2(dx, dz) + Math.PI / 2 + (side < 0 ? Math.PI : 0);
    const kind = rnd() < 0.5 ? 'tin' : 'stone', w = kind === 'tin' ? 6 + rnd() * 2 : 8 + rnd() * 2, d = kind === 'tin' ? 4.5 + rnd() : 6 + rnd();
    const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 1.5, d / 2 + 1.5, yaw, 5);
    bazaar.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(d), kind });
  }
  features.push({ type: 'bazaar', name: 'Tea houses', houses: bazaar });
  // base camp: tents on the ice beside the glacier run
  features.push({ type: 'baseCamp', name: 'Everest Base Camp', x: -862, z: 820, r: 34 });
  // prayer flags: over the moraine crest, round the monastery, across the runs below it, from the stupa, over the bridge's ends
  const lines = [];
  const line = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az); if (L >= 20 && L <= 60) lines.push({ a: { x: round1(ax), z: round1(az) }, b: { x: round1(bx), z: round1(bz) } }); };
  for (const z of [870, 780, 690, 600]) { const x = MORAINE.x(z); line(x - 16, z + 4, x + 16, z - 4); }
  for (const z of [350, 260, 170]) line(-250, z, -190, z + 6);
  for (const z of [-170, -300]) line(-410, z, -350, z - 5);
  for (let k = 0; k < 4; k++) { const t = 0.5 + k * Math.PI / 2; line(stupa.x, stupa.z, stupa.x + Math.cos(t) * 28, stupa.z + Math.sin(t) * 28); }
  line(gompa.x - 26, gompa.z - 14, gompa.x + 26, gompa.z - 14);
  line(b0.x - 12, b0.z + 10, b0.x + 14, b0.z + 10);
  features.push({ type: 'prayerFlags', name: 'Prayer flags', lines });
  // mani walls: along the monastery's approach, and beside the trail through the village
  features.push({ type: 'maniWall', name: 'Mani wall', points: [{ x: -300, z: 410 }, { x: -298, z: 392 }, { x: -296, z: 374 }, { x: -292, z: 356 }] });
  features.push({ type: 'maniWall', name: 'Mani wall', points: [{ x: -146, z: 404 }, { x: -146, z: 386 }, { x: -148, z: 368 }] });
  for (const [q0, len] of [[60, 6], [190, 6]]) {
    if (q0 + len + 1 >= muleTrail.n) continue;
    const pts = [];
    for (let q = q0; q <= q0 + len; q++) {
      const dx = muleTrail.x[q + 1] - muleTrail.x[q - 1], dz = muleTrail.z[q + 1] - muleTrail.z[q - 1], L = Math.hypot(dx, dz);
      pts.push({ x: round1(muleTrail.x[q] - (dz / L) * 4.2), z: round1(muleTrail.z[q] + (dx / L) * 4.2) });
    }
    features.push({ type: 'maniWall', name: 'Mani wall', points: pts });
  }
  // the landslide (props: boulders down it, the warning signs)
  const sl = [];
  for (let z = SLIDE.z0 - 30; z >= SLIDE.z1 + 40; z -= 40) sl.push({ x: round1(SLIDE.x(z)), z });
  features.push({ type: 'landslide', name: 'Landslide', points: sl, w: SLIDE.w });
  features.push({ type: 'moraine', name: 'Moraine', points: Array.from({ length: 15 }, (_, k) => { const z = 1000 - k * 40; return { x: round1(MORAINE.x(z)), z }; }) });
  // forest: rhododendron through the middle (round the monastery), pine and alder lower down and over the river,
  // bamboo by the water. Undergrowth under most of it. Nothing in the launch lanes, the village or on the ice.
  const patches = [
    ['rhododendron', -420, 470, 90], ['rhododendron', -60, 520, 90], ['rhododendron', 120, 420, 80], ['rhododendron', 300, 560, 70],
    ['rhododendron', 670, 470, 70], ['rhododendron', -880, 380, 90], ['rhododendron', -40, 300, 60], ['rhododendron', 250, 330, 60],
    ['rhododendron', -720, 260, 70], ['rhododendron', 920, 300, 70],
    ['pine', -880, 80, 80], ['pine', 900, -40, 80], ['pine', -620, -950, 120], ['pine', 320, -930, 120], ['pine', 820, -900, 110],
    ['pine', -250, -940, 90], ['pine', 650, 640, 70],
    ['alder', -130, -540, 50], ['alder', 600, -560, 50], ['alder', -880, -560, 70], ['alder', -40, -860, 90], ['alder', 640, -780, 70],
    ['alder', 860, -700, 60],
    ['bamboo', -420, -705, 40], ['bamboo', 120, -715, 40], ['bamboo', 620, -720, 45], ['bamboo', -870, -735, 45],
  ];
  const NAME = { rhododendron: 'Rhododendron forest', pine: 'Pine forest', alder: 'Alder wood', bamboo: 'Bamboo' };
  for (const [species, x, z, r] of patches) {
    if (laneDist(x, z) < r + 14) continue;
    if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < r + 10)) continue;
    if (Math.abs(x - BRIDGE.x) < r + 30 && Math.abs(z - rzb) < r + 60) continue;
    if (Math.abs(x - RUNWAY.x) < r + 30 && z > RUNWAY.end - 60 - r) continue;
    features.push({ type: 'forest', name: NAME[species], species, x, z, r });
    const under = species === 'alder' ? 0.6 : 0.85;
    stampDisc(grid, x, z, r + 10, (idx, d) => { if (d < r * under + 14 * M[idx] && h[idx] > 0.5) flags[idx] |= F.SCRUB; });
  }
  // the flight path: the Twin Otter's way in and out (traffic.js flies it), with its height all along it
  features.push(strip.flight(h));
  // ---------- 6. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.road) {
      // the point on the mule trail, high up, with the longest straight stretch ahead, going down
      let best = -Infinity, pick = null;
      for (let q = 20; q < muleTrail.n - 12; q++) {
        const y = heightAtGrid(h, muleTrail.x[q], muleTrail.z[q]);
        if (y < 190 || y > 330) continue;
        if (heightAtGrid(h, muleTrail.x[q + 3], muleTrail.z[q + 3]) > y - 0.5) continue;    // (heading down the trail)
        if (laneDist(muleTrail.x[q], muleTrail.z[q]) < 30) continue;
        const sc = y * 0.01 + Math.hypot(muleTrail.x[q + 8] - muleTrail.x[q], muleTrail.z[q + 8] - muleTrail.z[q]) * 0.02;
        if (sc > best) { best = sc; pick = q; }
      }
      const q = pick || 40;
      const hd = Math.atan2(-(muleTrail.x[q + 3] - muleTrail.x[q]), -(muleTrail.z[q + 3] - muleTrail.z[q]));
      sites.push(site(h, { ...d, x: muleTrail.x[q], z: muleTrail.z[q], heading: hd }));
      continue;
    }
    if (d.id === 'npAirstrip') { sites.push(site(h, d)); continue; }      // (on the runway as it is: it is already level across)
    flattenPad(h, grid, { x: d.x, z: d.z }, 6, 9);
    sites.push(site(h, d));
  }
  // ---------- 6b. kickers and ski jumps all over the open hill (the user, 2026-12-10: things to hit that speed the tyre
  // up, everywhere, not only on the runs)
  placeKickers(A, sites, lanes, { ice: iceM, moraine: morM }, strip.meta, seed);
  // ---------- 7. ground ----------
  const out = finishArea(A, {
    sites, roads: A.roads, waters: [stream], paddies: true, paddocks: [],
    classify(idx, x, z, hh, sl2) {
      if (strip.apron[idx]) return G.pasture;
      const rz = RZ[idx % N];
      if (iceM[idx] > 0.5) return G.shell;                                               // the glacier
      if (hh > 446 + 10 * M[idx]) return G.shell;                                        // snow on the tops
      if (slideM[idx] > 0.5) return sl2 > 1.0 ? G.rock : G.ash;                          // loose scree, the head scarp rock
      if (morM[idx] > 0.5) return G.rock;                                                // the moraine's rubble
      const m = tmask[idx];
      // the rice: bands along the contours with a strip of rough grass between each two (the look of terraces,
      // without the steps; the walls across the runs are real walls, laid out by the props)
      if (m > 0.5) { const f = hh / STEP - Math.floor(hh / STEP); return f > 0.74 ? G.longGrass : G.pasture; }
      if (hh < 3.2 && Math.abs(z - rz) < 50) return G.sand;                               // glacial silt by the river
      if (z < rz - 26) return sl2 > 1.15 ? G.rock : M[idx] > -0.3 ? G.scrub : G.longGrass;   // the far wall: forest, a few crags
      if (sl2 > 0.92) return G.rock;                                                       // crags, the gorge walls
      if (hh > 370 && sl2 < 0.45) return M[idx] > 0.25 ? G.scrub : G.pasture;              // the high yak pastures, juniper
      if (hh > 184 && hh < 212 && sl2 < 0.3) return G.pasture;                             // the village shelf
      return G.longGrass;                                                                  // hill grass and forest floor
    },
  });
  out.areaData = { tmask, ice: iceM, moraine: morM, slide: slideM };
  return out;
}

/**
 * Kickers over the open hill: one about every 100 m where the ground falls steadily, pointing straight down it, on the
 * rice, the hill grass, the scree and the pastures; a ski jump on the ice and the snow. Never on a road or trail, the
 * runway or its shelf, the water, the forest's undergrowth, the moraine's crest, the gorge, a spot or its lane, or the
 * ground of a building. Each is a 'kicker' feature: world/ramps.js builds it into the surface.
 */
function placeKickers(A, sites, lanes, masks, strip, seed) {
  const { h, flags, features } = A;
  const rnd = mulberry32(hashSeed(seed, 77));
  const hAt = (x, z) => heightAtGrid(h, x, z);
  const idxAt = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1); };
  const flagAt = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 0xff : flags[j * N + i]; };
  const keepOut = [];
  for (const s of sites) keepOut.push([s.position.x, s.position.z, 45]);
  for (const f of features) {
    if (f.type === 'village' || f.type === 'bazaar') for (const q of f.houses) keepOut.push([q.x, q.z, Math.max(q.w, q.d) / 2 + 10]);
    else if (f.type === 'gompa') keepOut.push([f.x, f.z, 34]);
    else if (f.type === 'stupa') keepOut.push([f.x, f.z, 30]);
    else if (f.type === 'chortens') for (const q of f.list) keepOut.push([q.x, q.z, 10]);
    else if (f.type === 'baseCamp') keepOut.push([f.x, f.z, f.r + 16]);
    else if (f.type === 'suspensionBridge') { keepOut.push([f.x0, f.z0, 30]); keepOut.push([f.x1, f.z1, 30]); }
    else if (f.type === 'maniWall') for (const q of f.points) keepOut.push([q.x, q.z, 10]);
  }
  for (const q of [strip.terminal, strip.tower, strip.hangar]) keepOut.push([q.x, q.z, 22]);
  const onStrip = (x, z) => Math.abs(x - strip.x) < strip.hw + 60 && z > strip.end - 70 && z < strip.top + 50
    || Math.abs(x - strip.apron.x) < strip.apron.hw + 12 && Math.abs(z - strip.apron.z) < strip.apron.hd + 12;
  const SP = 100, out = [];
  for (let gz = -960; gz <= 960; gz += SP) for (let gx = -960; gx <= 960; gx += SP) {
    for (let tries = 0; tries < 5; tries++) {
      const x = gx + (rnd() - 0.5) * SP * 0.7, z = gz + (rnd() - 0.5) * SP * 0.7;
      if (Math.abs(x) > 925 || Math.abs(z) > 925) continue;
      if (Math.abs(z - riverZ(x)) < 70) continue;                       // (the gorge: a tyre there is in the river)
      const gxs = (hAt(x + 6, z) - hAt(x - 6, z)) / 12, gzs = (hAt(x, z + 6) - hAt(x, z - 6)) / 12, sl = Math.hypot(gxs, gzs);
      if (sl < 0.06 || sl > 0.7) continue;
      const dx = -gxs / sl, dz = -gzs / sl, hy = hAt(x, z);
      if (hy < 3) continue;
      const k0 = idxAt(x, z), snow = masks.ice[k0] > 0.3 || hy > 446;
      const m0 = (hAt(x + dx * 6, z + dz * 6) - hAt(x - dx * 6, z - dz * 6)) / 12;
      // (a ski jump is as long as gives a lip about 3.2 m over the snow)
      const lip = snow ? 0.32 : 0.36 + rnd() * 0.14;
      const L = snow ? clamp(6.4 / Math.max(0.2, lip - m0), 7, 14) : 6 + rnd() * 2.5, W = snow ? 8 : 6.5 + rnd() * 1.5;
      let bad = false, lo = Infinity, hi = -Infinity;
      for (let a = -4; a <= L + 10 && !bad; a += 2) for (let u = -W / 2 - 3; u <= W / 2 + 3; u += 2) {
        const px = x + dx * a - dz * u, pz = z + dz * a + dx * u, f = flagAt(px, pz), ki = idxAt(px, pz);
        if (f & (F.SEALED | F.GRAVEL | F.POND | F.PADDY | F.SCRUB) || hAt(px, pz) < 1.5 || masks.moraine[ki] > 0.3 || onStrip(px, pz)) { bad = true; break; }
        if (a === 0 && Math.abs(u) <= W / 2) { const g = hAt(px, pz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      }
      if (bad || hi - lo > W * 0.2) continue;
      // (a lip a tyre can take: not level with the hill, and no wall to one crossing the slope)
      const tall = hy + m0 * L + (lip - m0) * L / 2 - hAt(x + dx * L, z + dz * L);
      if (tall < (snow ? 1.4 : 1.0) || tall > (snow ? 3.8 : 3.0)) continue;
      const mx = x + dx * L / 2, mz = z + dz * L / 2;
      if (keepOut.some(([kx, kz, r]) => Math.hypot(kx - mx, kz - mz) < r + L / 2)) continue;
      if (lanes.some((l) => distToSegment(mx, mz, l.x0, l.z0, l.x1, l.z1) < 14 + L / 2)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 70)) continue;
      out.push({ type: 'kicker', kind: snow ? 'ski' : 'kicker', name: snow ? 'Ski jump' : 'Kicker', x: round1(x), z: round1(z),
        dx: Math.round(dx * 1000) / 1000, dz: Math.round(dz * 1000) / 1000, L: round1(L), W: round1(W), lip: Math.round(lip * 100) / 100 });
      break;
    }
  }
  features.push(...out);
}

/**
 * The airstrip: a runway 240 m long falling 12 % down the hill on a shelf built out from it, level across, sealed; at
 * its foot the shelf ends in a steep drop (rounded at the lip and at its foot, so a tyre flies off it and the ground has
 * no crease), its sides falling away to the hill as steeply. The apron beside its top is level. Returns the apron
 * (1 per grid point), what the props need (meta), and a function giving the plane's flight path.
 */
function buildRunway(A) {
  const { h, flags } = A, R = RUNWAY;
  const yTop = heightAtGrid(h, R.x, R.top);
  const yAt = (z) => yTop - R.grade * (R.top - Math.min(R.top, z));
  const yEnd = yAt(R.end);
  // the drop past the end: its slope eases from the runway's 12 % to 85 % over the first 18 m
  const dropAt = (e) => {
    const a = Math.min(e, 18), u = a / 18;
    const lip = R.grade * a + (0.85 - R.grade) * 18 * (u * u * u - 0.5 * u * u * u * u);      // (integral of the eased slope)
    return yEnd - lip - 0.85 * Math.max(0, e - 18);
  };
  const apron = new Uint8Array(N * N);
  const AP = { x: R.x + 42, z: R.top - 34, hw: 22, hd: 26 };
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    if (z < R.end - 160 || z > R.top + 40) continue;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i, ax = Math.abs(x - R.x);
      if (ax > R.hw + 120) continue;
      const nat = h[k];
      // the shelf's height straight along it: the runway, the apron level with its top, the drop past its end
      let top;
      if (z > R.top) top = nat - 60;              // (above the top: the hill as it is; the blend below brings the runway in)
      else if (z >= R.end) top = yAt(z);
      else top = dropAt(R.end - z);
      // its sides: level for the runway's width and a shoulder, and over the apron beside it (which falls with the runway,
      // so the plane taxis straight across onto it), then falling away at 85 % (rounded) from whichever is nearer
      const sideA = Math.hypot(Math.max(0, Math.abs(x - AP.x) - AP.hw), Math.max(0, Math.abs(z - AP.z) - AP.hd));
      const side = Math.min(Math.max(0, ax - R.hw - 4), sideA);
      let y = smax(nat, top - 0.85 * side, 5);
      if (sideA === 0) apron[k] = 1;
      if (z > R.top && z < R.top + 40 && ax < R.hw + 4) y = lerp(yTop, nat, smoothstep(R.top, R.top + 40, z));
      h[k] = y;
      if (ax < R.hw && z <= R.top + 2 && z >= R.end) flags[k] |= F.SEALED;
    }
  }
  const meta = {
    x: R.x, top: R.top, end: R.end, hw: R.hw, yTop: round1(yTop), yEnd: round1(yEnd),
    terminal: { x: R.x - R.hw - 26, z: R.top - 30, yaw: Math.PI / 2 }, tower: { x: R.x - R.hw - 24, z: R.top - 62, yaw: Math.PI / 2 },
    hangar: { x: AP.x + 8, z: AP.z - 14, yaw: -Math.PI / 2 }, apron: { x: AP.x, z: AP.z, hw: AP.hw, hd: AP.hd },
  };
  // the flight path: from the apron onto the runway and down it on its wheels (the ground's own height every 4 m), off the
  // end climbing 10 %, on down the valley, round to the east and away down the Dudh Kosi's gorge, far past the edge of
  // the map into the haze (where it turns round, out of sight, and comes back the same way to land). pace: how much
  // faster than its taxiing speed it goes at each point (it flies at 2.5 times that).
  const flight = (hh) => {
    const g = (x, z) => heightAtGrid(hh, clamp(x, -1020, 1020), clamp(z, -1020, 1020));
    const pts = [], ys = [], pace = [];
    const way = [{ x: AP.x, z: AP.z + 6 }, { x: R.x + 12, z: R.top - 40 }, { x: R.x, z: R.top - 62 }, { x: R.x, z: R.end }];
    for (let k = 1; k < way.length; k++) {
      const a = way[k - 1], b = way[k], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 4));
      for (let q = k === 1 ? 0 : 1; q <= n; q++) { const x = a.x + (b.x - a.x) * q / n, z = a.z + (b.z - a.z) * q / n; pts.push({ x, z }); ys.push(g(x, z)); pace.push(1); }
    }
    const air = [];
    for (let z = R.end - 40; z >= -330; z -= 50) air.push({ x: R.x, z });
    for (let k = 1; k <= 12; k++) { const a = (k / 12) * Math.PI / 2; air.push({ x: R.x + 320 * (1 - Math.cos(a)), z: -330 - 320 * Math.sin(a) }); }
    for (let x = R.x + 380; x <= 5400; x += 60) air.push({ x, z: -652 });
    let s = 0, p0 = pts[pts.length - 1];
    for (const p of air) {
      s += Math.hypot(p.x - p0.x, p.z - p0.z); p0 = p;
      // (never lower than 40 m over the ground once it is away from the runway)
      const y = Math.max(yEnd + 0.1 * s, g(p.x, p.z) + 40 * smoothstep(0, 120, s));
      pts.push(p); ys.push(y); pace.push(1 + 1.5 * smoothstep(0, 400, s));
    }
    return { type: 'flightPath', name: 'Twin Otter', points: pts.map((p) => ({ x: round1(p.x), z: round1(p.z) })), ys: ys.map((y) => Math.round(y * 100) / 100), pace: pace.map((v) => Math.round(v * 100) / 100) };
  };
  return { apron, meta, flight };
}

// The look: thin high-altitude light, deep blue sky, milky glacial water, the highest mountains on earth all round.
export const LOOK = {
  palette: {
    0: 0x6e9a3a,   // pasture -> rice, the village and the high pastures
    1: 0x7a7a46,   // long grass -> dry hill grass and the forest floor
    2: 0x5a4a38,   // mud -> wet trail mud
    3: 0xa8a49a,   // sand -> glacial silt
    4: 0x8a8780,   // rock -> grey granite, moraine rubble, the stone walls
    5: 0x3e4a2e,   // scrub -> rhododendron and juniper undergrowth
    6: 0xe8edf2,   // shell -> snow and ice
    7: 0x6a6a62,   // mudflat -> river bed
    8: 0x9a948a,   // gravel -> stone trail
    9: 0x3e4044,   // asphalt: the highway, the runway
    10: 0x8fb4b4,  // water: milky glacial grey-green
    11: 0xe8e4d4,  // road paint
    12: 0x5e8e34,  // greener rice rows
    13: 0x8a7a5a,  // worn
  },
  sea: [0xa8c4c0, 0x8fb0b0, 0x6a9296],
  ring: { grass: 0x44502e, high: 0x6a6a5e, sand: 0x9e9a8e, shallow: 0x8fb0b0 },
  // the land beyond the square: high and rugged, the river's gorge running on through it, rising to the ice behind
  outer: (x, z, n2) => {
    const r = 1 - Math.abs(n2.fbm(x / 520, z / 520, 3));
    const hill = 230 + 290 * r * r + 60 * n2.noise(x / 230, z / 230) + 120 * smoothstep(900, 1600, z);
    const v = Math.exp(-(((z + 655) / 200) ** 2)) * smoothstep(1000, 1150, Math.abs(x));
    return lerp(hill, -6, v);
  },
  // sd: degrees, 0 = toward -Z (down the valley). Ama Dablam's spire and Thamserku in front, across the valley; the
  // Everest massif (Nuptse's wall, Lhotse, Everest) behind, up the glacier.
  skyline: (sd, n2, a) => {
    const ad = Math.abs(sd);
    const ridge = 0.5 + 0.5 * n2.fbm(a * 6, 2.3, 4);
    const peaks = Math.pow(Math.abs(n2.noise(a * 26, 1.7)), 0.7);
    const g = (c, w) => Math.exp(-(((sd - c) / w) ** 2));
    const front = 1 - smoothstep(70, 105, ad);
    // in front: Ama Dablam (a spire with its shoulders, right of centre), Thamserku and Kangtega (left)
    const amaDablam = 1500 * g(22, 3.2) + 700 * g(22, 9) + 300 * g(27, 2.5);
    const kangtega = 1000 * g(-26, 9) + 500 * g(-14, 5) + 400 * g(-38, 6);
    const range = 620 + 700 * ridge * ridge + 300 * peaks * ridge;
    // behind (|sd| near 180): Nuptse's long wall, Everest peeping over it, Lhotse
    const bd = 180 - ad, sgn = sd >= 0 ? 1 : -1, gb = (c, w) => Math.exp(-(((bd * sgn - c) / w) ** 2));
    const back = 1 - smoothstep(60, 95, bd);
    const massif = 1500 * gb(-8, 16) + 700 * gb(-14, 3.5) + 900 * gb(10, 6) + 500 * gb(-30, 7);
    const hi = lerp(380 + 300 * ridge * ridge + 120 * peaks * ridge, range, Math.max(front, back)) + (amaDablam + kangtega) * front + massif * back;
    const hgt = hi;
    const snow = hgt > 1000 ? (hgt - 900) * Math.max(front, back) : 0;
    return { h: hgt, snow, haze: lerp(0.55, 0.3, Math.max(front, back)) };
  },
  hills: { near: 0x4e5c66, far: 0x6e7c88, haze: 0xc6d6e6, snow: 0xf2f6fc },
  sky: { cloudLift: 800, top: 0x1e56b0, horizon: 0xd6e4f2, fog: 0xc8d8e6, near: 650, far: 4200, sunDir: [-0.55, 0.66, 0.5],
    sun: 0xfff4e2, sunI: 3.2, hemiSky: 0xc2d6f2, hemiGround: 0x5e5a46, hemiI: 0.8 },
  tint: { high: [330, 470] },
};
