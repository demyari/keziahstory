// Pooled particles drawn as camera-facing quads (docs/research/graphics-fidelity.md, E5): one draw call per pool, a
// fixed number of slots, nothing allocated after the constructor. Each particle has a style (FX below) that says how it
// changes over its life: which picture it uses, how it grows, how it fades, whether it glows (adds light) or covers
// (smoke, dust), whether it stretches along its velocity (sparks, spray) and whether it spins (debris).
//
//   const p = new Particles(scene, max, size)            size: the pool's base size in metres (as the old point size)
//   p.emit(n, x, y, z, vx, vy, vz, spread, colour, life, gravity, drag, style = p.style, scale = 1)
//   p.update(dt)    p.clear()    p.setShade(k)          k: how lit the covering styles are (1 by day, less at night)
//
// One blend mode does both kinds: colours are written premultiplied, and the alpha written is (1 - glow) x coverage, so
// a glowing particle adds light and a covering one hides what is behind it, in the same draw.
//
// The simulation (ParticleSim) is plain arrays, importable in Node without a DOM; Particles adds the mesh.
import * as THREE from '../../vendor/three.module.min.js';
import { heightFog, fogSun, fogSunColour } from './fog.js';
import { loadTexture } from './assets.js';

// frames in the picture atlas (4 x 4): drawn here, a soft dot, a billow, a hot spark, a hard-edged chip; then the
// painted effects (assets/manifest.json sprites fx_*), drawn in grey so the particle's own colour (the ground it was
// kicked out of, the paint, the water) tints them: a dust puff, an impact burst, dirt clods, wood splinters, a splash
export const FRAME = { dot: 0, billow: 1, spark: 2, chip: 3, dustPuff: 4, burst: 5, clods: 6, splinters: 7, splash: 8 };
export const FX_ART = Object.freeze([[4, 'fx_dust_puff'], [5, 'fx_impact_burst'], [6, 'fx_dirt_clods'], [7, 'fx_wood_splinters'], [8, 'fx_water_splash']]);

// s0 -> s1: size at birth and at death (eased out: it grows fast and then slows). fadeIn / fadeOut: fractions of the
// life over which it appears and goes. glow0 -> glow1: 1 adds light, 0 covers. hot: the colour runs white -> its own
// colour -> deep red -> smoke as it ages (fire). stretch: seconds of travel it is drawn long by. spin: rad/s, at most.
// a: coverage. flicker: how much it twinkles.
export const FX = {
  dot: { frame: 0, s0: 1, s1: 1, fadeIn: 0.04, fadeOut: 0.3, glow0: 0, glow1: 0, a: 1 },
  spray: { frame: 0, s0: 0.8, s1: 1.4, fadeIn: 0.02, fadeOut: 0.4, glow0: 0.15, glow1: 0, stretch: 0.05, a: 0.85 },
  puff: { frame: 4, s0: 0.7, s1: 1.7, fadeIn: 0.12, fadeOut: 0.5, glow0: 0, glow1: 0, spin: 0.6, a: 0.9 },
  fire: { frame: 1, s0: 0.55, s1: 1.5, fadeIn: 0.04, fadeOut: 0.45, glow0: 1, glow1: 0, hot: true, spin: 1.6, a: 1 },
  flame: { frame: 1, s0: 0.8, s1: 0.35, fadeIn: 0.08, fadeOut: 0.5, glow0: 1, glow1: 0.6, hot: true, spin: 1.2, stretch: 0.12, a: 1 },
  smoke: { frame: 1, s0: 0.6, s1: 3.2, fadeIn: 0.12, fadeOut: 0.45, glow0: 0, glow1: 0, spin: 0.35, a: 0.85 },
  dust: { frame: 4, s0: 0.5, s1: 2.6, fadeIn: 0.05, fadeOut: 0.6, glow0: 0, glow1: 0, spin: 0.4, a: 0.6 },
  spark: { frame: 2, s0: 1, s1: 0.6, fadeIn: 0, fadeOut: 0.5, glow0: 1, glow1: 1, stretch: 0.045, a: 1, flicker: 0.4 },
  ember: { frame: 2, s0: 1, s1: 0.35, fadeIn: 0.1, fadeOut: 0.5, glow0: 1, glow1: 1, a: 1, flicker: 0.7 },
  flash: { frame: 5, s0: 0.4, s1: 1.8, fadeIn: 0, fadeOut: 1, glow0: 1, glow1: 1, spin: 1.5, a: 1 },
  chip: { frame: 3, s0: 1, s1: 1, fadeIn: 0, fadeOut: 0.2, glow0: 0, glow1: 0, spin: 9, a: 1 },
  glass: { frame: 3, s0: 1, s1: 0.8, fadeIn: 0, fadeOut: 0.3, glow0: 0.5, glow1: 0.2, spin: 12, a: 0.8, flicker: 0.6 },
  leaf: { frame: 3, s0: 1, s1: 1, fadeIn: 0, fadeOut: 0.25, glow0: 0, glow1: 0, spin: 4, a: 1 },
  clods: { frame: 6, s0: 1, s1: 0.9, fadeIn: 0, fadeOut: 0.25, glow0: 0, glow1: 0, spin: 5, a: 1 },
  splinters: { frame: 7, s0: 1, s1: 1, fadeIn: 0, fadeOut: 0.25, glow0: 0, glow1: 0, spin: 7, a: 1 },
  splash: { frame: 8, s0: 0.6, s1: 1.6, fadeIn: 0.02, fadeOut: 0.5, glow0: 0.15, glow1: 0, a: 0.9 },
};
const STYLES = Object.values(FX);
for (let i = 0; i < STYLES.length; i++) {
  const s = STYLES[i];
  s.id = i;
  s.stretch = s.stretch || 0; s.spin = s.spin || 0; s.flicker = s.flicker || 0; s.hot = !!s.hot;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// the fire ramp: white-hot, then the particle's own colour, then deep red, then smoke (linear colour)
const HOT = [1, 0.86, 0.55], DEEP = [0.42, 0.06, 0.015], SOOT = [0.06, 0.055, 0.05];
function hotColour(t, r, g, b, out) {
  if (t < 0.12) { const k = t / 0.12; out[0] = mix(HOT[0], r, k); out[1] = mix(HOT[1], g, k); out[2] = mix(HOT[2], b, k); }
  else if (t < 0.45) { const k = (t - 0.12) / 0.33; out[0] = mix(r, DEEP[0], k); out[1] = mix(g, DEEP[1], k); out[2] = mix(b, DEEP[2], k); }
  else { const k = Math.min(1, (t - 0.45) / 0.4); out[0] = mix(DEEP[0], SOOT[0], k); out[1] = mix(DEEP[1], SOOT[1], k); out[2] = mix(DEEP[2], SOOT[2], k); }
  return out;
}

/** The particles as numbers: emit, step, and the values the quads are drawn with. No three.js, no DOM. */
export class ParticleSim {
  constructor(max = 600, size = 0.35, style = FX.dot) {
    const M = this.max = max;
    this.size = size; this.style = style;
    this.pos = new Float32Array(M * 3); this.vel = new Float32Array(M * 3); this.rgb = new Float32Array(M * 3);
    this.life = new Float32Array(M); this.span = new Float32Array(M); this.grav = new Float32Array(M); this.drag = new Float32Array(M);
    this.sz = new Float32Array(M); this.rot = new Float32Array(M); this.spin = new Float32Array(M); this.sty = new Uint8Array(M);
    // what is drawn (only the live ones, packed at the front): position; velocity + glow; frame, size, angle, stretch; colour + coverage
    this.iPos = new Float32Array(M * 3); this.iVel = new Float32Array(M * 4); this.iData = new Float32Array(M * 4); this.iCol = new Float32Array(M * 4);
    this.count = 0; this.next = 0; this.live = 0;
    this._c = [0, 0, 0];
    this.rand = Math.random;            // (looks only: nothing in the game depends on where a particle goes)
  }

  emit(n, x, y, z, vx, vy, vz, spread, r, g, b, life = 1.2, gravity = 1, drag = 1.5, style = this.style, scale = 1) {
    const rand = this.rand, st = style || this.style;
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const j = i * 3;
      if (this.life[i] <= 0) this.live++;
      this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
      this.vel[j] = vx + (rand() - 0.5) * spread;
      this.vel[j + 1] = vy + rand() * spread * 0.8;
      this.vel[j + 2] = vz + (rand() - 0.5) * spread;
      const shade = 0.8 + rand() * 0.35;
      this.rgb[j] = r * shade; this.rgb[j + 1] = g * shade; this.rgb[j + 2] = b * shade;
      this.span[i] = this.life[i] = life * (0.6 + rand() * 0.6);
      this.grav[i] = gravity; this.drag[i] = drag;
      this.sz[i] = this.size * scale * (0.75 + rand() * 0.5);
      this.rot[i] = rand() * 6.283; this.spin[i] = (rand() * 2 - 1) * st.spin;
      this.sty[i] = st.id;
    }
  }

  step(dt) {
    const M = this.max, P = this.pos, V = this.vel, c = this._c, rand = this.rand;
    let n = 0;
    for (let i = 0; i < M; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.live--; continue; }
      const d = Math.exp(-this.drag[i] * dt);
      V[j] *= d; V[j + 2] *= d; V[j + 1] = V[j + 1] * d - 9.81 * this.grav[i] * dt;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      this.rot[i] += this.spin[i] * dt;
      const st = STYLES[this.sty[i]];
      const t = 1 - this.life[i] / this.span[i];
      const e = 1 - (1 - t) * (1 - t);
      let a = st.a * (st.fadeIn > 0 ? Math.min(1, t / st.fadeIn) : 1) * (1 - smooth(1 - st.fadeOut, 1, t));
      if (st.flicker) a *= 1 - st.flicker * rand();
      if (st.hot) hotColour(t, this.rgb[j], this.rgb[j + 1], this.rgb[j + 2], c);
      else { c[0] = this.rgb[j]; c[1] = this.rgb[j + 1]; c[2] = this.rgb[j + 2]; }
      const o3 = n * 3, o4 = n * 4;
      this.iPos[o3] = P[j]; this.iPos[o3 + 1] = P[j + 1]; this.iPos[o3 + 2] = P[j + 2];
      this.iVel[o4] = V[j]; this.iVel[o4 + 1] = V[j + 1]; this.iVel[o4 + 2] = V[j + 2];
      this.iVel[o4 + 3] = mix(st.glow0, st.glow1, Math.min(1, t * 2));
      this.iData[o4] = st.frame; this.iData[o4 + 1] = this.sz[i] * mix(st.s0, st.s1, e);
      this.iData[o4 + 2] = this.rot[i]; this.iData[o4 + 3] = st.stretch;
      this.iCol[o4] = c[0]; this.iCol[o4 + 1] = c[1]; this.iCol[o4 + 2] = c[2]; this.iCol[o4 + 3] = a;
      n++;
    }
    this.count = n;
    return n;
  }

  clear() { this.life.fill(0); this.live = 0; this.count = 0; }
}

// ------------------------------------------------------------------ the pictures
/** The 4 x 4 atlas drawn into a canvas: rgb is how lit that bit is (the top-left of a billow is lighter), a its cover. */
function makeAtlas() {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const c = cv && cv.getContext ? cv.getContext('2d') : null;
  if (!c || typeof c.arc !== 'function' || typeof c.save !== 'function') {
    // (no canvas to draw in: Node, tests. A plain white picture; nothing is drawn there anyway)
    const d = new Uint8Array(4 * 4 * 4).fill(255);
    const t = new THREE.DataTexture(d, 4, 4); t.needsUpdate = true; return t;
  }
  const S = 128; cv.width = cv.height = S * 4;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // (canvas y runs down and the texture is flipped, so frame f sits at column f % 4, row 3 - floor(f / 4))
  const cell = (f) => [(f % 4) * S, (3 - Math.floor(f / 4)) * S];
  const blob = (x, y, r, inner, a, lit) => {
    const g = c.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.05, x, y, r);
    g.addColorStop(0, `rgba(${lit},${lit},${lit},${a})`);
    g.addColorStop(inner, `rgba(${Math.round(lit * 0.82)},${Math.round(lit * 0.82)},${Math.round(lit * 0.82)},${a * 0.7})`);
    g.addColorStop(1, `rgba(${Math.round(lit * 0.7)},${Math.round(lit * 0.7)},${Math.round(lit * 0.7)},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
  };
  // 0: a soft dot
  { const [x, y] = cell(0); const g = c.createRadialGradient(x + S / 2, y + S / 2, 0, x + S / 2, y + S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.65)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(x, y, S, S); }
  // 1: a billow, a dozen soft lumps lit from above
  { const [x, y] = cell(1);
    c.save(); c.beginPath(); c.rect(x, y, S, S); c.clip();
    blob(x + S / 2, y + S / 2, S * 0.36, 0.55, 0.85, 235);
    for (let k = 0; k < 12; k++) {
      const a = rnd() * 6.283, d = S * (0.05 + rnd() * 0.2), r = S * (0.1 + rnd() * 0.12);
      const lx = x + S / 2 + Math.cos(a) * d, ly = y + S / 2 + Math.sin(a) * d;
      blob(lx, ly, r, 0.5, 0.55, Math.round(205 + 50 * (1 - (ly - y) / S)));
    }
    c.restore(); }
  // 2: a hot spark, a bright core with a short soft halo
  { const [x, y] = cell(2); const g = c.createRadialGradient(x + S / 2, y + S / 2, 0, x + S / 2, y + S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.95)'); g.addColorStop(0.4, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(x, y, S, S); }
  // 3: a chip, a hard-edged shard with one lit face
  { const [x, y] = cell(3);
    c.fillStyle = 'rgba(190,190,190,1)'; c.beginPath();
    const pts = 7;
    for (let k = 0; k < pts; k++) {
      const a = k / pts * 6.283 + rnd() * 0.5, r = S * (0.28 + rnd() * 0.18);
      const px = x + S / 2 + Math.cos(a) * r, py = y + S / 2 + Math.sin(a) * r;
      if (k) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,1)'; c.beginPath();
    c.moveTo(x + S * 0.3, y + S * 0.3); c.lineTo(x + S * 0.62, y + S * 0.26); c.lineTo(x + S * 0.5, y + S * 0.52); c.closePath(); c.fill(); }
  // until the painted ones arrive their cells hold the drawn ones (a billow, a spark), so nothing is ever blank
  const stand = { 4: 1, 5: 2, 6: 3, 7: 3, 8: 0 };
  for (const [f, from] of Object.entries(stand)) { const [x, y] = cell(+f), [fx, fy] = cell(from); c.drawImage(cv, fx, fy, S, S, x, y, S, S); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  // the painted effects, in grey and a little lifted (the particle's colour does the rest), each into its cell
  for (const [f, id] of FX_ART) {
    loadTexture(id, 'albedo').then((tex) => {
      if (!tex || tex.userData.fallback || !tex.image) return;
      const [x, y] = cell(f);
      c.clearRect(x, y, S, S);
      c.save(); c.filter = 'grayscale(1) brightness(1.5) contrast(1.1)';
      c.drawImage(tex.image, x + 2, y + 2, S - 4, S - 4);
      c.restore();
      t.needsUpdate = true;
    }).catch((e) => console.error(e));
  }
  return t;
}
let atlas = null;

const VERT = `
attribute vec3 iPos;
attribute vec4 iVel;
attribute vec4 iData;
attribute vec4 iCol;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
#include <fog_pars_vertex>
void main() {
	vec4 mvPosition = viewMatrix * vec4( iPos, 1.0 );
	float s = iData.y;
	vec2 ax = vec2( cos( iData.z ), sin( iData.z ) );
	float len = 1.0;
	if ( iData.w > 0.0 ) {
		vec2 v = ( mat3( viewMatrix ) * iVel.xyz ).xy;
		float sp = length( v );
		if ( sp > 0.05 ) { ax = v / sp; len = 1.0 + iData.w * sp / max( s, 0.05 ); }
	}
	mvPosition.xy += ax * ( position.x * s * len ) + vec2( - ax.y, ax.x ) * ( position.y * s );
	gl_Position = projectionMatrix * mvPosition;
	vUv = ( uv + vec2( mod( iData.x, 4.0 ), floor( iData.x * 0.25 ) ) ) * 0.25;
	vCol = iCol;
	// (one right in front of the lens would fill the screen: it fades out as it comes close)
	vCol.a *= smoothstep( 0.3 * s, 1.2 * s + 0.4, - mvPosition.z );
	vGlow = iVel.w;
	#include <fog_vertex>
}`;
const FRAG = `
uniform sampler2D uMap;
uniform float uShade;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
#include <fog_pars_fragment>
void main() {
	vec4 t = texture2D( uMap, vUv );
	float a = t.a * vCol.a;
	if ( a < 0.004 ) discard;
	vec3 c = vCol.rgb * t.rgb * mix( uShade, 1.6, vGlow );
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	vec3 lit = gl_FragColor.rgb;
	float fogK = 0.0;
	#include <fog_fragment>
	#ifdef USE_FOG
	fogK = fogFactor;
	#endif
	// (a covering particle takes the haze's colour; a glowing one just fades into it)
	gl_FragColor = vec4( mix( gl_FragColor.rgb, lit * ( 1.0 - fogK ), vGlow ) * a, a * ( 1.0 - vGlow ) );
}`;

const _c = new THREE.Color();

export class Particles {
  constructor(scene, max = 600, size = 0.35, style = null) {
    // (the old points were `size` wide on screen at their distance; a quad 0.6 x that matches them)
    const sim = this.sim = new ParticleSim(max, size * 0.6, style || (size > 0.8 ? FX.puff : FX.dot));
    this.max = max; this.style = sim.style;
    const plane = new THREE.PlaneGeometry(1, 1);
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setIndex(plane.index); g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv);
    const at = (name, arr, k) => { const b = new THREE.InstancedBufferAttribute(arr, k); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b; };
    this.attrs = [at('iPos', sim.iPos, 3), at('iVel', sim.iVel, 4), at('iData', sim.iData, 4), at('iCol', sim.iCol, 4)];
    g.instanceCount = 0;
    if (!atlas) atlas = makeAtlas();
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uShade: { value: 1 } }]),
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, fog: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mat.uniforms.uMap.value = atlas;
    // (the height fog's shared values, the same objects every built-in material reads: fog.js)
    Object.assign(this.mat.uniforms, { uTyFog: { value: heightFog }, uTySun: { value: fogSun }, uTySunCol: { value: fogSunColour } });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    this.mesh.userData.shadow = false;
    scene.add(this.mesh);
  }

  /** Emit n particles at (x,y,z) with velocity around (vx,vy,vz) ± spread. */
  emit(n, x, y, z, vx, vy, vz, spread, color, life = 1.2, gravity = 1, drag = 1.5, style = this.style, scale = 1) {
    _c.set(color);
    this.sim.emit(n, x, y, z, vx, vy, vz, spread, _c.r, _c.g, _c.b, life, gravity, drag, style, scale);
  }

  update(dt) {
    const was = this.sim.count;
    const n = this.sim.step(dt);
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n || was) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * a.itemSize); a.needsUpdate = true; }
  }

  /** How lit the covering kinds (smoke, dust, spray) are: 1 by day, less at night. Glowing ones are not touched. */
  setShade(k) { this.mat.uniforms.uShade.value = k; }

  clear() { this.sim.clear(); this.geometry.instanceCount = 0; this.mesh.visible = false; }
}
