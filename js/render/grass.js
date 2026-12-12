// Vegetation and ground clutter around the tyre for Tyre Roll: Awhitu.
//
//   const grass = new Grass(terrain, { radius = 40, density = 1, seed })
//   scene.add(grass.mesh)                      // a Group of 2 meshes (2 draw calls): grass.blades + grass.clutter
//   grass.update(dt, time, focus, tyre, camera?)
//        focus  {x,y,z}  the tyre, or the launch spot while aiming
//        tyre   { position, radius, width, speed, onGround } | null   (onGround may be omitted: then it is worked
//               out from position.y - radius against terrain.heightAt)
//        camera optional THREE.Camera: when it is within ~25 m of the focus the dense centre is nudged toward it
//   grass.rebuild(focus?)                      // regenerate every cell now (~5-10 ms); update() does this by itself after a jump
//   grass.clearTrail()                         // forget the flattened trail (new run)
//   grass.stamp(x, z, radius, strength = 1)    // flatten the vegetation in a disc (landing craters, lying tyre ...)
//   grass.setWind(dirX, dirZ, strength = 1)
//   grass.triangles, grass.drawCalls, grass.instances, grass.lastFill (instances re-seeded by the last update)
//   grass.fineHalf = 17                        // half size of the terrain's 0.5 m patch around the focus (see below)
//
// How it works
//   * Three nested toroidal grids of cells centred on the focus (cells 4 / 8 / 14 m, 7 x 7 each, so 12 / 24 / 42 m
//     reach). A cell owns a fixed block of instance slots; only cells that scroll in are re-seeded (deterministic per
//     world cell, at most ~190 instances per frame, nearest first), so update() costs ~1 µs while the tyre sits still
//     and < 0.1 ms while it rolls. Nothing is allocated per frame; GPU uploads are per-cell sub-ranges.
//   * Every slot is styled by terrain.sample() there: pasture = short turf + rank clumps, the odd thistle and dock,
//     dung pats, daisies, rushes near water; longGrass = tall straw-tipped seed heads, kikuyu, toetoe; scrub = gorse
//     mounds in yellow flower, mānuka, bracken, flax; mud = puddles and hoof pocks; gravel = pebbles; sealed = a few
//     chips; sand = marram, pīngao, driftwood, shells; rock = lichen and loose stones; shell bank = shell fragments;
//     dam edge = raupō.
//   * Height: the terrain draws heightAt only at the vertices of its detail patch (0.5 m lattice within ~17 m of the
//     focus, 2 m beyond; terrain/patch.js), and heightAt's micro-relief makes the drawn facets differ from heightAt
//     by up to ~12 cm in between. So every instance stores its height on BOTH lattices (heightAt at the three
//     corners of its lattice triangle, interpolated) and the shader picks by distance from the focus: roots sit on
//     the ground you see, never under or over it. opts.lattice = false plants on plain heightAt instead.
//   * Two instanced meshes (plain Mesh + InstancedBufferGeometry, two interleaved instance buffers each):
//     "blades" = a patch of 8 blades, 12 triangles; per instance blade scale, height and patch spread turn it into
//     turf, seed heads, a rush clump, flax or gorse spikes; the patch follows the slope of its lattice triangle.
//     "clutter" = a 10-triangle faceted dome: pebbles, shells, dung, puddles, lichen, bush hearts (with a
//     per-fragment flower speckle). Instances shrink to nothing toward their grid's rim, each at its own radius, so
//     the vegetation thins out instead of ending at a line; far-level patches are drawn larger and come back to life
//     size near the centre. Beyond ~40 m the terrain's own shading carries the distance.
//   * Materials are MeshLambertMaterial + onBeforeCompile: scene fog, the hemisphere and sun lights and the tyre's
//     shadow map all apply automatically. Nothing needs feeding besides update().
//   * Wind: tips sway by height^2 with gusts travelling across as a slow wave (and a light band on the tips).
//   * Tyre: blades inside the contact patch flatten, blades beside it lean away; a 256 x 256 R8 "trail map" (0.4 m
//     texels, wrapping in world space, sampled per blade in the vertex shader) remembers where the tyre has been so
//     the lane stays pressed down and paler, standing back up over ~80 s.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';
import { receiveBaked } from './bakedShadow.js';
import { GROUNDS, GROUND_LIST } from '../world/grounds.js';
import { Noise2, hashSeed } from '../world/terrain/noise.js';

// ---------------------------------------------------------------------------------------------- layout

// Grid levels at radius 40 (cell size S scales with opts.radius). N cells per side (odd). Slot grids are
// stratified (qx x qz per cell) so coverage is even. size = how much bigger the far tufts / stones are.
const LEVELS = [
  { S: 4, N: 7, blades: [6, 6], clutter: [4, 3], w: 1.0, h: 1.0, sp: 1.0, c: 1.0 },
  { S: 8, N: 7, blades: [5, 4], clutter: [3, 3], w: 1.3, h: 1.2, sp: 1.8, c: 1.9 },
  { S: 14, N: 7, blades: [4, 3], clutter: [3, 2], w: 1.7, h: 1.4, sp: 2.8, c: 3.2 },
];
const BF = 8, BU = 12;   // blades: floats / bytes per instance
const CF = 8, CU = 16;   // clutter: floats / bytes per instance
const FINE_CELL = 0.5, COARSE_CELL = 2;   // the terrain detail patch's two vertex lattices (terrain/patch.js)
const MAX_FILL_PER_FRAME = 190;   // instances re-seeded per update() while scrolling
const RANGE_POOL = 24;

const TRAIL_N = 256, TRAIL_TEXEL = 0.4, TRAIL_WORLD = TRAIL_N * TRAIL_TEXEL;
const TRAIL_RECOVER = 80;         // seconds for a fully flattened lane to stand back up
const TRAIL_TICK = 2;             // seconds between recovery passes

// ground kinds (switch keys)
const K_PASTURE = 0, K_LONG = 1, K_MUD = 2, K_GRAVEL = 3, K_SEALED = 4, K_SAND = 5, K_ROCK = 6, K_SCRUB = 7, K_SHELL = 8, K_WATER = 9;
const KIND_OF = { pasture: K_PASTURE, longGrass: K_LONG, mud: K_MUD, gravelRoad: K_GRAVEL, sealedRoad: K_SEALED, sand: K_SAND, rock: K_ROCK, scrub: K_SCRUB, shell: K_SHELL, water: K_WATER, paddy: K_WATER, ash: K_SAND };

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
// the terrain mesh's palette (js/world/terrain/mesh.js) so tufts sit on its colours
const T_PASTURE = hex(0x6c9a3c), T_LONG = hex(0xa2a85e);
const T_DRY = hex(0xa9a04e), T_HIGH = hex(0x8aa24a), T_LUSH = hex(0x4a8434);
const PEBBLES = [hex(0xb9b3a5), hex(0x8f897d), hex(0x6f6b63), hex(0xcfc9bb), hex(0xa39a88), hex(0x7d766a)];
const SHELLS = [hex(0xf4efe4), hex(0xe6dcc9), hex(0xdccbbd), hex(0xc9c2b4), hex(0xfaf7f0)];
const LICHEN = [hex(0xa9b394), hex(0xcfa040), hex(0xcfcfc2), hex(0x8f9a7c)];

// ---------------------------------------------------------------------------------------------- geometry

function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * One patch of blades. Each blade has a root offset inside the unit disc (aRoot.xy, scaled per instance by the patch
 * spread: 0 = a tight clump such as a rush or thistle, 0.3 m = a bit of turf) and a shape in "blade space": x,z in
 * units of the instance's blade scale, y = 0..1 of its height. 4 kinked two-triangle blades + 4 single triangles.
 */
function buildTuftGeometry() {
  const rnd = lcg(11);
  const pos = [], nor = [], uv = [], root = [], idx = [];
  const NB = 8, kinked = [0, 2, 4, 6];
  for (let b = 0; b < NB; b++) {
    const isK = kinked.includes(b);
    // roots: one near the middle, the rest on a jittered ring
    const ra = ((b + rnd() * 0.8) / (NB - 1)) * Math.PI * 2, rr = b === 0 ? 0.12 : 0.45 + rnd() * 0.5;
    const qx = Math.cos(ra) * rr, qz = Math.sin(ra) * rr;
    // lean outward-ish from the patch centre so clumps (spread ~ 0) fan out
    const phi = ra + (rnd() - 0.5) * 1.6;
    const ox = Math.cos(phi), oz = Math.sin(phi);
    const lean = isK ? 0.35 + rnd() * 0.35 : 0.25 + rnd() * 0.75;
    const len = isK ? 1.0 : 0.6 + rnd() * 0.34;
    const w = isK ? 0.12 : 0.1 + rnd() * 0.05;
    const tw = phi + Math.PI / 2 + (rnd() - 0.5) * 1.2;
    const tx = Math.cos(tw), tz = Math.sin(tw);
    const phase = rnd(), shade = 0.84 + rnd() * 0.3;
    const base = pos.length / 3;
    const push = (x, y, z) => {
      pos.push(x, y, z); uv.push(phase, shade); root.push(qx, qz);
      const n = Math.hypot(ox * 0.5, 1, oz * 0.5);
      nor.push((ox * 0.5) / n, 1 / n, (oz * 0.5) / n);
    };
    push(-tx * w, 0, -tz * w);
    push(tx * w, 0, tz * w);
    if (isK) {
      push(ox * lean * 0.28 - tx * w * 0.7, len * 0.55, oz * lean * 0.28 - tz * w * 0.7);
      push(ox * lean, len, oz * lean);
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    } else {
      push(ox * lean, len, oz * lean);
      idx.push(base, base + 1, base + 2);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 2));
  g.setIndex(idx);
  return g;
}

/** Faceted dome: hexagon base (y = 0, r ~ 1) up to a triangular top (y = 1). 10 triangles, flat shaded. */
function buildDomeGeometry() {
  const rnd = lcg(5);
  const pos = [], idx = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, r = 0.88 + rnd() * 0.24;
    pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
  }
  for (let k = 0; k < 3; k++) {
    const a = ((k + 0.25) / 3) * Math.PI * 2, r = 0.5 + rnd() * 0.16;
    pos.push(Math.cos(a) * r, 0.9 + rnd() * 0.1, Math.sin(a) * r);
  }
  for (let k = 0; k < 3; k++) {
    const b0 = k * 2, b1 = (k * 2 + 1) % 6, b2 = (k * 2 + 2) % 6, t0 = 6 + k, t1 = 6 + ((k + 1) % 3);
    idx.push(b0, t0, b1, b1, t0, t1, b1, t1, b2);
  }
  idx.push(6, 8, 7);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------------------------- shaders

const COMMON_PARS = /* glsl */`
  attribute vec4 iA;            // root x, y (on the 0.5 m render lattice), z, yaw
  attribute vec4 iB;            // blades: blade scale, height, patch spread, fade radius | clutter: sx, sy, sz, fade radius
  attribute vec4 iC;            // root rgb (sRGB) + blades: flex | clutter: normal x
  attribute vec4 iD;            // tip rgb (sRGB)  + blades: tip start | clutter: normal z
  attribute vec4 iE;            // blades: sway, slope x, slope z, dy | clutter: speckle rgb + amount
  uniform vec4 uGFocus;         // xyz = centre of the vegetation disc, w = time
  uniform vec4 uGTyre;          // xyz = contact point on the ground, w = flatten radius (0 = tyre off the ground)
  uniform vec4 uGWind;          // xy = direction (xz), z = strength
  uniform vec4 uGLod;           // x, y = fade radii above which an instance belongs to level 1 / level 2; z, w = 1/size of those levels
  uniform vec4 uGFine;          // xy = xz centre of the terrain's fine (0.5 m) patch, z = its half size, w = blend width
  uniform sampler2D uGTrail;    // flattened-trail map, wraps every uGTrailInv^-1 metres
  uniform float uGTrailInv;
  varying vec3 vGCol;
  float gCoarse(vec2 p) {       // 0 inside the fine patch (use the 0.5 m lattice height), 1 outside (2 m lattice)
    vec2 d = abs(p - uGFine.xy);
    return smoothstep(uGFine.z - uGFine.w, uGFine.z, max(d.x, d.y));
  }
`;

const BLADES_VERTEX = /* glsl */`
  float gCs = cos(iA.w), gSn = sin(iA.w);
  vec2 gOff = aRoot * iB.z;
  gOff = vec2(gCs * gOff.x - gSn * gOff.y, gSn * gOff.x + gCs * gOff.y);
  vec2 gSlope = (iE.yz - 0.5) * 3.2;
  vec3 gRoot = vec3(iA.x + gOff.x, iA.y + dot(gSlope, gOff) + (iE.w - 0.5) * 0.6 * gCoarse(iA.xz), iA.z + gOff.y);
  float gDist = distance(iA.xz, uGFocus.xz);
  float gVis = clamp((iB.w - gDist) / (iB.w * 0.28 + 0.6), 0.0, 1.0);
  // far-level patches are drawn bigger; close to the centre bring them back to life size
  float gL1 = step(uGLod.x, iB.w), gL2 = step(uGLod.y, iB.w);
  float gNear = gL1 * (1.0 - smoothstep(0.4, 1.0, gDist / mix(uGLod.x, uGLod.y, gL2)));
  float gShr = 1.0 - gNear * (1.0 - mix(uGLod.z, uGLod.w, gL2));
  float gH = position.y;
  float gTrail = texture2D(uGTrail, gRoot.xz * uGTrailInv).r;
  vec2 gTd = gRoot.xz - uGTyre.xz;
  float gTl = length(gTd);
  float gOn = step(0.001, uGTyre.w);
  float gPress = (1.0 - smoothstep(uGTyre.w * 0.6, uGTyre.w * 1.25, gTl)) * gOn;
  float gFlat = clamp(max(gTrail, gPress), 0.0, 1.0) * iC.w;
  vec3 gP = position;
  gP.xz *= iB.x * gShr * (1.0 + 0.5 * gFlat * min(1.0, iB.y / max(iB.x, 0.01) * 0.5));
  gP.y *= iB.y * mix(1.0, gShr, 0.6) * (1.0 - 0.85 * gFlat);
  gP = vec3(gCs * gP.x - gSn * gP.z, gP.y, gSn * gP.x + gCs * gP.z);
  // wind: a slow gust front travelling down-wind plus each blade's own flutter
  float gPh = uv.x * 6.2832 + iA.x * 1.3 + iA.z * 1.7;
  float gGust = 0.5 + 0.5 * sin(dot(gRoot.xz, uGWind.xy) * 0.085 - uGFocus.w * 1.15);
  gGust *= 0.55 + 0.45 * sin(dot(gRoot.xz, vec2(-uGWind.y, uGWind.x)) * 0.047 + uGFocus.w * 0.31);
  float gSw = iE.x * 1.2 * iB.y * gH * gH * (1.0 - gFlat) * uGWind.z;
  float gW = sin(uGFocus.w * 2.6 + gPh) * 0.06 + gGust * 0.3 + 0.04;
  gP.xz += uGWind.xy * (gSw * gW) + vec2(-uGWind.y, uGWind.x) * (gSw * 0.05 * sin(uGFocus.w * 1.9 + gPh * 1.31));
  gP.y -= gSw * gW * gW * 0.9;
  // bow wave: stalks beside the tyre lean away from it
  float gPush = (1.0 - smoothstep(uGTyre.w * 0.9, uGTyre.w * 2.2 + 0.2, gTl)) * gOn * iC.w * (1.0 - gPress);
  gP.xz += (gTd / max(gTl, 0.05)) * (gPush * gH * iB.y * 0.6);
  gP.y *= 1.0 - 0.3 * gPush;
  vec3 gPos = gRoot + gP * gVis;
  vec3 gCol = mix(iC.rgb, iD.rgb, smoothstep(iD.w - 0.3, iD.w + 0.08, gH));
  gCol *= gCol;                                         // ~sRGB -> linear
  gCol *= uv.y * mix(mix(0.62, 1.0, smoothstep(0.0, 0.5, gH)), 1.0, gFlat);
  gCol *= 1.0 + 0.22 * gGust * gH * iE.x * (1.0 - gFlat);
  gCol = mix(gCol, mix(gCol, vec3(dot(gCol, vec3(0.3, 0.6, 0.1))), 0.2) * 1.12, gFlat);
  vGCol = gCol;
  vec3 objectNormal = normalize(vec3(gCs * normal.x - gSn * normal.z, normal.y + 0.8 * gFlat, gSn * normal.x + gCs * normal.z));
`;

const CLUTTER_VERTEX = /* glsl */`
  vec3 gRoot = iA.xyz;
  gRoot.y += (iF.x - 0.5) * 0.6 * gCoarse(iA.xz);
  float gVis = clamp((iB.w - distance(gRoot.xz, uGFocus.xz)) / (iB.w * 0.28 + 0.6), 0.0, 1.0);
  float gTrail = texture2D(uGTrail, gRoot.xz * uGTrailInv).r;
  float gFlex = smoothstep(0.3, 0.7, iB.y);             // only bush-sized things squash
  vec2 gTd = gRoot.xz - uGTyre.xz;
  float gPress = (1.0 - smoothstep(uGTyre.w * 0.6, uGTyre.w * 1.3 + 0.3, length(gTd))) * step(0.001, uGTyre.w);
  float gFlat = clamp(max(gTrail, gPress), 0.0, 1.0) * gFlex;
  vec3 gP = position * iB.xyz;
  gP.y *= 1.0 - 0.62 * gFlat;
  float gCs = cos(iA.w), gSn = sin(iA.w);
  gP = vec3(gCs * gP.x - gSn * gP.z, gP.y, gSn * gP.x + gCs * gP.z);
  vec2 gNxz = vec2(iC.w, iD.w) * 2.0 - 1.0;
  vec3 gN = vec3(gNxz.x, sqrt(max(0.05, 1.0 - dot(gNxz, gNxz))), gNxz.y);
  vec3 gT = normalize(vec3(gN.y, -gN.x, 0.0));
  vec3 gBt = cross(gT, gN);
  vec3 gPos = gRoot + (gT * gP.x + gN * gP.y + gBt * gP.z) * gVis;
  vec3 gCol = mix(iC.rgb, iD.rgb, position.y);
  gCol *= gCol;
  gCol = mix(gCol, gCol * 0.6, gFlat);
  vGCol = gCol;
  vGLocal = position * iB.xyz * 16.0 + iA.w;
  vGSpeck = vec4(iE.rgb * iE.rgb, iE.w * (1.0 - 0.6 * gFlat));
  vec3 objectNormal = gN;
`;

function patchMaterial(material, uniforms, vertexPars, vertexBody, fragmentPars, fragmentColour, key) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = patching(shader.vertexShader, `${key} vertex`)
      .after('#include <common>', COMMON_PARS + vertexPars)
      .put('#include <beginnormal_vertex>', vertexBody)
      .put('#include <begin_vertex>', 'vec3 transformed = gPos;').src;
    shader.fragmentShader = patching(shader.fragmentShader, `${key} fragment`)
      .after('#include <common>', 'varying vec3 vGCol;\n' + fragmentPars)
      .put('vec4 diffuseColor = vec4( diffuse, opacity );', fragmentColour).src;
    if (!material.flatShading) {
      // blades are lit as if they all faced up-and-out; never flip the normal for back faces
      shader.fragmentShader = patching(shader.fragmentShader, `${key} fragment normal`).put('#include <normal_fragment_begin>',
        'vec3 normal = normalize( vNormal );\nvec3 nonPerturbedNormal = normal;').src;
    }
    receiveBaked(shader, key);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// ---------------------------------------------------------------------------------------------- Grass

export class Grass {
  constructor(terrain, opts = {}) {
    this.terrain = terrain;
    // the tufts' colours: Awhitu's greens, or another place's own ground colours (its look.palette slots 0 and 1),
    // without Awhitu's high-country and wet-flat greens mixed in (review 12: green tufts on Kumano's gold stubble)
    const pal = terrain.look && terrain.look.palette;
    this.tuftBase = pal && pal[0] != null
      ? { pasture: hex(pal[0]), long: hex(pal[1] ?? pal[0]), tints: false }
      : { pasture: T_PASTURE, long: T_LONG, tints: true };
    this.radius = opts.radius ?? 40;
    this.density = opts.density ?? 1;
    this.seed = (opts.seed ?? ((terrain.seed ?? 1) ^ 0x51f15e)) >>> 0;
    // Half size (m) of the square around the focus where the terrain renders its 0.5 m lattice (terrain/patch.js keeps
    // 14-22 m). Inside it instances sit on that lattice, outside on the 2 m one. 0 = always the 2 m lattice.
    this.fineHalf = opts.fineHalf ?? 17;
    this._lattice = opts.lattice ?? (typeof terrain.setFocus === 'function');   // false: plain heightAt everywhere
    const rs = this.radius / 40, ds = Math.sqrt(this.density);
    const dim = (q) => Math.max(1, Math.round(q * ds));

    // levels and slot bookkeeping
    this.levels = [];
    let nb = 0, nc = 0;
    for (const L of LEVELS) {
      const cells = L.N * L.N;
      const bq = [dim(L.blades[0]), dim(L.blades[1])], cq = [dim(L.clutter[0]), dim(L.clutter[1])];
      const lv = {
        S: L.S * rs, N: L.N, half: (L.N - 1) >> 1, w: L.w, h: L.h, sp: L.sp, c: L.c,
        bqx: bq[0], bqz: bq[1], bn: bq[0] * bq[1], cqx: cq[0], cqz: cq[1], cn: cq[0] * cq[1],
        bBase: nb, cBase: nc,
        ci: new Int32Array(cells).fill(0x7fffffff), cj: new Int32Array(cells).fill(0x7fffffff),
        fade: 0, c0x: 0x7fffffff, c0z: 0x7fffffff,
      };
      lv.fade = Math.min(this.radius, lv.half * lv.S * 0.94);
      nb += cells * lv.bn; nc += cells * lv.cn;
      this.levels.push(lv);
    }
    this.levels[this.levels.length - 1].fade = this.radius;
    this.bladeCount = nb; this.clutterCount = nc;

    // instance data
    this._bf = new Float32Array(nb * BF); this._bu = new Uint8Array(nb * BU);
    this._cf = new Float32Array(nc * CF); this._cu = new Uint8Array(nc * CU);
    const mk = (array, stride) => {
      const buffer = new THREE.InstancedInterleavedBuffer(array, stride, 1);
      buffer.setUsage(THREE.DynamicDrawUsage);
      const st = { buffer, n: 0, full: false, pool: Array.from({ length: RANGE_POOL }, () => ({ start: 0, count: 0 })) };
      buffer.onUploadCallback = () => { st.n = 0; st.full = false; };
      return st;
    };
    this._sbf = mk(this._bf, BF); this._sbu = mk(this._bu, BU);
    this._scf = mk(this._cf, CF); this._scu = mk(this._cu, CU);

    const bg = buildTuftGeometry();
    bg.setAttribute('iA', new THREE.InterleavedBufferAttribute(this._sbf.buffer, 4, 0));
    bg.setAttribute('iB', new THREE.InterleavedBufferAttribute(this._sbf.buffer, 4, 4));
    bg.setAttribute('iC', new THREE.InterleavedBufferAttribute(this._sbu.buffer, 4, 0, true));
    bg.setAttribute('iD', new THREE.InterleavedBufferAttribute(this._sbu.buffer, 4, 4, true));
    bg.setAttribute('iE', new THREE.InterleavedBufferAttribute(this._sbu.buffer, 4, 8, true));
    bg.instanceCount = nb;
    const cg = buildDomeGeometry();
    cg.setAttribute('iA', new THREE.InterleavedBufferAttribute(this._scf.buffer, 4, 0));
    cg.setAttribute('iB', new THREE.InterleavedBufferAttribute(this._scf.buffer, 4, 4));
    cg.setAttribute('iC', new THREE.InterleavedBufferAttribute(this._scu.buffer, 4, 0, true));
    cg.setAttribute('iD', new THREE.InterleavedBufferAttribute(this._scu.buffer, 4, 4, true));
    cg.setAttribute('iE', new THREE.InterleavedBufferAttribute(this._scu.buffer, 4, 8, true));
    cg.setAttribute('iF', new THREE.InterleavedBufferAttribute(this._scu.buffer, 4, 12, true));
    cg.instanceCount = nc;
    this._sphere = new THREE.Sphere(new THREE.Vector3(), this.radius + 30);
    bg.boundingSphere = this._sphere; cg.boundingSphere = this._sphere;
    this.bladeTriangles = bg.index.count / 3; this.clutterTriangles = cg.index.count / 3;

    // trail map
    this._trail = new Uint8Array(TRAIL_N * TRAIL_N);
    this.trailTexture = new THREE.DataTexture(this._trail, TRAIL_N, TRAIL_N, THREE.RedFormat, THREE.UnsignedByteType);
    this.trailTexture.wrapS = this.trailTexture.wrapT = THREE.RepeatWrapping;
    this.trailTexture.magFilter = this.trailTexture.minFilter = THREE.LinearFilter;
    this.trailTexture.generateMipmaps = false;
    this.trailTexture.needsUpdate = true;
    this._trailOx = 0x7fffffff; this._trailOz = 0x7fffffff;
    this._trailAny = false; this._trailTick = 0;
    this._lastStampX = NaN; this._lastStampZ = NaN;

    this.uniforms = {
      uGFocus: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGTyre: { value: new THREE.Vector4(0, 0, 0, 0) },
      uGWind: { value: new THREE.Vector4(0.8, 0.6, 1, 0) },
      uGFine: { value: new THREE.Vector4(0, 0, this.fineHalf, 3) },
      uGLod: { value: new THREE.Vector4((this.levels[0].fade + this.levels[1].fade * 0.62) / 2, (this.levels[1].fade + this.levels[2].fade * 0.62) / 2, 1 / this.levels[1].w, 1 / this.levels[2].w) },
      uGTrail: { value: this.trailTexture },
      uGTrailInv: { value: 1 / TRAIL_WORLD },
    };

    this.bladeMaterial = patchMaterial(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), this.uniforms,
      'attribute vec2 aRoot;\n', BLADES_VERTEX, '', 'vec4 diffuseColor = vec4( vGCol, 1.0 );', 'tyreroll-grass-blades');
    this.clutterMaterial = patchMaterial(
      new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
      this.uniforms,
      'attribute vec4 iF;\nvarying vec3 vGLocal;\nvarying vec4 vGSpeck;\n', CLUTTER_VERTEX,
      'varying vec3 vGLocal;\nvarying vec4 vGSpeck;\n',
      `float gHash = fract(sin(dot(floor(vGLocal), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
       vec4 diffuseColor = vec4( mix(vGCol, vGSpeck.rgb, step(1.0 - vGSpeck.a, gHash)), 1.0 );`,
      'tyreroll-grass-clutter');

    this.blades = new THREE.Mesh(bg, this.bladeMaterial);
    this.blades.name = 'grassBlades';
    this.clutter = new THREE.Mesh(cg, this.clutterMaterial);
    this.clutter.name = 'groundClutter';
    this.blades.receiveShadow = this.clutter.receiveShadow = true;
    this.blades.matrixAutoUpdate = this.clutter.matrixAutoUpdate = false;
    this.mesh = new THREE.Group();
    this.mesh.name = 'vegetation';
    this.mesh.add(this.blades, this.clutter);

    this.instances = nb + nc;
    this.triangles = nb * this.bladeTriangles + nc * this.clutterTriangles;
    this.drawCalls = 2;

    // scratch
    this._noise = new Noise2(hashSeed(terrain.seed ?? 0, 501)); // same field the terrain mesh shades with
    this._kind = new Uint8Array(GROUND_LIST.length);
    this._rgb = GROUND_LIST.map((g) => hex(g.color));
    GROUND_LIST.forEach((g, i) => { this._kind[i] = KIND_OF[g.id] ?? K_PASTURE; });
    this._smp = { h: 0, nx: 0, ny: 1, nz: 0, ground: GROUNDS.pasture, waterY: -Infinity };
    this._c = [0, 0, 0];
    this._s = 1;
    this._lh = 0; this._lgx = 0; this._lgz = 0;
    this._cx = NaN; this._cz = NaN;
    this._dirty = true;
    this.lastFill = 0;      // instances re-seeded by the last update()
  }

  setWind(dirX, dirZ, strength = 1) {
    const l = Math.hypot(dirX, dirZ) || 1;
    this.uniforms.uGWind.value.set(dirX / l, dirZ / l, strength, 0);
  }

  /** Per frame. Cheap; allocates nothing. */
  update(dt, time, focus, tyre, camera) {
    if (!focus) return;
    let cx = focus.x, cz = focus.z;
    if (camera && camera.position) {
      // when the camera is close (aim, chase) lean the dense centre toward it so its foreground is covered
      const dx = camera.position.x - cx, dz = camera.position.z - cz, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 25) { const k = Math.min(d * 0.5, 4.5) / d; cx += dx * k; cz += dz * k; }
    }
    const jumped = !(Math.abs(cx - this._cx) < 20 && Math.abs(cz - this._cz) < 20);
    this._cx = cx; this._cz = cz;
    const u = this.uniforms;
    u.uGFocus.value.set(cx, focus.y ?? 0, cz, time);
    u.uGFine.value.set(focus.x, focus.z, this.fineHalf, 3);
    this._sphere.center.set(cx, focus.y ?? this.terrain.heightAt(cx, cz), cz);

    // trail map: scroll, press, recover
    this._scrollTrail(cx, cz);
    let press = 0, tx = 0, ty = 0, tz = 0;
    if (tyre && tyre.position) {
      tx = tyre.position.x; tz = tyre.position.z;
      ty = this.terrain.heightAt(tx, tz);
      const r = tyre.radius ?? 0.3, w = tyre.width ?? 0.2;
      const on = tyre.onGround ?? (tyre.position.y - r - ty < 0.06);
      if (on) {
        press = Math.max(0.16, w * 0.5) + 0.14;
        this._pressTrail(tx, tz, press);
      } else {
        this._lastStampX = NaN;
      }
    } else {
      this._lastStampX = NaN;
    }
    u.uGTyre.value.set(tx, ty, tz, press);
    if (this._trailAny) {
      this._trailTick += dt;
      if (this._trailTick >= TRAIL_TICK) { this._recoverTrail(Math.ceil((255 * this._trailTick) / TRAIL_RECOVER)); this._trailTick = 0; }
    }

    // cells
    if (jumped) { this._fillDirty(cx, cz, Infinity); return; }
    this.lastFill = 0;
    if (!this._dirty) {
      // nothing pending: only look again when a window origin has moved
      let moved = false;
      for (let l = 0; l < this.levels.length; l++) {
        const lv = this.levels[l];
        if (Math.floor(cx / lv.S) !== lv.c0x || Math.floor(cz / lv.S) !== lv.c0z) { moved = true; break; }
      }
      if (!moved) return;
    }
    this._fillDirty(cx, cz, MAX_FILL_PER_FRAME);
  }

  /** Regenerate everything around `focus` now (or around the last focus). */
  rebuild(focus) {
    if (focus) { this._cx = focus.x; this._cz = focus.z; this.uniforms.uGFocus.value.set(focus.x, focus.y ?? 0, focus.z, this.uniforms.uGFocus.value.w); }
    if (!(this._cx === this._cx)) return;
    for (const lv of this.levels) { lv.ci.fill(0x7fffffff); lv.cj.fill(0x7fffffff); }
    this._scrollTrail(this._cx, this._cz);
    this._fillDirty(this._cx, this._cz, Infinity);
  }

  clearTrail() {
    this._trail.fill(0);
    this._trailAny = false;
    this._lastStampX = NaN;
    this.trailTexture.needsUpdate = true;
  }

  /** Flatten vegetation in a disc (world metres). */
  stamp(x, z, radius, strength = 1) {
    const N = TRAIL_N, t = this._trail, inv = 1 / TRAIL_TEXEL;
    const fx = x * inv - 0.5, fz = z * inv - 0.5, rr = radius * inv, r1 = rr + 1.2;
    const i0 = Math.floor(fx - r1), i1 = Math.ceil(fx + r1), j0 = Math.floor(fz - r1), j1 = Math.ceil(fz + r1);
    const peak = 255 * (strength > 1 ? 1 : strength);
    for (let j = j0; j <= j1; j++) {
      const row = (j & (N - 1)) * N, dz = j - fz;
      for (let i = i0; i <= i1; i++) {
        const dx = i - fx, d = Math.sqrt(dx * dx + dz * dz);
        let v = (r1 - d) / 1.2;
        if (v <= 0) continue;
        v = (v > 1 ? 1 : v) * peak;
        const k = row + (i & (N - 1));
        if (v > t[k]) t[k] = v;
      }
    }
    this._trailAny = true;
    this.trailTexture.needsUpdate = true;
  }

  dispose() {
    this.blades.geometry.dispose(); this.clutter.geometry.dispose();
    this.bladeMaterial.dispose(); this.clutterMaterial.dispose();
    this.trailTexture.dispose();
  }

  // ------------------------------------------------------------------------------------------ trail internals

  _pressTrail(x, z, r) {
    const lx = this._lastStampX, lz = this._lastStampZ;
    if (lx === lx) {
      const dx = x - lx, dz = z - lz, d = Math.hypot(dx, dz);
      if (d < 0.18) return;
      if (d < 6) {
        // fill the gap since the last frame (capped: 16 discs)
        let n = Math.ceil(d / 0.3); if (n > 16) n = 16;
        for (let k = 1; k < n; k++) this.stamp(lx + (dx * k) / n, lz + (dz * k) / n, r, 1);
      }
    }
    this.stamp(x, z, r, 1);
    this._lastStampX = x; this._lastStampZ = z;
  }

  _scrollTrail(cx, cz) {
    const N = TRAIL_N, half = N >> 1, t = this._trail;
    const ox = Math.floor(cx / TRAIL_TEXEL) - half, oz = Math.floor(cz / TRAIL_TEXEL) - half;
    const px = this._trailOx, pz = this._trailOz;
    if (ox === px && oz === pz) return;
    this._trailOx = ox; this._trailOz = oz;
    if (!this._trailAny) return;
    const dx = ox - px, dz = oz - pz;
    if (Math.abs(dx) >= N || Math.abs(dz) >= N) { this.clearTrail(); return; }
    // columns / rows that just wrapped in still hold what was on the far side: wipe them
    if (dx !== 0) {
      const a0 = dx > 0 ? px + N : ox, a1 = dx > 0 ? ox + N : px;
      for (let a = a0; a < a1; a++) { const c = a & (N - 1); for (let k = c; k < N * N; k += N) t[k] = 0; }
    }
    if (dz !== 0) {
      const b0 = dz > 0 ? pz + N : oz, b1 = dz > 0 ? oz + N : pz;
      for (let b = b0; b < b1; b++) { const r = (b & (N - 1)) * N; t.fill(0, r, r + N); }
    }
    this.trailTexture.needsUpdate = true;
  }

  _recoverTrail(step) {
    const t = this._trail;
    let any = false;
    for (let k = 0, n = t.length; k < n; k++) {
      const v = t[k];
      if (v !== 0) { t[k] = v > step ? v - step : 0; any = true; }
    }
    this._trailAny = any;
    this.trailTexture.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------------------ cell internals

  _markRange(st, start, count) {
    const buf = st.buffer;
    buf.version++;
    if (st.full) return;
    if (st.n >= RANGE_POOL) { buf.updateRanges.length = 0; st.full = true; return; }
    const r = st.pool[st.n++];
    r.start = start; r.count = count;
    buf.updateRanges.push(r);
  }

  /** Re-seed stale cells nearest-first until `budget` instances have been written. */
  _fillDirty(cx, cz, budget) {
    const levels = this.levels;
    let done = 0;
    for (let l = 0; l < levels.length; l++) {
      const lv = levels[l];
      lv.c0x = Math.floor(cx / lv.S); lv.c0z = Math.floor(cz / lv.S);
    }
    for (;;) {
      let bl = -1, bs = 0, bci = 0, bcj = 0, bd = Infinity;
      for (let l = 0; l < levels.length; l++) {
        const lv = levels[l], N = lv.N, S = lv.S, x0 = lv.c0x - lv.half, z0 = lv.c0z - lv.half;
        for (let b = 0; b < N; b++) {
          const cj = z0 + ((((b - z0) % N) + N) % N);
          const dz = (cj + 0.5) * S - cz;
          for (let a = 0; a < N; a++) {
            const slot = b * N + a;
            const ci = x0 + ((((a - x0) % N) + N) % N);
            if (lv.ci[slot] === ci && lv.cj[slot] === cj) continue;
            const dx = (ci + 0.5) * S - cx, d = dx * dx + dz * dz;
            if (d < bd) { bd = d; bl = l; bs = slot; bci = ci; bcj = cj; }
          }
        }
      }
      if (bl < 0) { this._dirty = false; break; }
      const lv = levels[bl];
      this._fillCell(bl, bs, bci, bcj);
      lv.ci[bs] = bci; lv.cj[bs] = bcj;
      done += lv.bn + lv.cn;
      if (done >= budget) { this._dirty = true; break; }
    }
    this.lastFill = done;
  }

  _rnd() {
    const a = (this._s = (this._s + 0x6d2b79f5) >>> 0);
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Height (this._lh) and gradient (this._lgx, this._lgz) of the rendered ground at (x, z): terrain.heightAt at the
   * vertices of a `cell`-metre lattice, each cell split along its (i,j)-(i+1,j+1) diagonal — exactly how
   * terrain/patch.js builds the detail patch (and Terrain.renderHeightAt reads it back).
   */
  _plant(x, z, cell) {
    const t = this.terrain;
    const fx = (x + 1024) / cell, fz = (z + 1024) / cell, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const x0 = i * cell - 1024, z0 = j * cell - 1024;
    const y00 = t.heightAt(x0, z0), y11 = t.heightAt(x0 + cell, z0 + cell);
    if (u >= v) {
      const y10 = t.heightAt(x0 + cell, z0);
      this._lh = y00 + (y10 - y00) * u + (y11 - y10) * v; this._lgx = (y10 - y00) / cell; this._lgz = (y11 - y10) / cell;
    } else {
      const y01 = t.heightAt(x0, z0 + cell);
      this._lh = y00 + (y11 - y01) * u + (y01 - y00) * v; this._lgx = (y11 - y01) / cell; this._lgz = (y01 - y00) / cell;
    }
  }

  /** Terrain-matched grass colour (sRGB 0..1) into this._c — follows vertexTint() in terrain/surface.js. */
  _tint(x, z, y, ny, base) {
    const c = this._c, t = this.terrain;
    let r = base[0], g = base[1], b = base[2];
    const pk = t.paddockAt ? t.paddockAt(x, z) : -1;
    if (pk >= 0) {
      const t1 = (((pk * 2654435761) >>> 0) % 1000) / 500 - 1;
      const t2 = (((pk * 40503 + 17) >>> 0) % 1000) / 500 - 1;
      const k = 1 + 0.06 * t1;
      r *= k * (1 + 0.035 * t2); g *= k; b *= k * (1 - 0.045 * t2);
    }
    const steep = this.tuftBase.tints ? 1 - ny : 0;
    if (steep > 0.05) { let m = (steep - 0.05) / 0.2; m = m > 1 ? 1 : m; m = m * m * (3 - 2 * m) * 0.35; r += (T_DRY[0] - r) * m; g += (T_DRY[1] - g) * m; b += (T_DRY[2] - b) * m; }
    if (y > 120 && this.tuftBase.tints) { let m = (y - 120) / 70; m = m > 1 ? 1 : m; m = m * m * (3 - 2 * m) * 0.3; r += (T_HIGH[0] - r) * m; g += (T_HIGH[1] - g) * m; b += (T_HIGH[2] - b) * m; }
    if (y < 6 && this.tuftBase.tints) { let m = (6 - y) / 4; m = m > 1 ? 1 : m; m = m * m * (3 - 2 * m) * 0.3; r += (T_LUSH[0] - r) * m; g += (T_LUSH[1] - g) * m; b += (T_LUSH[2] - b) * m; }
    const n = this._noise;
    const v = 1 + 0.06 * n.noise(x / 70, z / 70) + 0.04 * n.noise(x / 26, z / 26);
    c[0] = r * v; c[1] = g * v; c[2] = b * v;
    return c;
  }

  _fillCell(l, slot, ci, cj) {
    const lv = this.levels[l], S = lv.S, terrain = this.terrain, smp = this._smp, kind = this._kind, noise = this._noise;
    const lattice = this._lattice;
    const x0 = ci * S, z0 = cj * S;
    this._s = ((Math.imul(ci, 73856093) ^ Math.imul(cj, 19349663) ^ Math.imul(l + 1, 83492791) ^ this.seed) >>> 0) || 1;
    // is there water or mud close by? (rushes, reeds)
    const mx = x0 + S * 0.5, mz = z0 + S * 0.5, wr = S * 0.5 + 3;
    let wet = 0;
    for (let q = 0; q < 5; q++) {
      const g = terrain.groundAt(mx + (q === 1 ? wr : q === 2 ? -wr : 0), mz + (q === 3 ? wr : q === 4 ? -wr : 0));
      if (g.isWater || g === GROUNDS.mud) wet++;
    }
    const W = lv.w, H = lv.h, SP = lv.sp, CS = lv.c, fadeR = lv.fade;

    // ---- blades
    {
      const f = this._bf, u = this._bu, n = lv.bn, qx = lv.bqx, qz = lv.bqz;
      const base = lv.bBase + slot * n;
      for (let k = 0; k < n; k++) {
        const x = x0 + (((k % qx) + this._rnd()) / qx) * S, z = z0 + ((((k / qx) | 0) + this._rnd()) / qz) * S;
        const r1 = this._rnd(), r2 = this._rnd(), r3 = this._rnd(), r4 = this._rnd();
        terrain.sample(x, z, smp);
        let y = smp.h, water = false;
        let sx = 0, sy = 0, sp = 0, sway = 0.4, flex = 1, tip = 0.7;
        let cr = 0, cg = 0, cb = 0, tr = 0, tg = 0, tb = 0;
        switch (kind[smp.ground.index]) {
          case K_PASTURE: {
            const c = this._tint(x, z, y, smp.ny, this.tuftBase.pasture), pr = c[0], pg = c[1], pb = c[2];
            const rank = noise.noise(x / 6.3 + 31, z / 6.3 - 7);
            if (wet > 0 && r1 < 0.07 * wet) {            // rushes at the wet edge
              sx = 0.08 + 0.04 * r2; sy = (0.55 + 0.4 * r3) * H; sp = 0.07 * SP; sway = 0.45; flex = 0.8; tip = 0.82;
              cr = 0.17; cg = 0.28; cb = 0.13; tr = 0.42; tg = 0.42; tb = 0.2;
            } else if (r1 < 0.004) {                      // Scotch thistle
              sx = 0.16 + 0.08 * r2; sy = 0.3 + 0.25 * r3; sp = 0.03; sway = 0.2; flex = 0.6; tip = 0.9;
              cr = 0.36; cg = 0.48; cb = 0.33; tr = 0.6; tg = 0.42; tb = 0.62;
            } else if (r1 < 0.008) {                      // dock: broad leaves, rusty seed stalk
              sx = 0.16 + 0.08 * r2; sy = 0.25 + 0.2 * r3; sp = 0.04; sway = 0.3; flex = 0.8; tip = 0.8;
              cr = 0.2; cg = 0.38; cb = 0.14; tr = 0.46; tg = 0.3; tb = 0.15;
            } else if (r1 < 0.05 + 0.12 * (rank > 0.25 ? rank : 0)) { // rank clump (round old dung): darker, taller
              sx = (0.11 + 0.05 * r2) * W; sy = (0.24 + 0.2 * r3) * H; sp = 0.15 * SP; sway = 0.7; tip = 0.6;
              cr = pr * 0.6; cg = pg * 0.8; cb = pb * 0.58; tr = pr * 0.92; tg = pg * 1.08; tb = pb * 0.8;
            } else {                                      // grazed turf
              const v = 0.94 + 0.14 * r4;
              sx = (0.09 + 0.05 * r2) * W; sy = (0.1 + 0.08 * r3 + 0.05 * (rank > 0 ? rank : 0)) * H; sp = (0.26 + 0.12 * r4) * SP; sway = 0.35; tip = 0.62;
              cr = pr * 0.86 * v; cg = pg * 0.92 * v; cb = pb * 0.8 * v; tr = pr * 1.2 * v; tg = pg * 1.16 * v; tb = pb * 0.86 * v;
            }
            break;
          }
          case K_LONG: {
            const c = this._tint(x, z, y, smp.ny, this.tuftBase.long), pr = c[0], pg = c[1], pb = c[2];
            if (wet > 0 && r1 < 0.08 * wet) {
              sx = 0.09 + 0.04 * r2; sy = (0.7 + 0.4 * r3) * H; sp = 0.08 * SP; sway = 0.5; flex = 0.8; tip = 0.82;
              cr = 0.17; cg = 0.28; cb = 0.13; tr = 0.42; tg = 0.42; tb = 0.2;
            } else if (r1 < 0.016) {                      // toetoe plume
              sx = 0.4 + 0.2 * r2; sy = 1.5 + 0.6 * r3; sp = 0.1; sway = 1; flex = 0.7; tip = 0.66;
              cr = pr * 0.6; cg = pg * 0.72; cb = pb * 0.55; tr = 0.93; tg = 0.89; tb = 0.72;
            } else if (r1 < 0.13) {                       // kikuyu mat: lower, greener
              sx = (0.16 + 0.06 * r2) * W; sy = (0.24 + 0.16 * r3) * H; sp = (0.26 + 0.1 * r4) * SP; sway = 0.6; tip = 0.6;
              cr = pr * 0.5; cg = pg * 0.74; cb = pb * 0.45; tr = pr * 0.8; tg = pg * 1.02; tb = pb * 0.66;
            } else {                                      // rank seed-headed grass
              const v = 0.92 + 0.16 * r4;
              sx = (0.15 + 0.07 * r2) * W; sy = (0.5 + 0.42 * r3) * H; sp = (0.22 + 0.12 * r4) * SP; sway = 1; tip = 0.5;
              cr = pr * 0.82 * v; cg = pg * 0.9 * v; cb = pb * 0.62 * v; tr = 0.95 * v; tg = 0.88 * v; tb = 0.52 * v;
            }
            break;
          }
          case K_SCRUB: {
            if (r1 < 0.3) {                               // gorse: a mound of spikes, yellow with flower
              sx = 0.3 + 0.2 * r2; sy = 0.75 + 0.55 * r3; sp = 0.4 + 0.2 * r4; sway = 0.15; flex = 0.5; tip = 0.84;
              cr = 0.12; cg = 0.2; cb = 0.08; tr = 0.9; tg = 0.76; tb = 0.1;
            } else if (r1 < 0.42) {                       // mānuka: tall, wiry, grey-green, a dusting of white flower
              sx = 0.2 + 0.1 * r2; sy = 1.3 + 0.7 * r3; sp = 0.2; sway = 0.3; flex = 0.4; tip = 0.9;
              cr = 0.14; cg = 0.2; cb = 0.11; tr = 0.42; tg = 0.5; tb = 0.36;
            } else if (r1 < 0.58) {                       // bracken
              sx = 0.4 + 0.2 * r2; sy = 0.45 + 0.3 * r3; sp = 0.15; sway = 0.5; flex = 0.8; tip = 0.5;
              cr = 0.19; cg = 0.31; cb = 0.12;
              if (r3 < 0.3) { tr = 0.52; tg = 0.36; tb = 0.17; } else { tr = 0.42; tg = 0.52; tb = 0.2; }
            } else if (r1 < 0.64) {                       // harakeke (flax)
              sx = 0.38 + 0.18 * r2; sy = 1.2 + 0.6 * r3; sp = 0.08; sway = 0.25; flex = 0.35; tip = 0.6;
              cr = 0.15; cg = 0.26; cb = 0.12; tr = 0.34; tg = 0.46; tb = 0.2;
            } else {                                      // rank grass between the bushes
              sx = (0.16 + 0.06 * r2) * W; sy = (0.35 + 0.35 * r3) * H; sp = 0.28 * SP; sway = 0.8; tip = 0.6;
              cr = 0.2; cg = 0.3; cb = 0.13; tr = 0.55; tg = 0.6; tb = 0.3;
            }
            break;
          }
          case K_MUD: {
            if (r1 < (y < 1.5 ? 0.03 : 0.07)) {           // a few weeds / glasswort
              sx = 0.09 * W; sy = (0.1 + 0.1 * r3) * H; sp = 0.12 * SP; sway = 0.3; tip = 0.6;
              if (y < 1.5) { cr = 0.3; cg = 0.36; cb = 0.2; tr = 0.55; tg = 0.4; tb = 0.3; } else { cr = 0.26; cg = 0.36; cb = 0.16; tr = 0.42; tg = 0.55; tb = 0.25; }
            }
            break;
          }
          case K_GRAVEL: {
            if (r1 < 0.06) {
              sx = 0.08 * W; sy = (0.08 + 0.08 * r3) * H; sp = 0.14 * SP; sway = 0.3; tip = 0.6;
              cr = 0.3; cg = 0.42; cb = 0.2; tr = 0.5; tg = 0.62; tb = 0.3;
            }
            break;
          }
          case K_SAND: {
            if (y > 1.5) {
              if (r1 < 0.13) {                            // marram
                sx = (0.1 + 0.05 * r2) * W; sy = (0.42 + 0.34 * r3) * H; sp = 0.14 * SP; sway = 1; tip = 0.5;
                cr = 0.4; cg = 0.46; cb = 0.28; tr = 0.82; tg = 0.78; tb = 0.52;
              } else if (r1 < 0.17) {                     // pīngao: golden sand sedge
                sx = (0.14 + 0.05 * r2) * W; sy = (0.3 + 0.2 * r3) * H; sp = 0.16 * SP; sway = 0.8; tip = 0.45;
                cr = 0.44; cg = 0.46; cb = 0.18; tr = 0.92; tg = 0.62; tb = 0.16;
              }
            }
            break;
          }
          case K_ROCK: {
            if (r1 < 0.06) {
              sx = 0.09 * W; sy = (0.2 + 0.15 * r3) * H; sp = 0.08 * SP; sway = 0.6; tip = 0.5;
              cr = 0.4; cg = 0.42; cb = 0.22; tr = 0.76; tg = 0.7; tb = 0.42;
            }
            break;
          }
          case K_SHELL: {
            if (r1 < 0.05) {
              sx = 0.08 * W; sy = (0.14 + 0.1 * r3) * H; sp = 0.1 * SP; sway = 0.4; tip = 0.6;
              cr = 0.26; cg = 0.34; cb = 0.2; tr = 0.5; tg = 0.5; tb = 0.3;
            }
            break;
          }
          case K_WATER: {
            if (wet < 5 && smp.waterY > 0.5 && r1 < 0.5) { // raupō at the dam's edge
              const e = 2.2;
              if (!terrain.groundAt(x + e, z).isWater || !terrain.groundAt(x - e, z).isWater || !terrain.groundAt(x, z + e).isWater || !terrain.groundAt(x, z - e).isWater) {
                sx = 0.12 + 0.05 * r2; sy = 1.2 + 0.7 * r3; sp = 0.2; sway = 0.5; flex = 0.5; tip = 0.85;
                cr = 0.16; cg = 0.3; cb = 0.13; tr = 0.4; tg = 0.3; tb = 0.16;
                y = smp.waterY - 0.1; water = true;
              }
            }
            break;
          }
          default: break; // sealed road: nothing grows
        }
        // heights: on the rendered lattices (fine near the tyre, 2 m beyond); the shader picks
        let gx = 0, gz = 0, dy = 0;
        if (sy > 0 && !water) {
          if (lattice) {
            this._plant(x, z, FINE_CELL); y = this._lh; gx = this._lgx; gz = this._lgz;
            this._plant(x, z, COARSE_CELL); dy = this._lh - y;
          } else { gx = -smp.nx / smp.ny; gz = -smp.nz / smp.ny; }
        }
        const o = (base + k) * BF, p = (base + k) * BU;
        f[o] = x; f[o + 1] = y - 0.012; f[o + 2] = z; f[o + 3] = r2 * 6.2832;
        f[o + 4] = sx; f[o + 5] = sy; f[o + 6] = sp; f[o + 7] = fadeR * (0.62 + 0.38 * this._rnd());
        u[p] = cr >= 1 ? 255 : cr * 255; u[p + 1] = cg >= 1 ? 255 : cg * 255; u[p + 2] = cb >= 1 ? 255 : cb * 255; u[p + 3] = flex * 255;
        u[p + 4] = tr >= 1 ? 255 : tr * 255; u[p + 5] = tg >= 1 ? 255 : tg * 255; u[p + 6] = tb >= 1 ? 255 : tb * 255; u[p + 7] = tip * 255;
        u[p + 8] = sway * 212; u[p + 9] = q8(gx / 3.2 + 0.5); u[p + 10] = q8(gz / 3.2 + 0.5); u[p + 11] = q8(dy / 0.6 + 0.5);
      }
      this._markRange(this._sbf, base * BF, n * BF);
      this._markRange(this._sbu, base * BU, n * BU);
    }

    // ---- clutter
    {
      const f = this._cf, u = this._cu, n = lv.cn, qx = lv.cqx, qz = lv.cqz;
      const base = lv.cBase + slot * n;
      for (let k = 0; k < n; k++) {
        const x = x0 + (((k % qx) + this._rnd()) / qx) * S, z = z0 + ((((k / qx) | 0) + this._rnd()) / qz) * S;
        const r1 = this._rnd(), r2 = this._rnd(), r3 = this._rnd();
        terrain.sample(x, z, smp);
        const gy = smp.h;
        let lift = 0, sx = 0, sy = 0, sz = 0, up = 0;      // up: 1 = ignore the slope (bushes grow upright)
        let cr = 0, cg = 0, cb = 0, tr = 0, tg = 0, tb = 0, er = 0, eg = 0, eb = 0, ea = 0;
        switch (kind[smp.ground.index]) {
          case K_PASTURE: {
            if (r1 < 0.05) {                              // dung pat
              sx = sz = (0.1 + 0.07 * r2) * (0.6 + 0.4 * CS); sy = 0.03;
              cr = 0.2; cg = 0.16; cb = 0.09; tr = 0.27; tg = 0.22; tb = 0.13;
            } else if (l === 0 && r1 < 0.3 && noise.noise(x / 7.1 - 13, z / 7.1 + 5) > 0.22) { // daisies, dandelions
              sx = sz = 0.035 + 0.02 * r2; sy = 0.012; lift = 0.05 + 0.04 * r3;
              if (r3 < 0.7) { cr = tr = 0.97; cg = tg = 0.97; cb = tb = 0.93; } else { cr = tr = 0.98; cg = tg = 0.84; cb = tb = 0.12; }
            } else if (r1 > 0.985) {                      // the odd stone
              sx = (0.06 + 0.1 * r2) * CS; sz = sx * (0.7 + 0.6 * r3); sy = sx * 0.6; lift = -sy * 0.2;
              cr = 0.5; cg = 0.47; cb = 0.4; tr = 0.66; tg = 0.63; tb = 0.55;
            }
            break;
          }
          case K_LONG: {
            if (r1 > 0.975) {
              sx = (0.06 + 0.1 * r2) * CS; sz = sx * (0.7 + 0.6 * r3); sy = sx * 0.6; lift = -sy * 0.2;
              cr = 0.5; cg = 0.47; cb = 0.4; tr = 0.66; tg = 0.63; tb = 0.55;
            }
            break;
          }
          case K_SCRUB: {
            const flower = noise.noise(x / 23, z / 23);   // patchy: some corners of the gully are in full flower
            if (r1 < 0.55) {                              // the dense heart of a gorse bush
              sx = 0.4 + 0.4 * r2; sz = sx * (0.8 + 0.4 * r3); sy = 0.4 + 0.4 * r3; up = 1; lift = -0.08;
              cr = 0.09; cg = 0.15; cb = 0.06; tr = 0.22; tg = 0.33; tb = 0.12;
              er = 0.95; eg = 0.8; eb = 0.1; ea = flower > 0.3 ? 0.3 : 0.06 + 0.1 * r3;
            }
            break;
          }
          case K_MUD: {
            const tidal = gy < 1.5;
            if (r1 < (tidal ? 0.1 : 0.16)) {              // puddle: a flat patch of sky
              sx = (0.22 + 0.4 * r2) * (0.5 + 0.5 * CS); sz = sx * (0.6 + 0.7 * r3); sy = 0.012; lift = 0.006;
              cr = tr = 0.62; cg = tg = 0.72; cb = tb = 0.78;
            } else if (r1 < 0.5) {                        // hoof pocks / crab holes
              sx = sz = (0.05 + 0.04 * r2) * (0.5 + 0.5 * CS); sy = 0.01; lift = 0.004;
              cr = tr = 0.17; cg = tg = 0.14; cb = tb = 0.1;
            } else if (r1 < 0.62) {                       // clods, or cockles on the tidal flat
              sx = (0.04 + 0.07 * r2) * CS; sz = sx * (0.7 + 0.5 * r3); sy = sx * 0.55; lift = -sy * 0.2;
              if (tidal) { cr = 0.9; cg = 0.87; cb = 0.8; tr = 0.97; tg = 0.95; tb = 0.9; } else { cr = 0.25; cg = 0.21; cb = 0.14; tr = 0.36; tg = 0.31; tb = 0.21; }
            }
            break;
          }
          case K_GRAVEL: {
            const c = PEBBLES[(r1 * PEBBLES.length) | 0];
            sx = (0.035 + 0.075 * r2 * r2) * CS; sz = sx * (0.65 + 0.7 * r3); sy = sx * (0.45 + 0.3 * r1); lift = -sy * 0.25;
            cr = c[0] * 0.8; cg = c[1] * 0.8; cb = c[2] * 0.8; tr = c[0] * 1.08; tg = c[1] * 1.08; tb = c[2] * 1.08;
            break;
          }
          case K_SEALED: {
            if (l === 0 && r1 < 0.14) {                   // loose chip
              sx = sz = 0.02 + 0.02 * r2; sy = 0.012; lift = 0.004;
              cr = tr = 0.72; cg = tg = 0.72; cb = tb = 0.68;
            }
            break;
          }
          case K_SAND: {
            if (gy > 1.5 && r1 < 0.07) {                  // driftwood
              sx = (0.3 + 0.6 * r2) * (0.6 + 0.4 * CS); sz = 0.035 + 0.04 * r3; sy = sz * 0.9; lift = -sy * 0.3;
              cr = 0.5; cg = 0.46; cb = 0.38; tr = 0.74; tg = 0.7; tb = 0.6;
            } else if (r1 < 0.2) {                        // shells, pumice
              sx = (0.03 + 0.04 * r2) * CS; sz = sx * (0.7 + 0.5 * r3); sy = sx * 0.4; lift = -sy * 0.2;
              cr = 0.8; cg = 0.78; cb = 0.72; tr = 0.96; tg = 0.94; tb = 0.9;
            } else if (r1 > 0.955) {                      // dark iron-stone
              sx = (0.05 + 0.08 * r2) * CS; sz = sx * (0.7 + 0.5 * r3); sy = sx * 0.5; lift = -sy * 0.25;
              cr = 0.24; cg = 0.22; cb = 0.2; tr = 0.4; tg = 0.38; tb = 0.35;
            }
            break;
          }
          case K_ROCK: {
            if (r1 < 0.34) {                              // lichen
              const c = LICHEN[(r3 * LICHEN.length) | 0];
              sx = (0.07 + 0.2 * r2) * (0.5 + 0.5 * CS); sz = sx * (0.6 + 1.8 * r1); sy = 0.008; lift = 0.006;
              cr = tr = c[0]; cg = tg = c[1]; cb = tb = c[2];
            } else if (r1 < 0.62) {                       // loose papa
              const b = this._rgb[smp.ground.index];
              sx = (0.05 + 0.16 * r2 * r2) * CS; sz = sx * (0.6 + 0.7 * r3); sy = sx * (0.4 + 0.4 * r3); lift = -sy * 0.25;
              cr = b[0] * 0.72; cg = b[1] * 0.72; cb = b[2] * 0.72; tr = b[0] * 1.08; tg = b[1] * 1.08; tb = b[2] * 1.08;
            }
            break;
          }
          case K_SHELL: {
            const c = SHELLS[(r1 * SHELLS.length) | 0];
            sx = (0.03 + 0.045 * r2) * CS; sz = sx * (0.6 + 0.7 * r3); sy = sx * 0.35; lift = -sy * 0.15;
            cr = c[0] * 0.86; cg = c[1] * 0.86; cb = c[2] * 0.86; tr = c[0]; tg = c[1]; tb = c[2];
            break;
          }
          default: break;
        }
        let y = gy, dy = 0, nx = smp.nx, nz = smp.nz;
        if (sy > 0 && lattice) {
          this._plant(x, z, FINE_CELL); y = this._lh;
          const inv = 1 / Math.sqrt(this._lgx * this._lgx + this._lgz * this._lgz + 1);
          nx = -this._lgx * inv; nz = -this._lgz * inv;
          this._plant(x, z, COARSE_CELL); dy = this._lh - y;
        }
        const o = (base + k) * CF, p = (base + k) * CU;
        f[o] = x; f[o + 1] = y + lift; f[o + 2] = z; f[o + 3] = r3 * 6.2832;
        f[o + 4] = sx; f[o + 5] = sy; f[o + 6] = sz; f[o + 7] = fadeR * (0.62 + 0.38 * this._rnd());
        u[p] = cr >= 1 ? 255 : cr * 255; u[p + 1] = cg >= 1 ? 255 : cg * 255; u[p + 2] = cb >= 1 ? 255 : cb * 255;
        u[p + 3] = up ? 128 : q8(nx * 0.5 + 0.5);
        u[p + 4] = tr >= 1 ? 255 : tr * 255; u[p + 5] = tg >= 1 ? 255 : tg * 255; u[p + 6] = tb >= 1 ? 255 : tb * 255;
        u[p + 7] = up ? 128 : q8(nz * 0.5 + 0.5);
        u[p + 8] = er * 255; u[p + 9] = eg * 255; u[p + 10] = eb * 255; u[p + 11] = ea * 255;
        u[p + 12] = q8(dy / 0.6 + 0.5);
      }
      this._markRange(this._scf, base * CF, n * CF);
      this._markRange(this._scu, base * CU, n * CU);
    }
  }
}

const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
