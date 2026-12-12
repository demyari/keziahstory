// Power poles and lines, concrete troughs, papa rocks, and one merged static mesh for the woolshed + yards,
// farmhouse, ute, trig beacon, lighthouse, cattle stops and letterbox posts. (Trees and bushes live in flora.js.)
import { WreckSystem } from './wrecks.js';
import { THREE, GeoBuilder, materials, buildingMaterial, instanced, mat, clamp } from './util.js';
import { drawModel, clippedParts } from './modelGeo.js';
import { footprint, stilts, plinth, steps, rampDown, place, FOOT } from './footing.js';
import { partsBox, fitPoint } from '../../render/modelKit.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q2 = new THREE.Quaternion();

const WOODY = { mu: 0.6, restitution: 0.2, stiffness: 8.0e5, damping: 6.0e3 };
const GORSE = { mu: 0.9, restitution: 0.05, stiffness: 2.5e4, damping: 5.0e3 };
const CONCRETE = { mu: 0.6, restitution: 0.2, stiffness: 1.5e6, damping: 1.0e4 };
const IRON = { mu: 0.4, restitution: 0.35, stiffness: 1.0e6, damping: 8.0e3 };
const TIMBER = { mu: 0.5, restitution: 0.25, stiffness: 6.0e5, damping: 5.0e3 };
const ROCK = { mu: 0.7, restitution: 0.35, stiffness: 2.0e6, damping: 1.2e4 };

// ------------------------------------------------------------------------------ simple instanced statics
export function buildPoles(props, poles, lines) {
  const M = materials();
  const group = new THREE.Group();
  group.name = 'power';
  if (poles.length) {
    const g = new GeoBuilder();
    g.add(new THREE.CylinderGeometry(0.11, 0.15, 10.5, 6, 1, true), mat(0, 10.5 / 2 - 1.2, 0), 0x6c5b49);
    g.add(new THREE.BoxGeometry(0.12, 0.12, 2.2), mat(0, 8.9, 0), 0x6c5b49);
    for (const z of [-0.95, 0, 0.95]) g.add(new THREE.OctahedronGeometry(0.09, 0), mat(0, 9.08, z, 0, 0, 0, 0.7, 1.3, 0.7), 0x9bb0b8);
    const mesh = instanced(g.build(), M.lambert, poles.length, 'powerPoles');
    poles.forEach((p, i) => {
      _p.set(p.x, p.y, p.z); _q.setFromAxisAngle(_up, p.yaw); _s.set(1, 1, 1);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    group.add(mesh);
  }
  if (lines.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const ls = new THREE.LineSegments(g, M.power);
    ls.name = 'powerLines';
    ls.frustumCulled = false;
    group.add(ls);
  }
  return group;
}

export function instancedStatic(geo, list, name) {
  const M = materials();
  const mesh = instanced(geo, M.lambert, list.length, name);
  const col = new THREE.Color();
  list.forEach((o, i) => {
    _p.set(o.x, o.y, o.z); _q.setFromAxisAngle(_up, o.yaw || 0); _s.set(o.sx || 1, o.sy || 1, o.sz || 1);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    if (o.color != null) mesh.setColorAt(i, col.setHex(o.color));
  });
  return mesh;
}

export function troughGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.CylinderGeometry(0.9, 0.95, 0.65, 10, 1, true), mat(0, 0.25, 0), 0xa9a69c);
  g.add(new THREE.CircleGeometry(0.88, 10), mat(0, 0.48, 0, -Math.PI / 2, 0, 0), 0x4d6f7a);
  g.add(new THREE.BoxGeometry(0.3, 0.2, 0.3), mat(0.75, 0.62, 0), 0x8f8c84); // ballcock cover
  return g.build();
}

export function rockGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.DodecahedronGeometry(1, 0), mat(0, 0, 0, 0, 0, 0, 1, 0.7, 0.9), 0x8e8a7e);
  return g.build();
}

// ------------------------------------------------------------------------------ merged static builder
// Frame helper: local coordinates relative to an origin with a THREE-style yaw (local +X = (cos, 0, -sin)).
/** A colour darker by k (each channel times k). */
export function shadeHex(c, k) { return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k); }

// The woolshed model's loading ramp runs 2 m past its end wall (model +Z, 3.6 to 5.6): colliders are boxes, so a
// sloped ramp could not be hit and would be a thing shown that is not there (rule 22b). It is left out (review 1.32).
const WOOLSHED_KEEP = (x, y, z) => z < 3.8;   // (the walls, trim and eaves end by 3.79)

/**
 * The woolshed model in a w x d shed's place: one even scale, as big as fits the footprint (its +Z end turned to +X,
 * along the shed), centred, feet on y = 0. { fit, box (what is drawn, fitted), half (the collider's half sizes: x, -, z),
 * floor (the board's height) }, or null when the model is not loaded.
 */
export function woolshedFit(w, d) {
  const parts = clippedParts('woolshed', WOOLSHED_KEEP);
  if (!parts || !parts.length) return null;
  const r = partsBox(parts);
  // after the quarter turn the model's z runs along x, its x along z (x' = z, z' = -x: modelKit fitBox)
  const s = Math.min(w / (r.max[2] - r.min[2]), d / (r.max[0] - r.min[0]));
  const fit = { turn: 1, s: [s, s, s], t: [-s * (r.min[2] + r.max[2]) / 2, 0, s * (r.min[0] + r.max[0]) / 2] };
  const a = fitPoint(fit, r.min[0], Math.max(0, r.min[1]), r.min[2]), b = fitPoint(fit, r.max[0], r.max[1], r.max[2]);
  const box = { min: [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])] };
  const half = [Math.max(box.max[0], -box.min[0]), box.max[1] / 2, Math.max(box.max[2], -box.min[2])];
  const red = partsBox(parts, (p) => p.name === 'shed_red');
  return { fit, box, half, floor: s * (Number.isFinite(red.min[1]) ? red.min[1] : 0) };
}

export class StaticBuilder {
  constructor(props) {
    this.props = props;
    this.gb = new GeoBuilder();
    // every building it draws can fall down (wrecks.js); the woolshed, the farmhouse and the lighthouse here, the rest in buildings.js
    this.wrecks = props.wrecks = new WreckSystem(props);
    wrapWrecks(this, ['woolshed', 'farmhouse', 'lighthouse']);
  }
  frame(x, y, z, yaw) { return { x, y, z, yaw, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(_up, yaw), new THREE.Vector3(1, 1, 1)) }; }
  toWorld(F, lx, ly, lz) { return new THREE.Vector3(lx, ly, lz).applyMatrix4(F.m); }
  box(F, lx, ly, lz, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    const m = F.m.clone().multiply(mat(lx, ly, lz, rx, ry, rz));
    this.gb.add(new THREE.BoxGeometry(sx, sy, sz), m, color);
  }
  cyl(F, lx, ly, lz, r, h, seg, color, open = false) {
    const m = F.m.clone().multiply(mat(lx, ly, lz));
    this.gb.add(new THREE.CylinderGeometry(r, r, h, seg, 1, open), m, color);
  }
  quadL(F, a, b, c, d, color) {
    const A = this.toWorld(F, ...a), B = this.toWorld(F, ...b), C = this.toWorld(F, ...c), D = this.toWorld(F, ...d);
    this.gb.quad([A.x, A.y, A.z], [B.x, B.y, B.z], [C.x, C.y, C.z], [D.x, D.y, D.z], color);
  }
  triL(F, a, b, c, color) {
    const A = this.toWorld(F, ...a), B = this.toWorld(F, ...b), C = this.toWorld(F, ...c);
    this.gb.tri([A.x, A.y, A.z], [B.x, B.y, B.z], [C.x, C.y, C.z], color);
  }
  // ---------------------------------------------------------------- detail (docs/ART-BIBLE.md, Buildings)
  // A wall frame W: { m } with the wall's face at z = 0, its outside towards +z, x along it, y up from the frame's 0.
  /** sb.fx(shine, glow): what is drawn next glints in the sun / glows at night (GeoBuilder.fxSet). */
  fx(shine = 0, glow = 0) { this.gb.fxSet(shine, glow); }
  /** A frame inside F: moved to (lx, ly, lz) and turned ry about the vertical. */
  sub(F, lx, ly, lz, ry = 0) { return { x: F.x, y: F.y, z: F.z, yaw: F.yaw + ry, m: F.m.clone().multiply(mat(lx, ly, lz, 0, ry, 0)) }; }
  /** The four walls of an hx by hz box in F: [{ W, half }] (+z, -z, +x, -x). */
  wallsOf(F, hx, hz) {
    return [{ W: this.sub(F, 0, 0, hz, 0), half: hx, side: 'front' }, { W: this.sub(F, 0, 0, -hz, Math.PI), half: hx, side: 'back' },
      { W: this.sub(F, hx, 0, 0, Math.PI / 2), half: hz, side: 'end' }, { W: this.sub(F, -hx, 0, 0, -Math.PI / 2), half: hz, side: 'end' }];
  }
  /** Corrugated iron on a wall frame: ridges a hand apart, each a crest and a trough, so the sun picks out every one. */
  corr(W, x0, x1, y0, y1, c1, c2, pitch = 0.3, depth = 0.035, shine = 0.3) {
    const n = Math.max(1, Math.round((x1 - x0) / Math.min(pitch, 0.32)));
    this.fx(shine, 0);
    for (let i = 0; i < n; i++) {
      const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, m = (a + b) / 2;
      this.quadL(W, [a, y0, 0], [m, y0, depth], [m, y1, depth], [a, y1, 0], c1);
      this.quadL(W, [m, y0, depth], [b, y0, 0], [b, y1, 0], [m, y1, depth], c2);
    }
    this.fx(0, 0);
  }
  /** Lapped weatherboards on a wall frame: each board's foot stands out from the one above, with a dark lip under it. */
  lap(W, x0, x1, y0, y1, c1, c2, board = 0.2) {
    const n = Math.max(1, Math.round((y1 - y0) / board)), t = 0.03;
    for (let i = 0; i < n; i++) {
      const a = y0 + (y1 - y0) * i / n, b = y0 + (y1 - y0) * (i + 1) / n, c = i % 2 ? c1 : c2;
      this.quadL(W, [x0, a, t], [x1, a, t], [x1, b, 0.004], [x0, b, 0.004], c);
      this.quadL(W, [x0, a, 0], [x1, a, 0], [x1, a, t], [x0, a, t], shadeHex(c, 0.62));
    }
  }
  /** A window on a wall frame, centred on (x, y): frame boards, a sill, glazing bars, glass that lights up at night. */
  window(W, x, y, w, h, o = {}) {
    const frame = o.frame ?? 0xf2efe6, glass = o.glass ?? 0x26323c, f = o.fw ?? 0.09, d = o.depth ?? 0.07;
    // (everything stands a little proud of the wall's face, clear of weatherboards and ridges)
    W = this.sub(W, 0, 0, o.z ?? 0.04);
    const p = this.toWorld(W, x, y, 0);
    const lit = o.lit ?? (Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) % 1) < 0.55;
    this.fx(o.shine ?? 1, lit ? 0.75 + 0.25 * ((Math.abs(Math.sin(p.x * 3.1 + p.z * 7.7) * 9871.3) % 1)) : 0);
    this.box(W, x, y, 0.01, w, h, 0.02, glass);
    this.fx(0, 0);
    this.box(W, x, y + h / 2 + f / 2, d / 2, w + 2 * f, f, d, frame);
    this.box(W, x, y - h / 2 - f / 2, d / 2, w + 2 * f, f, d, frame);
    this.box(W, x - w / 2 - f / 2, y, d / 2, f, h, d, frame);
    this.box(W, x + w / 2 + f / 2, y, d / 2, f, h, d, frame);
    if (o.sill !== false) this.box(W, x, y - h / 2 - f - 0.03, 0.08, w + 2 * f + 0.12, 0.06, 0.16, frame);
    const bars = o.bars ?? (w > 1.1 ? 'cross' : 'mid');
    if (bars === 'cross' || bars === 'mid') this.box(W, x, y + (bars === 'mid' ? 0 : h * 0.15), 0.035, w, 0.045, 0.05, frame);
    if (bars === 'cross') this.box(W, x, y, 0.035, 0.045, h, 0.05, frame);
    if (bars === 'v') this.box(W, x, y, 0.035, 0.07, h, 0.06, frame);
    if (bars === 'grid') { for (let k = 1; k < 4; k++) this.box(W, x - w / 2 + w * k / 4, y, 0.03, 0.03, h, 0.04, frame); for (let k = 1; k < 3; k++) this.box(W, x, y - h / 2 + h * k / 3, 0.03, w, 0.03, 0.04, frame); }
  }
  /** A door on a wall frame, its foot at y0: the leaf, a frame, a handle, a step in front. */
  door(W, x, y0, w, h, col, frame = 0xf2efe6, o = {}) {
    const f = 0.09, d = 0.07;
    W = this.sub(W, 0, 0, o.z ?? 0.04);
    this.box(W, x, y0 + h / 2, 0.015, w, h, 0.03, col);
    this.box(W, x, y0 + h + f / 2, d / 2, w + 2 * f, f, d, frame);
    for (const s of [-1, 1]) this.box(W, x + s * (w / 2 + f / 2), y0 + h / 2, d / 2, f, h, d, frame);
    if (o.glass !== false && h > 1.8) { this.fx(1, 0); this.box(W, x, y0 + h * 0.72, 0.035, w * 0.6, h * 0.3, 0.02, 0x26323c); this.fx(0, 0); }
    this.fx(0.8, 0); this.box(W, x + w * 0.36, y0 + h * 0.48, 0.06, 0.05, 0.12, 0.05, 0xc8c0a8); this.fx(0, 0);
    if (o.step !== false) this.box(W, x, y0 - 0.1, 0.35, w + 0.5, 0.2, 0.7, o.stepCol ?? 0x9a968e);
  }
  /**
   * A roof plane of corrugated iron or tile rows, from the eave edge a->b to the ridge edge d->c (points in F; c = d for a
   * hip end). Strips run up the slope; each is a crest and a trough.
   */
  corrPlane(F, a, b, c, d, c1, c2, pitch = 0.32, depth = 0.05, shine = 0.35) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / pitch));
    // the plane's outward normal: (b - a) x (d - a), turned to point up
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    // (the quads below face the way (b - a) x (d - a) does: turned over if that points down)
    const flip = ny < 0;
    const nl = (Math.hypot(nx, ny, nz) || 1) * (flip ? -1 : 1); nx /= nl; ny /= nl; nz /= nl;
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const up = (p, k) => [p[0] + nx * k, p[1] + ny * k, p[2] + nz * k];
    this.fx(shine, 0);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2;
      const e0 = lerp(a, b, t0), e1 = lerp(a, b, t1), em = up(lerp(a, b, tm), depth);
      const r0 = lerp(d, c, t0), r1 = lerp(d, c, t1), rm = up(lerp(d, c, tm), depth);
      if (!flip) { this.quadL(F, e0, em, rm, r0, c1); this.quadL(F, em, e1, r1, rm, c2); }
      else { this.quadL(F, r0, rm, em, e0, c1); this.quadL(F, rm, r1, e1, em, c2); }
    }
    this.fx(0, 0);
    // the underside, a little below: a roof seen from under its overhang is a roof, not a hole to the sky
    const dn = (p) => up(p, -0.03), U = shadeHex(c2, 0.55);
    if (!flip) this.quadL(F, dn(a), dn(d), dn(c), dn(b), U); else this.quadL(F, dn(b), dn(c), dn(d), dn(a), U);
  }
  /**
   * Fascia boards and a gutter along each eave edge of a roof (corners: the eave corners in F, in order round the roof),
   * downpipes at the corners listed in pipes, down to y = foot.
   */
  eaves(F, corners, foot = 0, o = {}) {
    const fascia = o.fascia ?? 0xf2efe6, gutter = o.gutter ?? 0xe8e4da, pipes = o.pipes ?? [0, 2];
    let cx = 0, cz = 0;
    for (const p of corners) { cx += p[0] / corners.length; cz += p[2] / corners.length; }
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      if (o.skip && o.skip.includes(i)) continue;
      const L = Math.hypot(b[0] - a[0], b[2] - a[2]), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, y = (a[1] + b[1]) / 2;
      let ry = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
      const E = this.sub(F, mx, y, mz, ry);
      // (which way is out: the edge frame's +z, or its -z)
      const out = Math.sign((Math.sin(ry) * (mx - cx) + Math.cos(ry) * (mz - cz))) || 1;
      this.box(E, 0, -0.1, out * 0.02, L + 0.04, 0.2, 0.04, fascia);
      if (!o.noGutter) { this.fx(0.25, 0); this.box(E, 0, -0.14, out * 0.1, L + 0.1, 0.12, 0.13, gutter); this.fx(0, 0); }
    }
    if (!o.noGutter) for (const k of pipes) {
      const p = corners[k % corners.length];
      const dx = p[0] - cx, dz = p[2] - cz, l = Math.hypot(dx, dz) || 1;
      const px = p[0] - dx / l * 0.3, pz = p[2] - dz / l * 0.3, h = p[1] - 0.2 - foot;
      if (h > 0.3) this.cyl(F, px, foot + h / 2, pz, 0.045, h, 6, gutter);
    }
  }
  // corrugated wall: along local x between x0..x1 on plane z = zc (faces +z if dir=1)
  corrWall(F, x0, x1, y0, y1, zc, dir, c1, c2, pitch = 0.6) {
    if (dir > 0) this.corr(this.sub(F, 0, 0, zc, 0), x0, x1, y0, y1, c1, c2, pitch);
    else this.corr(this.sub(F, 0, 0, zc, Math.PI), -x1, -x0, y0, y1, c1, c2, pitch);
  }
  corrWallZ(F, z0, z1, y0, y1, xc, dir, c1, c2, pitch = 0.6) {
    // (turned a quarter: +x out, the wall's x is -z; or -x out, the wall's x is +z)
    if (dir > 0) this.corr(this.sub(F, xc, 0, 0, Math.PI / 2), -z1, -z0, y0, y1, c1, c2, pitch);
    else this.corr(this.sub(F, xc, 0, 0, -Math.PI / 2), z0, z1, y0, y1, c1, c2, pitch);
  }
  collider(kind, name, F, lx, ly, lz, hx, hy, hz, material) {
    const c = this.toWorld(F, lx, ly, lz);
    // (props.addCollider files it with the building being drawn, if any: wrecks.js)
    return this.props.addCollider({
      type: 'box', cx: c.x, cy: c.y, cz: c.z, hx, hy, hz, yaw: F.yaw, mass: Infinity,
      material: { ...material }, stiffness: material.stiffness, damping: material.damping, kind, name, broken: false,
    });
  }

  // the lowest and highest ground under a footprint (a 5 x 5 grid over it: props/footing.js)
  groundRange(F, hx, hz) { return footprint(this.props.terrain, F.x, F.z, F.yaw, hx, hz); }

  /** Grade a level bench under a footprint (terrain.gradePad), then the ground range on it. */
  bench(x, z, yaw, hx, hz, kind, o = {}) {
    const T = this.props.terrain;
    if (T.gradePad) T.gradePad(x, z, hx, hz, yaw, { kind, ...o });
    return footprint(T, x, z, yaw, hx, hz);
  }

  woolshed(x, z, yaw, w = 24, d = 14) {
    const { lo, hi } = this.bench(x, z, yaw, w / 2, d / 2, 'woolshed');
    const F = this.frame(x, hi, z, yaw);
    const sub = hi - lo + 1.1; // piles: raised board, taller on the downhill side
    const PILE = 0x4a3b2c;
    const fl = 1.1, eave = 4.3, ridge = 6.6, hx = w / 2, hz = d / 2;
    // assets/models/woolshed.glb when it has loaded: woolshedFit (below) scales it evenly into this shed's footprint,
    // its feet on the highest ground under it; piles below it to the lowest ground, so it never floats on a slope.
    const M = woolshedFit(w, d);
    if (M) {
      // (its piles: a post under every bearer crossing, down into the ground, so no corner stands on air)
      const posts = stilts(this, F, (M.box.max[0] - M.box.min[0]) / 2 - 0.3, (M.box.max[2] - M.box.min[2]) / 2 - 0.3, PILE, { top: 0.1 });
      place(this.props, { kind: 'woolshed', cls: 'timber', x, z, yaw, hx: w / 2, hz: d / 2, floor: hi, posts, bottom: Math.min(...posts.map((q) => q.bottom)) });
      drawModel(this.gb, 'woolshed', F.m, null, { keep: WOOLSHED_KEEP, fit: M.fit });
      const bottom = -(hi - lo);
      this.collider('woolshed', 'Corrugated-iron woolshed', F, 0, (M.box.max[1] + bottom) / 2, 0, M.half[0], (M.box.max[1] - bottom) / 2, M.half[2], IRON);
      return { y: hi, floor: hi + M.floor };
    }
    const red1 = 0x9c3b2b, red2 = 0x8b3326, iron1 = 0x9aa0a4, iron2 = 0x868c90;
    // the raised board: its floor on piles, a post under every bearer crossing down into the ground, braced where tall
    this.box(F, 0, fl - 0.12, 0, w - 0.2, 0.24, d - 0.2, PILE);
    const posts = stilts(this, F, hx - 0.25, hz - 0.25, PILE, { top: fl - 0.24 });
    place(this.props, { kind: 'woolshed', cls: 'timber', x, z, yaw, hx, hz, floor: hi + fl - 0.24, posts, bottom: Math.min(...posts.map((q) => q.bottom)) });
    // walls (corrugated iron)
    this.corrWall(F, -hx, hx, fl - 0.1, eave, hz, 1, red1, red2);
    this.corrWall(F, -hx, hx, fl - 0.1, eave, -hz, -1, red1, red2);
    this.corrWallZ(F, -hz, hz, fl - 0.1, eave, hx, 1, red1, red2);
    this.corrWallZ(F, -hz, hz, fl - 0.1, eave, -hx, -1, red1, red2);
    // gables
    this.triL(F, [hx, eave, hz], [hx, eave, -hz], [hx, ridge, 0], red2);
    this.triL(F, [-hx, eave, -hz], [-hx, eave, hz], [-hx, ridge, 0], red2);
    // roof (two pitches with corrugation shading, overhang)
    const ox = 0.5, oz = 0.6, e = eave - 0.25;
    // (the underside of the overhang, so it is not open sky from below)
    this.box(F, 0, e - 0.03, 0, w + 2 * ox, 0.04, d + 2 * oz, 0x6e6a64);
    this.corrPlane(F, [-hx - ox, e, hz + oz], [hx + ox, e, hz + oz], [hx + ox, ridge, 0], [-hx - ox, ridge, 0], iron1, iron2, 0.3, 0.05, 0.45);
    this.corrPlane(F, [hx + ox, e, -hz - oz], [-hx - ox, e, -hz - oz], [-hx - ox, ridge, 0], [hx + ox, ridge, 0], iron1, iron2, 0.3, 0.05, 0.45);
    this.box(F, 0, ridge + 0.02, 0, w + 2 * ox, 0.1, 0.5, iron2);                                  // ridge capping
    this.eaves(F, [[-hx - ox, e, hz + oz], [hx + ox, e, hz + oz], [hx + ox, e, -hz - oz], [-hx - ox, e, -hz - oz]], fl - 0.2, { skip: [1, 3], pipes: [0, 1, 2, 3], fascia: red2, gutter: 0xb8bcbe });
    // big sliding door on its rail, shearing-board chutes, a row of small windows, louvre vent on the ridge
    const front = this.sub(F, 0, 0, hz + 0.04, 0), back = this.sub(F, 0, 0, -hz - 0.04, Math.PI);
    this.box(front, -3, fl + 1.4, 0.04, 4, 2.8, 0.08, 0x5a2a20);
    for (const k of [-1, 1]) this.box(front, -3, fl + 1.4, 0.09, 4 * 0.98, 0.1, 0.03, 0x4a221a, 0, 0, k * Math.atan2(2.6, 3.8));   // the cross brace
    this.box(front, -3, fl + 2.9, 0.1, 8.4, 0.12, 0.1, 0x3a3a3a);                                  // the rail
    for (let i = 0; i < 4; i++) this.box(back, 8 - i * 4.5, fl + 0.4, 0.04, 1.0, 0.7, 0.08, 0x2a2422);
    for (const W of [front, back]) for (const lx of [-9, -4.5, 4.5, 9]) if (W !== front || Math.abs(lx + 3) > 3) this.window(W, lx, fl + 2.55, 0.9, 0.6, { frame: 0xe8e4da, bars: 'mid' });
    this.box(F, 0, ridge + 0.3, 0, w * 0.5, 0.6, 1.2, iron2);
    // loading ramp to the yards
    rampDown(this, F, hx + 0.05, 0, 1, 0, 1.4, 0x6e5a40, fl);
    this.collider('woolshed', 'Corrugated-iron woolshed', F, 0, (ridge + 0.4 - sub + fl) / 2, 0, hx + 0.3, (ridge + 0.4 + sub - fl) / 2, hz + 0.3, IRON);
    return { y: hi, floor: hi + fl };
  }

  yards(x, z, yaw, w = 20, d = 16) {
    const F = this.frame(x, 0, z, yaw);
    const rail = 0x8e7b5f, postC = 0x6b583f;
    const T = this.props.terrain;
    const panel = (x0, z0, x1, z1, name) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(L / 3));
      for (let i = 0; i <= n; i++) {
        const lx = x0 + (x1 - x0) * i / n, lz = z0 + (z1 - z0) * i / n;
        const wp = this.toWorld(F, lx, 0, lz);
        const gy = T.heightAt(wp.x, wp.z);
        this.box(this.frame(wp.x, gy, wp.z, yaw), 0, 0.6, 0, 0.14, 1.3, 0.14, postC);
      }
      for (let i = 0; i < n; i++) {
        const ax = x0 + (x1 - x0) * i / n, az = z0 + (z1 - z0) * i / n, bx = x0 + (x1 - x0) * (i + 1) / n, bz = z0 + (z1 - z0) * (i + 1) / n;
        const A = this.toWorld(F, ax, 0, az), B = this.toWorld(F, bx, 0, bz);
        const ya = T.heightAt(A.x, A.z), yb = T.heightAt(B.x, B.z);
        const seg = Math.hypot(B.x - A.x, B.z - A.z);
        const ry = Math.atan2(-(B.z - A.z), B.x - A.x);
        const pitch = Math.atan2(yb - ya, seg);
        for (const h of [0.35, 0.7, 1.05]) {
          const m = mat((A.x + B.x) / 2, (ya + yb) / 2 + h, (A.z + B.z) / 2, 0, ry, pitch);
          this.gb.add(new THREE.BoxGeometry(seg, 0.12, 0.04), m, rail);
        }
      }
      const c = this.toWorld(F, (x0 + x1) / 2, 0, (z0 + z1) / 2);
      const gy = T.heightAt(c.x, c.z);
      const dx = x1 - x0, dz = z1 - z0;
      return this.props.addCollider({
        type: 'box', cx: c.x, cy: gy + 0.6, cz: c.z, hx: L / 2, hy: 0.6, hz: 0.08, yaw: yaw + Math.atan2(-dz, dx), mass: Infinity,
        material: { ...TIMBER }, stiffness: TIMBER.stiffness, damping: TIMBER.damping, kind: 'yard', name, broken: false,
      });
    };
    const hx = w / 2, hz = d / 2;
    panel(-hx, -hz, hx, -hz, 'Sheep yards'); panel(hx, -hz, hx, hz, 'Sheep yards');
    panel(hx, hz, -hx, hz, 'Sheep yards'); panel(-hx, hz, -hx, -hz + 3, 'Sheep yards');
    panel(-hx, 0, hx * 0.4, 0, 'Drafting race'); panel(0, -hz, 0, 0, 'Sheep yards');
  }

  farmhouse(x, z, yaw, w = 16, d = 12) {
    const hx = w / 2 - 2, hz = d / 2 - 1.5;
    // (the bench: the house and its veranda, which runs out 2.75 m along local +z)
    const pc = this.toWorld(this.frame(x, 0, z, yaw), 0, 0, 1.4);
    const { lo, hi } = this.bench(pc.x, pc.z, yaw, hx + 0.4, hz + 1.4, 'farmhouse');
    const F = this.frame(x, hi + 0.4, z, yaw);
    const wall = 0xece7da, wall2 = 0xe2dccc, roof1 = 0xa23a2d, roof2 = 0x8f3226, trim = 0xf6f4ee;
    // a villa on piles: the floor's bearers, a post under every crossing, the veranda deck on its own posts
    this.box(F, 0, -0.14, 0, 2 * hx, 0.28, 2 * hz, 0x6a5d50);
    const posts = stilts(this, F, hx - 0.12, hz - 0.12, 0x5e4a36, { top: -0.28 });
    posts.push(...stilts(this, this.sub(F, 0, 0, hz + 1.35), hx - 0.12, 1.2, 0x5e4a36, { top: 0.02 }));
    place(this.props, { kind: 'farmhouse', cls: 'timber', x, z, yaw, hx: hx + 0.4, hz: hz + 1.4, cx: pc.x, cz: pc.z, floor: F.y, posts, bottom: Math.min(...posts.map((q) => q.bottom)) });
    // lapped weatherboards, white corner boards, a dark skirting board at the foot
    for (const { W, half } of this.wallsOf(F, hx, hz)) {
      this.lap(W, -half, half, 0.15, 2.7, wall, wall2, 0.19);
      this.box(W, 0, 0.08, 0.03, 2 * half + 0.1, 0.16, 0.06, 0x8a7a68);
    }
    for (const [a, b] of [[hx, hz], [-hx, hz], [hx, -hz], [-hx, -hz]]) this.box(F, a, 1.35, b, 0.14, 2.7, 0.14, trim);
    // a hip roof of red corrugated iron, its overhang closed underneath, gutters and downpipes, a capped ridge
    const e = 2.7, r = 4.7, o = 0.5;
    this.box(F, 0, e - 0.03, 0, 2 * (hx + o), 0.04, 2 * (hz + o), 0xd8d2c4);
    this.corrPlane(F, [-hx - o, e, hz + o], [hx + o, e, hz + o], [hx - 2, r, 0], [-hx + 2, r, 0], roof1, roof2, 0.3, 0.045, 0.3);
    this.corrPlane(F, [hx + o, e, -hz - o], [-hx - o, e, -hz - o], [-hx + 2, r, 0], [hx - 2, r, 0], roof1, roof2, 0.3, 0.045, 0.3);
    this.corrPlane(F, [hx + o, e, hz + o], [hx + o, e, -hz - o], [hx - 2, r, 0], [hx - 2, r, 0], roof2, roof1, 0.3, 0.045, 0.3);
    this.corrPlane(F, [-hx - o, e, -hz - o], [-hx - o, e, hz + o], [-hx + 2, r, 0], [-hx + 2, r, 0], roof2, roof1, 0.3, 0.045, 0.3);
    this.box(F, 0, r + 0.04, 0, 2 * hx - 3.9, 0.1, 0.34, roof2);
    this.eaves(F, [[-hx - o, e, hz + o], [hx + o, e, hz + o], [hx + o, e, -hz - o], [-hx - o, e, -hz - o]], 0, { pipes: [0, 2], gutter: 0xeae6dc });
    // windows (white frames, sills, glazing bars) and the front door
    const [front, back, east, west] = this.wallsOf(F, hx, hz).map((s) => s.W);
    for (const lx of [-4, -1.5]) this.window(front, lx, 1.55, 1.25, 1.1);
    this.window(front, 2.3, 1.55, 1.6, 1.1);
    this.door(front, 4.5, 0, 0.9, 2.05, 0x5d3a2a, trim, { step: false });
    for (const lx of [-3.6, 0.4]) this.window(back, lx, 1.55, 1.25, 1.1);
    this.window(back, 3.4, 1.75, 0.6, 0.7, { bars: 'none' });
    this.window(east, 0, 1.55, 1.25, 1.1); this.window(west, -1, 1.55, 1.25, 1.1);
    // a brick chimney with its cap
    this.box(F, -hx + 1.5, 4.3, -1, 0.8, 2.6, 0.8, 0x8d4b3b);
    this.box(F, -hx + 1.5, 5.65, -1, 0.98, 0.14, 0.98, 0x6e6a64);
    for (const k of [-0.17, 0.17]) this.cyl(F, -hx + 1.5 + k, 5.85, -1, 0.09, 0.3, 6, 0x6a5a50);
    // the veranda: a deck of boards, a lean-to iron roof on white posts, a rail
    for (let k = 0; k < 13; k++) this.box(F, -hx + (2 * hx) * (k + 0.5) / 13, 0.06, hz + 1.3, 2 * hx / 13 - 0.03, 0.08, 2.5, k % 2 ? 0x9a7a5a : 0x907252);
    this.corrPlane(F, [-hx, 2.35, hz + 2.75], [hx, 2.35, hz + 2.75], [hx, 2.62, hz + 0.02], [-hx, 2.62, hz + 0.02], roof1, roof2, 0.3, 0.035, 0.3);
    this.box(F, 0, 2.28, hz + 2.75, 2 * hx, 0.14, 0.06, trim);
    for (const lx of [-hx + 0.15, -hx / 2, 0, hx / 2, hx - 0.15]) this.box(F, lx, 1.17, hz + 2.6, 0.12, 2.3, 0.12, trim);
    // (the rail stops short of the end by the door: the way up on to the veranda)
    for (const y of [0.95, 0.55]) this.box(F, -hx / 4, y, hz + 2.6, 1.5 * hx - 0.15, 0.07, 0.07, trim);
    // (steps off the veranda by the front door, through the gap in the rail, down to the ground)
    steps(this, F, 0.75 * hx, hz + 2.55, 0, 1, 1.3, 0x907252, 0.1);
    // corrugated water tank
    const tw = this.toWorld(F, hx + 2.6, 0, -hz + 1.5);
    const tf = this.frame(tw.x, this.props.terrain.heightAt(tw.x, tw.z), tw.z, yaw);
    this.cyl(tf, 0, 1.2, 0, 1.4, 2.4, 10, 0x4f6b4a);
    this.props.addCollider({ type: 'cylinder', x: tw.x, z: tw.z, y0: tf.y - 0.2, y1: tf.y + 2.4, r: 1.4, mass: Infinity, material: { ...IRON }, stiffness: IRON.stiffness, damping: IRON.damping, kind: 'tank', name: 'Corrugated water tank', broken: false });
    this.collider('house', 'Weatherboard farmhouse', F, 0, (r - (hi - lo + 0.4)) / 2, 0, hx + 0.4, (r + hi - lo + 0.4) / 2, hz + 0.4, TIMBER);
  }

  ute(x, z, yaw) {
    // parked level on its own little gravel bench, all four tyres flush on it (never tipped to the slope)
    const g = this.bench(x, z, yaw, 2.65, 0.95, 'ute');
    const gy = g.hi;
    const F = this.frame(x, gy, z, yaw);
    place(this.props, { kind: 'ute', cls: 'vehicle', x, z, yaw, hx: 2.65, hz: 0.93, floor: gy,
      wheels: [[1.7, 0.85], [1.7, -0.85], [-1.6, 0.85], [-1.6, -0.85]].map(([lx, lz]) => { const p = this.toWorld(F, lx, 0, lz); return { x: p.x, z: p.z, y: gy }; }) });
    // assets/models/farm_ute.glb when it has loaded: its nose (+Z in the model) to the front (+X), fitted to the collider
    if (drawModel(this.gb, 'farm_ute', F.m, { min: [-2.65, 0, -0.93], max: [2.65, 1.9, 0.93] }, { turn: 1 })) {
      this.collider('ute', 'Farm ute', F, 0, 0.95, 0, 2.65, 0.95, 0.93, { mu: 0.45, restitution: 0.4, stiffness: 6e5, damping: 6e3 });
      return;
    }
    const body = 0xe9e9e6;
    this.box(F, 0, 0.75, 0, 5.2, 0.5, 1.8, body);
    this.box(F, 1.0, 1.4, 0, 1.9, 0.85, 1.7, body);
    this.box(F, 1.6, 1.45, 0, 0.05, 0.55, 1.5, 0x2c3a44, 0, 0, -0.5);
    this.box(F, 1.0, 1.5, 0.86, 1.4, 0.45, 0.02, 0x2c3a44);
    this.box(F, 1.0, 1.5, -0.86, 1.4, 0.45, 0.02, 0x2c3a44);
    this.box(F, -1.5, 1.2, 0.86, 2.2, 0.45, 0.06, 0xb8b8b4);
    this.box(F, -1.5, 1.2, -0.86, 2.2, 0.45, 0.06, 0xb8b8b4);
    this.box(F, -2.6, 1.2, 0, 0.06, 0.45, 1.8, 0xb8b8b4);
    this.box(F, 2.7, 0.75, 0, 0.12, 0.35, 1.7, 0x333333); // bull bar
    for (const [lx, lz] of [[1.7, 0.85], [1.7, -0.85], [-1.6, 0.85], [-1.6, -0.85]]) {
      const m = F.m.clone().multiply(mat(lx, 0.4, lz, Math.PI / 2, 0, 0));
      this.gb.add(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 8, 1, false), m, 0x1d1d1d);
    }
    this.collider('ute', 'Farm ute', F, 0, 0.95, 0, 2.65, 0.95, 0.93, { mu: 0.45, restitution: 0.4, stiffness: 6e5, damping: 6e3 });
  }

  trig(x, z) {
    const gy = this.props.terrain.heightAt(x, z);
    const F = this.frame(x, gy, z, 0);
    this.box(F, 0, 0.2, 0, 1.4, 0.5, 1.4, 0xbab6ac);
    for (let k = 0; k < 3; k++) {
      const a = k * Math.PI * 2 / 3;
      const bx = Math.cos(a) * 1.3, bz = Math.sin(a) * 1.3;
      const L = Math.hypot(1.3, 3.2);
      const m = F.m.clone().multiply(mat(bx / 2, 1.6, bz / 2, 0, -a, Math.atan2(1.3, 3.2)));
      this.gb.add(new THREE.BoxGeometry(0.1, L, 0.1), m, 0xf3f1ea);
    }
    this.box(F, 0, 2.4, 0, 0.12, 4.8, 0.12, 0xf3f1ea);
    // painted vane: black over white discs
    const m1 = F.m.clone().multiply(mat(0, 4.2, 0, Math.PI / 2, 0, 0));
    this.gb.add(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10, 1, false), m1, 0xf6f6f2);
    const m2 = F.m.clone().multiply(mat(0, 4.2, 0, 0, 0, Math.PI / 2));
    this.gb.add(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 10, 1, false), m2, 0x1b1b1b);
    this.collider('trig', 'Trig station (survey beacon)', F, 0, 2.2, 0, 1.1, 2.3, 1.1, TIMBER);
  }

  lighthouse(x, z) {
    // on a bench of its own, its concrete base down below the lowest ground under it
    const g = this.bench(x, z, 0, 2.5, 2.5, 'lighthouse');
    const gy = g.hi;
    const F = this.frame(x, gy, z, 0);
    plinth(this, F, 2.5, 2.5, g.lo - FOOT.plinth, 0xcfcac0);
    place(this.props, { kind: 'lighthouse', cls: 'stone', x, z, yaw: 0, hx: 2.5, hz: 2.5, floor: gy, bottom: g.lo - FOOT.plinth });
    this.box(F, 0, 0.3, 0, 5, 0.6, 5, 0xcfcac0);
    const m = F.m.clone().multiply(mat(0, 5.5, 0));
    this.gb.add(new THREE.CylinderGeometry(1.4, 1.9, 10, 10, 1, true), m, 0xf4f1ea);
    this.cyl(F, 0, 11.2, 0, 1.6, 0.3, 10, 0x2c2c2c);
    this.cyl(F, 0, 12.1, 0, 1.0, 1.5, 10, 0xe8c97a);
    const m2 = F.m.clone().multiply(mat(0, 13.4, 0));
    this.gb.add(new THREE.ConeGeometry(1.3, 1.1, 10, 1, true), m2, 0x8c2a22);
    this.props.addCollider({ type: 'cylinder', x, z, y0: gy - 0.5, y1: gy + 14, r: 1.9, mass: Infinity, material: { ...CONCRETE }, stiffness: CONCRETE.stiffness, damping: CONCRETE.damping, kind: 'lighthouse', name: 'Manukau Heads lighthouse', broken: false });
  }

  cattleStop(x, z, dx, dz, along) {
    // pit across the track, steel rails running across the direction of travel (i.e. along the fence)
    const yaw = Math.atan2(-dz, dx);
    const gy = this.props.terrain.heightAt(x, z);
    const F = this.frame(x, gy, z, yaw);
    this.box(F, 0, -0.02, 0, along, 0.06, 2.6, 0x1f1d1a);
    for (let i = 0; i < 9; i++) this.box(F, 0, 0.04, -1.2 + i * 0.3, along, 0.08, 0.1, 0x9da3a6);
    this.box(F, along / 2 + 0.3, 0.3, 0, 0.3, 0.7, 2.8, 0xb7b2a6);
    this.box(F, -along / 2 - 0.3, 0.3, 0, 0.3, 0.7, 2.8, 0xb7b2a6);
  }

  letterboxPost(x, z) {
    const gy = this.props.terrain.heightAt(x, z);
    const F = this.frame(x, gy, z, 0);
    this.box(F, 0, 0.45, 0, 0.1, 1.0, 0.1, 0x7d6748);
    this.box(F, 0, 0.93, 0, 0.5, 0.05, 0.35, 0x7d6748);
    this.props.addCollider({ type: 'cylinder', x, z, y0: gy - 0.2, y1: gy + 0.92, r: 0.06, mass: Infinity, material: { ...TIMBER }, stiffness: TIMBER.stiffness, damping: TIMBER.damping, kind: 'post', name: 'Letterbox post', broken: false });
    return gy + 0.95;
  }

  build() {
    if (!this.gb.triangles) return null;
    const geo = this.gb.build();
    // (drawn with sun glints and lit windows: buildingMaterial; Lambert's own light where neither was asked for)
    const mesh = new THREE.Mesh(geo, geo.attributes.aFx ? buildingMaterial() : materials().lambert);
    mesh.name = 'farmBuildings';
    // (the parts of it that fall down are written to again: wrecks.js)
    if (this.wrecks.list.length) { for (const k of ['position', 'normal', 'aFx']) if (geo.attributes[k]) geo.attributes[k].setUsage(THREE.DynamicDrawUsage); }
    this.wrecks.attach(mesh);
    return mesh;
  }
}

/** Make each of obj's builder methods (names) draw one building that can fall down: wrecks.js begin/end round it. */
export function wrapWrecks(obj, names) {
  const sb = obj.sb || obj;
  for (const n of names) {
    const f = obj[n];
    if (typeof f !== 'function') throw new Error('no builder ' + n);
    obj[n] = function (...args) {
      const mine = sb.wrecks.begin(sb.gb);
      try { return f.apply(this, args); } finally { if (mine) sb.wrecks.end(sb.gb); }
    };
  }
}

export const MATERIALS = { WOODY, GORSE, CONCRETE, IRON, TIMBER, ROCK };
