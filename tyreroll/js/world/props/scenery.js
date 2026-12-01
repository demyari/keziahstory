// Trees (macrocarpa & radiata pine shelterbelts, pōhutukawa on the harbour bank, cabbage trees,
// gorse clumps), power poles and lines, concrete troughs, papa rocks, and one merged static mesh for
// the woolshed + yards, farmhouse, ute, trig beacon, lighthouse, cattle stops and letterbox posts.
import { THREE, GeoBuilder, materials, instanced, mat, clamp } from './util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q2 = new THREE.Quaternion();

export const TREE_SPECIES = {
  pine: { name: 'Radiata pine', trunkR: 0.3, h: [16, 23], trunkFrac: 0.9, color: 0x5a4632, mass: Infinity },
  macrocarpa: { name: 'Macrocarpa', trunkR: 0.45, h: [11, 15], trunkFrac: 0.55, color: 0x4f3d2c },
  pohutukawa: { name: 'Pōhutukawa', trunkR: 0.38, h: [8, 12], trunkFrac: 0.5, color: 0x5b4a3c },
  cabbage: { name: 'Cabbage tree (tī kōuka)', trunkR: 0.13, h: [4, 7], trunkFrac: 0.9, color: 0x857560 },
  gorse: { name: 'Gorse clump', h: [1.4, 2.4] },
};

const WOODY = { mu: 0.6, restitution: 0.2, stiffness: 8.0e5, damping: 6.0e3 };
const GORSE = { mu: 0.9, restitution: 0.05, stiffness: 2.5e4, damping: 5.0e3 };
const CONCRETE = { mu: 0.6, restitution: 0.2, stiffness: 1.5e6, damping: 1.0e4 };
const IRON = { mu: 0.4, restitution: 0.35, stiffness: 1.0e6, damping: 8.0e3 };
const TIMBER = { mu: 0.5, restitution: 0.25, stiffness: 6.0e5, damping: 5.0e3 };
const ROCK = { mu: 0.7, restitution: 0.35, stiffness: 2.0e6, damping: 1.2e4 };

function treeOnContact(info) { this._sys._treeHit(this, info); }

function canopyGeo(species, rng) {
  const g = new GeoBuilder();
  if (species === 'pine') {
    g.add(new THREE.ConeGeometry(0.2, 0.42, 6, 1, true), mat(0, 0.66, 0), 0x2f4a2a);
    g.add(new THREE.ConeGeometry(0.15, 0.34, 6, 1, false), mat(0, 0.86, 0, 0, 0.5, 0), 0x35522e);
  } else if (species === 'macrocarpa') {
    g.add(new THREE.IcosahedronGeometry(0.36, 0), mat(0, 0.7, 0, 0, 0, 0, 1.15, 0.9, 1.1), 0x2b4126);
    g.add(new THREE.IcosahedronGeometry(0.28, 0), mat(0.22, 0.55, 0.12, 0.4, 0.3, 0), 0x31492a);
    g.add(new THREE.IcosahedronGeometry(0.26, 0), mat(-0.2, 0.6, -0.14, 0, 1, 0.3), 0x283d23);
  } else if (species === 'pohutukawa') {
    // in flower (December): crimson flecks across the dark canopy
    const red = (f) => (rng.next() < 0.32 ? 0xb5122a : null);
    g.add(new THREE.DodecahedronGeometry(0.5, 0), mat(0, 0.62, 0, 0, 0, 0, 1.25, 0.55, 1.1), 0x34502a, red);
    g.add(new THREE.DodecahedronGeometry(0.32, 0), mat(0.3, 0.72, -0.2, 0, 0.7, 0, 1.1, 0.6, 1.1), 0x3d5a2e, red);
  } else if (species === 'cabbage') {
    for (const [x, z, s] of [[0, 0, 1], [0.16, 0.05, 0.8], [-0.12, -0.1, 0.75]]) {
      g.add(new THREE.OctahedronGeometry(0.16 * s, 0), mat(x, 0.92 - (1 - s) * 0.3, z, 0, x * 3, 0, 1.2, 0.8, 1.2), 0x6f8a3a);
    }
    g.add(new THREE.BoxGeometry(0.03, 0.3, 0.03), mat(0.08, 0.72, 0.03, 0, 0, -0.5), 0x857560);
    g.add(new THREE.BoxGeometry(0.03, 0.28, 0.03), mat(-0.06, 0.7, -0.05, 0.4, 0, 0.45), 0x857560);
  } else {
    const yel = () => (rng.next() < 0.38 ? 0xe0b81c : null);
    g.add(new THREE.IcosahedronGeometry(0.5, 0), mat(0, 0.38, 0, 0, 0, 0, 1.2, 0.8, 1.05), 0x3e5a24, yel);
  }
  return g.build();
}

export class TreeSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.trees = [];
    this.shaking = [];
  }

  add(species, x, z, label) {
    const S = TREE_SPECIES[species];
    const rng = this.rng;
    const H = rng.range(S.h[0], S.h[1]);
    const gy = this.terrain.heightAt(x, z);
    const t = { species, x, z, gy, H, rot: rng.range(0, Math.PI * 2), shake: 0, phase: 0, sx: 0, sz: 0 };
    if (species === 'gorse') {
      const r = H * 0.55;
      t.collider = this.props.addCollider({
        type: 'sphere', cx: x, cy: gy + r * 0.45, cz: z, r, mass: Infinity, material: { ...GORSE }, stiffness: GORSE.stiffness, damping: GORSE.damping,
        kind: 'gorse', name: 'Gorse clump', broken: false, onContact: treeOnContact, _sys: this, _t: t,
      });
    } else {
      const r = S.trunkR * (H / ((S.h[0] + S.h[1]) / 2));
      t.r = r;
      t.collider = this.props.addCollider({
        type: 'cylinder', x, z, y0: gy - 0.3, y1: gy + H * S.trunkFrac, r, mass: Infinity, material: { ...WOODY }, stiffness: WOODY.stiffness, damping: WOODY.damping,
        kind: 'tree', name: label ? `${S.name} (${label})` : S.name, broken: false, onContact: treeOnContact, _sys: this, _t: t,
      });
    }
    this.trees.push(t);
    return t;
  }

  count(species) { return species ? this.trees.filter(t => t.species === species).length : this.trees.filter(t => t.species !== 'gorse').length; }

  build() {
    const M = materials();
    this.group = new THREE.Group();
    this.group.name = 'trees';
    const col = new THREE.Color();
    const trunks = this.trees.filter(t => t.species !== 'gorse');
    if (trunks.length) {
      const tg = new GeoBuilder();
      tg.add(new THREE.CylinderGeometry(0.4, 0.5, 1, 5, 1, true), mat(0, 0.5, 0), 0xffffff);
      this.trunkMesh = instanced(tg.build(), M.lambert, trunks.length, 'treeTrunks');
      trunks.forEach((t, i) => {
        const S = TREE_SPECIES[t.species];
        _p.set(t.x, t.gy - 0.3, t.z); _q.setFromAxisAngle(_up, t.rot); _s.set(t.r * 2, t.H * S.trunkFrac + 0.3, t.r * 2);
        this.trunkMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
        this.trunkMesh.setColorAt(i, col.setHex(S.color));
      });
      this.group.add(this.trunkMesh);
    }
    this.canopy = {};
    for (const sp of Object.keys(TREE_SPECIES)) {
      const arr = this.trees.filter(t => t.species === sp);
      if (!arr.length) continue;
      const m = instanced(canopyGeo(sp, this.rng), M.lambert, arr.length, `canopy_${sp}`);
      arr.forEach((t, i) => {
        t.mesh = m; t.inst = i;
        const v = this.rng.range(0.85, 1.1);
        m.setColorAt(i, col.setRGB(v, v, v));
        this._write(t);
      });
      this.canopy[sp] = m;
      this.group.add(m);
    }
  }

  _write(t) {
    const w = t.species === 'gorse' ? t.H * 1.3 : t.H;
    // shake: canopy sways (rotation about the base), visible "whump" when hit
    const off = t.shake * Math.sin(t.phase);
    _p.set(t.x, t.gy - (t.species === 'gorse' ? 0.15 : 0), t.z);
    _q.setFromAxisAngle(_v.set(t.sz, 0, -t.sx), off);
    _q.multiply(_q2.setFromAxisAngle(_up, t.rot));
    _s.set(w, t.H, w);
    if (t.species === 'gorse') _s.y = t.H * 0.9;
    t.mesh.setMatrixAt(t.inst, _m.compose(_p, _q, _s));
  }

  _treeHit(c, info) {
    const t = c._t;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt || 0.001) : 0);
    if (!J) return;
    const k = t.species === 'gorse' ? 0 : t.species === 'cabbage' ? 1 / 900 : 1 / 6000;
    if (!k) return;
    const add = Math.min(0.12, J * k);
    if (add < 0.004) return;
    let dx = info.normal ? info.normal.x : 1, dz = info.normal ? info.normal.z : 0;
    const l = Math.hypot(dx, dz) || 1;
    t.sx = dx / l; t.sz = dz / l;
    if (t.shake < 0.002) this.shaking.push(t);
    t.shake = Math.min(0.15, t.shake + add);
  }

  update(dt) {
    if (!this.shaking.length) return;
    let w = 0;
    for (const t of this.shaking) {
      t.phase += dt * 2 * Math.PI * (t.species === 'cabbage' ? 2.2 : 1.1);
      t.shake *= Math.exp(-1.6 * dt);
      if (t.shake < 0.002) { t.shake = 0; } else this.shaking[w++] = t;
      this._write(t);
      t.mesh.instanceMatrix.needsUpdate = true;
    }
    this.shaking.length = w;
  }

  reset() {
    for (const t of this.shaking) { t.shake = 0; this._write(t); t.mesh.instanceMatrix.needsUpdate = true; }
    this.shaking.length = 0;
  }
}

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
export class StaticBuilder {
  constructor(props) {
    this.props = props;
    this.gb = new GeoBuilder();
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
  // corrugated wall: alternating shade stripes along local x between x0..x1 on plane z = zc (faces +z if dir=1)
  corrWall(F, x0, x1, y0, y1, zc, dir, c1, c2, pitch = 0.6) {
    const n = Math.max(1, Math.round((x1 - x0) / pitch));
    for (let i = 0; i < n; i++) {
      const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n;
      const col = i % 2 ? c1 : c2;
      if (dir > 0) this.quadL(F, [a, y0, zc], [b, y0, zc], [b, y1, zc], [a, y1, zc], col);
      else this.quadL(F, [b, y0, zc], [a, y0, zc], [a, y1, zc], [b, y1, zc], col);
    }
  }
  corrWallZ(F, z0, z1, y0, y1, xc, dir, c1, c2, pitch = 0.6) {
    const n = Math.max(1, Math.round((z1 - z0) / pitch));
    for (let i = 0; i < n; i++) {
      const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n;
      const col = i % 2 ? c1 : c2;
      if (dir > 0) this.quadL(F, [xc, y0, b], [xc, y0, a], [xc, y1, a], [xc, y1, b], col);
      else this.quadL(F, [xc, y0, a], [xc, y0, b], [xc, y1, b], [xc, y1, a], col);
    }
  }
  collider(kind, name, F, lx, ly, lz, hx, hy, hz, material) {
    const c = this.toWorld(F, lx, ly, lz);
    return this.props.addCollider({
      type: 'box', cx: c.x, cy: c.y, cz: c.z, hx, hy, hz, yaw: F.yaw, mass: Infinity,
      material: { ...material }, stiffness: material.stiffness, damping: material.damping, kind, name, broken: false,
    });
  }

  // footprint ground range
  groundRange(F, hx, hz) {
    let lo = Infinity, hi = -Infinity;
    for (const [a, b] of [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [0, 0]]) {
      const p = this.toWorld(F, a, 0, b);
      const h = this.props.terrain.heightAt(p.x, p.z);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    return { lo, hi };
  }

  woolshed(x, z, yaw, w = 24, d = 14) {
    const F0 = this.frame(x, 0, z, yaw);
    const { lo, hi } = this.groundRange(F0, w / 2, d / 2);
    const F = this.frame(x, hi, z, yaw);
    const sub = hi - lo + 1.1; // piles: raised board, taller on the downhill side
    const fl = 1.1, eave = 4.3, ridge = 6.6, hx = w / 2, hz = d / 2;
    const red1 = 0x9c3b2b, red2 = 0x8b3326, iron1 = 0x9aa0a4, iron2 = 0x868c90;
    // subfloor slats / piles
    this.box(F, 0, fl - sub / 2, 0, w - 0.2, sub, d - 0.2, 0x4a3b2c);
    // walls (corrugated iron)
    this.corrWall(F, -hx, hx, fl - 0.1, eave, hz, 1, red1, red2);
    this.corrWall(F, -hx, hx, fl - 0.1, eave, -hz, -1, red1, red2);
    this.corrWallZ(F, -hz, hz, fl - 0.1, eave, hx, 1, red1, red2);
    this.corrWallZ(F, -hz, hz, fl - 0.1, eave, -hx, -1, red1, red2);
    // gables
    this.triL(F, [hx, eave, hz], [hx, eave, -hz], [hx, ridge, 0], red2);
    this.triL(F, [-hx, eave, -hz], [-hx, eave, hz], [-hx, ridge, 0], red2);
    // roof (two pitches with corrugation shading, overhang)
    const ox = 0.5, oz = 0.6;
    const n = Math.round((w + 2 * ox) / 0.7);
    for (let i = 0; i < n; i++) {
      const a = -hx - ox + (w + 2 * ox) * i / n, b = -hx - ox + (w + 2 * ox) * (i + 1) / n;
      const c = i % 2 ? iron1 : iron2;
      this.quadL(F, [a, eave - 0.25, hz + oz], [b, eave - 0.25, hz + oz], [b, ridge, 0], [a, ridge, 0], c);
      this.quadL(F, [b, eave - 0.25, -hz - oz], [a, eave - 0.25, -hz - oz], [a, ridge, 0], [b, ridge, 0], c);
    }
    // big sliding door, shearing-board chutes, louvre vent on the ridge
    this.box(F, -3, fl + 1.4, hz + 0.05, 4, 2.8, 0.08, 0x5a2a20);
    for (let i = 0; i < 4; i++) this.box(F, -8 + i * 4.5, fl + 0.4, -hz - 0.05, 1.0, 0.7, 0.08, 0x2a2422);
    this.box(F, 0, ridge + 0.3, 0, w * 0.5, 0.6, 1.2, iron2);
    // loading ramp to the yards
    this.box(F, hx + 1.5, fl * 0.5 + (hi - lo) * 0.25, 0, 3.4, 0.15, 1.4, 0x6e5a40, 0, 0, -0.35);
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
    const F0 = this.frame(x, 0, z, yaw);
    const { lo, hi } = this.groundRange(F0, w / 2, d / 2);
    const F = this.frame(x, hi + 0.4, z, yaw);
    const hx = w / 2 - 2, hz = d / 2 - 1.5;
    const wall = 0xe9e4d6, wall2 = 0xdcd6c6, roof1 = 0xa23a2d, roof2 = 0x8f3226;
    this.box(F, 0, -(hi - lo + 0.4) / 2, 0, 2 * hx, hi - lo + 0.8, 2 * hz, 0x6a5d50);
    this.corrWall(F, -hx, hx, 0, 2.7, hz, 1, wall, wall2, 1.2);
    this.corrWall(F, -hx, hx, 0, 2.7, -hz, -1, wall, wall2, 1.2);
    this.corrWallZ(F, -hz, hz, 0, 2.7, hx, 1, wall, wall2, 1.2);
    this.corrWallZ(F, -hz, hz, 0, 2.7, -hx, -1, wall, wall2, 1.2);
    // hip-ish roof
    const e = 2.6, r = 4.6, o = 0.5;
    this.quadL(F, [-hx - o, e, hz + o], [hx + o, e, hz + o], [hx - 2, r, 0], [-hx + 2, r, 0], roof1);
    this.quadL(F, [hx + o, e, -hz - o], [-hx - o, e, -hz - o], [-hx + 2, r, 0], [hx - 2, r, 0], roof1);
    this.triL(F, [hx + o, e, hz + o], [hx + o, e, -hz - o], [hx - 2, r, 0], roof2);
    this.triL(F, [-hx - o, e, -hz - o], [-hx - o, e, hz + o], [-hx + 2, r, 0], roof2);
    // windows, door, chimney, veranda
    for (const lx of [-4, -1.5, 2.5]) this.box(F, lx, 1.5, hz + 0.03, 1.3, 1.1, 0.06, 0x3b4b57);
    this.box(F, 4.5, 1.0, hz + 0.03, 0.9, 2.0, 0.06, 0x5d3a2a);
    this.box(F, -hx + 1.5, 4.2, -1, 0.8, 2.4, 0.8, 0x8d4b3b);
    this.box(F, 0, 2.6, hz + 1.4, 2 * hx, 0.1, 2.6, roof2);
    for (const lx of [-hx + 0.3, 0, hx - 0.3]) this.box(F, lx, 1.3, hz + 2.6, 0.12, 2.6, 0.12, 0xf0ede6);
    // corrugated water tank
    const tw = this.toWorld(F, hx + 2.6, 0, -hz + 1.5);
    const tf = this.frame(tw.x, this.props.terrain.heightAt(tw.x, tw.z), tw.z, yaw);
    this.cyl(tf, 0, 1.2, 0, 1.4, 2.4, 10, 0x4f6b4a);
    this.props.addCollider({ type: 'cylinder', x: tw.x, z: tw.z, y0: tf.y - 0.2, y1: tf.y + 2.4, r: 1.4, mass: Infinity, material: { ...IRON }, stiffness: IRON.stiffness, damping: IRON.damping, kind: 'tank', name: 'Corrugated water tank', broken: false });
    this.collider('house', 'Weatherboard farmhouse', F, 0, (r - (hi - lo + 0.4)) / 2, 0, hx + 0.4, (r + hi - lo + 0.4) / 2, hz + 0.4, TIMBER);
  }

  ute(x, z, yaw) {
    const gy = this.props.terrain.heightAt(x, z);
    const F = this.frame(x, gy, z, yaw);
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
    const gy = this.props.terrain.heightAt(x, z);
    const F = this.frame(x, gy, z, 0);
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
    const mesh = new THREE.Mesh(this.gb.build(), materials().lambert);
    mesh.name = 'farmBuildings';
    return mesh;
  }
}

export const MATERIALS = { WOODY, GORSE, CONCRETE, IRON, TIMBER, ROCK };
