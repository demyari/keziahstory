// Small geometry builder for the wheel renderer: one Geo per material, everything merged into it.
// Conventions: axle = local +Y. Cylindrical point (r, theta, y) -> (r cos theta, y, r sin theta).
// Vertex colour is RGBA: rgb = linear colour, a = specular / reflection strength (see materials.js).
// Optional per-vertex deform attribute aDef = (column outer radius in metres, signed sidewall-bulge weight).
import * as THREE from '../../../vendor/three.module.min.js';

export class Geo {
  constructor(opts = {}) {
    this.hasDef = !!opts.def;
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.def = []; this.idx = [];
    this.count = 0;
  }

  /** Cartesian vertex. c = [r,g,b,a]. Returns the vertex index. */
  vert(x, y, z, nx, ny, nz, c, u = 0, v = 0, d0 = 0, d1 = 0) {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
    this.uv.push(u, v);
    if (this.hasDef) this.def.push(d0, d1);
    return this.count++;
  }

  /** Polar vertex; normal given as (radial, tangential(+theta), axial) components. */
  pvert(r, th, y, nr, nt, ny, c, u = 0, v = 0, d0 = 0, d1 = 0) {
    const cs = Math.cos(th), sn = Math.sin(th);
    return this.vert(r * cs, y, r * sn, nr * cs - nt * sn, ny, nr * sn + nt * cs, c, u, v, d0, d1);
  }

  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  get triangles() { return this.idx.length / 3; }

  /**
   * Flat-shaded polygon from 3 or 4 points ([x,y,z] arrays), with its own vertices.
   * hint: approximate outward direction [x,y,z]; winding is flipped to agree with it.
   * cols: one colour for all, or one per point. uvs/defs: optional per-point arrays.
   */
  flat(pts, hint, cols, uvs, defs) {
    const p0 = pts[0], p1 = pts[1], p2 = pts[2], p3 = pts[3];
    // Newell-ish normal that also survives one degenerate edge on a quad
    let ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    let bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (p3) {
      ax = p3[0] - p0[0]; ay = p3[1] - p0[1]; az = p3[2] - p0[2];
      nx += by * az - bz * ay; ny += bz * ax - bx * az; nz += bx * ay - by * ax;
    }
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) { if (!hint) return; nx = hint[0]; ny = hint[1]; nz = hint[2]; l = Math.hypot(nx, ny, nz) || 1; }
    nx /= l; ny /= l; nz /= l;
    let flip = false;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { nx = -nx; ny = -ny; nz = -nz; flip = true; }
    const multi = Array.isArray(cols[0]);
    const ids = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], c = multi ? cols[i] : cols;
      const uv = uvs ? uvs[i] : null, d = defs ? defs[i] : null;
      ids.push(this.vert(p[0], p[1], p[2], nx, ny, nz, c, uv ? uv[0] : 0, uv ? uv[1] : 0, d ? d[0] : 0, d ? d[1] : 0));
    }
    if (flip) { this.tri(ids[0], ids[2], ids[1]); if (p3) this.tri(ids[0], ids[3], ids[2]); }
    else { this.tri(ids[0], ids[1], ids[2]); if (p3) this.tri(ids[0], ids[2], ids[3]); }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    if (this.hasDef) g.setAttribute('aDef', new THREE.BufferAttribute(new Float32Array(this.def), 2));
    g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const TMP_C = [0, 0, 0, 1];

/**
 * Revolve a profile around Y into geo.
 * pts: [{ r, y, c:[r,g,b,a], v?, d0?, d1?, brk?, nr?, ny? }]. The surface normal is the right-hand normal of the
 * profile tangent, (dy, -dr): traverse the profile so that this points out of the surface.
 * `brk: true` on a point makes a hard edge there. Zero-length segments are skipped.
 * opt: { uRep = 1, uFlip = false, uOff = 0, colorFn(pt, theta, out) -> out, th0 = 0 }
 */
export function lathe(geo, pts, segs, opt = {}) {
  const uRep = opt.uRep ?? 1, uSign = opt.uFlip ? -1 : 1, uOff = opt.uOff ?? 0, th0 = opt.th0 ?? 0;
  const colorFn = opt.colorFn;
  // split into smooth runs
  const runs = [];
  let cur = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const last = cur[cur.length - 1];
    if (last && Math.abs(last.r - p.r) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) { if (p.brk) { if (cur.length > 1) runs.push(cur); cur = [p]; } continue; }
    cur.push(p);
    if (p.brk && cur.length > 1 && i < pts.length - 1) { runs.push(cur); cur = [p]; }
  }
  if (cur.length > 1) runs.push(cur);

  for (const run of runs) {
    const n = run.length;
    // per-point normals: average of the adjacent segment normals
    const nrs = new Array(n), nys = new Array(n);
    for (let i = 0; i < n; i++) {
      let nr = 0, ny = 0;
      if (i > 0) { const a = run[i - 1], b = run[i]; const dr = b.r - a.r, dy = b.y - a.y, l = Math.hypot(dr, dy) || 1; nr += dy / l; ny += -dr / l; }
      if (i < n - 1) { const a = run[i], b = run[i + 1]; const dr = b.r - a.r, dy = b.y - a.y, l = Math.hypot(dr, dy) || 1; nr += dy / l; ny += -dr / l; }
      const l = Math.hypot(nr, ny) || 1;
      nrs[i] = run[i].nr ?? nr / l; nys[i] = run[i].ny ?? ny / l;
    }
    const base = geo.count;
    for (let j = 0; j <= segs; j++) {
      const f = j / segs, th = th0 + f * Math.PI * 2;
      const u = uOff + uSign * f * uRep;
      for (let i = 0; i < n; i++) {
        const p = run[i];
        const c = colorFn ? colorFn(p, th, TMP_C) : p.c;
        geo.pvert(p.r, th, p.y, nrs[i], 0, nys[i], c, p.u != null ? p.u : u, p.v ?? 0, p.d0 ?? 0, p.d1 ?? 0);
      }
    }
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = base + j * n + i, b = a + 1, c = b + n, d = a + n;
        geo.quad(a, b, c, d);
      }
    }
  }
}

/**
 * Tube between two points (arbitrary axis) with smooth normals. p0/p1: [x,y,z]. caps: 0 none, 1 end at p1, 2 both.
 */
export function tube(geo, p0, p1, r0, r1, sides, c0, c1, caps = 0) {
  const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
  const len = Math.hypot(ax, ay, az) || 1;
  const dx = ax / len, dy = ay / len, dz = az / len;
  // any perpendicular
  let ux, uy, uz;
  if (Math.abs(dy) < 0.9) { ux = dz; uy = 0; uz = -dx; } else { ux = 1; uy = 0; uz = 0; const d = ux * dx; ux -= d * dx; uy -= d * dy; uz -= d * dz; }
  let l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
  const base = geo.count;
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
    const nx = ux * cs + vx * sn, ny = uy * cs + vy * sn, nz = uz * cs + vz * sn;
    geo.vert(p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0, nx, ny, nz, c0);
    geo.vert(p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1, nx, ny, nz, c1);
  }
  for (let i = 0; i < sides; i++) {
    const a = base + i * 2, b = a + 1, c = a + 3, d = a + 2;
    // (u x v = d) => going +angle then along the axis: outward = n. a->d is +angle, a->b is +axis: (axis) x (angle) = -n
    geo.quad(a, d, c, b);
  }
  const cap = (p, r, c, sx) => {
    const ctr = geo.vert(p[0], p[1], p[2], dx * sx, dy * sx, dz * sx, c);
    const b2 = geo.count;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      geo.vert(p[0] + (ux * cs + vx * sn) * r, p[1] + (uy * cs + vy * sn) * r, p[2] + (uz * cs + vz * sn) * r, dx * sx, dy * sx, dz * sx, c);
    }
    for (let i = 0; i < sides; i++) { if (sx > 0) geo.tri(ctr, b2 + i, b2 + i + 1); else geo.tri(ctr, b2 + i + 1, b2 + i); }
  };
  if (caps >= 1) cap(p1, r1, c1, 1);
  if (caps >= 2) cap(p0, r0, c0, -1);
}

/** Hex nut / bolt head style prism along +/-Y (flat shaded). dir = +1 faces +Y. */
export function prismY(geo, cx, cz, y0, h, r, sides, cSide, cTop, rot = 0, dir = 1) {
  const y1 = y0 + h * dir;
  const ring = [];
  for (let i = 0; i < sides; i++) { const a = rot + (i / sides) * Math.PI * 2; ring.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  for (let i = 0; i < sides; i++) {
    const p = ring[i], q = ring[(i + 1) % sides];
    const mx = (p[0] + q[0]) / 2 - cx, mz = (p[1] + q[1]) / 2 - cz;
    geo.flat([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [mx, 0, mz], cSide);
  }
  const ctr = geo.vert(cx, y1, cz, 0, dir, 0, cTop);
  const b = geo.count;
  for (let i = 0; i < sides; i++) geo.vert(ring[i][0], y1, ring[i][1], 0, dir, 0, cTop);
  // +theta order is clockwise seen from +Y (x->z), so reverse for +Y facing
  for (let i = 0; i < sides; i++) { const i1 = (i + 1) % sides; if (dir > 0) geo.tri(ctr, b + i1, b + i); else geo.tri(ctr, b + i, b + i1); }
}

/** Colour helper: sRGB hex -> linear [r,g,b,a] scaled by mult; a = specular/reflection strength. */
const _c = new THREE.Color();
export function col(hex, mult = 1, a = 1) {
  _c.setHex(hex);
  return [_c.r * mult, _c.g * mult, _c.b * mult, a];
}
export function mixCol(c0, c1, t, out) {
  out = out || [0, 0, 0, 1];
  out[0] = c0[0] + (c1[0] - c0[0]) * t; out[1] = c0[1] + (c1[1] - c0[1]) * t; out[2] = c0[2] + (c1[2] - c0[2]) * t;
  out[3] = (c0[3] ?? 1) + ((c1[3] ?? 1) - (c0[3] ?? 1)) * t;
  return out;
}
export function scaleCol(c, m, a) { return [c[0] * m, c[1] * m, c[2] * m, a ?? c[3] ?? 1]; }
