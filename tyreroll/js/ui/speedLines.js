// Tyre Roll: Awhitu — speed lines: faint streaks at the edges of the screen when the tyre is really going, in the chase
// camera only (from the hilltop the view is a spotter's, not the tyre's). Off with reduced motion. The streaks are one
// HTML layer over the 3D view; only its opacity changes from here, and its own drift (a CSS transform) runs only
// while it can be seen (rule 21).
//
//   speedLineTarget(speed m/s, cameraMode, motion) -> 0..1   how strong the lines should be
//   new SpeedLines(el).update(target, dt) / .reset()        eases toward the target; writes el's opacity

export const LINES_FROM_KMH = 70;        // about 70% of a strong throw's top speed (a tenth of throws pass 100 km/h)
export const LINES_FULL_KMH = 110;
const RATE = 4;                          // per second: most of the way in half a second
const STEP = 0.02;                       // smaller changes are not written to the page

export function speedLineTarget(speed, mode, motion) {
  if (mode !== 'chase' || !(motion >= 0.5) || typeof speed !== 'number' || !Number.isFinite(speed)) return 0;
  const k = (speed * 3.6 - LINES_FROM_KMH) / (LINES_FULL_KMH - LINES_FROM_KMH);
  return k <= 0 ? 0 : k >= 1 ? 1 : k;
}

export class SpeedLines {
  constructor(el) { this.el = el; this.level = 0; this._shown = 0; this._on = false; }
  update(target, dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const t = target > 0 ? Math.min(1, target) : 0;
    this.level += (t - this.level) * (1 - Math.exp(-RATE * dt));
    if (this.level < 0.005) this.level = t > 0 ? this.level : 0;
    this._write();
  }
  reset() { this.level = 0; this._write(); }
  _write() {
    if (!this.el) return;
    const v = this.level < 0.01 ? 0 : this.level;
    if (v === this._shown || (v > 0 && Math.abs(v - this._shown) < STEP)) return;
    this._shown = v;
    this.el.style.opacity = v.toFixed(3);
    const on = v > 0;
    if (on !== this._on) { this._on = on; this.el.classList.toggle('is-on', on); }
  }
}
