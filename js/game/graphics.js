// Tyre Roll: Awhitu — how much the phone is asked to draw. Pure logic; main.js applies it (setGfx).
//
//   GFX_ROW                    the Graphics row of the settings screen (values are main.js's gfx levels:
//                              0 = everything, 1 = only the tyre throws a shadow, 2 = that and a coarser picture)
//   firstGfx({ cores, memoryGB, pixels }) -> 0 | 1 | 2   a first guess for a phone the game has not seen before
//                              (the game still steps down by itself if the phone cannot keep up, until the player
//                              picks a level themselves)
//   MENU_FPS                   menus and the pause sheet are drawn this often (the hill behind them barely moves)
//   drawDue(now, lastDraw, fps) -> bool   whether a frame at `now` (ms) should be drawn when capped to fps
//   AutoRes                    the pixel ratio that follows the frame time (automatic resolution)

export const GFX_ROW = { field: 'graphics', label: 'Graphics', choices: [['Battery saver', 2], ['Balanced', 1], ['Best', 0]] };
export const MENU_FPS = 30;

export function firstGfx({ cores = 0, memoryGB = 0, pixels = 0 } = {}) {
  // (unknown numbers, 0, say nothing: a browser that will not tell is not taken for a slow phone)
  if ((memoryGB > 0 && memoryGB <= 2) || (cores > 0 && cores <= 4)) return 2;
  if ((memoryGB > 0 && memoryGB <= 4) || (cores > 0 && cores <= 6) || pixels > 3.2e6) return 1;
  return 0;
}

export function drawDue(now, lastDraw, fps) {
  if (!(fps > 0)) return true;
  // (a little early is fine: a 60 Hz screen's frames come every 16.7 ms, so "every 33.3 ms" must take every other one)
  return now - lastDraw >= 1000 / fps - 4;
}

/**
 * Automatic resolution: the pixel ratio follows how long frames take, so the frame rate holds and the picture is as
 * sharp as the phone can afford. A rolling average over the last `window` seconds of frames; below about 53 fps it
 * steps down by `down`, comfortably above 60 fps it steps back up by `up`, never more often than every `hold` seconds
 * (each change resizes the drawing buffer), and always between lo and hi.
 *
 *   const ar = new AutoRes({ lo: 0.85, hi: Math.min(devicePixelRatio, 2) })
 *   const r = ar.update(dt)          // a new pixel ratio to set, or 0 for no change
 *   ar.setRange(lo, hi)              // (when the Graphics level changes what it may use)
 * Nothing is allocated in update.
 */
/** Is this frame one the resolution watcher should count? Only frames of play: a paused run is drawn at the menus'
 *  slower rate, and a held (scripted) or hidden page says nothing about how fast the phone draws. */
export function resolutionWatched({ playing, paused, held, hidden }) { return !!playing && !paused && !held && !hidden; }

export class AutoRes {
  constructor({ lo = 0.85, hi = 2, target = 1 / 60, window = 2, hold = 2, down = 0.1, up = 0.05 } = {}) {
    this.target = target; this.window = window; this.hold = hold; this.down = down; this.up = up;
    this.N = 512; this.dts = new Float32Array(this.N); this.head = 0; this.n = 0; this.sum = 0;
    this.since = 0; this.ratio = hi;
    // A phone held at its 60 Hz vsync never shows spare time, so after a steady stretch at the target it simply tries
    // one step up; a try that turns out too slow is undone and the next waits twice as long (up to a minute).
    this.tryAfter = 6; this.wait = this.tryAfter; this.tried = false; this.steady = 0;
    this.setRange(lo, hi);
  }
  setRange(lo, hi) {
    this.hi = Math.max(0.5, Number.isFinite(hi) ? hi : 1);
    this.lo = Math.min(this.hi, Math.max(0.5, Number.isFinite(lo) ? lo : 0.85));
    this.ratio = Math.min(this.hi, Math.max(this.lo, this.ratio));
    return this.ratio;
  }
  reset() { this.n = 0; this.sum = 0; this.head = 0; this.since = 0; this.steady = 0; }
  update(dt) {
    if (!(dt > 0) || dt > 0.5) return 0;            // (a stall or a hidden tab says nothing about the drawing)
    // add this frame; drop the oldest while the window holds more than `window` seconds of frames
    if (this.n === this.N) { this.sum -= this.dts[(this.head - this.n + this.N) % this.N]; this.n--; }
    this.dts[this.head] = dt; this.head = (this.head + 1) % this.N; this.n++; this.sum += dt;
    while (this.n > 1 && this.sum - this.dts[(this.head - this.n + this.N) % this.N] >= this.window) {
      this.sum -= this.dts[(this.head - this.n + this.N) % this.N]; this.n--;
    }
    this.since += dt;
    if (this.since < this.hold || this.sum < this.window * 0.95) return 0;
    const avg = this.sum / this.n;
    let r = this.ratio, slow = false, tryUp = false;
    if (avg > this.target * 1.12) { slow = true; this.steady = 0; r = Math.max(this.lo, r - this.down); }
    else if (avg < this.target * 0.92) { this.steady = 0; r = Math.min(this.hi, r + this.up); }
    else if (avg <= this.target * 1.06 && r < this.hi) {
      this.steady += dt;
      if (this.steady >= this.wait) { tryUp = true; this.steady = 0; r = Math.min(this.hi, r + this.up); }
    } else this.steady = 0;
    r = Math.round(r * 100) / 100;
    if (r === this.ratio) return 0;
    // (a try that made it slow: back down, and wait longer before the next; a try that held: the next comes sooner)
    if (slow && this.tried) this.wait = Math.min(60, this.wait * 2);
    else if (!slow && this.tried) this.wait = Math.max(this.tryAfter, this.wait * 0.75);
    this.tried = tryUp;
    this.ratio = r; this.since = 0;
    return r;
  }
}
