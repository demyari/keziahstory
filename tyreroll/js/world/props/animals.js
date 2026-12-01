// Romney / Perendale sheep and Angus / Hereford cattle. Each animal is a finite-mass sphere collider.
// Hit → impulse/mass gives Δv; a big Δv bowls it (ballistic tumble, lie stunned, get up), then it
// flees. Otherwise animals graze and amble inside their paddock (cheap: a few flops per animal).
import { THREE, GeoBuilder, materials, instanced, mat, pointInPoly, clamp } from './util.js';

const SPEC = {
  sheep: { mass: 60, r: 0.48, standH: 0.62, run: 4.5, walk: 0.35, scare: 14, tumbleDv: 0.8, mat: { mu: 0.7, restitution: 0.12, stiffness: 5.0e4, damping: 1.5e3 } },
  cow: { mass: 550, r: 0.85, standH: 1.0, run: 3.5, walk: 0.3, scare: 9, tumbleDv: 0.9, mat: { mu: 0.6, restitution: 0.1, stiffness: 1.5e5, damping: 6.0e3 } },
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

export class AnimalSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.list = [];
  }

  // region: { poly } or { x, z, r }
  add(kind, x, z, yaw, region, breed) {
    const S = SPEC[kind];
    const a = {
      kind, breed, S, region, x, z, yaw, x0: x, z0: z, yaw0: yaw,
      state: 'graze', timer: this.rng.range(0, 6), speed: 0, heading: yaw,
      cy: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, q: new THREE.Quaternion(),
      Jx: 0, Jy: 0, Jz: 0, hitX: 0, hitZ: 0, cool: 0, dirty: true, hitCount: 0,
    };
    a.collider = this.props.addCollider({
      type: 'sphere', cx: x, cy: 0, cz: z, r: S.r, mass: S.mass,
      material: { ...S.mat }, stiffness: S.mat.stiffness, damping: S.mat.damping,
      kind, name: kind === 'sheep' ? `${breed} sheep` : `${breed} ${breed === 'Angus' ? 'steer' : 'cow'}`,
      broken: false, onContact: animalOnContact, _sys: this, _a: a,
    }, true);
    this._stand(a);
    this.list.push(a);
    return a;
  }

  _stand(a) {
    const gy = this.terrain.heightAt(a.x, a.z);
    a.gy = gy;
    a.cy = gy + a.S.standH;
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
    const sheep = this.list.filter(a => a.kind === 'sheep');
    const angus = this.list.filter(a => a.kind === 'cow' && a.breed === 'Angus');
    const here = this.list.filter(a => a.kind === 'cow' && a.breed !== 'Angus');
    const col = new THREE.Color();
    const mk = (geo, arr, name, tint) => {
      if (!arr.length) return null;
      const m = instanced(geo, M.lambert, arr.length, name);
      arr.forEach((a, i) => { a.mesh = m; a.inst = i; m.setColorAt(i, col.setHex(tint(a))); });
      this.group.add(m);
      return m;
    };
    this.meshes = [
      mk(sheepGeo(), sheep, 'sheep', a => (a.black ? 0x3a3532 : this._tint(0.88, 1.0))),
      mk(cowGeo(false), angus, 'cattleAngus', () => this._tint(0.9, 1.0)),
      mk(cowGeo(true), here, 'cattleHereford', () => this._tint(0.88, 1.0)),
    ].filter(Boolean);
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
    const rng = this.rng;
    for (const a of this.list) {
      const S = a.S;
      if (a.cool > 0) a.cool -= dt;
      if (a.Jx || a.Jy || a.Jz) {
        const dvx = a.Jx / S.mass, dvy = a.Jy / S.mass, dvz = a.Jz / S.mass;
        a.Jx = a.Jy = a.Jz = 0;
        const dvh = Math.hypot(dvx, dvz), dv = Math.hypot(dvx, dvy, dvz);
        if (a.cool <= 0 && dv > 0.15) {
          a.cool = 1.5;
          a.hitCount++;
          this.props._event(a.kind === 'sheep' ? 'sheepHit' : 'cowHit', {
            collider: a.collider, kind: a.kind, name: a.collider.name, speed: dv, impulse: dv * S.mass,
            bowled: dv > S.tumbleDv, x: a.x, y: a.cy, z: a.z,
          });
        }
        if (dv > S.tumbleDv || a.state === 'tumble') {
          if (a.state !== 'tumble') { a.vx = 0; a.vy = 0; a.vz = 0; }
          a.state = 'tumble';
          a.vx += dvx; a.vz += dvz;
          a.vy += Math.max(dvy, 0) + Math.min(4, 0.35 * dvh + 0.6);
          if (dvh > 1e-3) {
            const om = dvh / S.r * 0.6;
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
      if (d < S.scare) this._flee(a, threat.x, threat.z);
    }
    a.timer -= dt;
    if (a.timer <= 0) {
      if (a.state === 'graze') { a.state = 'walk'; a.timer = this.rng.range(1.5, 5); a.heading = a.yaw + this.rng.range(-1.2, 1.2); a.speed = S.walk * this.rng.range(0.7, 1.3); }
      else { a.state = 'graze'; a.timer = this.rng.range(3, 9); a.speed = 0; }
    }
    if (a.state === 'graze') return;
    if (a.state === 'flee') a.speed = S.run * clamp(a.timer / 1.5, 0.25, 1);
    // turn toward heading
    let dh = a.heading - a.yaw;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    a.yaw += clamp(dh, -3 * dt, 3 * dt);
    const fx = Math.cos(a.yaw), fz = -Math.sin(a.yaw);
    const nx = a.x + fx * a.speed * dt, nz = a.z + fz * a.speed * dt;
    if (this._canStand(a, nx, nz)) { a.x = nx; a.z = nz; }
    else { a.heading = a.yaw + Math.PI * this.rng.range(0.6, 1.4); }
    a.gy = this.terrain.heightAt(a.x, a.z);
    a.cy = a.gy + S.standH;
    a.q.setFromAxisAngle(_up, a.yaw);
    this._sync(a);
  }

  _write(a) {
    a.dirty = false;
    if (!a.mesh) return;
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
      this._stand(a);
      this._write(a);
    }
    for (const m of this.meshes || []) m.instanceMatrix.needsUpdate = true;
  }
}
