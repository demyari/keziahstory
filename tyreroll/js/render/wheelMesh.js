// Wheel renderer: tyre (tread + sidewalls, optional inner liner) and rim built from a wheel spec (js/data/tyres.js).
//
//   buildWheelMesh(spec)      -> THREE.Group. Axle = local +Y, centred at the origin (same convention as TyreBody).
//   updateWheelDeform(group, d)  d = { active, px, py, pz, nx, ny, nz, bulge?, oval?, ovalAxis? } | null
//   disposeWheel(group)
//
// At most 4 draw calls: tread, sidewall (+ liner), rim (everything metal/wood, one vertex-coloured material) and,
// for wire-spoked wheels, a faint shimmer disc that fades in when the spokes become thinner than a pixel.
// The rubber meshes share one set of deformation uniforms (see wheel/deform.js); the rim never deforms.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';
import { Geo } from './wheel/geo.js';
import { tyreLook, tyreShape, buildTyre, sidewallScheme } from './wheel/tyre.js';
import { buildRim } from './wheel/rims.js';
import { treadTexture, sidewallTexture, envCube, spokeStreakTexture } from './wheel/textures.js';
import { makeDeformUniforms, applyDeform, updateWheelDeform, deformPoint } from './wheel/deform.js';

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

export function buildWheelMesh(spec) {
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
  const matDepth = applyDeform(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uniforms, 'd');

  const own = { textures: sideMap ? [sideMap] : [], materials: [matTread, matSide, matDepth] };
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
  addRubber(gSide, matSide, 'sidewall');

  if (gRim) {
    const env = envCube();
    const matRim = new THREE.MeshPhongMaterial({
      color: 0xffffff, vertexColors: true, shininess: rimInfo.shininess, specular: rimInfo.specular,
      envMap: env, combine: THREE.MixOperation, reflectivity: env ? rimInfo.reflectivity : 0,
    });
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

  // ---- wheel weights: lumps of lead where the physics has them (the lopsided lump is on the wheel's local +X) ----
  const wt = spec.weights;
  if (wt && wt.mass > 0 && wt.kind !== 'none') {
    const matLead = new THREE.MeshPhongMaterial({ color: 0x8d9299, shininess: 60, specular: 0x666666 });
    own.materials.push(matLead);
    const spots = wt.kind === 'lopsided' ? [[0, 1, 1]]
      : wt.kind === 'wobble' ? [[0, 1, 0.5], [Math.PI, -1, 0.5]]
        : Array.from({ length: 8 }, (_, i) => [i * Math.PI / 4, i % 2 ? 1 : -1, 1 / 8]);
    for (const [ang, face, share] of spots) {
      // a block of lead of the right volume (11.3 t per cubic metre), longer round the rim than it is thick
      const k = Math.cbrt((wt.mass * share) / 11340 / (2.4 * 0.8));
      const a = 2.4 * k, b = 0.8 * k, c = k;
      const lump = new THREE.Mesh(new THREE.BoxGeometry(b, c, a), matLead);
      const r = Math.max(b / 2, wt.radius - b / 2), y = face * Math.max(0, shape.W * 0.5 * (spec.hasRim ? 0.62 : 0.3) - c / 2 + (spec.hasRim ? c * 0.6 : 0));
      lump.position.set(Math.cos(ang) * r, y, -Math.sin(ang) * r);
      lump.rotation.y = ang;
      lump.name = 'weight'; lump.castShadow = true;
      group.add(lump); tris += 12; draws++;
    }
  }

  group.userData.deform = { uniforms, ovalEnabled: !spec.hasRim };
  group.userData.own = own;
  group.userData.wheel = {
    triangles: tris, drawCalls: draws,
    outerRadius: shape.R, width: shape.W,
    maxDeflection: uniforms.uWdDims.value.z,
    hubHalfWidth: rimInfo ? rimInfo.hubHalfWidth : 0,       // > width / 2 on spoked bike wheels: the hub sticks out
    treadLayout: look.layout || look.texKind,
  };
  return group;
}

export function disposeWheel(group) {
  if (!group) return;
  group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  const own = group.userData && group.userData.own;
  if (own) {
    for (const m of own.materials) m.dispose();
    for (const t of own.textures) t.dispose();
    own.materials.length = 0; own.textures.length = 0;
  }
}
