// The rural trim sheet (assets/textures/rural_trim_*): corrugated iron, macrocarpa timber and painted white boards,
// one band each down one picture, put on buildings, fences and ramps without giving their models texture
// coordinates. The picture is laid on in world space (along the wall and up it; across the top of flat faces) and
// read as detail only, the band over its own average colour, so each thing keeps its drawn colour (the palette and
// the light story stay as they are) and gains ribs, grain, nails and bolts.
//
//   trimPatch(shader, where, opts)   in a material's onBeforeCompile (after its own patches). opts.band: 'auto'
//                                    (each surface picks a band by its drawn colour: warm brown -> timber, pale ->
//                                    painted boards, anything else -> iron), or 'iron' | 'timber' | 'painted'; opts.k strength
//   trimBands()                      the bands as fractions of the picture (from assets/manifest.json), for the tests
//   loadTrim()                       starts loading the picture (once); materials pick it up when it arrives
//
// Until the picture arrives (and with no DOM) the strength uniform is 0 and the surfaces look as they did.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';
import { loadTexture, fallbackTexture, getManifest } from './assets.js';

// texture rows, bottom = 0 (three.js flips the picture so v = 0 is its bottom): from the manifest
// bands_threejs_uv_flipY_true, with a small inset so mip levels do not bleed the next band in
const BANDS = { iron: [0.6641, 1.0], timber: [0.333, 0.6641], painted: [0.0, 0.333] };
// how many metres one picture covers across, and one band up (iron ribs about 76 mm apart, planks about 150 mm)
const SCALE = { iron: [3.0, 1.0], timber: [1.8, 0.6], painted: [1.8, 0.6] };
const INSET = 0.012;

export const trimUniforms = {
  uTrim: { value: fallbackTexture('albedo') },
  uTrimMean: { value: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] },
  uTrimK: { value: 0 },
};

export function trimBands() {
  const m = getManifest();
  const b = m && m.textures && m.textures.rural_trim && m.textures.rural_trim.bands_threejs_uv_flipY_true;
  if (b) {
    if (b.corrugated_iron) BANDS.iron = [b.corrugated_iron.vMin, b.corrugated_iron.vMax];
    if (b.macrocarpa_timber) BANDS.timber = [b.macrocarpa_timber.vMin, b.macrocarpa_timber.vMax];
    if (b.painted_white_signage) BANDS.painted = [b.painted_white_signage.vMin, b.painted_white_signage.vMax];
  }
  return BANDS;
}

// a band's average colour, linear RGB, from the picture (rows counted from the top of the image)
function bandMean(img, v0, v1) {
  try {
    const N = 16, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const w = img.width, h = img.height;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, (1 - v1) * h, w, (v1 - v0) * h, 0, 0, N, N);
    const px = g.getImageData(0, 0, N, N).data;
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const s = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) { s[0] += lin(px[i]); s[1] += lin(px[i + 1]); s[2] += lin(px[i + 2]); }
    return s.map((v) => Math.max(1e-3, v / (px.length / 4)));
  } catch (e) { return null; }
}

let loading = null;
export function loadTrim(k = 0.8) {
  if (loading) return loading;
  loading = loadTexture('rural_trim', 'albedo').then((tex) => {
    if (!tex || tex.userData.fallback || !tex.image || typeof document === 'undefined') return false;
    const B = trimBands();
    const ms = ['iron', 'timber', 'painted'].map((b) => bandMean(tex.image, B[b][0], B[b][1]));
    if (ms.some((m) => !m)) return false;
    ms.forEach((m, i) => trimUniforms.uTrimMean.value[i].set(m[0], m[1], m[2]));
    trimUniforms.uTrim.value = tex;
    trimUniforms.uTrimK.value = k;
    return true;
  }).catch((e) => { console.error(e); return false; });
  return loading;
}

const f = (x) => x.toFixed(4);
function bandGlsl(name) {
  const [a, b] = BANDS[name], [su, sv] = SCALE[name];
  return `vec2(${f(a + INSET)}, ${f(b - a - 2 * INSET)}), vec2(${f(1 / su)}, ${f(1 / sv)})`;
}

const VERT_PARS = 'varying vec3 vTrimW;\nvarying vec3 vTrimN;';
const VERT_MAIN = `{
  vec4 tw = vec4(transformed, 1.0);
  vec3 tn = objectNormal;
#ifdef USE_INSTANCING
  tw = instanceMatrix * tw; tn = mat3(instanceMatrix) * tn;
#endif
  vTrimW = (modelMatrix * tw).xyz; vTrimN = normalize(mat3(modelMatrix) * tn);
}`;

function fragPars() {
  return `uniform sampler2D uTrim;
uniform vec3 uTrimMean[3];
uniform float uTrimK;
varying vec3 vTrimW;
varying vec3 vTrimN;
// one band of the trim sheet at a point on a surface, as detail (1.0 = unchanged). Along the wall and up it on walls,
// across the top on flat faces. fract() keeps it in its band; the gradients come from the unwrapped coordinates, so
// there is no seam line where it wraps.
vec3 trimBand(vec2 band, vec2 perM, vec3 mean) {
  vec3 n = normalize(vTrimN);
  vec2 q = abs(n.y) > 0.72 ? vTrimW.xz : vec2(abs(n.x) > abs(n.z) ? vTrimW.z : vTrimW.x, vTrimW.y);
  q *= perM;
  vec2 uv = vec2(q.x, band.x + band.y * fract(q.y));
  vec2 dq = vec2(1.0, band.y);
  vec3 c = textureGrad(uTrim, uv, dFdx(q) * dq, dFdy(q) * dq).rgb;
  return clamp(c / mean, 0.2, 2.6);
}
vec3 trimIron() { return trimBand(${bandGlsl('iron')}, uTrimMean[0]); }
vec3 trimTimber() { return trimBand(${bandGlsl('timber')}, uTrimMean[1]); }
vec3 trimPainted() { return trimBand(${bandGlsl('painted')}, uTrimMean[2]); }`;
}

function fragMain(band, k) {
  const kk = `(uTrimK * ${f(k)})`;
  if (band !== 'auto') {
    const fn = { iron: 'trimIron', timber: 'trimTimber', painted: 'trimPainted' }[band];
    return `if (uTrimK > 0.0) diffuseColor.rgb *= mix(vec3(1.0), ${fn}(), ${kk});`;
  }
  // which band, from the drawn colour (linear): pale and plain -> painted, warm brown -> timber, the rest -> iron
  return `if (uTrimK > 0.0) {
  vec3 dc = diffuseColor.rgb;
  float mx = max(dc.r, max(dc.g, dc.b)), mn = min(dc.r, min(dc.g, dc.b));
  float sat = (mx - mn) / max(mx, 1e-3);
  float wPaint = smoothstep(0.35, 0.55, mx) * (1.0 - smoothstep(0.12, 0.25, sat));
  float warm = step(dc.b, dc.g) * step(dc.g, dc.r);
  float wWood = warm * smoothstep(0.15, 0.3, sat) * (1.0 - smoothstep(0.65, 0.8, sat)) * (1.0 - wPaint);
  // (painted iron too: a red woolshed is red corrugated iron, so strong colours keep 60% of the ribs)
  float wIron = mix(1.0, 0.6, smoothstep(0.1, 0.25, sat)) * (1.0 - wPaint) * (1.0 - wWood) * step(0.02, mx);
  vec3 det = vec3(1.0) + (trimIron() - 1.0) * wIron + (trimTimber() - 1.0) * wWood + (trimPainted() - 1.0) * wPaint;
  diffuseColor.rgb *= mix(vec3(1.0), det, ${kk});
}`;
}

/** Put the trim sheet into a material's shader (call inside onBeforeCompile). Asserts every piece applied. */
export function trimPatch(sh, where, { band = 'auto', k = 1 } = {}) {
  Object.assign(sh.uniforms, trimUniforms);
  sh.vertexShader = patching(sh.vertexShader, `${where} trim vertex`)
    .after('#include <common>', VERT_PARS)
    .after('#include <project_vertex>', VERT_MAIN).src;
  sh.fragmentShader = patching(sh.fragmentShader, `${where} trim fragment`)
    .after('#include <common>', fragPars())
    .after('#include <color_fragment>', fragMain(band, k)).src;
}
