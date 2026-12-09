// The light story's two pieces of maths (docs/ART-BIBLE.md): the sky light and the colour grade. No three.js and no DOM in
// here, so Node can test both; render/sky.js and main.js put them on the scene.
//
//   skyProbe(o, out?) -> out (27 numbers: 9 RGB spherical-harmonic coefficients, as THREE.SphericalHarmonics3 keeps
//                        them)  the light from the whole sky and the ground, for a THREE.LightProbe. o: { top, horizon,
//                        hemiSky, hemiGround, hemiI (hex colours and a number, as world/areas.js look.sky has them),
//                        sunDir [x,y,z] }. A shaded side is lit by what it faces: sky blue from above, brighter toward
//                        the sun, the ground's own colour from below.
//   irradianceAt(sh, nx, ny, nz, out?) -> out [r,g,b]   what the shader does with them (three.js shGetIrradianceAt)
//   GRADE                     the grade's numbers
//   gradeGLSL()               the grade as GLSL (a function and the line that calls it)
//   grade(r, g, b, out?)      the same grade in JS, for tests and for checking colours by hand
//   installGrade(ShaderChunk) puts the grade into three.js's tone-mapping chunks (once; asserts that it did)
//
// Units: colours are linear RGB inside (hex colours are sRGB and are converted). The probe is scaled so that a surface
// facing straight up gets as much sky light as the old hemisphere light gave it (hemiSky x hemiI): only where the
// light comes from changes, not how bright the hill is overall.

import { patch } from './shaderPatch.js';

const LUM = [0.2126, 0.7152, 0.0722];

function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function hexLin(hex, out) {
  out[0] = lin(((hex >> 16) & 255) / 255); out[1] = lin(((hex >> 8) & 255) / 255); out[2] = lin((hex & 255) / 255);
  return out;
}

// spherical-harmonic basis, the same constants as THREE.SphericalHarmonics3.getBasisAt
function basis(x, y, z, b) {
  b[0] = 0.282095;
  b[1] = 0.488603 * y; b[2] = 0.488603 * z; b[3] = 0.488603 * x;
  b[4] = 1.092548 * x * y; b[5] = 1.092548 * y * z; b[6] = 0.315392 * (3 * z * z - 1);
  b[7] = 1.092548 * x * z; b[8] = 0.546274 * (x * x - y * y);
  return b;
}

/** three.js shGetIrradianceAt: the cosine-weighted light arriving at a surface facing (nx, ny, nz). */
export function irradianceAt(sh, x, y, z, out = [0, 0, 0]) {
  const k = [0.886227, 2 * 0.511664 * y, 2 * 0.511664 * z, 2 * 0.511664 * x, 2 * 0.429043 * x * y, 2 * 0.429043 * y * z,
    0.743125 * z * z - 0.247708, 2 * 0.429043 * x * z, 0.429043 * (x * x - y * y)];
  for (let c = 0; c < 3; c++) { let s = 0; for (let i = 0; i < 9; i++) s += sh[i * 3 + c] * k[i]; out[c] = s; }
  return out;
}

// Defaults: Awhitu's (render/sky.js). SKY_MIX: how much of the light's colour comes from the sky dome's own gradient
// (the rest from the area's hemiSky colour, which is paler: a sky light the colour of the deep blue overhead would
// turn every shadow blue). SUN_GLOW: the sky is brighter round the sun, so the sun side of a shadow is a little lighter.
/** Awhitu's sun: toward it, from the ground (docs/ART-BIBLE.md). The one copy: sky, ground sheen and tree shade use it. */
export const SUN_DIR = Object.freeze([-0.78, 0.52, 0.34]);
const DEF = { top: 0x3f86c9, horizon: 0xcfe6f2, hemiSky: 0xc9ddf5, hemiGround: 0x5e6a3a, hemiI: 0.8, sunDir: SUN_DIR };
export const SKY_MIX = 0.45, SUN_GLOW = 0.8;
const ROWS = 24, COLS = 48;      // the integration grid over the sphere (exact enough: tests check against a uniform sky)

/** The sky light as 9 RGB coefficients (radiance, as three.js stores a LightProbe's). */
export function skyProbe(o = {}, out = new Array(27).fill(0)) {
  const top = hexLin(o.top ?? DEF.top, [0, 0, 0]), hor = hexLin(o.horizon ?? DEF.horizon, [0, 0, 0]);
  const hs = hexLin(o.hemiSky ?? DEF.hemiSky, [0, 0, 0]), hg = hexLin(o.hemiGround ?? DEF.hemiGround, [0, 0, 0]);
  const I = Number.isFinite(o.hemiI) ? o.hemiI : DEF.hemiI;
  const sd = o.sunDir ?? DEF.sunDir, sl = Math.hypot(sd[0], sd[1], sd[2]) || 1;
  const sx = sd[0] / sl, sy = sd[1] / sl, sz = sd[2] / sl;
  const hsL = LUM[0] * hs[0] + LUM[1] * hs[1] + LUM[2] * hs[2] || 1;
  const sky = new Array(27).fill(0), ground = new Array(27).fill(0), b = new Array(9), c = [0, 0, 0];
  for (let i = 0; i < ROWS; i++) {
    const th = ((i + 0.5) / ROWS) * Math.PI, st = Math.sin(th), y = Math.cos(th);
    const dw = (Math.PI / ROWS) * ((2 * Math.PI) / COLS) * st;
    for (let j = 0; j < COLS; j++) {
      const ph = ((j + 0.5) / COLS) * 2 * Math.PI, x = st * Math.cos(ph), z = st * Math.sin(ph);
      basis(x, y, z, b);
      if (y >= 0) {
        // the dome's gradient (render/sky.js), its colour pulled toward hemiSky, brighter toward the sun
        const t = Math.pow(y, 0.55), glow = 1 + SUN_GLOW * Math.pow(Math.max(0, x * sx + y * sy + z * sz), 6);
        for (let k = 0; k < 3; k++) {
          const g = hor[k] + (top[k] - hor[k]) * t;
          const gL = LUM[0] * (hor[0] + (top[0] - hor[0]) * t) + LUM[1] * (hor[1] + (top[1] - hor[1]) * t) + LUM[2] * (hor[2] + (top[2] - hor[2]) * t) || 1;
          c[k] = (SKY_MIX * (g / gL) + (1 - SKY_MIX) * (hs[k] / hsL)) * glow;   // (chroma only: brightness is set below)
        }
        for (let n = 0; n < 9; n++) for (let k = 0; k < 3; k++) sky[n * 3 + k] += c[k] * b[n] * dw;
      } else {
        // the ground below: lit by the sun and the sky, it sends back its own colour (uniform radiance hemiGround x I / pi
        // gives a surface facing down exactly the old hemisphere light's ground colour)
        for (let n = 0; n < 9; n++) for (let k = 0; k < 3; k++) ground[n * 3 + k] += (hg[k] * I / Math.PI) * b[n] * dw;
      }
    }
  }
  // scale the sky so a surface facing up gets the old light's brightness from the sky (hemiSky x hemiI)
  const up = irradianceAt(sky, 0, 1, 0, c), upL = LUM[0] * up[0] + LUM[1] * up[1] + LUM[2] * up[2] || 1;
  const s = (hsL * I) / upL;
  for (let i = 0; i < 27; i++) out[i] = sky[i] * s + ground[i];
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The grade: after tone mapping, before the sRGB conversion. Three things, all per pixel and cheap:
//   1. greens toward olive: the part of a colour that is greener than its red and blue gives a little to red and loses
//      a little green (Awhitu's grass was a neon green);
//   2. a little less saturation overall;
//   3. split toning: shadows slightly cool, highlights slightly warm (the sun is warm, the sky fill cool).
// Linear RGB in and out.
export const GRADE = {
  greenToRed: 0.16, greenLoss: 0.14,
  sat: 0.9,
  shadow: [0.96, 0.995, 1.07], high: [1.035, 1.0, 0.955], from: 0.05, to: 0.75,
};

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

export function gradeGLSL() {
  const G = GRADE;
  return {
    fn: `
vec3 tyreGrade( vec3 c ) {
  float gr = max( c.g - max( c.r, c.b ), 0.0 );
  c += vec3( ${f(G.greenToRed)}, ${f(-G.greenLoss)}, 0.0 ) * gr;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( vec3( l ), c, ${f(G.sat)} );
  c *= mix( ${v3(G.shadow)}, ${v3(G.high)}, smoothstep( ${f(G.from)}, ${f(G.to)}, l ) );
  return max( c, vec3( 0.0 ) );
}`,
    call: 'gl_FragColor.rgb = tyreGrade( gl_FragColor.rgb );',
  };
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/** The grade in JS: the same steps as gradeGLSL. */
export function grade(r, g, b, out = [0, 0, 0]) {
  const G = GRADE;
  const gr = Math.max(g - Math.max(r, b), 0);
  r += G.greenToRed * gr; g -= G.greenLoss * gr;
  const l = LUM[0] * r + LUM[1] * g + LUM[2] * b;
  r = l + (r - l) * G.sat; g = l + (g - l) * G.sat; b = l + (b - l) * G.sat;
  const t = smooth(G.from, G.to, l);
  out[0] = Math.max(0, r * (G.shadow[0] + (G.high[0] - G.shadow[0]) * t));
  out[1] = Math.max(0, g * (G.shadow[1] + (G.high[1] - G.shadow[1]) * t));
  out[2] = Math.max(0, b * (G.shadow[2] + (G.high[2] - G.shadow[2]) * t));
  return out;
}

/**
 * Put the grade into three.js's tone-mapping chunks: the function next to the tone-mapping functions, the call right
 * after `toneMapping()`. Every material that is tone mapped gets it; a ShaderMaterial without the include (the sky dome)
 * does not. Do this before anything is compiled. Returns true if it is in (now or from an earlier call).
 */
export function installGrade(chunks) {
  if (!chunks || typeof chunks.tonemapping_fragment !== 'string') return false;
  if (chunks.tonemapping_fragment.includes('tyreGrade(')) return true;
  const { fn, call } = gradeGLSL();
  const find = 'gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );';
  const frag = patch(chunks.tonemapping_fragment, find, find + '\n\t' + call, 'grade: tonemapping_fragment');
  const pars = patch(chunks.tonemapping_pars_fragment, 'vec3 LinearToneMapping(', fn + '\nvec3 LinearToneMapping(', 'grade: tonemapping_pars_fragment');
  if (frag === chunks.tonemapping_fragment || pars === chunks.tonemapping_pars_fragment) return false;
  chunks.tonemapping_fragment = frag;
  chunks.tonemapping_pars_fragment = pars;
  return true;
}
