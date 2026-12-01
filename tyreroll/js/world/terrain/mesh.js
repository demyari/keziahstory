// Render meshes for the terrain: one LOD'd vertex-coloured terrain mesh (error-driven 64 m blocks, crack-free),
// road ribbons, pond/stream water, the sea, an outer land ring to the horizon and a fog-free distant skyline
// (Waitākere Ranges across the harbour, inland hills). Built from Terrain's height/ground data; no WebGL needed.
import * as THREE from '../../../vendor/three.module.min.js';
import { Noise2, smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { GROUND_LIST, GROUNDS } from '../grounds.js';

const BLOCK = 64;          // metres per LOD block
const NB = 2048 / BLOCK;   // 32 blocks per side
const LEVELS = [4, 8, 16, 32, 64];
const EDGE_WELD = 32;      // world-edge vertices of the land mesh are welded to the outer ring at this spacing
export const TERRAIN_TRI_BUDGET = 125000;

// sRGB (0..1) -> linear lookup, since THREE treats vertex colours as linear.
const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const LIN_LUT = new Float32Array(1025);
for (let k = 0; k <= 1024; k++) LIN_LUT[k] = srgbToLin(k / 1024);
const toLin = (c) => LIN_LUT[(c <= 0 ? 0 : c >= 1 ? 1 : c) * 1024 + 0.5 | 0];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const C = {
  dry: hex(0xa3a04e), highGrass: hex(0x86a24a), lushFlat: hex(0x4c8434), gorse: hex(0xc2b032),
  mudflat: hex(0x6e6350), seabedDeep: hex(0x1f4a50), pondBed: hex(0x33402f), wetSand: hex(0x1f1e1d),
  haze: hex(0xb9d2de), distantGreen: hex(0x4f6e4c), farHills: hex(0x6d8a5c),
};
const GROUND_RGB = GROUND_LIST.map((g) => hex(g.color));

export function buildTerrainMesh(terrain, opts = {}) {
  const seed = terrain.seed;
  const n2 = new Noise2(hashSeed(seed, 501));
  const group = new THREE.Group();
  group.name = 'terrain';

  const timings = {};
  let tm = now();
  const mark = (k) => { const t = now(); timings[k] = Math.round((t - tm) * 10) / 10; tm = t; };
  const { mesh: land, triangles, levels } = buildLandMesh(terrain, n2, opts.triangleBudget ?? TERRAIN_TRI_BUDGET, mark);
  group.add(land);
  const roads = buildRoads(terrain, n2);
  group.add(roads);
  const water = buildInlandWater(terrain);
  if (water) group.add(water);
  mark('roadsWater');
  const { sea, seaTex } = buildSea();
  group.add(sea);
  group.add(buildOuterRing(terrain, n2, levels));
  group.add(buildDistantSkyline(seed));
  mark('seaOuterSky');

  group.userData = { triangles, levels, seaTex, timings };
  return group;
}

// ---------------------------------------------------------------- land (LOD blocks)

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function buildLandMesh(terrain, n2, budget, mark) {
  const H = terrain.heightAt.bind(terrain);
  const sites = terrain.launchSites;
  // 1) error of each level per block (max |physics - bilinear of the level grid|)
  const err = LEVELS.map(() => new Float32Array(NB * NB));
  const maxH = new Float32Array(NB * NB);
  const raw = terrain._h, N = terrain._n;
  for (let b = 0; b < NB * NB; b++) blockError(raw, N, b, err, maxH);
  mark('lodError');
  // 2) thresholds by zone: near the launch sites the camera is close; elsewhere where tyres roll; then the rest
  const thr = new Float32Array(NB * NB);
  for (let bj = 0; bj < NB; bj++) {
    for (let bi = 0; bi < NB; bi++) {
      const b = bj * NB + bi, cx = -1024 + bi * BLOCK + 32, cz = -1024 + bj * BLOCK + 32;
      let dSite = Infinity;
      for (const s of sites) dSite = Math.min(dSite, Math.hypot(s.position.x - cx, s.position.z - cz));
      let t;
      if (maxH[b] < -2) t = 3;
      else if (dSite < 160) t = 0.1;
      else if (Math.abs(cx) < 960 && cz > -760) t = 0.3;
      else t = 1.5;
      thr[b] = t;
    }
  }
  const lvl = new Uint8Array(NB * NB);
  const tris = (L) => 2 * (BLOCK / LEVELS[L]) ** 2;
  // pick the coarsest level within threshold * lambda; binary-search lambda >= 1 so the total fits the budget
  const pick = (lambda) => {
    let total = 0;
    for (let b = 0; b < NB * NB; b++) {
      let L = LEVELS.length - 1;
      while (L > 0 && err[L][b] > thr[b] * lambda) L--;
      lvl[b] = L;
      total += tris(L);
    }
    return total;
  };
  if (pick(1) > budget) {
    let lo = 1, hi = 2;
    while (pick(hi) > budget) hi *= 2;
    for (let it = 0; it < 22; it++) { const mid = (lo + hi) / 2; if (pick(mid) > budget) lo = mid; else hi = mid; }
    pick(hi);
  }
  mark('lodPick');
  const levelOf = (bi, bj) => (bi < 0 || bj < 0 || bi >= NB || bj >= NB ? -1 : LEVELS[lvl[bj * NB + bi]]);

  // 4) geometry
  let vcount = 0, icount = 0;
  for (let b = 0; b < NB * NB; b++) { const q = BLOCK / LEVELS[lvl[b]]; vcount += (q + 1) * (q + 1); icount += q * q * 6; }
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3);
  const idx = new Uint32Array(icount);
  let vp = 0, ip = 0;
  const tmp = [0, 0, 0];
  const nrm = { x: 0, y: 1, z: 0 };
  for (let bj = 0; bj < NB; bj++) {
    for (let bi = 0; bi < NB; bi++) {
      const s = LEVELS[lvl[bj * NB + bi]], q = BLOCK / s, base = vp;
      const bx = -1024 + bi * BLOCK, bz = -1024 + bj * BLOCK;
      for (let b = 0; b <= q; b++) {
        for (let a = 0; a <= q; a++) {
          const x = bx + a * s, z = bz + b * s;
          let y, e = s;
          const onWX = x === -1024 || x === 1024, onWZ = z === -1024 || z === 1024;
          if (onWX || onWZ) {
            // welded to the outer ring's 128 m spacing
            if (onWX) y = edgeInterp(H, x, z, false, Math.max(s, EDGE_WELD));
            else y = edgeInterp(H, x, z, true, Math.max(s, EDGE_WELD));
            e = Math.max(s, EDGE_WELD);
          } else if ((a === 0 || a === q) && b !== 0 && b !== q) {
            const nb = levelOf(bi + (a === 0 ? -1 : 1), bj);
            const se = Math.max(s, nb);
            y = edgeInterp(H, x, z, false, se);
            e = Math.min(s, nb);
          } else if ((b === 0 || b === q) && a !== 0 && a !== q) {
            const nb = levelOf(bi, bj + (b === 0 ? -1 : 1));
            const se = Math.max(s, nb);
            y = edgeInterp(H, x, z, true, se);
            e = Math.min(s, nb);
          } else {
            y = H(x, z);
            if (a === 0 || a === q || b === 0 || b === q) {
              // block corner: shared by four blocks, use the finest touching level for shading
              const ci = Math.round((x + 1024) / BLOCK), cj = Math.round((z + 1024) / BLOCK);
              e = Math.min(levelOf(ci - 1, cj - 1), levelOf(ci, cj - 1), levelOf(ci - 1, cj), levelOf(ci, cj)) || s;
              if (e < 0) e = s;
            }
          }
          const o = vp * 3;
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          terrain.normalAt(x, z, nrm, Math.max(2, Math.min(e, 16)));
          nor[o] = nrm.x; nor[o + 1] = nrm.y; nor[o + 2] = nrm.z;
          // curvature (Laplacian over >= 6 m): hollows darker and lusher, ridges and lips paler — reads the landform
          const ce = Math.max(6, e);
          const lap = (H(x + ce, z) + H(x - ce, z) + H(x, z + ce) + H(x, z - ce) - 4 * H(x, z)) / (ce * ce);
          groundColour(terrain, n2, x, z, y, nrm.y, e, tmp);
          const ao = 1 - clamp(lap * 7, -0.12, 0.16);
          tmp[0] *= ao; tmp[1] *= ao * (lap > 0 ? 1.02 : 1); tmp[2] *= ao;
          col[o] = toLin(tmp[0] * 1.1); col[o + 1] = toLin(tmp[1] * 1.1); col[o + 2] = toLin(tmp[2] * 1.1);
          vp++;
        }
      }
      for (let b = 0; b < q; b++) {
        for (let a = 0; a < q; a++) {
          const v00 = base + b * (q + 1) + a, v10 = v00 + 1, v01 = v00 + q + 1, v11 = v01 + 1;
          // diagonal choice: follow the smaller height difference (keeps ridges/valleys crisp)
          const d1 = Math.abs(pos[v00 * 3 + 1] - pos[v11 * 3 + 1]), d2 = Math.abs(pos[v10 * 3 + 1] - pos[v01 * 3 + 1]);
          if (d1 <= d2) { idx[ip++] = v00; idx[ip++] = v01; idx[ip++] = v11; idx[ip++] = v00; idx[ip++] = v11; idx[ip++] = v10; }
          else { idx[ip++] = v00; idx[ip++] = v01; idx[ip++] = v10; idx[ip++] = v10; idx[ip++] = v01; idx[ip++] = v11; }
        }
      }
    }
  }
  mark('landVerts');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1024, -15, -1024), new THREE.Vector3(1024, 260, 1024));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 80, 0), 1460);
  const uv = new Float32Array(vcount * 2);
  for (let k = 0; k < vcount; k++) { uv[k * 2] = pos[k * 3] / DETAIL_M; uv[k * 2 + 1] = pos[k * 3 + 2] / DETAIL_M; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: makeDetailTexture() });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrainLand';
  mesh.receiveShadow = true;
  return { mesh, triangles: icount / 3, levels: lvl };
}

function blockError(raw, N, b, err, maxH) {
  const bi = b % NB, bj = (b / NB) | 0, ci0 = bi * 32, cj0 = bj * 32;
  let mx = -1e9;
  for (let j = 0; j <= 32; j += 2) for (let i = 0; i <= 32; i += 2) { const v = raw[(cj0 + j) * N + ci0 + i]; if (v > mx) mx = v; }
  maxH[b] = mx;
  for (let L = 0; L < LEVELS.length; L++) {
    const c = LEVELS[L] >> 1, st = L === 0 ? 1 : 2, inv = 1 / c;
    let e = 0;
    for (let j = 0; j <= 32; j += st) {
      const j0 = j === 32 ? 32 - c : j - (j % c), v = (j - j0) * inv;
      for (let i = 0; i <= 32; i += st) {
        const i0 = i === 32 ? 32 - c : i - (i % c), u = (i - i0) * inv;
        const k = (cj0 + j0) * N + ci0 + i0, kc = k + c * N;
        const a = raw[k] + (raw[k + c] - raw[k]) * u, bb = raw[kc] + (raw[kc + c] - raw[kc]) * u;
        const d = raw[(cj0 + j) * N + ci0 + i] - (a + (bb - a) * v);
        if (d > e) e = d; else if (-d > e) e = -d;
      }
    }
    err[L][b] = e;
  }
}

const DETAIL_M = 9; // metres per repeat of the ground detail texture
/** Tiny tileable ground-detail texture (grass tufts, blotches). Values ~0.8..1.0; vertex colours are pre-brightened. */
function makeDetailTexture() {
  const S = 128, data = new Uint8Array(S * S * 4);
  const rnd = mulberry32(4242);
  const L = 16, g = new Float32Array(L * L);
  for (let k = 0; k < L * L; k++) g[k] = rnd();
  const val = (x, y) => { // smooth tileable value noise at L x L
    const fx = (x / S) * L, fy = (y / S) * L, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = g[(j % L) * L + (i % L)], b = g[(j % L) * L + ((i + 1) % L)], c = g[((j + 1) % L) * L + (i % L)], d = g[((j + 1) % L) * L + ((i + 1) % L)];
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return lerp(lerp(a, b, su), lerp(c, d, su), sv);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const blot = val(x, y);
      const tuft = rnd();
      const streak = 0.5 + 0.5 * Math.sin((x * 0.9 + y * 0.35) + tuft * 3);
      let v = 0.8 + 0.12 * blot + 0.06 * tuft + 0.02 * streak;
      v = clamp(v, 0, 1);
      const o = (y * S + x) * 4;
      data[o] = v * 255; data[o + 1] = Math.min(255, v * 258); data[o + 2] = v * 250; data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Height on a block/world edge line, linearly interpolated between samples `step` metres apart. */
function edgeInterp(H, x, z, alongX, step) {
  const t = alongX ? x : z;
  const t0 = Math.floor((t + 1024) / step) * step - 1024;
  if (t0 === t) return H(x, z);
  const t1 = t0 + step, u = (t - t0) / step;
  return alongX ? lerp(H(t0, z), H(t1, z), u) : lerp(H(x, t0), H(x, t1), u);
}

/** sRGB ground colour at (x,z): ground type + paddock patchwork + slope/altitude + noise. Averaged over footprint e. */
const OFFS1 = [0, 0], OFFS5 = [0, 0, -1, -1, 1, -1, -1, 1, 1, 1];
const cc = [0, 0, 0];
function mixIn(c, m, t) { c[0] += (m[0] - c[0]) * t; c[1] += (m[1] - c[1]) * t; c[2] += (m[2] - c[2]) * t; }
function groundColour(terrain, n2, x, z, y, ny, e, out) {
  let r = 0, g = 0, b = 0, cnt = 0;
  let offs = OFFS1;
  const f = e / 3;
  if (e >= 8) {
    const g0 = terrain.groundIndexAt(x, z);
    if (terrain.groundIndexAt(x - f, z - f) !== g0 || terrain.groundIndexAt(x + f, z - f) !== g0 ||
        terrain.groundIndexAt(x - f, z + f) !== g0 || terrain.groundIndexAt(x + f, z + f) !== g0) offs = OFFS5;
  }
  for (let q = 0; q < offs.length; q += 2) {
    const sx = x + offs[q] * f, sz = z + offs[q + 1] * f;
    const gi = terrain.groundIndexAt(sx, sz);
    const base = GROUND_RGB[gi];
    cc[0] = base[0]; cc[1] = base[1]; cc[2] = base[2];
    const ground = GROUND_LIST[gi];
    if (ground === GROUNDS.pasture || ground === GROUNDS.longGrass) {
      const pk = terrain.paddockAt(sx, sz);
      if (pk >= 0) {
        const t = (((pk * 2654435761) >>> 0) % 1000) / 500 - 1;
        const t2 = (((pk * 40503 + 17) >>> 0) % 1000) / 500 - 1;
        const k = 1 + 0.07 * t;
        cc[0] *= k * (1 + 0.04 * t2); cc[1] *= k; cc[2] *= k * (1 - 0.05 * t2);
      }
      const steep = 1 - ny; // 0 flat .. ~0.3 at 45 deg
      if (steep > 0.05) mixIn(cc, C.dry, smoothstep(0.05, 0.25, steep) * 0.35);
      if (y > 120) mixIn(cc, C.highGrass, smoothstep(120, 190, y) * 0.3);
      if (y < 6) mixIn(cc, C.lushFlat, 0.3 * smoothstep(6, 2, y));
    } else if (ground === GROUNDS.scrub) {
      if (n2.noise(sx / 23, sz / 23) > 0.35) mixIn(cc, C.gorse, 0.35);
    } else if (ground === GROUNDS.water) {
      const level = terrain.waterLevelAt(sx, sz);
      if (level > 0.5) { cc[0] = C.pondBed[0]; cc[1] = C.pondBed[1]; cc[2] = C.pondBed[2]; }
      else { cc[0] = C.mudflat[0]; cc[1] = C.mudflat[1]; cc[2] = C.mudflat[2]; mixIn(cc, C.seabedDeep, smoothstep(0, 6, level - y)); }
    } else if (ground === GROUNDS.mud && y < 1.5) {
      cc[0] = C.mudflat[0]; cc[1] = C.mudflat[1]; cc[2] = C.mudflat[2];
    } else if (ground === GROUNDS.sand && y < 1.4) {
      cc[0] = C.wetSand[0]; cc[1] = C.wetSand[1]; cc[2] = C.wetSand[2];
    }
    r += cc[0]; g += cc[1]; b += cc[2]; cnt++;
  }
  const v = 1 + 0.1 * n2.noise(x / 70, z / 70) + 0.08 * n2.noise(x / 26, z / 26) + 0.04 * n2.noise(x / 9, z / 9);
  out[0] = clamp((r / cnt) * v, 0, 1); out[1] = clamp((g / cnt) * v, 0, 1); out[2] = clamp((b / cnt) * v, 0, 1);
}

// ---------------------------------------------------------------- roads

function buildRoads(terrain, n2) {
  const P = [], Cc = [], I = [];
  const push = (x, y, z, c) => { P.push(x, y, z); Cc.push(toLin(c[0]), toLin(c[1]), toLin(c[2])); return P.length / 3 - 1; };
  const strip = (pl, offsets, colourAt, lift, from = 0, to = pl.n - 1) => {
    // offsets: lateral positions across the strip; colourAt(k, lateralIndex) -> rgb
    let prev = null;
    for (let k = from; k <= to; k++) {
      const k0 = Math.max(0, k - 1), k1 = Math.min(pl.n - 1, k + 1);
      let tx = pl.x[k1] - pl.x[k0], tz = pl.z[k1] - pl.z[k0];
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      const row = offsets.map((o, li) => {
        const x = pl.x[k] + nx * o, z = pl.z[k] + nz * o;
        return push(x, terrain.heightAt(x, z) + lift, z, colourAt(k, li));
      });
      if (prev) for (let li = 0; li < offsets.length - 1; li++) I.push(prev[li], row[li], prev[li + 1], prev[li + 1], row[li], row[li + 1]);
      prev = row;
    }
  };
  const { gravel, sealed } = terrain._roads;
  const gcol = hex(GROUNDS.gravelRoad.color), rut = mix(gcol, hex(0x6f6a60), 0.45), grassMid = mix(gcol, hex(0x6f8a44), 0.35);
  strip(gravel, [-2.5, -1.4, 0, 1.4, 2.5], (k, li) => {
    const v = 1 + 0.06 * n2.noise(k * 0.37, li);
    const c = li === 1 || li === 3 ? rut : li === 2 ? grassMid : gcol;
    return [c[0] * v, c[1] * v, c[2] * v];
  }, 0.06);
  const scol = hex(GROUNDS.sealedRoad.color), shoulder = hex(0x8a857a), white = hex(0xe8e8e0);
  strip(sealed, [-4.3, -3.6, -3.45, 3.45, 3.6, 4.3], (k, li) => {
    if (li === 0 || li === 5) return shoulder;
    if (li === 1 || li === 4) return white;
    const v = 1 + 0.04 * n2.noise(k * 0.21, 3.3);
    return [scol[0] * v, scol[1] * v, scol[2] * v];
  }, 0.07);
  // dashed white centre line: 3 m dash every 10 m (resampled at 4 m -> use pairs of points)
  for (let k = 0; k < sealed.n - 1; k += 3) strip(sealed, [-0.06, 0.06], () => white, 0.09, k, k + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrainRoads';
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- pond + stream water

function buildInlandWater(terrain) {
  const P = [], I = [];
  for (const p of terrain._ponds) {
    const segs = 40, c = P.length / 3;
    const wy = p.level + 0.03;
    P.push(p.x, wy, p.z);
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      P.push(p.x + Math.cos(a) * (p.r + 1.2), wy, p.z + Math.sin(a) * (p.r + 1.2));
      if (k > 0) I.push(c, c + k + 1, c + k);
    }
  }
  // stream ribbon, sitting a little below the bank tops
  const st = terrain._stream, bed = terrain._streamBed;
  let prev = null;
  for (let k = 0; k < st.n; k++) {
    const k0 = Math.max(0, k - 1), k1 = Math.min(st.n - 1, k + 1);
    let tx = st.x[k1] - st.x[k0], tz = st.z[k1] - st.z[k0];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const y = Math.max(0.05, bed[k] + 0.85);
    const a = P.length / 3;
    P.push(st.x[k] + tz * 2.2, y, st.z[k] - tx * 2.2, st.x[k] - tz * 2.2, y, st.z[k] + tx * 2.2);
    if (prev !== null) I.push(prev, prev + 1, a, a, prev + 1, a + 1);
    prev = a;
  }
  if (!P.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0x3e6e68, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrainInlandWater';
  return mesh;
}

// ---------------------------------------------------------------- sea

function buildSea() {
  // tiny procedural ripple texture (64x64, tileable), scrolled by Terrain.update(t)
  const S = 64, data = new Uint8Array(S * S * 4);
  const rnd = mulberry32(77);
  const waves = Array.from({ length: 6 }, () => ({ kx: Math.round(rnd() * 6 - 3) || 1, kz: Math.round(rnd() * 6 - 3) || 2, p: rnd() * 6.28 }));
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      let v = 0;
      for (const w of waves) v += Math.sin(((i * w.kx + j * w.kz) / S) * Math.PI * 2 + w.p);
      const c = 222 + v * 9;
      const o = (j * S + i) * 4;
      data[o] = c; data[o + 1] = c + 4; data[o + 2] = c + 6; data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.repeat.set(160, 160);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const geo = new THREE.CircleGeometry(3900, 64);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshLambertMaterial({ color: 0x2f7480, map: tex, transparent: true, opacity: 0.84, depthWrite: true });
  const sea = new THREE.Mesh(geo, mat);
  sea.name = 'sea';
  sea.renderOrder = 1;
  return { sea, seaTex: tex };
}

// ---------------------------------------------------------------- outer ring to the horizon

function outerHeight(terrain, n2, x, z) {
  const qx = clamp(x, -1024, 1024), qz = clamp(z, -1024, 1024);
  const edge = terrain.heightAt(qx, qz);
  const dist = Math.hypot(x - qx, z - qz);
  if (dist === 0) return edge;
  const nz = n2.fbm(x / 600, z / 600, 3);
  let far;
  if (x < -1000) far = -14; // Tasman
  else if (z < -1024) {
    // Manukau Harbour, then the far (Waitākere / Auckland) shore beyond z ~ -2700
    const shore = -2650 + 120 * nz;
    far = z > shore ? -6 : 8 + 60 * smoothstep(shore, shore - 600, z) * (0.6 + 0.4 * nz);
    if (x < -1500) far = -14; // harbour entrance / Tasman
  } else if (x > 1024 && z < 800) {
    // eastern arm of the harbour, low far shore past x ~ 2500
    const shore = 2500 + 150 * nz;
    far = x < shore ? -5 : 15 + 40 * smoothstep(shore, shore + 600, x) * (0.6 + 0.4 * nz);
  } else {
    far = 90 + 50 * nz; // the rest of the peninsula, inland
  }
  return lerp(edge, far, smoothstep(0, 520, dist));
}

function buildOuterRing(terrain, n2, levels) {
  const H = terrain.heightAt.bind(terrain);
  // land-block spacing touching a world-boundary point (so the weld matches the land mesh exactly)
  const edgeStep = (x, z) => {
    const bi = clamp(Math.floor((x + 1024) / BLOCK), 0, NB - 1), bj = clamp(Math.floor((z + 1024) / BLOCK), 0, NB - 1);
    return Math.max(EDGE_WELD, LEVELS[levels[bj * NB + bi]]);
  };
  // tensor grid: 256 m far out, 128 m nearer, and EDGE_WELD (32 m) along the world square so it welds to the land mesh
  const co = [];
  for (let v = -3584; v < -2048; v += 256) co.push(v);
  for (let v = -2048; v < -1024; v += 128) co.push(v);
  for (let v = -1024; v < 1024; v += EDGE_WELD) co.push(v);
  for (let v = 1024; v < 2048; v += 128) co.push(v);
  for (let v = 2048; v <= 3584; v += 256) co.push(v);
  const n = co.length;
  const P = new Float32Array(n * n * 3), Cc = new Float32Array(n * n * 3), I = [];
  const grass = hex(0x5c8a3c), sand = hex(0x3a3633), shallow = hex(0x5e6a5c), c = [0, 0, 0];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = co[i], z = co[j], k = (j * n + i) * 3;
      const inside = Math.abs(x) <= 1024 && Math.abs(z) <= 1024;
      let y;
      if (!inside) y = outerHeight(terrain, n2, x, z);
      else if (Math.abs(x) === 1024) y = edgeInterp(H, x, z, false, edgeStep(x, z));
      else if (Math.abs(z) === 1024) y = edgeInterp(H, x, z, true, edgeStep(x, z));
      else y = H(x, z);
      P[k] = x; P[k + 1] = y; P[k + 2] = z;
      if (y < 0) { c[0] = shallow[0]; c[1] = shallow[1]; c[2] = shallow[2]; }
      else if (y < 3) { c[0] = sand[0]; c[1] = sand[1]; c[2] = sand[2]; }
      else { c[0] = grass[0]; c[1] = grass[1]; c[2] = grass[2]; mixIn(c, C.highGrass, 0.3 + 0.3 * n2.noise(x / 400, z / 400)); }
      Cc[k] = toLin(c[0]); Cc[k + 1] = toLin(c[1]); Cc[k + 2] = toLin(c[2]);
    }
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      if (co[i] >= -1024 && co[i + 1] <= 1024 && co[j] >= -1024 && co[j + 1] <= 1024) continue; // inner world
      const a = j * n + i, b = a + 1, cI = a + n, d = cI + 1;
      I.push(a, cI, d, a, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  geo.setIndex(I);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'terrainOuter';
  return mesh;
}

// ---------------------------------------------------------------- distant skyline (fog-free, pre-hazed)

function buildDistantSkyline(seed) {
  const n2 = new Noise2(hashSeed(seed, 909));
  const segs = 220, P = [], Cc = [], I = [];
  const rIn = 3350, rOut = 3700;
  for (let k = 0; k <= segs; k++) {
    const a = (k / segs) * Math.PI * 2; // a = 0 toward -Z, increasing toward +X
    const dx = Math.sin(a), dz = -Math.cos(a);
    // sector heights. Waitākere Ranges: across the harbour, -Z and a little -X. Tasman (-X): open sea.
    let sd = (a * 180) / Math.PI; if (sd > 180) sd -= 360; // signed degrees: 0 = -Z, +90 = +X, -90 = -X (Tasman)
    const wait = smoothstep(-62, -48, sd) * (1 - smoothstep(0, 12, sd));   // Waitākere Ranges across the harbour
    const auck = smoothstep(0, 12, sd) * (1 - smoothstep(60, 75, sd));     // Auckland side: low hills
    const inland = smoothstep(60, 75, sd) + (1 - smoothstep(-140, -125, sd)); // rest of the peninsula behind us
    const ridge = 0.5 + 0.5 * n2.fbm(a * 7, 1.7, 4);
    const peaks = Math.pow(Math.abs(n2.noise(a * 30, 4.2)), 0.7);
    const hgt = wait * (90 + 230 * ridge * ridge + 110 * peaks * ridge) + auck * (35 + 55 * ridge) + inland * (50 + 100 * ridge + 30 * peaks);
    const haze = wait > 0.3 ? 0.55 : 0.62;
    const top = mix(C.distantGreen, C.haze, haze), bottom = mix(C.farHills, C.haze, haze + 0.15);
    const base = P.length / 3;
    P.push(dx * rIn, -5, dz * rIn, dx * (rIn + 150), Math.max(0, hgt), dz * (rIn + 150), dx * rOut, -5, dz * rOut);
    for (const c of [bottom, top, bottom]) Cc.push(toLin(c[0]), toLin(c[1]), toLin(c[2]));
    if (k > 0) {
      const p = base - 3;
      I.push(p, base, p + 1, p + 1, base, base + 1, p + 1, base + 1, p + 2, p + 2, base + 1, base + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  geo.setIndex(I);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  mesh.name = 'distantSkyline';
  mesh.renderOrder = -0.5;
  return mesh;
}
