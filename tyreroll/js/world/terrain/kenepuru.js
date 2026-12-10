// Kenepuru: a sheep station on a steep spur in Kenepuru Sound, Marlborough Sounds, Aotearoa New Zealand. The Sounds are
// drowned river valleys: bush-dark hills of 300-400 m going straight down into deep, calm green water. Pure data (no
// THREE), deterministic.
//
// Layout (x east, z; downhill toward -Z, the sea at the -Z end):
//   +Z ............ the ridge, ~360 m along z ~ 640: a saddle at x ~ -120 where Kenepuru Road comes over, the east
//                   peak (~390 m, the trig) at x ~ 420, a lower west peak at x ~ -640. Beyond it the land falls away
//                   to the +Z edge.
//   the spur ...... pasture from the ridge to the bay, between two bush gullies (west x ~ -320, east x ~ 320): steep
//                   faces (0.4-0.45), a bench at ~170-190 m (z ~ -100..0) with the woolshed and yards, the farmhouse
//                   low down near the bay. More paddocks on the east spur (x ~ 450-800) with a farm dam.
//   west flank .... a pine plantation under the ridge and the clear-fell below it, slash and stumps, with the road
//                   switchbacking down through both; kānuka and bush down to the shore and out along the west headland.
//   the bay ....... a shingle beach and a small flat at the mouth of the west gully (x ~ -340, z ~ -580): baches, a
//                   boatshed, the jetty and moorings. Kenepuru Road clings round the bay just above the water and leaves
//                   by the east edge. Headlands west (x ~ -820) and east (x ~ 770) reach down into the sound; the water
//                   is 30-45 m deep further out, with a mussel farm and a salmon farm.
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1, pointInPolygon, polygonBounds, segIntersect, distToSegment } from './geom.js';
import { smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { startArea, finishArea, flattenPad, flattenRect, flattest, site, edgeRim, F, G, N, CELL, X0, heightAtGrid, road } from './areaKit.js';
import { monotoneTable, rasterPaddocks } from './build.js';

// Where the spots are (fixed, so other modules can know them without building the hill).
export const SITES = [
  { id: 'msSaddle', name: 'The Saddle', difficulty: 2, theme: 'saddle', x: -120, z: 575, aim: { x: -40, z: -560 },
    description: 'Where the road comes over the top. Straight down the spur, past the woolshed and into the bay. Togs optional.' },
  { id: 'msBush', name: 'Bush Edge', difficulty: 3, theme: 'bush', x: 222, z: 440, aim: { x: 250, z: -300 },
    description: 'Down the edge of the east gully, the ponga on one side and the ewes on the other. Lean the wrong way and she’s gone bush.' },
  { id: 'msClearfell', name: 'Clear-fell', difficulty: 4, theme: 'clearfell', x: -700, z: 215, aim: { x: -730, z: -300 },
    description: 'The top of the old pine block. Slash, stumps and skid tracks all the way to the water. Bring a spare.' },
  { id: 'msBach', name: 'Bach Run', difficulty: 2, theme: 'bach', x: -200, z: -330, aim: { x: -270, z: -640 },
    description: 'Over the baches’ back fences, across the road and off the end of the jetty. Mind the barbecue.' },
  { id: 'msRidge', name: 'Trig Ridge', difficulty: 5, theme: 'ridge', x: 420, z: 610, aim: { x: 560, z: -400 },
    description: 'The top of the station, by the trig. The steepest face in the Sounds and nothing but sheep and sea below it.' },
  { id: 'msRoad', name: 'Kenepuru Road', difficulty: 3, theme: 'road', road: true, x: -334, z: 422,
    description: 'Gravel, hairpins and a long way down. Every rental campervan in Marlborough has met this road. Now you.' },
];

// ---------------------------------------------------------------- the look
export const LOOK = {
  palette: {
    0: 0x8e9a4a,   // pasture: dry summer green-gold
    1: 0x9e9a5e,   // long grass: straw, browntop seed heads
    2: 0x5a4632,   // mud: clay, skid sites
    3: 0xb2a888,   // sand: pale grey-gold shingle
    4: 0x8a8070,   // rock: greywacke, grey-brown
    5: 0x2f4a2a,   // scrub: under the bush, dark olive
    6: 0xd6d0be,   // shell: bleached shingle
    7: 0x4f5e54,   // sea floor
    8: 0x9d9482,   // gravel road
    9: 0x3b3d40,   // asphalt
    10: 0x4a5a3a,  // dam water
    11: 0xdcd8cc,  // road paint
    12: 0x76883c,  // the greener patches
    13: 0xa08e5c,  // sheep-camp wear
  },
  sea: [0x6fb5a4, 0x2a7a72, 0x17524c],
  ring: { grass: 0x33502f, high: 0x284226, sand: 0x8a8270, shallow: 0x3b6a62 },
  // the land beyond the square: the sound runs on east and west past the -Z side, its far shore ~1.5 km away
  outer: (x, z, n2) => {
    const nz = n2.fbm(x / 700, z / 700, 3);
    const hills = 170 + 220 * (0.5 + 0.5 * nz);
    const near = -900 + 90 * n2.noise(x / 520, 3.3), far = -2500 + 260 * n2.noise(x / 650, 7.1);
    if (z > near) return Math.min(hills, -4 + (z - near) * 0.45);
    if (z < far) return Math.min(hills, -4 + (far - z) * 0.45);
    return -Math.min(40, 6 + Math.min(z - far, near - z) * 0.12);
  },
  // layered bush hills all round; lower and hazier down the sound (-Z)
  skyline: (sd, n2, a) => {
    const ridge = 0.5 + 0.5 * n2.fbm(a * 5, 3.1, 4), layer = Math.abs(n2.noise(a * 17, 8.2));
    const sound = 1 - smoothstep(25, 70, Math.abs(sd));
    return { h: (1 - 0.4 * sound) * (260 + 300 * ridge * ridge + 90 * layer * ridge), snow: 0, haze: 0.42 + 0.2 * sound };
  },
  hills: { near: 0x2c4a34, far: 0x46626c, haze: 0xb2c8d6 },
  sky: { cloudLift: 150, top: 0x2c6bc4, horizon: 0xd2e3ee, fog: 0xc6d8e2, near: 500, far: 3300, sunDir: [0.65, 0.55, 0.52],
    sun: 0xfff0d6, sunI: 2.9, hemiSky: 0xc8dcf0, hemiGround: 0x6a6236, hemiI: 0.8 },
  tint: { high: [250, 380] },
};

// downhill profile along s (metres up from the shore, warped): [s, height]
const PROFILE = [
  [-1600, -48], [-700, -44], [-350, -36], [-150, -26], [-50, -14], [-15, -4], [0, 0.4], [12, 3.5], [35, 13], [80, 33],
  [160, 70], [260, 115], [350, 150], [420, 168], [480, 180], [560, 194], [640, 210], [720, 228], [800, 256], [880, 284],
  [960, 310], [1040, 334], [1120, 356], [1190, 370], [1240, 377], [1290, 379], [1350, 374], [1500, 342], [1700, 305], [2200, 272],
];
// the same hill without the bench (the west flank and the far east): one even face
const PLAIN = PROFILE.filter(([s]) => s <= 350 || s >= 720);
const PF = -1600, PT = 2200;
const CREST = 660;                 // s of the crest is ~1300: z = 1300 - 640
const BAY_X = -340;                // the bay head and the beach (mouth of the west gully)

// the shore: how far down (-Z) the sea starts at x, relative to z = -640 (positive: a bay; negative: a point)
const shoreShift = (x) => 120 * Math.exp(-(((x - BAY_X) / 180) ** 2)) + 70 * Math.exp(-(((x - 330) / 100) ** 2))
  - 110 * Math.exp(-(((x - 40) / 100) ** 2)) + 30 * Math.exp(-(((x + 620) / 120) ** 2));
// the headlands: long bush ridges running out into the sound, falling to a point at the -Z end
const HEADLANDS = [
  { ax: (z) => -805 + 40 * Math.sin(z / 150 + 1), top: -230, tip: -990, H: 150 },
  { ax: (z) => 790 + 30 * Math.sin(z / 170), top: -230, tip: -985, H: 148 },
];
const lowW = (z) => smoothstep(0, -850, z);            // the shore's bends shape the low ground only
// the two bush gullies: axis x(z), half width, depth cap; they run from below the ridge to the bay
const gullyW = { ax: (z) => -295 - 45 * smoothstep(400, -560, z) + 38 * Math.sin(z / 190) + 14 * Math.sin(z / 67 + 2), w: (z) => 100 + 90 * smoothstep(500, -200, z) + 18 * Math.sin(z / 97),
  mouth: (z) => smoothstep(-600, -380, z) };
const gullyE = { ax: (z) => 300 + 30 * smoothstep(400, -560, z) + 34 * Math.sin(z / 170 + 1) + 12 * Math.sin(z / 59), w: (z) => 90 + 80 * smoothstep(500, -200, z) + 16 * Math.sin(z / 83 + 1),
  mouth: (z) => smoothstep(-640, -440, z) };
const GULLY_TOP = 560;

const PLANTATION = [{ x: -1024, z: 600 }, { x: -760, z: 610 }, { x: -600, z: 590 }, { x: -510, z: 520 }, { x: -480, z: 400 },
  { x: -500, z: 260 }, { x: -1024, z: 240 }];
const CLEARFELL = [{ x: -1024, z: 240 }, { x: -500, z: 260 }, { x: -520, z: 140 }, { x: -515, z: -60 }, { x: -500, z: -200 },
  { x: -530, z: -320 }, { x: -620, z: -400 }, { x: -760, z: -420 }, { x: -1024, z: -380 }];

export function buildKenepuru(seed) {
  const A = startArea(seed);
  const { h, flags, grid, n2, features } = A;
  const prof = monotoneTable(PROFILE, PF, PT, 1), plain = monotoneTable(PLAIN, PF, PT, 1);
  const P = (s) => { const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0; return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
  const Q = (s, b) => {
    const q = clamp(s - PF, 0, PT - PF - 1.001), k = q | 0;
    return lerp(plain[k] + (plain[k + 1] - plain[k]) * (q - k), prof[k] + (prof[k + 1] - prof[k]) * (q - k), b);
  };
  const NN = N * N;
  // ---------- 1. the hill ----------
  // slow fields on an 8 m grid (warp of the contours, rolling relief), a finer one on 4 m; bilinear up to 2 m
  const NC = 257, NF = 513;
  const warpC = new Float32Array(NC * NC), relC = new Float32Array(NC * NC), ribC = new Float32Array(NC * NC), fineC = new Float32Array(NF * NF);
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
    const x = X0 + i * 8, z = X0 + j * 8;
    warpC[j * NC + i] = n2.fbm(x / 430, z / 430 + 5.1, 2);
    relC[j * NC + i] = n2.fbm(x / 230 + 3.3, z / 230, 3);
    ribC[j * NC + i] = n2.fbm(x / 120 + 7.7, z / 430 - 2.2, 2);          // stretched down the fall line: spurs and runnels
  }
  for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) fineC[j * NF + i] = n2.noise((X0 + i * 4) / 46 + 9.7, (X0 + j * 4) / 46);
  const c8 = (C, i, j) => {
    const i0 = i >> 2, j0 = j >> 2, u = (i & 3) * 0.25, v = (j & 3) * 0.25, k = j0 * NC + i0;
    const k1 = i0 < NC - 1 ? 1 : 0, kn = j0 < NC - 1 ? NC : 0;
    const a = C[k] + (C[k + k1] - C[k]) * u, b = C[k + kn] + (C[k + kn + k1] - C[k + kn]) * u;
    return a + (b - a) * v;
  };
  const c4 = (i, j) => {
    const i0 = i >> 1, j0 = j >> 1, u = (i & 1) * 0.5, v = (j & 1) * 0.5, k = j0 * NF + i0;
    const k1 = i0 < NF - 1 ? 1 : 0, kn = j0 < NF - 1 ? NF : 0;
    const a = fineC[k] + (fineC[k + k1] - fineC[k]) * u, b = fineC[k + kn] + (fineC[k + kn + k1] - fineC[k + kn]) * u;
    return a + (b - a) * v;
  };
  const rough = (x, z) => {
    const i = clamp(Math.round((x - X0) / CELL), 0, N - 1), j = clamp(Math.round((z - X0) / CELL), 0, N - 1);
    return c8(relC, i, j);
  };
  // per column and per row
  const dS = new Float32Array(N), swX = new Float32Array(N), swZ = new Float32Array(N), bench = new Float32Array(N), kDip = new Float32Array(N), kPeak = new Float32Array(N), beachL = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = X0 + i * CELL;
    dS[i] = shoreShift(x);
    bench[i] = smoothstep(-560, -380, x) * (1 - smoothstep(700, 860, x));
    kDip[i] = -0.07 * Math.exp(-(((x + 120) / 130) ** 2));                                   // the saddle
    kPeak[i] = 0.05 * Math.exp(-(((x - 420) / 170) ** 2)) + 0.02 * Math.exp(-(((x + 640) / 220) ** 2)) + 0.012 * n2.noise(x / 260, 4.4);
    beachL[i] = 1 - smoothstep(110, 230, Math.abs(x - BAY_X));
    swX[i] = Math.exp(-(((x + 112) / 75) ** 2));
  }
  const gW = [gullyW, gullyE];
  const gx = [new Float32Array(N), new Float32Array(N)], gw = [new Float32Array(N), new Float32Array(N)], gm = [new Float32Array(N), new Float32Array(N)];
  const lw = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    lw[j] = lowW(z);
    swZ[j] = 20 * smoothstep(620, 470, z) * smoothstep(120, 340, z);     // the hollow under the saddle (a gully head in grass)
    for (let g = 0; g < 2; g++) {
      gx[g][j] = gW[g].ax(z); gw[g][j] = gW[g].w(z);
      gm[g][j] = z > GULLY_TOP ? 0 : smoothstep(GULLY_TOP, 380, z) * gW[g].mouth(z);
    }
  }
  // headland crest per row: rising from the tip, faded in below z = top
  const hlx = HEADLANDS.map((H0) => Array.from({ length: N }, (_, j) => {
    const z = X0 + j * CELL, t = clamp((z - H0.tip) / (H0.top - H0.tip), 0, 1), on = smoothstep(H0.top + 80, H0.top - 150, z);
    return { x: H0.ax(z), on: z < H0.top + 80 ? 1 : 0, crest: lerp(Q(z + 640, 0) - 16, -8 + H0.H * Math.pow(t, 0.8), on) };
  }));
  const S = new Float32Array(NN);         // s (metres up from the shore) per cell, kept for the ground pass
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL, wz = lw[j];
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL, k = j * N + i;
      const s = z + 640 - dS[i] * wz + 22 * c8(warpC, i, j);
      S[k] = s;
      let hb = Q(s, bench[i]);
      if (s > 300) hb *= 1 + kDip[i] * smoothstep(300, 1250, s) + kPeak[i] * smoothstep(850, 1290, s);
      // the beach and the little flat behind it
      const bl = beachL[i];
      if (bl > 0 && s < 460 && s > -80) {
        const B = s < 0 ? P(s) * 0.55 : 0.4 + 0.042 * s;
        hb = lerp(hb, B, bl * (1 - smoothstep(90, 460, s)));
      }
      hb -= swZ[j] * swX[i];
      // the gullies
      for (let g = 0; g < 2; g++) {
        const m = gm[g][j];
        if (m <= 0) continue;
        const d = Math.abs(x - gx[g][j]), W = gw[g][j];
        if (d >= W) continue;
        const c = 1 - smoothstep(0, W, d);
        hb -= Math.min(52, 0.27 * Math.max(0, hb)) * m * c;
      }
      // the headlands (a smooth max with the hill, so they grow out of it)
      for (let q = 0; q < 2; q++) {
        const hl = hlx[q][j];
        if (hl.on <= 0) continue;
        const dx = x - hl.x, r = hl.crest - 0.55 * (Math.sqrt(dx * dx + 1600) - 40);
        const kk = 24, d0 = Math.max(kk - Math.abs(r - hb), 0) / kk;
        hb = Math.max(hb, r) + d0 * d0 * kk * 0.25;
      }
      // rolling relief: bigger up high
      const amp = hb > 0 ? 1.2 + 9 * smoothstep(15, 230, hb) : 0.8;
      const rib = hb > 0 ? 11 * smoothstep(10, 120, hb) * (1 - 0.6 * bench[i] * smoothstep(380, 470, s) * smoothstep(700, 620, s)) : 0;
      hb += amp * c8(relC, i, j) + rib * c8(ribC, i, j) + (hb > 3 ? 1.1 : 0.3) * c4(i, j);
      h[k] = hb;
    }
  }
  // greywacke outcrops on the steep tops
  const rnd = mulberry32(hashSeed(seed, 41));
  const knobs = [{ x: 520, z: 560 }, { x: 330, z: 600 }, { x: -600, z: 640 }, { x: 760, z: -560 }, { x: -820, z: -700 }, { x: 880, z: 250 }];
  for (const k of knobs) {
    const r = 8 + rnd() * 5, a = 1.8 + rnd() * 2;
    stampDisc(grid, k.x, k.z, r, (idx, d) => { h[idx] += a * (1 - smoothstep(0, r, d)) ** 2; if (d < r * 0.8) flags[idx] |= F.ROCK; });
    features.push({ type: 'outcrop', name: 'Greywacke outcrop', x: k.x, z: k.z, r: round1(r) });
  }

  // hills round the edge of the map (not across the sea)
  edgeRim(A);
  // ---------- 2. buildings on the farm (pads first, the roads cut in after) ----------
  const ws = flattest(h, 150, -40, 40, 20);
  const wsY = flattenPad(h, grid, ws, 22, 14);
  const fh = flattest(h, 110, -575, 20, 16);
  const fhY = flattenPad(h, grid, fh, 17, 12);
  // farm dam on the east spur's bench
  const pc = flattest(h, 560, -60, 50, 26), pr = 20;
  {
    let lo = Infinity;
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; lo = Math.min(lo, heightAtGrid(h, pc.x + Math.cos(a) * pr, pc.z + Math.sin(a) * pr)); }
    let sum = 0, cnt = 0;
    stampDisc(grid, pc.x, pc.z, pr, (idx) => { sum += h[idx]; cnt++; });
    const Lp = Math.min(sum / cnt, lo + 0.6) - 0.2;
    stampDisc(grid, pc.x, pc.z, pr + 26, (idx, d) => {
      let target;
      if (d < pr) target = Lp - 0.05;
      else if (d < pr + 3) target = lerp(Lp - 0.05, Lp + 0.8, (d - pr) / 3);
      else if (d < pr + 6) target = Lp + 0.8;
      else target = Lp + 0.8 - 0.5 * (d - pr - 6);
      if (d < pr + 3) h[idx] = target;
      else h[idx] = Math.max(target, lerp(Lp + 0.8, h[idx], smoothstep(pr + 3, pr + 16, d)));
      if (d < pr) flags[idx] |= F.POND;
      else if (d < pr + 4) flags[idx] |= F.MUD;
    });
    A.ponds.push({ x: pc.x, z: pc.z, r: pr, level: Lp });
    features.push({ type: 'pond', name: 'Farm dam', x: round1(pc.x), z: round1(pc.z), r: pr, waterY: round1(Lp), depth: 1.2, bankR: pr + 6 });
  }

  // ---------- 3. roads ----------
  // Kenepuru Road comes over the saddle, switchbacks down the west flank (through the pines and the clear-fell), runs
  // round the bay just above the water and climbs away to the east. Its legs follow the contours of the hill.
  const contourZ = (x, T, zTop, zBot) => {
    let prev = heightAtGrid(h, x, zTop);
    if (prev <= T) return zTop;
    for (let z = zTop - 2; z >= zBot; z -= 2) {
      const y = heightAtGrid(h, x, z);
      if (y <= T) return z + 2 * (T - y) / (prev - y || 1);
      prev = y;
    }
    return zBot;
  };
  const saddleY = heightAtGrid(h, -120, CREST - 20);
  const ctrl = [{ x: -240, z: 1030 }, { x: -200, z: 900 }, { x: -150, z: 780 }, { x: -124, z: CREST + 10 }];
  const leg = (xa, xb, Ta, Tb, step, zTop) => {
    const n = Math.max(2, Math.round(Math.abs(xb - xa) / step));
    for (let q = 0; q <= n; q++) {
      const x = xa + ((xb - xa) * q) / n, T = Ta + ((Tb - Ta) * q) / n;
      ctrl.push({ x, z: contourZ(x, T, zTop, -1000) });
    }
  };
  const hairpin = (x, side) => {             // the turn between two legs: a point out beyond the end, half way down
    const a = ctrl[ctrl.length - 1];
    ctrl.push({ x: x + side * 34, z: a.z - 30 });
  };
  const Ts = saddleY - 10;
  leg(-150, -860, Ts, Ts - 22, 50, CREST - 30);
  hairpin(-860, -1);
  leg(-830, -540, Ts - 32, Ts - 74, 50, 640);
  hairpin(-540, 1);
  leg(-560, -850, Ts - 84, Ts - 126, 50, 640);
  hairpin(-850, -1);
  leg(-820, -540, Ts - 136, Ts - 176, 50, 640);
  hairpin(-540, 1);
  leg(-560, -760, Ts - 186, Ts - 222, 50, 640);
  hairpin(-760, -1);
  leg(-730, -440, Ts - 232, 12, 40, 640);
  leg(-400, 320, 6, 6, 40, -300);
  leg(360, 1060, 8, 14, 40, -300);
  // the baches: planned along the road (before it is cut in) and their pads levelled first
  const mainPl = resampleSpline(ctrl, 4);
  const coastZ = (x) => {
    let best = null;
    for (let k = 0; k < mainPl.n - 1; k++) {
      if ((mainPl.x[k] - x) * (mainPl.x[k + 1] - x) <= 0 && mainPl.z[k] < -300) {
        const u = (x - mainPl.x[k]) / ((mainPl.x[k + 1] - mainPl.x[k]) || 1), zz = lerp(mainPl.z[k], mainPl.z[k + 1], u);
        if (best === null || zz < best) best = zz;
      }
    }
    return best === null ? -600 : best;
  };
  // the jetty, at the east end of the beach; the boatshed beside it
  const shoreAt = (x, zFrom) => { for (let z = zFrom; z > -1020; z -= 1) if (heightAtGrid(h, x, z) < 0) return z; return -1020; };
  const jx = BAY_X + 85, jzs = shoreAt(jx, -400);
  const jBase = { x: jx, z: jzs + 4 };
  const jg = { x: heightAtGrid(h, jx + 4, jzs - 10) - heightAtGrid(h, jx - 4, jzs - 10), z: heightAtGrid(h, jx, jzs - 6) - heightAtGrid(h, jx, jzs - 14) };
  const jYaw = Math.atan2(jg.x, jg.z);                       // heading out over the water (downhill), 0 = -Z
  const bsx = BAY_X + 50, bszs = shoreAt(bsx, -400);
  const boatshed = { x: bsx, z: bszs + 7 };
  flattenRect(h, grid, boatshed, 5, 7, jYaw, 5, 1.3);
  const houses = [];
  {
    const rb = mulberry32(hashSeed(seed, 31));
    for (let q = 4; q < mainPl.n - 4; q += 2) {
      const x = mainPl.x[q], z = mainPl.z[q];
      if (x < BAY_X - 170 || x > BAY_X + 140 || z > -300) continue;
      if (rb() < 0.35) continue;
      const dx = mainPl.x[q + 1] - mainPl.x[q - 1], dz = mainPl.z[q + 1] - mainPl.z[q - 1], L = Math.hypot(dx, dz) || 1;
      const side = rb() < 0.6 ? 1 : -1, off = 15 + rb() * 10;
      const hx = x - (dz / L) * off * side, hz = z + (dx / L) * off * side;
      const y0 = heightAtGrid(h, hx, hz);
      if (y0 < 2.2 || y0 > 24) continue;
      if (houses.some((o) => Math.hypot(o.x - hx, o.z - hz) < 24)) continue;
      if (Math.hypot(hx - jBase.x, hz - jBase.z) < 24 || Math.hypot(hx - boatshed.x, hz - boatshed.z) < 20) continue;
      const yaw = Math.atan2(dx, dz) + Math.PI / 2;
      const w = 7 + rb() * 3, d = 6 + rb() * 2;
      const y = flattenRect(h, grid, { x: hx, z: hz }, w / 2 + 2, d / 2 + 2, yaw, 6);
      houses.push({ x: round1(hx), z: round1(hz), y: round1(y), yaw: Math.round(yaw * 1000) / 1000, w: round1(w), d: round1(d) });
      if (houses.length >= 10) break;
    }
  }
  // the farm track: from the road round the bay, up the east side of the spur, past the farmhouse to the woolshed
  const tx0 = 285, tz0 = coastZ(tx0);
  const trackCtrl = [{ x: tx0, z: tz0 }, { x: 240, z: coastZ(240) + 22 }, { x: fh.x + 44, z: fh.z - 6 }, { x: fh.x + 50, z: fh.z + 36 }];
  for (let z = fh.z + 90, q = 0; z < ws.z - 40; z += 62, q++) trackCtrl.push({ x: q % 2 ? 150 : 245, z });
  trackCtrl.push({ x: ws.x + 34, z: ws.z - 30 }, { x: ws.x + 26, z: ws.z + 4 });
  const track = road(A, trackCtrl, false, resampleSpline);
  // (the road is cut in after the track, so the road stays level where they meet)
  const mainRoad = road(A, ctrl, false, resampleSpline, 3.4);     // (6.8 m cut: two log trucks pass)
  // (1.31: the hairpins are only some 30 m across, too tight for a 15 m log truck to keep to its lane: as on a real
  // back-country road, every bend tighter than 32 m is cut out wider, 8 m either side of the middle and 24 m on past
  // each end of the bend, on the road's own grade. The aprons go on the feature, so that nothing is set down on them)
  const aprons = [], RP = mainRoad, tight = new Uint8Array(RP.n);
  for (let k = 3; k < RP.n - 3; k++) {
    const ax = RP.x[k - 3], az = RP.z[k - 3], bx = RP.x[k], bz = RP.z[k], cx = RP.x[k + 3], cz = RP.z[k + 3];
    const cr = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
    const R = (Math.hypot(bx - ax, bz - az) * Math.hypot(cx - bx, cz - bz) * Math.hypot(cx - ax, cz - az)) / (4 * cr || 1e-9);
    if (R < 32) for (let q = Math.max(0, k - 6); q <= Math.min(RP.n - 1, k + 6); q++) tight[q] = 1;
  }
  // how wide, sample by sample: 8 m on a tight bend, easing back to the road's own 3.4 over 5 samples (20 m) each side
  const wide = new Float32Array(RP.n);
  for (let k = 0; k < RP.n; k++) if (tight[k]) for (let q = Math.max(0, k - 5); q <= Math.min(RP.n - 1, k + 5); q++) wide[q] = Math.max(wide[q], 1 - Math.abs(q - k) / 6);
  const RH = RP.heights, SH = 6;
  for (let k = 0; k < RP.n; k++) {
    if (!(wide[k] > 0)) continue;
    let b = k; while (b + 1 < RP.n && wide[b + 1] > 0) b++;
    const a0 = Math.max(0, k - 1), b0 = Math.min(RP.n - 1, b + 1);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let q = a0; q <= b0; q++) { x0 = Math.min(x0, RP.x[q]); x1 = Math.max(x1, RP.x[q]); z0 = Math.min(z0, RP.z[q]); z1 = Math.max(z1, RP.z[q]); }
    const pad = 8 + SH;
    const i0 = Math.max(0, Math.floor((x0 - pad - X0) / CELL)), i1 = Math.min(N - 1, Math.ceil((x1 + pad - X0) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - pad - X0) / CELL)), j1 = Math.min(N - 1, Math.ceil((z1 + pad - X0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = X0 + i * CELL, z = X0 + j * CELL;
      // the nearest point of the whole road (a run's neighbours too: never a height from round the next bend)
      let d = Infinity, at = 0;
      for (let q = Math.max(1, a0 - 8); q <= Math.min(RP.n - 1, b0 + 8); q++) {
        const ax = RP.x[q - 1], az = RP.z[q - 1], vx = RP.x[q] - ax, vz = RP.z[q] - az, L2 = vx * vx + vz * vz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), e = Math.hypot(x - ax - vx * u, z - az - vz * u);
        if (e < d) { d = e; at = q - 1 + u; }
      }
      const q = Math.min(RP.n - 2, Math.floor(at)), u = at - q, w = wide[q] * (1 - u) + wide[q + 1] * u;
      if (!(w > 0) || at < a0 - 0.01 || at > b0 + 0.01) continue;
      const hw = 3.4 + (8 - 3.4) * w, r = RH[q] * (1 - u) + RH[q + 1] * u, idx = j * N + i;
      if (d < hw) { A.h[idx] = r + 0.05 * (1 - Math.min(1, (d / hw) ** 2)); A.flags[idx] |= F.GRAVEL; }
      else if (d < hw + SH) A.h[idx] = lerp(r, A.h[idx], smoothstep(hw, hw + SH, d));
    }
    for (let q = k; q <= b; q += 2) if (wide[q] >= 0.99) aprons.push({ x: round1(RP.x[q]), z: round1(RP.z[q]), r: 8 });
    k = b;
  }
  // (1.31: log trucks down from the skid site, rental campervans, the locals' utes)
  features.push({ type: 'road', name: 'Kenepuru Road', surface: 'gravel', points: polyToPoints(mainRoad, 2), width: 6.8, lane: 1.7, aprons, traffic: true, cars: 4, mix: ['logTruck', 'ute', 'campervan', 'car'] });
  features.push({ type: 'road', name: 'Woolshed track', surface: 'gravel', points: polyToPoints(track, 2), width: 4.4 });

  // ---------- 4. the bay: beach, jetty, boatshed, baches, moorings, the farms on the water ----------
  features.push({ type: 'jetty', name: 'Jetty', x: round1(jBase.x), z: round1(jBase.z), y: round1(heightAtGrid(h, jBase.x, jBase.z)), yaw: Math.round(jYaw * 1000) / 1000, len: 52 });
  features.push({ type: 'boatshed', name: 'Boatshed', x: round1(boatshed.x), z: round1(boatshed.z), y: 1.3, yaw: Math.round(jYaw * 1000) / 1000 });
  features.push({ type: 'baches', name: 'Baches', houses });
  const moor = [];
  {
    const rm = mulberry32(hashSeed(seed, 33));
    const jdx = -Math.sin(jYaw), jdz = -Math.cos(jYaw);
    for (let t = 0; t < 200 && moor.length < 8; t++) {
      const x = BAY_X + (rm() - 0.5) * 380, z = -600 - rm() * 220;
      const y = heightAtGrid(h, x, z);
      if (y > -3 || y < -18) continue;
      if (moor.some((m) => Math.hypot(m.x - x, m.z - z) < 34)) continue;
      const rx = x - jBase.x, rz = z - jBase.z, al = rx * jdx + rz * jdz;
      if (al > -5 && al < 70 && Math.abs(rx * jdz - rz * jdx) < 18) continue;          // keep the jetty's water clear
      moor.push({ x: round1(x), z: round1(z) });
    }
  }
  features.push({ type: 'moorings', name: 'Moorings', points: moor });
  // the mail boat and the water taxi (1.31): each passes close by the jetty's end and goes round its own loop of the Sound, clear
  // of the moorings, the mussel and salmon farms and the yachts' water. A closed curve through the given points, every 4 m.
  {
    const jdx = -Math.sin(jYaw), jdz = -Math.cos(jYaw), tip = { x: jBase.x + jdx * 52, z: jBase.z + jdz * 52 };
    const loop = (ctrl) => {
      const out = [], n = ctrl.length;
      for (let k = 0; k < n; k++) {
        const p0 = ctrl[(k + n - 1) % n], p1 = ctrl[k], p2 = ctrl[(k + 1) % n], p3 = ctrl[(k + 2) % n];
        const m = Math.max(2, Math.round(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 4));
        for (let q = 0; q < m; q++) {
          const t = q / m, t2 = t * t, t3 = t2 * t;
          const cr = (a0, a1, a2, a3) => 0.5 * (2 * a1 + (a2 - a0) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t2 + (3 * a1 - a0 - 3 * a2 + a3) * t3);
          out.push({ x: round1(cr(p0.x, p1.x, p2.x, p3.x)), z: round1(cr(p0.z, p1.z, p2.z, p3.z)) });
        }
      }
      return out;
    };
    // (the mail boat crosses just past the jetty's end, 8 m out, then goes out east round the headland and the east
    // bay and comes back past the farm's moorings; the water taxi runs round the west bay among the moored boats.
    // along(u, v): u metres out past the jetty's end, v across it, + to the west)
    const along = (u, v) => ({ x: tip.x + jdx * u + jdz * v, z: tip.z + jdz * u - jdx * v });
    features.push({ type: 'boatRoute', name: 'Pelorus mail boat', kind: 'mailBoat', points: loop([
      along(13, 16), along(13, -8), along(48, -14), { x: -120, z: -765 }, { x: 40, z: -793 }, { x: 250, z: -770 }, { x: 400, z: -695 }, { x: 540, z: -675 },
      { x: 575, z: -740 }, { x: 420, z: -795 }, { x: 200, z: -812 }, { x: 0, z: -815 }, { x: -200, z: -790 }, { x: -330, z: -725 }, along(40, 26)]) });
    features.push({ type: 'boatRoute', name: 'Water taxi', kind: 'waterTaxi', points: loop([
      { x: -420, z: -690 }, { x: -580, z: -720 }, { x: -600, z: -820 }, { x: -470, z: -840 }, { x: -400, z: -770 }]) });
  }
  features.push({ type: 'musselFarm', name: 'Mussel farm', x: 170, z: -905, y: 0, yaw: Math.PI / 2, rows: 6, len: 150 });
  features.push({ type: 'salmonFarm', name: 'Salmon farm', x: -470, z: -910, y: 0 });

  // ---------- 5. paddocks, fences, gates, troughs ----------
  const rows = [
    (x) => coastZ(x) + 20,
    (x) => -430 + 14 * Math.sin(x / 170),
    (x) => -260 + 14 * Math.sin(x / 190 + 1),
    (x) => -90 + 10 * Math.sin(x / 160 + 2),
    (x) => 90 + 12 * Math.sin(x / 180 + 3),
    (x) => 270 + 14 * Math.sin(x / 200),
    (x) => 410 + 10 * Math.sin(x / 170 + 1),
    (x) => 590 + 6 * Math.sin(x / 150),
  ];
  const latticeRow = (r, xa, xb) => {
    const out = [{ x: xa, z: round1(rows[r](xa)) }];
    for (let x = Math.floor(xa / 20) * 20 + 20; x < xb - 0.01; x += 20) out.push({ x, z: round1(rows[r](x)) });
    out.push({ x: xb, z: round1(rows[r](xb)) });
    return out;
  };
  const NAMES = [
    ['House Paddock', 'Jetty Face', 'Bottom Cove', 'Mussel View'],
    ['Lower Face', 'Ram Paddock', 'Cove Spur', 'Headland Face'],
    ['Ewe Face', 'Hogget Paddock', 'Long Spur', 'Dam Face'],
    ['Woolshed Paddock', 'Yards Paddock', 'Dam Paddock', 'East Bench'],
    ['Bench Top', 'Shearers Face', 'Kānuka Face', 'Back Spur'],
    ['Big Face', 'Gully Head', 'Bluff Paddock', 'Ponga Corner'],
    ['Saddle Block', 'Skyline', 'Airstrip Paddock'],
  ];
  const paddocks = [], fences = [];
  const longPick = new Set(['2:2', '5:1', '6:3']);
  for (let b = 0; b < rows.length - 1; b++) {
    const zm = 0.5 * (rows[b](0) + rows[b + 1](0));
    let segs;
    if (b === rows.length - 2) segs = [[-180, 800]];
    else {
      const wE = gullyE.w(zm), wW = gullyW.w(zm);
      const spur = [Math.round(gullyW.ax(zm) + 0.7 * wW), Math.round(gullyE.ax(zm) - 0.7 * wE)];
      const east = [Math.round(gullyE.ax(zm) + 0.7 * wE), zm > -200 ? 800 : 720];
      segs = [spur, east];
    }
    let c = 0;
    for (const [sa, sb] of segs) {
      let n = Math.max(1, Math.round((sb - sa) / 230));
      let cols = [];
      for (let q = 0; q <= n; q++) cols.push(Math.round(sa + ((sb - sa) * q) / n));
      // (the top row: one long paddock in the east, the topdressing strip along it with no fence across it)
      if (b === rows.length - 2) { cols = [-180, 65, 310, 800]; n = 3; }
      for (let q = 0; q < n; q++, c++) {
        const xa = cols[q], xb = cols[q + 1];
        const poly = [...latticeRow(b, xa, xb), ...latticeRow(b + 1, xa, xb).reverse()];
        const grass = longPick.has(`${b}:${c}`) ? 'long' : 'short';
        const stock = grass === 'long' ? 'none' : b === 0 && c === 0 ? 'cattle' : 'sheep';
        paddocks.push({ type: 'paddock', id: `p${b}_${c}`, name: (NAMES[b] && NAMES[b][c]) || `Paddock ${b}-${c}`, polygon: poly, grass, stock });
      }
      // fence lines: the two rows and each column
      fences.push({ type: 'fence', id: `row${b}_${sa}`, kind: b === 0 ? 'roadside' : 'internal', points: latticeRow(b, sa, sb) });
      if (b === rows.length - 2) fences.push({ type: 'fence', id: `row${b + 1}_${sa}`, kind: 'boundary', points: latticeRow(b + 1, sa, sb) });
      cols.forEach((x, q) => {
        const z0 = rows[b](x), z1 = rows[b + 1](x), pts = [], steps = Math.max(1, Math.round((z1 - z0) / 40));
        for (let k = 0; k <= steps; k++) pts.push({ x, z: round1(z0 + ((z1 - z0) * k) / steps) });
        fences.push({ type: 'fence', id: `col${b}_${x}`, kind: q === 0 || q === cols.length - 1 ? 'boundary' : 'internal', points: pts });
      });
    }
  }
  features.push(...fences);

  // ---------- 5b. the topdressing strip (1.31): a mown grass airstrip along the tops, level across, its fall along it
  // eased, white-painted tyres down its edges (props). The Fletcher loads super from the bin at the east end, rolls west
  // down the strip, lifts off and turns down over the farm, spreading.
  const STRIP = { x0: 360, x1: 780, z: 500, hw: 9, blend: 16 };
  {
    const L = STRIP.x1 - STRIP.x0, n = Math.round(L / 2), raw = new Float32Array(n + 1);
    for (let k = 0; k <= n; k++) raw[k] = heightAtGrid(h, STRIP.x0 + k * 2, STRIP.z);
    let prof = raw;
    for (let pass = 0; pass < 4; pass++) {                 // (a 60 m running mean, four times over: a smooth fall along it)
      const nx = new Float32Array(n + 1);
      for (let k = 0; k <= n; k++) { let sum = 0, c = 0; for (let q = Math.max(0, k - 15); q <= Math.min(n, k + 15); q++) { sum += prof[q]; c++; } nx[k] = sum / c; }
      prof = nx;
    }
    const pAt = (x) => { const q = clamp((x - STRIP.x0) / 2, 0, n), k = Math.min(n - 1, q | 0); return prof[k] + (prof[k + 1] - prof[k]) * (q - k); };
    const R = (L / 2) + STRIP.hw + STRIP.blend;
    stampDisc(grid, (STRIP.x0 + STRIP.x1) / 2, STRIP.z, R, (idx) => {
      const x = X0 + (idx % N) * CELL, z = X0 + ((idx / N) | 0) * CELL;
      const d = Math.hypot(Math.max(0, STRIP.x0 - x, x - STRIP.x1), Math.max(0, Math.abs(z - STRIP.z) - STRIP.hw));
      if (d >= STRIP.blend) return;
      h[idx] = lerp(pAt(x), h[idx], smoothstep(0, STRIP.blend, d));
    });
    features.push({ type: 'farmStrip', name: 'Topdressing strip', x0: STRIP.x0, x1: STRIP.x1, z: STRIP.z, hw: STRIP.hw,
      y0: round1(pAt(STRIP.x0)), y1: round1(pAt(STRIP.x1)) });
  }

  // ---------- 6. launch spots ----------
  const sites = [];
  for (const d of SITES) {
    if (d.road) {
      // the point on the road nearest (x, z): high on the road where it leaves the tops, with open grazing below. (Picked
      // by throwing every planning tyre from each part of the road: lower down the road runs through the pine block and
      // the clear-fell, and most throws stopped in the scrub within 70 m.)
      let pick = 0;
      for (let q = 0; q < mainRoad.n - 4; q++) if (Math.hypot(mainRoad.x[q] - d.x, mainRoad.z[q] - d.z) < Math.hypot(mainRoad.x[pick] - d.x, mainRoad.z[pick] - d.z)) pick = q;
      const q = pick;
      const hd = Math.atan2(-(mainRoad.x[q + 3] - mainRoad.x[q]), -(mainRoad.z[q + 3] - mainRoad.z[q]));
      sites.push(site(h, { ...d, x: mainRoad.x[q], z: mainRoad.z[q], heading: hd }));
      continue;
    }
    flattenPad(h, grid, { x: d.x, z: d.z }, 6, 9);
    sites.push(site(h, d));
  }
  const clearR = 26;
  const nearSite = (x, z, r) => sites.some((s) => Math.hypot(s.position.x - x, s.position.z - z) < r);

  // gates where the farm track crosses a fence, one more in each paddock's lower fence, a trough inside the upper one
  const gates = [];
  const trackPts = polyToPoints(track, 1), gb = polygonBounds(trackPts);
  for (const fn of fences) {
    const poly = fn.points, pb = polygonBounds(poly);
    if (pb.maxX < gb.minX || pb.minX > gb.maxX || pb.maxZ < gb.minZ || pb.minZ > gb.maxZ) continue;
    for (let a = 0; a < poly.length - 1; a++) {
      const PA = poly[a], PB = poly[a + 1];
      for (let k = 0; k < trackPts.length - 1; k++) {
        const hit = segIntersect(PA, PB, trackPts[k], trackPts[k + 1]);
        if (hit && !gates.some((g) => Math.hypot(g.x - hit.x, g.z - hit.z) < 8)) {
          gates.push({ type: 'gate', name: 'Farm gate', x: round1(hit.x), z: round1(hit.z), yaw: Math.round(Math.atan2(-(PB.x - PA.x), -(PB.z - PA.z)) * 1000) / 1000, width: 4.2, onRoad: true, fence: fn.id });
        }
      }
    }
  }
  const troughs = [];
  for (const p of paddocks) {
    const poly = p.polygon, half = poly.length / 2;
    const k = Math.floor(half * (0.25 + 0.5 * rnd()));
    const PA = poly[k], PB = poly[Math.min(k + 1, half - 1)];
    const gx0 = (PA.x + PB.x) / 2, gz0 = (PA.z + PB.z) / 2;
    if (!nearSite(gx0, gz0, clearR + 10) && heightAtGrid(h, gx0, gz0) > 0.5) {
      gates.push({ type: 'gate', name: 'Farm gate', x: round1(gx0), z: round1(gz0), yaw: Math.round(Math.atan2(-(PB.x - PA.x), -(PB.z - PA.z)) * 1000) / 1000, width: 3.6, onRoad: false, paddock: p.id });
    }
    const k2 = Math.floor(half + half * (0.3 + 0.4 * rnd()));
    const T = poly[Math.min(k2, poly.length - 1)];
    const tx = T.x, tz = T.z - 7;
    if (!nearSite(tx, tz, clearR + 10) && pointInPolygon(tx, tz, poly)) troughs.push({ type: 'troughSite', x: round1(tx), z: round1(tz), yaw: 0, paddock: p.id });
  }
  for (const g of gates) stampDisc(grid, g.x, g.z, 6, (idx, d) => { if (d < 4.5 + rnd() * 2) flags[idx] |= F.MUD; });
  for (const t of troughs) stampDisc(grid, t.x, t.z, 5, (idx, d) => { if (d < 3.5 + rnd() * 1.5) flags[idx] |= F.MUD; });
  stampDisc(grid, ws.x - 30, ws.z - 8, 9, (idx) => { flags[idx] |= F.MUD; });                 // the stock yards
  features.push(...gates, ...troughs);

  // ---------- 7. bush, pines, clear-fell ----------
  const zone = new Uint8Array(NN);          // 1 plantation, 2 clear-fell, 3 bach lawns, 4 beach, 5 road verge
  const fillPoly = (poly, fn) => {
    const b = polygonBounds(poly), xs = [];
    const j0 = Math.max(0, Math.floor((b.minZ - X0) / CELL)), j1 = Math.min(N - 1, Math.ceil((b.maxZ - X0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const z = X0 + j * CELL;
      xs.length = 0;
      for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
        const pa = poly[a], pq = poly[c];
        if ((pa.z > z) !== (pq.z > z)) xs.push(pa.x + ((z - pa.z) * (pq.x - pa.x)) / (pq.z - pa.z));
      }
      xs.sort((u, v) => u - v);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - X0) / CELL)), i1 = Math.min(N - 1, Math.floor((xs[q + 1] - X0) / CELL));
        for (let i = i0; i <= i1; i++) fn(j * N + i, i, j);
      }
    }
  };
  fillPoly(PLANTATION, (idx, i, j) => { zone[idx] = 1; if (h[idx] > 1 && c4(i, j) > -0.55) flags[idx] |= F.SCRUB; });
  fillPoly(CLEARFELL, (idx, i, j) => {
    zone[idx] = 2;
    if (h[idx] < 1) return;
    const v = c4(i, j) + 0.5 * c8(relC, i, j);
    if (v > 0.3) flags[idx] |= F.MUD; else if (v < -0.2) flags[idx] |= F.SCRUB;
  });
  features.push({ type: 'plantation', name: 'Pine block', species: 'pine', polygon: PLANTATION.map((p) => ({ x: p.x, z: p.z })) });
  features.push({ type: 'clearfell', name: 'Clear-fell', polygon: CLEARFELL.map((p) => ({ x: p.x, z: p.z })) });
  // the gullies: bush down their middles; bush chunks along each for the trees
  const gullyNames = ['Western Gully', 'Ponga Gully'];
  gW.forEach((G0, g) => {
    const axis = [];
    for (let z = GULLY_TOP - 40; z >= -560; z -= 20) axis.push({ x: round1(G0.ax(z)), z });
    features.push({ type: 'gully', name: gullyNames[g], points: axis.filter((_, q) => q % 2 === 0), width: 200, scrubWidth: 120 });
    for (let z0 = GULLY_TOP - 40; z0 > -540; z0 -= 160) {
      const z1 = Math.max(-560, z0 - 160), left = [], right = [];
      for (let z = z0; z >= z1; z -= 20) { const bw = 0.6 * G0.w(z); left.push({ x: round1(G0.ax(z) - bw), z }); right.push({ x: round1(G0.ax(z) + bw), z }); }
      const zc = (z0 + z1) / 2;
      features.push({ type: 'bush', name: 'Native bush', x: round1(G0.ax(zc)), z: zc, r: round1(0.6 * G0.w(zc)), polygon: [...left, ...right.reverse()] });
    }
  });
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    if (z > GULLY_TOP - 20 || z < -620) continue;
    for (let g = 0; g < 2; g++) {
      const bw = 0.6 * gw[g][j] * smoothstep(GULLY_TOP - 20, GULLY_TOP - 120, z), ax = gx[g][j];
      const i0 = Math.max(0, Math.floor((ax - bw - 10 - X0) / CELL)), i1 = Math.min(N - 1, Math.ceil((ax + bw + 10 - X0) / CELL));
      for (let i = i0; i <= i1; i++) {
        const x = X0 + i * CELL, k = j * N + i;
        if (h[k] > 1.2 && Math.abs(x - ax) < bw + 10 * c4(i, j) + 14 * c8(relC, i, j)) flags[k] |= F.SCRUB;
      }
    }
  }
  // the bush below the clear-fell and out along the west headland; the east end and its headland; kānuka clumps
  const BUSH_W = [{ x: -1024, z: -380 }, { x: -760, z: -420 }, { x: -620, z: -400 }, { x: -540, z: -480 }, { x: -520, z: -620 },
    { x: -600, z: -760 }, { x: -760, z: -1000 }, { x: -1024, z: -1000 }];
  const BUSH_E = [{ x: 840, z: 640 }, { x: 1024, z: 640 }, { x: 1024, z: -1000 }, { x: 760, z: -1000 }, { x: 700, z: -760 },
    { x: 740, z: -620 }, { x: 790, z: -200 }, { x: 820, z: 200 }];
  const bushPolys = [{ poly: BUSH_W, name: 'Kānuka and bush' }, { poly: BUSH_E, name: 'Native bush' }];
  for (const { poly, name } of bushPolys) {
    fillPoly(poly, (idx, i, j) => { if (h[idx] > 1.5 && c4(i, j) > -0.6) flags[idx] |= F.SCRUB; });
    // (in pieces, so the trees fill it rather than one big circle)
    const b = polygonBounds(poly);
    for (let x = b.minX + 90; x < b.maxX; x += 180) for (let z = b.minZ + 90; z < b.maxZ; z += 180) {
      if (!pointInPolygon(x, z, poly) || heightAtGrid(h, x, z) < 3) continue;
      const pts = [];
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; pts.push({ x: round1(x + Math.cos(a) * 85), z: round1(z + Math.sin(a) * 85) }); }
      features.push({ type: 'bush', name, x: round1(x), z: round1(z), r: 85, polygon: pts });
    }
  }
  for (const c of [{ x: -170, z: -380, r: 28 }, { x: 40, z: 300, r: 24 }, { x: 650, z: 360, r: 30 }, { x: 520, z: -380, r: 26 }]) {
    stampDisc(grid, c.x, c.z, c.r + 10, (idx, d) => { if (d < c.r + 8 * n2.noise(idx * 0.0009, d / 14)) flags[idx] |= F.SCRUB; });
    const poly = [];
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; poly.push({ x: round1(c.x + Math.cos(a) * c.r), z: round1(c.z + Math.sin(a) * c.r) }); }
    features.push({ type: 'bush', name: 'Kānuka', x: c.x, z: c.z, r: c.r, polygon: poly });
  }
  // the road verges are grazed short (the stock get out onto the road anyway)
  for (const pl of [mainRoad, track]) stampPolyline(grid, pl, 20, (idx) => { if (zone[idx] === 0) zone[idx] = 5; });
  // the bach flat is mown; the beach is shingle
  for (let j = 0; j < N; j++) {
    const z = X0 + j * CELL;
    if (z > -380 || z < -700) continue;
    for (let i = 0; i < N; i++) {
      const x = X0 + i * CELL;
      if (Math.abs(x - BAY_X) > 190) continue;
      const k = j * N + i, y = h[k];
      if (y < 0) continue;
      if (y < 2.4) { zone[k] = 4; flags[k] &= ~F.SCRUB; } else if (y < 26 && S[k] < 230) { zone[k] = 3; flags[k] &= ~F.SCRUB; }
    }
  }

  // ---------- 8. trees, landmarks ----------
  const belts = [
    { name: 'Woolshed pines', species: 'pine', points: [{ x: ws.x - 44, z: ws.z - 30 }, { x: ws.x - 44, z: ws.z + 30 }, { x: ws.x + 28, z: ws.z + 34 }] },
    { name: 'Homestead macrocarpas', species: 'macrocarpa', points: [{ x: fh.x - 36, z: fh.z - 16 }, { x: fh.x - 36, z: fh.z + 30 }, { x: fh.x + 20, z: fh.z + 36 }] },
    { name: 'Skyline macrocarpas', species: 'macrocarpa', points: [{ x: 40, z: rows[7](40) - 8 }, { x: 160, z: rows[7](160) - 8 }, { x: 260, z: rows[7](260) - 8 }] },
    { name: 'Dam pines', species: 'pine', points: [{ x: pc.x + 40, z: pc.z - 30 }, { x: pc.x + 44, z: pc.z + 40 }] },
  ];
  for (const b of belts) {
    const pts = b.points.filter((p) => !nearSite(p.x, p.z, clearR + 12)).map((p) => ({ x: round1(p.x), z: round1(p.z) }));
    if (pts.length >= 2) features.push({ type: 'shelterbelt', name: b.name, species: b.species, points: pts });
  }
  // pōhutukawa planted round the baches and along the beach
  const pohu = [];
  for (let x = BAY_X - 160; x <= BAY_X + 150; x += 22 + rnd() * 16) {
    const zs = shoreAt(x, -380);
    if (Math.abs(x - jBase.x) < 10 || Math.abs(x - boatshed.x) < 10) continue;
    pohu.push({ x: round1(x), z: round1(zs + 12 + rnd() * 10) });
  }
  features.push({ type: 'treeLine', name: 'Pōhutukawa', species: 'pohutukawa', points: pohu });
  features.push({ type: 'trig', name: 'Trig', x: 470, z: 650 });
  features.push({ type: 'woolshedSite', name: 'Woolshed', x: round1(ws.x), z: round1(ws.z), y: round1(wsY), yaw: Math.round((Math.PI / 2) * 1000) / 1000, w: 24, d: 14, yards: { x: round1(ws.x - 30), z: round1(ws.z - 8), r: 9 } });
  const lb = { x: tx0 + 14, z: coastZ(tx0 + 14) + 6 };
  features.push({ type: 'farmhouseSite', name: 'Farmhouse', x: round1(fh.x), z: round1(fh.z), y: round1(fhY), yaw: 0, w: 15, d: 11, letterbox: { x: round1(lb.x), z: round1(lb.z) } });

  // ---------- 8b. kickers over the whole hill (1.31): the water tables a bulldozer cuts across a farm track, the
  // benches it leaves, a culvert's hump: earth ramps a tyre takes off from, on the open grass and the clear-fell
  placeKickers(A, sites, zone, seed);

  // ---------- 8c. the topdresser's flight (1.31): from the loading bin at the east end of the strip, west down it on its
  // wheels (the strip's own height every 4 m), off it climbing 10 %, round to the left and straight down over the
  // spur, the woolshed and the bay at 60 m or more over the ground, and away down the Sound far past the edge (where it
  // turns round, out of sight, and comes back the same way to land). pace: as the Twin Otter's.
  {
    const g = (x, z) => heightAtGrid(h, clamp(x, -1020, 1020), clamp(z, -1020, 1020));
    const pts = [], ys = [], pace = [];
    const xs = STRIP.x1 - 8, xe = STRIP.x0, lift = xs - 300;
    for (let x = xs; x >= xe - 0.01; x -= 4) {
      const y = (x > lift ? g(x, STRIP.z) : g(x, STRIP.z) + 0.1 * (lift - x)) + 0.15;   // (+0.15: the grid's heights are 2 m apart, the wheels never in the grass)
      pts.push({ x, z: STRIP.z }); ys.push(y); pace.push(0.25 + 1.95 * smoothstep(xs, lift, x));     // (rolls away from the bin at walking pace, lifts off at speed)
    }
    const air = [];
    for (let k = 1; k <= 10; k++) { const a = Math.PI / 2 + (k / 10) * Math.PI / 2; air.push({ x: xe + 200 * Math.cos(a), z: STRIP.z - 200 + 200 * Math.sin(a) }); }
    for (let z = STRIP.z - 260; z >= -5400; z -= 60) air.push({ x: xe - 200, z });
    let s0 = 0, p0 = pts[pts.length - 1], y0 = ys[ys.length - 1];
    for (const p of air) {
      s0 += Math.hypot(p.x - p0.x, p.z - p0.z); p0 = p;
      const y = Math.max(y0 + 0.1 * s0, g(p.x, p.z) + 60 * smoothstep(0, 160, s0));
      pts.push(p); ys.push(y); pace.push(2.2 + 0.4 * smoothstep(0, 300, s0));
    }
    features.push({ type: 'flightPath', name: 'Topdresser', kind: 'topdresser', points: pts.map((p) => ({ x: round1(p.x), z: round1(p.z) })),
      ys: ys.map((y) => Math.round(y * 100) / 100), pace: pace.map((v) => Math.round(v * 100) / 100) });
  }

  // ---------- 9. ground ----------
  const pmap = rasterPaddocks(paddocks, 4);
  const out = finishArea(A, {
    sites, roads: A.roads, waters: [], paddocks,
    classify(idx, x, z, hh, sl) {
      const zn = zone[idx];
      if (zn === 4) return G.sand;
      if (hh < 1.7 && sl < 0.5) return G.sand;                    // shingle at the waterline
      if (sl > 1.3 || (hh < 4 && sl > 0.5)) return G.rock;          // bluffs and the rocky shore
      if (zn === 3) return G.pasture;                               // the baches' lawns
      const pk = pmap.get(x, z);
      const i = clamp(Math.round((x - X0) / CELL), 0, N - 1), j = clamp(Math.round((z - X0) / CELL), 0, N - 1);
      if (pk >= 0) {
        if (paddocks[pk].grass === 'long') return G.longGrass;
        return sl > 0.55 && c8(relC, i, j) > 0.15 ? G.longGrass : G.pasture;
      }
      if (zn === 1 || zn === 2) return G.longGrass;
      if (zn === 5 && sl < 0.75) return G.pasture;
      if (sl > 0.75) return G.scrub;                                // too steep to graze: scrub and bush cling to it
      return c8(relC, i, j) + 0.15 * c4(i, j) < 0.12 ? G.longGrass : G.scrub;    // the unfenced rough: browntop, patches of scrub
    },
  });
  out.areaData = { kenepuru: true };
  return out;
}

/**
 * Earth kickers (1.31) one to a 100 m square where the ground suits: grass or the clear-fell, falling 6-70 %, not on
 * a road, a beach, in the bush or the pines, not across a fence, clear of the buildings, the spots and the first 110 m
 * down from each spot (where its own ski jump stands).
 */
function placeKickers(A, sites, zone, seed) {
  const { h, flags, features } = A;
  const rnd = mulberry32(hashSeed(seed, 131));
  const hAt = (x, z) => heightAtGrid(h, x, z);
  const idxAt = (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - X0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const keepOut = [];
  for (const s of sites) keepOut.push([s.position.x, s.position.z, 45]);
  const lanes = sites.map((s) => {
    const hd = Number.isFinite(s.heading) ? s.heading : 0, dx = -Math.sin(hd), dz = -Math.cos(hd);
    return { x0: s.position.x, z0: s.position.z, x1: s.position.x + dx * 110, z1: s.position.z + dz * 110 };
  });
  const fenceSegs = [];
  for (const f of features) {
    if (f.type === 'fence' && Array.isArray(f.points)) for (let k = 1; k < f.points.length; k++) fenceSegs.push([f.points[k - 1], f.points[k]]);
    else if (f.type === 'woolshedSite' || f.type === 'farmhouseSite') keepOut.push([f.x, f.z, 40]);
    else if (f.type === 'baches') for (const q of f.houses) keepOut.push([q.x, q.z, 16]);
    else if (f.type === 'jetty' || f.type === 'boatshed') keepOut.push([f.x, f.z, 24]);
    else if (f.type === 'pond') keepOut.push([f.x, f.z, (f.bankR || f.r || 20) + 8]);
    else if (f.type === 'trig') keepOut.push([f.x, f.z, 14]);
    else if (f.type === 'farmStrip') for (let x = f.x0 - 20; x <= f.x1 + 20; x += 10) keepOut.push([x, f.z, f.hw + 26]);
    else if (f.type === 'troughSite' || f.type === 'gate') keepOut.push([f.x, f.z, 8]);
  }
  const SP = 100, out = [];
  for (let gz = -960; gz <= 960; gz += SP) for (let gx = -960; gx <= 960; gx += SP) {
    for (let tries = 0; tries < 8; tries++) {
      const x = gx + (rnd() - 0.5) * SP * 0.8, z = gz + (rnd() - 0.5) * SP * 0.8;
      if (Math.abs(x) > 925 || Math.abs(z) > 925) continue;
      const gxs = (hAt(x + 6, z) - hAt(x - 6, z)) / 12, gzs = (hAt(x, z + 6) - hAt(x, z - 6)) / 12, sl = Math.hypot(gxs, gzs);
      if (sl < 0.06 || sl > 0.7) continue;
      const dx = -gxs / sl, dz = -gzs / sl, hy = hAt(x, z);
      if (hy < 4) continue;
      const m0 = (hAt(x + dx * 6, z + dz * 6) - hAt(x - dx * 6, z - dz * 6)) / 12;
      const lip = 0.36 + rnd() * 0.14, L = 6 + rnd() * 2.5, W = 6.5 + rnd() * 1.5;
      let bad = false, lo = Infinity, hi = -Infinity;
      for (let a = -4; a <= L + 10 && !bad; a += 2) for (let u = -W / 2 - 3; u <= W / 2 + 3; u += 2) {
        const px = x + dx * a - dz * u, pz = z + dz * a + dx * u, k = idxAt(px, pz);
        if (k < 0 || flags[k] & (F.SEALED | F.GRAVEL | F.POND | F.SCRUB) || zone[k] === 1 || zone[k] === 3 || zone[k] === 4 || h[k] < 3) { bad = true; break; }
        if (a === 0 && Math.abs(u) <= W / 2) { lo = Math.min(lo, h[k]); hi = Math.max(hi, h[k]); }
      }
      if (bad || hi - lo > W * 0.2) continue;
      const tall = hy + m0 * L + (lip - m0) * L / 2 - hAt(x + dx * L, z + dz * L);
      if (tall < 1.0 || tall > 3.0) continue;
      const mx = x + dx * L / 2, mz = z + dz * L / 2;
      if (keepOut.some(([kx, kz, r]) => Math.hypot(kx - mx, kz - mz) < r + L / 2)) continue;
      if (lanes.some((l) => distToSegment(mx, mz, l.x0, l.z0, l.x1, l.z1) < 14 + L / 2)) continue;
      if (fenceSegs.some(([p, q]) => distToSegment(mx, mz, p.x, p.z, q.x, q.z) < W / 2 + L / 2 + 6)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 60)) continue;
      out.push({ type: 'kicker', kind: 'kicker', name: zone[idxAt(x, z)] === 2 ? 'Skid track bank' : 'Water table', x: round1(x), z: round1(z),
        dx: Math.round(dx * 1000) / 1000, dz: Math.round(dz * 1000) / 1000, L: round1(L), W: round1(W), lip: Math.round(lip * 100) / 100 });
      break;
    }
  }
  features.push(...out);
}
