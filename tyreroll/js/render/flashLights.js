// Flash lights (docs/research/graphics-fidelity.md, L5): up to four short-lived point lights from explosions, sparks and
// fires, lighting the ground, buildings and stock around them. They are not three.js PointLights: adding or removing
// one of those changes every lit program and recompiles it, mid-run. These are four slots of shared uniforms, read by
// every lit built-in material through one change to three.js's light chunk made before anything is compiled, and a
// slot that is off costs one comparison.
//
//   installFlashLights(THREE.ShaderChunk, THREE.ShaderLib)   once, at start (false, and nothing changed, if it could not)
//   const fl = new FlashLights()
//   fl.add(x, y, z, r, g, b, intensity, range, life)        a flash at a world position; it fades out over life seconds
//   fl.glow(x, y, z, r, g, b, intensity, range)              a steady light that follows a fire (0: put it out)
//   fl.update(dt)      every frame       fl.clear()         fl.active (how many are lit)
// A value that is not a finite number is refused (a NaN here would blank every lit pixel, or stop the drawing).
//
// The shared values are a Float32Array and a plain object on purpose: three.js copies Vector uniforms (and arrays of
// them) into each material, but hands typed arrays and plain objects on as they are, so every material reads these.

import { patch } from './shaderPatch.js';

export const SLOTS = 4;
export const flashPos = new Float32Array(SLOTS * 4);     // x, y, z, range
export const flashCol = new Float32Array(SLOTS * 4);     // r, g, b (times intensity), on
export const flashMeta = { x: 0, y: 0, z: 0, w: 0 };       // x: how many slots to look at

const PARS_OLD = 'uniform bool receiveShadow;';
const PARS_NEW = `uniform bool receiveShadow;
uniform vec4 uTyFlashP[ ${SLOTS} ];
uniform vec4 uTyFlashC[ ${SLOTS} ];
uniform vec4 uTyFlashN;`;
const BEGIN_OLD = '#if defined( RE_IndirectDiffuse )\n\tvec3 iblIrradiance';
const BEGIN_NEW = `#if defined( RE_Direct )
	if ( uTyFlashN.x > 0.5 ) {
		for ( int tyI = 0; tyI < ${SLOTS}; tyI ++ ) {
			if ( float( tyI ) >= uTyFlashN.x ) break;
			vec4 tyC = uTyFlashC[ tyI ];
			if ( tyC.w < 0.5 ) continue;
			vec4 tyP = uTyFlashP[ tyI ];
			vec3 tyV = ( viewMatrix * vec4( tyP.xyz, 1.0 ) ).xyz - geometryPosition;
			float tyD = length( tyV );
			if ( tyD > tyP.w ) continue;
			directLight.direction = tyV / max( tyD, 0.001 );
			directLight.color = tyC.rgb * getDistanceAttenuation( tyD, tyP.w, 2.0 );
			directLight.visible = true;
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance`;

// the lit built-in materials (the ones whose shader has RE_Direct)
const LIT = ['lambert', 'phong', 'standard', 'physical', 'toon'];

/** Change three.js's light chunks and give every lit built-in material the shared values. Idempotent. */
export function installFlashLights(chunks, lib) {
  if (chunks.lights_fragment_begin.includes('uTyFlash')) return true;
  const p = patch(chunks.lights_pars_begin, PARS_OLD, PARS_NEW, 'flash lights: lights_pars_begin');
  const b = patch(chunks.lights_fragment_begin, BEGIN_OLD, BEGIN_NEW, 'flash lights: lights_fragment_begin');
  if (p === chunks.lights_pars_begin || b === chunks.lights_fragment_begin) return false;
  chunks.lights_pars_begin = p; chunks.lights_fragment_begin = b;
  if (lib) for (const k of LIT) {
    const u = lib[k] && lib[k].uniforms;
    if (!u) continue;
    u.uTyFlashP = { value: flashPos }; u.uTyFlashC = { value: flashCol }; u.uTyFlashN = { value: flashMeta };
  }
  return true;
}

/** The four slots: a new flash takes a free one, or the one with least light left. */
export class FlashLights {
  constructor() {
    this.r = new Float32Array(SLOTS * 3); this.k = new Float32Array(SLOTS); this.life = new Float32Array(SLOTS);
    this.left = new Float32Array(SLOTS);
    this.active = 0; this.scale = 1; this.glowSlot = -1;
  }

  add(x, y, z, r, g, b, intensity, range, life) {
    if (!finite(x, y, z, r, g, b, intensity, range, life)) return -1;
    const s = this._pick();
    flashPos[s * 4] = x; flashPos[s * 4 + 1] = y; flashPos[s * 4 + 2] = z; flashPos[s * 4 + 3] = range;
    this.r[s * 3] = r; this.r[s * 3 + 1] = g; this.r[s * 3 + 2] = b;
    this.k[s] = intensity; this.life[s] = this.left[s] = Math.max(0.02, life);
    this._write();
    return s;
  }

  /** Light a slot that stays on (a fire) until it is set again or put out (intensity 0). */
  hold(s, x, y, z, r, g, b, intensity, range) {
    if (!(s >= 0 && s < SLOTS) || !finite(x, y, z, r, g, b, intensity, range)) return;
    flashPos[s * 4] = x; flashPos[s * 4 + 1] = y; flashPos[s * 4 + 2] = z; flashPos[s * 4 + 3] = range;
    this.r[s * 3] = r; this.r[s * 3 + 1] = g; this.r[s * 3 + 2] = b;
    this.k[s] = intensity; this.life[s] = this.left[s] = intensity > 0 ? Infinity : 0;
    this._write();
  }

  /** The one steady light of a fire: it keeps its slot while it is lit (intensity 0 puts it out and frees the slot). */
  glow(x, y, z, r, g, b, intensity, range) {
    if (!(intensity > 0.01)) {
      if (this.glowSlot >= 0) { this.hold(this.glowSlot, 0, 0, 0, 0, 0, 0, 0, 1); this.glowSlot = -1; }
      return;
    }
    if (this.glowSlot < 0) this.glowSlot = this._pick();
    this.hold(this.glowSlot, x, y, z, r, g, b, intensity, range);
  }

  /** A free slot, or the flash with least light left (a held one only if every slot is held). */
  _pick() {
    let s = 0, least = Infinity;
    for (let i = 0; i < SLOTS; i++) {
      const v = this.left[i] === Infinity ? 1e30 : this.left[i] > 0 ? this.k[i] * this.left[i] / this.life[i] : -1;
      if (v < least) { least = v; s = i; }
    }
    if (s === this.glowSlot) this.glowSlot = -1;
    return s;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < SLOTS; i++) {
      if (this.left[i] <= 0 || this.left[i] === Infinity) continue;
      this.left[i] = Math.max(0, this.left[i] - dt);
      any = true;
    }
    if (any) this._write();
  }

  _write() {
    let top = 0;
    for (let i = 0; i < SLOTS; i++) {
      const on = this.left[i] > 0;
      // (a quick rise is the bang; then it dies away, fast at first: (left / life)^2)
      const f = !on ? 0 : this.left[i] === Infinity ? 1 : (this.left[i] / this.life[i]) ** 2;
      const k = this.k[i] * f * this.scale;
      flashCol[i * 4] = this.r[i * 3] * k; flashCol[i * 4 + 1] = this.r[i * 3 + 1] * k; flashCol[i * 4 + 2] = this.r[i * 3 + 2] * k;
      flashCol[i * 4 + 3] = on && k > 0 ? 1 : 0;
      if (flashCol[i * 4 + 3]) top = i + 1;
    }
    flashMeta.x = top; this.active = top;
  }

  clear() { this.left.fill(0); this.k.fill(0); this.glowSlot = -1; this._write(); }
}

function finite(...a) { for (const v of a) if (!Number.isFinite(v)) return false; return true; }
