// Per-vertex surface attributes shared by the coarse land mesh and the detail patch, so both shade identically:
//   color  (vec3, linear) : a tint multiplier around 1 — paddock patchwork, dry steep faces, lush flats, depth, AO
//   aW0/aW1 (2 x vec4 u8) : blend weights of the 8 ground "layers" (see LAYERS), soft-blurred over the footprint
//   aRoad  (vec4)         : gravel-track signed distance (m), sealed-road signed distance (m), arc length along the
//                           sealed road (m, for line dashes), distance to open water (m, <= 0 inside the dam/stream);
//                           320 = far (> 20 m). Meshes keep triangles <= 8 m near roads/water so these stay valid.
// The fragment shader (groundMaterial.js) turns these into the actual ground look, so road edges stay crisp at any
// mesh resolution (distances interpolate linearly) while natural transitions stay soft.
import { smoothstep, clamp } from './noise.js';
import { GROUND_LIST, GROUNDS } from '../grounds.js';

export const LAYERS = ['pasture', 'longGrass', 'mud', 'sand', 'rock', 'scrub', 'shell', 'mudflat'];

// sRGB base colours of the shader palette (index = uCol[] slot in the shader)
export const PALETTE = [
  0x6c9a3c, // 0 pasture: grazed, slightly yellow-green
  0xa2a85e, // 1 long grass: paler, straw-tipped
  0x4b3e2d, // 2 mud: dark wet brown
  0x2b2927, // 3 black ironsand
  0xa3abad, // 4 papa mudstone: pale grey-blue
  0x4b5a2f, // 5 scrub ground: dark litter under gorse
  0xe9e5da, // 6 shell bank: white
  0x6e6455, // 7 harbour mudflat: grey-brown
  0x938b7c, // 8 gravel
  0x3b3d40, // 9 chip-seal
  0x46502f, // 10 dam / creek water: murky green-brown
  0xdcd8cc, // 11 road paint (faded white)
  0x4e8a2e, // 12 dung-fertilised dark lush patches
  0x9b8e5c, // 13 sheep-camp wear (bare, trampled)
];

const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const linRGB = (hex) => [srgbToLin(((hex >> 16) & 255) / 255), srgbToLin(((hex >> 8) & 255) / 255), srgbToLin((hex & 255) / 255)];
const ratio = (a, b) => { const A = linRGB(a), B = linRGB(b); return [A[0] / B[0], A[1] / B[1], A[2] / B[2]]; };
const R_DRY = ratio(0xa9a04e, PALETTE[0]);
const R_HIGH = ratio(0x8aa24a, PALETTE[0]);
const R_LUSH = ratio(0x4a8434, PALETTE[0]);
const R_DEEP = ratio(0x1f4a50, PALETTE[7]);
// the apron round a graded pad (terrain.js gradePad): pasture worn and packed toward bare clay and gravel
const R_CLAY = ratio(0xa08a62, PALETTE[0]);

const G = GROUNDS;
const HIGH = [120, 190];
// ground index -> layer (mud/water need the height to decide, see layerOf)
const BASE_LAYER = GROUND_LIST.map((g) => (
  g === G.pasture || g === G.gravelRoad || g === G.sealedRoad ? 0 : g === G.longGrass ? 1 : g === G.mud ? 2 : g === G.sand ? 3
    : g === G.rock ? 4 : g === G.scrub ? 5 : g === G.shell ? 6 : g === G.paddy ? 2 : g === G.ash ? 3 : 7));
const MUD = G.mud.index, WATER = G.water.index;

/** Layer of grid cell k (ground index gi, height hk). */
export function layerOf(gi, hk) {
  if (gi === MUD) return hk < 1.3 ? 7 : 2;
  if (gi === WATER) return hk > 0.5 ? 2 : 7; // dam bed edges read as mud; sea floor as mudflat
  return BASE_LAYER[gi];
}

const KW = [4, 2, 2, 2, 2, 1, 1, 1, 1];
const KO = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];
const acc = new Float32Array(8);
/** Layer weights (0..255 each, summing to ~255) over a 3x3 footprint `r` cells apart around grid point (i, j). */
export function layerWeights(terrain, i, j, r, outU8, o) {
  const g = terrain._g, h = terrain._h;
  acc.fill(0);
  for (let s = 0; s < 9; s++) {
    let ii = i + KO[s * 2] * r, jj = j + KO[s * 2 + 1] * r;
    ii = ii < 0 ? 0 : ii > 1024 ? 1024 : ii;
    jj = jj < 0 ? 0 : jj > 1024 ? 1024 : jj;
    const k = jj * 1025 + ii;
    acc[layerOf(g[k], h[k])] += KW[s];
  }
  for (let L = 0; L < 8; L++) outU8[o + L] = Math.round((acc[L] / 16) * 255);
}

/** Road/water distance attributes at grid point (i, j) into out[o..o+3]. */
export function roadAttrs(terrain, i, j, out, o) {
  const f = terrain._fields, k = clamp(j, 0, 1024) * 1025 + clamp(i, 0, 1024);
  out[o] = f.gravelSD[k] * 0.01;
  out[o + 1] = f.sealedSD[k] * 0.01;
  out[o + 2] = f.sealedArc[k] * 0.1;
  out[o + 3] = f.waterD[k] * 0.01;
}

/** Linear-space tint multiplier at (x, z) (y = height, ny = normal.y, e = footprint metres) into out[o..o+2]. */
export function vertexTint(terrain, n2, x, z, y, ny, e, out, o) {
  const H = (a, b) => terrain.baseHeightAt(a, b);
  const gi = terrain.groundIndexAt(x, z);
  let r = 1, g = 1, b = 1;
  const ground = GROUND_LIST[gi];
  if (ground === G.pasture || ground === G.longGrass || ground === G.gravelRoad || ground === G.sealedRoad) {
    const pk = terrain.paddockAt(x, z);
    if (pk >= 0) {
      const t = (((pk * 2654435761) >>> 0) % 1000) / 500 - 1;
      const t2 = (((pk * 40503 + 17) >>> 0) % 1000) / 500 - 1;
      const k = 1 + 0.1 * t;
      r *= k * (1 + 0.06 * t2); g *= k; b *= k * (1 - 0.08 * t2);
    }
    const steep = 1 - ny;
    if (steep > 0.05) { const f = smoothstep(0.05, 0.25, steep) * 0.35; r *= 1 + (R_DRY[0] - 1) * f; g *= 1 + (R_DRY[1] - 1) * f; b *= 1 + (R_DRY[2] - 1) * f; }
    const hi = terrain.look && terrain.look.tint ? terrain.look.tint.high : HIGH;
    if (y > hi[0]) { const f = smoothstep(hi[0], hi[1], y) * 0.3; r *= 1 + (R_HIGH[0] - 1) * f; g *= 1 + (R_HIGH[1] - 1) * f; b *= 1 + (R_HIGH[2] - 1) * f; }
    if (y < 6) { const f = 0.3 * smoothstep(6, 2, y); r *= 1 + (R_LUSH[0] - 1) * f; g *= 1 + (R_LUSH[1] - 1) * f; b *= 1 + (R_LUSH[2] - 1) * f; }
  } else if (ground === G.water && y < 0) {
    const f = smoothstep(0, 6, -y);
    r *= 1 + (R_DEEP[0] - 1) * f; g *= 1 + (R_DEEP[1] - 1) * f; b *= 1 + (R_DEEP[2] - 1) * f;
  } else if (ground === G.sand && y < 1.4) {
    r *= 0.7; g *= 0.7; b *= 0.72; // wet sand at the waterline
  }
  // worn round a building's or a parked vehicle's bench (full on the bench, easing out across its apron)
  const pw = terrain.pads && terrain.pads.length ? terrain.padAt(x, z) : 0;
  if (pw > 0) { const f = 0.7 * pw; r *= 1 + (R_CLAY[0] - 1) * f; g *= 1 + (R_CLAY[1] - 1) * f; b *= 1 + (R_CLAY[2] - 1) * f; }
  // landform: hollows darker and lusher, ridges and lips paler; plus broad mottling
  const ce = Math.max(6, e);
  const lap = (H(x + ce, z) + H(x - ce, z) + H(x, z + ce) + H(x, z - ce) - 4 * y) / (ce * ce);
  const ao = 1 - clamp(lap * 7, -0.12, 0.16);
  const v = (1 + 0.1 * n2.noise(x / 70, z / 70) + 0.07 * n2.noise(x / 26, z / 26)) * ao;
  out[o] = clamp(r * v, 0.25, 2.5); out[o + 1] = clamp(g * v * (lap > 0 ? 1.02 : 1), 0.25, 2.5); out[o + 2] = clamp(b * v, 0.25, 2.5);
}
