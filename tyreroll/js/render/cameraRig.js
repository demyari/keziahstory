// Camera modes: aim (stand behind the tyre at the top), hilltop POV (stay at the top, track and zoom
// like a spotter with binoculars), chase (follow behind), and drone (high side view).
import * as THREE from '../../vendor/three.module.min.js';

export const CAMERA_MODES = ['hilltop', 'chase', 'drone'];
export const CAMERA_LABELS = { hilltop: 'Hilltop POV', chase: 'Chase cam', drone: 'Drone' };

export class CameraRig {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.mode = 'hilltop';
    this.eye = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.lookSmooth = new THREE.Vector3();
    this.posSmooth = new THREE.Vector3();
    this.baseFov = 60;
    this.fov = 60;
    this._v = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this.shake = 0;
  }

  /** Stand behind the launch point, looking down the hill along heading (0 = toward -Z). */
  setAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0) {
    this.turnAim(site, heading, wheelRadius, holdHeight, extraBack);
    this.hilltopEye = this.eye.clone();
    this.posSmooth.copy(this.eye);
    this.lookSmooth.copy(this.look);
    this.fov = this.baseFov;
    this.apply(0, true);
  }

  /** Where the aim camera should be for a heading (the camera eases there in aim()). */
  turnAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0) {
    // Over-the-shoulder: behind and above the thrower, so the held tyre and the hill below are both in view.
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    const p = site.position;
    const back = 2.6 + wheelRadius * 3.2 + extraBack;
    const ex = p.x - fx * back, ez = p.z - fz * back;
    const ground = this.terrain.heightAt(ex, ez);
    // (high enough to see over the front of the launch platform to the hill below)
    this.eye.set(ex, Math.max(ground + 1.2, p.y + Math.max(1.75, holdHeight + 0.75 + wheelRadius * 0.9) + 1.3), ez);
    // look past the tyre, down the hill
    const ahead = 14 + wheelRadius * 8;
    const ay = this.terrain.heightAt(p.x + fx * ahead, p.z + fz * ahead);
    // (not all the way down the launch ramp: the held tyre should sit in the lower half of the screen, under the hints)
    this.look.set(p.x + fx * ahead, p.y - (p.y - Math.min(ay, p.y)) * 0.5 + holdHeight * 0.4, p.z + fz * ahead);
  }

  /** Aim state, each frame: ease toward the pose set by turnAim. */
  aim(dt) {
    const k = Math.min(1, dt * 9);
    this.posSmooth.lerp(this.eye, k);
    this.lookSmooth.lerp(this.look, k);
    this.apply(dt);
  }

  cycle() {
    const i = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }

  follow(dt, body, radius) {
    const p = body.position, v = body.velocity;
    const t = this.terrain;
    if (this.mode === 'hilltop') {
      // Stay at the top (step back up the slope a little as it gets far away so the hill doesn't hide it).
      this.posSmooth.lerp(this.hilltopEye, Math.min(1, dt * 3));      // (walks to the front of the platform after the throw)
      this.look.copy(p);
      const dist = this.hilltopEye.distanceTo(p);
      // binocular zoom: keep the tyre about 6–7% of the view height once it's away from the top
      const frac = 0.065;
      const want = THREE.MathUtils.radToDeg(2 * Math.atan(radius / (frac * Math.max(dist, 1))));
      const target = THREE.MathUtils.clamp(want, 6, this.baseFov);
      this.fov += (target - this.fov) * Math.min(1, dt * 1.5);
      this.lookSmooth.lerp(this.look, Math.min(1, dt * 8));
    } else if (this.mode === 'chase') {
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.5) this._d.set(v.x / sp, 0, v.z / sp); else if (this._d.lengthSq() < 0.5) this._d.set(0, 0, -1);
      const back = 2.6 + radius * 5;
      this._v.set(p.x - this._d.x * back, 0, p.z - this._d.z * back);
      const gh = t.heightAt(this._v.x, this._v.z);
      this._v.y = Math.max(gh + 0.9, p.y + 0.7 + radius * 1.6);
      this.posSmooth.lerp(this._v, Math.min(1, dt * 5));
      // never let a fast tyre run away from the camera
      const dx = this.posSmooth.x - p.x, dz = this.posSmooth.z - p.z, dh = Math.hypot(dx, dz), maxD = back * 1.5;
      if (dh > maxD) { this.posSmooth.x = p.x + dx / dh * maxD; this.posSmooth.z = p.z + dz / dh * maxD; }
      if (this.posSmooth.y > p.y + 3 + radius * 3) this.posSmooth.y = p.y + 3 + radius * 3;
      const gNow = t.heightAt(this.posSmooth.x, this.posSmooth.z);
      if (this.posSmooth.y < gNow + 0.8) this.posSmooth.y = gNow + 0.8;
      this.look.set(p.x + this._d.x * 4, p.y + radius * 0.5, p.z + this._d.z * 4);
      this.lookSmooth.lerp(this.look, Math.min(1, dt * 6));
      this.fov += (48 + Math.min(18, sp * 0.5) - this.fov) * Math.min(1, dt * 2);
    } else {
      // drone: high, off to the side of the direction of travel
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.5) this._d.set(v.x / sp, 0, v.z / sp); else if (this._d.lengthSq() < 0.5) this._d.set(0, 0, -1);
      const side = 18 + radius * 10;
      this._v.set(p.x - this._d.z * side - this._d.x * 6, 0, p.z + this._d.x * side - this._d.z * 6);
      this._v.y = Math.max(t.heightAt(this._v.x, this._v.z) + 6, p.y + 10 + radius * 4);
      this.posSmooth.lerp(this._v, Math.min(1, dt * 1.8));
      this.look.copy(p);
      this.lookSmooth.lerp(this.look, Math.min(1, dt * 6));
      this.fov += (this.baseFov - this.fov) * Math.min(1, dt * 2);
    }
    this.apply(dt);
  }

  apply(dt, snap = false) {
    const c = this.camera;
    c.position.copy(snap ? this.eye : this.posSmooth);
    if (this.shake > 0.001) {
      const s = this.shake * 0.15;
      c.position.x += (Math.random() - 0.5) * s; c.position.y += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-dt * 6);
    }
    c.lookAt(snap ? this.look : this.lookSmooth);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }

  /** Free orbit for the garage preview is handled elsewhere; this is for the menu backdrop. */
  idle(dt, t, center) {
    const a = t * 0.04;
    this.camera.position.set(center.x + Math.sin(a) * 60, center.y + 25, center.z + Math.cos(a) * 60);
    this.camera.lookAt(center.x, center.y - 20, center.z - 80);
    if (this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
  }
}
