// Camera modes: aim (stand behind the tyre at the top), hilltop POV (stay at the top, track and zoom
// like a spotter with binoculars), chase (follow behind), and drone (high side view).
import * as THREE from '../../vendor/three.module.min.js';
import { Spring } from './punch.js';

export const CAMERA_MODES = ['hilltop', 'chase', 'drone'];
/** The chase camera's field of view (degrees) at speed sp (m/s): wider as it goes faster, and past 22 m/s a further
 *  push of up to 8 degrees, so real speed is felt. The push scales with the motion setting (0: none). */
export function chaseFov(sp, motion = 1) {
  const s = Number.isFinite(sp) && sp > 0 ? sp : 0, k = Number.isFinite(motion) ? Math.max(0, Math.min(1, motion)) : 1;
  return 48 + Math.min(18, s * 0.5) + Math.min(8, Math.max(0, s - 22) * 0.5) * k;
}

/** Whether the hilltop camera is zoomed in like binoculars: on below 55% of the normal field of view, off again above
 *  70% (the gap keeps it from flickering at the edge). Plain numbers in, so it is tested without three.js. */
export function binocularView(wasOn, mode, fov, baseFov) {
  if (mode !== 'hilltop' || !(fov > 0) || !(baseFov > 0)) return false;
  return fov < baseFov * (wasOn ? 0.7 : 0.55);
}

/**
 * Where the hilltop view watches a throw from: just behind the launch ramp (rampBack m behind the spot), 2.4 m up; or,
 * for a spot that says where (site.spotter { x, z, up }: the Toll Road, whose top is inside a tunnel), there.
 * Writes into out (x, y, z) and returns it.
 */
export function spotterPoint(site, heading, rampBack, heightAt, out) {
  const s = site.spotter;
  if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) { out.x = s.x; out.z = s.z; out.y = heightAt(s.x, s.z) + (s.up > 0 ? s.up : 2.4); return out; }
  const d = rampBack + 0.6;
  out.x = site.position.x - Math.sin(heading) * d; out.z = site.position.z - Math.cos(heading) * d;
  out.y = heightAt(out.x, out.z) + 2.4;
  return out;
}
export const CAMERA_LABELS = { hilltop: 'Hilltop POV', chase: 'Chase cam', drone: 'Drone' };

// How fast each part of the camera closes on where it wants to be, per second (the gap shrinks by exp(-rate * dt)).
// The numbers come from the old "k * dt" factors: -60 * ln(1 - k / 60), which at 60 frames a second closes on a
// still target exactly as the game did before it was made independent of frame rate. Behind a moving tyre the new
// camera sits a little further back than the old one did at 60 fps (about half a frame of the tyre's movement:
// 0.1 m in chase, 0.24 m for the drone, measured), because it now holds the true steady distance at every rate.
/** Winding up (aim view): at a full pull the camera moves this far toward where it looks (m), this far down, and its
 *  view narrows by this share; it eases at RATE.pull. Anticipation for the throw (1.18). */
export const PULL = { dolly: 2.2, drop: 0.45, zoom: 0.07 };
const RATE = {
  aim: 9.75, pull: 9,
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
  full: 1.2,           // the amount passed to addShake() that gives full shake (0.2 is a small hit, 0.5 medium)
};

/**
 * One step of x' = rate * (target - x), exactly, for a target that moved in a straight line from `from` to `to`
 * during the step. Following a moving thing this way leaves the same gap whatever the frame time, and the gap does
 * not flutter when frame times are uneven; a plain "move a share of the way" does neither.
 */
/**
 * Anticipation: the view tips down when the tyre lands hard and widens for a moment on the throw, then springs back
 * (render/punch.js). Like shake, it turns and widens the view only, in real time, sized as a share of what is in view.
 */
export const PUNCH = {
  dip: 0.05,           // the most the view tips down on a landing, as a share of the vertical field of view
  kick: 0.12,          // the most the view widens on the throw, as a share of the field of view
};
/**
 * A phone held upright: the view is tall and thin, so at the same (vertical) field of view the hill either side of the
 * tyre is cut away. Widen the view so that it shows at least as much across as a square screen would, up to
 * PORTRAIT_MAX times the landscape view: the camera seems to step back. aspect = width / height.
 */
export const PORTRAIT_MAX = 1.5;
export function viewFov(fov, aspect) {
  if (!(aspect > 0) || aspect >= 1) return fov;
  const want = 2 * Math.atan(Math.tan(fov * Math.PI / 360) / aspect) * 180 / Math.PI;
  return Math.min(want, fov * PORTRAIT_MAX);
}
const _dipAxis = new THREE.Vector3(1, 0, 0);
const _dipQ = new THREE.Quaternion();
const _pullV = new THREE.Vector3();

function ease(x, from, to, rate, dt) {
  const a = rate * dt;
  if (!(a > 1e-9)) return x;
  const e = Math.exp(-a);
  return to + (x - from) * e - (to - from) * (1 - e) / a;
}
/** The same for a vector, and `from` is left holding `to` for the next frame. (Written out, not three calls to
 *  ease(): the exponential is worked out once, and no number has to be handed from one function to another, which
 *  is where the engine would otherwise make a small throw-away object for each.) */
function easeVec(v, from, to, rate, dt) {
  const a = rate * dt;
  if (a > 1e-9) {
    const e = Math.exp(-a), k = (1 - e) / a;
    v.x = to.x + (v.x - from.x) * e - (to.x - from.x) * k;
    v.y = to.y + (v.y - from.y) * e - (to.y - from.y) * k;
    v.z = to.z + (v.z - from.z) * e - (to.z - from.z) * k;
  }
  from.x = to.x; from.y = to.y; from.z = to.z;
}
const _shakeQ = new THREE.Quaternion();

/**
 * One exact step of a critically damped spring toward `target` (Clean-Slate M1: the shell's camera moves).
 * y(t) = (y0 + (v0 + w*y0) t) e^(-w t): no overshoot, the same path whatever the frame time. Returns the new
 * position and writes the new velocity into vel[i]. With w = SHELL_OMEGA the camera is 97% of the way in 0.55 s.
 */
export const SHELL_OMEGA = 10;
export const SHELL_MOVE_S = 0.55;
export function critStep(x, target, vel, i, w, dt) {
  if (!(dt > 0)) return x;
  const y = x - target, v = vel[i];
  const c = v + w * y, e = Math.exp(-w * dt), yt = (y + c * dt) * e;
  vel[i] = (c - w * (y + c * dt)) * e;
  return target + yt;
}
/**
 * The ready view (1.34): high over the pad, so the tyre, the launch ramp and the yellow path down the hill are all in
 * the picture: 3.6 m above the pad and 4.8 m behind it, looking at a point 12 m down range, 18 to 22 degrees down.
 * Dragging the ramp lifts it another PEEK. Under a ceiling (the Toll Road tunnel) it ducks to DUCK below the
 * underside, never lower than LOW over the ground, and comes in to PULL of the distance.
 */
export const READY = Object.freeze({ up: 3.6, back: 4.8, ahead: 12, pitchMin: 18, pitchMax: 22, peek: 0.45, duck: 0.35, low: 1.15, pull: 0.8 });
/** A bigger tyre pushes the ready view back and up a little. */
export function readyOffsets(R = 0.35, extraBack = 0) {
  const big = Math.max(0, R - 0.35);
  return { back: READY.back + big * 2.6 + extraBack, up: READY.up + big * 1.3 };
}
const TAN_MIN = Math.tan(READY.pitchMin * Math.PI / 180), TAN_MAX = Math.tan(READY.pitchMax * Math.PI / 180);

export class CameraRig {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.peek = false;            // (1.34) the ramp is being dragged: lift the ready view a little
    this.ceilingAt = null;        // (1.34) (x, z) -> the underside of whatever roof is over (x, z), or Infinity
    this.ducked = false;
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
    this._wasBody = null;       // what was being followed last frame (my tyre, or the other player's)
    this._menu = false;         // a menu is up (idle() is being called): see addShake
    this.hilltopEye = new THREE.Vector3();
    this.trauma = 0;
    this.shakeScale = 1;        // the player's setting, 0 to 1
    this.motionScale = 1;       // the motion setting: 0 turns the dip and the kick off
    this.dip = new Spring(16, 0.55, 1);      // 0..1 of PUNCH.dip
    this.kick = new Spring(12, 0.6, 1);      // 0..1 of PUNCH.kick
    this._shakeT = 0;
    this.pull = 0;              // 0..1, eased: how far the aim camera is pulled in for the wind-up (PULL)
    this._pullTo = 0;
    // the shell's views (shed, overlook, the orbit at the end of a run) and the swing back to the pad
    this._sv = [0, 0, 0, 0, 0, 0];
    this.springBack = 0;        // seconds left of springing (not easing) back into the aim view
  }

  /** Spring the camera toward eye, looking at look (both {x,y,z}), critically damped (SHELL_OMEGA). */
  shell(dt, realDt, eye, look, fov = this.baseFov) {
    this._menu = false;
    if (this._wasMode !== 'shell') { this._wasMode = 'shell'; this._wasBody = null; }
    const v = this._sv, w = SHELL_OMEGA;
    const p = this.posSmooth, l = this.lookSmooth;
    p.x = critStep(p.x, eye.x, v, 0, w, realDt); p.y = critStep(p.y, eye.y, v, 1, w, realDt); p.z = critStep(p.z, eye.z, v, 2, w, realDt);
    l.x = critStep(l.x, look.x, v, 3, w, realDt); l.y = critStep(l.y, look.y, v, 4, w, realDt); l.z = critStep(l.z, look.z, v, 5, w, realDt);
    this.fov += (fov - this.fov) * (1 - Math.exp(-w * realDt));
    this.pull = 0; this._pullTo = 0;
    this._pose();
    this._shake(realDt);
  }

  /** Cut the shell view straight to eye, looking at look (the Shed's studio: no spring across 600 m of sky). */
  shellSnap(eye, look) {
    this.posSmooth.copy(eye); this.lookSmooth.copy(look);
    this._sv.fill(0);
    this._wasMode = 'shell';
    this._pose();
  }

  /** Jump the shell spring to where the camera is now (so a spring starts from the picture on screen). */
  shellFromHere() {
    this.posSmooth.copy(this.camera.position);
    this._sv.fill(0);
  }

  /** Aim view: the tyre is being pulled back for a wind-up, 0..1 (0 when it is let go or thrown). */
  windUp(p) { this._pullTo = p > 0 ? Math.min(1, p) : 0; }

  /** Stand behind the launch point, looking down the hill along heading (0 = toward -Z). */
  setAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0, spring = false) {
    this.turnAim(site, heading, wheelRadius, holdHeight, extraBack);
    this.hilltopEye.copy(this.eye);
    if (spring) {
      // (from the picture on screen: the shell's spring carries the camera back to the pad, M1)
      this.posSmooth.copy(this.camera.position);
      this._sv.fill(0);
      this._wasMode = 'shell'; this._wasBody = null;
    } else {
      this.posSmooth.copy(this.eye);
      this.lookSmooth.copy(this.look);
      this._wasMode = ''; this._wasBody = null;
    }
    this._menu = false;
    this.fov = this.baseFov;
    this.trauma = 0;
    this.dip.reset(); this.kick.reset();
    this.pull = 0; this._pullTo = 0;
    this._pose();
  }

  /** Where the aim camera should be for a heading (the camera eases there in aim()). holdHeight: unused since 1.34
   *  (the view is set from the pad, not from where the tyre is held). */
  turnAim(site, heading, wheelRadius, holdHeight = wheelRadius, extraBack = 0) {
    void holdHeight;
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    const p = site.position, T = this.terrain;
    const o = readyOffsets(wheelRadius, extraBack);
    const want = p.y + o.up + (this.peek ? READY.peek : 0);
    // the ceiling over a place: the tunnel's roof (asked of the props), or the spot's own roof height
    const ceil = (x, z) => {
      let c = this.ceilingAt ? this.ceilingAt(x, z) : Infinity;
      if (!(c < Infinity) && site.roof > 0) c = T.heightAt(x, z) + site.roof;
      return c;
    };
    let back = o.back;
    let ex = p.x - fx * back, ez = p.z - fz * back, ground = T.heightAt(ex, ez);
    let y = Math.max(ground + 2.6, want);
    let c = Math.min(ceil(ex, ez), ceil(p.x, p.z));
    this.ducked = y > c - READY.duck;
    if (this.ducked) {
      // under a roof: in closer, and under it (never lower than LOW over the ground)
      back *= READY.pull;
      ex = p.x - fx * back; ez = p.z - fz * back; ground = T.heightAt(ex, ez);
      c = Math.min(ceil(ex, ez), ceil(p.x, p.z));
      y = Math.max(ground + READY.low, Math.min(want, c - READY.duck));
    }
    this.eye.set(ex, y, ez);
    // look 12 m down the yellow path, at the ground there, 18 to 22 degrees down
    const ahead = READY.ahead, lx = p.x + fx * ahead, lz = p.z + fz * ahead, dist = back + ahead;
    const ly = Math.min(y - dist * TAN_MIN, Math.max(y - dist * TAN_MAX, T.heightAt(lx, lz)));
    this.look.set(lx, ly, lz);
  }

  /** Aim state, each frame: ease toward the pose set by turnAim. */
  aim(dt, realDt = dt) {
    this._menu = false;
    if (this._wasMode === 'shell') this.springBack = SHELL_MOVE_S * 1.6;
    if (this.springBack > 0) {
      // back from the shed, the map or a finished run: the same critically damped spring, then the usual easing
      this.springBack -= realDt;
      const v = this._sv, w = SHELL_OMEGA, p = this.posSmooth, l = this.lookSmooth;
      p.x = critStep(p.x, this.eye.x, v, 0, w, realDt); p.y = critStep(p.y, this.eye.y, v, 1, w, realDt); p.z = critStep(p.z, this.eye.z, v, 2, w, realDt);
      l.x = critStep(l.x, this.look.x, v, 3, w, realDt); l.y = critStep(l.y, this.look.y, v, 4, w, realDt); l.z = critStep(l.z, this.look.z, v, 5, w, realDt);
      this.fov += (this.baseFov - this.fov) * (1 - Math.exp(-SHELL_OMEGA * realDt));
      this._wasMode = 'aim'; this._wasPos.copy(this.eye); this._wasLook.copy(this.look);
      this.apply(realDt);
      return;
    }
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

  /**
   * A hit on the scale the game's events are written in: 0.2 small, 0.5 medium, 1.2 and over full. The amount is a
   * share of full shake, and hits add up as shake (two small ones make a medium one). Trauma is the square root of
   * that, so with addTrauma() the same numbers would all but vanish: a 0.2 would turn the view a twentieth of a degree.
   */
  addShake(a) {
    if (!(a > 0) || this._menu) return;      // (the hill carries on behind a menu: what goes off there does not shake it)
    this.trauma = Math.sqrt(Math.min(1, this.trauma * this.trauma + a / SHAKE.full));
  }

  /** The tyre landed: strength 0..1 (1 is a big drop). The view tips down and springs back. */
  land(strength) {
    // (from the hilltop the view is a spotter's, not the tyre's: a landing far down the hill does not tip it)
    if (!(strength > 0) || this._menu || this.mode === 'hilltop') return;
    this.dip.punch(Math.min(1, strength));
  }

  /** The throw: power 0..1. The view widens for a moment, as if the camera were left behind. */
  launchKick(power) {
    if (!(power > 0) || this._menu) return;
    this.kick.punch(Math.min(1, power));
  }

  /** After a teleport: cut to where the camera would settle, with nothing left to ease out. */
  snap(body, radius) { this.follow(0, body, radius, 0, true); }

  /**
   * Follow the tyre. dt is game time (it may be slowed); realDt is wall-clock time, which is what shake fades in.
   * Reads body.position and body.velocity and writes nothing to the body.
   */
  follow(dt, body, radius, realDt = dt, cut = false) {
    this._menu = false;
    const p = body.position, v = body.velocity;
    // (a frame in which the tyre has no position is skipped: one bad number would otherwise stay in the smoothing)
    if (!Number.isFinite(p.x + p.y + p.z)) { this.apply(realDt); return; }
    const t = this.terrain;
    const mode = this.mode === 'hilltop' || this.mode === 'chase' ? this.mode : 'drone';
    // nothing to ease from: a cut, the mode has just changed, or this is a different tyre from last frame's
    const fresh = cut || this._wasMode !== mode || this._wasBody !== body;
    this._wasMode = mode; this._wasBody = body;
    // The chase camera is held within a few metres of the tyre. Easing into it from anywhere else would be cut short
    // by that limit on the first frame, while the aim point and the zoom went on easing: half a cut. So starting to
    // chase (the camera button, the throw, a change of tyre) is a clean cut. The other two cameras glide.
    if (fresh && mode === 'chase') cut = true;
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
      const sp = Math.hypot(v.x, v.z) || 0;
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
      const target = chaseFov(sp, this.motionScale);
      if (fresh) this._wasFov = target;
      this.fov = cut ? target : ease(this.fov, this._wasFov, target, RATE.chaseFov, dt);
      this._wasFov = target;
    } else {
      // drone: high, off to the side of the direction of travel
      const sp = Math.hypot(v.x, v.z) || 0;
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
    this.dip.update(realDt); this.kick.update(realDt);
    // (only in the aim view: once the tyre is thrown, the pull lets go along with whatever camera follows it)
    const to = this._wasMode === 'aim' ? this._pullTo * this.motionScale : 0;
    if (realDt > 0) this.pull += (to - this.pull) * (1 - Math.exp(-RATE.pull * realDt));      // (rule 9)
    if (this.pull < 1e-4 && to === 0) this.pull = 0;
    this._pose();
    this._dip();
    this._shake(realDt);
  }

  _dip() {
    const d = this.dip.x * this.motionScale;
    if (!d) return;
    this.camera.quaternion.multiply(_dipQ.setFromAxisAngle(_dipAxis, -d * PUNCH.dip * this.camera.fov * (Math.PI / 180)));
  }

  _shake(realDt) {
    this._drain(realDt);
    const s = this.trauma * this.trauma * this.shakeScale;
    if (!(s > 0)) return;
    const c = this.camera, t = this._shakeT;
    const swing = SHAKE.view * c.fov * (Math.PI / 180) * s;
    // half the turn about the camera's own x (pitch), then y (yaw), then z (roll) ...
    const hx = 0.5 * swing * (0.62 * Math.sin(t * 38) + 0.38 * Math.sin(t * 23 + 1.3));
    const hy = 0.5 * swing * (0.62 * Math.sin(t * 33 + 2.1) + 0.38 * Math.sin(t * 51 + 0.4));
    const hz = 0.5 * SHAKE.roll * s * (0.62 * Math.sin(t * 27 + 4.2) + 0.38 * Math.sin(t * 43 + 3.3));
    // ... as one quaternion, qx * qy * qz (the same turn as camera.rotateX, rotateY, rotateZ in that order)
    const sx = Math.sin(hx), cx = Math.cos(hx), sy = Math.sin(hy), cy = Math.cos(hy), sz = Math.sin(hz), cz = Math.cos(hz);
    const X = sx * cy, Y = cx * sy, Z = sx * sy, W = cx * cy;
    c.quaternion.multiply(_shakeQ.set(X * cz + Y * sz, Y * cz - X * sz, Z * cz + W * sz, W * cz - Z * sz));
  }

  _pose() {
    const c = this.camera;
    c.position.copy(this.posSmooth);
    const k = this.pull;
    if (k > 0) {
      // toward where it looks, and a little down: leaning in behind the thrower
      _pullV.subVectors(this.lookSmooth, this.posSmooth);
      const l = _pullV.length();
      if (l > 1e-6) c.position.addScaledVector(_pullV, (PULL.dolly * k) / l);
      c.position.y -= PULL.drop * k;
    }
    c.lookAt(this.lookSmooth);
    const f = viewFov(this.fov, c.aspect) * (1 + this.kick.x * this.motionScale * PUNCH.kick) * (1 - PULL.zoom * k);
    if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); }
  }

  _drain(realDt) {
    if (!(this.trauma > 0)) return;
    if (realDt > 0) { this.trauma = Math.max(0, this.trauma - SHAKE.decay * realDt); this._shakeT += realDt; }
  }

  /** Free orbit for the garage preview is handled elsewhere; this is for the menu backdrop. */
  idle(dt, t, center) {
    this._wasMode = ''; this._wasBody = null;
    if (!this._menu) { this._menu = true; this.trauma = 0; this.dip.reset(); this.kick.reset(); }      // (a run's shake is not carried onto the menu)
    const a = t * 0.04;
    this.camera.position.set(center.x + Math.sin(a) * 60, center.y + 25, center.z + Math.cos(a) * 60);
    this.camera.lookAt(center.x, center.y - 20, center.z - 80);
    if (this.camera.fov !== this.baseFov) { this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
    this._shake(dt);          // (so that a change to the shake setting can be seen on the title screen)
  }
}
