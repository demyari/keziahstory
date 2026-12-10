// Tyre Roll: Awhitu — the stylised light (Clean-Slate M3). One light story for every lit material in the scene:
//
//   * a 2-band ramp: the sun side warm (#FFF3D1), the turned-away side the sky's blue (#6D86A3), with a soft step
//     between them instead of a long smooth falloff;
//   * a ground bounce from below in the colour of the place (pasture, ironsand, Kumano moss, Ghandruk slate), fed
//     through the sky's light probe (render/sky.js hemiGround), so it costs nothing in the shader;
//   * a Fresnel rim on the things the eye must find at a glance: the tyre, its rim, the animals and the debris. A
//     material opts in with addRim(material, strength) (a define, so materials without it compile as before);
//   * height and distance fog: render/fog.js (installHeightFog) already does both, and stays.
//
// It is a patch on three.js's shared shader chunk lights_fragment_end, through render/shaderPatch.js, so a patch that
// no longer finds its text says so (CLAUDE.md rule 12). WebGLRenderer only (rule 13). No three.js import here: the
// caller hands in THREE.ShaderChunk, so the GLSL can be checked in Node.

import { patch } from './shaderPatch.js';

export const STYLE = Object.freeze({
  sun: 0xfff3d1,          // warm sun
  shadow: 0x6d86a3,       // sky shadow
  strength: 0.55,         // 0 = three.js's own shading, 1 = a hard two-band toon ramp
  rim: 0.55,              // default rim strength for addRim
});

/** The ground bounce under each kind of ground (the light probe's colour from below). */
export const BOUNCE = Object.freeze({ pasture: 0x5e8c3e, ironsand: 0x383c42, moss: 0x7b846b, slate: 0x7d8894 });
/**
 * Which bounce each place gets (world/areas.js ids). The spec lists four colours for four places; Kenepuru (Marlborough
 * bush and pasture) is green, so the ironsand grey is not given to it: it is Awhitu's black-sand beaches, and a caller
 * that knows the ground under the throw may ask for it with a sand ground id.
 */
export const AREA_BOUNCE = Object.freeze({ awhitu: 'pasture', kenepuru: 'pasture', kumano: 'moss', ghandruk: 'slate' });
export function bounceFor(areaId, groundId = '') {
  if (/sand|beach|dune/i.test(groundId || '')) return BOUNCE.ironsand;
  return BOUNCE[AREA_BOUNCE[areaId] || 'pasture'];
}

/** sRGB hex -> linear rgb, as GLSL text (the lighting is done in linear). */
export function linearVec3(hex) {
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return `vec3( ${c.map((v) => v.toFixed(4)).join(', ')} )`;
}

/** The GLSL added at the end of lights_fragment_end. */
export function stylizedGLSL(style = STYLE) {
  const k = Math.max(0, Math.min(1, style.strength)).toFixed(3);
  return `
// ---- tyre roll: stylised light (render/stylizedShader.js) ----
#if NUM_DIR_LIGHTS > 0 && !defined( TYRE_NO_STYLE ) && !defined( FLAT_SHADED_NO_STYLE )
{
	float tsNL = dot( geometryNormal, directionalLights[ 0 ].direction );
	// two bands with a soft step: the sun side flat and warm, the far side the sky's blue
	float tsBand = smoothstep( -0.02, 0.22, tsNL );
	float tsLam = max( tsNL, 0.0 );
	// flatten the falloff toward the band (only where the sun reaches: shadowed areas keep their shadow)
	float tsFlat = tsLam > 0.001 ? mix( 1.0, tsBand / max( tsLam, 0.08 ), ${k} ) : 1.0;
	reflectedLight.directDiffuse *= clamp( tsFlat, 0.0, 3.0 ) * mix( vec3( 1.0 ), ${linearVec3(style.sun)} * 1.08, ${k} );
	reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), mix( ${linearVec3(style.shadow)} * 2.2, vec3( 1.0 ), tsBand ), ${k} * 0.6 );
}
#endif
#ifdef TYRE_RIM
{
	float tsF = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );
	reflectedLight.directDiffuse += tsF * float( TYRE_RIM ) * ${linearVec3(style.sun)} * 0.9;
}
#endif`;
}

/**
 * Patch THREE.ShaderChunk once. Returns true if the stylised light is in (or already was).
 * The find text is the IndirectSpecular block's end, the last thing lights_fragment_end does.
 */
export function installStylized(chunks, style = STYLE) {
  if (!chunks || typeof chunks.lights_fragment_end !== 'string') return false;
  if (chunks.lights_fragment_end.includes('tyre roll: stylised light')) return true;
  const src = chunks.lights_fragment_end;
  const find = '#if defined( RE_IndirectSpecular )';
  const out = patch(src, find, stylizedGLSL(style).trim() + '\n' + find, 'stylised light: lights_fragment_end');
  if (out === src) return false;
  // (the stylised block must come after the indirect diffuse is gathered: it is put before the specular, which
  // follows it in the chunk)
  chunks.lights_fragment_end = out;
  return true;
}

/** A material that should catch the eye: a Fresnel rim. strength 0..1. */
export function addRim(material, strength = STYLE.rim) {
  if (!material || material.userData.tyreRim === strength) return material;
  material.defines = { ...(material.defines || {}), TYRE_RIM: Number(strength).toFixed(3) };
  material.userData.tyreRim = strength;
  material.needsUpdate = true;
  return material;
}
