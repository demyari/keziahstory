// Loose finite-mass objects a tyre can shove or launch: wrapped silage bales (stood on end),
// letterboxes (classic tin box, old microwave, bar fridge) and the farm quad bike.
// Contact impulses accumulate per frame; update() turns them into Δv = J/m and simulates a cheap
// slide (Coulomb friction) or a ballistic tumble with bounces.
import { THREE, GeoBuilder, materials, instanced, mat } from './util.js';
import { SHAPES } from './stuff.js';

const G = 9.81;
function looseOnContact(info) { this._sys._contact(this, info); }

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3(), _s = new THREE.Vector3();
const _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0);

export const LETTERBOX_TYPES = {
  classic: { name: 'Tin letterbox', mass: 6, hx: 0.22, hy: 0.17, hz: 0.15, color: 0x3f6b45 },
  microwave: { name: 'Old microwave letterbox', mass: 14, hx: 0.25, hy: 0.16, hz: 0.19, color: 0xe6e3da },
  fridge: { name: 'Bar-fridge letterbox', mass: 22, hx: 0.25, hy: 0.42, hz: 0.25, color: 0xf2f0ea },
};

function baleGeo() {
  const g = new GeoBuilder();
  g.add(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 10, 1, false), null, 0xffffff);
  return g.build();
}
// (Phase 5) an arched letterbox, the door to the road (+x), a newspaper tube under it and a red flag on its side,
// all inside the same -1..1 box as the plain box it was (the collider is unchanged)
function letterboxGeo() {
  const g = new GeoBuilder(), shape = (k) => { const s = SHAPES[k](); return s; };
  const arch = shape('archBox');
  g.add(arch, mat(-0.05, 0.22, 0, 0, Math.PI / 2, 0, 1.75, 1.56, 1.9), 0xffffff);              // body: the arch across z, the length along x
  arch.dispose();
  g.add(new THREE.BoxGeometry(0.06, 1.05, 1.3), mat(0.92, 0.12, 0), 0x2a2a2a);                     // door / slot face (+x faces road)
  // newspaper tube under the body, along x, resting on the shelf (y -1): rotated to x before mat scales it, so the
  // length is mat's x (Phase 5 review: it was scaled the other way, a slab standing on end)
  g.add(new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, false).rotateZ(Math.PI / 2), mat(0, -0.74, 0, 0, 0, 0, 1.8, 0.52, 0.52), 0x3a6a9a);
  g.add(new THREE.BoxGeometry(0.06, 0.72, 0.06), mat(-0.45, 0.62, 0.9), 0x2a2a2a);                // the flag's arm
  g.add(new THREE.BoxGeometry(0.36, 0.24, 0.04), mat(-0.3, 0.86, 0.92), 0xc0392b);                // little red flag
  return g.build();
}
// (Phase 5) a bevelled body, rounded fenders over each pair of wheels, a tank and saddle that taper toward the bars,
// and headlamps
function quadGeo() {
  const g = new GeoBuilder(), put = (k, m, c) => { const s = SHAPES[k](); g.add(s, m, c); s.dispose(); };
  put('rbox', mat(0, 0.05, 0, 0, 0, 0, 1.3, 0.35, 0.7), 0xb3261e);
  put('rbar', mat(0.55, 0.2, 0, 0, 0, 0, 0.5, 0.16, 1.12), 0xb3261e);                             // front fender
  put('rbar', mat(-0.6, 0.2, 0, 0, 0, 0, 0.55, 0.16, 1.12), 0xb3261e);                            // rear fender
  put('carCabin', mat(-0.02, 0.33, 0, 0, -Math.PI / 2, 0, 0.42, 0.22, 0.7), 0x222222);         // tank and saddle (the steep end to the bars, +x)
  g.add(new THREE.BoxGeometry(0.05, 0.1, 0.5), mat(0.86, 0.15, 0), 0xf4ecc0);                      // headlamps
  g.add(new THREE.BoxGeometry(0.4, 0.08, 1.05), mat(0.55, 0.32, 0), 0x777777); // front rack
  g.add(new THREE.BoxGeometry(0.45, 0.08, 1.05), mat(-0.6, 0.32, 0), 0x777777); // rear rack
  g.add(new THREE.BoxGeometry(0.06, 0.06, 0.75), mat(0.35, 0.55, 0), 0x1a1a1a); // handlebars
  for (const [x, z] of [[0.55, 0.48], [0.55, -0.48], [-0.55, 0.48], [-0.55, -0.48]]) {
    g.add(new THREE.CylinderGeometry(0.28, 0.28, 0.22, 8, 1, false), mat(x, -0.2, z, Math.PI / 2, 0, 0), 0x1c1c1c);
  }
  return g.build();
}

export class LooseSystem {
  constructor(props) {
    this.props = props;
    this.terrain = props.terrain;
    this.rng = props.rng;
    this.list = [];
  }

  // spec: { kind:'bale'|'letterbox'|'quad', x, z, yaw, y (optional rest centre y), type, wrap }
  add(spec) {
    const { kind } = spec;
    const gy = this.terrain.heightAt(spec.x, spec.z);
    let b;
    if (kind === 'bale') {
      b = { kind, mass: spec.mass || 550, hy: 0.6, r: 0.6, mu: 0.55, color: spec.wrap || 0x111111 };
      b.collider = this.props.addCollider({
        type: 'cylinder', x: spec.x, z: spec.z, y0: gy, y1: gy + 1.2, r: 0.6, mass: b.mass,
        material: { mu: 0.5, restitution: 0.2, stiffness: 1.2e5, damping: 5e3 }, stiffness: 1.2e5, damping: 5e3,
        kind: 'bale', name: spec.wrap === 0x2f5d34 ? 'Green-wrapped silage bale' : 'Black-wrapped silage bale',
        broken: false, onContact: looseOnContact, _sys: this,
      }, true);
    } else if (kind === 'letterbox') {
      const T = LETTERBOX_TYPES[spec.type] || LETTERBOX_TYPES.classic;
      b = { kind, mass: T.mass, hx: T.hx, hy: T.hy, hz: T.hz, mu: 0.6, color: T.color, launched: false };
      b.collider = this.props.addCollider({
        type: 'box', cx: spec.x, cy: 0, cz: spec.z, hx: T.hx, hy: T.hy, hz: T.hz, yaw: spec.yaw || 0, mass: T.mass,
        material: { mu: 0.4, restitution: 0.3, stiffness: 8e4, damping: 1.5e3 }, stiffness: 8e4, damping: 1.5e3,
        kind: 'letterbox', name: T.name, broken: false, onContact: looseOnContact, _sys: this,
      }, true);
    } else {
      b = { kind: 'quad', mass: 300, hx: 0.95, hy: 0.48, hz: 0.6, mu: 0.3, color: 0xffffff };
      b.collider = this.props.addCollider({
        type: 'box', cx: spec.x, cy: 0, cz: spec.z, hx: 0.95, hy: 0.55, hz: 0.6, yaw: spec.yaw || 0, mass: 300,
        material: { mu: 0.5, restitution: 0.3, stiffness: 2e5, damping: 6e3 }, stiffness: 2e5, damping: 6e3,
        kind: 'quad', name: 'Farm quad bike', broken: false, onContact: looseOnContact, _sys: this,
      }, true);
    }
    b.collider._b = b;
    b.x0 = spec.x; b.z0 = spec.z; b.yaw0 = spec.yaw || 0;
    b.y0 = spec.y != null ? spec.y : gy + b.hy;
    b.restLift = 0;
    this._resetBody(b);
    this.list.push(b);
    return b;
  }

  _resetBody(b) {
    b.x = b.x0; b.z = b.z0; b.y = b.y0; b.yaw = b.yaw0;
    b.vx = b.vy = b.vz = 0; b.wx = b.wy = b.wz = 0; b.Jx = b.Jy = b.Jz = 0;
    b.state = 'rest'; b.launched = false; b.supported = b.kind === 'letterbox';
    b.q = b.q || new THREE.Quaternion();
    b.q.setFromAxisAngle(_up, b.yaw);
    this._sync(b);
  }

  build() {
    const M = materials();
    this.group = new THREE.Group();
    this.group.name = 'looseProps';
    const col = new THREE.Color();
    const mk = (geo, kind, name) => {
      const arr = this.list.filter(b => b.kind === kind);
      if (!arr.length) return null;
      const m = instanced(geo, M.lambert, arr.length, name);
      arr.forEach((b, i) => { b.mesh = m; b.inst = i; m.setColorAt(i, col.setHex(b.color)); });
      this.group.add(m);
      return m;
    };
    this.meshes = [mk(baleGeo(), 'bale', 'bales'), mk(letterboxGeo(), 'letterbox', 'letterboxes'), mk(quadGeo(), 'quad', 'quadBike')].filter(Boolean);
    for (const b of this.list) this._write(b);
  }

  _contact(c, info) {
    const b = c._b;
    const J = info.impulse > 0 ? info.impulse : (info.force > 0 ? info.force * (info.dt > 0 ? info.dt : 0.001) : 0);
    if (!J || !info.normal) return;
    b.Jx += info.normal.x * J; b.Jy += info.normal.y * J; b.Jz += info.normal.z * J;
  }

  update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    let any = false;
    for (const b of this.list) {
      if (b.Jx || b.Jy || b.Jz) {
        const dvx = b.Jx / b.mass, dvy = b.Jy / b.mass, dvz = b.Jz / b.mass;
        b.Jx = b.Jy = b.Jz = 0;
        const dvh = Math.hypot(dvx, dvz);
        b.vx += dvx; b.vz += dvz;
        if (b.kind === 'letterbox' && dvh > 0.4) {
          b.vy += Math.max(0, dvy) + Math.min(6, 0.5 * dvh + 1);
          b.wx += this.rng.range(-8, 8); b.wy += this.rng.range(-6, 6); b.wz += this.rng.range(-8, 8);
          b.state = 'fly'; b.supported = false;
          if (!b.launched) {
            b.launched = true;
            this.props._event('letterboxLaunched', { collider: b.collider, kind: 'letterbox', name: b.collider.name, speed: Math.hypot(b.vx, b.vy, b.vz), x: b.x, y: b.y, z: b.z });
          }
        } else if (b.state === 'rest') {
          b.state = 'slide';
          b.wy += (this.rng.next() - 0.5) * dvh * 0.8;
        }
      }
      if (b.state === 'rest') continue;
      any = true;
      if (b.state === 'fly') {
        b.vy -= G * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const w = Math.hypot(b.wx, b.wy, b.wz);
        if (w > 1e-4) { _q.setFromAxisAngle(_ax.set(b.wx / w, b.wy / w, b.wz / w), w * dt); b.q.premultiply(_q); }
        const gy = this.terrain.heightAt(b.x, b.z) + Math.min(b.hx, b.hy, b.hz || b.hy);
        if (b.y < gy) {
          b.y = gy;
          if (b.vy < 0) b.vy = -b.vy * 0.3;
          const f = Math.exp(-5 * dt);
          b.vx *= f; b.vz *= f; b.wx *= f; b.wy *= f; b.wz *= f;
          if (Math.hypot(b.vx, b.vz) < 0.3 && Math.abs(b.vy) < 0.8) { b.state = 'rest'; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
        }
        b.yaw = Math.atan2(2 * (b.q.w * b.q.y + b.q.x * b.q.z), 1 - 2 * (b.q.y * b.q.y + b.q.x * b.q.x));
      } else {
        // slide on the ground with Coulomb friction μ·g
        const sp = Math.hypot(b.vx, b.vz);
        const dec = b.mu * G * dt;
        if (sp <= dec) { b.vx = b.vz = 0; } else { b.vx *= (sp - dec) / sp; b.vz *= (sp - dec) / sp; }
        b.x += b.vx * dt; b.z += b.vz * dt;
        b.wy *= Math.exp(-3 * dt);
        b.yaw += b.wy * dt;
        b.q.setFromAxisAngle(_up, b.yaw);
        if (!b.supported) b.y = this.terrain.heightAt(b.x, b.z) + b.hy + b.restLift;
        if (b.vx === 0 && b.vz === 0 && Math.abs(b.wy) < 0.05) { b.state = 'rest'; b.wy = 0; }
      }
      this._sync(b);
      this._write(b);
    }
    if (any) for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  _sync(b) {
    const c = b.collider;
    if (c.type === 'cylinder') { c.x = b.x; c.z = b.z; c.y0 = b.y - b.hy; c.y1 = b.y + b.hy; }
    else { c.cx = b.x; c.cy = b.y; c.cz = b.z; c.yaw = b.yaw; }
  }

  _write(b) {
    if (!b.mesh) return;
    _v.set(b.x, b.y, b.z);
    if (b.kind === 'letterbox') _s.set(b.hx, b.hy, b.hz); else _s.set(1, 1, 1);
    _m.compose(_v, b.q, _s);
    b.mesh.setMatrixAt(b.inst, _m);
  }

  reset() {
    for (const b of this.list) { this._resetBody(b); this._write(b); }
    for (const m of this.meshes || []) m.instanceMatrix.needsUpdate = true;
  }
}
