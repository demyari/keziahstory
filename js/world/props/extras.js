// Extras: the big things on the hill that move by themselves and are not "stuff" (stuff.js): the wind turbines whose
// blades bat a tyre away, the top-dressing plane doing its low passes, the hot-air balloon straining at its ropes at
// the show, and the wire of the flying fox.
//
//   extras.addTurbine(x, z, yaw)          yaw = the way the rotor faces (atan2(dx, dz)); a tyre goes through the disc
//   extras.addPlane(points)               a closed loop of { x, z, y }: it flies round it for ever
//   extras.addBalloon(x, z)
//   extras.addZip(x0, z0, x1, z1)         -> { x0, y0, z0, x1, y1, z1, sag }: the wire, for whoever carries the tyre down it
//   extras.build()   extras.update(dt, tyre)   extras.reset()
//
// Events (through props): 'bat' { kx, ky, kz } a blade hit the tyre; 'planeDown'; 'balloon' { what: 'pop' | 'loose' };
// and the plane coming down is a 'stuff' boom like any other.
//
// Two-player, watching (props.puppet): the plane is not shot down and the balloon is not popped or cut loose by this
// phone's own count of the hits; the other phone says so (force(), from net/propSync.js). planeFrac() / flyTo() /
// putPlane() keep the plane in the same part of the sky on both phones.
import { THREE, GeoBuilder, materials, instanced, mat, clamp } from './util.js';
import { SHAPES } from './stuff.js';

const HARD = { mu: 0.5, restitution: 0.3, stiffness: 4.0e5, damping: 4.0e3 };
const SOFT = { mu: 0.6, restitution: 0.2, stiffness: 2.0e4, damping: 2.0e3 };
const STRIPES = [0xe84a3a, 0xf2c21a, 0x3a7ae8, 0xf4f4f0];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);

function hitFlag(info) { const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0); if (J > 0) { this._hit += J; const n = info.normal; if (n) { this._nx = n.x; this._nz = n.z; } } }

export class ExtrasSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.turbines = [];
    this.zips = [];
    this.plane = null;
    this.balloon = null;
    this.fixed = new GeoBuilder();
    this.group = new THREE.Group();
    this.group.name = 'extras';
    this.time = 0;
  }

  // ------------------------------------------------------------------ wind turbines
  addTurbine(x, z, yaw) {
    const P = this.props, gy = this.terrain.heightAt(x, z);
    const H = 9.4, L = 8.9;
    const ax = Math.sin(yaw), az = Math.cos(yaw);
    this.fixed.add(new THREE.CylinderGeometry(0.2, 0.42, H, 8), mat(x, gy + H / 2, z), 0xf0f0ec);
    const nac = SHAPES.rbox();                                   // (Phase 5: the nacelle bevelled, not a box)
    this.fixed.add(nac, mat(x - ax * 0.2, gy + H, z - az * 0.2, 0, yaw, 0, 0.7, 0.7, 2.0), 0xe4e4e0);
    nac.dispose();
    this.fixed.add(new THREE.CylinderGeometry(0.9, 1.1, 0.3, 8), mat(x, gy + 0.15, z), 0x8d8a84);
    const t = { x, z, gy, H, L, yaw, ax, az, hx: x + ax * 0.95, hy: gy + H, hz: z + az * 0.95, ang: (this.turbines.length * 1.3) % 6.283, w: 2.0 + (this.turbines.length % 3) * 0.15, cool: 0, n: 0 };
    t.collider = P.addCollider({
      type: 'cylinder', x, z, y0: gy, y1: gy + H, r: 0.42, mass: Infinity, material: { ...HARD }, stiffness: HARD.stiffness, damping: HARD.damping,
      kind: 'turbine', name: 'Wind turbine', award: { key: 'turbineTower', pts: 80, hit: 'Donged a wind turbine', line: 'Wind turbines donged', group: 'farm', cost: 2500 },
    }, false);
    this.turbines.push(t);
    return t;
  }

  // ------------------------------------------------------------------ the flying fox
  addZip(x0, z0, x1, z1) {
    const T = this.terrain;
    const g0 = T.heightAt(x0, z0), g1 = T.heightAt(x1, z1);
    const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L;
    const zip = { x0, y0: g0 + 3.5, z0, x1, y1: g1 + 3.0, z1, sag: L * 0.02, L };
    const yaw = Math.atan2(dx, dz);
    // an A-frame at the top, a post and a stop at the bottom
    for (const s of [-1, 1]) this.fixed.add(new THREE.CylinderGeometry(0.1, 0.14, 4.1, 6), mat(x0 - dz * 1.2 * s - dx * 2.6, g0 + 1.9, z0 + dx * 1.2 * s - dz * 2.6, 0, yaw, 0.2 * s), 0x6a5238);
    this.fixed.add(new THREE.BoxGeometry(2.8, 0.16, 0.16), mat(x0 - dx * 2.6, g0 + 3.65, z0 - dz * 2.6, 0, yaw, 0), 0x6a5238);
    this.fixed.add(new THREE.CylinderGeometry(0.14, 0.18, 3.8, 6), mat(x1 + dx * 1.5, g1 + 1.7, z1 + dz * 1.5), 0x6a5238);
    this.fixed.add(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 8), mat(x1 + dx * 1.2, g1 + 3.0, z1 + dz * 1.2, Math.PI / 2, yaw, 0), 0x1c1c1c);
    const N = 12;
    const at = (u) => [x0 - dx * 2.6 + (x1 + dx * 1.5 - x0 + dx * 2.6) * u, zip.y0 + 0.15 + (zip.y1 + 0.15 - zip.y0 - 0.15) * u - 4 * zip.sag * u * (1 - u), z0 - dz * 2.6 + (z1 + dz * 1.5 - z0 + dz * 2.6) * u];
    for (let i = 0; i < N; i++) {
      const a = at(i / N), b = at((i + 1) / N);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      _q.setFromUnitVectors(_z, _p.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize());
      this.fixed.add(new THREE.BoxGeometry(0.05, 0.05, len), new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s), 0x2a2a2e);
    }
    this.zips.push(zip);
    return zip;
  }

  // ------------------------------------------------------------------ the top-dressing plane
  addPlane(pts) {
    if (!pts || pts.length < 3) return null;
    // a smooth closed loop through the points, sampled every few metres
    const n = pts.length, path = [];
    const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
      const steps = Math.max(4, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / 6));
      for (let k = 0; k < steps; k++) { const t = k / steps; path.push({ x: cr(a.x, b.x, c.x, d.x, t), y: cr(a.y, b.y, c.y, d.y, t), z: cr(a.z, b.z, c.z, d.z, t), s: 0 }); }
    }
    // never lower than a few metres over the ground under it
    for (const p of path) p.y = Math.max(p.y, this.terrain.heightAt(p.x, p.z) + 7);
    for (let pass = 0; pass < 6; pass++) for (let i = 0; i < path.length; i++) { const a = path[(i + path.length - 1) % path.length], b = path[(i + 1) % path.length]; path[i].y = Math.max(path[i].y, (a.y + b.y) / 2 - 0.4); }
    let s = 0;
    for (let i = 0; i < path.length; i++) { path[i].s = s; const b = path[(i + 1) % path.length]; s += Math.hypot(b.x - path[i].x, b.y - path[i].y, b.z - path[i].z); }
    const pl = this.plane = { path, len: s, s: 0, i: 0, speed: 34, state: 'fly', x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, yaw: 0, bank: 0, vx: 0, vy: 0, vz: 0, t: 0, fxT: 0 };
    pl.collider = this.props.addCollider({
      type: 'sphere', cx: path[0].x, cy: path[0].y, cz: path[0].z, r: 3.3, mass: 900, material: { ...SOFT }, stiffness: SOFT.stiffness, damping: SOFT.damping,
      kind: 'plane', name: 'Top-dressing plane', air: true, award: false, onContact: hitFlag, _hit: 0, _nx: 0, _nz: 0,
    }, true);
    this._planeAt(pl, 0);
    return pl;
  }

  _planeAt(pl, dt) {
    const path = pl.path, n = path.length;
    pl.s = (pl.s + pl.speed * dt) % pl.len;
    let i = pl.i;
    if (path[i].s > pl.s) i = 0;
    while (i < n - 1 && path[i + 1].s <= pl.s) i++;
    pl.i = i;
    const a = path[i], b = path[(i + 1) % n], seg = (i === n - 1 ? pl.len : b.s) - a.s || 1, u = clamp((pl.s - a.s) / seg, 0, 1);
    pl.x = a.x + (b.x - a.x) * u; pl.y = a.y + (b.y - a.y) * u; pl.z = a.z + (b.z - a.z) * u;
    const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
    pl.dx = (b.x - a.x) / l; pl.dy = (b.y - a.y) / l; pl.dz = (b.z - a.z) / l;
    const yaw = Math.atan2(pl.dx, pl.dz);
    if (dt > 0) { const dy = Math.atan2(Math.sin(yaw - pl.yaw), Math.cos(yaw - pl.yaw)); pl.bank += (clamp(-dy / dt * 1.6, -0.7, 0.7) - pl.bank) * Math.min(1, dt * 2.5); }
    pl.yaw = yaw;
  }

  /** How far round its loop the plane is (0..1), or -1 if it is not flying. */
  /** Two-player: the turn has passed to this phone. A plane already on its way down was the other player's. */
  disown() { if (this.plane && this.plane.state === 'down') this.plane.ns = true; }

  planeFrac() { const pl = this.plane; return pl && pl.state === 'fly' && pl.len > 0 ? pl.s / pl.len : -1; }
  /** Two-player, watching: the plane is this far round its loop on the other phone. */
  flyTo(frac) {
    const pl = this.plane;
    if (!pl || pl.state !== 'fly' || !(frac >= 0 && frac <= 1)) return false;
    pl.s = frac * pl.len % pl.len;
    this._planeAt(pl, 0);
    pl.collider.cx = pl.x; pl.collider.cy = pl.y; pl.collider.cz = pl.z;
    return true;
  }
  /** Two-player, watching: the other phone's tyre has just touched the plane at (x, z): it is on that part of its loop. */
  putPlane(c, x, z) {
    const pl = this.plane;
    if (!pl || c !== pl.collider || pl.state !== 'fly') return false;
    const path = pl.path;
    let best = 0, bd = Infinity;
    for (let i = 0; i < path.length; i++) { const dx = path[i].x - x, dz = path[i].z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
    if (bd > 400) return false;                       // (nowhere near its loop: not the plane this phone knows)
    // along the piece of the loop on either side of that point, whichever comes closer
    let s = path[best].s;
    for (let k = 0; k < 2; k++) {
      const i = (best - 1 + k + path.length) % path.length;
      const a = path[i], b = path[(i + 1) % path.length], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez;
      if (!(l2 > 1e-9)) continue;
      const u = clamp(((x - a.x) * ex + (z - a.z) * ez) / l2, 0, 1), dx = a.x + ex * u - x, dz = a.z + ez * u - z, d = dx * dx + dz * dz;
      if (d <= bd) { bd = d; s = a.s + ((i === path.length - 1 ? pl.len : b.s) - a.s) * u; }
    }
    return this.flyTo(clamp(s / pl.len, 0, 1));
  }

  /**
   * Two-player, watching: the other phone says this happened. what: 'plane' (a0 = how far round its loop it was,
   * a1, a2 = which way the hit knocked it), 'pop', 'loose' (a0, a1 = which way the basket was knocked).
   * Returns true if it changed anything, false if it already had, null if this is not that thing.
   */
  force(c, what, a0 = 0, a1 = 0, a2 = 0) {
    const pl = this.plane, b = this.balloon;
    if (what === 'plane') {
      if (!pl || c !== pl.collider) return null;
      if (pl.state !== 'fly') return false;
      this.flyTo(a0);
      this._planeDown(pl, a1, a2);
      return true;
    }
    if (!b || (c !== b.envelope && c !== b.basket)) return null;
    if (b.state !== 'tied') return false;
    if (what === 'pop') this._balloonPop(b); else if (what === 'loose') this._balloonLoose(b, a0, a1); else return null;
    this._balloonFree(b);
    return true;
  }

  // ------------------------------------------------------------------ the hot-air balloon
  addBalloon(x, z) {
    const P = this.props, gy = this.terrain.heightAt(x, z);
    const b = this.balloon = { x, z, gy, state: 'tied', t: 0, y: 0, vy: 0, ox: 0, oz: 0 };
    const common = { mass: Infinity, kind: 'balloon', name: 'Hot-air balloon', award: false, onContact: hitFlag, _hit: 0, _nx: 0, _nz: 0 };
    b.envelope = P.addCollider({ type: 'sphere', cx: x, cy: gy + 10.6, cz: z, r: 5.0, material: { ...SOFT }, stiffness: SOFT.stiffness, damping: SOFT.damping, ...common }, false);
    b.basket = P.addCollider({ type: 'box', cx: x, cy: gy + 1.2, cz: z, hx: 0.8, hy: 0.65, hz: 0.8, yaw: 0, material: { ...SOFT }, stiffness: SOFT.stiffness, damping: SOFT.damping, ...common }, false);
    // the pegs and ropes stay on the ground
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.5, px = x + Math.cos(a) * 6, pz = z + Math.sin(a) * 6, py = this.terrain.heightAt(px, pz);
      this.fixed.add(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5), mat(px, py + 0.25, pz, 0, 0, 0.3), 0x6a5238);
    }
    return b;
  }

  // ------------------------------------------------------------------ meshes
  build() {
    const M = materials();
    if (this.fixed.triangles > 0) {
      const mesh = new THREE.Mesh(this.fixed.build(), M.lambert);
      mesh.name = 'extrasFixed';
      this.group.add(mesh);
    }
    if (this.turbines.length) {
      const g = new GeoBuilder();
      const L = this.turbines[0].L;
      for (let k = 0; k < 3; k++) {
        const a = k * 2.0944;
        g.add(new THREE.BoxGeometry(0.62, L, 0.09), new THREE.Matrix4().makeRotationZ(a).multiply(mat(0, L / 2 + 0.2, 0)), 0xf6f6f2);
        g.add(new THREE.BoxGeometry(0.64, 0.7, 0.1), new THREE.Matrix4().makeRotationZ(a).multiply(mat(0, L - 0.2, 0)), 0xc8281e);
      }
      g.add(new THREE.ConeGeometry(0.45, 0.9, 8).rotateX(Math.PI / 2), mat(0, 0, 0.2), 0xe4e4e0);
      this.rotors = instanced(g.build(), M.lambertDouble, this.turbines.length, 'turbineRotors');
      this.group.add(this.rotors);
      this._writeRotors();
    }
    if (this.plane) {
      const g = new GeoBuilder(), Y = 0xf2c21a, D = 0x2a2a2e;
      // (Phase 5) a fuselage that tapers to the tail, a round cowling and a spinner on the nose, a bubble canopy and a
      // swept fin (it was boxes)
      g.add(new THREE.CylinderGeometry(0.6, 0.24, 6.2, 6, 1, false).rotateX(Math.PI / 2), mat(0, 0.05, -0.4, 0, 0, Math.PI / 6, 1, 1.05, 1), Y);   // fuselage (nose toward +z)
      g.add(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 6, 1, false).rotateX(Math.PI / 2), mat(0, 0.0, 3.3, 0, 0, Math.PI / 6), 0xd8d8d0);         // cowling
      g.add(new THREE.ConeGeometry(0.24, 0.5, 6, 1, true).rotateX(Math.PI / 2), mat(0, -0.05, 4.1), D);                                         // spinner
      g.add(new THREE.BoxGeometry(11.5, 0.14, 1.7), mat(0, -0.45, 0.6), Y);                          // low wing
      g.add(new THREE.SphereGeometry(0.5, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), mat(0, 0.3, 0.4, 0, 0, 0, 0.6, 0.85, 1.6), 0x9ac8e0);         // bubble canopy (its rim inside the fuselage)
      g.add(new THREE.BoxGeometry(0.8, 0.5, 1.3), mat(0, 0.45, 1.8), Y);                             // the hopper in front of it (sat in the fuselage)
      g.add(new THREE.BoxGeometry(3.8, 0.1, 1.0), mat(0, 0.15, -3.1), Y);                            // tailplane
      const fin = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.55, 0], [0.75, 0], [-0.15, 1.5], [-0.75, 1.5]].map(([z, y]) => new THREE.Vector2(z, y))), { depth: 0.1, bevelEnabled: false });
      g.add(fin.translate(0, 0, -0.05).rotateY(-Math.PI / 2), mat(0, 0.15, -3.3), Y);               // swept fin (its leading edge raked back)
      fin.dispose();
      g.add(new THREE.BoxGeometry(11.5, 0.05, 0.3), mat(0, -0.5, 1.6), D);                           // stripe
      for (const x of [-1.5, 1.5]) { g.add(new THREE.BoxGeometry(0.1, 0.9, 0.1), mat(x, -0.95, 1.0), D); g.add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 8).rotateZ(Math.PI / 2), mat(x, -1.4, 1.0), D); }
      const pl = this.plane;
      pl.mesh = new THREE.Mesh(g.build(), M.lambert);
      pl.mesh.name = 'plane';
      const pg = new GeoBuilder();
      pg.add(new THREE.BoxGeometry(0.16, 2.6, 0.05), null, D);
      pg.add(new THREE.BoxGeometry(2.6, 0.16, 0.05), null, D);
      pl.prop = new THREE.Mesh(pg.build(), M.lambert);
      pl.prop.position.set(0, -0.05, 3.95);
      pl.mesh.add(pl.prop);
      pl.mesh.frustumCulled = false; pl.prop.frustumCulled = false;
      this.group.add(pl.mesh);
      this._writePlane();
    }
    if (this.balloon) {
      const b = this.balloon;
      const prof = [[0.75, 2.7], [2.3, 4.6], [4.2, 7.2], [5.1, 9.8], [5.2, 11.6], [4.5, 13.8], [2.9, 15.4], [0.01, 16.1]].map(([r, y]) => new THREE.Vector2(r, y));
      const seg = 12, lathe = new THREE.LatheGeometry(prof, seg);
      const eg = new GeoBuilder();
      eg.add(lathe, null, STRIPES[0], (f, cx, cy, cz) => STRIPES[Math.floor((Math.atan2(cz, cx) + Math.PI) / (2 * Math.PI) * seg + 0.001) % 2 + (cy > 8.5 && cy < 12.5 ? 2 : 0)]);
      lathe.dispose();
      b.env = new THREE.Mesh(eg.build(), M.lambertDouble);
      const bg = new GeoBuilder();
      const bk = SHAPES.rbox();                                  // (Phase 5: the wicker basket bevelled)
      bg.add(bk, mat(0, 1.2, 0, 0, 0, 0, 1.5, 1.2, 1.5), 0x8a6a45);
      bk.dispose();
      bg.add(new THREE.BoxGeometry(1.6, 0.12, 1.6), mat(0, 1.82, 0), 0x5d4630);
      bg.add(new THREE.BoxGeometry(0.4, 0.3, 0.4), mat(0, 2.5, 0), 0x9aa0a6);
      for (const [x, z] of [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) bg.add(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 4), mat(x * 0.95, 2.3, z * 0.95), 0x222222);
      b.car = new THREE.Mesh(bg.build(), M.lambert);
      const rg = new GeoBuilder();
      for (let k = 0; k < 3; k++) {
        const a = k * 2.094 + 0.5, px = Math.cos(a) * 6, pz = Math.sin(a) * 6, py = this.terrain.heightAt(b.x + px, b.z + pz) - b.gy + 0.4;
        const len = Math.hypot(px, 1.8 - py, pz);
        _q.setFromUnitVectors(_z, _p.set(-px, 1.8 - py, -pz).normalize());
        rg.add(new THREE.BoxGeometry(0.04, 0.04, len), new THREE.Matrix4().compose(new THREE.Vector3(px / 2, (py + 1.8) / 2, pz / 2), _q, _s), 0xe8e0c8);
      }
      b.ropes = new THREE.Mesh(rg.build(), M.lambert);
      b.node = new THREE.Group();
      b.node.name = 'balloon';
      b.node.position.set(b.x, b.gy, b.z);
      b.node.add(b.env, b.car);
      b.ropes.position.set(b.x, b.gy, b.z);
      this.group.add(b.node, b.ropes);
    }
  }

  _writeRotors() {
    if (!this.rotors) return;
    this.turbines.forEach((t, i) => {
      _q.setFromAxisAngle(_up, t.yaw).multiply(_q2.setFromAxisAngle(_z, t.ang));
      _m.compose(_p.set(t.hx, t.hy, t.hz), _q, _s);
      this.rotors.setMatrixAt(i, _m);
    });
    this.rotors.instanceMatrix.needsUpdate = true;
  }

  _writePlane() {
    const pl = this.plane;
    if (!pl || !pl.mesh) return;
    pl.mesh.position.set(pl.x, pl.y, pl.z);
    if (pl.state === 'fly') pl.mesh.rotation.set(-Math.asin(clamp(pl.dy, -1, 1)), pl.yaw, pl.bank, 'YXZ');
    pl.prop.rotation.z += 0.9;
  }

  // ------------------------------------------------------------------ per frame
  update(dt, tyre) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    const P = this.props;
    this.time += dt;
    // turbines: round they go; a tyre in the way of a blade is batted off it
    for (const t of this.turbines) {
      t.ang = (t.ang + t.w * dt) % 6.2832;
      if (t.cool > 0) { t.cool -= dt; continue; }
      if (!tyre || !Number.isFinite(tyre.x)) continue;
      const rx = tyre.x - t.hx, ry = tyre.y - t.hy, rz = tyre.z - t.hz;
      if (Math.abs(rx) > 12 || Math.abs(rz) > 12) continue;
      const da = rx * t.ax + rz * t.az;
      if (Math.abs(da) > tyre.r * 0.6 + 0.7) continue;
      const u = rx * t.az - rz * t.ax, rho = Math.hypot(u, ry);              // (x axis of the rotor = (cos yaw, 0, -sin yaw))
      if (rho > t.L + tyre.r * 0.6 || rho < 0.9) continue;
      const phi = Math.atan2(-u, ry), third = 2.0944;
      let d = ((phi - t.ang) % third + third) % third; if (d > third / 2) d -= third;
      if (Math.abs(d) > Math.asin(Math.min(1, (tyre.r + 0.4) / rho)) + t.w * dt) continue;
      // the blade's own velocity there, turned back into the world
      const k = Math.min(18, t.w * rho), tu = -Math.cos(phi) * k, tv = -Math.sin(phi) * k;
      t.cool = 0.9; t.n++;
      P.fx('sparks', tyre.x, tyre.y, tyre.z, 10, 0xffffff, 1);
      P._event('bat', { kind: 'turbine', id: 'bat' + t.collider.id + '_' + t.n, name: 'Wind turbine', x: tyre.x, y: tyre.y, z: tyre.z,
        kx: tu * t.az, ky: tv + 2.5, kz: -tu * t.ax,
        award: { key: 'bat', pts: 350, hit: 'Batted by a wind turbine!!', line: 'Wind turbine blade hits', group: 'farm' } });
    }
    if (this.turbines.length) this._writeRotors();
    const pl = this.plane;
    if (pl) this._plane(pl, dt, tyre);
    const b = this.balloon;
    if (b) this._balloon(b, dt);
  }

  _plane(pl, dt, tyre) {
    const P = this.props, c = pl.collider;
    if (pl.state === 'gone') return;
    if (pl.state === 'fly') {
      this._planeAt(pl, dt);
      // knocked out of the sky (watching the other player's tyre, this phone waits to be told: force())
      if (c._hit > 20 && !P.puppet) this._planeDown(pl, c._nx, c._nz);
      else if (P.onFx && tyre && Math.abs(tyre.x - pl.x) < 320 && Math.abs(tyre.z - pl.z) < 320 && (pl.fxT += dt) > 0.09) {
        // the load going on: a long white plume behind it
        pl.fxT = 0;
        P.fx('dust', pl.x - pl.dx * 4, pl.y - 0.9, pl.z - pl.dz * 4, 2, 0xf6f2e4, 2.2);
      }
      c._hit = 0;
    } else {
      pl.t += dt;
      pl.vy -= 8 * dt;
      pl.x += pl.vx * dt; pl.y += pl.vy * dt; pl.z += pl.vz * dt;
      if (pl.mesh) { pl.mesh.rotation.z += 2.6 * dt; pl.mesh.rotation.x += 0.9 * dt; }
      if ((pl.fxT += dt) > 0.05) { pl.fxT = 0; P.fx('smoke', pl.x, pl.y, pl.z, 2, 0, 2); P.fx('flame', pl.x, pl.y, pl.z, 1, 0, 1.5); }
      const gy = Math.max(this.terrain.heightAt(pl.x, pl.z), P.waterLevel || 0);
      if (pl.y < gy + 0.9) {
        pl.state = 'gone';
        if (pl.mesh) pl.mesh.visible = false;
        P.fx('boom', pl.x, gy + 0.6, pl.z, 50, 0xffa020, 10);
        if (P.debris) P.debris.spawn(30, pl.x, gy + 0.5, pl.z, pl.vx * 0.3, 6, pl.vz * 0.3, 13, [0xf2c21a, 0x2a2a2e, 0xd8d8d0, 0x9aa0a6], 0.35, 5, ['sheet', 'sheet', 'chunk']);
        if (P.fire) P.fire._near(pl.x, pl.z, 9, (it) => { if (Math.hypot(it.x - pl.x, it.z - pl.z) < 9) P.fire.ignite(it, false, pl); });
        P._event('stuff', { what: 'boom', kind: 'plane', id: 'planeBoom', name: 'Top-dressing plane', snd: 'boom', x: pl.x, y: gy + 0.5, z: pl.z, boom: 11, vy: 7, fire: true });
      }
    }
    c.cx = pl.x; c.cy = pl.y; c.cz = pl.z;
    this._writePlane();
  }

  /** The plane is hit hard enough: down it comes, knocked the way (nx, nz). */
  _planeDown(pl, nx, nz) {
    const P = this.props, c = pl.collider;
    pl.state = 'down'; pl.t = 0;
    pl.ns = !!P._told;             // (told: the other player shot it down, and the fire its wreck starts is theirs too)
    pl.vx = pl.dx * pl.speed * 0.75 + nx * 4; pl.vy = 3; pl.vz = pl.dz * pl.speed * 0.75 + nz * 4;
    c.broken = true;
    P.fx('sparks', pl.x, pl.y, pl.z, 30, 0xffffff, 2);
    if (P.debris) P.debris.spawn(10, pl.x, pl.y, pl.z, pl.vx * 0.5, 2, pl.vz * 0.5, 8, [0xf2c21a, 0x2a2a2e, 0xd8d8d0], 0.3, 4, ['sheet', 'chunk']);
    P._event('planeDown', { collider: c, frac: pl.s / pl.len, nx, nz, kind: 'plane', id: 'plane', name: 'Top-dressing plane', x: pl.x, y: pl.y, z: pl.z,
      award: { key: 'plane', pts: 2500, hit: 'SHOT DOWN THE TOPDRESSER!!!', line: 'Top-dressing planes shot down', group: 'farm', destructive: true, cost: 420000 } });
  }

  _balloonPop(b) {
    const P = this.props;
    b.state = 'pop'; b.t = 0;
    P.fx('pop', b.x, b.gy + 10, b.z, 30, 0xffffff, 5);
    P.fx('flame', b.x, b.gy + 3.2, b.z, 14, 0, 2);
    P._event('balloon', { collider: b.envelope, what: 'pop', kind: 'balloon', id: 'balloonPop', name: 'Hot-air balloon', x: b.x, y: b.gy + 10, z: b.z,
      award: { key: 'balloonPop', pts: 1200, hit: 'POPPED the hot-air balloon!!', line: 'Hot-air balloons popped', group: 'farm', destructive: true, cost: 95000 } });
  }

  _balloonLoose(b, nx, nz) {
    b.state = 'loose'; b.t = 0; b.vy = 0;
    b.ox = nx * 1.6; b.oz = nz * 1.6;
    this.props._event('balloon', { collider: b.basket, nx, nz, what: 'loose', kind: 'balloon', id: 'balloonLoose', name: 'Hot-air balloon', x: b.x, y: b.gy + 2, z: b.z,
      award: { key: 'balloonLoose', pts: 700, hit: 'Cut the balloon loose! Bon voyage', line: 'Hot-air balloons set free', group: 'farm', destructive: true, cost: 60000 } });
  }

  _balloonFree(b) { b.envelope.broken = true; b.basket.broken = true; if (b.ropes) b.ropes.visible = false; }

  _balloon(b, dt) {
    const P = this.props;
    b.t += dt;
    if (b.state === 'tied') {
      b.y = 0.12 * Math.sin(this.time * 0.9);
      // (watching the other player's tyre, this phone waits to be told: force())
      if (!P.puppet) {
        if (b.envelope._hit > 3) this._balloonPop(b);
        else if (b.basket._hit > 3) this._balloonLoose(b, b.basket._nx, b.basket._nz);
        if (b.state !== 'tied') this._balloonFree(b);
      }
      b.envelope._hit = 0; b.basket._hit = 0;
    } else if (b.state === 'pop') {
      // the envelope comes down over the basket like a dropped handkerchief
      const u = Math.min(1, b.t / 2.6);
      b.y = Math.max(-0.6, b.y - 3 * dt);
      if (b.env) { b.env.scale.set(1 + 0.35 * u, 1 - 0.9 * u, 1 + 0.35 * u); b.env.position.y = -2.2 * u; b.env.rotation.z = 0.25 * u; }
    } else if (b.state === 'loose') {
      b.vy = Math.min(3.2, b.vy + 1.2 * dt);
      b.y += b.vy * dt;
      if (b.node) { b.node.position.x += (b.ox + 0.9) * dt; b.node.position.z += (b.oz + 0.5) * dt; b.node.rotation.z = 0.08 * Math.sin(b.t * 1.3); }
      if (P.onFx && b.t < 30 && Math.random() < dt * 8 && b.node) P.fx('flame', b.node.position.x, b.gy + b.y + 2.9, b.node.position.z, 1, 0, 1.2);
      if (b.y > 140 && b.node) b.node.visible = false;
    }
    if (b.node) b.node.position.y = b.gy + b.y;
  }

  reset() {
    for (const t of this.turbines) { t.cool = 0; t.n = 0; }
    const pl = this.plane;
    if (pl) {
      pl.state = 'fly'; pl.ns = false; pl.bank = 0; pl.collider.broken = false; pl.collider._hit = 0; pl.fxT = 0;
      if (pl.mesh) { pl.mesh.visible = true; }
      this._planeAt(pl, 0);
      pl.collider.cx = pl.x; pl.collider.cy = pl.y; pl.collider.cz = pl.z;
      this._writePlane();
    }
    const b = this.balloon;
    if (b) {
      b.state = 'tied'; b.t = 0; b.y = 0; b.vy = 0;
      b.envelope.broken = false; b.basket.broken = false; b.envelope._hit = 0; b.basket._hit = 0;
      if (b.node) { b.node.visible = true; b.node.position.set(b.x, b.gy, b.z); b.node.rotation.set(0, 0, 0); }
      if (b.env) { b.env.scale.set(1, 1, 1); b.env.position.y = 0; b.env.rotation.z = 0; }
      if (b.ropes) b.ropes.visible = true;
    }
  }
}
