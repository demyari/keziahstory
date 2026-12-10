// Tyre Roll: Awhitu — direct-on-tyre touch controls (Clean-Slate M2). No sliders, no XY pads: every number
// js/physics/throw.js needs comes from touching the tyre and the hill.
//
//   Lean       a sideways drag that starts on the tyre (within 1.4 x its radius) cambers it, -38..+38 degrees, with
//              a tick every 5 degrees; the path ribbon follows (onPose).
//   Flick      let go moving up faster than 180 px/s: power 0.18..1 on a forgiving S-curve; a fast snap is 100%
//              (snap: true, for the FOV punch and "Sent it!"). The bend of the last 90 ms turns the wheel's plane
//              (yawOffset) so it curves; a big lean or a sideways flick blends in an off-axis wobble.
//   Sky drag   a drag that starts above the tyre turns the aim, 1 px scaled by the field of view, with momentum.
//   Tap spot   a tap (under 180 ms, under 10 px) on the hill above the tyre (when unlocked) asks for aim-at-a-spot.
//   Slingshot  (a setting) drag down and back from the tyre: distance = power, angle = aim and lean; let go to throw.
// Both ways of throwing hand onThrow the same struct: { power, aimYaw, loft, tilt, yawOffset, spin, style, snap }.
//
//   const rig = new TouchRig(layer, { getTyreScreenBounds, fov, on: { onPose, onThrow, onTap, onLeanTick, onSling, onRunTap, onFirstTouch } })
//   rig.setMode('aim' | 'run' | 'off'); rig.setStance('roll' | 'lob' | 'frisbee'); rig.setSlingshot(bool);
//   rig.setAimLimit(rad); rig.setAim(rad); rig.update(dt) (momentum); rig.params (the pose now)
// The maths below the class is exported plain, for Node tests.

const DEG = Math.PI / 180;
export const RING_MS = 110;            // the pointer samples kept for the release velocity
export const CURVE_MS = 90;            // the end of the stroke that says how it bends
export const FLICK_MIN_VY = 180;       // px/s upward, the least that counts as a flick
export const SNAP_VY = 2400;           // px/s upward: a full-power snap
export const POWER_MIN = 0.18;
export const LEAN_MAX = 38 * DEG;
export const LEAN_TICK = 5 * DEG;
export const LEAN_REACH = 1.4;         // a lean drag starts within this many tyre radii of its centre
export const WOBBLE_LEAN = 28 * DEG;
export const WOBBLE_OFFSET = 0.45;     // lateral flick offset, in tyre radii, past which it wobbles
export const TAP_MS = 180, TAP_PX = 10;
export const AIM_MAX = 35 * DEG;

/** The three stances (the stance chip): the base of the throw the touches then shape. */
export const STANCES = Object.freeze({
  roll: { style: 'roll', loft: 3 * DEG, tilt: 0, yawOffset: 0, spin: 0.8 },
  lob: { style: 'lob', loft: 37 * DEG, tilt: 0, yawOffset: 0, spin: -0.25 },
  frisbee: { style: 'frisbee', loft: 12 * DEG, tilt: 90 * DEG, yawOffset: 0, spin: 0.7 },
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

/** A ring of the last pointer samples (fixed arrays: nothing is allocated per move). */
export class SampleRing {
  constructor(n = 32) { this.n = n; this.x = new Float64Array(n); this.y = new Float64Array(n); this.t = new Float64Array(n); this.len = 0; this.head = 0; }
  clear() { this.len = 0; this.head = 0; }
  push(x, y, t) { const i = this.head; this.x[i] = x; this.y[i] = y; this.t[i] = t; this.head = (i + 1) % this.n; if (this.len < this.n) this.len++; }
  /** k = 0 is the newest sample. */
  at(k, out) { const i = (this.head - 1 - k + this.n * 2) % this.n; out.x = this.x[i]; out.y = this.y[i]; out.t = this.t[i]; return out; }
  /** Velocity (px/s) over the last `ms` of samples (at least two samples); { vx, vy, dt }. */
  velocity(ms = RING_MS, out = { vx: 0, vy: 0, dt: 0 }) {
    out.vx = 0; out.vy = 0; out.dt = 0;
    if (this.len < 2) return out;
    const a = this.at(0, _a);
    let k = 1, b = this.at(1, _b);
    while (k + 1 < this.len && a.t - b.t < ms) { k++; this.at(k, b); }
    const dt = Math.max(8, a.t - b.t);
    out.vx = ((a.x - b.x) / dt) * 1000; out.vy = ((a.y - b.y) / dt) * 1000; out.dt = dt;
    return out;
  }
}
const _a = { x: 0, y: 0, t: 0 }, _b = { x: 0, y: 0, t: 0 }, _c = { x: 0, y: 0, t: 0 };

/**
 * Upward release speed (px/s, negative = up) -> { power, snap }, or null if it is not a flick. A forgiving S-curve:
 * the square root makes light thumbs count, the smoothstep eases into the top; past SNAP_VY it is 100%.
 */
export function flickPower(vy) {
  if (!(vy < -FLICK_MIN_VY)) return null;
  const up = -vy;
  if (up >= SNAP_VY) return { power: 1, snap: true };
  const u = (up - FLICK_MIN_VY) / (SNAP_VY - FLICK_MIN_VY);
  return { power: Math.round((POWER_MIN + (1 - POWER_MIN) * smoothstep(Math.sqrt(u))) * 1000) / 1000, snap: false };
}

/**
 * How the stroke bends at the end: the sideways slope of the last CURVE_MS against the slope of the stroke before it.
 * -1..1, + = it bent toward the right of the screen.
 */
export function lateralCurve(ring) {
  if (ring.len < 3) return 0;
  const e = ring.at(0, _a);
  let k = 1;
  const m = ring.at(1, _b);
  while (k + 1 < ring.len && e.t - m.t < CURVE_MS) { k++; ring.at(k, m); }
  const s = ring.at(ring.len - 1, _c);
  const rise1 = s.y - m.y, rise2 = m.y - e.y;
  const slope0 = rise1 > 4 ? (m.x - s.x) / rise1 : 0;
  const slope1 = rise2 > 4 ? (e.x - m.x) / rise2 : 0;
  return clamp((slope1 - slope0) / 0.6, -1, 1);
}

/** Sideways drag (px) on the tyre -> lean angle (rad), clamped: one tyre diameter of drag is the full 38 degrees. */
export function leanFromDrag(dx, rPx) {
  return clamp((dx / Math.max(8, 2 * rPx)) * LEAN_MAX, -LEAN_MAX, LEAN_MAX);
}

/** Whether a throw wobbles: a big lean, or a flick that left the tyre well off to one side. */
export function wobbles(lean, lateralOffsetPx, rPx) {
  return Math.abs(lean) > WOBBLE_LEAN || Math.abs(lateralOffsetPx) > WOBBLE_OFFSET * Math.max(1, rPx);
}

/** Pixels of sky drag -> aim change (rad): 1 px is one pixel's worth of the horizontal field of view. */
export function aimFromDrag(dxPx, screenW, vFovDeg, aspect) {
  const hFov = 2 * Math.atan(Math.tan((vFovDeg * DEG) / 2) * aspect);
  return -(dxPx / Math.max(1, screenW)) * hFov;
}

/** Slingshot: the pull from the tyre (px, +y = down) -> { power, aim, lean } or null for too small a pull. */
export function slingFrom(dx, dy, screenH) {
  const d = Math.hypot(dx, dy);
  // (the pull is how far DOWN: a finger come back up level with the tyre but off to one side is no pull at all)
  if (!(dy >= 0.04 * screenH)) return null;
  const power = clamp(d / (0.32 * screenH), 0, 1);
  // pulled down and to the left sends it right of straight ahead, as a catapult would
  const ang = Math.atan2(dx, dy);
  return { power: Math.max(POWER_MIN, Math.round(power * 1000) / 1000), aim: clamp(ang * 0.6, -AIM_MAX, AIM_MAX), lean: clamp(-ang * 0.5, -LEAN_MAX, LEAN_MAX) };
}

/**
 * The throw struct for throw.js: the stance's base, the lean, the flick (power, bend, wobble). Pure.
 * stance: STANCES key; s: { power, aimYaw, lean, curve, wobble, snap }
 */
export function throwParams(stance, s) {
  const b = STANCES[stance] || STANCES.roll;
  const curve = clamp(s.curve || 0, -1, 1);
  let yawOffset = b.yawOffset + curve * 20 * DEG;
  let tilt = b.tilt + (b.style === 'frisbee' ? -(s.lean || 0) * 0.6 : (s.lean || 0));
  if (s.wobble) {
    // off-axis: the wheel leaves turned against its path and leaning, so it wobbles and may tumble
    const side = Math.sign(curve || s.lean || 1);
    yawOffset += side * 24 * DEG;
    tilt += side * 8 * DEG;
  }
  return {
    power: clamp(s.power ?? 0.7, 0, 1), aimYaw: s.aimYaw || 0, loft: b.loft,
    tilt: clamp(tilt, -Math.PI / 2, Math.PI / 2), yawOffset: clamp(yawOffset, -Math.PI / 2, Math.PI / 2),
    spin: b.spin * (1 - 0.3 * Math.abs(curve)), style: b.style, snap: !!s.snap, wobble: !!s.wobble, held: null,
  };
}

// ------------------------------------------------------------------ the DOM side
export class TouchRig {
  constructor(layer, { getTyreScreenBounds, rampHit = null, fov = () => ({ vFov: 60, aspect: 1 }), on = {} } = {}) {
    this.layer = layer;
    // (1.34) (x, y) -> is this touch on the launch ramp or its handle? It is asked first, so neither the tyre's flick
    // nor the sky's aim can take a drag meant for the ramp; the drag goes to on.onRampDrag(phase, fx, fy)
    this.rampHit = rampHit;
    this.bounds = getTyreScreenBounds || (() => null);
    this.fov = fov;
    this.on = on;
    this.mode = 'off';
    this.stance = 'roll';
    this.slingshot = false;
    this.tapSpot = false;
    this.aimLimit = AIM_MAX;
    this.aimYaw = 0; this.aimV = 0;
    this.lean = 0; this._leanTick = 0;
    this.ring = new SampleRing(48);
    this.g = null;          // the gesture under way: { id, kind, x0, y0, t0, lean0, aim0, cx, rPx, moved }
    this.params = throwParams(this.stance, { power: 0.7, aimYaw: 0, lean: 0 });
    this._vel = { vx: 0, vy: 0, dt: 0 };
    this.sling = null;
    const opt = { passive: false };
    layer.addEventListener('pointerdown', (e) => this._down(e), opt);
    layer.addEventListener('pointermove', (e) => this._move(e), opt);
    layer.addEventListener('pointerup', (e) => this._up(e, false), opt);
    layer.addEventListener('pointercancel', (e) => this._up(e, true), opt);
    this._keys = (e) => this._key(e);
    window.addEventListener('keydown', this._keys);
  }

  setMode(m) {
    this.mode = m;
    this.layer.style.pointerEvents = m === 'off' ? 'none' : 'auto';
    if (m !== 'aim') { this.g = null; this.aimV = 0; this._sling(null); }
  }
  setStance(id) { if (STANCES[id]) { this.stance = id; this._pose(); } }
  setSlingshot(on) { this.slingshot = !!on; }
  setTapSpot(on) { this.tapSpot = !!on; }
  setAimLimit(rad) { this.aimLimit = rad > 0 ? rad : AIM_MAX; }
  setAim(rad) { this.aimYaw = clamp(rad || 0, -this.aimLimit, this.aimLimit); this.aimV = 0; this._pose(); }
  resetLean() { this.lean = 0; this._leanTick = 0; this._pose(); }

  /** Each frame: the sky drag's momentum (rule 9: an exponential that does not care about the frame rate). */
  update(dt) {
    if (this.mode !== 'aim' || this.g || !this.aimV) return;
    this.aimYaw = clamp(this.aimYaw + this.aimV * dt, -this.aimLimit, this.aimLimit);
    this.aimV *= Math.exp(-6 * dt);
    if (Math.abs(this.aimV) < 0.005 || Math.abs(this.aimYaw) >= this.aimLimit) this.aimV = 0;
    this._pose();
  }

  _call(k, ...a) { const f = this.on[k]; if (f) { try { return f(...a); } catch (e) { console.error(e); } } return undefined; }
  _pose(extra) {
    this.params = throwParams(this.stance, { power: this.params ? this.params.power : 0.7, aimYaw: this.aimYaw, lean: this.lean, ...(extra || {}) });
    this._call('onPose', this.params);
  }

  _down(e) {
    this._call('onFirstTouch');
    if (this.mode === 'run') { this.g = { id: e.pointerId, kind: 'runtap', x0: e.clientX, y0: e.clientY, t0: e.timeStamp }; return; }
    if (this.mode !== 'aim' || this.g) return;
    e.preventDefault();
    try { this.layer.setPointerCapture(e.pointerId); } catch (_) {}
    let onRamp = false;
    try { onRamp = !!(this.rampHit && this.rampHit(e.clientX, e.clientY)); } catch (err) { console.error(err); }
    if (onRamp) {
      this.g = { id: e.pointerId, kind: 'ramp', x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: 0 };
      this.aimV = 0;
      this._call('onRampDrag', 'start', e.clientX / innerWidth, e.clientY / innerHeight);
      return;
    }
    const b = this.bounds();
    const rPx = b ? Math.max(14, b.r) : 40;
    const near = b ? Math.hypot(e.clientX - b.x, e.clientY - b.y) <= LEAN_REACH * rPx + 8 : false;
    const above = b ? e.clientY < b.y - LEAN_REACH * rPx : e.clientY < innerHeight * 0.55;
    // a touch below the tyre counts as on it (a thumb comes from below)
    const kind = near || (!above && b && e.clientY > b.y) ? 'tyre' : 'sky';
    this.g = { id: e.pointerId, kind, sub: '', x0: e.clientX, y0: e.clientY, t0: e.timeStamp, lean0: this.lean, aim0: this.aimYaw, cx: b ? b.x : e.clientX, rPx, moved: 0 };
    this.ring.clear(); this.ring.push(e.clientX, e.clientY, e.timeStamp);
    this.aimV = 0;
  }

  _move(e) {
    const g = this.g;
    if (!g || g.id !== e.pointerId || g.kind === 'runtap') return;
    e.preventDefault();
    this.ring.push(e.clientX, e.clientY, e.timeStamp);
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    g.moved = Math.max(g.moved, Math.hypot(dx, dy));
    if (g.kind === 'ramp') { this._call('onRampDrag', 'move', e.clientX / innerWidth, e.clientY / innerHeight); return; }
    if (g.kind === 'sky') {
      const f = this.fov();
      this.aimYaw = clamp(g.aim0 + aimFromDrag(dx, innerWidth, f.vFov, f.aspect), -this.aimLimit, this.aimLimit);
      this._pose();
      return;
    }
    // on the tyre: sideways = lean (until it is plainly going up); down = slingshot, if that is on
    if (!g.sub) {
      if (this.slingshot && dy > 12 && dy > Math.abs(dx) * 0.6) g.sub = 'sling';
      else if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) g.sub = 'lean';
      else if (dy < -14) g.sub = 'flick';
    }
    if (g.sub === 'lean') {
      this.lean = clamp(g.lean0 + leanFromDrag(dx, g.rPx), -LEAN_MAX, LEAN_MAX);
      const tick = Math.round(this.lean / LEAN_TICK);
      if (tick !== this._leanTick) { this._leanTick = tick; this._call('onLeanTick', this.lean); }
      this._pose();
    } else if (g.sub === 'sling') {
      const s = slingFrom(-(e.clientX - g.cx), dy, innerHeight);
      this._sling(s);
    }
  }

  _sling(s) {
    this.sling = s;
    const was = this._slingShown;
    this._slingShown = !!s;
    if (s) this._pose({ power: s.power, aimYaw: clamp(this.aimYaw + s.aim, -this.aimLimit, this.aimLimit), lean: clamp(this.lean + s.lean, -LEAN_MAX, LEAN_MAX) });
    // (no pull any more: cancelled, or let back under the threshold. Show the rig's own aim again, or the ribbon and
    // the camera stay on the pull while the next flick goes somewhere else; review 1.31)
    else if (was) this._pose();
    this._call('onSling', s);
  }

  _up(e, cancelled) {
    const g = this.g;
    if (!g || g.id !== e.pointerId) return;
    this.g = null;
    try { this.layer.releasePointerCapture(e.pointerId); } catch (_) {}
    const dt = e.timeStamp - g.t0, travel = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
    const tap = !cancelled && dt < TAP_MS && travel < TAP_PX;
    if (g.kind === 'runtap') { if (tap) this._call('onRunTap'); return; }
    if (g.kind === 'ramp') { this._call('onRampDrag', cancelled ? 'cancel' : 'end', e.clientX / innerWidth, e.clientY / innerHeight); return; }
    if (cancelled) { this._sling(null); return; }
    this.ring.push(e.clientX, e.clientY, e.timeStamp);
    if (g.kind === 'sky') {
      if (tap) { if (this.tapSpot) this._call('onTap', e.clientX / innerWidth, e.clientY / innerHeight); return; }
      // momentum: the drag's last speed carries on and dies away
      const v = this.ring.velocity(RING_MS, this._vel), f = this.fov();
      this.aimV = aimFromDrag(v.vx, innerWidth, f.vFov, f.aspect);
      return;
    }
    if (g.sub === 'sling') {
      const s = this.sling;
      this._sling(null);
      if (!s) return;
      const lean = clamp(this.lean + s.lean, -LEAN_MAX, LEAN_MAX);
      this._throw({ power: s.power, aimYaw: clamp(this.aimYaw + s.aim, -this.aimLimit, this.aimLimit), lean, curve: 0, wobble: wobbles(lean, 0, g.rPx), snap: s.power >= 0.999 });
      return;
    }
    const v = this.ring.velocity(RING_MS, this._vel);
    const f = flickPower(v.vy);
    if (!f) return;            // (a lean, or a drag that came to rest: no throw)
    const curve = lateralCurve(this.ring);
    const offset = e.clientX - g.cx;
    this._throw({ power: f.power, snap: f.snap, aimYaw: this.aimYaw, lean: this.lean, curve, wobble: wobbles(this.lean, offset, g.rPx) });
  }

  _throw(s) {
    const p = throwParams(this.stance, s);
    this.params = p;
    this._call('onThrow', p);
  }

  /** Keyboard and game controller: arrows aim (left/right) and lean (with Shift), Space or Enter throws at 75%. */
  _key(e) {
    if (this.mode !== 'aim' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target && e.target.tagName;
    if (/input|textarea|select|button/i.test(t || '')) return;
    if (this.on.keysBlocked && this.on.keysBlocked()) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const d = e.key === 'ArrowLeft' ? 1 : -1;
      if (e.shiftKey) { this.lean = clamp(this.lean - d * LEAN_TICK, -LEAN_MAX, LEAN_MAX); this._call('onLeanTick', this.lean); }
      else this.aimYaw = clamp(this.aimYaw + d * 2 * DEG, -this.aimLimit, this.aimLimit);
      this._pose();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      this._throw({ power: 0.75, aimYaw: this.aimYaw, lean: this.lean, curve: 0, wobble: wobbles(this.lean, 0, 40), snap: false });
    }
  }
}

export default TouchRig;
