// Shared helpers for the props system: seeded RNG, feature normalisation, small 2D geometry,
// a vertex-coloured geometry builder (merges low-poly parts without BufferGeometryUtils) and
// the spatial hash grid used by Props.queryColliders.
import { addRim } from '../../render/stylizedShader.js';
import * as THREE from '../../../vendor/three.module.min.js';
import { patching } from '../../render/shaderPatch.js';
import { trimPatch } from '../../render/trim.js';

export { THREE };

// ---------------------------------------------------------------- RNG
export class Rng {
  constructor(seed = 1) {
    this.s = (Math.floor(Number(seed) || 0) ^ 0x9e3779b9) >>> 0;
    if (this.s === 0) this.s = 0x1234567;
  }
  next() { // mulberry32
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  gauss() { return (this.next() + this.next() + this.next() - 1.5) * 1.414; }
}

// ---------------------------------------------------------------- feature normalisation
// Terrain features are documented loosely ("{ type, name, ... }"), so accept common shapes:
// points/polygon/path/line/vertices/coords/outline as [{x,z}|{x,y,z}|[x,z]|[x,y,z]].
export function toXZ(p) {
  if (!p) return null;
  if (Array.isArray(p)) {
    if (p.length >= 3) return { x: +p[0], z: +p[2] };
    if (p.length === 2) return { x: +p[0], z: +p[1] };
    return null;
  }
  if (typeof p === 'object' && Number.isFinite(p.x)) {
    const z = Number.isFinite(p.z) ? p.z : (Number.isFinite(p.y) ? p.y : NaN);
    if (Number.isFinite(z)) return { x: +p.x, z: +z };
  }
  return null;
}

export function featurePoints(f) {
  if (!f) return null;
  const raw = f.points || f.polygon || f.path || f.line || f.polyline || f.vertices || f.coords || f.outline || f.edge || f.boundary;
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const p of raw) { const q = toXZ(p); if (q && Number.isFinite(q.x) && Number.isFinite(q.z)) out.push(q); }
  return out.length ? out : null;
}

export function featurePos(f) {
  if (!f) return null;
  const p = toXZ(f.position || f.center || f.centre || f.pos || f.site || f.location);
  if (p) return p;
  if (Number.isFinite(f.x) && Number.isFinite(f.z)) return { x: f.x, z: f.z };
  if (Number.isFinite(f.cx) && Number.isFinite(f.cz)) return { x: f.cx, z: f.cz };
  const pts = featurePoints(f);
  if (pts) { let x = 0, z = 0; for (const q of pts) { x += q.x; z += q.z; } return { x: x / pts.length, z: z / pts.length }; }
  return null;
}

export function featureYaw(f, fallback = 0) {
  const v = f && (f.heading ?? f.yaw ?? f.rotation ?? f.angle ?? f.orientation);
  return Number.isFinite(v) ? v : fallback;
}

export function featureRadius(f, fallback) {
  const v = f && (f.radius ?? f.r ?? f.size);
  return Number.isFinite(v) ? v : fallback;
}

// ---------------------------------------------------------------- 2D geometry
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function distToSeg(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = ax + dx * t - x, pz = az + dz * t - z;
  return Math.sqrt(px * px + pz * pz);
}

export function distToPolyline(x, z, pts, closed = false) {
  let d = Infinity;
  const n = pts.length;
  if (n === 1) return Math.hypot(x - pts[0].x, z - pts[0].z);
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const e = distToSeg(x, z, a.x, a.z, b.x, b.z);
    if (e < d) d = e;
  }
  return d;
}

// Segment intersection (2D, xz). Returns true if segments p1p2 and p3p4 cross.
export function segsCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

export function polyArea(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j].x + poly[i].x) * (poly[j].z - poly[i].z);
  return Math.abs(a) / 2;
}

export function polyCentroid(poly) {
  let x = 0, z = 0;
  for (const p of poly) { x += p.x; z += p.z; }
  return { x: x / poly.length, z: z / poly.length };
}

// ---------------------------------------------------------------- geometry builder
const _v = new THREE.Vector3();
const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export function mat(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// Collects non-indexed, vertex-coloured triangles; build() gives a flat-shaded BufferGeometry.
export class GeoBuilder {
  constructor() { this.pos = []; this.col = []; this.fx = null; this.fxS = 0; this.fxG = 0; }
  /**
   * What is drawn from now on shines (0..1: how much sun glints off it) and glows at night (0..1: a lit window). Only a
   * builder that ever sets them carries the extra attribute (aFx); the material that reads it is buildingMaterial().
   */
  fxSet(shine = 0, glow = 0) {
    if (!this.fx && (shine || glow)) this.fx = new Array((this.pos.length / 3) * 2).fill(0);
    this.fxS = shine; this.fxG = glow;
    return this;
  }
  _fxPush(n) { if (this.fx) for (let i = 0; i < n; i++) this.fx.push(this.fxS, this.fxG); }
  // colorFn(faceIndex, cx, cy, cz) -> hex or null (override per face, e.g. flowers on a canopy)
  add(geometry, matrix, color, colorFn = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position;
    _c.set(color);
    const base = this.pos.length;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      if (matrix) _v.applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
    }
    this._fxPush(p.count);
    for (let f = 0; f < p.count / 3; f++) {
      let r = _c.r, gg = _c.g, b = _c.b;
      if (colorFn) {
        const o = base + f * 9;
        const cx = (this.pos[o] + this.pos[o + 3] + this.pos[o + 6]) / 3;
        const cy = (this.pos[o + 1] + this.pos[o + 4] + this.pos[o + 7]) / 3;
        const cz = (this.pos[o + 2] + this.pos[o + 5] + this.pos[o + 8]) / 3;
        const hex = colorFn(f, cx, cy, cz);
        if (hex != null) { const cc = new THREE.Color(hex); r = cc.r; gg = cc.g; b = cc.b; }
      }
      for (let k = 0; k < 3; k++) this.col.push(r, gg, b);
    }
    if (g !== geometry) g.dispose();
    return this;
  }
  /**
   * A glTF model already baked to plain arrays (render/modelKit.js bakeParts): positions placed by matrix, each vertex
   * its own colour (linear, as the builder keeps them). Normals are worked out again in build(), like everything else.
   */
  addColoured(pos, col, matrix) {
    for (let i = 0; i < pos.length; i += 3) {
      _v.set(pos[i], pos[i + 1], pos[i + 2]);
      if (matrix) _v.applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
    }
    for (let i = 0; i < col.length; i++) this.col.push(col[i]);
    this._fxPush(pos.length / 3);
    return this;
  }
  // Raw quad / triangle helpers (world coords)
  tri(a, b, c, color) {
    _c.set(color);
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) this.col.push(_c.r, _c.g, _c.b);
    this._fxPush(3);
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  get triangles() { return this.pos.length / 9; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.fx) g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- materials (shared, cheap)
let _mats = null;
// Fence wire. Seven or eight wires a hand apart are seven or eight lines on top of one another once the fence is a
// paddock away, and a fence drawn like that is a white stripe across the farm: so the wire thins out with distance (as 2.5 mm of wire does), and
// what is left of a far fence is its posts.
function wireMaterial() {
  const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = patching(sh.fragmentShader, 'fence wire fragment').before('#include <fog_fragment>', '#ifdef USE_FOG\n  gl_FragColor.a *= clamp(14.0 / vFogDepth, 0.025, 1.0);\n#endif').src;
  };
  return m;
}

// The buildings' material: Lambert's light, plus a sun glint where the drawing said so (iron, glass) and a warm glow
// from lit windows at night (GeoBuilder.fxSet, attribute aFx = shine, glow). Phong with no shine is Lambert.
export const buildingGlow = { value: 0 };          // 0 by day, 1 at night (props.setNight)
const WINDOW_LIGHT = '0.95, 0.62, 0.3';
let _bmat = null;
export function buildingMaterial() {
  if (_bmat) return _bmat;
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, specular: 0x9a9a9a, shininess: 48 });
  m.name = 'buildings';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTyGlow = buildingGlow;
    sh.vertexShader = patching(sh.vertexShader, 'buildings vertex')
      .after('#include <common>', 'attribute vec2 aFx;\nvarying vec2 vFx;')
      .after('#include <begin_vertex>', 'vFx = aFx;')
      .src;
    sh.fragmentShader = patching(sh.fragmentShader, 'buildings fragment')
      .after('#include <common>', 'varying vec2 vFx;\nuniform float uTyGlow;')
      .after('#include <specularmap_fragment>', 'specularStrength *= vFx.x;')
      .after('#include <emissivemap_fragment>', `totalEmissiveRadiance += vec3( ${WINDOW_LIGHT} ) * ( vFx.y * uTyGlow );`)
      .src;
    trimPatch(sh, 'buildings');               // (iron, timber and painted boards: render/trim.js)
  };
  m.customProgramCacheKey = () => 'tyBuildings';
  _bmat = m;
  return m;
}

function trimmed(m, where, band) {
  m.onBeforeCompile = (sh) => trimPatch(sh, where, { band });
  m.customProgramCacheKey = () => 'tyTrim-' + band;
  return m;
}

export function materials() {
  if (_mats) return _mats;
  _mats = {
    lambert: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    lambertDouble: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
    // (the animals: the same, with the stylised light's rim, render/stylizedShader.js)
    lambertRim: addRim(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 0.45),
    wire: wireMaterial(),
    power: new THREE.LineBasicMaterial({ color: 0x2a2a2a }),
    // fence timber: posts, strainers and battens show the trim sheet's macrocarpa grain (render/trim.js)
    timber: trimmed(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 'fence timber', 'timber'),
    timberDouble: trimmed(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), 'fence battens', 'timber'),
  };
  return _mats;
}

export function instanced(geometry, material, count, name) {
  const m = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  m.count = count;
  m.name = name;
  m.frustumCulled = false; // instances span the whole map and many move
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}

// ---------------------------------------------------------------- spatial hash
export class SpatialGrid {
  constructor(cell = 16, min = -1024, size = 2048) {
    this.cell = cell;
    this.min = min;
    this.n = Math.ceil(size / cell);
    this.cells = new Array(this.n * this.n).fill(null);
    this.touched = []; // for dynamic grids: cell indices with content
  }
  ci(v) { const i = Math.floor((v - this.min) / this.cell); return i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }
  /** Add c over the box. The squares it went into are kept on it (c._gx0.._gz1), so remove() can take it out again. */
  insert(c, minx, minz, maxx, maxz) {
    const x0 = this.ci(minx), x1 = this.ci(maxx), z0 = this.ci(minz), z1 = this.ci(maxz);
    c._gx0 = x0; c._gx1 = x1; c._gz0 = z0; c._gz1 = z1; c._gin = this;
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const k = iz * this.n + ix;
        let a = this.cells[k];
        if (!a) { a = this.cells[k] = []; a.t = false; }
        if (!a.t) { a.t = true; this.touched.push(k); }
        a.push(c);
      }
    }
  }
  /** Take c out of the squares insert() put it in (nothing if it is not in this grid). */
  remove(c) {
    if (c._gin !== this) return;
    c._gin = null;
    for (let iz = c._gz0; iz <= c._gz1; iz++) {
      for (let ix = c._gx0; ix <= c._gx1; ix++) {
        const a = this.cells[iz * this.n + ix];
        if (!a) continue;
        const i = a.indexOf(c);
        if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); }
      }
    }
  }
  clear() {
    for (let i = 0; i < this.touched.length; i++) { const a = this.cells[this.touched[i]]; if (a) { a.length = 0; a.t = false; } }
    this.touched.length = 0;
  }
}

export function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
export function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

/**
 * Whether a point is in the way of any of the ramps defs [{ x, z, dx, dz, L, W }]: within s0..L+s1 along a ramp and
 * |u| < W/2 + pad (+ r) across it. The defs are put in 32 m cells first, so a hill of twenty thousand things against
 * two hundred ramps is one or two tests each (review 1.29: it was every thing against every ramp, 0.4 s a roll).
 *   const hit = rampKeepOut(defs, -3, 10, 5); hit(x, z, r)
 */
export function rampKeepOut(defs, s0, s1, pad) {
  const cells = new Map(), C = 32, rad = [];
  defs.forEach((d, k) => {
    const l = Math.hypot(d.dx, d.dz) || 1, ux = d.dx / l, uz = d.dz / l, w = d.W / 2 + pad + 6;
    rad.push({ x: d.x, z: d.z, ux, uz, s0, s1: d.L + s1, w: d.W / 2 + pad });
    const xs = [], zs = [];
    for (const s of [s0, d.L + s1]) for (const u of [-w, w]) { xs.push(d.x + ux * s - uz * u); zs.push(d.z + uz * s + ux * u); }
    const i0 = Math.floor(Math.min(...xs) / C), i1 = Math.floor(Math.max(...xs) / C), j0 = Math.floor(Math.min(...zs) / C), j1 = Math.floor(Math.max(...zs) / C);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i * 100003 + j; let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(k); }
  });
  return (x, z, r = 0) => {
    const a = cells.get(Math.floor(x / C) * 100003 + Math.floor(z / C));
    if (!a) return false;
    for (const k of a) {
      const q = rad[k], s = (x - q.x) * q.ux + (z - q.z) * q.uz, u = (z - q.z) * q.ux - (x - q.x) * q.uz;
      if (s > q.s0 && s < q.s1 && Math.abs(u) < q.w + r) return true;
    }
    return false;
  };
}
