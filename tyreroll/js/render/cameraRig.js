// Camera modes: aim (stand behind the tyre at the top), hilltop POV (stay at the top, track and zoom
// like a spotter with binoculars), chase (follow behind), and drone (high side view).
import * as THREE from '../../vendor/three.module.min.js';

export const CAMERA_MODES = ['hilltop', 'chase', 'drone'];
export const CAMERA_LABELS = { hilltop: 'Hilltop POV', chase: 'Chase cam', drone: 'Drone' };

// How fast each part of the camera closes on where it wants to be, per second (the gap shrinks by exp(-rate * dt)).
// The numbers are the ones that give, at 60 frames a second, exactly what the game did before it was made
// independent of frame rate: -60 * ln(1 - k / 60) for the old "k * dt" factors.
const RATE = {
  aim: 9.75,
  hilltopPos: 3.08, hilltopLook: 8.59, hilltopFov: 1.52,
  chasePos: 5.22, chaseLook: 6.32, chaseFov: 2.03,
  dronePos: 1.83, droneLook: 6.32, droneFov: 2.03,
};

/**
 * Shake. Each hit adds "trauma" (0 to 1); trauma drains at `decay` a second of real time; the shake is trauma
 * squared, so light hits barely move the view and heavy ones punch. It turns the camera only, as a smooth sway
 * (summed sines, no randomness), sized as a share of what is in view so that it reads the same zoomed in or out.
 */
export const SHAKE = {
  decay: 1.2,          // trauma lost per real second
  view: 0.035,         // biggest swing up/down and left/right, as a share of the vertical field of view
  roll: 0.04,          // biggest roll, radians
  perShake: 0.8,       // trauma for one unit of the game's older addShake() scale (0.2 small, 0.5 medium, 1+ large)
};

/**
 * One step of x' = rate * (target - x), exactly, for a target that moved in a straight line from `from` to `to`
 * during the step. Following a moving thing this way leaves the same gap whatever the frame time, and the gap does
 * not flutter when frame times are uneven; a plain "move a share of the way" does neither.
 */
function ease(x, from, to, rate, dt) {
  const a = rate * dt;
  if (!(a > 1e-9)) return x;
  const e = Math.exp(-a);
  return to + (x - from) * e - (to - from) * (1 - e) / a;
}
function easeVec(v, from, to, rate, dt) {
  v.x = ease(v.x, from.x, to.x, rate, dt); v.y = ease(v.y, from.y, to.y, rate, dt); v.z = ease(v.z, from.z, to.z, rate, dt);
  from.copy(to);
}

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
    // where the position and the look point were heading last frame (see ease), and which mode that was for
    this._wasPos = new THREE.Vector3();
    this._wasLook = new THREE.Vector3();
    this._wasFov = 60;
    this._wasMode = '';
    this.hilltopEye = new THREE.Vector3();
    this.trauma = 0;
    this.shakeScale = 1;        // the player's setting, 0 to 1
    this._shakeT = 0;
  }

  /** Stand behind the launch point, looking down the hill along heading (0 = toward -Z). */
  setAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0) {
    this.turnAim(site, heading, wheelRadius, holdHeight, extraBack);
    this.hilltopEye.copy(this.eye);
    this.posSmooth.copy(this.eye);
    this.lookSmooth.copy(this.look);
    this._wasMode = '';
    this.fov = this.baseFov;
    this.trauma = 0;
    this._pose();
  }

  /** Where the aim camera should be for a heading (the camera eases there in aim()). */
  turnAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0) {
    // Behind and well above the thrower: the held tyre at the bottom of the picture, and the hill below laid out
    // beyond it, so that the band showing where the tyre will go can be read on the ground.
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    const p = site.position;
    const back = 5.4 + wheelRadius * 3.6 + extraBack;
    const ex = p.x - fx * back, ez = p.z - fz * back;
    const ground = this.terrain.heightAt(ex, ez);
    this.eye.set(ex, Math.max(ground + 1.5, p.y + Math.max(6.6, holdHeight + 5.2 + wheelRadius * 1.6) + 1.3), ez);
    // look down the hill, a good way past the tyre
    const ahead = 40 + wheelRadius * 8;
    const ay = this.terrain.heightAt(p.x + fx * ahead, p.z + fz * ahead);
    this.look.set(p.x + fx * ahead, Math.min(ay, p.y) + 1.5, p.z + fz * ahead);
  }

  /** Aim state, each frame: ease toward the pose set by turnAim. */
  aim(dt, realDt = dt) {
    if (this._wasMode !== 'aim') { this._wasMode = 'aim'; this._wasPos.copy(this.eye); this._wasLook.copy(this.look); }
    easeVec(this.posSmooth, this._wasPos, this.eye, RATE.aim, dt);
    easeVec(this.lookSmooth, this._wasLook, this.look, RATE.aim, dt);
    this.apply(realDt);
  }

  cycle() {
    const i = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
    return this.mode;
  }

  /** A hit: 0.1 to 0.2 is small, 0.3 to 0.5 medium, 0.7 to 1 large. Hits add up, to a ceiling of 1. */
  addTrauma(amount) {
    if (!(amount > 0)) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** The same, on the scale the game's events were first written in (0.2 small, 0.5 medium, 1 and over large). */
  addShake(a) { this.addTrauma(a * SHAKE.perShake); }

  /** After a teleport: cut to where the camera would settle, with nothing left to ease out. */
  snap(body, radius) { this.follow(0, body, radius, 0, true); }

  /**
   * Follow the tyre. dt is game time (it may be slowed); realDt is wall-clock time, which is what shake fades in.
   * Reads body.position and body.velocity and writes nothing to the body.
   */
  follow(dt, body, radius, realDt = dt, cut = false) {
    const p = body.position, v = body.velocity;
    const t = this.terrain;
    const mode = this.mode === 'hilltop' || this.mode === 'chase' ? this.mode : 'drone';
    const fresh = cut || this._wasMode !== mode;       // (nothing to ease from: a cut, or the mode has just changed)
    this._wasMode = mode;
    if (mode === 'hilltop') {
      // Stay at the top (step back up the slope a little as it gets far away so the hill doesn't hide it).
      this._v.copy(this.hilltopEye);                                  // (walks to the front of the platform after the throw)
      if (fresh) this._wasPos.copy(this._v);
      if (cut) this.posSmooth.copy(this._v); else easeVec(this.posSmooth, this._wasPos, this._v, RATE.hilltopPos, dt);
      this.look.copy(p);
      const dist = this.hilltopEye.distanceTo(p);
      // binocular zoom: keep the tyre about 6–7% of the view height once it's away from the top
      const frac = 0.065;
      const want = THREE.MathUtils.radToDeg(2 * Math.atan(radius / (frac * Math.max(dist, 1))));
      const target = THREE.MathUtils.clamp(want, 6, this.baseFov);
      if (fresh) this._wasFov = target;
      this.fov = cut ? target : ease(this.fov, this._wasFov, target, RATE.hilltopFov, dt);
      this._wasFov = target;
      if (fresh) this._wasLook.copy(this.look);
      if (cut) this.lookSmooth.copy(this.look); else easeVec(this.lookSmooth, this._wasLook, this.look, RATE.hilltopLook, dt);
    } else if (mode === 'chase') {
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.5) this._d.set(v.x / sp, 0, v.z / sp); else if (this._d.lengthSq() < 0.5) this._d.set(0, 0, -1);
      const back = 2.6 + radius * 5;
      this._v.set(p.x - this._d.x * back, 0, p.z - this._d.z * back);
      const gh = t.heightAt(this._v.x, this._v.z);
      this._v.y = Math.max(gh + 0.9, p.y + 0.7 + radius * 1.6);
      if (fresh) this._wasPos.copy(this._v);
      if (cut) this.posSmooth.copy(this._v); else easeVec(this.posSmooth, this._wasPos, this._v, RATE.chasePos, dt);
      // never let a fast tyre run away from the camera
      const dx = this.posSmooth.x - p.x, dz = this.posSmooth.z - p.z, dh = Math.hypot(dx, dz), maxD = back * 1.5;
      if (dh > maxD) { this.posSmooth.x = p.x + dx / dh * maxD; this.posSmooth.z = p.z + dz / dh * maxD; }
      if (this.posSmooth.y > p.y + 3 + radius * 3) this.posSmooth.y = p.y + 3 + radius * 3;
      const gNow = t.heightAt(this.posSmooth.x, this.posSmooth.z);
      if (this.posSmooth.y < gNow + 0.8) this.posSmooth.y = gNow + 0.8;
      this.look.set(p.x + this._d.x * 4, p.y + radius * 0.5, p.z + this._d.z * 4);
      if (fresh) this._wasLook.copy(this.look);
      if (cut) this.lookSmooth.copy(this.look); else easeVec(this.lookSmooth, this._wasLook, this.look, RATE.chaseLook, dt);
      const target = 48 + Math.min(18, sp * 0.5);
      if (fresh) this._wasFov = target;
      this.fov = cut ? target : ease(this.fov, this._wasFov, target, RATE.chaseFov, dt);
      this._wasFov = target;
    } else {
      // drone: high, off to the side of the direction of travel
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0.5) this._d.set(v.x / sp, 0, v.z / sp); else if (this._d.lengthSq() < 0.5) this._d.set(0, 0, -1);
      const side = 18 + radius * 10;
      this._v.set(p.x - this._d.z * side - this._d.x * 6, 0, p.z + this._d.x * side - this._d.z * 6);
      this._v.y = Math.max(t.heightAt(this._v.x, this._v.z) + 6, p.y + 10 + radius * 4);
      if (fresh) this._wasPos.copy(this._v);
      if (cut) this.posSmooth.copy(this._v); else easeVec(this.posSmooth, this._wasPos, this._v, RATE.dronePos, dt);
      this.look.copy(p);
      if (fresh) this._wasLook.copy(this.look);
      if (cut) this.lookSmooth.copy(this.look); else easeVec(this.lookSmooth, this._wasLook, this.look, RATE.droneLook, dt);
      this.fov = cut ? this.baseFov : ease(this.fov, this.baseFov, this.baseFov, RATE.droneFov, dt);
    }
    this.apply(realDt);
  }

  /** Put the camera where the follow says, then add the shake on top (the follow never sees the shake). */
  apply(realDt) {
    this._pose();
    this._shake(realDt);
  }

  _shake(realDt) {
    this._drain(realDt);
    const s = this.trauma * this.trauma * this.shakeScale;
    if (!(s > 0)) return;
    const c = this.camera, t = this._shakeT;
    const swing = SHAKE.view * c.fov * (Math.PI / 180) * s;
    c.rotateX(swing * (0.62 * Math.sin(t * 38) + 0.38 * Math.sin(t * 23 + 1.3)));
    c.rotateY(swing * (0.62 * Math.sin(t * 33 + 2.1) + 0.38 * Math.sin(t * 51 + 0.4)));
    c.rotateZ(SHAKE.roll * s * (0.62 * Math.sin(t * 27 + 4.2) + 0.38 * Math.sin(t * 43 + 3.3)));
  }

  _pose() {
    const c = this.camera;
    c.position.copy(this.posSmooth);
    c.lookAt(this.lookSmooth);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }

  _drain(realDt) {
    if (!(this.trauma > 0)) return;
    if (realDt > 0) { this.trauma = Math.max(0, this.trauma - SHAKE.decay * realDt); this._shakeT += realDt; }
  }

  /** Free orbit for the garage preview is handled elsewhere; this is for the menu backdrop. */
  idle(dt, t, center) {
    this._wasMode = '';
    const a = t * 0.04;
    this.camera.position.set(center.x + Math.sin(a) * 60, center.y + 25, center.z + Math.cos(a) * 60);
    this.camera.lookAt(center.x, center.y - 20, center.z - 80);
    if (this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
    this._shake(dt);          // (so that a change to the shake setting can be seen on the title screen)
  }
}
