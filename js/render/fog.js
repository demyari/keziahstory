// Height fog (docs/ART-BIBLE.md): haze that is thicker low down and thinner high up, warmer toward the sun. Valleys hold
// haze, the far ridges stand out against it in layers, and the far hills read as far. It replaces three.js's linear
// fog in every material at once (the fog chunks are changed before anything is compiled) and keeps its near/far: a
// level ray at the reference height fogs about as the old fog did, so nothing is lost to fog nearer than before, and
// everything is fully fogged a little past `far`, before the painted skyline.
//
//   installHeightFog(THREE.ShaderChunk, THREE.ShaderLib)   once, at start (false, and nothing changed, if it could not)
//   heightFog.x / .y / .z / .w                           reference height, falloff (1/m), least thinning, on (1) / off
//   fogSun (x, y, z), fogSunColour (x, y, z)              direction toward the sun, and the haze's colour toward it
//   fogForTerrain(heights, waterLevel, out)                reference height and falloff for a hill (from its heights)
//   fogAmount(T, dirY, camY, o)                            the same sum as the shader, in JS, for tests
//
// The shared values are plain objects on purpose: three.js copies Vector and Colour uniforms into each material, but
// hands plain objects on as they are, so every material reads these same three.

import { patch } from './shaderPatch.js';

export const heightFog = { x: 0, y: 1 / 120, z: 0.5, w: 0 };
export const fogSun = { x: -0.78, y: 0.52, z: 0.34 };
export const fogSunColour = { x: 1, y: 0.9, z: 0.75 };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * How much fog (0..1) lies along a ray T metres long, rising dirY per metre (unit ray), from a camera at height camY.
 * o: { near, far, ref, fall, least }. A level ray at the reference height: 1 - exp(-((T - near) / (0.55 (far - near)))^2).
 */
export function fogAmount(T, dirY, camY, o) {
  const k = o.fall * dirY * T;
  let g = Math.exp(-o.fall * (camY - o.ref)) * (Math.abs(k) > 1e-3 ? (1 - Math.exp(-k)) / k : 1 - 0.5 * k);
  g = Math.min(3, Math.max(o.least, g));
  const L = Math.max(T * g - o.near, 0) / (0.55 * (o.far - o.near));
  return Math.max(1 - Math.exp(-L * L), smooth(o.far * 0.9, o.far * 1.15, T));
}

/** The reference height (the middle of the hill's heights above the water) and the falloff, from a terrain's heights. */
export function fogForTerrain(h, waterLevel = 0, out = {}) {
  const s = [];
  const step = Math.max(1, Math.floor(Math.sqrt(h.length / 4096)));
  for (let i = 0; i < h.length; i += step) if (Number.isFinite(h[i])) s.push(Math.max(h[i], waterLevel));
  s.sort((a, b) => a - b);
  const lo = s.length ? s[Math.floor(s.length * 0.1)] : 0, hi = s.length ? s[Math.floor(s.length * 0.9)] : 100;
  out.ref = lo + 0.5 * (hi - lo);
  out.fall = 1 / Math.min(250, Math.max(50, 0.5 * (hi - lo)));
  return out;
}

const VERT_PARS_OLD = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n#endif';
const VERT_PARS_NEW = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vTyFogRay;\n#endif';
const VERT_OLD = 'vFogDepth = - mvPosition.z;';
// (the ray from the eye in world space: the view matrix's rotation, transposed, on the view-space position)
const VERT_NEW = 'vFogDepth = - mvPosition.z;\n\tvTyFogRay = mvPosition.xyz * mat3( viewMatrix );';
const FRAG_PARS_OLD = '#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tvarying float vFogDepth;';
const FRAG_PARS_NEW = `#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vTyFogRay;
	uniform vec4 uTyFog;
	uniform vec3 uTySun;
	uniform vec3 uTySunCol;`;
const FRAG_OLD = `	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );`;
const FRAG_NEW = `	vec3 tyFogCol = fogColor;
	#ifndef FOG_EXP2
	if ( uTyFog.w > 0.5 ) {
		float tyT = length( vTyFogRay );
		vec3 tyDir = vTyFogRay / max( tyT, 0.001 );
		float tyK = uTyFog.y * tyDir.y * tyT;
		float tyG = exp( - uTyFog.y * ( cameraPosition.y - uTyFog.x ) ) * ( abs( tyK ) > 0.001 ? ( 1.0 - exp( - tyK ) ) / tyK : 1.0 - 0.5 * tyK );
		tyG = clamp( tyG, uTyFog.z, 3.0 );
		float tyL = max( tyT * tyG - fogNear, 0.0 ) / ( 0.55 * ( fogFar - fogNear ) );
		fogFactor = max( 1.0 - exp( - tyL * tyL ), smoothstep( fogFar * 0.9, fogFar * 1.15, tyT ) );
		tyFogCol = mix( fogColor, uTySunCol, 0.5 * pow( max( dot( tyDir, uTySun ), 0.0 ), 6.0 ) );
	}
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, tyFogCol, fogFactor );`;

/** Change three.js's fog chunks and give every fogged built-in material the shared values. Idempotent. */
export function installHeightFog(chunks, lib) {
  if (chunks.fog_fragment.includes('uTyFog') || chunks.fog_pars_fragment.includes('uTyFog')) return true;
  const pv = patch(chunks.fog_pars_vertex, VERT_PARS_OLD, VERT_PARS_NEW, 'height fog: fog_pars_vertex');
  const v = patch(chunks.fog_vertex, VERT_OLD, VERT_NEW, 'height fog: fog_vertex');
  const pf = patch(chunks.fog_pars_fragment, FRAG_PARS_OLD, FRAG_PARS_NEW, 'height fog: fog_pars_fragment');
  const f = patch(chunks.fog_fragment, FRAG_OLD, FRAG_NEW, 'height fog: fog_fragment');
  // (all four or none: half a fog would not compile)
  if (pv === chunks.fog_pars_vertex || v === chunks.fog_vertex || pf === chunks.fog_pars_fragment || f === chunks.fog_fragment) return false;
  chunks.fog_pars_vertex = pv; chunks.fog_vertex = v; chunks.fog_pars_fragment = pf; chunks.fog_fragment = f;
  if (lib) for (const k of Object.keys(lib)) {
    const u = lib[k] && lib[k].uniforms;
    if (!u || !u.fogColor) continue;
    u.uTyFog = { value: heightFog }; u.uTySun = { value: fogSun }; u.uTySunCol = { value: fogSunColour };
  }
  return true;
}
