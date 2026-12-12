// (1.42) The run controls: a steer button at each side of the screen and BRAKE at the bottom in the middle, shown only
// while my own tyre rolls (hudFor().runControls). Each button follows its own finger (pointerId, captured), so two
// thumbs can hold left or right and BRAKE at once. Nothing here is stopped from bubbling: the touch layer that cycles
// the chase camera is a sibling of the overlay, not a parent, so it never sees these touches, and the page's own
// listeners must still see the press to wake the sound (rule 17). preventDefault keeps a long press from selecting.
//
//   new RunControls(left, right, brake)   the three buttons
//   rc.input -> { steer: -1 | 0 | 1, brake: 0 | 1 }   the same object every time (read every frame: rule 10)
//   rc.releaseAll()   every finger let go (a pause, the controls hidden, the page hidden)

export class RunControls {
  constructor(left, right, brake) {
    this.input = { steer: 0, brake: 0 };
    this._held = { l: -1, r: -1, b: -1 };            // the pointerId holding each, or -1
    this._btn = { l: left, r: right, b: brake };
    for (const k of ['l', 'r', 'b']) this._bind(k);
  }

  _bind(k) {
    const btn = this._btn[k];
    btn.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button > 0) return;
      e.preventDefault();
      if (this._held[k] >= 0) return;
      this._held[k] = e.pointerId ?? 0;
      try { btn.setPointerCapture(e.pointerId); } catch (_) { /* (an old WebView) */ }
      this._update();
    });
    const up = (e) => { if (this._held[k] >= 0 && (e.pointerId == null || e.pointerId === this._held[k])) { this._held[k] = -1; this._update(); } };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());      // (Android's long press)
  }

  _update() {
    const h = this._held;
    this.input.steer = (h.r >= 0 ? 1 : 0) - (h.l >= 0 ? 1 : 0);
    this.input.brake = h.b >= 0 ? 1 : 0;
    for (const k of ['l', 'r', 'b']) if (this._btn[k].classList) this._btn[k].classList.toggle('is-held', h[k] >= 0);
  }

  releaseAll() {
    const h = this._held;
    if (h.l < 0 && h.r < 0 && h.b < 0 && this.input.steer === 0 && this.input.brake === 0) return;
    h.l = h.r = h.b = -1;
    this._update();
  }
}
