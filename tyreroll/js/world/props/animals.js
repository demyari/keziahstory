// Romney / Perendale sheep and Angus / Hereford cattle. Each animal is a finite-mass sphere collider.
// Hit → impulse/mass gives Δv; a big Δv bowls it (ballistic tumble, lie stunned, get up), then it
// flees. Otherwise animals graze and amble inside their paddock (cheap: a few flops per animal).
import { THREE, GeoBuilder, materials, instanced, mat, pointInPoly, clamp } from './util.js';

// mass (kg), r (collider), standH (centre above the ground), run / walk (m/s), scare (m), tumbleDv (m/s that bowls it),
// popDv (m/s of push that bursts it, given a hard enough hit), gib: colours of the bits, feathers: a bird
const M_SOFT = { mu: 0.7, restitution: 0.12, stiffness: 5.0e4, damping: 1.5e3 };
export const SPEC = {
  sheep: { mass: 60, r: 0.48, standH: 0.62, run: 4.5, walk: 0.35, scare: 14, tumbleDv: 0.8, popDv: 1.5, gib: [0xeee8d8, 0x8a1010, 0xb01818, 0xeee8d8], mat: M_SOFT },
  cow: { mass: 550, r: 0.85, standH: 1.0, run: 3.5, walk: 0.3, scare: 9, tumbleDv: 0.9, popDv: 0.5, gib: [0x8a1010, 0xb01818, 0x3a2a26, 0xd8c8b8], mat: { mu: 0.6, restitution: 0.1, stiffness: 1.5e5, damping: 6.0e3 } },
  pig: { mass: 110, r: 0.5, standH: 0.5, run: 3.6, walk: 0.25, scare: 8, tumbleDv: 0.8, popDv: 1.4, gib: [0xe8a8a0, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Kunekune pig', award: { key: 'pig', pts: 180, hit: 'Bowled a pig!', line: 'Pigs bowled', group: 'animal' } },
  goat: { mass: 55, r: 0.42, standH: 0.6, run: 5.2, walk: 0.4, scare: 11, tumbleDv: 0.8, popDv: 1.6, gib: [0xd8d0c0, 0x8a1010, 0xb01818], mat: M_SOFT,
    name: 'Goat', award: { key: 'goat', pts: 160, hit: 'Butted a goat!', line: 'Goats butted', group: 'animal' } },
  alpaca: { mass: 65, r: 0.46, standH: 0.9, run: 4.6, walk: 0.35, scare: 13, tumbleDv: 0.8, popDv: 1.6, gib: [0xc8a070, 0x8a1010, 0xb01818, 0xc8a070], mat: M_SOFT,
    name: 'Alpaca', award: { key: 'alpaca', pts: 220, hit: 'Bowled an alpaca!', line: 'Alpacas bowled', group: 'animal' } },
  dog: { mass: 24, r: 0.34, standH: 0.42, run: 9, walk: 0.5, scare: 40, tumbleDv: 1.0, popDv: Infinity, chase: true, gib: [], mat: M_SOFT,
    name: 'Huntaway', award: { key: 'dog', pts: 90, hit: 'Sorry, doggo!', line: 'Dogs bumped', group: 'animal' } },
  chicken: { mass: 2.5, r: 0.2, standH: 0.24, run: 3.6, walk: 0.35, scare: 9, tumbleDv: 1.5, popSpeed: 9, feathers: 0xf2efe6, gib: [0xf2efe6, 0xf2efe6, 0xb01818], mat: M_SOFT,
    name: 'Chook', award: { key: 'chicken', pts: 80, hit: 'Scattered a chook!', line: 'Chooks scattered', group: 'animal' } },
  pukeko: { mass: 1, r: 0.2, standH: 0.32, run: 5, walk: 0.5, scare: 12, tumbleDv: 1.5, popSpeed: 9, feathers: 0x2a3a8a, gib: [0x2a3a8a, 0x1a2240, 0xb01818], mat: M_SOFT,
    name: 'Pūkeko', award: { key: 'pukeko', pts: 100, hit: 'Punted a pūkeko!', line: 'Pūkeko punted', group: 'animal' } },
  duck: { mass: 1.2, r: 0.2, standH: 0.2, run: 3, walk: 0.3, scare: 10, tumbleDv: 1.5, popSpeed: 9, fly: true, feathers: 0x7a6a4a, gib: [0x7a6a4a, 0x3a5a3a, 0xb01818], mat: M_SOFT,
    name: 'Duck', award: { key: 'duck', pts: 80, hit: 'Duck!', line: 'Ducks ducked', group: 'animal' } },
  seagull: { mass: 1, r: 0.22, standH: 0.2, run: 2.5, walk: 0.3, scare: 16, tumbleDv: 1.5, popSpeed: 9, fly: true, feathers: 0xf4f4f4, gib: [0xf4f4f4, 0xc8ccd0, 0xb01818], mat: M_SOFT,
    name: 'Seagull', award: { key: 'seagull', pts: 90, hit: 'Got a seagull!', line: 'Seagulls got', group: 'animal' } },
};
// a hard enough hit for an animal to burst rather than tumble (closing speed, m/s)
const POP_SPEED = 7.5;
const POP = {
  sheep: { key: 'sheepPop', pts: 300, hit: 'Sheep exploded!', line: 'Sheep exploded', group: 'animal' },
  cow: { key: 'cowPop', pts: 500, hit: 'Cow exploded!!', line: 'Cows exploded', group: 'animal' },
};
const ROAST = {
  sheep: 'Roast lamb!', cow: 'Well-done steak!', pig: 'Crackling!', chicken: 'Fried chicken!', duck: 'Crispy duck!', goat: 'Goat curry!', alpaca: 'Singed an alpaca!', pukeko: 'Scorched a pūkeko!', seagull: 'Flame-grilled gull!', dog: 'Singed the dog. Sorry!',
};

function animalOnContact(info) { this._sys._contact(this, info); }

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
const G = 9.81;

function sheepGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.66, 0, 0, 0, 0, 0.56, 0.36, 0.38), 0xeee8d8);
  g.add(new THREE.BoxGeometry(0.26, 0.22, 0.2), mat(0.6, 0.78, 0, 0, 0, -0.35), 0xd8cfc0);
  g.add(new THREE.BoxGeometry(0.1, 0.1, 0.14), mat(0.73, 0.72, 0, 0, 0, -0.35), 0x5b5149);
  g.add(new THREE.BoxGeometry(0.06, 0.04, 0.32), mat(0.55, 0.86, 0), 0xd8cfc0);
  // leg pairs as thin slabs (reads as four legs from most angles, half the triangles)
  for (const x of [0.3, -0.3]) for (const z of [0.15, -0.15]) g.add(new THREE.PlaneGeometry(0.08, 0.42), mat(x, 0.21, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x5d554c);
  return g.build();
}

function cowGeo(hereford) {
  const g = new GeoBuilder();
  const body = hereford ? 0x7a3a1f : 0x1c1a19, white = 0xefe9df;
  g.add(new THREE.BoxGeometry(1.7, 0.78, 0.72), mat(0, 1.08, 0), body);
  g.add(new THREE.BoxGeometry(1.4, 0.2, 0.6), mat(0, 0.66, 0), hereford ? white : body);
  g.add(new THREE.BoxGeometry(0.42, 0.5, 0.36), mat(1.0, 1.25, 0, 0, 0, -0.5), hereford ? white : body);
  g.add(new THREE.BoxGeometry(0.2, 0.2, 0.28), mat(1.18, 1.02, 0), hereford ? 0xd9b7a6 : 0x2c2928);
  g.add(new THREE.BoxGeometry(0.08, 0.06, 0.6), mat(0.95, 1.45, 0), body);
  g.add(new THREE.BoxGeometry(0.05, 0.6, 0.05), mat(-0.86, 0.95, 0, 0, 0, 0.15), body);
  for (const [x, z] of [[0.6, 0.24], [0.6, -0.24], [-0.6, 0.24], [-0.6, -0.24]]) {
    g.add(new THREE.BoxGeometry(0.15, 0.62, 0.15), mat(x, 0.36, z), body);
    if (hereford) g.add(new THREE.BoxGeometry(0.16, 0.12, 0.16), mat(x, 0.07, z), white);
  }
  return g.build();
}


// --- the smaller stock and the birds (all face +X, feet on y = 0) ---
function pigGeo() {
  const g = new GeoBuilder();
  const pink = 0xe2a69c, dark = 0x4a3a36;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.48, 0, 0, 0, 0, 0.62, 0.36, 0.4), pink, (f) => (f % 5 === 0 ? dark : null));
  g.add(new THREE.BoxGeometry(0.28, 0.26, 0.28), mat(0.62, 0.5, 0), pink);
  g.add(new THREE.BoxGeometry(0.1, 0.14, 0.16), mat(0.8, 0.46, 0), 0xc98a80);
  for (const x of [0.3, -0.3]) for (const z of [0.16, -0.16]) g.add(new THREE.PlaneGeometry(0.1, 0.24), mat(x, 0.12, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), dark);
  return g.build();
}
function goatGeo() {
  const g = new GeoBuilder();
  const coat = 0xd8d0c0;
  g.add(new THREE.BoxGeometry(0.85, 0.4, 0.34), mat(0, 0.62, 0), coat);
  g.add(new THREE.BoxGeometry(0.2, 0.34, 0.2), mat(0.48, 0.86, 0, 0, 0, -0.4), coat);
  g.add(new THREE.BoxGeometry(0.22, 0.14, 0.16), mat(0.62, 0.98, 0), 0xb8ae9c);
  g.add(new THREE.BoxGeometry(0.04, 0.2, 0.3), mat(0.5, 1.12, 0, 0, 0, 0.5), 0x4a4038);          // horns
  g.add(new THREE.BoxGeometry(0.04, 0.14, 0.04), mat(0.66, 0.86, 0), 0xf0ece0);                  // beard
  for (const x of [0.3, -0.3]) for (const z of [0.12, -0.12]) g.add(new THREE.PlaneGeometry(0.07, 0.44), mat(x, 0.22, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x6a6258);
  return g.build();
}
function alpacaGeo() {
  const g = new GeoBuilder();
  const fl = 0xc8a070;
  g.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.9, 0, 0, 0, 0, 0.52, 0.34, 0.32), fl);
  g.add(new THREE.BoxGeometry(0.2, 0.7, 0.2), mat(0.42, 1.36, 0, 0, 0, -0.18), fl);
  g.add(new THREE.BoxGeometry(0.26, 0.2, 0.2), mat(0.52, 1.74, 0), 0xb89060);
  g.add(new THREE.BoxGeometry(0.06, 0.12, 0.26), mat(0.44, 1.88, 0), 0x8a6a48);
  for (const x of [0.28, -0.28]) for (const z of [0.12, -0.12]) g.add(new THREE.PlaneGeometry(0.09, 0.62), mat(x, 0.31, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), 0x9a7a52);
  return g.build();
}
function dogGeo() {
  const g = new GeoBuilder();
  const blk = 0x1c1a19, tan = 0xb07a3a;
  g.add(new THREE.BoxGeometry(0.72, 0.28, 0.26), mat(0, 0.44, 0), blk);
  g.add(new THREE.BoxGeometry(0.24, 0.22, 0.22), mat(0.44, 0.62, 0), blk);
  g.add(new THREE.BoxGeometry(0.16, 0.1, 0.12), mat(0.6, 0.57, 0), tan);
  g.add(new THREE.BoxGeometry(0.06, 0.12, 0.26), mat(0.4, 0.76, 0), blk);                        // ears
  g.add(new THREE.BoxGeometry(0.3, 0.05, 0.05), mat(-0.46, 0.58, 0, 0, 0, -0.7), blk);           // tail up
  for (const x of [0.26, -0.26]) for (const z of [0.09, -0.09]) g.add(new THREE.PlaneGeometry(0.07, 0.32), mat(x, 0.16, z, 0, Math.PI / 2 * (x > 0 ? 1 : 0.6), 0), tan);
  return g.build();
}
function birdGeo(body, head, beak, legs, opts = {}) {
  const g = new GeoBuilder();
  const s = opts.size || 1;
  g.add(new THREE.OctahedronGeometry(1, 0), mat(0, 0.24 * s + (opts.leg || 0), 0, 0, 0, 0.2, 0.2 * s, 0.14 * s, 0.13 * s), body);
  g.add(new THREE.BoxGeometry(0.09 * s, 0.1 * s, 0.08 * s), mat(0.17 * s, 0.38 * s + (opts.leg || 0), 0), head);
  g.add(new THREE.BoxGeometry(0.08 * s, 0.035 * s, 0.04 * s), mat(0.25 * s, 0.37 * s + (opts.leg || 0), 0), beak);
  if (opts.comb) g.add(new THREE.BoxGeometry(0.07, 0.05, 0.02), mat(0.17, 0.46, 0), opts.comb);
  if (opts.tail) g.add(new THREE.BoxGeometry(0.12 * s, 0.1 * s, 0.03 * s), mat(-0.2 * s, 0.32 * s + (opts.leg || 0), 0, 0, 0, -0.6), opts.tail);
  if (opts.wings) g.add(new THREE.PlaneGeometry(0.2 * s, 0.62 * s), mat(-0.02, 0.3 * s, 0, -Math.PI / 2, 0, 0), opts.wings);
  g.add(new THREE.PlaneGeometry(0.03, 0.12 + (opts.leg || 0)), mat(0, (0.12 + (opts.leg || 0)) / 2, 0, 0, Math.PI / 2, 0), legs);
  return g.build();
}

// which mesh an animal is drawn with, and how to make it
const MESHES = {
  sheep: () => sheepGeo(), cowAngus: () => cowGeo(false), cowHereford: () => cowGeo(true),
  pig: pigGeo, goat: goatGeo, alpaca: alpacaGeo, dog: dogGeo,
  chicken: () => birdGeo(0xf2efe6, 0xf2efe6, 0xe0a020, 0xd8a020, { comb: 0xc0281c, tail: 0xe6e0d0 }),
  pukeko: () => birdGeo(0x2a3a8a, 0x1a2240, 0xc8281e, 0xc8502a, { leg: 0.12, tail: 0xf2f2f2, size: 1.1 }),
  duck: () => birdGeo(0x7a6a4a, 0x2a5a3a, 0xd8b020, 0xd88020, { tail: 0x5a4a34, size: 1.05 }),
  seagull: () => birdGeo(0xf4f4f4, 0xf4f4f4, 0xe0b020, 0xc8a020, { wings: 0xb8bcc2, size: 1.1 }),
};
const meshKey = (a) => (a.kind === 'cow' ? (a.breed === 'Angus' ? 'cowAngus' : 'cowHereford') : a.kind);

export class AnimalSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.list = [];
  }

  // region: { poly } or { x, z, r } (where it may wander), or null
  add(kind, x, z, yaw, region, breed) {
    const S = SPEC[kind];
    const a = {
      kind, breed, S, region, x, z, yaw, x0: x, z0: z, yaw0: yaw,
      state: 'graze', timer: this.rng.range(0, 6), speed: 0, heading: yaw,
      cy: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, q: new THREE.Quaternion(),
      Jx: 0, Jy: 0, Jz: 0, hitX: 0, hitZ: 0, cool: 0, dirty: true, hitCount: 0,
      Jacc: 0, jAge: 9, hitSpeed: 0, dead: false, roast: false, lift: 0, tint: 0xffffff,
    };
    a.collider = this.props.addCollider({
      type: 'sphere', cx: x, cy: 0, cz: z, r: S.r, mass: S.mass,
      material: { ...S.mat }, stiffness: S.mat.stiffness, damping: S.mat.damping,
      kind, name: kind === 'sheep' ? `${breed} sheep` : kind === 'cow' ? `${breed} ${breed === 'Angus' ? 'steer' : 'cow'}` : S.name,
      broken: false, onContact: animalOnContact, _sys: this, _a: a, award: false,
    }, true);
    this._stand(a);
    this.list.push(a);
    return a;
  }

  count(kind) { let n = 0; for (const a of this.list) if (a.kind === kind) n++; return n; }

  _stand(a) {
    const gy = this.terrain.heightAt(a.x, a.z);
    a.gy = gy;
    a.cy = gy + a.S.standH + a.lift;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
  }

  _sync(a) {
    const c = a.collider;
    c.cx = a.x; c.cy = a.cy; c.cz = a.z;
    a.dirty = true;
  }

  build() {
    const M = materials();
    this.group = new THREE.Group();
    this.group.name = 'animals';
    const col = new THREE.Color();
    this.meshes = [];
    for (const key of Object.keys(MESHES)) {
      const arr = this.list.filter(a => meshKey(a) === key);
      if (!arr.length) continue;
      const m = instanced(MESHES[key](), M.lambert, arr.length, key === 'sheep' ? 'sheep' : key === 'cowAngus' ? 'cattleAngus' : key === 'cowHereford' ? 'cattleHereford' : key);
      arr.forEach((a, i) => {
        a.mesh = m; a.inst = i;
        a.tint = a.black ? 0x3a3532 : this._tint(0.88, 1.0);
        m.setColorAt(i, col.setHex(a.tint));
      });
      this.group.add(m);
      this.meshes.push(m);
    }
    for (const a of this.list) this._write(a);
  }

  _tint(a, b) { const v = this.rng.range(a, b); const c = new THREE.Color(v, v, v * 0.98); return c.getHex(); }

  _contact(c, info) {
    const a = c._a;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0);
    if (!J) return;
    const n = info.normal;
    // n = direction the animal is pushed (physics contract: from the tyre into the collider)
    if (n) { a.Jx += n.x * J; a.Jy += n.y * J; a.Jz += n.z * J; }
    else if (info.point) { const dx = a.x - info.point.x, dz = a.z - info.point.z, l = Math.hypot(dx, dz) || 1; a.Jx += dx / l * J; a.Jz += dz / l * J; }
    if (info.point) { a.hitX = info.point.x; a.hitZ = info.point.z; }
    a.Jacc += J; a.jAge = 0;
    if (info.relSpeed > a.hitSpeed) a.hitSpeed = info.relSpeed;
    // hit hard enough, it bursts: let the tyre through at once
    const S = a.S;
    if (!a.dead && a.hitSpeed > (S.popSpeed || POP_SPEED) && (S.popSpeed || a.Jacc / S.mass > S.popDv)) this._pop(a, n);
  }

  /** It bursts: blood (or feathers), bits everywhere, and it is gone until the next run. */
  _pop(a, n) {
    const P = this.props, S = a.S;
    a.dead = true; a.collider.broken = true; a.dirty = true;
    const big = Math.min(2, S.r / 0.45);
    const vx = n ? n.x * 4 : 0, vz = n ? n.z * 4 : 0;
    P.fx(S.feathers ? 'feathers' : 'blood', a.x, a.cy, a.z, Math.round((S.feathers ? 26 : 60) * big), S.feathers || 0xa01010, S.r, vx, vz);
    if (S.feathers) P.fx('blood', a.x, a.cy, a.z, 10, 0xa01010, S.r, vx, vz);
    P.fx('splat', a.x, a.gy, a.z, 1, 0x7a0c0c, S.r * (S.feathers ? 1.6 : 2.6));
    if (P.debris && S.gib.length) P.debris.spawn(Math.round((S.feathers ? 6 : 14) * big), a.x, a.cy, a.z, vx, 2.5, vz, 5 + big * 2, S.gib, S.feathers ? 0.07 : 0.1 + 0.08 * big, 4);
    const base = POP[a.kind] || { key: a.kind + 'Pop', pts: Math.round((S.award ? S.award.pts : 100) * 1.8), hit: `${cap(S.name)} exploded!`, line: `${cap(S.name)} exploded`, group: 'animal' };
    P._event(a.kind + 'Pop', { collider: a.collider, kind: a.kind, id: 'pop' + a.collider.id, name: a.collider.name, exploded: true, x: a.x, y: a.cy, z: a.z, award: base });
  }

  /** A burning tyre got it. */
  _roast(a) {
    a.roast = true; a.roastT = 4;
    if (a.mesh) { a.mesh.setColorAt(a.inst, _col.setHex(0x2a2018)); if (a.mesh.instanceColor) a.mesh.instanceColor.needsUpdate = true; }
    this.props._event('roast', { kind: 'roast', id: 'roast' + a.collider.id, name: a.collider.name, x: a.x, y: a.cy, z: a.z,
      award: { key: 'roast', pts: 150, hit: ROAST[a.kind] || 'Roasted!', line: 'Animals roasted', group: 'fire' } });
  }

  _canStand(a, x, z) {
    const r = a.region;
    if (r) {
      if (r.poly) { if (!pointInPoly(x, z, r.poly)) return false; }
      else if (Math.hypot(x - r.x, z - r.z) > r.r) return false;
    }
    return this.props._animalOk(x, z);
  }

  update(dt, threat) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const rng = this.rng, P = this.props;
    const onFire = !!(P.tyre && P.tyre.onFire);
    for (const a of this.list) {
      if (a.dead) { if (a.dirty) this._write(a); continue; }
      const S = a.S;
      if (a.cool > 0) a.cool -= dt;
      if ((a.jAge += dt) > 0.35) { a.Jacc = 0; a.hitSpeed = 0; }
      if (a.roastT > 0) { a.roastT -= dt; if (rng.chance(0.4)) P.fx('smoke', a.x, a.cy + S.r, a.z, 1, 0, S.r); }
      if (a.Jx || a.Jy || a.Jz) {
        const dvx = a.Jx / S.mass, dvy = a.Jy / S.mass, dvz = a.Jz / S.mass;
        a.Jx = a.Jy = a.Jz = 0;
        const dvh = Math.hypot(dvx, dvz), dv = Math.hypot(dvx, dvy, dvz);
        if (a.cool <= 0 && dv > 0.15) {
          a.cool = 1.5;
          a.hitCount++;
          P._event(a.kind === 'sheep' ? 'sheepHit' : a.kind === 'cow' ? 'cowHit' : 'animalHit', {
            collider: a.collider, kind: a.kind, name: a.collider.name, speed: dv, impulse: dv * S.mass,
            bowled: dv > S.tumbleDv, x: a.x, y: a.cy, z: a.z, award: S.award || undefined,
          });
          if (S.feathers) P.fx('feathers', a.x, a.cy, a.z, 8, S.feathers, S.r, 0, 0);
          if (onFire && !a.roast) this._roast(a);
        }
        if (dv > S.tumbleDv || a.state === 'tumble') {
          if (a.state !== 'tumble') { a.vx = 0; a.vy = 0; a.vz = 0; }
          a.state = 'tumble';
          a.lift = 0;
          a.vx += dvx; a.vz += dvz;
          a.vy += Math.max(dvy, 0) + Math.min(4, 0.35 * dvh + 0.6);
          // (light things are not fired off like a bullet by a 2 tonne tyre)
          const sp = Math.hypot(a.vx, a.vz), cap2 = 22;
          if (sp > cap2) { a.vx *= cap2 / sp; a.vz *= cap2 / sp; }
          if (a.vy > 9) a.vy = 9;
          if (dvh > 1e-3) {
            const om = Math.min(18, dvh / S.r * 0.6);
            a.wx += (dvz / dvh) * om; a.wz += (-dvx / dvh) * om; a.wy += rng.range(-1, 1) * om * 0.3;
          }
        } else if (a.state !== 'down' && a.state !== 'getup') {
          a.x += dvx * 0.2; a.z += dvz * 0.2;
          if (!this._canStand(a, a.x, a.z)) { a.x -= dvx * 0.2; a.z -= dvz * 0.2; }
          this._flee(a, a.x - dvx, a.z - dvz);
        }
      }
      switch (a.state) {
        case 'tumble': this._tumble(a, dt); break;
        case 'down':
          a.timer -= dt;
          if (a.timer <= 0) { a.state = 'getup'; a.timer = 0.6; a.q0 = a.q.clone(); a.cy0 = a.cy; }
          break;
        case 'getup': {
          a.timer -= dt;
          const t = clamp(1 - a.timer / 0.6, 0, 1);
          a.yaw = a.heading;
          _q.setFromAxisAngle(_up, a.yaw);
          a.q.slerpQuaternions(a.q0, _q, t);
          a.gy = this.terrain.heightAt(a.x, a.z);
          a.cy = a.cy0 + (a.gy + S.standH - a.cy0) * t;
          this._sync(a);
          if (a.timer <= 0) this._flee(a, a.hitX, a.hitZ);
          break;
        }
        default: this._wander(a, dt, threat);
      }
      if (a.dirty) this._write(a);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  _flee(a, fromX, fromZ) {
    let dx = a.x - fromX, dz = a.z - fromZ;
    const l = Math.hypot(dx, dz);
    a.heading = l > 1e-3 ? Math.atan2(-dz, dx) : this.rng.range(-Math.PI, Math.PI);
    a.heading += this.rng.range(-0.5, 0.5);
    a.state = 'flee';
    a.timer = this.rng.range(3, 5.5);
    a.speed = a.S.run;
  }

  _tumble(a, dt) {
    const S = a.S;
    a.vy -= G * dt;
    const nx = a.x + a.vx * dt, nz = a.z + a.vz * dt;
    if (this.props._animalOk(nx, nz, true)) { a.x = nx; a.z = nz; } else { a.vx *= -0.3; a.vz *= -0.3; }
    a.cy += a.vy * dt;
    a.gy = this.terrain.heightAt(a.x, a.z);
    const rest = a.gy + S.r * 0.85;
    let onGround = false;
    if (a.cy < rest) {
      a.cy = rest; onGround = true;
      if (a.vy < 0) a.vy = -a.vy * 0.25;
      const f = Math.exp(-4 * dt);
      a.vx *= f; a.vz *= f;
      a.wx *= Math.exp(-3 * dt); a.wy *= Math.exp(-3 * dt); a.wz *= Math.exp(-3 * dt);
    }
    const w = Math.hypot(a.wx, a.wy, a.wz);
    if (w > 1e-4) { _q.setFromAxisAngle(_ax.set(a.wx / w, a.wy / w, a.wz / w), w * dt); a.q.premultiply(_q); }
    this._sync(a);
    if (onGround && Math.hypot(a.vx, a.vz) < 0.4 && Math.abs(a.vy) < 0.6) {
      a.state = 'down';
      a.timer = this.rng.range(0.8, 1.8);
      a.vx = a.vy = a.vz = a.wx = a.wy = a.wz = 0;
    }
  }

  _wander(a, dt, threat) {
    const S = a.S;
    if (threat && threat.speed > 3 && (a.state === 'graze' || a.state === 'walk')) {
      const d = Math.hypot(a.x - threat.x, a.z - threat.z);
      if (d < S.scare) {
        if (S.chase) {
          // the dog: after it!
          a.state = 'chase'; a.timer = this.rng.range(7, 11); a.speed = S.run;
          this.props._event('dogChase', { kind: 'dog', id: 'chase' + a.collider.id, name: S.name, x: a.x, y: a.cy, z: a.z,
            award: { key: 'dogChase', pts: 50, hit: 'The dog is after it!', line: 'Dog chases', group: 'animal' } });
        } else {
          this._flee(a, threat.x, threat.z);
          if (S.fly) { a.timer = this.rng.range(5, 8); a.climb = this.rng.range(5, 11); this.props.fx('feathers', a.x, a.cy, a.z, 3, S.feathers, S.r, 0, 0); }
        }
      }
    }
    a.timer -= dt;
    if (a.state === 'chase') {
      if (threat && a.timer > 0) a.heading = Math.atan2(-(threat.z - a.z), threat.x - a.x);
      else { a.state = 'walk'; a.timer = 2; a.speed = S.walk; }
    } else if (a.timer <= 0) {
      if (a.state === 'graze') { a.state = 'walk'; a.timer = this.rng.range(1.5, 5); a.heading = a.yaw + this.rng.range(-1.2, 1.2); a.speed = S.walk * this.rng.range(0.7, 1.3); }
      else { a.state = 'graze'; a.timer = this.rng.range(3, 9); a.speed = 0; }
    }
    // birds that fly: up and away while fleeing, back down before the end of it
    if (S.fly) {
      const want = a.state === 'flee' && a.timer > 1.2 ? (a.climb || 6) : 0;
      if (a.lift !== want) { a.lift += clamp(want - a.lift, -5 * dt, 4 * dt); a.dirty = true; if (a.state === 'graze' || a.lift > 0) { a.cy = a.gy + S.standH + a.lift; this._sync(a); } }
    }
    if (a.state === 'graze') return;
    if (a.state === 'flee') a.speed = S.run * (S.fly && a.lift > 1 ? 3 : 1) * clamp(a.timer / 1.5, 0.25, 1);
    // turn toward heading
    let dh = a.heading - a.yaw;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.yaw += clamp(dh, -3 * dt, 3 * dt);
    const fx = Math.cos(a.yaw), fz = -Math.sin(a.yaw);
    const nx = a.x + fx * a.speed * dt, nz = a.z + fz * a.speed * dt;
    if (a.lift > 1 ? !this.props._inBuilding(nx, nz, 0) : (a.state === 'chase' ? this.props._animalOk(nx, nz, true) : this._canStand(a, nx, nz))) { a.x = nx; a.z = nz; }
    else { a.heading = a.yaw + Math.PI * this.rng.range(0.6, 1.4); }
    a.gy = this.terrain.heightAt(a.x, a.z);
    a.cy = Math.max(a.gy, this.props.waterLevel || 0) + S.standH + a.lift;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
  }

  _write(a) {
    a.dirty = false;
    if (!a.mesh) return;
    if (a.dead) { a.mesh.setMatrixAt(a.inst, _m.makeScale(0, 0, 0)); return; }
    // T(center) · R(q) · T(0, -standH, 0)
    _v.set(a.x, a.cy, a.z);
    _m.compose(_v, a.q, _s);
    _m2.makeTranslation(0, -a.S.standH, 0);
    _m.multiply(_m2);
    a.mesh.setMatrixAt(a.inst, _m);
  }

  reset() {
    for (const a of this.list) {
      a.x = a.x0; a.z = a.z0; a.yaw = a.heading = a.yaw0;
      a.state = 'graze'; a.timer = this.rng.range(0, 6); a.speed = 0;
      a.vx = a.vy = a.vz = a.wx = a.wy = a.wz = 0; a.Jx = a.Jy = a.Jz = 0; a.cool = 0; a.hitCount = 0;
      a.Jacc = 0; a.hitSpeed = 0; a.jAge = 9; a.lift = 0; a.roastT = 0;
      if (a.dead) { a.dead = false; a.collider.broken = false; }
      if (a.roast) { a.roast = false; if (a.mesh) { a.mesh.setColorAt(a.inst, _col.setHex(a.tint)); if (a.mesh.instanceColor) a.mesh.instanceColor.needsUpdate = true; } }
      this._stand(a);
      this._write(a);
    }
    for (const m of this.meshes || []) m.instanceMatrix.needsUpdate = true;
  }
}

const _col = new THREE.Color();
function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
