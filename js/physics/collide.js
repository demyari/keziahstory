// Tyre vs prop collider primitives (narrow phase). Allocation-free; all results go into `out`.
//
// Tyre shape: a "rounded cylinder" = Minkowski sum of a core cylinder (radius a, half-width b, axle u,
// centre c) and a sphere of radius rs (the crown/shoulder radius). Outer radius R = a + rs, width = 2(b + rs).
// It is treated as solid (a post cannot pass through the hole of a bare tyre).
//
// geom: { cx, cy, cz, ux, uy, uz, a, b, rs, R }
// out:  { pen, nx, ny, nz, px, py, pz }  normal points FROM the collider TOWARD the tyre (push direction);
//       p is the contact point on the tyre surface (where the force acts).
//
// Collider shapes (see ARCHITECTURE.md): cylinder (vertical), box (yaw about Y, optionally tilted), sphere, wire (segment).

const EPS = 1e-9;

// scratch for closest point on core
const Q = { x: 0, y: 0, z: 0 };

/** Closest point on the tyre's core cylinder (solid) to point (x,y,z); writes Q. */
function closestOnCore(g, x, y, z) {
  const rx = x - g.cx, ry = y - g.cy, rz = z - g.cz;
  const s = rx * g.ux + ry * g.uy + rz * g.uz;
  let qx = rx - s * g.ux, qy = ry - s * g.uy, qz = rz - s * g.uz;
  const rr = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (rr > g.a) { const f = g.a / rr; qx *= f; qy *= f; qz *= f; }
  const sc = s < -g.b ? -g.b : s > g.b ? g.b : s;
  Q.x = g.cx + sc * g.ux + qx; Q.y = g.cy + sc * g.uy + qy; Q.z = g.cz + sc * g.uz + qz;
}

/** Half-extent of the tyre along unit direction d (support distance from centre). */
export function tyreExtent(g, dx, dy, dz) {
  const ud = g.ux * dx + g.uy * dy + g.uz * dz;
  const s2 = 1 - ud * ud;
  return g.a * Math.sqrt(s2 > 0 ? s2 : 0) + g.b * Math.abs(ud) + g.rs;
}

/** Support point of the tyre in direction d (unit); writes into out.px/py/pz. */
function supportPoint(g, dx, dy, dz, out) {
  const ud = g.ux * dx + g.uy * dy + g.uz * dz;
  let px = dx - ud * g.ux, py = dy - ud * g.uy, pz = dz - ud * g.uz;
  const l = Math.sqrt(px * px + py * py + pz * pz);
  // blend towards the face centre when the axle is nearly parallel to d (avoids a jumping support point)
  const f = g.a / (l > 0.3 ? l : 0.3);
  const sb = ud >= 0 ? g.b : -g.b;
  out.px = g.cx + px * f + sb * g.ux + g.rs * dx;
  out.py = g.cy + py * f + sb * g.uy + g.rs * dy;
  out.pz = g.cz + pz * f + sb * g.uz + g.rs * dz;
}

/** Vertical cylinder (posts, trunks, poles). */
export function collideCylinder(g, c, out) {
  const r = c.r;
  // quick reject
  const hx = g.cx - c.x, hz = g.cz - c.z;
  const reach = g.R + r + g.b;
  if (hx * hx + hz * hz > reach * reach) return false;
  if (g.cy - g.R - g.b > c.y1 + r || g.cy + g.R + g.b < c.y0 - r) return false;
  // alternate projection between the post axis segment and the core cylinder
  let py = g.cy < c.y0 ? c.y0 : g.cy > c.y1 ? c.y1 : g.cy;
  for (let i = 0; i < 3; i++) {
    closestOnCore(g, c.x, py, c.z);
    py = Q.y < c.y0 ? c.y0 : Q.y > c.y1 ? c.y1 : Q.y;
  }
  closestOnCore(g, c.x, py, c.z);
  let dx = Q.x - c.x, dy = Q.y - py, dz = Q.z - c.z;
  let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let pen;
  if (d > 1e-4) {
    pen = g.rs + r - d;
    if (pen <= 0) return false;
    dx /= d; dy /= d; dz /= d;
  } else {
    // axis inside the core: push horizontally away from the axis
    dx = hx; dy = 0; dz = hz;
    let l = Math.sqrt(dx * dx + dz * dz);
    if (l < EPS) { dx = 1; dz = 0; l = 1; }
    dx /= l; dz /= l;
    pen = tyreExtent(g, dx, 0, dz) + r - l;
  }
  out.pen = pen; out.nx = dx; out.ny = dy; out.nz = dz;
  out.px = Q.x - dx * g.rs; out.py = Q.y - dy * g.rs; out.pz = Q.z - dz * g.rs;
  return true;
}

/** Sphere (sheep, cattle, boulders, round bales). */
export function collideSphere(g, c, out) {
  const r = c.r;
  const hx = g.cx - c.cx, hy = g.cy - c.cy, hz = g.cz - c.cz;
  const reach = g.R + g.b + r;
  if (hx * hx + hy * hy + hz * hz > reach * reach) return false;
  closestOnCore(g, c.cx, c.cy, c.cz);
  let dx = Q.x - c.cx, dy = Q.y - c.cy, dz = Q.z - c.cz;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let pen;
  if (d > 1e-4) {
    pen = g.rs + r - d;
    if (pen <= 0) return false;
    dx /= d; dy /= d; dz /= d;
  } else {
    let l = Math.sqrt(hx * hx + hy * hy + hz * hz);
    if (l < EPS) { dx = 0; dy = 1; dz = 0; l = 0; } else { dx = hx / l; dy = hy / l; dz = hz / l; }
    pen = tyreExtent(g, dx, dy, dz) + r - l;
  }
  out.pen = pen; out.nx = dx; out.ny = dy; out.nz = dz;
  out.px = Q.x - dx * g.rs; out.py = Q.y - dy * g.rs; out.pz = Q.z - dz * g.rs;
  return true;
}

/** Box turned by c.yaw about Y, and tilted by c.roll (about its own X) and c.pitch (about its own Z) when they are
 *  set: the same YXZ order as the meshes (vehicles standing on a slope). Separating-axis on the box faces plus the
 *  centre-to-closest-point axis; contact point = deepest tyre support point. */
export function collideBox(g, c, out) {
  const yaw = c.yaw || 0, roll = c.roll || 0, pitch = c.pitch || 0;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  // box axes in the world: the columns of Ry(yaw) * Rx(roll) * Rz(pitch)
  let exx, exy, exz, eyx, eyy, eyz, ezx, ezy, ezz;
  if (roll === 0 && pitch === 0) {
    exx = cs; exy = 0; exz = -sn; eyx = 0; eyy = 1; eyz = 0; ezx = sn; ezy = 0; ezz = cs;
  } else {
    const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
    exx = cs * cp + sn * sr * sp; exy = cr * sp; exz = -sn * cp + cs * sr * sp;
    eyx = -cs * sp + sn * sr * cp; eyy = cr * cp; eyz = sn * sp + cs * sr * cp;
    ezx = sn * cr; ezy = -sr; ezz = cs * cr;
  }
  const rx = g.cx - c.cx, ry = g.cy - c.cy, rz = g.cz - c.cz;
  const bound = g.R + g.b + Math.sqrt(c.hx * c.hx + c.hy * c.hy + c.hz * c.hz);
  if (rx * rx + ry * ry + rz * rz > bound * bound) return false;
  // tyre centre in box frame
  const lx = rx * exx + ry * exy + rz * exz, ly = rx * eyx + ry * eyy + rz * eyz, lz = rx * ezx + ry * ezy + rz * ezz;
  let best = Infinity, bnx = 0, bny = 0, bnz = 0;
  // face axes
  for (let i = 0; i < 3; i++) {
    let ax, ay, az, h, l;
    if (i === 0) { ax = exx; ay = exy; az = exz; h = c.hx; l = lx; }
    else if (i === 1) { ax = eyx; ay = eyy; az = eyz; h = c.hy; l = ly; }
    else { ax = ezx; ay = ezy; az = ezz; h = c.hz; l = lz; }
    const e = tyreExtent(g, ax, ay, az);
    const overlap = h + e - Math.abs(l);
    if (overlap <= 0) return false;
    if (overlap < best) { best = overlap; const sgn = l >= 0 ? 1 : -1; bnx = ax * sgn; bny = ay * sgn; bnz = az * sgn; }
  }
  // closest point on box to tyre centre -> extra axis (handles edges/corners)
  const qx = lx < -c.hx ? -c.hx : lx > c.hx ? c.hx : lx;
  const qy = ly < -c.hy ? -c.hy : ly > c.hy ? c.hy : ly;
  const qz = lz < -c.hz ? -c.hz : lz > c.hz ? c.hz : lz;
  let dlx = lx - qx, dly = ly - qy, dlz = lz - qz;
  const dl = Math.sqrt(dlx * dlx + dly * dly + dlz * dlz);
  if (dl > 1e-6) {
    dlx /= dl; dly /= dl; dlz /= dl;
    // back to world
    const wx = dlx * exx + dly * eyx + dlz * ezx, wy = dlx * exy + dly * eyy + dlz * ezy, wz = dlx * exz + dly * eyz + dlz * ezz;
    const boxExt = c.hx * Math.abs(dlx) + c.hy * Math.abs(dly) + c.hz * Math.abs(dlz);
    const centreDist = rx * wx + ry * wy + rz * wz;
    const overlap = boxExt + tyreExtent(g, wx, wy, wz) - centreDist;
    if (overlap <= 0) return false;
    if (overlap < best) { best = overlap; bnx = wx; bny = wy; bnz = wz; }
  }
  out.pen = best; out.nx = bnx; out.ny = bny; out.nz = bnz;
  supportPoint(g, -bnx, -bny, -bnz, out);
  return true;
}

/**
 * Wire (one fence span A-B). `sticky` = { nx, ny, nz, active } contact memory owned by the caller: once a wire
 * is touched, the push normal is frozen so a tyre that drives the wire deep (it bulges ~1 m) is never pulled
 * through to the other side. Penetration = how far the tyre's leading surface is past the wire's rest line,
 * using an elliptical silhouette so a tyre riding up over the wire loses contact smoothly.
 */
export function collideWire(g, c, out, sticky) {
  const ax = c.ax, ay = c.ay, az = c.az;
  let wx = c.bx - ax, wy = c.by - ay, wz = c.bz - az;
  const L = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (L < 1e-6) return false;
  wx /= L; wy /= L; wz /= L;
  const rx = g.cx - ax, ry = g.cy - ay, rz = g.cz - az;
  const t = rx * wx + ry * wy + rz * wz;              // along-wire coordinate of tyre centre
  if (t < -g.R * 0.5 || t > L + g.R * 0.5) return false;
  const tc = t < 0 ? 0 : t > L ? L : t;
  // perpendicular offset of tyre centre from the wire line
  let px = rx - t * wx, py = ry - t * wy, pz = rz - t * wz;
  const perp2 = px * px + py * py + pz * pz;
  const wireR = c.radius || 0.002;
  const lim = g.R + g.b + 1.5;
  if (!sticky || !sticky.active) {
    if (perp2 > (g.R + g.b + wireR) * (g.R + g.b + wireR)) return false;
  } else if (perp2 > lim * lim) return false;
  let nx, ny, nz;
  if (sticky && sticky.active) {
    nx = sticky.nx; ny = sticky.ny; nz = sticky.nz;
  } else {
    const l = Math.sqrt(perp2);
    if (l < 1e-6) return false;
    nx = px / l; ny = py / l; nz = pz / l;
  }
  // k = w x n: the in-plane direction perpendicular to wire and normal (vertical for a horizontal wire + horizontal n)
  let kx = wy * nz - wz * ny, ky = wz * nx - wx * nz, kz = wx * ny - wy * nx;
  const kl = Math.sqrt(kx * kx + ky * ky + kz * kz);
  if (kl < 1e-6) return false;
  kx /= kl; ky /= kl; kz /= kl;
  const along = px * nx + py * ny + pz * nz;           // tyre centre distance in front of the wire (along n)
  const off = -(px * kx + py * ky + pz * kz);          // wire offset from tyre centre along k
  const ek = tyreExtent(g, kx, ky, kz) + wireR;
  if (off >= ek || off <= -ek) return false;
  const en = tyreExtent(g, nx, ny, nz) + wireR;
  const q = off / ek;
  const reachN = en * Math.sqrt(1 - q * q);
  const pen = reachN - along;
  if (pen <= 0) return false;
  out.pen = pen; out.nx = nx; out.ny = ny; out.nz = nz;
  // contact point on tyre: its leading surface at the wire's height
  out.px = g.cx + off * kx - reachN * nx;
  out.py = g.cy + off * ky - reachN * ny;
  out.pz = g.cz + off * kz - reachN * nz;
  out.t = tc / L;
  if (sticky && !sticky.active) { sticky.nx = nx; sticky.ny = ny; sticky.nz = nz; }
  return true;
}

/** Dispatch on collider type. Returns true on contact (out filled). */
export function collideTyre(g, c, out, sticky) {
  switch (c.type) {
    case 'cylinder': return collideCylinder(g, c, out);
    case 'sphere': return collideSphere(g, c, out);
    case 'box': return collideBox(g, c, out);
    case 'wire': return collideWire(g, c, out, sticky);
    default: return false;
  }
}
