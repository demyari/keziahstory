// PUSH (1.39 playtest): a glass button on the pad that throws the tyre without a flick.
//   A quick tap (under TAP_MS) throws at TAP_POWER. Press and hold charges from HOLD_MIN to 1 over CHARGE_MS (the bar
//   fills with transform: scaleX only, rule 21) and the release throws at that power; a full charge is a snap.
//   pointercancel, losing the pointer, or abort() (a menu opened) ends it without a throw.
// The flick on the tyre still works; this is a second way in, for a thumb that does not want to swipe.
//
//   pushPower(heldMs)  -> { power, snap, tap }   the throw a press of that length makes (pure: tested in Node)
//   new PushPress(button, fill, { onCharge(power), onPush({ power, snap, tap }), onAbort(), now() })
//   press.abort()   press.held (bool)   press.tick(now) (the bar; driven by requestAnimationFrame while held)

/** scaleX(0) .. scaleX(1) in 1 % steps, made once: the bar never builds a string while held (rule 10). */
const SCALE_X = Array.from({ length: 101 }, (_, i) => `scaleX(${i / 100})`);
export const CLICK_MS = 400, TAP_MS = 180, TAP_POWER = 0.88, HOLD_MIN = 0.25, CHARGE_MS = 850, SNAP_AT = 0.95;

/** The power a press of heldMs gives: a tap is a firm 0.88; a hold ramps 0.25 -> 1 over 0.85 s from the press. */
export function chargeOf(heldMs) {
  const k = Math.min(1, Math.max(0, heldMs) / CHARGE_MS);
  return HOLD_MIN + (1 - HOLD_MIN) * k;
}
export function pushPower(heldMs) {
  if (heldMs < TAP_MS) return { power: TAP_POWER, snap: false, tap: true };
  const power = chargeOf(heldMs);
  return { power, snap: power >= SNAP_AT, tap: false };
}

export class PushPress {
  constructor(button, fill, on = {}) {
    this.button = button; this.fill = fill; this.on = on;
    this.held = false; this._id = -1; this._t0 = 0; this._raf = 0; this._last = -1; this._upAt = -1e9;
    this._now = on.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this._frame = () => { this._raf = 0; if (!this.held) return; this.tick(this._now()); this._loop(); };
    button.addEventListener('pointerdown', (e) => {
      if (this.held || (e.button != null && e.button > 0)) return;
      // (not stopped: the page's own listeners wake the sound on it, rule 17; the touch layer is a sibling, not a parent)
      e.preventDefault();
      this.held = true; this._id = e.pointerId; this._t0 = this._now(); this._last = -1;
      try { button.setPointerCapture(e.pointerId); } catch (_) { /* (an old WebView) */ }
      if (button.classList) button.classList.add('is-held');
      this.tick(this._t0);
      this._loop();
    });
    button.addEventListener('pointerup', (e) => {
      if (!this.held || e.pointerId !== this._id) return;
      const shot = pushPower(this._now() - this._t0);
      this._end();
      this._upAt = this._now();     // (a click right after this is the same press; none may come at all after a long one)
      if (this.on.onPush) this.on.onPush(shot);
    });
    const cancel = (e) => { if (this.held && (e.pointerId == null || e.pointerId === this._id)) this.abort(); };
    button.addEventListener('pointercancel', cancel);
    button.addEventListener('lostpointercapture', cancel);
    // the keyboard (Enter / Space) and screen readers send a click with no pointer (detail 0): a tap. A pointer's own
    // click comes just after its pointerup, which has thrown already (review 1.39: a flag waiting for that click ate the
    // next keyboard press whenever none came, as after an Android long press)
    button.addEventListener('click', (e) => {
      if (this.held) return;
      if (e.detail !== 0 && this._now() - this._upAt < CLICK_MS) return;
      if (this.on.onPush) this.on.onPush(pushPower(0));
    });
  }

  _loop() { if (!this._raf && typeof requestAnimationFrame === 'function') this._raf = requestAnimationFrame(this._frame); }

  /** Draw the charge for the time now (scaleX on the fill; a whole step of 1% at most, so no style churn). */
  tick(now) {
    if (!this.held) return;
    const held = now - this._t0;
    const p = held < TAP_MS ? 0 : (chargeOf(held) - HOLD_MIN) / (1 - HOLD_MIN) * 0.94 + 0.06;
    const q = Math.round(p * 100);
    if (q === this._last) return;
    this._last = q;
    if (this.fill) this.fill.style.transform = SCALE_X[q];
    if (held >= TAP_MS && this.on.onCharge) this.on.onCharge(chargeOf(held));
  }

  /** Let go without throwing: a cancelled press, a menu opening over the pad, the pad going away. */
  abort() {
    if (!this.held) return;
    this._end();
    if (this.on.onAbort) this.on.onAbort();
  }

  _end() {
    this.held = false; this._id = -1;
    if (this._raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._raf);
    this._raf = 0;
    if (this.button.classList) this.button.classList.remove('is-held');
    if (this.fill) this.fill.style.transform = 'scaleX(0)';
  }
}
