// Height field + ground map + feature builder for the Awhitu hill. Pure data (no THREE), deterministic.
//
// Layout in world space (x east-ish, z; downhill toward -Z):
//   +Z end ......... Trig Hill summit ~185 m around (0, 720); spine runs south (-Z) down a stepped profile
//                    (steep face -> Woolshed bench -> steep face -> Dam bench -> lower face -> flats).
//   east (+X) ...... steep "Te Hihi" face falling into an east valley, a knoll ~(450, 40), inland hills at x > 780.
//   west (-X) ...... long gentle shoulder then a sand-cliff escarpment to grassed dunes, black ironsand beach and
//                    the Tasman Sea (coast ~x = -880). Lighthouse headland at the south-west corner (-830, -520).
//   Big Gully ...... scrub-filled gully from (-120, 640) down to (-310, -60), continues as a stream to the harbour.
//   Farm dam ....... on the lower bench ~(140, 240). Woolshed on the upper bench ~(300, 460).
//   Gravel farm road switchbacks from the summit paddock past the woolshed and dam, over the saddle to the farmhouse
//   and Awhitu Road (sealed) which crosses the flats around z = -300.
//   Harbour edge ... z ~ -610: low clay bank with pōhutukawa, mudflats (mangroves east, shell bank west),
//                    then Manukau Harbour water (y < 0) to the -Z edge.

import { GridNoise, Noise2, noiseTile, mulberry32, hashSeed, smoothstep, lerp, clamp } from './noise.js';
import { resampleSpline, stampPolyline, stampDisc, polyToPoints, round1, pointInPolygon, polygonBounds, segIntersect } from './geom.js';
import { GROUNDS } from '../grounds.js';
import { buildMicroFields } from './micro.js';

export const N = 1025;
export const CELL = 2;
export const X0 = -1024;
export const SIZE = 2048;

const F_SCRUB = 1, F_MUD = 2, F_SHELL = 4, F_ROCK = 8, F_GRAVEL = 16, F_SEALED = 32, F_POND = 64;
const NC = 513, CC = 4, TILE = 256;

const G = {
  pasture: GROUNDS.pasture.index, longGrass: GROUNDS.longGrass.index, mud: GROUNDS.mud.index,
  gravel: GROUNDS.gravelRoad.index, sealed: GROUNDS.sealedRoad.index, sand: GROUNDS.sand.index,
  rock: GROUNDS.rock.index, scrub: GROUNDS.scrub.index, shell: GROUNDS.shell.index, water: GROUNDS.water.index,
};

// Downhill profile along the (warped) spine coordinate s ~ z: [s, height].
const PROFILE = [
  [-1500, -8], [-1024, -6], [-760, -2], [-600, 2.5], [-450, 4], [-300, 6], [-180, 9], [-60, 13],
  [10, 17], [40, 21], [90, 40], [140, 50], [230, 56], [290, 62], [330, 78], [370, 98], [410, 110],
  [470, 117], [500, 122], [540, 132], [580, 144], [620, 158], [660, 174], [700, 185], [740, 190],
  [790, 189], [860, 180], [940, 166], [1100, 150], [1500, 140],
];

export function monotoneTable(pts, from, to, step) {
  const n = pts.length, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const d = [], m = new Array(n);
  for (let k = 0; k < n - 1; k++) d.push((ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2;
  for (let k = 0; k < n - 1; k++) {
    if (d[k] === 0) { m[k] = 0; m[k + 1] = 0; continue; }
    const a = m[k] / d[k], b = m[k + 1] / d[k], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[k] = t * a * d[k]; m[k + 1] = t * b * d[k]; }
  }
  const cnt = Math.round((to - from) / step) + 1, out = new Float32Array(cnt);
  let k = 0;
  for (let q = 0; q < cnt; q++) {
    const x = from + q * step;
    while (k < n - 2 && x > xs[k + 1]) k++;
    const h = xs[k + 1] - xs[k], t = clamp((x - xs[k]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    out[q] = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h * m[k + 1];
  }
  return out;
}

const PROF_FROM = -1500, PROF_TO = 1500;

export function buildTerrainData(seed) {
  const t0 = now();
  const grid = { n: N, x0: X0, cell: CELL };
  const timings = {};
  let tm = t0;
  const mark = (k) => { const t = now(); timings[k] = Math.round((t - tm) * 10) / 10; tm = t; };
  const NN = N * N;
  const h = new Float32Array(NN);
  const ground = new Uint8Array(NN).fill(G.pasture);
  const S = (salt) => hashSeed(seed, salt);
  const n2 = new Noise2(S(1));
  const prof = monotoneTable(PROFILE, PROF_FROM, PROF_TO, 1);

  // ---------- 1. macro shape ----------
  // Low-frequency fields live on a 4 m coarse grid (513^2) and are bilinearly upsampled; detail octaves come
  // from a 512 m tileable noise tile. Keeps the whole build to a handful of passes over the 2 m grid.
  const warpC = new Float32Array(NC * NC);
  new GridNoise(NC, 64, S(2)).addTo(warpC, 40);
  new GridNoise(NC, 24, S(3)).addTo(warpC, 10);
  const hillC = new Float32Array(NC * NC);
  new GridNoise(NC, 48, S(10)).addTo(hillC, 8);
  const duneC = new Float32Array(NC * NC); // dune hummocks near the coast; doubles as the sheep-track patch phase inland
  new GridNoise(NC, 11, S(4)).addTo(duneC, 1);
  const phaseC = duneC;
  const tile = noiseTile(TILE, [{ p: 32, amp: 2.6 }, { p: 16, amp: 1.1 }, { p: 8, amp: 0.4 }], S(11));

  const coastX = new Float32Array(N), spineX = new Float32Array(N), zShore = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const c = X0 + k * CELL;
    coastX[k] = -880 + 28 * n2.fbm(c / 260, 3.7, 2) + 18 * Math.sin(c / 190);
    spineX[k] = 30 * Math.sin(c / 260 + 0.5);
    zShore[k] = -610 + 22 * n2.fbm(c / 170, 11.3, 2) - 26 * Math.exp(-(((c + 225) / 70) ** 2)) + 10 * Math.sin(c / 120);
  }
  mark('setup');
  // rows are visited in a scattered order so the JIT sees every terrain type early (no deopt storms)
  for (let q = 0; q < N; q++) macroRow(ROW_ORDER[q], h, prof, warpC, hillC, duneC, tile, coastX, spineX, zShore);

  // knoll east of the saddle, a summit cap on Trig Hill, and the lighthouse headland
  stampDisc(grid, 450, 40, 330, (idx, d) => { h[idx] += 45 * Math.exp(-(d * d) / (2 * 115 * 115)); });
  stampDisc(grid, 0, 750, 130, (idx, d) => { h[idx] += 5 * smoothstep(130, 0, d); });
  const headland = { x: -830, z: -520 };
  stampDisc(grid, headland.x, headland.z, 170, (idx, d) => {
    const top = 62 + 5 * tile[idx & (TILE * TILE - 1)];
    h[idx] = Math.max(h[idx], top * smoothstep(165, 55, d) * smoothstep(165, 120, d + 4 * tile[(idx + 977) & (TILE * TILE - 1)]));
  });

  // ---------- 3. sheep tracks: contour terracing on steep faces ----------
  mark('macro');
  terrace(h, phaseC);
  mark('terrace');

  // ---------- 4. features ----------
  const features = [];
  const flags = new Uint8Array(NN); // feature bits, see F_* below
  const ponds = [];
  const rnd = mulberry32(S(20));

  // Big Gully
  const gullyCtrl = [
    { x: -118, z: 642 }, { x: -150, z: 590 }, { x: -178, z: 540 }, { x: -198, z: 470 }, { x: -230, z: 420 },
    { x: -236, z: 350 }, { x: -264, z: 290 }, { x: -254, z: 220 }, { x: -280, z: 150 }, { x: -276, z: 80 },
    { x: -302, z: 10 }, { x: -310, z: -60 },
  ];
  const gully = resampleSpline(gullyCtrl, 10);
  const gullyW = (t) => 46 + 10 * Math.sin(t / 70) + 10 * smoothstep(0, 300, t);
  stampPolyline(grid, gully, 67, (idx, d, t) => {
    const W = gullyW(t);
    if (d > W) return;
    const D = 21 * smoothstep(0, 130, t) * (1 - 0.55 * smoothstep(gully.length - 260, gully.length, t));
    const c = 1 - smoothstep(0, W, d);
    h[idx] -= D * c * Math.sqrt(c);
    const ww = W * 0.6 + 3 * tile[idx & (TILE * TILE - 1)];
    if (d < ww && t > 55) flags[idx] |= F_SCRUB;
  });
  features.push({ type: 'gully', name: 'Big Gully', points: polyToPoints(gully, 4), width: 100, scrubWidth: 56 });

  mark('gully');
  // Stream from the gully foot to the harbour
  const streamCtrl = [
    { x: -310, z: -60 }, { x: -336, z: -180 }, { x: -302, z: -300 }, { x: -266, z: -420 },
    { x: -244, z: -520 }, { x: -228, z: -600 }, { x: -222, z: -700 },
  ];
  const streamFull = resampleSpline([...gullyCtrl.slice(5), ...streamCtrl.slice(1)], 4);
  const stream = resampleSpline(streamCtrl, 4);
  const bed = new Float32Array(streamFull.n);
  {
    let run = Infinity;
    for (let k = 0; k < streamFull.n; k++) {
      run = Math.min(run, heightAtGrid(h, streamFull.x[k], streamFull.z[k]) - 1.3);
      bed[k] = run;
    }
    const bstep = streamFull.length / (streamFull.n - 1);
    const bedAt = (t) => { const q = clamp(t / bstep, 0, streamFull.n - 1.001); const k = q | 0; return lerp(bed[k], bed[k + 1], q - k); };
    stampPolyline(grid, streamFull, 7, (idx, d, t) => {
      const b = bedAt(t);
      if (h[idx] > b) h[idx] = lerp(b, h[idx], smoothstep(1.4, 6.5, d));
      if (d < 2.4 && h[idx] > -0.2) flags[idx] |= F_MUD;
    });
    features.push({ type: 'stream', name: 'Matakawau Stream', points: polyToPoints(streamFull, 3), width: 3, bedDepth: 1.3,
      waterY: Array.from({ length: Math.ceil(streamFull.n / 3) }, (_, q) => round1(bed[Math.min(q * 3, streamFull.n - 1)] + 0.25)) });
  }

  mark('stream');
  // flattest spot helper
  const flattest = (cx, cz, range, r) => {
    let best = null, bestScore = Infinity;
    for (let a = -range; a <= range; a += 10) {
      for (let b = -range; b <= range; b += 10) {
        const x = cx + a, z = cz + b;
        let lo = Infinity, hi = -Infinity;
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2;
          const v = heightAtGrid(h, x + Math.cos(ang) * r, z + Math.sin(ang) * r);
          lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
        const score = hi - lo + 0.01 * Math.hypot(a, b);
        if (score < bestScore) { bestScore = score; best = { x, z }; }
      }
    }
    return best;
  };
  const flattenPad = (p, r, blend) => {
    let sum = 0, cnt = 0;
    stampDisc(grid, p.x, p.z, r, (idx) => { sum += h[idx]; cnt++; });
    const ph = sum / cnt;
    stampDisc(grid, p.x, p.z, r + blend, (idx, d) => { h[idx] = lerp(ph, h[idx], smoothstep(r, r + blend, d)); });
    return ph;
  };

  // Woolshed + yards on the upper bench, farmhouse near the road
  const ws = flattest(300, 460, 50, 22);
  const wsY = flattenPad(ws, 24, 14);
  stampDisc(grid, ws.x - 30, ws.z - 8, 9, (idx) => { flags[idx] |= F_MUD; }); // stock yards
  const fh = flattest(360, -230, 40, 16);
  const fhY = flattenPad(fh, 18, 12);

  // Farm dam on the lower bench
  const pc = flattest(140, 240, 50, 30);
  const pr = 24;
  {
    let lo = Infinity;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      lo = Math.min(lo, heightAtGrid(h, pc.x + Math.cos(a) * pr, pc.z + Math.sin(a) * pr));
    }
    let sum = 0, cnt = 0;
    stampDisc(grid, pc.x, pc.z, pr, (idx) => { sum += h[idx]; cnt++; });
    const Lp = Math.min(sum / cnt, lo + 0.6) - 0.2;
    stampDisc(grid, pc.x, pc.z, pr + 26, (idx, d) => {
      let target;
      // The dam's physics surface IS its water surface (5 cm under): physics treats ground.isWater above sea level
      // as a pond whose surface is sample().h (== waterY) with the bed ~POND_DEPTH below.
      if (d < pr) target = Lp - 0.05;
      else if (d < pr + 3) target = lerp(Lp - 0.05, Lp + 0.8, (d - pr) / 3);
      else if (d < pr + 6) target = Lp + 0.8;
      else target = Lp + 0.8 - 0.5 * (d - pr - 6);
      if (d < pr + 3) h[idx] = target;
      else h[idx] = Math.max(target, lerp(Lp + 0.8, h[idx], smoothstep(pr + 3, pr + 16, d)));
      if (d < pr) flags[idx] |= F_POND;
      else if (d < pr + 4) flags[idx] |= F_MUD;
    });
    ponds.push({ x: pc.x, z: pc.z, r: pr, level: Lp });
    features.push({ type: 'pond', name: 'Farm dam', x: round1(pc.x), z: round1(pc.z), r: pr, waterY: round1(Lp), depth: 1.2, bankR: pr + 6 });
  }

  mark('padsPond');
  // Roads
  const sealedCtrl = [
    { x: -770, z: -236 }, { x: -600, z: -292 }, { x: -420, z: -318 }, { x: -230, z: -300 },
    { x: -20, z: -334 }, { x: 190, z: -352 }, { x: 400, z: -344 }, { x: 610, z: -300 },
    { x: 820, z: -262 }, { x: 1040, z: -246 },
  ];
  const gravelCtrl = [
    { x: 58, z: 742 }, { x: 140, z: 700 }, { x: 222, z: 630 }, { x: 270, z: 548 },
    { x: ws.x + 14, z: ws.z + 32 }, { x: ws.x + 20, z: ws.z - 30 }, { x: 235, z: ws.z - 62 }, { x: 150, z: 382 },
    { x: 92, z: 362 }, { x: 78, z: 330 }, { x: 120, z: 312 }, { x: 240, z: 300 },
    { x: 340, z: 240 }, { x: 372, z: 150 }, { x: 352, z: 30 }, { x: 372, z: -100 },
    { x: fh.x + 26, z: fh.z + 10 }, { x: fh.x + 24, z: fh.z - 40 }, { x: fh.x + 18, z: -330 },
  ];
  const sealed = resampleSpline(sealedCtrl, 4);
  const gravel = resampleSpline(gravelCtrl, 4);
  applyRoad(h, grid, gravel, 2.4, 6.5, 0.05, 10, 0, flags, F_GRAVEL);
  applyRoad(h, grid, sealed, 3.6, 7.5, 0.08, 14, 1.6, flags, F_SEALED);
  // Render distance fields (Int16, centimetres, within FIELD_R = 20 m; FAR beyond): signed distance to each road
  // centreline, arc length along the sealed road (dm, for line dashes) and distance to open water edges (stream
  // channel / dam shore, <= 0 inside). The ground shader rejects triangles that mix in FAR values (|grad d| >> 1).
  const FIELD_R = 20, FAR = 32000;
  const gravelSD = new Int16Array(NN).fill(FAR), sealedSD = new Int16Array(NN).fill(FAR), waterD = new Int16Array(NN).fill(FAR);
  const sealedArc = new Uint16Array(NN);
  const sdStamp = (pl, arr, arcArr) => stampPolyline(grid, pl, FIELD_R, (idx, d, t, side) => {
    const q = Math.round(d * 100 * side);
    if (Math.abs(q) < Math.abs(arr[idx])) { arr[idx] = q; if (arcArr) arcArr[idx] = Math.min(65535, Math.round(t * 10)); }
  });
  sdStamp(gravel, gravelSD);
  sdStamp(sealed, sealedSD, sealedArc);
  stampPolyline(grid, streamFull, FIELD_R, (idx, d) => { const q = Math.round((d - 1.4) * 100); if (q < waterD[idx]) waterD[idx] = q; });
  for (const p of ponds) stampDisc(grid, p.x, p.z, p.r + FIELD_R, (idx, d) => { const q = Math.round((d - p.r) * 100); if (q < waterD[idx]) waterD[idx] = q; });
  features.push({ type: 'road', name: 'Awhitu Road', surface: 'sealed', points: polyToPoints(sealed, 2), width: 7.2, shoulder: 1.2 });
  features.push({ type: 'road', name: 'Woolshed track', surface: 'gravel', points: polyToPoints(gravel, 2), width: 4.8 });
  const roadZ = (x) => {
    let best = sealed.z[0];
    for (let k = 0; k < sealed.n - 1; k++) {
      if ((sealed.x[k] - x) * (sealed.x[k + 1] - x) <= 0) {
        const u = (x - sealed.x[k]) / ((sealed.x[k + 1] - sealed.x[k]) || 1);
        return lerp(sealed.z[k], sealed.z[k + 1], u);
      }
    }
    return x < sealed.x[0] ? sealed.z[0] : sealed.z[sealed.n - 1] ?? best;
  };
  // culvert where the stream passes under Awhitu Road
  for (let k = 0; k < stream.n - 1; k++) {
    const hit = findPolyCrossing(stream, k, sealed);
    if (hit) { features.push({ type: 'culvert', name: 'Stream culvert', x: round1(hit.x), z: round1(hit.z) }); break; }
  }

  mark('roads');
  // Shell bank on the western mudflat, mangroves to the east
  const zsAt = (x) => zShore[clamp(Math.round((x - X0) / CELL), 0, N - 1)];
  const shellCtrl = [];
  for (let x = -540; x <= -290; x += 25) shellCtrl.push({ x, z: zsAt(x) - 42 - 8 * Math.sin(x / 40) });
  const shellPl = resampleSpline(shellCtrl, 4);
  stampPolyline(grid, shellPl, 9, (idx, d) => {
    h[idx] += 0.75 * (1 - smoothstep(0, 9, d));
    if (d < 6) flags[idx] |= F_SHELL;
  });
  features.push({ type: 'shellBank', name: 'Cockle shell bank', points: polyToPoints(shellPl, 3), width: 12 });
  const mangrovePoly = [];
  for (let x = 140; x <= 720; x += 40) mangrovePoly.push({ x, z: round1(zsAt(x) - 14) });
  for (let x = 720; x >= 140; x -= 40) mangrovePoly.push({ x, z: round1(zsAt(x) - 70 - 20 * Math.sin(x / 90)) });
  features.push({ type: 'mangroves', name: 'Mangroves', polygon: mangrovePoly });
  const shorePts = [];
  for (let x = -640; x <= 1020; x += 20) shorePts.push({ x, z: round1(zsAt(x)) });
  features.push({ type: 'harbourEdge', name: 'Manukau Harbour shore', points: shorePts, mudflatWidth: 110 });
  const coastPts = [];
  for (let z = -460; z <= 1020; z += 20) coastPts.push({ x: round1(coastX[clamp(Math.round((z - X0) / CELL), 0, N - 1)]), z });
  features.push({ type: 'coastline', name: 'Tasman black-sand beach', points: coastPts });
  features.push({ type: 'dunes', name: 'Tasman dunes', points: coastPts.map((p) => ({ x: round1(p.x + 120), z: p.z })), width: 200 });

  // Papa outcrops on steep faces
  const knobs = [
    { x: 395, z: 610 }, { x: 430, z: 470 }, { x: 360, z: 520 }, { x: -560, z: 300 }, { x: -600, z: -40 },
    { x: -540, z: 520 }, { x: 40, z: 80 }, { x: -770, z: -470 },
  ];
  for (const k of knobs) {
    const r = 7 + rnd() * 5, a = 1.6 + rnd() * 2;
    stampDisc(grid, k.x, k.z, r, (idx, d) => {
      h[idx] += a * (1 - smoothstep(0, r, d)) ** 2;
      if (d < r * 0.8) flags[idx] |= F_ROCK;
    });
    features.push({ type: 'outcrop', name: 'Papa outcrop', x: k.x, z: k.z, r: round1(r) });
  }

  mark('stamps');
  // ---------- 5. launch sites (computed now so features can keep them clear) ----------
  const rows = [
    (x) => zsAt(x) + 38,
    (x) => roadZ(x) - 11,
    (x) => roadZ(x) + 11,
    (x) => -110 + 20 * Math.sin(x / 150),
    (x) => 100 + 25 * Math.sin(x / 210 + 1),
    (x) => 330 + 20 * Math.sin(x / 190 + 2),
    (x) => 540 + 12 * Math.sin(x / 170 + 3),
    (x) => 800 + 15 * Math.sin(x / 200),
    () => 1000,
  ];
  const bands = [
    { lo: 0, hi: 1, cols: [-640, -420, -200, 40, 260, 470, 700, 900], stock: 'cattle' },
    { lo: 2, hi: 3, cols: [-560, -360, -150, 60, 280, 500, 720, 900], stock: 'cattle' },
    { lo: 3, hi: 4, cols: [-520, -330, -120, 100, 300, 520, 760, 900], stock: 'sheep' },
    { lo: 4, hi: 5, cols: [-500, -300, -60, 230, 520, 900], stock: 'sheep' },
    { lo: 5, hi: 6, cols: [-480, -200, 60, 360, 640, 900], stock: 'sheep' },
    { lo: 6, hi: 7, cols: [-470, -240, 40, 420, 700, 900], stock: 'sheep' },
    { lo: 7, hi: 8, cols: [-470, -100, 250, 600, 900], stock: 'sheep' },
  ];
  // rough distance to the nearest paddock fence line (launch sites keep their clear zone free of fences)
  const fenceDist = (x, z) => {
    let best = Infinity;
    for (const b of bands) {
      const zl = rows[b.lo](x), zh = rows[b.hi](x);
      if (z > zl - 40 && z < zh + 40) {
        best = Math.min(best, Math.abs(z - zl), Math.abs(z - zh));
        if (z > zl && z < zh) for (const c of b.cols) best = Math.min(best, Math.abs(x - c));
      }
    }
    return best;
  };
  const launchSites = makeLaunchSites(h, gravel, fenceDist);
  for (const st of EXTRA_SITES) {
    launchSites.push({ id: st.id, name: st.name, description: st.description, difficulty: st.difficulty, theme: st.theme,
      position: { x: st.position.x, y: Math.round(heightAtGrid(h, st.position.x, st.position.z) * 1000) / 1000, z: st.position.z }, heading: round3(st.heading),
      ...(st.night ? { night: true } : {}), ...(st.late ? { late: true } : {}) });
  }
  const clearR = 26;
  for (const s of launchSites) {
    features.push({ type: 'clearZone', siteId: s.id, x: round1(s.position.x), z: round1(s.position.z), r: clearR });
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
    features.push({ type: 'launchLane', siteId: s.id, x0: round1(s.position.x), z0: round1(s.position.z),
      x1: round1(s.position.x + fx * 45), z1: round1(s.position.z + fz * 45), width: 14 });
  }
  const nearSite = (x, z, r) => launchSites.some((s) => Math.hypot(s.position.x - x, s.position.z - z) < r);

  // ---------- 6. paddocks, gates, troughs, shelterbelts ----------
  const paddocks = [];
  const longPick = new Set(['1:3', '2:5', '4:0', '6:3', '0:6']);
  // rows are sampled on a shared 20 m lattice (plus the column x's) so neighbouring paddocks share fence vertices
  const latticeRow = (r, xa, xb) => {
    const out = [{ x: xa, z: round1(rows[r](xa)) }];
    for (let x = Math.floor(xa / 20) * 20 + 20; x < xb - 0.01; x += 20) out.push({ x, z: round1(rows[r](x)) });
    out.push({ x: xb, z: round1(rows[r](xb)) });
    return out;
  };
  bands.forEach((b, bi) => {
    for (let c = 0; c < b.cols.length - 1; c++) {
      const xa = b.cols[c], xb = b.cols[c + 1];
      const poly = [...latticeRow(b.lo, xa, xb), ...latticeRow(b.hi, xa, xb).reverse()];
      const id = `p${bi}_${c}`;
      const grass = longPick.has(`${bi}:${c}`) ? 'long' : 'short';
      paddocks.push({ type: 'paddock', id, name: paddockName(bi, c), polygon: poly, grass, stock: grass === 'long' ? 'none' : b.stock });
    }
  });
  features.push(...paddocks);
  // de-duplicated fence lines (build fences from these; paddock polygons are for grass/stock/areas)
  const fences = [];
  const rowSpan = new Map();
  bands.forEach((b) => {
    for (const r of [b.lo, b.hi]) {
      const sp = rowSpan.get(r) || [Infinity, -Infinity];
      rowSpan.set(r, [Math.min(sp[0], b.cols[0]), Math.max(sp[1], b.cols[b.cols.length - 1])]);
    }
  });
  for (const [r, [xa, xb]] of [...rowSpan.entries()].sort((a, b) => a[0] - b[0])) {
    fences.push({ type: 'fence', id: `row${r}`, kind: r === 1 || r === 2 ? 'roadside' : r === 0 || r === rows.length - 1 ? 'boundary' : 'internal', points: latticeRow(r, xa, xb) });
  }
  bands.forEach((b, bi) => {
    b.cols.forEach((x, c) => {
      const z0 = rows[b.lo](x), z1 = rows[b.hi](x), pts = [];
      const steps = Math.max(1, Math.round((z1 - z0) / 40));
      for (let k = 0; k <= steps; k++) pts.push({ x, z: round1(z0 + ((z1 - z0) * k) / steps) });
      fences.push({ type: 'fence', id: `col${bi}_${c}`, kind: c === 0 || c === b.cols.length - 1 ? 'boundary' : 'internal', points: pts });
    });
  });
  features.push(...fences);

  // gates where the farm track crosses a fence (+ gateway mud)
  const gravelPts = polyToPoints(gravel, 1);
  const gates = [];
  const gb = polygonBounds(gravelPts);
  for (const fn of fences) {
    const poly = fn.points, pb = polygonBounds(poly);
    if (pb.maxX < gb.minX || pb.minX > gb.maxX || pb.maxZ < gb.minZ || pb.minZ > gb.maxZ) continue;
    for (let a = 0; a < poly.length - 1; a++) {
      const A = poly[a], B = poly[a + 1];
      const sx0 = Math.min(A.x, B.x), sx1 = Math.max(A.x, B.x), sz0 = Math.min(A.z, B.z), sz1 = Math.max(A.z, B.z);
      for (let k = 0; k < gravelPts.length - 1; k++) {
        const P1 = gravelPts[k], P2 = gravelPts[k + 1];
        if (Math.max(P1.x, P2.x) < sx0 || Math.min(P1.x, P2.x) > sx1 || Math.max(P1.z, P2.z) < sz0 || Math.min(P1.z, P2.z) > sz1) continue;
        const hit = segIntersect(A, B, gravelPts[k], gravelPts[k + 1]);
        if (hit && !gates.some((g) => Math.hypot(g.x - hit.x, g.z - hit.z) < 8)) {
          gates.push({ type: 'gate', name: 'Farm gate', x: round1(hit.x), z: round1(hit.z), yaw: round3(Math.atan2(-(B.x - A.x), -(B.z - A.z))), width: 4.2, onRoad: true, fence: fn.id });
        }
      }
    }
  }
  // one extra gateway per paddock in its lower fence, a trough nearby
  const troughs = [];
  for (const p of paddocks) {
    const poly = p.polygon, half = poly.length / 2;
    const k = Math.floor(half * (0.25 + 0.5 * rnd()));
    const A = poly[k], B = poly[Math.min(k + 1, half - 1)];
    const gx = (A.x + B.x) / 2, gz = (A.z + B.z) / 2;
    if (!nearSite(gx, gz, clearR + 10) && heightAtGrid(h, gx, gz) > 0.5) {
      gates.push({ type: 'gate', name: 'Farm gate', x: round1(gx), z: round1(gz), yaw: round3(Math.atan2(-(B.x - A.x), -(B.z - A.z))), width: 3.6, onRoad: false, paddock: p.id });
    }
    // trough a few metres inside the upper fence
    const k2 = Math.floor(half + half * (0.3 + 0.4 * rnd()));
    const T = poly[Math.min(k2, poly.length - 1)];
    const tx = T.x, tz = T.z - 6;
    if (!nearSite(tx, tz, clearR + 10) && pointInPolygon(tx, tz, poly)) troughs.push({ type: 'troughSite', x: round1(tx), z: round1(tz), yaw: 0, paddock: p.id });
  }
  for (const g of gates) stampDisc(grid, g.x, g.z, 6, (idx, d) => { if (d < 4.5 + rnd() * 2) flags[idx] |= F_MUD; });
  for (const t of troughs) stampDisc(grid, t.x, t.z, 5, (idx, d) => { if (d < 3.5 + rnd() * 1.5) flags[idx] |= F_MUD; });
  features.push(...gates, ...troughs);

  // shelterbelts
  const westFence = [];
  for (let z = -280; z <= 540; z += 40) westFence.push({ x: -490 + 30 * Math.sin(z / 300) + 10, z });
  const belts = [
    { name: 'Tasman windbreak', species: 'macrocarpa', points: rowPts(-480, -150, 20, (x) => roadZ(x) + 20) },
    { name: 'Skyline macrocarpas', species: 'macrocarpa', points: rowPts(-460, -110, 20, (x) => rows[7](x) - 6) },
    { name: 'Woolshed pines', species: 'pine', points: [{ x: ws.x - 46, z: ws.z - 32 }, { x: ws.x - 46, z: ws.z + 30 }, { x: ws.x + 30, z: ws.z + 34 }] },
    { name: 'Homestead macrocarpas', species: 'macrocarpa', points: [{ x: fh.x - 40, z: fh.z - 20 }, { x: fh.x - 40, z: fh.z + 34 }, { x: fh.x + 22, z: fh.z + 40 }] },
    { name: 'Flats pine belt', species: 'pine', points: rowPts(500, 860, 20, (x) => rows[3](x) - 6) },
    { name: 'Dune pines', species: 'pine', points: westFence.map((p) => ({ x: p.x - 40, z: p.z })) },
  ];
  for (const b of belts) {
    const pts = b.points.filter((p) => !nearSite(p.x, p.z, clearR + 12)).map((p) => ({ x: round1(p.x), z: round1(p.z) }));
    if (pts.length >= 2) features.push({ type: 'shelterbelt', name: b.name, species: b.species, points: pts });
  }
  // pōhutukawa along the harbour bank
  const pohu = [];
  for (let x = -600; x <= 900; x += 18 + rnd() * 20) {
    if (n2.noise(x / 90, 5.5) < -0.25) continue;
    if (Math.abs(x + 225) < 20) continue; // stream mouth
    pohu.push({ x: round1(x), z: round1(zsAt(x) + 6 + rnd() * 10) });
  }
  features.push({ type: 'treeLine', name: 'Pōhutukawa', species: 'pohutukawa', points: pohu });
  // bush / scrub patches on the escarpment and steep faces
  const bushPatches = [{ x: -590, z: 160, r: 45 }, { x: -620, z: 420, r: 38 }, { x: 470, z: 330, r: 34 }, { x: 560, z: 640, r: 40 }];
  for (const b of bushPatches) {
    stampDisc(grid, b.x, b.z, b.r + 10, (idx, d) => { if (d < b.r + 8 * n2.noise(idx * 0.0007, d / 15)) flags[idx] |= F_SCRUB; });
    const poly = [];
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; poly.push({ x: round1(b.x + Math.cos(a) * b.r), z: round1(b.z + Math.sin(a) * b.r) }); }
    features.push({ type: 'bush', name: 'Gorse and mānuka', x: b.x, z: b.z, r: b.r, polygon: poly });
  }

  // landmarks
  const trig = launchSites.find((s) => s.id === 'trig');
  features.push({ type: 'trig', name: 'Trig beacon', x: 4, z: 748 });
  features.push({ type: 'woolshedSite', name: 'Woolshed', x: round1(ws.x), z: round1(ws.z), y: round1(wsY), yaw: round3(Math.atan2(-(gravelCtrl[5].x - gravelCtrl[4].x), -(gravelCtrl[5].z - gravelCtrl[4].z))), w: 24, d: 14, yards: { x: round1(ws.x - 30), z: round1(ws.z - 8), r: 9 } });
  features.push({ type: 'farmhouseSite', name: 'Farmhouse', x: round1(fh.x), z: round1(fh.z), y: round1(fhY), yaw: 0, w: 16, d: 12, letterbox: { x: round1(fh.x + 22), z: round1(roadZ(fh.x + 22) + 6) } });
  features.push({ type: 'lighthouseSite', name: 'Manukau Heads lighthouse', x: headland.x, z: headland.z, y: round1(heightAtGrid(h, headland.x, headland.z)) });
  features.push({ type: 'carPark', name: 'Hamiltons Gap car park', x: round1(sealed.x[0] + 10), z: round1(sealed.z[0] + 8) });

  mark('paddocks');
  // ---------- 7. ground classification ----------
  const paddockMap = rasterPaddocks(paddocks, 4);
  mark('raster');
  classify(h, flags, ground, coastX, zShore, duneC, phaseC, paddockMap, paddocks);
  mark('classify');
  // launch clear zones: no scrub / water / mud right at the start
  for (const s of launchSites) {
    stampDisc(grid, s.position.x, s.position.z, clearR, (idx) => {
      const g = ground[idx];
      if (g === G.scrub || g === G.water || g === G.mud || g === G.rock) ground[idx] = G.pasture;
    });
  }

  // the campground below the lighthouse is mown
  for (const [cx, cz] of [[-690, -478], [-660, -478]]) {
    stampDisc(grid, cx, cz, 40, (idx) => { if (ground[idx] === G.longGrass) ground[idx] = G.pasture; });
  }

  const micro = buildMicroFields(h, ground, (i, j) => sampleCoarse(phaseC, X0 + i * CELL, X0 + j * CELL), launchSites, ponds);
  mark('micro');
  const t1 = now();
  return { h, ground, features, launchSites, ponds, paddockMap, buildMs: t1 - t0, timings, coastX, zShore, roads: { gravel, sealed }, stream: streamFull, streamBed: bed,
    fields: { gravelSD, sealedSD, sealedArc, waterD }, micro };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function round3(v) { return Math.round(v * 1000) / 1000; }

function rowPts(xa, xb, step, fz) {
  const out = [];
  for (let x = xa; x <= xb; x += step) out.push({ x, z: fz(x) });
  return out;
}

function paddockName(band, col) {
  const names = [
    ['Mudflat Run', 'Shell Bank Flat', 'Creek Flat', 'Bottom Flat', 'Harbour View Flat', 'Mangrove Flat', 'Pōhutukawa Flat'],
    ['Road Paddock', 'Culvert Paddock', 'Calf Paddock', 'House Paddock', 'Hay Paddock', 'Bull Paddock', 'East Flat'],
    ['Dune Paddock', 'Gully Foot', 'Front Face', 'Saddle Paddock', 'Knoll Paddock', 'Valley Paddock', 'Back Valley'],
    ['West Slope', 'Gully Paddock', 'Dam Paddock', 'Saddle Top', 'East Face'],
    ['Lighthouse Rd Paddock', 'Gully Head', 'Woolshed Paddock', 'Bench Paddock', 'Te Hihi Face'],
    ['Bluff Paddock', 'Gully Top', 'Trig Paddock', 'Woolshed Ridge', 'Back Face'],
    ['Tank Paddock', 'Skyline', 'Top Paddock', 'Back Block'],
  ];
  return (names[band] && names[band][col]) || `Paddock ${band}-${col}`;
}

function findPolyCrossing(pl, k, other) {
  const a = { x: pl.x[k], z: pl.z[k] }, b = { x: pl.x[k + 1], z: pl.z[k + 1] };
  for (let q = 0; q < other.n - 1; q++) {
    const hit = segIntersect(a, b, { x: other.x[q], z: other.z[q] }, { x: other.x[q + 1], z: other.z[q + 1] });
    if (hit) return hit;
  }
  return null;
}

/** Height on the raw grid: each 2 m cell is split into two triangles along its (i,j)-(i+1,j+1) diagonal, exactly
 *  like Terrain.heightAt and the render detail patch. */
export function heightAtGrid(h, x, z) {
  let fx = (x - X0) / CELL, fz = (z - X0) / CELL;
  fx = fx < 0 ? 0 : fx > N - 1.0001 ? N - 1.0001 : fx;
  fz = fz < 0 ? 0 : fz > N - 1.0001 ? N - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
  const h00 = h[k];
  return u >= v ? h00 + (h[k + 1] - h00) * u + (h[k + N + 1] - h[k + 1]) * v
    : h00 + (h[k + N + 1] - h[k + N]) * u + (h[k + N] - h00) * v;
}

const ROW_ORDER = new Int32Array(N);
for (let q = 0; q < N; q++) ROW_ORDER[q] = (q * 389) % N;

function terrace(h, phaseC) {
  for (let q = 0; q < N; q++) { const j = ROW_ORDER[q]; if (j > 0 && j < N - 1) terraceRow(j, h, phaseC); }
}

function terraceRow(j, h, phaseC) {
  const TD = 3.0, TK = (2 * Math.PI) / TD;
  {
    const z = X0 + j * CELL;
    for (let i = 1; i < N - 1; i++) {
      const idx = j * N + i, hv = h[idx];
      if (hv < 8) continue;
      const gx = h[idx + 1] - h[idx - 1], gz = h[idx + N] - h[idx - N];
      const sl2 = (gx * gx + gz * gz) * 0.0625; // (slope)^2, central diff over 4 m
      if (sl2 < 0.0676) continue; // slope < 0.26
      const sl = Math.sqrt(sl2);
      const ph = sampleCoarse(phaseC, X0 + i * CELL, z);
      const beta = 0.5 * smoothstep(0.26, 0.45, sl) * smoothstep(-0.55, -0.1, ph); // tracks fade out in patches
      h[idx] = hv - (TD / (2 * Math.PI)) * beta * Math.sin(TK * (hv + ph * 4));
    }
  }
}

function classify(h, flags, ground, coastX, zShore, duneC, phaseC, paddockMap, paddocks) {
  const longP = new Uint8Array(paddocks.length);
  paddocks.forEach((p, k) => { longP[k] = p.grass === 'long' ? 1 : 0; });
  const pm = paddockMap.map, pn = paddockMap.n, pres = paddockMap.res;
  for (let q = 0; q < N; q++) classifyRow(ROW_ORDER[q], h, flags, ground, coastX, zShore, duneC, phaseC, pm, pn, pres, longP);
}

function classifyRow(j, h, flags, ground, coastX, zShore, duneC, phaseC, pm, pn, pres, longP) {
  {
    const z = X0 + j * CELL;
    const cx = coastX[j];
    const jm = j > 0 ? -N : 0, jp = j < N - 1 ? N : 0;
    for (let i = 0; i < N; i++) {
      const idx = j * N + i, x = X0 + i * CELL, hh = h[idx], f = flags[idx];
      let g = G.pasture;
      if (f & F_POND || hh < 0) g = G.water;
      else if (f & F_SEALED) g = G.sealed;
      else if (f & F_GRAVEL) g = G.gravel;
      else if (f & F_SHELL) g = G.shell;
      else if (f & F_MUD) g = G.mud;
      else if (f & F_SCRUB) g = G.scrub;
      else {
        const gx = (h[idx + (i < N - 1 ? 1 : 0)] - h[idx - (i > 0 ? 1 : 0)]) * 0.25;
        const gz = (h[idx + jp] - h[idx + jm]) * 0.25;
        const sl = Math.sqrt(gx * gx + gz * gz);
        const d = x - cx;
        const du = d < 300 || hh < 3 ? sampleCoarse(duneC, x, z) : 0;
        if (f & F_ROCK || sl > 0.8) g = G.rock;
        else if (d < 60 + 25 * du) g = G.sand;
        else if (d < 150 && hh < 20 && du > 0.5) g = G.sand;
        else if (d < 250 && hh < 40) g = G.longGrass;
        else if (hh < 1.1 && z - zShore[i] < 0) g = G.mud; // exposed mudflat
        else {
          const pk = pm[((j * CELL / pres) | 0) * pn + ((i * CELL / pres) | 0)];
          if (pk >= 0 && longP[pk]) g = G.longGrass;
          else if (pk < 0 && hh > 3 && d > 250) g = G.longGrass; // unfenced rough
          else if (sl > 0.55 && sampleCoarse(phaseC, x, z) > 0.3) g = G.longGrass; // rank grass on the steepest faces
        }
      }
      ground[idx] = g;
    }
  }
}

/** bilinear sample of a coarse (4 m) field at world x, z */
export function sampleCoarse(c, x, z) {
  let fx = (x - X0) / CC, fz = (z - X0) / CC;
  fx = fx < 0 ? 0 : fx > NC - 1.0001 ? NC - 1.0001 : fx;
  fz = fz < 0 ? 0 : fz > NC - 1.0001 ? NC - 1.0001 : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NC + i;
  const a = c[k] + (c[k + 1] - c[k]) * u, b = c[k + NC] + (c[k + NC + 1] - c[k + NC]) * u;
  return a + (b - a) * v;
}

/** One row of the macro height field (kept as its own function so the JIT optimises the hot loop). */
function macroRow(j, h, prof, warpC, hillC, duneC, tile, coastX, spineX, zShore) {
  const z = X0 + j * CELL;
  const cx = coastX[j], sx = spineX[j];
  const jc = j >> 1, jodd = j & 1, rowC = jc * NC, rowC2 = jodd ? rowC + NC : rowC;
  const trow = ((j + 37) & (TILE - 1)) * TILE;
  const eastRise = 40 * smoothstep(-520, 0, z);
  for (let i = 0; i < N; i++) {
    const x = X0 + i * CELL, idx = j * N + i;
    const ic = i >> 1, ic2 = i & 1 ? ic + 1 : ic;
    // bilinear upsample of the coarse fields (cell midpoints average their neighbours)
    const warp = 0.25 * (warpC[rowC + ic] + warpC[rowC + ic2] + warpC[rowC2 + ic] + warpC[rowC2 + ic2]);
    const hill = 0.25 * (hillC[rowC + ic] + hillC[rowC + ic2] + hillC[rowC2 + ic] + hillC[rowC2 + ic2]);
    let q = z + warp - PROF_FROM;
    q = q < 0 ? 0 : q > PROF_TO - PROF_FROM - 1 ? PROF_TO - PROF_FROM - 1 : q;
    const qi = q | 0;
    const P = prof[qi] + (prof[qi + 1] - prof[qi]) * (q - qi);
    const dx = x - sx;
    const F = dx > 0 ? 1 - 0.72 * smoothstep(230, 560, dx) : 1 - 0.5 * smoothstep(330, 930, -dx);
    let hh = P > 4 ? 4 + (P - 4) * F : P;
    if (x > 780) hh += eastRise * smoothstep(780, 1010, x);
    // harbour edge
    const dzs = z - zShore[i];
    if (dzs < 70) {
      let hb;
      if (dzs >= -8) hb = 0.6 + 1.2 * (dzs + 8) / 8;
      else if (dzs >= -110) hb = 0.32 + 0.28 * (dzs + 110) / 102 + 0.1 * tile[trow + (i & (TILE - 1))];
      else if (dzs >= -170) hb = 0.32 - 2.2 * smoothstep(-110, -170, dzs);
      else hb = Math.max(-8, -1.9 + (dzs + 170) * 0.02);
      if (dzs < -110) hb -= 4 * smoothstep(-450, -850, x) * smoothstep(-110, -200, dzs);
      hh = hb + (hh - hb) * smoothstep(0, 70, dzs);
    }
    // west coast: sea, black sand beach, dunes, escarpment
    const d = x - cx;
    if (d < 470) {
      let hc;
      if (d < -30) hc = Math.max(-12, -1.35 + (d + 30) * 0.05);
      else if (d < 50) hc = 0.045 * d;
      else {
        const du = 0.25 * (duneC[rowC + ic] + duneC[rowC + ic2] + duneC[rowC2 + ic] + duneC[rowC2 + ic2]);
        hc = 2.25 + 12 * smoothstep(50, 170, d) + (du * 0.8 + Math.abs(du) * 0.9) * 4.5 * smoothstep(40, 130, d);
      }
      if (z < -580) hc += (Math.min(hc, -5) - hc) * smoothstep(-600, -760, z); // no beach across the harbour mouth
      hh = hc + (hh - hc) * smoothstep(210, 470, d);
    }
    // rolling noise, strongest on the hills
    const land = smoothstep(3, 25, hh) * (0.35 + 0.65 * smoothstep(60, 300, d));
    h[idx] = hh + land * (hill + tile[trow + ((i + 91) & (TILE - 1))]) + 0.04 * tile[trow + ((i * 3 + 5) & (TILE - 1))];
  }
}

export function applyRoad(h, grid, pl, hw, shoulder, crown, smoothWin, minH, mask, maskVal) {
  const n = pl.n;
  let rh = new Float32Array(n);
  for (let k = 0; k < n; k++) rh[k] = Math.max(minH, heightAtGrid(h, pl.x[k], pl.z[k]));
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let s = 0, c = 0;
      for (let q = Math.max(0, k - smoothWin); q <= Math.min(n - 1, k + smoothWin); q++) { s += rh[q]; c++; }
      out[k] = s / c;
    }
    rh = out;
  }
  const step = pl.length / (n - 1);
  const at = (t) => { const q = clamp(t / step, 0, n - 1.001), k = q | 0; return lerp(rh[k], rh[k + 1], q - k); };
  stampPolyline(grid, pl, hw + shoulder, (idx, d, t) => {
    const r = at(t);
    if (d < hw + 0.5) {
      h[idx] = r + crown * (1 - Math.min(1, (d / hw) ** 2));
      if (d < hw) mask[idx] |= maskVal;
    } else {
      h[idx] = lerp(r, h[idx], smoothstep(hw + 0.5, hw + shoulder, d));
    }
  });
  pl.heights = rh;
}

/** Paddock index map at `res` metres. get(x, z) -> paddock index or -1. */
export function rasterPaddocks(paddocks, res) {
  const n = Math.round(SIZE / res);
  const map = new Int16Array(n * n).fill(-1);
  // scanline fill at cell centres
  const xs = [];
  paddocks.forEach((p, pi) => {
    const poly = p.polygon, b = polygonBounds(poly);
    const j0 = Math.max(0, Math.floor((b.minZ - X0) / res)), j1 = Math.min(n - 1, Math.ceil((b.maxZ - X0) / res));
    for (let j = j0; j <= j1; j++) {
      const z = X0 + (j + 0.5) * res;
      xs.length = 0;
      for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
        const pa = poly[a], pc = poly[c];
        if ((pa.z > z) !== (pc.z > z)) xs.push(pa.x + ((z - pa.z) * (pc.x - pa.x)) / (pc.z - pa.z));
      }
      xs.sort((u, v) => u - v);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] - X0) / res - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[q + 1] - X0) / res - 0.5));
        for (let i = i0; i <= i1; i++) if (map[j * n + i] < 0) map[j * n + i] = pi;
      }
    }
  });
  return {
    n, res, map,
    get(x, z) {
      const i = Math.floor((x - X0) / res), j = Math.floor((z - X0) / res);
      if (i < 0 || j < 0 || i >= n || j >= n) return -1;
      return map[j * n + i];
    },
  };
}

// ---------- launch sites ----------
// Six more spots away from the hilltop, each with its own mess to make at the bottom (world/props/layout.js dresses
// them by theme). Their places are fixed: each was picked by hand, well clear of the paddock fences.
export const EXTRA_SITES = [
  { id: 'hamiltonsGap', name: 'Hamiltons Gap', difficulty: 4, theme: 'beach', position: { x: -430, y: 0, z: 850 }, heading: Math.PI / 2,
    description: 'Off the western bluff, down 170 m of escarpment, through the dunes and onto the black sand. Mind the sunbathers\u2019 umbrellas.' },
  { id: 'campChaos', name: 'Camp Chaos', difficulty: 1, theme: 'camp', position: { x: -800, y: 0, z: -480 }, heading: -Math.PI / 2,
    description: 'From beside the lighthouse straight into the holiday campground. Tents, portaloos, a campfire and somebody\u2019s gas bottle.' },
  { id: 'showDay', name: 'A&P Show Day', difficulty: 2, theme: 'show', position: { x: 432, y: 0, z: 132 }, heading: -Math.PI / 2,
    description: 'The show is on in the paddock below the knoll: bouncy castle, sausage sizzle, prize pumpkins and giant skittles.' },
  { id: 'homestead', name: 'Homestead Run', difficulty: 2, theme: 'home', position: { x: 384, y: 0, z: 62 }, heading: 0,
    description: 'Down off the knoll into the farmhouse garden: glasshouse, washing line, trampoline, the lot. Then across Awhitu Road.' },
  { id: 'wreckers', name: 'The Wreckers', difficulty: 3, theme: 'wreck', position: { x: -405, y: 0, z: 380 }, heading: Math.PI / 2,
    description: 'Down the west face through the gorse and into the wrecker\u2019s yard. The red drums are full. Do not hit the red drums.' },
  // (late: added after the hill was first laid out. The props leave everything else exactly where it was and fit this one in afterwards.)
  { id: 'possumRun', name: 'Possum Run (night)', difficulty: 3, theme: 'night', night: true, late: true, position: { x: -132, y: 0, z: 412 }, heading: 0,
    description: 'After dark, off the west spur. The tyre is lit before it goes: it is the only light there is, and every possum on the hill stops to stare at it.' },
];

export const SITE_DEFS = [
  { id: 'trig', name: 'Trig Hill above Matakawau', x: 0, z: 690, aim: { x: 0, z: 400 }, difficulty: 1,
    description: 'The top of the farm. A long, steady roll straight down the spine, over the woolshed bench and on toward the flats.' },
  { id: 'woolshedRidge', name: 'Woolshed Ridge', x: 190, z: 672, aim: { x: 290, z: 470 }, difficulty: 2,
    description: 'Down the ridge toward the woolshed. Hit the bench lip with speed and she flies.' },
  { id: 'gully', name: 'Big Gully Drop', x: -108, z: 668, aim: { x: -185, z: 500 }, difficulty: 4,
    description: 'Straight into the gorse-choked gully. Steep, narrow and hungry for tyres.' },
  { id: 'teHihi', name: 'Te Hihi Steep Face', x: 318, z: 680, aim: { x: 560, z: 600 }, difficulty: 5,
    description: 'Over the eastern edge, down the steepest face on the farm, past the papa bluffs into the back valley.' },
  { id: 'harbourView', name: 'Harbour View Paddock', x: 112, z: 676, aim: { x: 420, z: -500 }, difficulty: 3,
    description: 'The long diagonal: across the dam bench, over the saddle and all the way to the mangroves if she holds her line.' },
  { id: 'lighthouse', name: 'Lighthouse Road Bluff', x: -380, z: 660, aim: { x: -800, z: 380 }, difficulty: 3,
    description: 'West over the shoulder toward the Tasman. Sand cliffs, dunes and black ironsand at the bottom.' },
  { id: 'damPaddock', name: 'Dam Paddock Run', x: 55, z: 705, aim: { x: 140, z: 240 }, difficulty: 2,
    description: 'Aim for the farm dam on the lower bench. Splashdown guaranteed if the fences let you through.' },
  { id: 'switchback', name: 'Awhitu Road Switchback', road: true, difficulty: 3,
    description: 'Start on the gravel farm track and see how many hairpins she can follow before the paddock takes her.' },
];

/** Fraction of the next 500 m along (fx,fz) visible from 1.8 m above a point 4 m behind (x,z). */
export function viewScore(h, x, z, fx, fz) {
  const ex = x - fx * 4, ez = z - fz * 4, ey = heightAtGrid(h, ex, ez) + 1.8;
  let vis = 0, tot = 0, maxAng = -Infinity;
  for (let d = 10; d <= 504; d += 6) {
    const ang = (heightAtGrid(h, ex + fx * d, ez + fz * d) - ey) / d;
    tot++;
    if (ang >= maxAng - 0.004) vis++;
    if (ang > maxAng) maxAng = ang;
  }
  return vis / tot;
}

function makeLaunchSites(h, gravel, fenceDist) {
  const placed = [];
  return SITE_DEFS.map((d) => {
    let x = d.x, z = d.z, heading;
    if (d.road) {
      // the point on the farm track (in its upper part) with the best view along the track
      const step = gravel.length / (gravel.n - 1);
      let best = -Infinity;
      for (let k = Math.round(60 / step); k < Math.min(gravel.n - 10, Math.round(700 / step)); k++) {
        const ph = heightAtGrid(h, gravel.x[k], gravel.z[k]);
        if (ph < 128 || fenceDist(gravel.x[k], gravel.z[k]) < 30 || placed.some((p) => Math.hypot(p.x - gravel.x[k], p.z - gravel.z[k]) < 70)) continue;
        const hd = Math.atan2(-(gravel.x[k + 3] - gravel.x[k]), -(gravel.z[k + 3] - gravel.z[k]));
        if (heightAtGrid(h, gravel.x[k + 8], gravel.z[k + 8]) > ph - 4) continue; // must already be dropping
        const sc = viewScore(h, gravel.x[k], gravel.z[k], -Math.sin(hd), -Math.cos(hd)) + 0.003 * (ph - 150);
        if (sc > best) { best = sc; x = gravel.x[k]; z = gravel.z[k]; heading = hd; }
      }
    } else {
      heading = Math.atan2(-(d.aim.x - x), -(d.aim.z - z));
      // slide the site along its aim line to the brow: the spot (still high up) with the best view of the run
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      let best = -Infinity, bx = x, bz = z;
      for (let t = -40; t <= 90; t += 5) {
        const px = x + fx * t, pz = z + fz * t, ph = heightAtGrid(h, px, pz);
        if (ph < 140 || fenceDist(px, pz) < 30) continue;
        const sc = viewScore(h, px, pz, fx, fz) + 0.003 * (ph - 150) - 0.0008 * Math.abs(t);
        if (sc > best) { best = sc; bx = px; bz = pz; }
      }
      x = bx; z = bz;
    }
    placed.push({ x, z });
    return { id: d.id, name: d.name, description: d.description, difficulty: d.difficulty,
      position: { x: round1(x), y: Math.round(heightAtGrid(h, round1(x), round1(z)) * 1000) / 1000, z: round1(z) }, heading: round3(heading) };
  });
}
