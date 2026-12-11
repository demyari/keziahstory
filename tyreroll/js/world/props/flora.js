// Trees and bushes. Trees have a trunk (a solid cylinder) and a canopy; bushes are a soft ball a tyre ploughs through.
//
// What a tyre does to them:
//  * every hit bends the tree away from the tyre; it springs back and sways (a cabbage tree whips, a macrocarpa
//    barely nods), and leaves come out of it (props.fx 'leaves'); apples and pine cones drop; now and then a possum;
//  * a tree is FELLED when one hit delivers more push than it can take (fell, N·s: a mānuka goes down to a truck
//    wheel, a pine only to an earthmover tyre). Until then the trunk is solid; the moment it gives, the tyre is
//    let through, having lost that much momentum, and the tree goes over in the direction it was pushed;
//  * bushes and the scrubbier trees burn (see fire.js) and are left charred.
import { THREE, Rng, rampKeepOut } from './util.js';
import { patch, patching } from '../../render/shaderPatch.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

// trunkR: trunk radius (m) at the middle height; h: height range; trunkFrac: solid trunk as a share of the height;
// fell: push (N·s) that fells one of middle height; f: sway (Hz); bend: lean (rad) at the point of going;
// leaf: colour of what falls out; drop: what else falls out; flam: burns (seconds)
export const TREE_SPECIES = {
  pine: { name: 'Radiata pine', trunkR: 0.3, h: [16, 23], trunkFrac: 0.9, color: 0x5a4632, fell: 16000, f: 0.55, bend: 0.1, leaf: 0x35522e, drop: 'cones', flam: 9 },
  macrocarpa: { name: 'Macrocarpa', trunkR: 0.45, h: [11, 15], trunkFrac: 0.55, color: 0x4f3d2c, fell: 32000, f: 0.5, bend: 0.07, leaf: 0x2b4126, possum: 0.1 },
  pohutukawa: { name: 'Pōhutukawa', trunkR: 0.38, h: [8, 12], trunkFrac: 0.5, color: 0x5b4a3c, fell: 26000, f: 0.6, bend: 0.07, leaf: 0xb5122a, possum: 0.12 },
  totara: { name: 'Tōtara', trunkR: 0.42, h: [12, 17], trunkFrac: 0.55, color: 0x6a4a36, fell: 30000, f: 0.5, bend: 0.07, leaf: 0x4a5d2a, possum: 0.12 },
  cabbage: { name: 'Cabbage tree (tī kōuka)', trunkR: 0.13, h: [4, 7], trunkFrac: 0.9, color: 0x857560, fell: 1500, f: 1.5, bend: 0.3, leaf: 0x8a9a4a, flam: 6 },
  poplar: { name: 'Lombardy poplar', trunkR: 0.2, h: [14, 20], trunkFrac: 0.35, color: 0x7a715f, fell: 6000, f: 0.7, bend: 0.16, leaf: 0xa9b84a },
  willow: { name: 'Weeping willow', trunkR: 0.32, h: [7, 10], trunkFrac: 0.45, color: 0x5f5444, fell: 14000, f: 0.7, bend: 0.1, leaf: 0x9fb85a },
  nikau: { name: 'Nīkau palm', trunkR: 0.12, h: [6, 9], trunkFrac: 0.85, color: 0x7b8a5e, fell: 2200, f: 1.1, bend: 0.25, leaf: 0x3f6b34 },
  kowhai: { name: 'Kōwhai', trunkR: 0.1, h: [4, 6], trunkFrac: 0.5, color: 0x6b5a45, fell: 1100, f: 1.4, bend: 0.3, leaf: 0xe8c21a },
  apple: { name: 'Apple tree', trunkR: 0.1, h: [3, 4.2], trunkFrac: 0.45, color: 0x5d4a3a, fell: 1300, f: 1.6, bend: 0.3, leaf: 0x4f7a2e, drop: 'apples' },
  manuka: { name: 'Mānuka', trunkR: 0.06, h: [3, 5], trunkFrac: 0.6, color: 0x4a3c30, fell: 420, f: 1.8, bend: 0.4, leaf: 0xe8e4d8, flam: 7 },
  ponga: { name: 'Ponga (silver fern)', trunkR: 0.11, h: [3, 6], trunkFrac: 0.88, color: 0x3a2e24, fell: 700, f: 1.4, bend: 0.3, leaf: 0x4f8a3a },
  deadTree: { name: 'Dead tree', trunkR: 0.16, h: [5, 8], trunkFrac: 0.8, color: 0x8d8778, fell: 600, f: 1.2, bend: 0.12, leaf: 0x8d8778, flam: 8 },
  // bushes
  gorse: { name: 'Gorse', bush: true, h: [1.4, 2.4], leaf: 0xe0b81c, flam: 6, w: 1.3 },
  flax: { name: 'Flax (harakeke)', bush: true, h: [1.5, 2.4], leaf: 0x5a7a34, flam: 8, w: 1.25 },
  toetoe: { name: 'Toetoe', bush: true, h: [1.8, 2.8], leaf: 0xe6dcb4, flam: 5, w: 1.0 },
  hebe: { name: 'Hebe', bush: true, h: [0.9, 1.5], leaf: 0x9a6ac8, flam: 7, w: 1.5 },
  // the other places (world/areas.js). (Added after the rest: a species' place in this list seeds its shape.)
  sugi: { name: 'Sugi cedar', trunkR: 0.34, h: [20, 30], trunkFrac: 0.92, color: 0x6a4030, fell: 22000, f: 0.5, bend: 0.08, leaf: 0x24402a, w: 0.55 },
  bamboo: { name: 'Bamboo', trunkR: 0.07, h: [9, 14], trunkFrac: 0.8, color: 0x8aa04a, fell: 900, f: 1.6, bend: 0.45, leaf: 0x7a9a3a, flam: 5, w: 0.6 },
  momiji: { name: 'Japanese maple', trunkR: 0.16, h: [5, 8], trunkFrac: 0.4, color: 0x4a3a32, fell: 5000, f: 1.0, bend: 0.15, leaf: 0xc8321e, w: 1.3 },
  kaki: { name: 'Persimmon tree', trunkR: 0.14, h: [4.5, 6.5], trunkFrac: 0.45, color: 0x4a3c30, fell: 3000, f: 1.2, bend: 0.2, leaf: 0x8a6a2a, drop: 'kaki' },
  blackPine: { name: 'Black pine', trunkR: 0.26, h: [8, 13], trunkFrac: 0.55, color: 0x4a3a30, fell: 12000, f: 0.7, bend: 0.1, leaf: 0x2a4428, w: 1.4 },
  rhododendron: { name: 'Rhododendron (lali gurans)', trunkR: 0.2, h: [5, 9], trunkFrac: 0.4, color: 0x5a4a40, fell: 6000, f: 1.0, bend: 0.15, leaf: 0x3a5a2e, w: 1.2, flam: 9 },
  deodar: { name: 'Himalayan cedar', trunkR: 0.36, h: [16, 24], trunkFrac: 0.85, color: 0x5a4636, fell: 20000, f: 0.55, bend: 0.08, leaf: 0x3a5a44, w: 0.8 },
  alder: { name: 'Nepal alder', trunkR: 0.22, h: [10, 15], trunkFrac: 0.5, color: 0x8a8478, fell: 9000, f: 0.8, bend: 0.12, leaf: 0x4e7034, w: 0.9 },
  beech: { name: 'Red beech', trunkR: 0.36, h: [14, 20], trunkFrac: 0.5, color: 0x3e3430, fell: 24000, f: 0.55, bend: 0.08, leaf: 0x2e4a26, w: 1.1, possum: 0.1 },
  kanuka: { name: 'Kānuka', trunkR: 0.12, h: [6, 10], trunkFrac: 0.6, color: 0x6a5a48, fell: 2200, f: 1.3, bend: 0.25, leaf: 0x56663e, w: 0.9, flam: 7 },
  // (Fuji, 1.28: clipped in rows round the hills. Last, so that no other species' shape changes)
  tea: { name: 'Tea bush', bush: true, h: [0.8, 1.1], leaf: 0x2f5e26, flam: 6, w: 1.7 },
};

/**
 * How high the drawn trunk goes, as a share of the tree's height (Phase 5). The trunk you see carries on up past the
 * solid part (trunkFrac, the collider, unchanged) into the middle of the crown, so that no crown floats over the end of
 * its trunk; a species not listed stops at trunkFrac. Costs no triangles: it is the same trunk, drawn taller.
 */
export const TRUNK_TOP = {
  pine: 0.98, macrocarpa: 0.76, pohutukawa: 0.66, totara: 0.86, poplar: 0.8, willow: 0.85, nikau: 0.86, kowhai: 0.9,
  apple: 0.74, manuka: 0.76, ponga: 0.88, sugi: 0.92, bamboo: 0.9, momiji: 0.74, kaki: 0.76, rhododendron: 0.74,
  deodar: 0.94, alder: 0.84, beech: 0.76, kanuka: 0.8,
};

const WOODY = { mu: 0.6, restitution: 0.2, stiffness: 8.0e5, damping: 6.0e3 };
const BUSH = { mu: 0.9, restitution: 0.05, stiffness: 2.5e4, damping: 5.0e3 };

export const AWARD_FELLED = { key: 'treeFelled', pts: 200, hit: 'Timber!', line: 'Trees felled', group: 'nature', destructive: true };
export const AWARD_POSSUM = { key: 'possum', pts: 120, hit: 'Possum evicted!', line: 'Possums evicted', group: 'animal' };

function treeOnContact(info) { this._sys._treeHit(this, info); }
/** A fast tyre goes through a tree as through a building (1.26, physics/tyreBody.js TUNING.give): it comes down, the
 *  way the tyre was going. Not on the watching phone: the thrower's phone says what fell. */
// (giveFrac 0.12 on the trunk, half a building's: snapping a trunk takes less than flattening a house)
function treeOnGive(c, dx, dz) {
  const S = c._sys, t = c._t;
  if (S.props.puppet || !t || t.felled || !t.fellJ) return false;
  t.Jx = dx || 1e-3; t.Jz = dz; S._wake(t); S._fell(t);
  return true;
}

// ---------------------------------------------------------------- how they are drawn
// Every species is one small mesh, one unit tall (scaled by the tree's height), base at the ground. The look comes
// from four things (see docs: stylised foliage is shaded as one soft mass, not as a pile of facets):
//  * canopies are clusters of lumpy blobs, never one squashed ball, so the outline is that of the species;
//  * normals are bent toward a sphere round the whole crown (with a little of each facet left in), so a crown is lit
//    as one rounded mass, bright on top and on the sunny side;
//  * vertex colours run dark underneath and inside to light and yellower on top (painted-in ambient occlusion),
//    with flowers, fruit and dead leaves flecked in;
//  * palms, ferns, flax and toetoe are fans of leaf blades, and the crown sways a little in the wind (vertex shader).
const WIND = { value: 0 };
let _leafMats = null;
function leafMaterials() {
  if (_leafMats) return _leafMats;
  // amp: how far the top sways; bob: how far the ends of the boughs and fronds lift and fall; wrap: how far round the shaded side the sun still reaches (light through leaves);
  // dapple: leaves and flowers are speckled on in the fragment shader (no triangles, and it fades to an even tone
  // when the speckles get smaller than a pixel, so far trees do not twinkle)
  const foliage = (m, amp, bob, wrap, dapple) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = WIND;
      sh.vertexShader = patching(sh.vertexShader, 'foliage vertex')
        .before('#include <common>', `uniform float uWind;
          ${dapple ? 'attribute vec4 aFlower; attribute vec3 aSpeck; varying vec4 vFlower; varying vec3 vSpeck;' : ''}`)
        .after('#include <begin_vertex>', `
          #ifdef USE_INSTANCING
            float fph = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.47;
          #else
            float fph = 0.0;
          #endif
          #ifdef USE_INSTANCING
            float fup = clamp( normalize( instanceMatrix[1].xyz ).y, 0.0, 1.0 );    // (a felled tree lies still)
          #else
            float fup = 1.0;
          #endif
          float fsw = position.y * position.y * ${amp.toFixed(4)} * fup * fup;
          transformed.x += sin(uWind * 1.25 + fph + position.y * 2.0) * fsw;
          transformed.z += cos(uWind * 0.95 + fph * 1.7) * fsw * 0.8;
          transformed.y += sin(uWind * 1.9 + fph + position.x * 9.0 + position.z * 7.0) * length(position.xz) * ${bob.toFixed(4)} * fup;
          ${dapple ? `vFlower = aFlower; vSpeck = aSpeck;
          #ifdef USE_INSTANCING_COLOR
            vFlower.rgb *= instanceColor.rgb;
          #endif` : ''}`).src;
      // light reaches a little way round the shaded side of a tree: the lighting chunk itself, with one line changed
      const lit = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
      const wrapped = patch(THREE.ShaderChunk.lights_lambert_pars_fragment, lit,
        `float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + ${wrap.toFixed(2)} ) / ${(1 + wrap).toFixed(2)} );`, 'foliage light wrap (lights_lambert_pars_fragment)');
      if (wrapped) sh.fragmentShader = patch(sh.fragmentShader, '#include <lights_lambert_pars_fragment>', wrapped, 'foliage fragment');
      if (dapple) {
        sh.fragmentShader = patching(sh.fragmentShader, 'foliage dapple fragment')
          .before('#include <common>', `varying vec4 vFlower; varying vec3 vSpeck;
            float floraHash( vec3 c ) { return fract( sin( dot( c, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }`)
          .after('#include <color_fragment>', `
            {
              float fpx = length( fwidth( vSpeck ) );                       // speckle cells per pixel
              float fnear = clamp( 1.5 - fpx, 0.0, 1.0 );
              float fleaf = floraHash( floor( vSpeck * 0.45 + 7.3 ) );      // clumps of leaf: a little lighter, a little darker
              diffuseColor.rgb *= 1.0 + ( fleaf - 0.5 ) * 0.22 * clamp( 1.5 - fpx * 0.45, 0.0, 1.0 );
              if ( vFlower.a > 0.004 ) {
                float fh = floraHash( floor( vSpeck ) );
                float fon = mix( vFlower.a * 0.8, step( fh, vFlower.a ), fnear );
                diffuseColor.rgb = mix( diffuseColor.rgb, vFlower.rgb * ( 0.82 + 0.36 * fract( fh * 57.3 ) ), fon );
              }
            }`).src;
      }
    };
    m.customProgramCacheKey = () => `flora${amp}:${bob}:${wrap}:${dapple}`;
    return m;
  };
  _leafMats = {
    bark: new THREE.MeshLambertMaterial({ vertexColors: true }),
    leaf: foliage(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.006, 0.012, 0.45, true),
    blade: foliage(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 0.008, 0.035, 0.6, false),
  };
  return _leafMats;
}

const hexc = (h) => { _c.setHex(h); return [_c.r, _c.g, _c.b]; };
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vmix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vmul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// triangles with a colour and a normal of their own at every corner (and, for flowers, a colour and how thick they are)
const NOFLOWER = [0, 0, 0, 0];
class Leafy {
  constructor() {
    this.pos = []; this.col = []; this.nor = []; this.flw = []; this.freq = [30, 30, 30];
    // what the tree is made of, kept for the tests (flora-visuals.test.mjs): wood [{ a, b, r0, r1 }], foliage [{ kind, c, ... }]
    this.wood = []; this.foliage = []; this.caps = [];
  }
  tri(a, b, c, ca, cb, cc, na, nb, nc, fa = NOFLOWER, fb = NOFLOWER, fc = NOFLOWER) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    this.nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
    this.flw.push(fa[0], fa[1], fa[2], fa[3], fb[0], fb[1], fb[2], fb[3], fc[0], fc[1], fc[2], fc[3]);
  }
  get triangles() { return this.pos.length / 9; }
  /** speckles: true for a crown drawn with the speckled-leaf material (it needs the two extra attributes) */
  build(speckles = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (speckles) {
      g.setAttribute('aFlower', new THREE.Float32BufferAttribute(this.flw, 4));
      // (the speckle grid is turned askew of the tree, so that its cells do not show as squares on the upright faces)
      const sp = [], f = this.freq, P = this.pos;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i] * f[0], y = P[i + 1] * f[1], z = P[i + 2] * f[2];
        sp.push(0.8 * x + 0.36 * y - 0.48 * z, -0.6 * x + 0.48 * y - 0.64 * z, 0.8 * y + 0.6 * z);
      }
      g.setAttribute('aSpeck', new THREE.Float32BufferAttribute(sp, 3));
    }
    g.computeBoundingSphere();
    g.userData.wood = this.wood; g.userData.foliage = this.foliage; g.userData.caps = this.caps;
    return g;
  }
}

/**
 * Is (x, y, z) inside blob f, s of the way out (1: the blob's nominal surface)? A blob is an ellipsoid, squashed by
 * f.flat underneath (its nominal shape; the drawn one is lumpy about it). For the tests.
 */
export function insideBlob(f, x, y, z, s = 1) {
  const dx = (x - f.c[0]) / f.r[0], dz = (z - f.c[2]) / f.r[2], dyr = y - f.c[1];
  const dy = dyr / (dyr < 0 ? f.r[1] * (1 - f.flat) : f.r[1]);
  return dx * dx + dy * dy + dz * dz < s * s;
}

const _ico = {};
function icoDirs(d) {
  if (_ico[d]) return _ico[d];
  if (d === 1) return (_ico[d] = pentakis());
  const g = d === 0.5 ? new THREE.OctahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, d), p = g.attributes.position, out = [];
  for (let i = 0; i < p.count; i++) out.push(vnorm([p.getX(i), p.getY(i), p.getZ(i)]));
  g.dispose();
  return (_ico[d] = out);
}

/**
 * The big round crowns (detail 1): a pentakis dodecahedron, 60 faces (Phase 5: an icosahedron split once was 80, and the
 * 20 saved on each go into the boughs and the trunks). Every corner of the icosahedron and the middle of every one of its
 * faces, pushed out onto the ball; each of its faces is then three. Corners as triangle lists, like icoDirs.
 */
function pentakis() {
  const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, out = [];
  for (let i = 0; i < p.count; i += 3) {
    const a = [p.getX(i), p.getY(i), p.getZ(i)], b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], c = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
    const m = vnorm([a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]]), A = vnorm(a), B = vnorm(b), C = vnorm(c);
    out.push(A, B, m, B, C, m, C, A, m);
  }
  g.dispose();
  return out;
}

/**
 * A crown in the making. K: { rng, col, hi (colour at the top), y0, y1 (the crown's bottom and top), C (the point its
 * normals bend away from), kf (how much of each facet's own normal is kept), fleck: { col, p, w } (flowers: each
 * corner is in flower with chance p, w thick; the shader speckles them on, so they come in drifts) }
 */
function crown(L, K) {
  const { rng } = K, kf = K.kf ?? 0.35, F = K.fleck;
  const P = (v) => v.p || v;
  const shade = (v, face) => {
    if (v.f) return v.f;
    const p = P(v), t = clamp01((p[1] - K.y0) / (K.y1 - K.y0)), tl = v.t ?? t;
    return vmul(vmix(K.col, K.hi, t * t), (0.6 + 0.3 * t + 0.22 * tl) * face);
  };
  const flower = (v) => (F ? [F.col[0], F.col[1], F.col[2], v.fw || 0] : NOFLOWER);
  const bent = (p, nf) => vnorm(vmix(vnorm([p[0] - K.C[0], p[1] - K.C[1] + 0.06, p[2] - K.C[2]]), nf, kf));
  const face = (a, b, c) => {
    const pa = P(a), pb = P(b), pc = P(c), nf = vnorm(vcross(vsub(pb, pa), vsub(pc, pa)));
    const j = (0.94 + 0.12 * rng.next()) * (nf[1] < -0.35 ? 0.84 : 1);
    L.tri(pa, pb, pc, shade(a, j), shade(b, j), shade(c, j), bent(pa, nf), bent(pb, nf), bent(pc, nf), flower(a), flower(b), flower(c));
  };
  return {
    /** a lumpy ball: centre, radii, 0 (20 faces), 0.5 (32) or 1 (60), how lumpy, how flat underneath, yaw, how tufty (0..1) */
    blob(cx, cy, cz, rx, ry, rz, d = 0, jit = 0.13, flat = 0.35, yaw = rng.range(0, 6.283), spike = 0) {
      const dirs = icoDirs(d), seen = new Map(), cs = Math.cos(yaw), sn = Math.sin(yaw), pts = [];
      const rec = { kind: 'blob', c: [cx, cy, cz], r: [rx, ry, rz], flat, t0: L.triangles };
      L.foliage.push(rec);
      for (const q of dirs) {
        const key = `${Math.round(q[0] * 50)},${Math.round(q[1] * 50)},${Math.round(q[2] * 50)}`;
        let v = seen.get(key);
        if (!v) {
          v = { k: 1 + jit * (rng.next() * 2 - 1) + (spike && rng.next() < spike ? rng.range(0.14, 0.36) : 0), fw: 0 };
          if (F && q[1] > -0.35 && rng.next() < F.p) v.fw = F.w * rng.range(0.55, 1);
          seen.set(key, v);
        }
        const x = q[0] * cs + q[2] * sn, z = -q[0] * sn + q[2] * cs, y = q[1] < 0 ? q[1] * (1 - flat) : q[1];
        pts.push({ p: [cx + x * v.k * rx, cy + y * v.k * ry, cz + z * v.k * rz], fw: v.fw, t: clamp01(0.5 + q[1] * 0.6) });
      }
      for (let i = 0; i < pts.length; i += 3) face(pts[i], pts[i + 1], pts[i + 2]);
      rec.t1 = L.triangles;
    },
    /** one whorl of a conifer: a ragged skirt hanging from a point, closed underneath */
    whorl(cx, y, cz, r, h, n = 6, droop = 0.25, closed = true) {
      const a0 = rng.range(0, 6.283), rim = [];
      const rec = { kind: 'whorl', c: [cx, y, cz], r, h, closed, t0: L.triangles };
      L.foliage.push(rec);
      for (let i = 0; i < n; i++) {
        const a = a0 + (i + rng.range(-0.25, 0.25)) / n * 6.283, k = r * rng.range(0.72, 1.18);
        rim.push({ p: [cx + Math.cos(a) * k, y - h * droop * rng.next(), cz + Math.sin(a) * k], t: 0.25 });
      }
      const top = { p: [cx, y + h, cz], t: 1 }, under = { p: [cx, y + h * 0.22, cz], t: 0 };
      for (let i = 0; i < n; i++) { const p = rim[i], q = rim[(i + 1) % n]; face(top, q, p); if (closed) face(under, p, q); }
      rec.t1 = L.triangles;
    },
    /** a spindle (a Lombardy poplar): rings [y, r] from the bottom up, then a point */
    spindle(rings, top, n = 6) {
      L.foliage.push({ kind: 'spindle', rings, top });
      const R = rings.map(([y, r]) => { const a0 = rng.range(0, 6.283), ring = []; for (let i = 0; i < n; i++) { const a = a0 * 0.15 + i / n * 6.283, k = r * rng.range(0.78, 1.2); ring.push([Math.cos(a) * k, y + rng.range(-0.02, 0.02), Math.sin(a) * k]); } return ring; });
      const bot = [0, rings[0][0] - 0.03, 0], tip = [rng.range(-0.01, 0.01), top, rng.range(-0.01, 0.01)];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        face(bot, R[0][i], R[0][j]);
        for (let k = 0; k < R.length - 1; k++) { face(R[k][i], R[k + 1][i], R[k + 1][j]); face(R[k][i], R[k + 1][j], R[k][j]); }
        face(tip, R[R.length - 1][j], R[R.length - 1][i]);
      }
    },
    /**
     * a bell of hanging leaf (a weeping willow): rings [y, r, colour] from the top down, in ribs and folds (every
     * other spoke stands out, and is lighter), each rib ending in a long tail that hangs to yLow
     */
    bell(apex, rings, n, yLow, cHem) {
      L.foliage.push({ kind: 'bell', apex, rings: rings.map(([y, r]) => [y, r]) });
      const a0 = rng.range(0, 6.283), spoke = [];
      for (let i = 0; i < n; i++) spoke.push({ a: a0 + (i + rng.range(-0.18, 0.18)) / n * 6.283, k: (i % 2 ? 0.9 : 1.06) * rng.range(0.94, 1.06) });
      const R = rings.map(([y, r, col], k) => spoke.map((sp, i) => {
        const q = r * (1 + (sp.k - 1) * Math.min(1, k / 2)), last = k === rings.length - 1, yy = y + rng.range(-0.02, 0.02) + (last && i % 2 ? 0.07 : 0);
        return { p: [Math.cos(sp.a) * q, yy, Math.sin(sp.a) * q], f: vmul(col, (i % 2 && k > 0 ? 0.86 : 1.03) * rng.range(0.95, 1.05)) };
      }));
      const top = { p: [0, apex, 0], f: rings[0][2] }, last = R[R.length - 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        face(top, R[0][j], R[0][i]);
        for (let k = 0; k < R.length - 1; k++) { face(R[k][i], R[k][j], R[k + 1][j]); face(R[k][i], R[k + 1][j], R[k + 1][i]); }
        if (i % 2 === 0) {                                   // a rib: its tail hangs from it and from the folds either side
          const h = (i + n - 1) % n, r = last[i].p, tip = { p: [r[0] * rng.range(0.9, 1.0), yLow + rng.range(0, 0.14), r[2] * rng.range(0.9, 1.0)], f: vmul(cHem, rng.range(0.9, 1.1)) };
          face(last[i], last[h], tip);
          face(last[j], last[i], tip);
        }
      }
    },
    /** a curtain of hanging leaf (a weeping willow): from a ring under the crown down to a ragged hem */
    curtain(yTop, rTop, yMid, rMid, yLow, n, c0, c1) {
      const a0 = rng.range(0, 6.283), top = [], mid = [], tip = [];
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * 6.283, am = a0 + (i + 0.5 + rng.range(-0.2, 0.2)) / n * 6.283, km = rMid * rng.range(0.9, 1.1), kt = rMid * rng.range(0.9, 1.04);
        top.push([Math.cos(a) * rTop, yTop, Math.sin(a) * rTop]);
        mid.push([Math.cos(a) * km, yMid + rng.range(-0.05, 0.05), Math.sin(a) * km]);
        tip.push([Math.cos(am) * kt, yLow + rng.range(0, 0.16), Math.sin(am) * kt]);
      }
      const nr = (p) => vnorm([p[0], 0.22, p[2]]), cm = vmix(c0, c1, 0.5);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, k = 0.92 + 0.16 * rng.next(), A = vmul(c0, k), M = vmul(cm, k), Z = vmul(c1, k);
        L.tri(top[i], mid[j], mid[i], A, M, M, nr(top[i]), nr(mid[j]), nr(mid[i]));
        L.tri(top[i], top[j], mid[j], A, A, M, nr(top[i]), nr(top[j]), nr(mid[j]));
        L.tri(mid[i], mid[j], tip[i], M, M, Z, nr(mid[i]), nr(mid[j]), nr(tip[i]));
      }
    },
    /** fruit: n little points standing out of a ball (centre, radii) on its upper half */
    pips(cx, cy, cz, rx, ry, rz, n, size, col) {
      for (let i = 0; i < n; i++) {
        const a = (i + rng.next()) / n * 6.283, el = rng.range(-0.15, 0.95), ce = Math.cos(el), d = [Math.cos(a) * ce, Math.sin(el), Math.sin(a) * ce];
        const c = [cx + d[0] * rx, cy + d[1] * ry, cz + d[2] * rz], u = vnorm(vcross(d, [0.3, 1, 0.2])), v = vcross(d, u);
        const tip = [c[0] + d[0] * size, c[1] + d[1] * size, c[2] + d[2] * size], cc = vmul(col, 0.85 + 0.3 * rng.next()), base = [];
        for (let k = 0; k < 3; k++) { const t = k * 2.094; base.push([c[0] + (u[0] * Math.cos(t) + v[0] * Math.sin(t)) * size, c[1] + (u[1] * Math.cos(t) + v[1] * Math.sin(t)) * size, c[2] + (u[2] * Math.cos(t) + v[2] * Math.sin(t)) * size]); }
        for (let k = 0; k < 3; k++) L.tri(tip, base[(k + 1) % 3], base[k], cc, cc, cc, d, d, d);
      }
    },
  };
}

/** A limb from a to b, r0 thick at a and r1 at b (bark: round, lit as wood; five-sided unless told otherwise). */
function limb(L, a, b, r0, r1, col, n = 5) {
  const rec = { a, b, r0, r1, t0: L.triangles };
  L.wood.push(rec);
  const ax = vnorm(vsub(b, a)), ref = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = vnorm(vcross(ax, ref)), v = vcross(ax, u);
  const ring = (c, r) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n * 6.283, d = [u[0] * Math.cos(t) + v[0] * Math.sin(t), u[1] * Math.cos(t) + v[1] * Math.sin(t), u[2] * Math.cos(t) + v[2] * Math.sin(t)]; o.push({ p: [c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r], n: d }); } return o; };
  const A = ring(a, r0), B = ring(b, r1), c0 = vmul(col, 0.8), c1 = col;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // (wound so that the outside is the front: the bark is drawn one-sided, and a limb wound the other way showed its
    // far inside walls, Phase 5 review)
    L.tri(A[i].p, B[j].p, B[i].p, c0, c1, c1, A[i].n, B[j].n, B[i].n);
    L.tri(A[i].p, A[j].p, B[j].p, c0, c0, c1, A[i].n, A[j].n, B[j].n);
  }  rec.t1 = L.triangles;
}

/**
 * A leaf blade or a frond: a ribbon through pts, widths[i] wide at each (0 = a point), lying across `side`.
 * Lit from its upper face (drawn two-sided), shaded from c0 at the base to c1 at the tip.
 */
function blade(L, pts, widths, side, c0, c1, lift = 0.45) {
  const n = pts.length;
  const at = (i, s) => [pts[i][0] + side[0] * widths[i] * 0.5 * s, pts[i][1] + side[1] * widths[i] * 0.5 * s, pts[i][2] + side[2] * widths[i] * 0.5 * s];
  for (let i = 0; i < n - 1; i++) {
    const t = vnorm(vsub(pts[i + 1], pts[i]));
    let nr = vnorm(vcross(side, t));
    if (nr[1] < 0) nr = vmul(nr, -1);
    const nn = vnorm(vmix(nr, [0, 1, 0], lift));
    const ca = vmix(c0, c1, i / (n - 1)), cb = vmix(c0, c1, (i + 1) / (n - 1));
    const a0 = at(i, -1), a1 = at(i, 1), b0 = at(i + 1, -1), b1 = at(i + 1, 1);
    const put = (p, q, r, cp, cq, cr) => {
      // wound so that the front is the face its normal looks out of
      const g = vcross(vsub(q, p), vsub(r, p));
      if (g[0] * nn[0] + g[1] * nn[1] + g[2] * nn[2] >= 0) L.tri(p, q, r, cp, cq, cr, nn, nn, nn); else L.tri(p, r, q, cp, cr, cq, nn, nn, nn);
    };
    if (widths[i + 1] > 0) { put(a0, a1, b1, ca, ca, cb); put(a0, b1, b0, ca, cb, cb); }
    else put(a0, a1, pts[i + 1], ca, ca, cb);
  }
}

/** A burst of sword leaves round c (a cabbage tree's head): n green ones, and a skirt of dead ones underneath. */
function tuft(L, rng, c, R, n, w, c0, c1, dead) {
  L.foliage.push({ kind: 'tuft', c, R });
  for (let i = 0; i < n; i++) {
    const a = (i + rng.range(-0.3, 0.3)) / n * 6.283 * 2.4, el = -0.35 + 1.6 * ((i + 0.5) / n) + rng.range(-0.12, 0.12);
    const ce = Math.cos(el), d = [Math.cos(a) * ce, Math.sin(el), Math.sin(a) * ce], len = R * rng.range(0.82, 1.1);
    const tip = [c[0] + d[0] * len, c[1] + d[1] * len - (el < 0.3 ? R * 0.12 : 0), c[2] + d[2] * len];
    blade(L, [c, tip], [w, 0], vnorm([-Math.sin(a), 0.25, Math.cos(a)]), c0, vmul(c1, rng.range(0.9, 1.1)), 0.5);
  }
  for (let i = 0; i < 2; i++) {
    const a = i * 3.1 + rng.range(0, 1), tip = [c[0] + Math.cos(a) * R * 0.35, c[1] - R * rng.range(0.8, 1.05), c[2] + Math.sin(a) * R * 0.35];
    blade(L, [[c[0], c[1] - R * 0.08, c[2]], tip], [w * 1.2, 0], [-Math.sin(a), 0, Math.cos(a)], dead, vmul(dead, 0.8), 0.2);
  }
}

// which material each species is drawn with (blades are two-sided)
const BLADED = { cabbage: 1, nikau: 1, ponga: 1, flax: 1, toetoe: 1, willow: 1, bamboo: 1 };
// (the canopies used to take their flower flecks from the layout's own random stream: the same number of draws is
// still taken from it, so that everything laid out afterwards stays exactly where it was)
const TREE_CELL = 1024;                // m: trees are drawn (and culled) by the square of the map they stand in
const OLD_DRAWS = { pohutukawa: 40, kowhai: 20, apple: 20, manuka: 40, hebe: 20, gorse: 20 };

export function canopyGeo(species) {
  const L = new Leafy();
  const rng = new Rng(7001 + Object.keys(TREE_SPECIES).indexOf(species) * 131);
  const C = (o) => crown(L, { rng, ...o, col: hexc(o.col), hi: hexc(o.hi), fleck: o.fleck ? { col: hexc(o.fleck[0]), p: o.fleck[1], w: o.fleck[2] } : null });
  const bark = hexc(TREE_SPECIES[species].color || 0x5a4632);
  const TAU = 6.283, S = TREE_SPECIES[species], wide = S.w || 1, tf = S.trunkFrac || 0;
  // the trunk's radius at its top, in the canopy's units (trunkGeo: 0.34 of the trunk's width, which is 2 trunkR),
  // so that the wood that carries on up into the crown is as thick as the trunk it grows out of
  const rt = S.trunkR ? 0.68 * S.trunkR / (((S.h[0] + S.h[1]) / 2) * wide) : 0.01;
  // a fork off the trunk (drawn up into the crown, TRUNK_TOP) out to a blob the trunk does not reach
  const fork = (y0, tip, r0 = rt * 0.75, r1 = rt * 0.35) => limb(L, [0, y0, 0], tip, r0, r1, bark, 3);
  // a cap of bark on a trunk whose top is out in the air (the trunk is an open tube, trunkGeo): a low three-sided
  // pyramid whose base takes in the whole top of the trunk (4 triangles, drawn only on the kinds that need it)
  const cap = (y) => {
    const R = 2.1 * rt, b = [0, 1, 2].map((i) => [Math.cos(i / 3 * 6.283 + 0.5) * R, y - 0.004, Math.sin(i / 3 * 6.283 + 0.5) * R]);
    const apex = [0, y + 0.012, 0], c0 = vmul(bark, 0.8);
    const put = (p, q, r, out) => {
      const n = vnorm(vcross(vsub(q, p), vsub(r, p)));
      if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) L.tri(p, q, r, c0, c0, bark, n, n, n);
      else L.tri(p, r, q, c0, bark, c0, vmul(n, -1), vmul(n, -1), vmul(n, -1));
    };
    for (let i = 0; i < 3; i++) { const p = b[i], q = b[(i + 1) % 3]; put(p, q, apex, [p[0] + q[0], 0.2, p[2] + q[2]]); }
    put(b[0], b[1], b[2], [0, -1, 0]);
    L.caps.push({ y, r: R / 2 });
  };
  // speckle: how big a clump of leaf (and a flower) is, as a fraction of the tree's height
  const speckle = (size) => { L.freq = [wide / size, 1 / size, wide / size]; };
  speckle(0.03);
  switch (species) {
    case 'pine': {
      // radiata: a bare pole with a dark, ragged, layered head
      const c = C({ col: 0x2a4628, hi: 0x5e8242, y0: 0.38, y1: 1.0, C: [0, 0.5, 0], kf: 0.45 });
      c.whorl(0.012, 0.44, 0.0, 0.215, 0.2, 5, 0.4);
      c.whorl(-0.012, 0.56, 0.01, 0.19, 0.2, 5, 0.35);
      c.whorl(0.008, 0.675, -0.01, 0.155, 0.2, 5, 0.3);
      c.whorl(0.0, 0.79, 0.006, 0.112, 0.18, 4, 0.25);              // (closed: no tier is open underneath, Phase 5)
      c.whorl(0.0, 0.875, 0.0, 0.058, 0.19, 4, 0.2);               // the leader: a slender spire of needles out of the top
      // (every tier has a point fewer than it did, so the closed undersides cost no more than the open ones did: the pine
      // is one of the commonest trees in Kenepuru, and that map's budget has no room)
      break;
    }
    case 'macrocarpa': {
      // broad, dark and flat-layered, on heavy limbs
      const c = C({ col: 0x263e24, hi: 0x56763a, y0: 0.36, y1: 1.0, C: [0.03, 0.42, 0], kf: 0.38 });
      limb(L, [0, 0.3, 0], [-0.27, 0.53, 0.07], 0.034, 0.018, bark, 3);
      limb(L, [0, 0.36, 0], [0.3, 0.58, -0.065], 0.032, 0.016, bark, 3);
      c.blob(0.03, 0.71, 0, 0.4, 0.26, 0.36, 1, 0.17, 0.45);
      c.blob(-0.31, 0.54, 0.08, 0.27, 0.125, 0.25, 0, 0.14, 0.6);
      c.blob(0.34, 0.6, -0.07, 0.26, 0.12, 0.23, 0, 0.14, 0.6);
      break;
    }
    case 'pohutukawa': {
      // wider than it is tall: a low dome on spreading limbs, crimson with flower in December
      const c = C({ col: 0x2e4c2a, hi: 0x68824c, y0: 0.34, y1: 0.9, C: [0, 0.3, 0], kf: 0.36, fleck: [0xc8182c, 0.5, 0.55] });
      speckle(0.017);
      limb(L, [0, 0.14, 0], [0.4, 0.5, 0.08], 0.036, 0.018, bark, 3);
      limb(L, [0, 0.18, 0], [-0.38, 0.52, -0.12], 0.034, 0.018, bark, 3);
      limb(L, [0, 0.2, 0], [0.03, 0.54, 0.33], 0.03, 0.016, bark, 3);  // (into the crown's +z side, not under it)
      c.blob(0, 0.6, 0.06, 0.5, 0.25, 0.5, 1, 0.17, 0.35);
      c.blob(0.44, 0.52, 0.06, 0.29, 0.17, 0.27, 0, 0.14, 0.5);
      c.blob(-0.42, 0.54, -0.13, 0.3, 0.18, 0.27, 0, 0.14, 0.5);
      break;
    }
    case 'totara': {
      // dense and tall: a heavy rounded column of bronze-green
      const c = C({ col: 0x384a22, hi: 0x7e8c3c, y0: 0.3, y1: 1.02, C: [0, 0.5, 0], kf: 0.36 });
      c.blob(0, 0.68, 0, 0.245, 0.3, 0.235, 1, 0.15, 0.25);
      c.blob(-0.1, 0.46, 0.07, 0.23, 0.15, 0.21, 0, 0.13, 0.4);
      c.blob(0.03, 0.91, 0.01, 0.15, 0.12, 0.15, 0, 0.13, 0.3);
      break;
    }
    case 'cabbage': {
      // a bare trunk that forks, a ball of sword leaves at the end of each arm, dead leaves hanging under each
      const g0 = hexc(0x4f6e2c), g1 = hexc(0xa8b65c), dead = hexc(0x97825a);
      // (Phase 5: the arms fork out of the trunk and end at the middle of each head, and the top of the trunk swells
      // into a collar of old leaf bases under the middle head, so no head floats off its wood)
      limb(L, [0, 0.54, 0], [0.195, 0.81, 0.06], 0.021, 0.015, bark);
      limb(L, [0, 0.6, 0], [-0.155, 0.78, -0.115], 0.019, 0.014, bark);
      limb(L, [0, 0.8, 0], [0, 0.915, 0], 0.018, 0.034, vmul(dead, 0.9), 4);
      for (const [x, y, z, R] of [[0, 0.9, 0, 0.2], [0.195, 0.81, 0.06, 0.17], [-0.155, 0.78, -0.115, 0.165]]) tuft(L, rng, [x, y, z], R, 12, 0.055, g0, g1, dead);
      break;
    }
    case 'poplar': {
      // a narrow green flame, leaves almost to the ground
      const c = C({ col: 0x567a2c, hi: 0xaac456, y0: 0.1, y1: 1.0, C: [0, 0.3, 0], kf: 0.4 });
      c.spindle([[0.12, 0.04], [0.24, 0.088], [0.46, 0.1], [0.7, 0.084], [0.88, 0.05]], 1.0, 5);
      break;
    }
    case 'willow': {
      // a tall round mound of leaf that hangs in curtains nearly to the ground
      const c = C({ col: 0x5c8036, hi: 0xbcd272, y0: 0.2, y1: 0.98, C: [0, 0.4, 0], kf: 0.42 });
      const top = hexc(0xa6c264), mid = hexc(0x7c9e46), low = hexc(0x8cac50), hem = hexc(0xbcd070);
      c.bell(0.985, [[0.95, 0.13, top], [0.87, 0.27, top], [0.73, 0.39, vmix(top, mid, 0.6)], [0.52, 0.46, low]], 16, 0.08, hem);
      c.curtain(0.6, 0.2, 0.46, 0.31, 0.18, 7, hexc(0x4e7036), hexc(0x86a44c));
      // (Phase 5: the trunk is drawn on up the middle into the dome, TRUNK_TOP, so the bell no longer hangs over nothing)
      break;
    }
    case 'nikau': {
      // a ringed pole, a swollen green crownshaft, and fronds standing up out of it like a shuttlecock
      const shaft = hexc(0x8cac5a), f0 = hexc(0x2c582c), f1 = hexc(0x629644);
      limb(L, [0, 0.8, 0], [0, 0.855, 0], 0.021, 0.033, vmul(shaft, 0.85), 5);
      limb(L, [0, 0.855, 0], [0, 0.91, 0], 0.033, 0.015, shaft, 5);
      for (let i = 0; i < 9; i++) {
        const a = (i + rng.range(-0.2, 0.2)) / 9 * TAU, ca = Math.cos(a), sa = Math.sin(a), k = rng.range(0.85, 1.1), up = i % 3 === 0 ? 0.7 : 1;
        blade(L, [[0, 0.9, 0], [ca * 0.07 * k, 0.9 + 0.1 * up, sa * 0.07 * k], [ca * 0.16 * k, 0.9 + 0.185 * up, sa * 0.16 * k], [ca * 0.27 * k, 0.9 + 0.2 * up - 0.03, sa * 0.27 * k]],
          [0.02, 0.075, 0.07, 0], [-sa, 0, ca], f0, f1, 0.35);
      }
      L.foliage.push({ kind: 'fan', c: [0, 0.9, 0], R: 0.27 });
      break;
    }
    case 'kowhai': {
      // small, open and a little weeping, hung with yellow in spring
      const c = C({ col: 0x4c6c2e, hi: 0x90b046, y0: 0.56, y1: 1.0, C: [0, 0.6, 0], kf: 0.38, fleck: [0xf8d020, 0.75, 0.5] });
      speckle(0.019);
      limb(L, [0, 0.4, 0], [0.21, 0.71, 0.055], 0.014, 0.007, bark, 3);
      limb(L, [0, 0.44, 0], [-0.19, 0.74, -0.09], 0.014, 0.007, bark, 3);
      limb(L, [0, 0.46, 0], [0.015, 0.82, 0.17], 0.013, 0.007, bark, 3);
      c.blob(0.22, 0.73, 0.06, 0.21, 0.13, 0.19, 0, 0.14, 0.3);
      c.blob(-0.2, 0.76, -0.1, 0.21, 0.14, 0.2, 0, 0.14, 0.3);
      c.blob(0.01, 0.86, 0.17, 0.21, 0.14, 0.2, 0, 0.14, 0.3);
      c.blob(0, 0.9, -0.01, 0.19, 0.12, 0.18, 0, 0.14, 0.3);        // (the upper middle, where the three met in a hole)
      break;
    }
    case 'apple': {
      // a low round head, with the apples on
      const c = C({ col: 0x3c6c28, hi: 0x84b246, y0: 0.46, y1: 1.0, C: [0, 0.5, 0], kf: 0.36 });
      limb(L, [0, 0.38, 0], [0.27, 0.62, 0.13], 0.02, 0.01, bark, 3);
      limb(L, [0, 0.4, 0], [-0.2, 0.64, -0.1], 0.02, 0.01, bark, 3);
      c.blob(0, 0.71, 0, 0.45, 0.27, 0.43, 1, 0.15, 0.3, 0.3);
      c.blob(0.3, 0.62, 0.15, 0.24, 0.16, 0.22, 0, 0.14, 0.4);
      c.pips(0, 0.71, 0, 0.44, 0.27, 0.42, 9, 0.035, hexc(0xd62c20));
      break;
    }
    case 'manuka': {
      // scrubby and upright on a few thin stems, tufty, dusted with white flower
      const c = C({ col: 0x36462a, hi: 0x74864c, y0: 0.34, y1: 1.02, C: [0, 0.45, 0], kf: 0.42, fleck: [0xf6f2e6, 0.7, 0.34] });
      speckle(0.022);
      // (several stems from the foot, Phase 5: the trunk up the middle, and two more out into the head and the side clump)
      limb(L, [0.012, 0.0, 0], [0.07, 0.62, 0.03], 0.014, 0.007, bark, 3);
      limb(L, [-0.012, 0.0, 0], [-0.1, 0.5, -0.07], 0.014, 0.008, bark, 3);
      c.blob(0.02, 0.7, 0, 0.19, 0.28, 0.18, 0.5, 0.12, 0.2, 0.4, 0.35);
      c.blob(-0.1, 0.52, -0.07, 0.15, 0.14, 0.14, 0, 0.13, 0.3, 1.1, 0.25);
      break;
    }
    case 'ponga': {
      // a tree fern: an umbrella of arching fronds on a dark fibrous trunk, the dead ones hanging down it
      const f0 = hexc(0x2a602e), f1 = hexc(0x72b04e), dead = hexc(0x705634);
      for (let i = 0; i < 10; i++) {
        const a = (i + rng.range(-0.2, 0.2)) / 10 * TAU, ca = Math.cos(a), sa = Math.sin(a), k = rng.range(0.85, 1.12), up = rng.range(0.7, 1.25);
        blade(L, [[0, 0.85, 0], [ca * 0.14 * k, 0.85 + 0.08 * up, sa * 0.14 * k], [ca * 0.3 * k, 0.85 + 0.07 * up, sa * 0.3 * k], [ca * 0.45 * k, 0.85 - 0.06, sa * 0.45 * k]],
          [0.03, 0.13, 0.11, 0], [-sa, 0, ca], f0, f1, 0.4);
      }
      L.foliage.push({ kind: 'fan', c: [0, 0.85, 0], R: 0.45 });      // (down to tf - 0.03: the trunk runs up into it, TRUNK_TOP)
      cap(TRUNK_TOP.ponga);                                        // (the trunk's top stands up among the fronds)
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + 0.5, ca = Math.cos(a), sa = Math.sin(a);
        blade(L, [[ca * 0.02, 0.85, sa * 0.02], [ca * 0.07, 0.66 + rng.range(-0.04, 0.04), sa * 0.07]], [0.07, 0], [-sa, 0, ca], dead, vmul(dead, 0.75), 0.15);
      }
      break;
    }
    case 'deadTree': {
      // a grey snag: what is left of the limbs, and a broken top
      const g = bark, br = (a, b, r0, r1) => limb(L, a, b, r0, r1, g, 3);
      cap(S.trunkFrac);                                            // (the snag's broken-off top)
      br([0, 0.76, 0], [0.03, 1.0, -0.06], 0.024, 0.005);
      br([0, 0.52, 0], [0.17, 0.82, 0.03], 0.02, 0.007);
      br([0.1, 0.7, 0.02], [0.25, 0.75, -0.06], 0.01, 0.003);
      br([0, 0.64, 0], [-0.15, 0.9, 0.05], 0.019, 0.006);
      br([-0.09, 0.8, 0.03], [-0.21, 0.84, 0.13], 0.009, 0.003);
      br([0, 0.42, 0], [-0.12, 0.58, -0.1], 0.018, 0.007);
      br([0, 0.7, 0], [0.04, 0.84, 0.14], 0.013, 0.004);
      break;
    }
    case 'flax': {
      // harakeke: a fan of stiff sword leaves, the outer ones bent over, and tall dark flower stalks
      const b0 = hexc(0x36561f), b1 = hexc(0x8ca84a), stalk = hexc(0x30221c), pod = hexc(0x7a2c1c);
      for (let i = 0; i < 13; i++) {
        const outer = i % 2, a = (i + rng.range(-0.3, 0.3)) / 13 * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const lean = outer ? rng.range(0.5, 0.85) : rng.range(0.15, 0.4), len = rng.range(0.72, 0.98) * (outer ? 0.9 : 1);
        const sx = Math.sin(lean) * len, sy = Math.cos(lean) * len, x0 = ca * 0.03, z0 = sa * 0.03;
        blade(L, [[x0, 0.02, z0], [x0 + ca * sx * 0.5, sy * 0.55, z0 + sa * sx * 0.5], [x0 + ca * sx * (outer ? 1.15 : 1), sy * (outer ? 0.78 : 1), z0 + sa * sx * (outer ? 1.15 : 1)]],
          [0.062, 0.076, 0], [-sa, 0, ca], b0, vmul(b1, rng.range(0.85, 1.1)), 0.35);
      }
      for (const [a, h, l] of [[0.6, 1.28, 0.1], [3.4, 1.12, 0.13]]) {
        const ca = Math.cos(a), sa = Math.sin(a), top = [ca * l, h, sa * l];
        blade(L, [[0, 0.1, 0], top], [0.016, 0.01], [-sa, 0, ca], stalk, stalk, 0.2);
        for (let k = 0; k < 2; k++) { const y = h - 0.05 - k * 0.11, s = k % 2 ? 1 : -1, bx = ca * l * (y / h), bz = sa * l * (y / h); blade(L, [[bx, y, bz], [bx - sa * 0.09 * s, y + 0.07, bz + ca * 0.09 * s]], [0.045, 0], [ca, 0.3, sa], pod, vmul(pod, 1.3), 0.3); }
      }
      break;
    }
    case 'toetoe': {
      // a fountain of narrow leaves, and tall stems with drooping cream plumes
      const b0 = hexc(0x587234), b1 = hexc(0xaeb86a), stem = hexc(0xb8a878), pl0 = hexc(0xdcd0a0), pl1 = hexc(0xf6eed4);
      for (let i = 0; i < 11; i++) {
        const a = (i + rng.range(-0.3, 0.3)) / 11 * TAU, ca = Math.cos(a), sa = Math.sin(a), k = rng.range(0.75, 1.15), h = rng.range(0.34, 0.48);
        blade(L, [[ca * 0.03, 0.02, sa * 0.03], [ca * 0.2 * k, h, sa * 0.2 * k], [ca * 0.5 * k, h * rng.range(0.45, 0.8), sa * 0.5 * k]], [0.05, 0.056, 0], [-sa, 0, ca], b0, vmul(b1, rng.range(0.88, 1.1)), 0.4);
      }
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + rng.range(-0.4, 0.4), ca = Math.cos(a), sa = Math.sin(a), l = rng.range(0.1, 0.24), h = rng.range(0.86, 1.08);
        const top = [ca * l, h, sa * l], side = [-sa, 0, ca];
        blade(L, [[ca * 0.02, 0.1, sa * 0.02], top], [0.014, 0.009], side, stem, stem, 0.2);
        // the plume: a soft flag hanging off the top of the stem, away from the clump (two blades, crossed)
        const p0 = [top[0], h - 0.06, top[2]], p1 = [top[0] + ca * 0.05, h + 0.13, top[2] + sa * 0.05], p2 = [top[0] + ca * 0.16, h + 0.1, top[2] + sa * 0.16], p3 = [top[0] + ca * 0.24, h - 0.04, top[2] + sa * 0.24];
        blade(L, [p0, p1, p2, p3], [0.04, 0.12, 0.1, 0], side, pl0, pl1, 0.5);
        blade(L, [p0, p1, p2], [0.03, 0.1, 0], [ca * 0.3, 1, sa * 0.3], pl0, pl1, 0.5);
      }
      break;
    }
    case 'hebe': {
      // a neat low dome, with spikes of purple flower
      const c = C({ col: 0x3b602f, hi: 0x74964c, y0: 0.05, y1: 0.85, C: [0, 0.05, 0], kf: 0.38, fleck: [0xa77ad6, 0.7, 0.4] });
      speckle(0.05);
      c.blob(0, 0.38, 0, 0.52, 0.42, 0.5, 0.5, 0.1, 0.6);
      break;
    }
    case 'tea': {
      // a clipped tea bush: a broad, flat-topped cushion of glossy dark leaf with bright new flush on top
      const c = C({ col: 0x234a1e, hi: 0x7aa83e, y0: 0.05, y1: 0.95, C: [0, 0.1, 0], kf: 0.3 });
      speckle(0.04);
      c.blob(0, 0.45, 0, 0.52, 0.5, 0.52, 0.5, 0.08, 0.7);
      break;
    }
    case 'sugi': {
      // Japanese cedar: a tall straight red trunk and a narrow dark spire of tufted layers
      const c = C({ col: 0x1e3624, hi: 0x4e6e3e, y0: 0.3, y1: 1.0, C: [0, 0.62, 0], kf: 0.42 });
      // (lean: a forest is two thousand of these)
      c.spindle([[0.3, 0.02], [0.42, 0.09], [0.6, 0.1], [0.8, 0.06], [0.95, 0.02]], 1.02, 5);
      cap(TRUNK_TOP.sugi);                                         // (the spire is thinner than the trunk up there)
      break;
    }
    case 'bamboo': {
      // a clump of culms leaning out, feathery leaf at the tops
      const f0 = hexc(0x4e7a2a), f1 = hexc(0xa8c060), cane = hexc(0x8aa04a);
      cap(TRUNK_TOP.bamboo);                                       // (the middle cane's top: no leaves over it)
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + rng.range(-0.3, 0.3), lean = rng.range(0.04, 0.12), top = rng.range(0.82, 1.0);
        const b = [Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], t = [Math.cos(a) * (0.04 + lean), top, Math.sin(a) * (0.04 + lean)];
        limb(L, b, t, 0.007, 0.004, cane, 3);
        for (let k = 0; k < 4; k++) {
          const y = top * (0.55 + 0.11 * k), q = [b[0] + (t[0] - b[0]) * y / top, y, b[2] + (t[2] - b[2]) * y / top], d = a + k * 1.7 + rng.range(-0.4, 0.4);
          blade(L, [q, [q[0] + Math.cos(d) * 0.09, q[1] + 0.03, q[2] + Math.sin(d) * 0.09], [q[0] + Math.cos(d) * 0.17, q[1] - 0.04, q[2] + Math.sin(d) * 0.17]], [0.02, 0.06, 0], [-Math.sin(d), 0, Math.cos(d)], f0, f1, 0.5);
        }
      }
      break;
    }
    case 'momiji': {
      // a low wide maple in full autumn red, layered and airy
      const c = C({ col: 0x8a1e14, hi: 0xf0602a, y0: 0.35, y1: 1.0, C: [0, 0.55, 0], kf: 0.4, fleck: [0xf0a030, 0.4, 0.5] });
      speckle(0.02);
      limb(L, [0, 0.3, 0], [0.31, 0.57, 0.09], 0.03, 0.014, bark);
      limb(L, [0, 0.32, 0], [-0.3, 0.62, -0.11], 0.03, 0.014, bark);
      c.blob(0, 0.69, 0, 0.42, 0.22, 0.4, 1, 0.16, 0.35);
      c.blob(0.34, 0.58, 0.1, 0.26, 0.14, 0.24, 0, 0.16, 0.5);
      c.blob(-0.32, 0.62, -0.12, 0.26, 0.15, 0.24, 0, 0.16, 0.5);
      break;
    }
    case 'kaki': {
      // a persimmon tree in late autumn: thin yellow-brown leaf, hung with orange fruit
      const c = C({ col: 0x6a4a1e, hi: 0xc89a3a, y0: 0.4, y1: 1.0, C: [0, 0.6, 0], kf: 0.36 });
      limb(L, [0, 0.36, 0], [0.26, 0.63, 0.12], 0.024, 0.012, bark);
      limb(L, [0, 0.4, 0], [-0.22, 0.68, -0.1], 0.024, 0.012, bark);
      c.blob(0, 0.72, 0, 0.4, 0.25, 0.38, 0.5, 0.2, 0.3);
      c.blob(0.28, 0.62, 0.14, 0.22, 0.14, 0.2, 0, 0.2, 0.4);
      c.pips(0, 0.72, 0, 0.42, 0.26, 0.4, 16, 0.045, hexc(0xf07818));
      break;
    }
    case 'blackPine': {
      // a Japanese black pine: a leaning trunk, flat cloud-pruned pads of needles
      const c = C({ col: 0x1c3220, hi: 0x4c6a38, y0: 0.4, y1: 1.0, C: [0.1, 0.65, 0], kf: 0.45 });
      // (Phase 5: the leaning leader runs on up into the top pad and out along it; each lower pad has its own limb,
      // ending inside the pad)
      cap(S.trunkFrac);                                            // (the trunk ends under the pads, in the open)
      limb(L, [0, 0.4, 0], [0.18, 0.865, 0.04], 0.03, 0.018, bark);
      limb(L, [0.18, 0.865, 0.04], [0.33, 0.87, 0.06], 0.018, 0.008, bark, 4);
      limb(L, [0, 0.5, 0], [-0.31, 0.665, -0.05], 0.022, 0.012, bark);
      limb(L, [0, 0.46, 0], [0.36, 0.63, 0.12], 0.02, 0.011, bark);
      c.blob(0.18, 0.86, 0.04, 0.3, 0.09, 0.26, 0.5, 0.12, 0.6);
      c.blob(-0.32, 0.66, -0.05, 0.22, 0.07, 0.2, 0, 0.12, 0.6);
      c.blob(0.36, 0.62, 0.12, 0.2, 0.07, 0.18, 0, 0.12, 0.6);
      break;
    }
    case 'rhododendron': {
      // the lali gurans: a gnarled tree, dark leaf, red flowers all over it in spring
      const c = C({ col: 0x2a4428, hi: 0x5e7c3e, y0: 0.3, y1: 1.0, C: [0, 0.55, 0], kf: 0.38, fleck: [0xd0182a, 0.7, 0.6] });
      speckle(0.022);
      limb(L, [0, 0.25, 0], [0.32, 0.57, 0.1], 0.03, 0.014, bark);
      limb(L, [0, 0.28, 0], [-0.32, 0.6, -0.12], 0.03, 0.014, bark);
      c.blob(0, 0.7, 0, 0.42, 0.26, 0.4, 1, 0.17, 0.35);
      c.blob(0.34, 0.56, 0.1, 0.26, 0.16, 0.24, 0, 0.17, 0.5);
      c.blob(-0.34, 0.6, -0.12, 0.26, 0.16, 0.24, 0, 0.17, 0.5);
      break;
    }
    case 'deodar': {
      // Himalayan cedar: a broad cone of drooping blue-green tiers
      const c = C({ col: 0x24402e, hi: 0x6a8a6a, y0: 0.2, y1: 1.0, C: [0, 0.5, 0], kf: 0.42 });
      c.whorl(0, 0.3, 0, 0.3, 0.17, 7, 0.5);
      c.whorl(0, 0.44, 0, 0.25, 0.17, 7, 0.45);
      c.whorl(0, 0.58, 0, 0.2, 0.16, 6, 0.4);
      c.whorl(0, 0.72, 0, 0.14, 0.15, 6, 0.35);                     // (closed: no tier is open underneath, Phase 5)
      c.whorl(0, 0.85, 0, 0.07, 0.2, 5, 0.3);                       // the leader: a slender spire out of the top
      break;
    }
    case 'alder': {
      // an open, upright crown of mid green on a pale trunk
      const c = C({ col: 0x34522a, hi: 0x7a9a48, y0: 0.4, y1: 1.0, C: [0, 0.65, 0], kf: 0.38 });
      fork(0.76, [0.1, 0.89, 0.035]);
      fork(0.46, [-0.13, 0.585, -0.055]);                          // (into the low side lump: the trunk only grazed it)
      c.blob(0, 0.7, 0, 0.26, 0.26, 0.25, 1, 0.16, 0.3);
      c.blob(0.12, 0.9, 0.04, 0.16, 0.12, 0.15, 0, 0.16, 0.4);
      c.blob(-0.14, 0.58, -0.06, 0.18, 0.13, 0.17, 0, 0.16, 0.4);
      break;
    }
    case 'beech': {
      // a native red beech: a heavy, dark, broad crown of small leaves
      const c = C({ col: 0x1e3420, hi: 0x4e6a36, y0: 0.35, y1: 1.0, C: [0, 0.55, 0], kf: 0.38 });
      limb(L, [0, 0.32, 0], [0.3, 0.6, 0.06], 0.034, 0.016, bark);
      limb(L, [0, 0.36, 0], [-0.27, 0.63, -0.1], 0.03, 0.014, bark);
      c.blob(0, 0.72, 0, 0.4, 0.27, 0.38, 1, 0.15, 0.35);
      c.blob(0.3, 0.6, 0.06, 0.25, 0.17, 0.23, 0, 0.15, 0.45);
      c.blob(-0.28, 0.63, -0.1, 0.25, 0.17, 0.23, 0, 0.15, 0.45);
      break;
    }
    case 'kanuka': {
      // kānuka: a thin, many-stemmed tree with a soft grey-green head
      const c = C({ col: 0x3a4a2c, hi: 0x7a8a5a, y0: 0.45, y1: 1.02, C: [0, 0.65, 0], kf: 0.42, fleck: [0xf2efe2, 0.3, 0.3] });
      speckle(0.022);
      // (several stems from the foot, Phase 5: the trunk up the middle, two more ending inside the head and the side clump)
      limb(L, [0.01, 0.0, 0], [0.06, 0.74, 0.02], 0.012, 0.006, bark, 3);
      limb(L, [-0.01, 0.0, 0], [-0.1, 0.62, -0.05], 0.012, 0.007, bark, 3);
      c.blob(0.02, 0.76, 0, 0.22, 0.22, 0.21, 0.5, 0.15, 0.2);
      c.blob(-0.1, 0.64, -0.05, 0.15, 0.12, 0.14, 0, 0.15, 0.3);
      break;
    }
    default: { // gorse: a dense prickly clump of mounds, speckled yellow with flower
      const c = C({ col: 0x2e4a1e, hi: 0x66822e, y0: 0.0, y1: 0.95, C: [0, 0.0, 0], kf: 0.5, fleck: [0xf0c81c, 0.85, 0.5] });
      speckle(0.05);
      c.blob(-0.06, 0.42, 0.04, 0.38, 0.5, 0.36, 0, 0.14, 0.7, 0.2, 0.3);
      c.blob(0.3, 0.3, 0.1, 0.31, 0.37, 0.29, 0, 0.14, 0.7, 1.3, 0.3);
      c.blob(-0.2, 0.26, -0.3, 0.3, 0.31, 0.28, 0, 0.14, 0.7, 2.1, 0.3);
    }
  }
  return L.build(!BLADED[species]);
}

// the trunk: one unit tall, six-sided, flared at the root and tapering to 0.34 across at the top (Phase 5: three rings,
// at 0, 0.35 and 1). No cap: its top is always inside the crown or the wood carried on up out of it (canopyGeo lead).
export function trunkGeo() {
  // 6-sided from the flared root (y 0) up to the waist (0.35); the top ring (1.0, up inside the crown, or under a cap) has
  // 3 points, so the band above the waist is 9 triangles, not 12 (21 in all: Kenepuru's 2,779 trunks have no room for
  // more, Phase 5)
  const L = new Leafy(), rings = [[0, 0.62, 0.72, 6], [0.35, 0.45, 0.9, 6], [1, 0.34, 1.0, 3]];
  const P = rings.map(([y, r, k, n], ri) => { const o = []; for (let i = 0; i < n; i++) { const a = (i + (ri === 1 ? 0.15 : 0)) / n * 6.283, q = k * (n === 6 && i % 2 ? 0.93 : 1); o.push({ a, p: [Math.cos(a) * r, y, Math.sin(a) * r], n: vnorm([Math.cos(a), ri === 0 ? 0.45 : 0.2, Math.sin(a)]), c: [q, q, q] }); } return o; });
  const quad = (a, b, c, d) => { L.tri(a.p, c.p, d.p, a.c, c.c, d.c, a.n, c.n, d.n); L.tri(a.p, d.p, b.p, a.c, d.c, b.c, a.n, d.n, b.n); };
  for (let i = 0; i < 6; i++) quad(P[0][i], P[0][(i + 1) % 6], P[1][i], P[1][(i + 1) % 6]);
  // the waist (6) to the top (3): walk both rings round by angle, a triangle at each step (6 + 3 = 9)
  const A = P[1], B = P[2], ang = (v) => (v.a + 6.283) % 6.283;
  let i = 0, j = 0;
  while (i < 6 || j < 3) {
    const a = A[i % 6], b = B[j % 3], na = ang(A[(i + 1) % 6]) + (i + 1 >= 6 ? 6.283 : 0), nb = ang(B[(j + 1) % 3]) + (j + 1 >= 3 ? 6.283 : 0);
    if (j >= 3 || (i < 6 && na <= nb)) { const a2 = A[(i + 1) % 6]; L.tri(a.p, b.p, a2.p, a.c, b.c, a2.c, a.n, b.n, a2.n); i++; }
    else { const b2 = B[(j + 1) % 3]; L.tri(a.p, b.p, b2.p, a.c, b.c, b2.c, a.n, b.n, b2.n); j++; }
  }
  return L.build();
}

export class TreeSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.trees = [];
    this.active = [];
  }

  add(species, x, z, label) {
    const S = TREE_SPECIES[species];
    const rng = this.rng;
    const H = rng.range(S.h[0], S.h[1]);
    const gy = this.terrain.heightAt(x, z);
    const k = H / ((S.h[0] + S.h[1]) / 2);
    const t = {
      species, S, x, z, gy, H, rot: rng.range(0, Math.PI * 2), tint: rng.range(0.85, 1.1),
      lx: 0, lz: 0, wx: 0, wz: 0, Jx: 0, Jz: 0, jNew: 0, jAge: 9, shed: 0, on: false,
      felled: false, fall: 0, fallV: 0, dx: 1, dz: 0, charred: false,
    };
    if (S.bush) {
      const r = H * 0.55;
      t.r = r;
      t.collider = this.props.addCollider({
        type: 'sphere', cx: x, cy: gy + r * 0.45, cz: z, r, mass: Infinity, material: { ...BUSH }, stiffness: BUSH.stiffness, damping: BUSH.damping,
        kind: species === 'gorse' ? 'gorse' : 'bush', name: species === 'gorse' ? 'Gorse clump' : S.name, broken: false, onContact: treeOnContact, _sys: this, _t: t,
      });
    } else {
      const r = S.trunkR * k;
      t.r = r;
      t.fellJ = S.fell * k * k;
      t.collider = this.props.addCollider({
        type: 'cylinder', x, z, y0: gy - 0.3, y1: gy + H * S.trunkFrac, r, mass: Infinity, material: { ...WOODY }, stiffness: WOODY.stiffness, damping: WOODY.damping,
        kind: 'tree', name: label ? `${S.name} (${label})` : S.name, broken: false, onContact: treeOnContact, onGive: treeOnGive, giveFrac: 0.12, breakJ: t.fellJ, _sys: this, _t: t,
      });
    }
    if (S.flam && this.props.fire) {
      t.fire = this.props.fire.addFlammable({
        x, y: gy, z, r: S.bush ? t.r : Math.max(0.8, H * 0.16), h: S.bush ? H : H * 0.9, secs: S.flam, name: S.bush ? `${S.name} bush` : S.name,
        onBurnt: () => this._char(t),
      });
    }
    this.trees.push(t);
    return t;
  }

  count(species) { return species ? this.trees.filter(t => t.species === species).length : this.trees.filter(t => !t.S.bush).length; }
  bushes() { return this.trees.filter(t => t.S.bush).length; }

  build() {
    const M = leafMaterials();
    this.group = new THREE.Group();
    this.group.name = 'trees';
    // One mesh per species (and one of trunks) per 1024 m square of the map (a quarter of it: finer squares cost more draw calls than they save), each with a sphere round everything in
    // it: what is behind the camera or off to the side is then not drawn, in the picture or in the shadow pass.
    this.meshes = [];
    const cells = new Map(), geos = {}, tGeo = trunkGeo();
    for (const t of this.trees) {
      const k = Math.floor(t.x / TREE_CELL) + '|' + Math.floor(t.z / TREE_CELL);
      let a = cells.get(k); if (!a) cells.set(k, a = []);
      a.push(t);
    }
    for (const sp of Object.keys(TREE_SPECIES)) {
      if (!this.trees.some(t => t.species === sp)) continue;
      for (let i = 0; i < (OLD_DRAWS[sp] || 0); i++) this.rng.next();
      geos[sp] = canopyGeo(sp);
    }
    const make = (geo, material, arr, name) => {
      const m = new THREE.InstancedMesh(geo, material, arr.length);
      m.name = name;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // (the sphere is worked out from where the trees stand, not from their matrices: a tree that is taken off the
      // map is drawn at no size at the origin; and it has room in it for every tree to fall over, any way)
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const t of arr) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); y0 = Math.min(y0, t.gy); y1 = Math.max(y1, t.gy + t.H); }
      const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      let r = 0;
      for (const t of arr) r = Math.max(r, Math.hypot(t.x - c.x, t.gy - c.y, t.z - c.z) + t.H * Math.max(1.3, t.S.w || 1) + 2);
      m.boundingSphere = new THREE.Sphere(c, r);
      this.meshes.push(m);
      this.group.add(m);
      return m;
    };
    for (const [key, all] of cells) {
      const trunks = all.filter(t => !t.S.bush);
      if (trunks.length) {
        const m = make(tGeo, M.bark, trunks, `treeTrunks|${key}`);
        trunks.forEach((t, i) => { t.trunkMesh = m; t.trunk = i; m.setColorAt(i, _c.setHex(t.S.color).multiplyScalar(0.9 + 0.2 * hash01(t.x, t.z, 3))); });
      }
      for (const sp of Object.keys(geos)) {
        const arr = all.filter(t => t.species === sp);
        if (!arr.length) continue;
        const m = make(geos[sp], BLADED[sp] ? M.blade : M.leaf, arr, `canopy_${sp}|${key}`);
        arr.forEach((t, i) => { t.mesh = m; t.inst = i; m.setColorAt(i, leafTint(t)); });
      }
    }
    for (const t of this.trees) this._write(t);
  }

  /**
   * Ramps take the ground they stand on: a tree or bush standing where a ramp goes is taken out while the ramps are
   * there (the planner keeps ramps away from trees, so this is only ever the odd sapling). defs: [{x,z,dx,dz,L,W}] or null.
   */
  keepOff(defs) {
    const key = defs && defs.length ? defs.map((d) => `${d.x},${d.z},${d.dx},${d.dz},${d.L},${d.W}`).join('|') : '';
    if (key === (this._offKey || '')) return false;
    this._offKey = key;
    const hit = key ? rampKeepOut(defs, -3, 6, 3) : null;
    for (const t of this.trees) {
      let off = !!t.never;
      if (hit && !off && hit(t.x, t.z, t.r || 0)) off = true;
      if (off === !!t.off) continue;
      t.off = off;
      if (t.collider) t.collider.broken = off || !!t.felled;
      if (t.fire) t.fire.gone = off;
      this._write(t);
    }
    return true;
  }

  _write(t) {
    const S = t.S;
    if (t.off) {
      t.mesh.setMatrixAt(t.inst, _m.makeScale(0, 0, 0)); t.mesh.instanceMatrix.needsUpdate = true;
      if (t.trunkMesh) { t.trunkMesh.setMatrixAt(t.trunk, _m); t.trunkMesh.instanceMatrix.needsUpdate = true; }
      return;
    }
    // lean about the base: the sway (lx, lz), plus the fall once it has gone over
    const lx = t.lx + t.dx * t.fall, lz = t.lz + t.dz * t.fall;
    const th = Math.hypot(lx, lz);
    if (th > 1e-6) _q.setFromAxisAngle(_v.set(lz / th, 0, -lx / th), th); else _q.identity();
    _q.multiply(_q2.setFromAxisAngle(_up, t.rot));
    const w = t.H * (S.w || 1), burnt = t.charred ? 0.8 : 1;
    _p.set(t.x, t.gy - (S.bush ? 0.15 : 0), t.z);
    // (a burnt tree's crown shrinks sideways, not down: shrunk down, it left the top of the trunk standing out of it,
    // and the trunk cannot shrink with it, for its collider does not, Phase 5 review)
    _s.set(w * burnt, t.H * (S.bush ? 0.9 * burnt : 1), w * burnt);
    t.mesh.setMatrixAt(t.inst, _m.compose(_p, _q, _s));
    t.mesh.instanceMatrix.needsUpdate = true;
    if (t.trunkMesh) {
      // (drawn up into the crown, TRUNK_TOP: the collider stops at trunkFrac)
      _p.set(t.x, t.gy - 0.3, t.z); _s.set(t.r * 2, t.H * (TRUNK_TOP[t.species] ?? S.trunkFrac) + 0.3, t.r * 2);
      t.trunkMesh.setMatrixAt(t.trunk, _m.compose(_p, _q, _s));
      t.trunkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _wake(t) { if (!t.on) { t.on = true; this.active.push(t); } }

  // called from the tyre physics, every substep in contact: no allocation
  _treeHit(c, info) {
    const t = c._t;
    if (t.felled) return;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt || 0.001) : 0);
    if (!J) return;
    const n = info.normal;
    const jx = n ? n.x * J : J, jz = n ? n.z * J : 0;
    t.Jx += jx; t.Jz += jz; t.jNew += Math.hypot(jx, jz); t.jAge = 0;
    this._wake(t);
    // more than it can take: let the tyre through right now
    if (t.fellJ && Math.hypot(t.Jx, t.Jz) > t.fellJ && !this.props.puppet) this._fell(t);
  }

  /** Told by the other phone (two-player, watching): this one came down, that way. True if it changed anything. */
  forceFell(c, dx, dz) {
    const t = c._t;
    if (c._sys !== this || !t || t.felled || !t.fellJ) return false;
    if (dx || dz) { t.Jx = dx; t.Jz = dz; } else { t.Jx = 1; t.Jz = 0; }       // (straight along z has dx = 0: that is a direction)
    this._wake(t);
    this._fell(t);
    return true;
  }

  _fell(t) {
    const l = Math.hypot(t.Jx, t.Jz) || 1;
    t.felled = true; t.dx = t.Jx / l; t.dz = t.Jz / l; t.fallV = 0.9; t.fall = 0.05;
    t.collider.broken = true;
    const P = this.props;
    P._event('treeFelled', { collider: t.collider, kind: 'treeFelled', id: 'fell' + t.collider.id, name: t.S.name, x: t.x, y: t.gy + 1, z: t.z, award: { ...AWARD_FELLED, hit: `Timber! ${cap(shortName(t.S.name))} down` } });
    P.fx('leaves', t.x, t.gy + t.H * 0.7, t.z, 40, t.S.leaf, t.H * 0.3);
    if (P.debris) P.debris.spawn(8, t.x, t.gy + 0.4, t.z, t.dx * 2, 2, t.dz * 2, 3, t.S.color, 0.16 + t.r * 0.5, 3);
  }

  _char(t) {
    t.charred = true;
    const k = 0.16;
    t.mesh.setColorAt(t.inst, _c.setRGB(k, k * 0.9, k * 0.8));
    if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true;
    this._write(t);
  }

  update(dt) {
    if (dt > 0) WIND.value = (WIND.value + Math.min(dt, 0.1)) % 3600;       // (the breeze in the leaves: drawn, not simulated)
    if (!this.active.length) return;
    dt = Math.min(dt, 0.05);
    const P = this.props;
    let w = 0;
    for (const t of this.active) {
      const S = t.S;
      if (t.jNew > 0) {
        const jn = t.jNew; t.jNew = 0;
        const l = Math.hypot(t.Jx, t.Jz) || 1;
        const om = 2 * Math.PI * (S.f || 2.2);
        if (S.bush) {
          // a bush is pushed flat-ish and springs back
          const a = Math.min(0.5, jn / 900) * om;
          t.wx += t.Jx / l * a; t.wz += t.Jz / l * a;
        } else if (!t.felled) {
          const a = S.bend * om * Math.min(1.2, jn / t.fellJ);
          t.wx += t.Jx / l * a; t.wz += t.Jz / l * a;
        }
        // what falls out of it
        t.shed += jn;
        const unit = S.bush ? 160 : Math.max(60, t.fellJ * 0.012);
        if (t.shed > unit && !t.charred) {
          const n = Math.min(30, Math.round(t.shed / unit) + 3);
          t.shed = 0;
          P.fx('leaves', t.x, t.gy + t.H * (S.bush ? 0.5 : 0.72), t.z, n, S.leaf, S.bush ? t.r : t.H * 0.25);
          if (!S.bush && !t.dropped && jn > t.fellJ * 0.02) {
            t.dropped = true;
            if (S.drop && P.debris) { const fruit = S.drop === 'apples' || S.drop === 'kaki'; P.debris.spawn(fruit ? 7 : 4, t.x, t.gy + t.H * 0.7, t.z, 0, 0, 0, t.H * 0.35, S.drop === 'kaki' ? [0xf07818, 0xe8601a, 0xd88a2a] : fruit ? [0xc8281e, 0xd8482a, 0x9ab83a] : 0x5a4027, fruit ? 0.11 : 0.14, 6, fruit ? 'round' : 'chunk'); }
            if (S.possum && this.rng.chance(S.possum)) {
              if (P.debris) P.debris.spawn(1, t.x, t.gy + t.H * 0.75, t.z, t.Jx / l * 2, 1, t.Jz / l * 2, 1, 0x6a5a4a, 0.42, 5, 'plank');
              P._event('possum', { kind: 'possum', id: 'possum' + t.collider.id, name: 'Possum', x: t.x, y: t.gy + t.H * 0.7, z: t.z, award: AWARD_POSSUM });
            }
          }
        }
      }
      if ((t.jAge += dt) > 0.3) { t.Jx = 0; t.Jz = 0; }
      let moving = true;
      if (t.felled) {
        // topple: it accelerates over, thumps down, and stays there
        const lie = Math.PI / 2 - 0.12;
        if (t.fall < lie || Math.abs(t.fallV) > 0.05) {
          t.fallV += 2.6 * Math.sin(Math.max(0.1, t.fall)) * dt * (8 / Math.max(4, t.H));
          t.fall += t.fallV * dt;
          if (t.fall >= lie) {
            t.fall = lie;
            if (t.fallV > 0.5) { P.fx('leaves', t.x + t.dx * t.H * 0.7, t.gy + 0.5, t.z + t.dz * t.H * 0.7, 18, S.leaf, t.H * 0.25); P._event('treeDown', { kind: 'thud', x: t.x, y: t.gy, z: t.z, size: t.H }); }
            t.fallV = t.fallV > 0.6 ? -t.fallV * 0.2 : 0;
          }
        } else moving = false;
        t.lx *= Math.exp(-4 * dt); t.lz *= Math.exp(-4 * dt);
      } else {
        const om = 2 * Math.PI * (S.f || 2.2), zeta = S.bush ? 0.35 : 0.11;
        t.wx += (-om * om * t.lx - 2 * zeta * om * t.wx) * dt; t.wz += (-om * om * t.lz - 2 * zeta * om * t.wz) * dt;
        t.lx += t.wx * dt; t.lz += t.wz * dt;
        const cap = S.bush ? 0.9 : S.bend * 1.4, l = Math.hypot(t.lx, t.lz);
        if (l > cap) { t.lx *= cap / l; t.lz *= cap / l; }
        if (l < 0.002 && Math.hypot(t.wx, t.wz) < 0.01 && t.jAge > 0.3) { t.lx = t.lz = t.wx = t.wz = 0; moving = false; }
      }
      this._write(t);
      if (moving) this.active[w++] = t; else t.on = false;
    }
    this.active.length = w;
  }

  reset() {
    let col = false;
    for (const t of this.trees) {
      if (!(t.on || t.felled || t.charred || t.dropped || t.lx || t.lz)) continue;
      t.lx = t.lz = t.wx = t.wz = t.Jx = t.Jz = t.jNew = t.shed = 0; t.jAge = 9; t.on = false; t.dropped = false;
      t.felled = false; t.fall = 0; t.fallV = 0; t.collider.broken = !!t.off;
      if (t.charred) { t.charred = false; t.mesh.setColorAt(t.inst, leafTint(t)); col = true; if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true; }
      this._write(t);
    }
    this.active.length = 0;
    return col;
  }

  /** Take trees away for good (a launch site added later needs the ground). fn(t) -> true to remove. After build(). */
  never(fn) {
    for (const t of this.trees) {
      if (t.never || !fn(t)) continue;
      t.never = true; t.off = true; this._nevers = true;
      if (t.collider) t.collider.broken = true;
      if (t.fire) t.fire.gone = true;
      if (t.mesh) this._write(t);
    }
  }

  /** After the fire system's own reset: what has been taken out for a ramp does not burn. */
  afterReset() {
    if (!this._offKey && !this._nevers) return;
    for (const t of this.trees) if (t.off && t.fire) t.fire.gone = true;
  }
}

// a number in [0, 1) that belongs to a place (so that a tree's colour is its own, whatever is planted after it)
function hash01(x, z, k = 0) {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
// each tree's own shade of its species' green: lighter or darker (t.tint), and a little warmer or cooler
function leafTint(t) {
  const w = (hash01(t.x, t.z, 1) - 0.5) * 0.14;
  return _c.setRGB(t.tint * (1 + w), t.tint, t.tint * (1 - w * 1.6));
}

function shortName(n) { return String(n).replace(/\s*\(.*\)$/, '').toLowerCase(); }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
