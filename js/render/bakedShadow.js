// Baked sun shadows for the whole hill (docs/ART-BIBLE.md). Worked out on the phone's GPU when a hill is built, and
// again for a tile when what stands on it changes, then simply looked up while drawing: the ground, the grass and the
// tracks get the real shapes of the hills', trees', buildings' and fences' shadows everywhere, not only in the small box
// of live shadow that follows the tyre.
//
//   const baked = new BakedShadow(renderer, { objSize, depthSize })
//   baked.bakeHills(terrain, sunDir)                 the hills' own shadows: traced toward the sun across the physics
//                                                    height grid (exact heights, soft edges); one pass, 1024 x 1024
//   baked.setCasters(roots)                          what throws a baked shadow (props groups that stand still, ramps)
//   baked.bakeObjects(scene, terrain, sunDir, tiles?)  the objects' shadows on the ground, tile by tile (all, or a list)
//   baked.markAt(x, z) / baked.markAll()             a tile (or all) needs baking again; baked.pending is how many
//   baked.step(scene, terrain, sunDir, n = 1)        bake up to n pending tiles (called from the frame loop when idle)
//   bakedUniforms                                    { uBakeHill, uBakeObj, uBakeOn }: what receiveBaked() hands on
//   receiveBaked(shader, where, hillOnly)            (in a material's onBeforeCompile) the sun's light on this surface
//                                                    is multiplied by the baked shadows; see bakedVis() for how they
//                                                    meet the live shadow map
//   receiveHillShadows(root)                         every lit material under root: the hills' shadows only
//   bakedVis(hill, obj, live, edge, liveAll)         the same rule in JS, for tests
//
// What meets what (bakedVis): hill x objects x live. Where the live shadow map also draws the standing objects (graphics
// level 0, uBakeOn.y = 1) its crisp shadows replace the baked objects inside the live box, fading over its last 12%:
// things knocked over or smashed there lose their shadow at once. The hills' shadows always come from the bake (the live
// map does not draw the ground).
//
// The baked textures are laid over the play square x, z in [-1024, 1024]: texel (i, j) is world x = -1024 + (i + 0.5) *
// 2048 / size, z likewise. Outside the square nothing is baked (fully lit).

import * as THREE from '../../vendor/three.module.min.js';
import { patch } from './shaderPatch.js';

export const HALF = 1024, SPAN = 2048, HILL_SIZE = 1024, TILES = 8;     // (8 x 8 tiles of 256 m)

/** The world rectangle of tile k (0 .. TILES^2-1): [x0, z0, x1, z1]. */
export function tileRect(k, tiles = TILES) {
  const n = tiles, w = SPAN / n, i = k % n, j = (k / n) | 0;
  return [-HALF + i * w, -HALF + j * w, -HALF + (i + 1) * w, -HALF + (j + 1) * w];
}
/** Which tile holds (x, z), or -1 off the square. */
export function tileAt(x, z, tiles = TILES) {
  if (!(Math.abs(x) <= HALF && Math.abs(z) <= HALF)) return -1;
  const w = SPAN / tiles;
  const i = Math.min(tiles - 1, Math.floor((x + HALF) / w)), j = Math.min(tiles - 1, Math.floor((z + HALF) / w));
  return j * tiles + i;
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
/** How much sun reaches a point: the rule the shader uses. edge: distance into the live box (0 at its side, 0.5 at its middle). */
export function bakedVis(hill, obj, live, edge, liveAll) {
  const w = liveAll ? smooth(0, 0.12, edge) : 0;
  return hill * (obj * live * (1 - w) + live * w);
}

// ---------------------------------------------------------------------------------------------------------------------
// Receiving: a material's sun light times the baked shadows.

const SHADOW_LINE = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
const SHADOW_NEW = 'directLight.color *= tyBakeVis( ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0, vDirectionalShadowCoord[ i ] );';

const RECV_VERT_PARS = 'varying highp vec3 vTyBake;';
const RECV_VERT = `{
  vec4 tyW = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
  tyW = batchingMatrix * tyW;
  #endif
  #ifdef USE_INSTANCING
  tyW = instanceMatrix * tyW;
  #endif
  vTyBake = ( modelMatrix * tyW ).xyz;
}`;
const RECV_FRAG_PARS = `varying highp vec3 vTyBake;
uniform sampler2D uBakeHill;
uniform sampler2D uBakeObj;
uniform vec2 uBakeOn;
float tyBakeVis( float live, vec4 sc ) {
  if ( uBakeOn.x < 0.5 ) return live;
  vec2 uv = ( vTyBake.xz + ${HALF.toFixed(1)} ) / ${SPAN.toFixed(1)};
  if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return live;
  float hill = texture2D( uBakeHill, uv ).r;
  #ifdef TY_BAKE_HILL_ONLY
  return hill * live;
  #endif
  float obj = texture2D( uBakeObj, uv ).r;
  vec3 c = sc.xyz / sc.w;
  float e = min( min( c.x, c.y ), min( 1.0 - c.x, 1.0 - c.y ) );
  float w = uBakeOn.y * smoothstep( 0.0, 0.12, e );
  return hill * mix( obj * live, live, w );
}`;

/** The lights chunk with the sun's shadow line replaced (built once; null if three.js no longer has the line). */
let litChunk = null;
function lightsChunk() {
  if (litChunk !== null) return litChunk || null;
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const out = patch(src, SHADOW_LINE, SHADOW_NEW, 'baked shadows: lights_fragment_begin');
  litChunk = out === src ? '' : out;
  return litChunk || null;
}

/**
 * In a material's onBeforeCompile: take the baked shadows. Returns false (and changes nothing) if it could not.
 * hillOnly: only the hills' shadows (for things standing up: the baked map says what falls on the ground under them).
 */
export function receiveBaked(sh, where = 'material', hillOnly = false, uniforms = bakedUniforms) {
  const lit = lightsChunk();
  if (!lit) return false;
  const v0 = sh.vertexShader, f0 = sh.fragmentShader;
  const v1 = patch(patch(v0, '#include <common>', '#include <common>\n' + RECV_VERT_PARS, where + ' (baked shadows, vertex)'),
    '#include <project_vertex>', '#include <project_vertex>\n' + RECV_VERT, where + ' (baked shadows, vertex)');
  const f1 = patch(patch(f0, '#include <common>', '#include <common>\n' + RECV_FRAG_PARS, where + ' (baked shadows, fragment)'),
    '#include <lights_fragment_begin>', lit, where + ' (baked shadows, fragment)');
  if (v1 === v0 || f1 === f0 || !v1.includes('vTyBake =') || !f1.includes('tyBakeVis(')) return false;
  sh.vertexShader = v1; sh.fragmentShader = hillOnly ? '#define TY_BAKE_HILL_ONLY\n' + f1 : f1;
  sh.uniforms.uBakeHill = uniforms.uBakeHill; sh.uniforms.uBakeObj = uniforms.uBakeObj; sh.uniforms.uBakeOn = uniforms.uBakeOn;
  return true;
}

const NO_KEY = THREE.Material.prototype.customProgramCacheKey;
/**
 * Everything lit under root takes the hills' baked shadows: a tree or a shed in the shade of a hill is in the shade. Each
 * material once (they are shared); its own shader changes run first. Returns how many materials were changed.
 */
export function receiveHillShadows(root) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || m.userData.tyBake || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial)) continue;
      const before = m.onBeforeCompile, keyBefore = m.customProgramCacheKey;
      const tag = (m.name || m.type) + ' (hill shadows)';
      m.onBeforeCompile = function (sh, r) { before.call(this, sh, r); receiveBaked(sh, tag, true); };
      // (the program is shared by materials that give the same key: keep each one's own, plus this)
      m.customProgramCacheKey = function () { return (keyBefore === NO_KEY ? before.toString() : keyBefore.call(this)) + '|tyBakeHill'; };
      m.userData.tyBake = true;
      m.needsUpdate = true;
      n++;
    }
  });
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// Baking.

const QUAD_VERT = 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
// manual bilinear on the 1025 x 1025 physics grid (a float texture is not filterable everywhere)
const HEIGHT_GLSL = `uniform highp sampler2D uH;
float hAt( vec2 p ) {
  vec2 f = clamp( ( p + ${HALF.toFixed(1)} ) * 0.5, vec2( 0.0 ), vec2( 1023.999 ) );
  ivec2 i = ivec2( floor( f ) ); vec2 t = f - vec2( i );
  float a = texelFetch( uH, i, 0 ).r, b = texelFetch( uH, i + ivec2( 1, 0 ), 0 ).r;
  float c = texelFetch( uH, i + ivec2( 0, 1 ), 0 ).r, d = texelFetch( uH, i + ivec2( 1, 1 ), 0 ).r;
  return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
}`;

const HILL_FRAG = `precision highp float;
${HEIGHT_GLSL}
uniform vec3 uSun;
uniform float uTexel;
void main() {
  vec2 p = vec2( -${HALF.toFixed(1)} ) + ( gl_FragCoord.xy ) * uTexel;
  float y0 = hAt( p ) + 0.4;
  // march toward the sun; the step grows with distance (hill shadows are long and soft). res: the smallest
  // "clearance over distance" seen, a soft penumbra (wider the further away the edge that casts it)
  float res = 1.0, t = 2.0;
  vec2 dxz = uSun.xz;
  for ( int k = 0; k < 96; k ++ ) {
    vec2 q = p + dxz * t;
    if ( abs( q.x ) > ${HALF.toFixed(1)} || abs( q.y ) > ${HALF.toFixed(1)} ) break;
    float clear = y0 + uSun.y * t - hAt( q );
    res = min( res, 10.0 * clear / t );
    if ( res < 0.0 ) break;
    t += 1.5 + t * 0.035;
    if ( t > 900.0 ) break;
  }
  gl_FragColor = vec4( smoothstep( 0.0, 1.0, clamp( res, 0.0, 1.0 ) ), 0.0, 0.0, 1.0 );
}`;

const OBJ_FRAG = `precision highp float;
${HEIGHT_GLSL}
uniform highp sampler2D uDepth;
uniform mat4 uLightVP;
uniform float uTexel;
uniform float uDepthTexel;
uniform float uBias;
void main() {
  vec2 p = vec2( -${HALF.toFixed(1)} ) + ( gl_FragCoord.xy ) * uTexel;
  vec4 c = uLightVP * vec4( p.x, hAt( p ) + 0.05, p.y, 1.0 );
  vec3 n = c.xyz / c.w * 0.5 + 0.5;
  float z = n.z - uBias, lit = 0.0;
  for ( int i = -1; i <= 1; i ++ ) for ( int j = -1; j <= 1; j ++ ) {
    float d = texture2D( uDepth, n.xy + vec2( float( i ), float( j ) ) * uDepthTexel ).r;
    lit += z <= d ? 1.0 : 0.0;
  }
  gl_FragColor = vec4( lit / 9.0, 0.0, 0.0, 1.0 );
}`;

export const BAKE_LAYER = 3;

// The receivers' uniforms, shared by every material that takes the baked shadows (until a bake: off, and white).
const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.needsUpdate = true;
export const bakedUniforms = { uBakeHill: { value: WHITE }, uBakeObj: { value: WHITE }, uBakeOn: { value: new THREE.Vector2(0, 0) } };

export class BakedShadow {
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.objSize = opts.objSize || 4096;
    this.depthSize = opts.depthSize || 2048;
    const rt = (n) => new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.hill = rt(HILL_SIZE);
    this.obj = rt(this.objSize);
    this.depth = new THREE.WebGLRenderTarget(this.depthSize, this.depthSize, { format: THREE.RedFormat, type: THREE.UnsignedByteType });
    this.depth.depthTexture = new THREE.DepthTexture(this.depthSize, this.depthSize, THREE.UnsignedIntType);
    this.depth.depthTexture.minFilter = THREE.NearestFilter; this.depth.depthTexture.magFilter = THREE.NearestFilter;
    this.uniforms = bakedUniforms;
    bakedUniforms.uBakeHill.value = this.hill.texture; bakedUniforms.uBakeObj.value = this.obj.texture;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this.cam.layers.set(BAKE_LAYER);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.hillMat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: HILL_FRAG, depthTest: false, depthWrite: false,
      uniforms: { uH: { value: null }, uSun: { value: new THREE.Vector3() }, uTexel: { value: SPAN / HILL_SIZE } } });
    this.objMat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: OBJ_FRAG, depthTest: false, depthWrite: false,
      uniforms: { uH: { value: null }, uDepth: { value: this.depth.depthTexture }, uLightVP: { value: new THREE.Matrix4() },
        uTexel: { value: SPAN / this.objSize }, uDepthTexel: { value: 1 / this.depthSize }, uBias: { value: 0 } } });
    this.quad = new THREE.Mesh(quad, this.hillMat);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    this.heightTex = null; this._heightOf = null;
    this.dirty = new Set();
    this.touched = new Set();           // (tiles baked again since the hill was last reset: reset puts them back)
    this.ms = { hills: 0, objects: 0, tiles: 0 };
    this._v = new THREE.Vector3(); this._c = new THREE.Vector3(); this._p = new THREE.Vector3(); this._cc = new THREE.Color();
    this._cleared = false;
  }

  get pending() { return this.dirty.size; }
  markAll() { for (let k = 0; k < TILES * TILES; k++) this.dirty.add(k); }
  /** The tile at (x, z) and, near a tile's edge, its neighbours (a shadow can fall across the line). */
  markAt(x, z, r = 40) {
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const k = tileAt(x + dx, z + dz); if (k >= 0) { this.dirty.add(k); this.touched.add(k); } }
  }
  /** The hill was reset: whatever was baked broken stands again. */
  afterReset() { for (const k of this.touched) this.dirty.add(k); this.touched.clear(); }

  _heights(terrain) {
    if (this._heightOf === terrain && this.heightTex) return this.heightTex;
    if (this.heightTex) this.heightTex.dispose();
    const tex = new THREE.DataTexture(terrain._h, 1025, 1025, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.heightTex = tex; this._heightOf = terrain;
    return tex;
  }

  /** Mark the meshes that throw a baked shadow (and only those). roots: Object3Ds; transparent and flat things are left out. */
  setCasters(roots) {
    const old = this._casters || [];
    for (const o of old) o.layers.disable(BAKE_LAYER);
    const list = [];
    for (const r of roots) {
      if (!r) continue;
      r.traverse((o) => {
        // (not the roaming junk: only some of it is drawn at a time, near the eye, and a shadow must have its thing)
        if (!o.isMesh || o.userData.shadow === false || o.userData.roam || o.userData.items) return;
        const m = o.material;
        if (!m || Array.isArray(m) || m.transparent || m.depthWrite === false || m.isShaderMaterial) return;
        o.layers.enable(BAKE_LAYER);
        list.push(o);
      });
    }
    this._casters = list;
    return list.length;
  }

  _begin() {
    const r = this.renderer;
    this._save = { target: r.getRenderTarget(), autoClear: r.autoClear, shadowAuto: r.shadowMap.autoUpdate, shadowNeeds: r.shadowMap.needsUpdate };
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
  }
  _end() {
    const r = this.renderer, s = this._save;
    r.setRenderTarget(s.target); r.autoClear = s.autoClear;
    r.shadowMap.autoUpdate = s.shadowAuto; r.shadowMap.needsUpdate = s.shadowNeeds;
  }

  /** The hills' own shadows. */
  bakeHills(terrain, sunDir) {
    const t0 = performance.now();
    this._begin();
    try {
      const u = this.hillMat.uniforms;
      u.uH.value = this._heights(terrain);
      const l = Math.hypot(sunDir.x, sunDir.y, sunDir.z) || 1;
      u.uSun.value.set(sunDir.x / l, sunDir.y / l, sunDir.z / l);
      this.quad.material = this.hillMat;
      this.renderer.setRenderTarget(this.hill);
      this.renderer.render(this.quadScene, this.quadCam);
    } finally { this._end(); }
    this.ms.hills = performance.now() - t0;
    this.uniforms.uBakeOn.value.x = 1;
  }

  /** The objects' shadows on the ground, for the given tiles (default all). */
  bakeObjects(scene, terrain, sunDir, tiles = null) {
    const t0 = performance.now();
    const list = tiles || [...Array(TILES * TILES).keys()];
    this._begin();
    const prevOverride = scene.overrideMaterial;
    try {
      const r = this.renderer;
      if (!this._cleared) {             // (a fresh target holds nothing: start it fully lit)
        const a = r.getClearAlpha(); r.getClearColor(this._cc);
        r.setRenderTarget(this.obj); r.setClearColor(0xffffff, 1); r.clear(true, false, false); this._cleared = true;
        r.setClearColor(this._cc, a);
      }
      // (everything that throws a baked shadow is drawn for the bake, even if it is hidden for being far from the eye)
      const cs = this._casters || [], vis = this._vis || (this._vis = []);
      vis.length = cs.length;
      for (let q = 0; q < cs.length; q++) { vis[q] = cs[q].visible; cs[q].visible = true; }
      const u = this.objMat.uniforms;
      u.uH.value = this._heights(terrain);
      const d = this._v.set(sunDir.x, sunDir.y, sunDir.z).normalize();
      for (const k of list) {
        const [x0, z0, x1, z1] = tileRect(k);
        // the light's camera over this tile: looking down the sunbeam at the tile's middle, bounded by the tile's ground
        let lo = Infinity, hi = -Infinity;
        for (let x = x0; x <= x1; x += 16) for (let z = z0; z <= z1; z += 16) { const h = terrain.heightAt(x, z); if (h < lo) lo = h; if (h > hi) hi = h; }
        lo = Math.max(lo, -40) - 2; hi += 2;
        const c = this._c.set((x0 + x1) / 2, (lo + hi) / 2, (z0 + z1) / 2);
        const cam = this.cam;
        cam.position.copy(c).addScaledVector(d, 1500);
        cam.up.set(0, 1, 0);
        if (Math.abs(d.y) > 0.99) cam.up.set(0, 0, 1);
        cam.lookAt(c);
        cam.updateMatrixWorld(true);
        const inv = cam.matrixWorldInverse;
        let l = Infinity, rr = -Infinity, b = Infinity, t = -Infinity, near = Infinity, far = -Infinity;
        for (let q = 0; q < 8; q++) {
          const p = this._p.set(q & 1 ? x1 : x0, q & 2 ? hi : lo, q & 4 ? z1 : z0).applyMatrix4(inv);
          if (p.x < l) l = p.x; if (p.x > rr) rr = p.x; if (p.y < b) b = p.y; if (p.y > t) t = p.y;
          if (-p.z < near) near = -p.z; if (-p.z > far) far = -p.z;
        }
        Object.assign(cam, { left: l - 2, right: rr + 2, bottom: b - 2, top: t + 2, near: 1, far: far + 20 });
        cam.updateProjectionMatrix();
        // 1. depth of everything that throws a baked shadow
        scene.overrideMaterial = this.depthOnly;
        r.setRenderTarget(this.depth);
        r.clear(true, true, false);
        r.render(scene, cam);
        scene.overrideMaterial = prevOverride;
        // 2. for each ground texel of the tile: is it behind something, seen from the sun?
        u.uLightVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        u.uBias.value = 0.25 / (cam.far - cam.near);
        this.quad.material = this.objMat;
        const s = this.objSize / TILES, i = k % TILES, j = (k / TILES) | 0;
        this.obj.viewport.set(i * s, j * s, s, s); this.obj.scissor.set(i * s, j * s, s, s); this.obj.scissorTest = true;
        r.setRenderTarget(this.obj);
        r.autoClear = false;
        r.render(this.quadScene, this.quadCam);
        this.obj.viewport.set(0, 0, this.objSize, this.objSize); this.obj.scissorTest = false;
        this.dirty.delete(k);
        this.ms.tiles++;
      }
    } finally {
      scene.overrideMaterial = prevOverride; this._end();
      const cs = this._casters || [], vis = this._vis || [];
      for (let q = 0; q < cs.length && q < vis.length; q++) cs[q].visible = vis[q];
    }
    this.ms.objects = performance.now() - t0;
  }

  /** Bake up to n of the tiles waiting. */
  step(scene, terrain, sunDir, n = 1) {
    if (!this.dirty.size) return 0;
    const list = this._list || (this._list = []);
    list.length = 0;
    for (const k of this.dirty) { if (list.length >= n) break; list.push(k); }
    this.bakeObjects(scene, terrain, sunDir, list);
    return list.length;
  }

  /**
   * For checks: a picture of a baked texture ('hill' or 'obj'), n x n, as how lit each point is (0 .. 255), row 0 at
   * z = -1024. Optional rect [x0, z0, x1, z1] (default the whole square).
   */
  peek(which = 'obj', n = 256, rect = null) {
    const r = this.renderer, src = which === 'hill' ? this.hill : this.obj;
    const [x0, z0, x1, z1] = rect || [-HALF, -HALF, HALF, HALF];
    const out = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false });
    const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: 'uniform sampler2D uT; uniform vec4 uR; varying vec2 vUv; void main() { vec2 p = mix( uR.xy, uR.zw, vUv ); gl_FragColor = vec4( texture2D( uT, ( p + ' + HALF.toFixed(1) + ' ) / ' + SPAN.toFixed(1) + ' ).rrr, 1.0 ); }',
      uniforms: { uT: { value: src.texture }, uR: { value: new THREE.Vector4(x0, z0, x1, z1) } }, depthTest: false, depthWrite: false });
    const px = new Uint8Array(n * n * 4), res = new Uint8Array(n * n);
    this._begin();
    try {
      this.quad.material = mat;
      r.setRenderTarget(out); r.render(this.quadScene, this.quadCam);
      r.readRenderTargetPixels(out, 0, 0, n, n, px);
    } finally { this._end(); out.dispose(); mat.dispose(); }
    for (let i = 0; i < n * n; i++) res[i] = px[i * 4];
    return res;
  }

  /** Baked shadows off (the materials go back to the live shadow alone). */
  off() { bakedUniforms.uBakeOn.value.set(0, 0); }

  dispose() {
    this.off();
    bakedUniforms.uBakeHill.value = WHITE; bakedUniforms.uBakeObj.value = WHITE;
    this.hill.dispose(); this.obj.dispose(); this.depth.dispose(); this.depth.depthTexture.dispose();
    if (this.heightTex) this.heightTex.dispose();
    this.hillMat.dispose(); this.objMat.dispose(); this.depthOnly.dispose(); this.quad.geometry.dispose();
  }
}
