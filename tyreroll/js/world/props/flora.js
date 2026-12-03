// Trees and bushes. Trees have a trunk (a solid cylinder) and a canopy; bushes are a soft ball a tyre ploughs through.
//
// What a tyre does to them:
//  * every hit bends the tree away from the tyre; it springs back and sways (a cabbage tree whips, a macrocarpa
//    barely nods), and leaves come out of it (props.fx 'leaves'); apples and pine cones drop; now and then a possum;
//  * a tree is FELLED when one hit delivers more push than it can take (fell, N·s: a mānuka goes down to a truck
//    wheel, a pine only to an earthmover tyre). Until then the trunk is solid; the moment it gives, the tyre is
//    let through, having lost that much momentum, and the tree goes over in the direction it was pushed;
//  * bushes and the scrubbier trees burn (see fire.js) and are left charred.
import { THREE, GeoBuilder, materials, instanced, mat } from './util.js';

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
};

const WOODY = { mu: 0.6, restitution: 0.2, stiffness: 8.0e5, damping: 6.0e3 };
const BUSH = { mu: 0.9, restitution: 0.05, stiffness: 2.5e4, damping: 5.0e3 };

export const AWARD_FELLED = { key: 'treeFelled', pts: 200, hit: 'Timber!', line: 'Trees felled', group: 'nature', destructive: true };
export const AWARD_POSSUM = { key: 'possum', pts: 120, hit: 'Possum evicted!', line: 'Possums evicted', group: 'animal' };

function treeOnContact(info) { this._sys._treeHit(this, info); }

// Canopy shapes are one unit tall (scaled by the tree's height), base at the ground.
function canopyGeo(species, rng) {
  const g = new GeoBuilder();
  const fleck = (hex, p) => () => (rng.next() < p ? hex : null);
  const ico = (r, x, y, z, sx, sy, sz, col, fn, ry = 0) => g.add(new THREE.IcosahedronGeometry(r, 0), mat(x, y, z, 0, ry, 0, sx, sy, sz), col, fn);
  switch (species) {
    case 'pine':
      g.add(new THREE.ConeGeometry(0.2, 0.42, 6, 1, true), mat(0, 0.66, 0), 0x2f4a2a);
      g.add(new THREE.ConeGeometry(0.15, 0.34, 6, 1, false), mat(0, 0.86, 0, 0, 0.5, 0), 0x35522e);
      break;
    case 'macrocarpa':
      ico(0.36, 0, 0.7, 0, 1.15, 0.9, 1.1, 0x2b4126);
      ico(0.28, 0.2, 0.56, 0.12, 1, 1, 1, 0x31492a, null, 0.6);
      break;
    case 'pohutukawa': {
      const red = fleck(0xb5122a, 0.32); // in flower (December): crimson across the dark canopy
      ico(0.5, 0, 0.62, 0, 1.25, 0.55, 1.1, 0x34502a, red);
      ico(0.32, 0.3, 0.72, -0.2, 1.1, 0.6, 1.1, 0x3d5a2e, red, 0.7);
      break;
    }
    case 'totara':
      ico(0.3, 0, 0.72, 0, 1.0, 1.0, 1.0, 0x3c4d25);
      ico(0.24, -0.12, 0.5, 0.1, 1.15, 0.9, 1.1, 0x465829, null, 1.1);
      break;
    case 'cabbage':
      for (const [x, z, s] of [[0, 0, 1], [0.16, 0.05, 0.8], [-0.12, -0.1, 0.75]]) {
        g.add(new THREE.OctahedronGeometry(0.16 * s, 0), mat(x, 0.92 - (1 - s) * 0.3, z, 0, x * 3, 0, 1.2, 0.8, 1.2), 0x6f8a3a);
      }
      g.add(new THREE.BoxGeometry(0.03, 0.3, 0.03), mat(0.08, 0.72, 0.03, 0, 0, -0.5), 0x857560);
      g.add(new THREE.BoxGeometry(0.03, 0.28, 0.03), mat(-0.06, 0.7, -0.05, 0.4, 0, 0.45), 0x857560);
      break;
    case 'poplar':
      g.add(new THREE.OctahedronGeometry(1, 0), mat(0, 0.64, 0, 0, 0.4, 0, 0.1, 0.38, 0.1), 0x7f9a3c);
      break;
    case 'willow':
      ico(0.36, 0, 0.74, 0, 1.2, 0.6, 1.2, 0x7f9a4a);
      g.add(new THREE.ConeGeometry(0.46, 0.5, 8, 1, true), mat(0, 0.5, 0), 0x90aa55);
      break;
    case 'nikau':
      g.add(new THREE.OctahedronGeometry(0.05, 0), mat(0, 0.84, 0, 0, 0, 0, 1, 1.8, 1), 0x6f9a4a);
      g.add(new THREE.ConeGeometry(0.3, 0.2, 6, 1, true), mat(0, 0.98, 0, Math.PI, 0, 0), 0x3f6b34);
      break;
    case 'kowhai':
      ico(0.36, 0, 0.72, 0, 1.2, 0.75, 1.2, 0x5f7a30, fleck(0xf0c81a, 0.5));
      break;
    case 'apple':
      ico(0.42, 0, 0.7, 0, 1.2, 0.72, 1.2, 0x4a7a2c, fleck(0xc8281e, 0.3));
      break;
    case 'manuka':
      ico(0.3, 0.02, 0.72, 0, 1.1, 0.8, 1.1, 0x44552e, fleck(0xf2efe6, 0.35));
      ico(0.2, -0.12, 0.5, 0.08, 1, 0.9, 1, 0x3a4a28, fleck(0xf2efe6, 0.25), 0.9);
      break;
    case 'ponga':
      g.add(new THREE.ConeGeometry(0.42, 0.14, 7, 1, true), mat(0, 0.93, 0, Math.PI, 0, 0), 0x4f8a3a);
      g.add(new THREE.ConeGeometry(0.3, 0.16, 7, 1, true), mat(0, 0.9, 0, 0, 0.45, 0), 0x3f7230);
      break;
    case 'deadTree':
      g.add(new THREE.BoxGeometry(0.03, 0.36, 0.03), mat(0.1, 0.82, 0, 0, 0, -0.7), 0x8d8778);
      g.add(new THREE.BoxGeometry(0.03, 0.3, 0.03), mat(-0.09, 0.74, 0.03, 0.3, 0, 0.8), 0x8d8778);
      g.add(new THREE.BoxGeometry(0.025, 0.24, 0.025), mat(0, 0.92, -0.06, -0.6, 0, 0.1), 0x7d776a);
      break;
    case 'flax':
      g.add(new THREE.ConeGeometry(0.42, 0.7, 7, 1, true), mat(0, 0.35, 0, Math.PI, 0, 0), 0x4f6f2e, (f) => (f % 2 ? 0x5f8236 : null));
      g.add(new THREE.BoxGeometry(0.02, 0.95, 0.02), mat(0.08, 0.5, 0.02, 0, 0, -0.14), 0x3a2a22);
      g.add(new THREE.BoxGeometry(0.02, 0.85, 0.02), mat(-0.06, 0.45, -0.07, 0.16, 0, 0.12), 0x3a2a22);
      break;
    case 'toetoe':
      g.add(new THREE.ConeGeometry(0.36, 0.5, 6, 1, true), mat(0, 0.25, 0, Math.PI, 0, 0), 0x7f8f48);
      for (const [x, z, t] of [[0.1, 0.02, -0.25], [-0.08, 0.07, 0.22], [0.0, -0.1, 0.05]]) g.add(new THREE.ConeGeometry(0.035, 0.42, 4, 1, true), mat(x * 1.6, 0.78, z * 1.6, t * 0.5, 0, t), 0xe6dcb4);
      break;
    case 'hebe':
      ico(0.5, 0, 0.42, 0, 1.2, 0.85, 1.2, 0x4a6a34, fleck(0xa77ad6, 0.3));
      break;
    default: // gorse
      ico(0.5, 0, 0.38, 0, 1.2, 0.8, 1.05, 0x3e5a24, fleck(0xe0b81c, 0.38));
  }
  return g.build();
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
        kind: 'tree', name: label ? `${S.name} (${label})` : S.name, broken: false, onContact: treeOnContact, _sys: this, _t: t,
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
    const M = materials();
    this.group = new THREE.Group();
    this.group.name = 'trees';
    const trunks = this.trees.filter(t => !t.S.bush);
    if (trunks.length) {
      const tg = new GeoBuilder();
      tg.add(new THREE.CylinderGeometry(0.4, 0.5, 1, 5, 1, true), mat(0, 0.5, 0), 0xffffff);
      this.trunkMesh = instanced(tg.build(), M.lambert, trunks.length, 'treeTrunks');
      trunks.forEach((t, i) => { t.trunk = i; this.trunkMesh.setColorAt(i, _c.setHex(t.S.color)); });
      this.group.add(this.trunkMesh);
    }
    this.canopy = {};
    for (const sp of Object.keys(TREE_SPECIES)) {
      const arr = this.trees.filter(t => t.species === sp);
      if (!arr.length) continue;
      const m = instanced(canopyGeo(sp, this.rng), M.lambert, arr.length, `canopy_${sp}`);
      arr.forEach((t, i) => { t.mesh = m; t.inst = i; m.setColorAt(i, _c.setRGB(t.tint, t.tint, t.tint)); });
      this.canopy[sp] = m;
      this.group.add(m);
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
    for (const t of this.trees) {
      let off = !!t.never;
      if (key && !off) for (const d of defs) {
        const l = Math.hypot(d.dx, d.dz) || 1, s = ((t.x - d.x) * d.dx + (t.z - d.z) * d.dz) / l, u = ((t.z - d.z) * d.dx - (t.x - d.x) * d.dz) / l;
        if (s > -3 && s < d.L + 6 && Math.abs(u) < d.W / 2 + 3 + (t.r || 0)) { off = true; break; }
      }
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
      if (t.trunk !== undefined) { this.trunkMesh.setMatrixAt(t.trunk, _m); this.trunkMesh.instanceMatrix.needsUpdate = true; }
      return;
    }
    // lean about the base: the sway (lx, lz), plus the fall once it has gone over
    const lx = t.lx + t.dx * t.fall, lz = t.lz + t.dz * t.fall;
    const th = Math.hypot(lx, lz);
    if (th > 1e-6) _q.setFromAxisAngle(_v.set(lz / th, 0, -lx / th), th); else _q.identity();
    _q.multiply(_q2.setFromAxisAngle(_up, t.rot));
    const w = t.H * (S.w || 1), burnt = t.charred ? 0.8 : 1;
    _p.set(t.x, t.gy - (S.bush ? 0.15 : 0), t.z);
    _s.set(w * burnt, t.H * (S.bush ? 0.9 : 1) * burnt, w * burnt);
    t.mesh.setMatrixAt(t.inst, _m.compose(_p, _q, _s));
    t.mesh.instanceMatrix.needsUpdate = true;
    if (t.trunk !== undefined) {
      _p.set(t.x, t.gy - 0.3, t.z); _s.set(t.r * 2, t.H * S.trunkFrac + 0.3, t.r * 2);
      this.trunkMesh.setMatrixAt(t.trunk, _m.compose(_p, _q, _s));
      this.trunkMesh.instanceMatrix.needsUpdate = true;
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
    if (t.fellJ && Math.hypot(t.Jx, t.Jz) > t.fellJ) this._fell(t);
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
            if (S.drop && P.debris) P.debris.spawn(S.drop === 'apples' ? 7 : 4, t.x, t.gy + t.H * 0.7, t.z, 0, 0, 0, t.H * 0.35, S.drop === 'apples' ? [0xc8281e, 0xd8482a, 0x9ab83a] : 0x5a4027, S.drop === 'apples' ? 0.11 : 0.14, 6);
            if (S.possum && this.rng.chance(S.possum)) {
              if (P.debris) P.debris.spawn(1, t.x, t.gy + t.H * 0.75, t.z, t.Jx / l * 2, 1, t.Jz / l * 2, 1, 0x6a5a4a, 0.42, 5);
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
      if (t.charred) { t.charred = false; t.mesh.setColorAt(t.inst, _c.setRGB(t.tint, t.tint, t.tint)); col = true; if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true; }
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

function shortName(n) { return String(n).replace(/\s*\(.*\)$/, '').toLowerCase(); }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
