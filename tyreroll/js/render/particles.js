// One pooled Points system for dust, grass clippings, mud and spray. Fixed size, no per-frame allocation.
import * as THREE from '../../vendor/three.module.min.js';


export class Particles {
  constructor(scene, max = 600, size = 0.35) {
    const MAX = this.max = max;
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const c = cv.getContext('2d');
    const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
    this.mat = new THREE.PointsMaterial({ size, vertexColors: true, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    for (let i = 0; i < MAX; i++) this.pos[i * 3 + 1] = -9999;
    scene.add(this.points);
    this._c = new THREE.Color();
  }

  /** Emit n particles at (x,y,z) with velocity around (vx,vy,vz) ± spread. */
  emit(n, x, y, z, vx, vy, vz, spread, color, life = 1.2, gravity = 1, drag = 1.5) {
    this._c.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const j = i * 3;
      this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
      this.vel[j] = vx + (Math.random() - 0.5) * spread;
      this.vel[j + 1] = vy + Math.random() * spread * 0.8;
      this.vel[j + 2] = vz + (Math.random() - 0.5) * spread;
      const shade = 0.8 + Math.random() * 0.35;
      this.col[j] = this._c.r * shade; this.col[j + 1] = this._c.g * shade; this.col[j + 2] = this._c.b * shade;
      this.life[i] = life * (0.6 + Math.random() * 0.6);
      this.grav[i] = gravity; this.drag[i] = drag;
    }
  }

  update(dt) {
    let any = false;
    const MAX = this.max;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      const j = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[j + 1] = -9999; continue; }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[j] *= d; this.vel[j + 2] *= d; this.vel[j + 1] = this.vel[j + 1] * d - 9.81 * this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
    }
    if (any || this._wasAny) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
    this._wasAny = any;
  }

  clear() { this.life.fill(0); for (let i = 0; i < this.max; i++) this.pos[i * 3 + 1] = -9999; this._wasAny = true; }
}
