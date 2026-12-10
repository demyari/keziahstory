// The ground material: MeshLambertMaterial + onBeforeCompile. One material (one draw call) for the coarse land and
// one for the detail patch, sharing textures/uniforms. Per vertex it reads the tint colour, 8 layer weights and the
// road/water distances (see surface.js) and builds the ground look per fragment from two small procedural textures
// sampled in world space at several scales:
//   pasture (grazed, dung-fertilised dark patches, sheep-camp wear), long grass (pale streaks, seed-head sheen),
//   mud (dark, hoof pocks, wet sheen), ironsand (very dark, ripples), papa rock (pale grey-blue strata, cracks),
//   scrub ground, shell (white), harbour mudflat (grey-brown, channels, wet sheen), gravel track (ruts + grassy
//   crown), chip-seal (faded centre dashes, edge lines, ragged edges), creek / dam water (murky, glossy).
// It also fakes small-scale relief away from the detail patch: a detail normal from a bump texture, plus contour-
// aligned terracette shading on steep faces (the same 0.6 m step spacing as the physics micro-relief).
import { SUN_DIR } from '../../render/light.js';
import * as THREE from '../../../vendor/three.module.min.js';
import { patching } from '../../render/shaderPatch.js';
import { receiveBaked } from '../../render/bakedShadow.js';
import { mulberry32, clamp } from './noise.js';
import { PALETTE, linRGB } from './surface.js';
import { loadTexture, fallbackTexture, averageColour } from '../../render/assets.js';
import { biomeFor } from '../../render/biomes.js';

const TEX = 256;

/** Tileable value noise with `period` lattice cells over the texture, as a lookup (x, y) into a filled table. */
function tileValueNoise(rnd, period) {
  const g = new Float32Array(period * period);
  for (let k = 0; k < g.length; k++) g[k] = rnd();
  const I0 = new Int32Array(TEX), I1 = new Int32Array(TEX), S = new Float32Array(TEX);
  for (let x = 0; x < TEX; x++) {
    const f = (x / TEX) * period, i = Math.floor(f), u = f - i;
    I0[x] = i % period; I1[x] = (i + 1) % period; S[x] = u * u * (3 - 2 * u);
  }
  const out = new Float32Array(TEX * TEX);
  for (let y = 0; y < TEX; y++) {
    const r0 = I0[y] * period, r1 = I1[y] * period, sv = S[y];
    for (let x = 0; x < TEX; x++) {
      const su = S[x], i0 = I0[x], i1 = I1[x];
      const top = g[r0 + i0] + (g[r0 + i1] - g[r0 + i0]) * su, bot = g[r1 + i0] + (g[r1 + i1] - g[r1 + i0]) * su;
      out[y * TEX + x] = top + (bot - top) * sv;
    }
  }
  return (x, y) => out[(y & (TEX - 1)) * TEX + (x & (TEX - 1))];
}

function tileWorley(rnd, cells) {
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let k = 0; k < px.length; k++) { px[k] = rnd(); py[k] = rnd(); }
  const cs = TEX / cells;
  return (x, y) => { // returns F2 - F1 (small on cell borders = cracks), in cell units
    const ci = Math.floor(x / cs), cj = Math.floor(y / cs);
    let f1 = 9, f2 = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const I = ((ci + di) % cells + cells) % cells, J = ((cj + dj) % cells + cells) % cells;
      const fx = (ci + di + px[J * cells + I]) * cs, fy = (cj + dj + py[J * cells + I]) * cs;
      const ex = fx - x, ey = fy - y, d = Math.sqrt(ex * ex + ey * ey) / cs;
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return f2 - f1;
  };
}

function makeTex(data) {
  const tex = new THREE.DataTexture(data, TEX, TEX, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Texture A: R grass blades (anisotropic fine noise), G blotches, B speckle, A streaks. */
function makeTexA() {
  const rnd = mulberry32(1701);
  const n64 = tileValueNoise(rnd, 64), n32 = tileValueNoise(rnd, 32), n8 = tileValueNoise(rnd, 8), n4 = tileValueNoise(rnd, 4), n16 = tileValueNoise(rnd, 16);
  const data = new Uint8Array(TEX * TEX * 4);
  const rows = new Float32Array(TEX * TEX);
  for (let k = 0; k < rows.length; k++) rows[k] = rnd();
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const o = (y * TEX + x) * 4;
      // blades: short vertical-ish strokes = random texels smeared along y, plus fine noise
      let b = 0;
      for (let s = 0; s < 4; s++) b += rows[(((y + s) & (TEX - 1)) * TEX) + x];
      b = b / 4 * 0.55 + n64(x, y) * 0.45;
      const blot = n8(x, y) * 0.65 + n32(x, y) * 0.35;
      const sp = rnd();
      const sp2 = sp * sp, speck = sp2 * sp2 * sp * 0.8 + n64(x, y) * 0.2;
      const streak = 0.5 + 0.5 * Math.sin(((x * 3 + y * 1) / TEX) * Math.PI * 2 * 4 + n16(x, y) * 7 + n4(x, y) * 3);
      data[o] = clamp(b, 0, 1) * 255; data[o + 1] = clamp(blot, 0, 1) * 255;
      data[o + 2] = clamp(speck, 0, 1) * 255; data[o + 3] = clamp(streak * 0.7 + b * 0.3, 0, 1) * 255;
    }
  }
  return makeTex(data);
}

/** Texture B: R cracks (Worley edges), G big blobs, B ripples, A fbm. */
function makeTexB() {
  const rnd = mulberry32(2203);
  const w = tileWorley(rnd, 12), n4 = tileValueNoise(rnd, 4), n8 = tileValueNoise(rnd, 8), n16 = tileValueNoise(rnd, 16), n32 = tileValueNoise(rnd, 32);
  const data = new Uint8Array(TEX * TEX * 4);
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const o = (y * TEX + x) * 4;
      const crack = 1 - clamp(w(x, y) / 0.12, 0, 1);
      const blob = n4(x, y) * 0.7 + n8(x, y) * 0.3;
      const rip = 0.5 + 0.5 * Math.sin(((x * 2 + y * 9) / TEX) * Math.PI * 2 * 2 + n8(x, y) * 4);
      const fbm = n16(x, y) * 0.6 + n32(x, y) * 0.4;
      data[o] = crack * 255; data[o + 1] = clamp(blob, 0, 1) * 255; data[o + 2] = rip * 255; data[o + 3] = clamp(fbm, 0, 1) * 255;
    }
  }
  return makeTex(data);
}

/** Texture C: a tileable bump field (hummocks/clumps) as RG = slope (x, z) * 0.5 + 0.5, B = height. */
function makeTexC() {
  const rnd = mulberry32(3307);
  const n16 = tileValueNoise(rnd, 16), n32 = tileValueNoise(rnd, 32), n8 = tileValueNoise(rnd, 8);
  const hgt = new Float32Array(TEX * TEX);
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) hgt[y * TEX + x] = n16(x, y) * 0.55 + n32(x, y) * 0.3 + n8(x, y) * 0.15;
  const data = new Uint8Array(TEX * TEX * 4);
  for (let y = 0; y < TEX; y++) {
    for (let x = 0; x < TEX; x++) {
      const o = (y * TEX + x) * 4;
      const gx = hgt[y * TEX + ((x + 1) & 255)] - hgt[y * TEX + ((x + 255) & 255)];
      const gy = hgt[((y + 1) & 255) * TEX + x] - hgt[((y + 255) & 255) * TEX + x];
      data[o] = clamp(gx * 6 + 0.5, 0, 1) * 255; data[o + 1] = clamp(gy * 6 + 0.5, 0, 1) * 255;
      data[o + 2] = hgt[y * TEX + x] * 255; data[o + 3] = 255;
    }
  }
  return makeTex(data);
}

const VERT_PARS = /* glsl */ `
attribute vec4 aW0;
attribute vec4 aW1;
attribute vec4 aRoad;
#ifdef TERRAIN_PATCH
attribute float aPatch;
varying float vPatch;
#endif
varying vec4 vW0;
varying vec4 vW1;
varying vec4 vRoad;
varying highp vec3 vWPos;
varying float vWNy;
`;
const VERT_MAIN = /* glsl */ `
vW0 = aW0; vW1 = aW1; vRoad = aRoad;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWNy = objectNormal.y;
#ifdef TERRAIN_PATCH
vPatch = aPatch;
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D uDetA;
uniform sampler2D uDetB;
uniform sampler2D uDetC;
uniform vec3 uCol[14];
uniform vec3 uSunDir;
uniform vec4 uFocusRect;
uniform vec4 uAnchorRect;
uniform vec4 uFineRect;
uniform sampler2D uSpG;
uniform sampler2D uSpA;
uniform sampler2D uSpR;
uniform vec3 uSpMean[3];
uniform vec4 uSpK;
varying vec4 vW0;
varying vec4 vW1;
varying vec4 vRoad;
varying highp vec3 vWPos;
varying float vWNy;
#ifdef TERRAIN_PATCH
varying float vPatch;
#endif
// inset so the outer surface keeps drawing a hair under the inner one's edge (no pixel cracks along the seam)
// |world gradient| of a varying that is linear over the triangle; distance fields have |grad| = 1, triangles that
// mix in the FAR sentinel have a huge gradient and are rejected.
float tGrad(float d) {
  vec2 px = dFdx(vWPos.xz), py = dFdy(vWPos.xz);
  float det = px.x * py.y - px.y * py.x;
  if (abs(det) < 1e-9) return 1.0;
  float dx = dFdx(d), dy = dFdy(d);
  vec2 g = vec2(dx * py.y - dy * px.y, px.x * dy - py.x * dx) / det;
  return length(g);
}
// the area's photographed ground (render/biomes.js), as detail only: the picture over its own average colour, read
// near (about 2 m a repeat) and far (about 11 m, turned) so the repeat does not show; 1.0 where it is not loaded
vec3 tSplat(sampler2D t, vec3 mean, float k, vec2 p, float sn, float sf) {
  vec2 q = vec2(p.x * 0.6 - p.y * 0.8, p.x * 0.8 + p.y * 0.6);
  vec3 c = mix(texture2D(t, p * sn).rgb, texture2D(t, q * sf + 0.37).rgb, 0.4);
  return mix(vec3(1.0), clamp(c / mean, 0.25, 2.5), k);
}
float tInRect(vec2 p, vec4 r) { r += vec4(0.3, 0.3, -0.3, -0.3); return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
`;

const FRAG_CLIP = /* glsl */ `
#ifdef TERRAIN_LAND
if (tInRect(vWPos.xz, uFocusRect) + tInRect(vWPos.xz, uAnchorRect) > 0.5) discard;
#endif
#ifdef TERRAIN_PATCH
if (vPatch < 0.5 && tInRect(vWPos.xz, uFineRect) > 0.5) discard;
if (vPatch > 0.5 && vPatch < 1.5 && tInRect(vWPos.xz, uFocusRect) > 0.5) discard;
#endif
`;

const FRAG_ALBEDO = /* glsl */ `
vec2 wp = vWPos.xz;
vec4 tA = texture2D(uDetA, wp * 0.4);
vec2 wr = vec2(wp.x * 0.8 - wp.y * 0.6, wp.x * 0.6 + wp.y * 0.8);
vec4 tA2 = texture2D(uDetA, wr * 0.13 + 0.31);
vec4 tB = texture2D(uDetB, wp * 0.16);
vec4 tB2 = texture2D(uDetB, vec2(wp.y, -wp.x) * 0.021 + 0.57);
float blades = mix(tA.r, tA2.r, 0.3);
float speck = tA.b;
float midBlot = tA2.g;
float macroBlot = tB2.g;
// --- the area's photographed detail ---
vec3 spG = tSplat(uSpG, uSpMean[0], uSpK.x, wp, 0.5, 0.093);
vec3 spA = tSplat(uSpA, uSpMean[1], 1.0, wp, 0.33, 0.071);
vec3 spR = tSplat(uSpR, uSpMean[2], uSpK.w, wp, 0.4, 0.083);
// --- layers ---
vec3 cP = uCol[0] * (0.74 + 0.5 * blades) * spG;
float dung = smoothstep(0.6, 0.7, macroBlot * 0.6 + midBlot * 0.4 + 0.08 * (tA.g - 0.5));
cP = mix(cP, uCol[12] * (0.75 + 0.5 * blades), dung * 0.8);
float camp = smoothstep(0.74, 0.8, tB2.a * 0.7 + tB2.g * 0.3 + 0.06 * (tA.g - 0.5));
cP = mix(cP, uCol[13] * (0.75 + 0.4 * speck + 0.2 * tB.a), camp * 0.7);
float streak = tA.a;
vec3 cL = uCol[1] * (0.66 + 0.25 * streak + 0.35 * blades * tA2.r + 0.12 * midBlot) * spG;
cL += uCol[1] * 0.35 * smoothstep(0.6, 0.95, streak * tA2.r * 1.4);
vec3 cM = uCol[2] * (0.72 + 0.4 * tB.a);
cM *= 1.0 - 0.45 * smoothstep(0.35, 0.6, speck);
vec3 cS = uCol[3] * (0.75 + 0.45 * tB.b * tB.b + 0.3 * speck) * mix(vec3(1.0), spA, uSpK.y);
float strata = 0.5 + 0.5 * sin(vWPos.y * 5.0 + tB.a * 4.0);
float crk = tB.r * smoothstep(0.45, 0.8, tA2.g);
vec3 cR = uCol[4] * (0.7 + 0.26 * strata + 0.16 * tA2.g + 0.12 * speck) * (1.0 - 0.3 * crk) * mix(vec3(1.0), spA, uSpK.z);
vec3 cG = uCol[5] * (0.6 + 0.7 * blades) * spG;
cG = mix(cG, vec3(0.62, 0.48, 0.03), smoothstep(0.55, 0.75, speck) * smoothstep(0.45, 0.6, midBlot) * 0.85);
vec3 cSh = uCol[6] * (0.8 + 0.25 * speck + 0.1 * tB.a);
float chan = 1.0 - smoothstep(0.03, 0.09, abs(tB2.b - 0.5) * (0.6 + tB.a));
vec3 cF = uCol[7] * (0.8 + 0.3 * tB.a);
cF = mix(cF, uCol[7] * 0.55, chan * 0.8);
// weights sharpened by each layer's own texture so natural transitions are soft but not mushy
vec4 w0 = vW0 * vec4(0.55 + blades, 0.55 + streak, 0.55 + tB.a, 0.55 + tB.b);
vec4 w1 = vW1 * vec4(1.3 - tB.r * 0.8, 0.55 + blades, 0.55 + speck, 0.55 + tB.a);
w0 = w0 * w0; w1 = w1 * w1;
float wsum = dot(w0, vec4(1.0)) + dot(w1, vec4(1.0)) + 1e-5;
vec3 alb = (cP * w0.x + cL * w0.y + cM * w0.z + cS * w0.w + cR * w1.x + cG * w1.y + cSh * w1.z + cF * w1.w) / wsum;
float wet = (w0.z * 0.7 + w1.w) / wsum;
float rough = (w0.x * 0.6 + w0.y * 0.9 + w0.z * 0.8 + w0.w * 0.5 + w1.x * 1.0 + w1.y * 0.8 + w1.z * 0.3 + w1.w * 0.25) / wsum;
// --- water (creek bed, dam) ---
float wd = tGrad(vRoad.w) > 2.5 ? 99.0 : vRoad.w;
float waterF = 1.0 - smoothstep(-0.1, 0.25, wd + 0.15 * (tA2.g - 0.5));
alb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 1.5, wd));
alb = mix(alb, uCol[10] * (0.8 + 0.25 * tA2.g + 0.1 * tB.b), waterF);
wet = max(wet, waterF * 1.6);
rough *= 1.0 - waterF;
// --- gravel track: two wheel ruts, grassy crown, loose stones ---
float gd = tGrad(vRoad.x) > 2.5 ? 99.0 : abs(vRoad.x);
if (gd < 3.6) {
  vec3 cGr = uCol[8] * (0.66 + 0.5 * speck + 0.15 * tB.a) * spR;
  float rut = 1.0 - smoothstep(0.2, 0.42, abs(gd - 1.2 + 0.08 * (tA2.g - 0.5)));
  cGr = mix(cGr, uCol[8] * (0.62 + 0.15 * tB.a), rut * 0.85);
  float crown = 1.0 - smoothstep(0.12, 0.38, gd + 0.2 * (tA.g - 0.5));
  cGr = mix(cGr, mix(cP, uCol[13], 0.3) * 0.9, crown * (0.55 + 0.4 * blades));
  float edge = 1.0 - smoothstep(2.2, 2.5, gd + 0.45 * (tA2.g - 0.5) + 0.15 * (speck - 0.3));
  alb = mix(alb, cGr, edge);
  rough = mix(rough, 0.35, edge);
}
// --- sealed road: chip-seal, faded lines, ragged edges, gravel shoulder ---
float sd = tGrad(vRoad.y) > 2.5 ? 99.0 : abs(vRoad.y);
if (sd < 5.0) {
  vec3 cSe = uCol[9] * (0.62 + 0.7 * speck + 0.12 * tB.a);
  float along = vRoad.z;
  float eline = (1.0 - smoothstep(0.05, 0.09, abs(sd - 3.22))) * step(0.15, fract(along / 9.0 + 0.3)) * (0.45 + 0.4 * tB.a);
  float cline = (1.0 - smoothstep(0.055, 0.09, sd)) * step(fract(along / 10.0), 0.3) * (0.4 + 0.45 * tB.a);
  cSe = mix(cSe, uCol[11], max(eline, cline) * (1.0 - 0.6 * speck));
  float eRag = 3.48 + 0.25 * (tA2.g - 0.5) + 0.08 * (speck - 0.3);
  float seal = 1.0 - smoothstep(eRag - 0.02, eRag + 0.02, sd);
  float shoulder = 1.0 - smoothstep(4.0, 4.35, sd + 0.35 * (tA2.g - 0.5));
  alb = mix(alb, uCol[8] * (0.7 + 0.45 * speck) * spR, shoulder * (1.0 - seal));
  alb = mix(alb, cSe, seal);
  wet = max(wet, seal * 0.15);
  rough = mix(rough, 0.05, max(seal, shoulder * 0.6));
}
// --- fake micro relief where the geometry can't show it ---
#ifdef TERRAIN_PATCH
float fineMask = (vPatch > 1.5) ? 1.0 : 0.0;
#else
float fineMask = 0.0;
#endif
float steep = clamp((0.93 - vWNy) * 7.0, 0.0, 1.0) * (1.0 - fineMask) * clamp(rough * 1.5, 0.0, 1.0);
float tph = vWPos.y / 0.6 + 0.15 * (tB.a - 0.5);
float tfw = fwidth(tph);
float ter = sin(6.2831853 * tph) * (1.0 - smoothstep(0.25, 0.5, tfw));
alb *= 1.0 - 0.13 * steep * ter;
diffuseColor.rgb *= alb;
`;

const FRAG_NORMAL = /* glsl */ `
{
  vec3 bc = texture2D(uDetC, vWPos.xz * 0.45).xyz;
  vec3 bc2 = texture2D(uDetC, vWPos.xz * 1.1 + 0.4).xyz;
  vec2 g = (bc.xy - 0.5) + 0.5 * (bc2.xy - 0.5);
  float strength = rough * (1.0 - 0.6 * fineMask) * 0.9;
  vec3 pw = vec3(-g.x, 0.0, -g.y) * strength;
  normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz);
  diffuseColor.rgb *= 1.0 - 0.18 * rough * (0.5 - bc.z);
}
`;

const FRAG_SHEEN = /* glsl */ `
{
  vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  vec3 hv = normalize(sunV + geometryViewDir);
  float sp = pow(max(dot(geometryNormal, hv), 0.0), 48.0);
  reflectedLight.directDiffuse += sp * min(wet, 1.6) * 0.35 * vec3(1.0, 0.97, 0.9);
}
`;

/** The area's photographed grounds, into the shared uniforms as each arrives (each stays off until it has). */
const SPLAT_K = 0.85;
function loadSplat(u, b) {
  const one = (id, slot, i, on) => loadTexture(id, 'albedo').then((tex) => {
    const mean = averageColour(tex);
    if (!mean) return;                 // (no picture: no DOM, or it failed; the ground stays as it was)
    u[slot].value = tex;
    u.uSpMean.value[i].set(mean[0], mean[1], mean[2]);
    on(SPLAT_K);
  }).catch((e) => console.error(e));
  one(b.grass, 'uSpG', 0, (k) => { u.uSpK.value.x = k; });
  one(b.alt, 'uSpA', 1, (k) => { u.uSpK.value.y = k * b.altOn[0]; u.uSpK.value.z = k * b.altOn[1]; });
  one(b.gravel, 'uSpR', 2, (k) => { u.uSpK.value.w = k; });
}

/** Shared textures + uniforms, and the two materials. */
export function createGroundMaterials(palette = null, areaId = 'awhitu') {
  // (an area can recolour any slot: world/areas.js look.palette)
  const cols = PALETTE.map((c, k) => (palette && Number.isFinite(palette[k]) ? palette[k] : c));
  const uniforms = {
    uDetA: { value: makeTexA() },
    uDetB: { value: makeTexB() },
    uDetC: { value: makeTexC() },
    uCol: { value: cols.map((c) => new THREE.Vector3(...linRGB(c))) },
    uSunDir: { value: new THREE.Vector3(...SUN_DIR).normalize() },
    uFocusRect: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) },
    uAnchorRect: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) },
    uFineRect: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) },
    uSpG: { value: fallbackTexture('albedo') }, uSpA: { value: fallbackTexture('albedo') }, uSpR: { value: fallbackTexture('albedo') },
    uSpMean: { value: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] },
    uSpK: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  loadSplat(uniforms, biomeFor(areaId));
  const make = (kind) => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.defines = { [kind === 'land' ? 'TERRAIN_LAND' : 'TERRAIN_PATCH']: '' };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = patching(sh.vertexShader, `ground (${kind}) vertex`)
        .after('#include <common>', VERT_PARS)
        .after('#include <project_vertex>', VERT_MAIN).src;
      sh.fragmentShader = patching(sh.fragmentShader, `ground (${kind}) fragment`)
        .after('#include <common>', FRAG_PARS)
        .after('#include <clipping_planes_fragment>', FRAG_CLIP)
        .put('#include <map_fragment>', FRAG_ALBEDO)
        .after('#include <normal_fragment_maps>', FRAG_NORMAL)
        .after('#include <lights_fragment_end>', FRAG_SHEEN).src;
      receiveBaked(sh, `ground (${kind})`);
    };
    mat.customProgramCacheKey = () => 'awhituGround-' + kind;
    return mat;
  };
  return { uniforms, land: make('land'), patch: make('patch') };
}
