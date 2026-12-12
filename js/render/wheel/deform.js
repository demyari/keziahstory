// Vertex-shader tyre deformation shared by all of one wheel's rubber materials (and its shadow depth material).
//
// Everything is computed from the vertex's world position (modelMatrix), so the shader needs no knowledge of the
// physics: the wheel centre is modelMatrix[3], the axle is modelMatrix[1] (local +Y).
//
//  1. Ground flattening. For the ground plane (n, p): each vertex belongs to a radial "column" that runs from the
//     bead (radius ri, rigid: the rim) out to the tyre's outer surface at that axial station (aDef.x, baked per vertex).
//     If the plane cuts the column, the column is compressed proportionally so its outer end lies ON the plane: tread
//     and lug tops become a flat contact patch, the carcass between lugs and the inner liner follow, the bead does
//     not move. Sidewall columns are referenced to the crown radius so the sidewall shortens under load, and every
//     vertex is pushed sideways along the axle by aDef.y (signed bulge weight, peak at mid-sidewall) times the local
//     deflection, with a smooth taper that reaches a bit beyond the patch: the loaded-tyre bulge.
//     The shown deflection is clamped to a per-wheel maximum (28 % of the section height; 5 % for a solid tyre); past
//     that the plane is simply lowered, i.e. the wheel is allowed to clip (and so is the rim: a rim strike).
//  2. Ovalisation (bare tyres): an in-plane squash by (1 - oval) along ovalAxis and stretch by (1 + oval) across it.
//     The flattening is done against the pre-image of the plane, so the patch stays flat on the ground after it.
import * as THREE from '../../../vendor/three.module.min.js';
import { patching } from '../shaderPatch.js';

export const GROUND_LIFT = 0.005;      // m: flattened vertices sit this far above the plane
export const BULGE_GAIN = 0.6;         // sidewall bulge per metre of deflection at aDef.y = 1
export const MAX_DEFLECTION = 0.28;    // most of the section height a pneumatic tyre is ever drawn squashed by
const OVAL_LIMIT = 0.45;

const PARS = /* glsl */`
uniform vec4 uWdPlane;  // xyz = unit ground normal (world), w = n.p + lift
uniform vec4 uWdOval;   // xyz = oval axis (world), w = signed amount
uniform vec4 uWdDims;   // x = bead radius, y = half width, z = max radial deflection, w = max axial deflection
uniform vec4 uWdCfg;    // x = flattening active (0/1), y = bulge gain, z = outer radius, w = unused
attribute vec2 aDef;    // x = column outer radius (m), y = signed sidewall-bulge weight
`;

const BODY = /* glsl */`
{
  vec3 wdC = modelMatrix[3].xyz;
  mat3 wdM = mat3(modelMatrix);
  float wdS2 = dot(wdM[1], wdM[1]);
  float wdS = sqrt(wdS2);
  vec3 wdAx = wdM[1] / wdS;
  vec3 wdRel = wdM * transformed;
  float wdOv = uWdOval.w;
  vec3 wdE1 = uWdOval.xyz - wdAx * dot(uWdOval.xyz, wdAx);
  float wdE1l = length(wdE1);
  if (wdE1l < 1e-4) wdOv = 0.0; else wdE1 /= wdE1l;
  vec3 wdE2 = cross(wdAx, wdE1);
  if (uWdCfg.x > 0.5) {
    vec3 wdN = uWdPlane.xyz;
    float wdHc = dot(wdN, wdC) - uWdPlane.w;                 // wheel centre above the plane
    // pre-image of the plane under the oval map
    wdN += wdOv * (wdE2 * dot(wdN, wdE2) - wdE1 * dot(wdN, wdE1));
    float wdNl = max(length(wdN), 1e-4);
    wdN /= wdNl; wdHc /= wdNl;
    float wdR = uWdCfg.z * wdS, wdRi = uWdDims.x * wdS, wdHw = uWdDims.y * wdS;
    float wdNa = dot(wdN, wdAx);
    float wdNr2 = max(0.0, 1.0 - wdNa * wdNa);
    float wdDefl = wdR * sqrt(wdNr2) + wdHw * abs(wdNa) - wdHc;   // how far the plane is inside the wheel
    float wdMax = mix(uWdDims.w, uWdDims.z, wdNr2) * wdS;
    float wdD0 = clamp(wdDefl, 0.0, wdMax);                       // deflection we show
    wdHc += max(0.0, wdDefl - wdMax);                             // the rest clips
    if (wdD0 > 0.0) {
      float wdA = dot(wdRel, wdAx);
      vec3 wdRv = wdRel - wdA * wdAx;
      float wdRad = length(wdRv);
      vec3 wdRh = wdRv / max(wdRad, 1e-5);
      float wdNrh = dot(wdN, wdRh);
      float wdSpan = max(aDef.x * wdS - wdRi, 1e-4);
      float wdK = 1.0;
      if (wdNrh < -1e-3) wdK = clamp((wdHc + wdA * wdNa + wdRi * wdNrh) / (-wdNrh * wdSpan), 0.2, 1.0);
      float wdT = max(wdRad - wdRi, 0.0);
      float wdRadNew = wdRad - wdT * (1.0 - wdK);
      float wdHt = wdHc + wdR * wdNrh + 0.6 * wdA * wdNa;         // crown height above the plane at this angle
      float wdB = 1.0 - smoothstep(-wdD0, 1.6 * wdD0 + 1e-5, wdHt);
      wdRel = wdRh * wdRadNew + wdAx * (wdA + aDef.y * wdB * wdD0 * uWdCfg.y);
      float wdH = wdHc + dot(wdN, wdRel);                         // catch-all (lying flat, bulged shoulders)
      if (wdH < 0.0) wdRel -= wdN * wdH * smoothstep(wdRi, wdRi + 0.25 * (wdR - wdRi), wdRad);
    }
  }
  wdRel += wdOv * (wdE2 * dot(wdRel, wdE2) - wdE1 * dot(wdRel, wdE1));
  transformed = (wdRel * wdM) / wdS2;
}
`;

/** Per-wheel uniform objects (shared by reference between that wheel's materials). */
export function makeDeformUniforms(spec, shape) {
  const sh = shape.sh;
  const maxRadial = sh * (spec.solid ? 0.05 : MAX_DEFLECTION);
  const maxAxial = spec.solid ? shape.W * 0.02 : Math.min(shape.W * 0.12, sh * 0.3);
  return {
    uWdPlane: { value: new THREE.Vector4(0, 1, 0, -1e6) },
    uWdOval: { value: new THREE.Vector4(1, 0, 0, 0) },
    uWdDims: { value: new THREE.Vector4(shape.ri, shape.W / 2, maxRadial, maxAxial) },
    uWdCfg: { value: new THREE.Vector4(0, BULGE_GAIN, shape.R, 0) },
  };
}

/** Add the deformation to a built-in material (Lambert/Phong/Standard/Depth). `extra(shader)` may patch further. */
export function applyDeform(material, uniforms, keySuffix = '', extra = null) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = patching(shader.vertexShader, 'tyre squash vertex' + keySuffix)
      .after('#include <common>', PARS)
      .after('#include <begin_vertex>', BODY).src;
    if (extra) extra(shader);
  };
  material.customProgramCacheKey = () => 'tyreDeform2' + keySuffix;
  return material;
}

const _ax = { x: 0, y: 0, z: 0 };

/**
 * updateWheelDeform(group, d): d = { active, px, py, pz, nx, ny, nz, bulge?, oval?, ovalAxis? } or null.
 * No allocation; a handful of uniform writes.
 */
export function updateWheelDeform(group, d) {
  const st = group && group.userData && group.userData.deform;
  if (!st) return;
  const u = st.uniforms;
  const plane = u.uWdPlane.value, cfg = u.uWdCfg.value, oval = u.uWdOval.value;
  if (d && d.active) {
    let nx = +d.nx || 0, ny = +d.ny || 0, nz = +d.nz || 0;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-6) {
      nx /= l; ny /= l; nz /= l;
      plane.set(nx, ny, nz, nx * (+d.px || 0) + ny * (+d.py || 0) + nz * (+d.pz || 0) + GROUND_LIFT);
      cfg.x = 1;
    } else cfg.x = 0;
    const b = d.bulge;
    cfg.y = BULGE_GAIN * (b == null ? 1 : Math.max(0, Math.min(1.5, +b || 0)));
  } else {
    cfg.x = 0;
  }
  let o = d && st.ovalEnabled ? +d.oval || 0 : 0;
  if (o !== 0) {
    const a = d.ovalAxis;
    if (a) {
      if (Array.isArray(a)) { _ax.x = a[0]; _ax.y = a[1]; _ax.z = a[2]; } else { _ax.x = a.x; _ax.y = a.y; _ax.z = a.z; }
      const l = Math.hypot(_ax.x, _ax.y, _ax.z);
      if (l > 1e-6) oval.set(_ax.x / l, _ax.y / l, _ax.z / l, 0); else o = 0;
    } else if (d.active) {
      oval.set(plane.x, plane.y, plane.z, 0);      // no axis given: squash against the ground normal
    } else o = 0;
  }
  oval.w = Math.max(-OVAL_LIMIT, Math.min(OVAL_LIMIT, o));
}

/**
 * CPU mirror of the shader (same maths), used by tests and by anyone who wants the deformed position of a point.
 * local: [x,y,z] in wheel space; m: THREE.Matrix4 world matrix; def: [colRadius, bulge]; u: uniforms. Returns world [x,y,z].
 */
export function deformPoint(local, m, def, u, out = [0, 0, 0]) {
  const e = m.elements;
  const C = [e[12], e[13], e[14]];
  const s2 = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], s = Math.sqrt(s2);
  const ax = [e[4] / s, e[5] / s, e[6] / s];
  let rel = [
    e[0] * local[0] + e[4] * local[1] + e[8] * local[2],
    e[1] * local[0] + e[5] * local[1] + e[9] * local[2],
    e[2] * local[0] + e[6] * local[1] + e[10] * local[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const P = u.uWdPlane.value, O = u.uWdOval.value, D = u.uWdDims.value, Cf = u.uWdCfg.value;
  let ov = O.w;
  const oa = [O.x, O.y, O.z];
  const k0 = dot(oa, ax);
  let e1 = [oa[0] - ax[0] * k0, oa[1] - ax[1] * k0, oa[2] - ax[2] * k0];
  const e1l = Math.hypot(e1[0], e1[1], e1[2]);
  if (e1l < 1e-4) ov = 0; else e1 = e1.map(v => v / e1l);
  const e2 = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]];
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  if (Cf.x > 0.5) {
    let n = [P.x, P.y, P.z];
    let hc = dot(n, C) - P.w;
    const a1 = dot(n, e1), a2 = dot(n, e2);
    n = [n[0] + ov * (e2[0] * a2 - e1[0] * a1), n[1] + ov * (e2[1] * a2 - e1[1] * a1), n[2] + ov * (e2[2] * a2 - e1[2] * a1)];
    const nl = Math.max(Math.hypot(n[0], n[1], n[2]), 1e-4);
    n = n.map(v => v / nl); hc /= nl;
    const R = Cf.z * s, ri = D.x * s, hw = D.y * s;
    const na = dot(n, ax), nr2 = Math.max(0, 1 - na * na);
    const defl = R * Math.sqrt(nr2) + hw * Math.abs(na) - hc;
    const mx = (D.w + (D.z - D.w) * nr2) * s;
    const d0 = Math.max(0, Math.min(mx, defl));
    hc += Math.max(0, defl - mx);
    if (d0 > 0) {
      const A = dot(rel, ax);
      const rv = [rel[0] - A * ax[0], rel[1] - A * ax[1], rel[2] - A * ax[2]];
      const rad = Math.hypot(rv[0], rv[1], rv[2]);
      const rh = rv.map(v => v / Math.max(rad, 1e-5));
      const nrh = dot(n, rh);
      const span = Math.max(def[0] * s - ri, 1e-4);
      let k = 1;
      if (nrh < -1e-3) k = Math.max(0.2, Math.min(1, (hc + A * na + ri * nrh) / (-nrh * span)));
      const t = Math.max(rad - ri, 0);
      const radNew = rad - t * (1 - k);
      const ht = hc + R * nrh + 0.6 * A * na;
      const b = 1 - smooth(-d0, 1.6 * d0 + 1e-5, ht);
      const an = A + def[1] * b * d0 * Cf.y;
      rel = [rh[0] * radNew + ax[0] * an, rh[1] * radNew + ax[1] * an, rh[2] * radNew + ax[2] * an];
      const h = hc + dot(n, rel);
      if (h < 0) { const w = smooth(ri, ri + 0.25 * (R - ri), rad); rel = [rel[0] - n[0] * h * w, rel[1] - n[1] * h * w, rel[2] - n[2] * h * w]; }
    }
  }
  const b1 = dot(rel, e1), b2 = dot(rel, e2);
  out[0] = C[0] + rel[0] + ov * (e2[0] * b2 - e1[0] * b1);
  out[1] = C[1] + rel[1] + ov * (e2[1] * b2 - e1[1] * b1);
  out[2] = C[2] + rel[2] + ov * (e2[2] * b2 - e1[2] * b1);
  return out;
}
