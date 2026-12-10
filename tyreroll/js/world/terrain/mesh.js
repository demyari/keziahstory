// Render meshes for the terrain: one LOD'd land mesh (error-driven 64 m blocks, crack-free) shaded by the ground
// material (groundMaterial.js: per-layer procedural detail, crisp roads/creeks from distance attributes), the
// detail patch (patch.js: physics-exact surface around the focus), the sea (depth-tinted, pale shallows), an outer
// land ring to the horizon and a fog-free distant skyline. Built from Terrain's data; no WebGL needed.
import * as THREE from '../../../vendor/three.module.min.js';
import { Noise2, smoothstep, lerp, clamp, mulberry32, hashSeed } from './noise.js';
import { createGroundMaterials } from './groundMaterial.js';
import { vertexTint, layerWeights, roadAttrs } from './surface.js';
import { DetailPatch } from './patch.js';

const BLOCK = 64;          // metres per LOD block
const NB = 2048 / BLOCK;   // 32 blocks per side
const LEVELS = [4, 8, 16, 32, 64];
const EDGE_WELD = 32;      // world-edge vertices of the land mesh are welded to the outer ring at this spacing
export const TERRAIN_TRI_BUDGET = 115000; // land only; the detail patch adds <= 26.4k

// sRGB (0..1) -> linear lookup, since THREE treats vertex colours as linear.
const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const LIN_LUT = new Float32Array(1025);
for (let k = 0; k <= 1024; k++) LIN_LUT[k] = srgbToLin(k / 1024);
const toLin = (c) => LIN_LUT[(c <= 0 ? 0 : c >= 1 ? 1 : c) * 1024 + 0.5 | 0];
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function mixIn(c, m, t) { c[0] += (m[0] - c[0]) * t; c[1] += (m[1] - c[1]) * t; c[2] += (m[2] - c[2]) * t; }

const C = { highGrass: hex(0x86a24a), haze: hex(0xb9d2de), distantGreen: hex(0x4f6e4c), farHills: hex(0x6d8a5c) };

export function buildTerrainMesh(terrain, opts = {}) {
  const seed = terrain.seed;
  const n2 = new Noise2(hashSeed(seed, 501));
  const group = new THREE.Group();
  group.name = 'terrain';

  const timings = {};
  let tm = now();
  const mark = (k) => { const t = now(); timings[k] = Math.round((t - tm) * 10) / 10; tm = t; };
  const look = terrain.look || null;
  const mats = createGroundMaterials(look && look.palette, terrain.area && terrain.area.id);
  mark('materials');
  const { mesh: land, triangles, levels, coarse } = buildLandMesh(terrain, n2, opts.triangleBudget ?? TERRAIN_TRI_BUDGET, mark, mats.land);
  group.add(land);
  const patch = new DetailPatch(terrain, coarse, mats, n2);
  group.add(patch.mesh);
  mark('patch');
  const { sea, seaTex } = buildSea(terrain, n2);
  group.add(sea);
  group.add(buildOuterRing(terrain, n2, levels));
  group.add(buildDistantSkyline(seed, look));
  mark('seaOuterSky');

  group.userData = { triangles, levels, seaTex, timings, coarse, patch, materials: mats };
  return group;
}

// ---------------------------------------------------------------- land (LOD blocks)

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function buildLandMesh(terrain, n2, budget, mark, material) {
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
  // blocks near roads / water must stay <= 8 m so the distance attributes (valid within 20 m) can draw them
  const nearFeat = new Uint8Array(NB * NB);
  const fl = terrain._fields;
  for (let j = 0; j < 1025; j += 2) for (let i = 0; i < 1025; i += 2) {
    const k = j * 1025 + i;
    if (fl.gravelSD[k] < 2000 && fl.gravelSD[k] > -2000 || fl.sealedSD[k] < 2000 && fl.sealedSD[k] > -2000 || fl.waterD[k] < 2000) {
      nearFeat[Math.min(NB - 1, j >> 5) * NB + Math.min(NB - 1, i >> 5)] = 1;
    }
  }
  const lvl = new Uint8Array(NB * NB);
  const tris = (L) => 2 * (BLOCK / LEVELS[L]) ** 2;
  // pick the coarsest level within threshold * lambda; binary-search lambda >= 1 so the total fits the budget
  const pick = (lambda) => {
    let total = 0;
    for (let b = 0; b < NB * NB; b++) {
      let L = nearFeat[b] ? 1 : LEVELS.length - 1;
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
  const HB = terrain.baseHeightAt.bind(terrain);
  let vcount = 0, icount = 0;
  const blockBase = new Int32Array(NB * NB);
  for (let b = 0; b < NB * NB; b++) { const q = BLOCK / LEVELS[lvl[b]]; blockBase[b] = vcount; vcount += (q + 1) * (q + 1); icount += q * q * 6; }
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3);
  const w0 = new Uint8Array(vcount * 4), w1 = new Uint8Array(vcount * 4), road = new Float32Array(vcount * 4);
  const w8 = new Uint8Array(8);
  const idx = new Uint32Array(icount);
  let vp = 0, ip = 0;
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
            if (onWX) y = edgeInterp(HB, x, z, false, Math.max(s, EDGE_WELD));
            else y = edgeInterp(HB, x, z, true, Math.max(s, EDGE_WELD));
            e = Math.max(s, EDGE_WELD);
          } else if ((a === 0 || a === q) && b !== 0 && b !== q) {
            const nb = levelOf(bi + (a === 0 ? -1 : 1), bj);
            y = edgeInterp(HB, x, z, false, Math.max(s, nb));
            e = Math.min(s, nb);
          } else if ((b === 0 || b === q) && a !== 0 && a !== q) {
            const nb = levelOf(bi, bj + (b === 0 ? -1 : 1));
            y = edgeInterp(HB, x, z, true, Math.max(s, nb));
            e = Math.min(s, nb);
          } else {
            y = HB(x, z);
            if (a === 0 || a === q || b === 0 || b === q) {
              const ci = Math.round((x + 1024) / BLOCK), cj = Math.round((z + 1024) / BLOCK);
              e = Math.min(levelOf(ci - 1, cj - 1), levelOf(ci, cj - 1), levelOf(ci - 1, cj), levelOf(ci, cj)) || s;
              if (e < 0) e = s;
            }
          }
          const o = vp * 3;
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          terrain.baseNormalAt(x, z, nrm, Math.max(2, Math.min(e, 16)));
          nor[o] = nrm.x; nor[o + 1] = nrm.y; nor[o + 2] = nrm.z;
          vertexTint(terrain, n2, x, z, y, nrm.y, e, col, o);
          const gi = (x + 1024) >> 1, gj = (z + 1024) >> 1;
          layerWeights(terrain, gi, gj, Math.max(1, e >> 2), w8, 0);
          w0.set(w8.subarray(0, 4), vp * 4); w1.set(w8.subarray(4, 8), vp * 4);
          roadAttrs(terrain, gi, gj, road, vp * 4);
          vp++;
        }
      }
      for (let b = 0; b < q; b++) {
        for (let a = 0; a < q; a++) {
          const v00 = base + b * (q + 1) + a, v10 = v00 + 1, v01 = v00 + q + 1, v11 = v01 + 1;
          // diagonal choice: follow the smaller height difference (keeps ridges/valleys crisp)
          if (coarseDiag(pos, v00, v10, v01, v11)) { idx[ip++] = v00; idx[ip++] = v01; idx[ip++] = v11; idx[ip++] = v00; idx[ip++] = v11; idx[ip++] = v10; }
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
  geo.setAttribute('aW0', new THREE.BufferAttribute(w0, 4, true));
  geo.setAttribute('aW1', new THREE.BufferAttribute(w1, 4, true));
  geo.setAttribute('aRoad', new THREE.BufferAttribute(road, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  // (bounds to the highest ground there is: an area's hills can be taller than Awhitu's)
  let top = 260;
  for (let b = 0; b < NB * NB; b++) if (maxH[b] + 5 > top) top = maxH[b] + 5;
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1024, -15, -1024), new THREE.Vector3(1024, top, 1024));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 80, 0), 1460 + Math.max(0, top - 260));
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'terrainLand';
  mesh.receiveShadow = true;
  const coarse = { lvl, blockBase, pos, nor, col, w0, w1, road };
  return { mesh, triangles: icount / 3, levels: lvl, coarse };
}

/** true -> quad split along v00-v11 */
function coarseDiag(pos, v00, v10, v01, v11) {
  return Math.abs(pos[v00 * 3 + 1] - pos[v11 * 3 + 1]) <= Math.abs(pos[v10 * 3 + 1] - pos[v01 * 3 + 1]);
}

/**
 * Locate (x, z) on the coarse land mesh: out.a/b/c vertex indices and out.wa/wb/wc barycentric weights.
 * Any coarse attribute can then be interpolated exactly as the GPU does.
 */
export function coarseLocate(coarse, x, z, out) {
  const { lvl, blockBase, pos } = coarse;
  const fx = clamp(x + 1024, 0, 2047.999), fz = clamp(z + 1024, 0, 2047.999);
  const bi = (fx / BLOCK) | 0, bj = (fz / BLOCK) | 0, b = bj * NB + bi;
  const s = LEVELS[lvl[b]], q = BLOCK / s;
  const lx = (fx - bi * BLOCK) / s, lz = (fz - bj * BLOCK) / s;
  const a = Math.min(q - 1, lx | 0), c = Math.min(q - 1, lz | 0), u = lx - a, v = lz - c;
  const v00 = blockBase[b] + c * (q + 1) + a, v10 = v00 + 1, v01 = v00 + q + 1, v11 = v01 + 1;
  if (coarseDiag(pos, v00, v10, v01, v11)) {
    if (u >= v) { out.a = v00; out.b = v10; out.c = v11; out.wa = 1 - u; out.wb = u - v; out.wc = v; }
    else { out.a = v00; out.b = v01; out.c = v11; out.wa = 1 - v; out.wb = v - u; out.wc = u; }
  } else if (u + v <= 1) { out.a = v00; out.b = v10; out.c = v01; out.wa = 1 - u - v; out.wb = u; out.wc = v; }
  else { out.a = v11; out.b = v01; out.c = v10; out.wa = u + v - 1; out.wb = 1 - u; out.wc = 1 - v; }
  return out;
}

export function coarseHeight(coarse, x, z, tmp = {}) {
  coarseLocate(coarse, x, z, tmp);
  const p = coarse.pos;
  return p[tmp.a * 3 + 1] * tmp.wa + p[tmp.b * 3 + 1] * tmp.wb + p[tmp.c * 3 + 1] * tmp.wc;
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

/** Height on a block/world edge line, linearly interpolated between samples `step` metres apart. */
function edgeInterp(H, x, z, alongX, step) {
  const t = alongX ? x : z;
  const t0 = Math.floor((t + 1024) / step) * step - 1024;
  if (t0 === t) return H(x, z);
  const t1 = t0 + step, u = (t - t0) / step;
  return alongX ? lerp(H(t0, z), H(t1, z), u) : lerp(H(x, t0), H(x, t1), u);
}

// ---------------------------------------------------------------- sea

function buildSea(terrain, n2) {
  // tiny procedural ripple texture (64x64, tileable), scrolled by Terrain.update(t)
  const S = 64, data = new Uint8Array(S * S * 4);
  const rnd = mulberry32(77);
  const waves = Array.from({ length: 6 }, () => ({ kx: Math.round(rnd() * 6 - 3) || 1, kz: Math.round(rnd() * 6 - 3) || 2, p: rnd() * 6.28 }));
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      let v = 0;
      for (const w of waves) v += Math.sin(((i * w.kx + j * w.kz) / S) * Math.PI * 2 + w.p);
      const c = 226 + v * 4; // |v| <= 6: stays within 0..255 (Uint8 would wrap)
      const o = (j * S + i) * 4;
      data[o] = Math.min(255, c - 4); data[o + 1] = Math.min(255, c); data[o + 2] = Math.min(255, c + 3); data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  // tensor grid: 32 m over the play world's water, coarser outside; only cells with water. RGBA vertex colours by
  // depth: pale turquoise see-through shallows, blue-green deeper water.
  const co = [];
  for (let v = -3584; v < -2048; v += 256) co.push(v);
  for (let v = -2048; v < -1024; v += 128) co.push(v);
  for (let v = -1024; v < 1024; v += 32) co.push(v);
  for (let v = 1024; v < 2048; v += 128) co.push(v);
  for (let v = 2048; v <= 3584; v += 256) co.push(v);
  const n = co.length;
  const depth = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = co[i], z = co[j];
    depth[j * n + i] = -(Math.abs(x) <= 1024 && Math.abs(z) <= 1024 ? terrain.baseHeightAt(x, z) : outerHeight(terrain, n2, x, z));
  }
  const sc = terrain.look && terrain.look.sea || [0x86bcb0, 0x3f8f8c, 0x276a77];
  const shallow = linRGBA(sc[0]), mid = linRGBA(sc[1]), deep = linRGBA(sc[2]);
  const P = [], Cc = [], U = [], I = [], vmap = new Int32Array(n * n).fill(-1);
  const vert = (i, j) => {
    const k = j * n + i;
    if (vmap[k] >= 0) return vmap[k];
    const d = depth[k];
    const c = d < 1.5 ? mixA(shallow, mid, smoothstep(0, 1.5, d)) : mixA(mid, deep, smoothstep(1.5, 6, d));
    const alpha = d < 0 ? 0.3 : lerp(0.35, 0.9, smoothstep(0, 5, d));
    P.push(co[i], 0, co[j]); Cc.push(c[0], c[1], c[2], alpha); U.push(co[i] / 28, co[j] / 28);
    return (vmap[k] = P.length / 3 - 1);
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const k = j * n + i;
    if (Math.max(depth[k], depth[k + 1], depth[k + n], depth[k + n + 1]) < -1.5) continue; // all land
    const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
    I.push(a, c, d, a, d, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, q) => (q % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(I);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex, transparent: true, depthWrite: true });
  const sea = new THREE.Mesh(geo, mat);
  sea.name = 'sea';
  sea.renderOrder = 1;
  return { sea, seaTex: tex };
}
const linRGBA = (h) => { const c = hex(h); return [srgbToLin(c[0]), srgbToLin(c[1]), srgbToLin(c[2])]; };
const mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------- outer ring to the horizon

function outerHeight(terrain, n2, x, z) {
  const qx = clamp(x, -1024, 1024), qz = clamp(z, -1024, 1024);
  const edge = terrain.baseHeightAt(qx, qz);
  const dist = Math.hypot(x - qx, z - qz);
  if (dist === 0) return edge;
  if (terrain.look && terrain.look.outer) return lerp(edge, terrain.look.outer(x, z, n2), smoothstep(0, 520, dist));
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
  const H = terrain.baseHeightAt.bind(terrain);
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
  const rc = terrain.look && terrain.look.ring || {};
  const grass = hex(rc.grass ?? 0x5c8a3c), sand = hex(rc.sand ?? 0x3a3633), shallow = hex(rc.shallow ?? 0x5e6a5c), high = rc.high !== undefined ? hex(rc.high) : C.highGrass, c = [0, 0, 0];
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
      const own = rc.color && !inside ? rc.color(x, z, y, n2) : null;     // (an area can colour its own far land: look.ring.color)
      if (own !== null && own !== undefined) { const o = hex(own); c[0] = o[0]; c[1] = o[1]; c[2] = o[2]; }
      else if (y < 0) { c[0] = shallow[0]; c[1] = shallow[1]; c[2] = shallow[2]; }
      else if (y < 3) { c[0] = sand[0]; c[1] = sand[1]; c[2] = sand[2]; }
      else { c[0] = grass[0]; c[1] = grass[1]; c[2] = grass[2]; mixIn(c, high, 0.3 + 0.3 * n2.noise(x / 400, z / 400)); }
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

function buildDistantSkyline(seed, look = null) {
  const n2 = new Noise2(hashSeed(seed, 909));
  if (look && look.skyline) return buildAreaSkyline(n2, look);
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

// An area's own horizon (world/areas.js look.skyline): a ring of far hills, or mountains with snow on their tops.
function buildAreaSkyline(n2, look) {
  const segs = 360, P = [], Cc = [], I = [];
  const rIn = 3350, rOut = 3700, hc = look.hills || {};
  const near = hex(hc.near ?? 0x4f6e4c), far = hex(hc.far ?? 0x6d8a5c), hz = hex(hc.haze ?? 0xb9d2de), snowC = hex(hc.snow ?? 0xf4f6fa);
  for (let k = 0; k <= segs; k++) {
    const a = (k / segs) * Math.PI * 2, dx = Math.sin(a), dz = -Math.cos(a);
    let sd = (a * 180) / Math.PI; if (sd > 180) sd -= 360;
    const r = look.skyline(sd, n2, a);
    const hgt = Math.max(0, r.h), haze = r.haze ?? 0.5;
    const top = mix(near, hz, haze), bottom = mix(far, hz, haze + 0.15);
    // (snow: the top of a high peak is white, down to a snowline below it)
    const snow = r.snow > 0 ? mix(snowC, hz, haze * 0.45) : null;
    const base = P.length / 3;
    const mid = r.snow > 0 ? Math.max(0, hgt - r.snow) : hgt * 0.7;
    P.push(dx * rIn, -5, dz * rIn, dx * (rIn + 100), mid, dz * (rIn + 100), dx * (rIn + 150), hgt, dz * (rIn + 150), dx * rOut, -5, dz * rOut);
    const cm = snow ? mix(top, snow, 0.15) : mix(top, bottom, 0.3), ct = snow || top;
    for (const c of [bottom, cm, ct, bottom]) Cc.push(toLin(c[0]), toLin(c[1]), toLin(c[2]));
    if (k > 0) {
      const p = base - 4;
      I.push(p, base, p + 1, p + 1, base, base + 1, p + 1, base + 1, p + 2, p + 2, base + 1, base + 2, p + 2, base + 2, p + 3, p + 3, base + 2, base + 3);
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
