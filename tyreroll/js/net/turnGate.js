// Tyre Roll: Awhitu — taking turns, the watcher plays a recording of the other player's go that runs a little behind
// (net/playout.js). The news that their tyre has stopped travels faster than the recording plays, so what follows from
// it (my turn, the scores, the next round) waits here until the recording has got to that moment. Otherwise the last
// second of every go would be cut off, and the score would be on screen before the tyre was seen to stop.
//
// Pure logic: no DOM, no timers. Times in milliseconds.
//
//   gate.hold(doneK, playK, now)      their tyre stopped at doneK on their clock; my recording is at playK
//                                     (a time that is not a number is nothing to wait for; a later one moves the gate on)
//   gate.defer(fn)  -> true           (while holding) fn is put aside; false: nothing is held, do it now
//   gate.update(playK, now)           each frame: lets go, in order, once the recording is there (or has had long enough,
//                                     or has stopped moving: counted in frames drawn)
//   gate.clear()                      the game is over: forget what was put aside

/**
 * How long past the time the recording needs before the gate gives up on it and lets go anyway; and how long the
 * recording may stand still before it is given up on. (Once their tyre's stop is known, every update before it has
 * arrived too, in order: a recording that is not moving is not waiting for the link, it is stuck.)
 */
export const GATE_GRACE_MS = 3000;
/**
 * The longest it will ever wait, whatever the recording says: the longest go there is (a roll ends by 121.6 s; the
 * aim in front of it plays fast), played from its start.
 */
export const GATE_MAX_MS = 150000;
/**
 * Both are counted in frames drawn, and one frame counts for this much at most (as the recording's own clock does):
 * while this phone draws nothing (another app in front) the recording gets no nearer, so that is not time it has had.
 */
const GATE_FRAME_MS = 250;

export class TurnGate {
  constructor() { this.k = NaN; this.left = 0; this.still = 0; this._playK = NaN; this.q = []; this.stats = { held: 0, gaveUp: 0, lastWaitMs: 0 }; this._at = 0; this._last = 0; }
  get holding() { return this.k === this.k; }
  /**
   * Returns true if it is now holding (false: there was nothing to wait for). Asked again while it is holding, with
   * a later moment, it waits for that one (and for as long as that one needs).
   */
  hold(k, playK, nowMs) {
    if (!Number.isFinite(k) || !Number.isFinite(playK)) return false;
    const need = Math.min(GATE_MAX_MS, (k - playK) + GATE_GRACE_MS);
    if (this.holding) {
      if (k > this.k) { this.k = k; if (need > this.left) this.left = need; }
      return true;
    }
    if (playK >= k) return false;
    this.k = k; this._at = nowMs; this._last = nowMs;
    this.left = need; this.still = 0; this._playK = playK;
    this.stats.held++;
    return true;
  }
  defer(fn) {
    if (!this.holding) return false;
    this.q.push(fn);
    return true;
  }
  /** playK: where the recording is now (NaN: there is no picture any more). Returns true if it let go in this call. */
  update(playK, nowMs) {
    if (!this.holding) return false;
    const dt = nowMs - this._last;
    this._last = nowMs;
    const spent = dt > 0 ? (dt < GATE_FRAME_MS ? dt : GATE_FRAME_MS) : 0;
    this.left -= spent;
    if (playK > this._playK) { this._playK = playK; this.still = 0; } else this.still += spent;
    const there = !(playK === playK) || playK >= this.k;
    if (!there && this.left > 0 && this.still < GATE_GRACE_MS) return false;
    if (!there) this.stats.gaveUp++;
    this.stats.lastWaitMs = nowMs - this._at;
    this.k = NaN; this.left = 0; this.still = 0;
    // (what was put aside may itself hold the gate again, or put more aside: those wait for the next time)
    const q = this.q; this.q = [];
    for (let i = 0; i < q.length; i++) {
      if (this.holding) { this.q.push(q[i]); continue; }
      try { q[i](); } catch (e) { console.error(e); }
    }
    return true;
  }
  clear() { this.k = NaN; this.left = 0; this.q.length = 0; }
}
