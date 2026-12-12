// Wheel renderer: tyre (tread + sidewalls, optional inner liner) and rim built from a wheel spec (js/data/tyres.js).
//
//   buildWheelMesh(spec)      -> THREE.Group. Axle = local +Y, centred at the origin (same convention as TyreBody).
//   updateWheelDeform(group, d)  d = { active, px, py, pz, nx, ny, nz, bulge?, oval?, ovalAxis? } | null
//   disposeWheel(group)
//
// A spec with .model (data/tyres.js wheelModelFor: the five shed wheels) is drawn from its glTF model when that has
// loaded (render/models.js): scaled to the physics tyre (the user's rule, modelKit.wheelScale: the width along the
// axle by spec.width / sectionWidth, the radius by spec.outerRadius / outerRadius), its axle turned onto +Y. Its rubber
// squashes on the ground like the built-in wheel's (aDef worked out from the model's own shape) and its rim does not:
// 2 draw calls. Without the model (Node, safe mode, a file that would not load) the wheel is built in code as below.
//
// At most 4 draw calls: tread, sidewall (+ liner), rim (everything metal/wood, one vertex-coloured material) and,
// for wire-spoked wheels, a faint shimmer disc that fades in when the spokes become thinner than a pixel.
// The rubber meshes share one set of deformation uniforms (see wheel/deform.js); the rim never deforms.
import { addRim } from './stylizedShader.js';
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';
import { Geo } from './wheel/geo.js';
import { tyreLook, tyreShape, buildTyre, sidewallScheme } from './wheel/tyre.js';
import { buildRim } from './wheel/rims.js';
import { treadTexture, sidewallTexture, envCube, spokeStreakTexture } from './wheel/textures.js';
import { makeDeformUniforms, applyDeform, updateWheelDeform, deformPoint } from './wheel/deform.js';
import { loadTexture, fallbackTexture, averageColour } from './assets.js';
import { TREAD_ART, SIDEWALL_ART } from '../data/treadArt.js';
import { modelParts, modelMeta, bakeWheel, hexLinear, liftRubber } from './modelKit.js';

export { updateWheelDeform, deformPoint };

const _c = new THREE.Color();
/** Rubber in daylight is charcoal, not black: lift an sRGB hex and return { hex, lin:[r,g,b] }. */
function lift(hex, gain, add) {
  const ch = (s) => Math.max(0, Math.min(255, Math.round((s / 255 * gain + add) * 255)));
  const out = (ch(hex >> 16 & 255) << 16) | (ch(hex >> 8 & 255) << 8) | ch(hex & 255);
  _c.setHex(out);
  return { hex: out, lin: [_c.r, _c.g, _c.b] };
}

// vertex colour alpha = specular / reflection strength
const specPatch = (shader) => {
  shader.fragmentShader = patching(shader.fragmentShader, 'wheel shine fragment').after('#include <specularmap_fragment>',
    '#ifdef USE_COLOR_ALPHA\n\tspecularStrength *= vColor.a;\n#endif').src;
};

function shimmerDisc(sh) {
  const G = new Geo();
  const segs = 40, c = [1, 1, 1, 1];
  for (let j = 0; j <= segs; j++) {
    const th = (j / segs) * Math.PI * 2, u = (j / segs) * sh.n;
    G.pvert(sh.r0, th, 0, 0, 0, 1, c, u, 0);
    G.pvert(sh.r1, th, 0, 0, 0, 1, c, u, 1);
  }
  for (let j = 0; j < segs; j++) { const a = j * 2; G.quad(a, a + 1, a + 3, a + 2); }
  const mat = new THREE.MeshLambertMaterial({
    color: sh.hex, map: spokeStreakTexture(), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
  });
  const w = sh.width;
  mat.onBeforeCompile = (shader) => {
    // fade in as a pixel grows past the spoke thickness (so it reads at distance and vanishes close up)
    shader.fragmentShader = patching(shader.fragmentShader, 'spoke shimmer fragment').after('#include <map_fragment>',
      `\tdiffuseColor.a *= smoothstep(${(w * 0.45).toFixed(5)}, ${(w * 2.6).toFixed(5)}, length(fwidth(vViewPosition)));`).src;
  };
  mat.customProgramCacheKey = () => 'wheelShimmer' + w.toFixed(5);
  const mesh = new THREE.Mesh(G.build(), mat);
  mesh.name = 'spokeShimmer';
  mesh.renderOrder = 2;
  return mesh;
}

// The photographed tread (data/treadArt.js): the picture's pattern over the tyre's own rubber colour and dirt. The
// picture runs round the tyre down its height, the tyre's tread mapping round it along U, so each wheel turns its own
// copy a quarter turn (copies share the picture on the GPU). Dividing by the picture's average colour keeps only the
// pattern: a pink tyre stays pink. Until it arrives the drawn tread stays; the flat normal map is there from the
// start so the shader is never built twice.
const TREAD_GREY = 0.67;          // (about the drawn tread's own average, so the brightness does not jump)
function dressTread(mat, art, own) {
  Promise.all([loadTexture(art.tex, 'albedo'), loadTexture(art.tex, 'normal')]).then(([a, n]) => {
    const mean = averageColour(a);
    if (own.disposed || !mean) return;
    const turn = (t) => {
      const c = t.clone(); c.userData = {};      // (its own copy: not the cache's, see render/dispose.js)
      c.center.set(0.5, 0.5); c.rotation = art.flip ? -Math.PI / 2 : Math.PI / 2;
      own.textures.push(c);
      return c;
    };
    mat.map = turn(a);
    mat.normalMap = turn(n);
    mat.color.setRGB(TREAD_GREY / mean[0], TREAD_GREY / mean[1], TREAD_GREY / mean[2]);
  }).catch((e) => console.error(e));
}

// The moulded sidewall: the relief of a picture of a whole tyre seen side on, read through a second set of texture
// coordinates that map the picture's ring onto this tyre's sidewall, bead to shoulder, whatever its proportions.
function sidewallUv(geo) {
  const p = geo.attributes.position;
  let rIn = Infinity, rOut = 0;
  for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); if (r < rIn) rIn = r; if (r > rOut) rOut = r; }
  const span = Math.max(1e-6, rOut - rIn), a = SIDEWALL_ART.inner * 0.5, b = SIDEWALL_ART.outer * 0.5;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z) || 1e-6;
    const k = (a + (b - a) * (r - rIn) / span) / r;
    uv[i * 2] = 0.5 + x * k; uv[i * 2 + 1] = 0.5 - z * k;
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}
function dressSidewall(mat, own) {
  loadTexture(SIDEWALL_ART.tex, 'normal').then((n) => {
    if (own.disposed || !n || n.userData.fallback) return;
    const c = n.clone(); c.userData = {}; c.channel = 1;
    own.textures.push(c);
    mat.normalMap = c;
  }).catch((e) => console.error(e));
}

export function buildWheelMesh(spec) {
  const fromModel = spec.model ? modelWheel(spec) : null;
  if (fromModel) return fromModel;
  const v = spec.visual || {};
  const look = tyreLook(spec);
  const shape = tyreShape(spec, look);
  const group = new THREE.Group();
  group.name = 'wheel';

  // ---- colours ----
  const tread = lift(v.tyreColor ?? 0x1c1c1e, 1.25, 0.085);
  const scheme = sidewallScheme(spec, look);
  const sideBase = scheme.style === 'plain' ? lift(v.sidewallColor ?? 0x2c2c2e, 1.0, 0.06) : lift(v.tyreColor ?? 0x1c1c1e, 1.2, 0.07);
  let sideDom = sideBase.lin;
  if (scheme.style === 'skinwall') { _c.setHex(scheme.accentHex); sideDom = [_c.r, _c.g, _c.b]; }

  // ---- geometry ----
  const gTread = new Geo({ def: true }), gSide = new Geo({ def: true });
  buildTyre(spec, look, shape, gTread, gSide, { treadColor: tread.lin, sideColor: sideDom });
  let gRim = null, rimInfo = null;
  if (spec.hasRim && v.rimStyle !== 'none') { gRim = new Geo(); rimInfo = buildRim(spec, shape, gRim); }

  // ---- materials ----
  const uniforms = makeDeformUniforms(spec, shape);
  const treadMap = treadTexture(look.texKind);
  const sideMap = sidewallTexture({
    text: v.sidewallText || spec.sizeLabel || '', brand: v.brand || 'AWHITU', style: scheme.style,
    baseHex: sideBase.hex, accentHex: scheme.accentHex, circ: Math.PI * 2 * shape.rSideMid, height: shape.sideLen,
    ridge: look.ridge, seed: (spec.name || '').length * 31 + 7,
  });
  const matTread = applyDeform(new THREE.MeshPhongMaterial({
    color: 0xffffff, vertexColors: true, map: treadMap, shininess: 12, specular: 0x3a3a3a,
  }), uniforms, 'p', specPatch);
  const matSide = applyDeform(new THREE.MeshPhongMaterial({
    color: sideMap ? 0xffffff : sideBase.hex, vertexColors: true, map: sideMap, shininess: spec.solid ? 18 : 38, specular: spec.solid ? 0x2a2a2a : 0x4c4c4c,
  }), uniforms, 'p', specPatch);
  // (Clean-Slate M3: a Fresnel rim, so the tyre reads against any ground: render/stylizedShader.js)
  addRim(matTread, 0.55); addRim(matSide, 0.5);
  const matDepth = applyDeform(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uniforms, 'd');

  const own = { textures: sideMap ? [sideMap] : [], materials: [matTread, matSide, matDepth], disposed: false };
  const art = look.art ? TREAD_ART[look.art] : null;
  if (art) {
    matTread.normalMap = fallbackTexture('normal');
    matTread.normalScale.setScalar(0.9 * (1 - (art.wear || 0)));
    dressTread(matTread, art, own);
  }
  // (its own flat stand-in: the shared one must stay on the first texture coordinates)
  const flatSide = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
  flatSide.channel = 1; flatSide.needsUpdate = true;
  own.textures.push(flatSide);
  matSide.normalMap = flatSide;
  matSide.normalScale.setScalar(0.7);
  dressSidewall(matSide, own);
  let tris = 0, draws = 0;
  const addRubber = (G, mat, name) => {
    const geo = G.build();
    geo.boundingSphere.radius *= 1.5;            // ovalisation / bulge can move vertices outside the rest shape
    const m = new THREE.Mesh(geo, mat);
    m.name = name; m.castShadow = true; m.customDepthMaterial = matDepth;
    group.add(m); tris += G.triangles; draws++;
    return m;
  };
  addRubber(gTread, matTread, 'tread');
  sidewallUv(addRubber(gSide, matSide, 'sidewall').geometry);

  if (gRim) {
    const env = envCube();
    const matRim = new THREE.MeshPhongMaterial({
      color: 0xffffff, vertexColors: true, shininess: rimInfo.shininess, specular: rimInfo.specular,
      envMap: env, combine: THREE.MixOperation, reflectivity: env ? rimInfo.reflectivity : 0,
    });
    addRim(matRim, 0.6);
    matRim.onBeforeCompile = specPatch;
    matRim.customProgramCacheKey = () => 'wheelRim1';
    own.materials.push(matRim);
    const m = new THREE.Mesh(gRim.build(), matRim);
    m.name = 'rim'; m.castShadow = true;
    group.add(m); tris += gRim.triangles; draws++;
    if (rimInfo.shimmer) {
      const s = shimmerDisc(rimInfo.shimmer);
      own.materials.push(s.material);
      group.add(s); tris += s.geometry.index.count / 3; draws++;
    }
  }

  { const w = addWeights(group, spec, shape, own); tris += w.tris; draws += w.draws; }

  group.userData.deform = { uniforms, ovalEnabled: !spec.hasRim };
  group.userData.own = own;
  group.userData.wheel = {
    triangles: tris, drawCalls: draws,
    outerRadius: shape.R, width: shape.W,
    maxDeflection: uniforms.uWdDims.value.z,
    hubHalfWidth: rimInfo ? rimInfo.hubHalfWidth : 0,       // > width / 2 on spoked bike wheels: the hub sticks out
    treadLayout: look.layout || look.texKind,
    treadArt: look.art,
  };
  return group;
}

/** Lumps of lead where the physics has them (the lopsided lump is on the wheel's local +X). */
// ---- lead on the wheel (1.39): curved, chamfered arcs of dark satin lead-zinc that follow the rim, all of them in one
// indexed geometry and one draw call (they were up to eight plain boxes). Seated against the inside of the rim's barrel
// (or round the inside of the crown on a bare tyre), never out past the tyre.
//   lopsided  one ~70 degree arc on the outer face
//   wobble    two ~55 degree arcs, opposite each other on opposite faces
//   balanced  four ~45 degree arcs evenly round, on alternating faces
const LEAD_DENSITY = 11340;                     // kg / m^3
const LEAD_HEX = 0x596068;
const SEC = [[1, 0.62], [0.62, 1], [-0.62, 1], [-1, 0.62], [-1, -0.62], [-0.62, -1], [0.62, -1], [1, -0.62]];   // chamfered box, (u, v) in half sizes

/** Where the lead goes for this spec: [{ a0 (start angle), span, face (-1, 0, 1), r (centre radius), t (radial), w (axial), y }] or []. */
export function weightArcs(spec, shape) {
  const wt = spec && spec.weights;
  if (!wt || !(wt.mass > 0) || wt.kind === 'none') return [];
  const D = Math.PI / 180;
  const plan = wt.kind === 'lopsided' ? [[0, 70, 1, 1]]
    : wt.kind === 'wobble' ? [[0, 55, 1, 0.5], [180, 55, -1, 0.5]]
      : [0, 90, 180, 270].map((c, i) => [c, 45, i % 2 ? -1 : 1, 0.25]);
  const R = spec.outerRadius, ri = spec.innerRadius, sh = spec.sectionHeight;
  const hasRim = !!spec.hasRim;
  const halfIn = hasRim ? Math.max(0.01, (shape && shape.rimW ? shape.rimW : spec.rimWidth || spec.width * 0.7) / 2) : spec.width * 0.42;
  const seat = hasRim ? ri * 0.955 : ri + sh * 0.62;                 // the surface it sits against (its outer face)
  return plan.map(([c, deg, face, share]) => {
    const span = deg * D, rMid = Math.max(0.02, seat - 0.02);
    const area = (wt.mass * share / LEAD_DENSITY) / (rMid * span) * 1.18;   // (the chamfers and tapered ends lose a little)
    let t = Math.sqrt(area / 2.2), w = 2.2 * t;
    t = Math.min(t, hasRim ? ri * 0.28 : sh * 0.45);                    // never a lump that fills the wheel
    w = Math.min(w, hasRim ? halfIn * 1.1 : spec.width * 0.55);
    const r = Math.min(seat - t / 2, R - t / 2 - 0.002);                // (and never out past the tyre)
    const y = face * Math.max(0, (hasRim ? halfIn * 0.62 : spec.width * 0.22) - w / 2 + (hasRim ? w * 0.35 : 0));
    return { a0: c * D - span / 2, span, face, r, t, w, y: Math.max(-halfIn, Math.min(halfIn, y)) };
  });
}

/** The arcs as one indexed BufferGeometry (position, normal, color, uv), wound outward. */
export function weightGeometry(arcs) {
  const pos = [], nor = [], uv = [], idx = [];
  const lead = new THREE.Color(LEAD_HEX);
  const STEPS_PER_RAD = 10;
  const push = (x, y, z, nx, ny, nz, u, v) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v); return pos.length / 3 - 1; };
  // a triangle, turned so that its face points the way its vertices' normals do (outward)
  const tri = (a, b, c) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = nor[a * 3] + nor[b * 3] + nor[c * 3], ny = nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1], nz = nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2];
    if (cx * nx + cy * ny + cz * nz >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  for (const A of arcs) {
    const n = Math.max(6, Math.ceil(A.span * STEPS_PER_RAD * Math.max(1, A.r * 3)));
    const rings = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n, ang = A.a0 + A.span * f;
      // tapered ends: thinner and a little narrower over the last sixth at each end, seat kept against the barrel
      const e = Math.min(f, 1 - f) / 0.17, k = e >= 1 ? 1 : 0.45 + 0.55 * e * e * (3 - 2 * e);
      const ht = A.t / 2 * k, hw = A.w / 2 * (0.82 + 0.18 * k), rc = A.r + (A.t / 2 - ht);
      const ca = Math.cos(ang), sa = -Math.sin(ang);
      const ring = [];
      for (let j = 0; j < SEC.length; j++) {
        const [su, sv] = SEC[j];
        const ru = rc + su * ht, yy = A.y + sv * hw;
        let nu = su / Math.max(1e-4, ht), nv = sv / Math.max(1e-4, hw);
        const l = Math.hypot(nu, nv) || 1; nu /= l; nv /= l;
        ring.push(push(ca * ru, yy, sa * ru, ca * nu, nv, sa * nu, f, j / SEC.length));
      }
      rings.push({ ring, ang, rc, ht, hw });
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < SEC.length; j++) {
      const j1 = (j + 1) % SEC.length, a = rings[i].ring[j], b = rings[i + 1].ring[j], c = rings[i + 1].ring[j1], d = rings[i].ring[j1];
      tri(a, b, c); tri(a, c, d);
    }
    // the two end caps, flat, facing along the arc
    for (const [R0, dir] of [[rings[0], -1], [rings[n], 1]]) {
      const tx = -Math.sin(R0.ang) * dir, tz = -Math.cos(R0.ang) * dir;      // d/d(angle) of (cos a, -sin a), times dir
      const ca = Math.cos(R0.ang), sa = -Math.sin(R0.ang);
      const mid = push(ca * R0.rc, A.y, sa * R0.rc, tx, 0, tz, dir > 0 ? 1 : 0, 0.5);
      const cap = SEC.map(([su, sv], j) => push(ca * (R0.rc + su * R0.ht), A.y + sv * R0.hw, sa * (R0.rc + su * R0.ht), tx, 0, tz, dir > 0 ? 1 : 0, j / SEC.length));
      for (let j = 0; j < cap.length; j++) tri(mid, cap[j], cap[(j + 1) % cap.length]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const col = new Float32Array(pos.length);
  for (let i = 0; i < col.length; i += 3) { col[i] = lead.r; col[i + 1] = lead.g; col[i + 2] = lead.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function addWeights(group, spec, shape, own) {
  const arcs = weightArcs(spec, shape);
  if (!arcs.length) return { tris: 0, draws: 0 };
  const geo = weightGeometry(arcs);
  const mat = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, shininess: 28, specular: 0x3c4046 });   // dark satin lead-zinc
  own.materials.push(mat);
  const lead = new THREE.Mesh(geo, mat);
  lead.name = 'weight'; lead.castShadow = true;
  group.add(lead);
  return { tris: geo.index.count / 3, draws: 1 };
}

/** The wheel from its glTF model (spec.model), or null if the model is not loaded. */
function modelWheel(spec) {
  const id = spec.model.id, parts = modelParts(id), meta = modelMeta(id);
  if (!parts || !meta || !(spec.outerRadius > 0) || !(spec.width > 0)) return null;
  const m = spec.model;
  const rubber = (h) => (h == null ? null : liftRubber(hexLinear(h)));
  const B = bakeWheel(parts, meta, spec.width, spec.outerRadius, { tread: rubber(m.tread), wall: rubber(m.wall), rim: m.rim == null ? null : hexLinear(m.rim) });
  const group = new THREE.Group();
  group.name = 'wheel';
  // the squash: the model's own bead and lug tops (scaled), so the lugs, not the carcass, meet the ground
  const shape = { ri: B.bead, R: B.outer, W: B.halfWidth * 2, sh: Math.max(0.01, B.outer - B.bead) };
  const uniforms = makeDeformUniforms(spec, shape);
  const matTread = applyDeform(new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, shininess: 14, specular: 0x343434 }), uniforms, 'p', specPatch);
  addRim(matTread, 0.55);
  const matDepth = applyDeform(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uniforms, 'd');
  const env = envCube();
  const matRim = new THREE.MeshPhongMaterial({
    color: 0xffffff, vertexColors: true, shininess: 60, specular: 0x8a8a8a,
    envMap: env, combine: THREE.MixOperation, reflectivity: env ? 0.28 : 0,
  });
  addRim(matRim, 0.6);
  matRim.onBeforeCompile = specPatch;
  matRim.customProgramCacheKey = () => 'wheelRimModel1';
  const own = { textures: [], materials: [matTread, matDepth, matRim], disposed: false };
  const geo = (b, def) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(b.col, 3));
    if (def) g.setAttribute('aDef', new THREE.BufferAttribute(def, 2));
    g.computeBoundingSphere();
    return g;
  };
  const tread = new THREE.Mesh(geo(B.rubber, B.rubber.def), matTread);
  tread.geometry.boundingSphere.radius *= 1.5;            // (the squash can move vertices outside the rest shape)
  tread.name = 'tread'; tread.castShadow = true; tread.customDepthMaterial = matDepth;
  group.add(tread);
  let tris = B.rubber.count / 3, draws = 1;
  if (B.rim.count) {
    const rim = new THREE.Mesh(geo(B.rim, null), matRim);
    rim.name = 'rim'; rim.castShadow = true;
    group.add(rim); tris += B.rim.count / 3; draws++;
  }
  { const w = addWeights(group, spec, { rimW: spec.rimWidth }, own); tris += w.tris; draws += w.draws; }
  group.userData.deform = { uniforms, ovalEnabled: !spec.hasRim };
  group.userData.own = own;
  group.userData.wheel = {
    triangles: tris, drawCalls: draws,
    outerRadius: spec.outerRadius, width: spec.width,
    maxDeflection: uniforms.uWdDims.value.z, hubHalfWidth: 0,
    treadLayout: 'model', treadArt: null,
    model: id, modelOuter: B.outer, modelHalfWidth: B.halfWidth, modelBead: B.bead,
  };
  return group;
}

export function disposeWheel(group) {
  if (!group) return;
  group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  const own = group.userData && group.userData.own;
  if (own) {
    own.disposed = true;
    for (const m of own.materials) m.dispose();
    for (const t of own.textures) t.dispose();
    own.materials.length = 0; own.textures.length = 0;
  }
}
