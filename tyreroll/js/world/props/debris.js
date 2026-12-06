// Bits that fly off things when they are hit: planks, glass, pumpkin, apples, feathers, chops. One pooled InstancedMesh
// of small boxes; each piece is thrown, tumbles and bounces on the ground. A piece that comes to rest on the ground stays
// there for the rest of the run (things stay wrecked) and is not worked on again; one still in the air when its time is
// up shrinks away. clear() (a new throw) takes them all away; past MAX_DEBRIS the oldest make way for new ones.
//
//   debris.spawn(n, x, y, z, vx, vy, vz, spread, colors, size, life)   colors: a hex colour or an array to pick from
//   debris.update(dt)   debris.clear()   debris.mesh   debris.live (pieces moving)   debris.resting (pieces lying still)
import { THREE, GeoBuilder, materials } from './util.js';

export const MAX_DEBRIS = 480;
const MAX = MAX_DEBRIS, G = 9.81, REST_SPEED2 = 0.04;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
const _c = new THREE.Color();

export class Debris {
  constructor(props) {
    this.terrain = props.terrain;
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3); this.ax = new Float32Array(MAX * 3);
    this.ang = new Float32Array(MAX); this.rate = new Float32Array(MAX);
    this.life = new Float32Array(MAX); this.size = new Float32Array(MAX * 3);
    this.rest = new Uint8Array(MAX);
    this.next = 0; this.live = 0; this.resting = 0;
    const g = new GeoBuilder().add(new THREE.BoxGeometry(1, 1, 1), null, 0xffffff).build();
    this.mesh = new THREE.InstancedMesh(g, materials().lambert, MAX);
    this.mesh.name = 'debris';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, _m); this.mesh.setColorAt(i, _c.setHex(0xffffff)); }
    this.mesh.visible = false;
  }

  spawn(n, x, y, z, vx = 0, vy = 0, vz = 0, spread = 3, colors = 0x8a7356, size = 0.15, life = 3) {
    const list = Array.isArray(colors) ? colors : null;
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % MAX;
      const j = i * 3;
      if (this.rest[i]) { this.rest[i] = 0; this.resting--; }       // (the oldest piece on the ground makes way)
      if (!(this.life[i] > 0)) this.live++;
      this.p[j] = x + (Math.random() - 0.5) * size * 3; this.p[j + 1] = y + Math.random() * size * 3; this.p[j + 2] = z + (Math.random() - 0.5) * size * 3;
      this.v[j] = vx + (Math.random() - 0.5) * spread; this.v[j + 1] = vy + Math.random() * spread * 0.9; this.v[j + 2] = vz + (Math.random() - 0.5) * spread;
      _ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.ax[j] = _ax.x; this.ax[j + 1] = _ax.y; this.ax[j + 2] = _ax.z;
      this.ang[i] = Math.random() * 6; this.rate[i] = (Math.random() - 0.5) * 24;
      this.life[i] = life * (0.7 + Math.random() * 0.6);
      const s = size * (0.6 + Math.random() * 0.8);
      this.size[j] = s * (0.5 + Math.random()); this.size[j + 1] = s * (0.3 + Math.random() * 0.7); this.size[j + 2] = s * (0.5 + Math.random());
      const hex = list ? list[(Math.random() * list.length) | 0] : colors;
      this.mesh.setColorAt(i, _c.setHex(hex).multiplyScalar(0.85 + Math.random() * 0.3));
    }
    if (n > 0) { this.mesh.visible = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  }

  update(dt) {
    if (!this.live) return;
    const T = this.terrain;
    let live = 0;
    for (let i = 0; i < MAX; i++) {
      if (!(this.life[i] > 0)) continue;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); continue; }
      live++;
      this.v[j + 1] -= G * dt;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const gy = T.heightAt(this.p[j], this.p[j + 2]) + this.size[j + 1] * 0.5;
      if (this.p[j + 1] < gy) {
        this.p[j + 1] = gy;
        this.v[j + 1] = this.v[j + 1] < -1.2 ? -this.v[j + 1] * 0.3 : 0;
        const f = Math.exp(-7 * dt);
        this.v[j] *= f; this.v[j + 2] *= f; this.rate[i] *= f;
      }
      this.ang[i] += this.rate[i] * dt;
      // on the ground and (nearly) still: it stays where it lies, at the size it is now, from now on. (A bit that has
      // already shrunk past half, or is still sliding when its time runs out, shrinks away as before.)
      const k = Math.min(1, this.life[i] / 0.4);
      if (k >= 0.5 && this.p[j + 1] <= gy && this.v[j] * this.v[j] + this.v[j + 1] * this.v[j + 1] + this.v[j + 2] * this.v[j + 2] < REST_SPEED2) {
        live--; this.life[i] = 0; this.rest[i] = 1; this.resting++;
        _q.setFromAxisAngle(_ax.set(this.ax[j], this.ax[j + 1], this.ax[j + 2]), this.ang[i]);
        _m.compose(_p.set(this.p[j], this.p[j + 1], this.p[j + 2]), _q, _s.set(this.size[j] * k, this.size[j + 1] * k, this.size[j + 2] * k));
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      _q.setFromAxisAngle(_ax.set(this.ax[j], this.ax[j + 1], this.ax[j + 2]), this.ang[i]);
      _m.compose(_p.set(this.p[j], this.p[j + 1], this.p[j + 2]), _q, _s.set(this.size[j] * k, this.size[j + 1] * k, this.size[j + 2] * k));
      this.mesh.setMatrixAt(i, _m);
    }
    this.live = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!live && !this.resting) this.mesh.visible = false;
  }

  clear() {
    if (!this.live && !this.resting) return;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) { this.life[i] = 0; this.rest[i] = 0; this.mesh.setMatrixAt(i, _m); }
    this.live = 0; this.resting = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = false;
  }
}
