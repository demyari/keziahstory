// Tyre Roll: Awhitu — the best bit, again: the result card can play the run's best moment back, slowed down at the
// hit, from a camera standing beside the tyre's path. Pure logic: no three.js, no DOM (positions and quaternions are
// plain { x, y, z } and { x, y, z, w } objects the caller owns; nothing here allocates once the tape is made).
//
//   const tape = new Tape()                    one run's tyre poses, TAPE_HZ a second, in one preallocated buffer
//   tape.clear()                               a new run
//   tape.push(t, pos, quat)                    every frame of the run (t: the run's clock, scoring.time); keeps one
//                                              pose each 1/TAPE_HZ s and the first TAPE_SECONDS of the run
//   tape.sample(t, pos, quat) -> bool          the pose at time t, between the two nearest (false: nothing on tape)
//   bestMoment(hits, tape) -> moment | null    the top-scoring hit and the stretch of tape around it
//   replaySpeed(t, hitT) -> 0.3..1             how fast the clip plays: full speed, slowing to SLOWEST at the hit
//   replayCamera(moment, tape, heightAt, cam)  which side of the path the camera keeps to (cam.sx, cam.sz), once
//   cameraAt(cam, pos, t, heightAt, out)       where the camera wants to be with the tyre at pos (the caller eases)
//
// The replay only moves the tyre's mesh and the camera. The tyre itself (its body) is not touched (rule 7), and what
// it broke stays broken: the hit's burst and sound are fired again when the clip reaches it.

export const TAPE_HZ = 30;
export const TAPE_SECONDS = 180;
const STRIDE = 8;                 // t, x, y, z, qx, qy, qz, qw
/** Before and after the hit (s of the run). */
export const BEFORE = 1.8, AFTER = 2.2;
/** The slowest the clip plays, at the hit itself, and how long (s) either side of it the slow part lasts. */
export const SLOWEST = 0.3, SLOW_SPREAD = 0.5;
/** The camera: this far to the side of the tyre (m), this high, this much closer at the hit, and clear of the ground. */
export const CAM_SIDE = 4.5, CAM_UP = 1.4, CAM_PUSH = 0.3, CAM_CLEAR = 0.8;
/** Motion set to reduced: the camera stands still this many times further back (and up) from the hit. */
export const CALM_BACK = 2.5;

export class Tape {
  constructor(seconds = TAPE_SECONDS) {
    this.max = Math.max(2, Math.ceil(seconds * TAPE_HZ));
    this.d = new Float32Array(this.max * STRIDE);
    this.n = 0;
    this._next = -Infinity;
  }

  clear() { this.n = 0; this._next = -Infinity; }

  get start() { return this.n ? this.d[0] : NaN; }
  get end() { return this.n ? this.d[(this.n - 1) * STRIDE] : NaN; }

  /** Record the pose at run time t (only one each 1/TAPE_HZ s is kept). Returns true if it was kept. */
  push(t, p, q) {
    if (!(t >= this._next) || this.n >= this.max) return false;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
    if (this.n && t <= this.end) return false;
    const o = this.n * STRIDE, d = this.d;
    d[o] = t; d[o + 1] = p.x; d[o + 2] = p.y; d[o + 3] = p.z;
    d[o + 4] = q.x; d[o + 5] = q.y; d[o + 6] = q.z; d[o + 7] = q.w;
    this.n++;
    this._next = t + 1 / TAPE_HZ - 1e-4;
    return true;
  }

  /** The pose at run time t (clamped to what is on tape), between the two nearest. q may be null. */
  sample(t, pos, q) {
    const n = this.n, d = this.d;
    if (!n) return false;
    let i;
    if (!(t > d[0])) i = 0;
    else if (t >= d[(n - 1) * STRIDE]) i = n - 1;
    else {
      // the last one at or before t
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m * STRIDE] <= t) lo = m; else hi = m; }
      i = lo;
    }
    const a = i * STRIDE, b = Math.min(i + 1, n - 1) * STRIDE;
    const span = d[b] - d[a], f = span > 0 ? Math.min(1, Math.max(0, (t - d[a]) / span)) : 0;
    pos.x = d[a + 1] + (d[b + 1] - d[a + 1]) * f;
    pos.y = d[a + 2] + (d[b + 2] - d[a + 2]) * f;
    pos.z = d[a + 3] + (d[b + 3] - d[a + 3]) * f;
    if (q) {
      // the shorter way round, then back to unit length (close enough to a slerp 1/30 s apart)
      const s = d[a + 4] * d[b + 4] + d[a + 5] * d[b + 5] + d[a + 6] * d[b + 6] + d[a + 7] * d[b + 7] < 0 ? -1 : 1;
      const x = d[a + 4] + (s * d[b + 4] - d[a + 4]) * f, y = d[a + 5] + (s * d[b + 5] - d[a + 5]) * f;
      const z = d[a + 6] + (s * d[b + 6] - d[a + 6]) * f, w = d[a + 7] + (s * d[b + 7] - d[a + 7]) * f;
      const l = Math.hypot(x, y, z, w) || 1;
      q.x = x / l; q.y = y / l; q.z = z / l; q.w = w / l;
    }
    return true;
  }
}

/**
 * The run's best moment: the hit worth the most points (the first of equals), and the stretch of tape around it.
 * hits: scoring.hits ({ points, time, label, kind }). Returns { t, t0, t1, label, kind, points } or null when there
 * is no hit worth anything, or not enough tape around it to be worth watching.
 */
export function bestMoment(hits, tape) {
  if (!Array.isArray(hits) || !tape || tape.n < 2) return null;
  let best = null;
  for (const h of hits) {
    if (!h || !(h.points > 0) || !Number.isFinite(h.time)) continue;
    if (!best || h.points > best.points) best = h;
  }
  if (!best) return null;
  const t = Math.min(Math.max(best.time, tape.start), tape.end);
  const t0 = Math.max(tape.start, t - BEFORE), t1 = Math.min(tape.end, t + AFTER);
  if (!(t1 - t0 >= 0.6)) return null;
  return { t, t0, t1, label: typeof best.label === 'string' ? best.label.slice(0, 60) : '', kind: String(best.kind || ''), points: Math.round(best.points) };
}

/** How fast the clip plays at run time t: full speed, easing down to SLOWEST at the hit and back up after it. */
export function replaySpeed(t, hitT) {
  const u = (t - hitT) / SLOW_SPREAD;
  return 1 - (1 - SLOWEST) * Math.exp(-u * u);
}

const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 };

/**
 * Which side of the tyre's path the camera keeps to for this clip: square to the path at the hit, on whichever side
 * the ground is lower (so it is not looking out of a hillside). Fills cam { hit, sx, sz } and returns it.
 */
export function replayCamera(m, tape, heightAt, cam) {
  tape.sample(m.t - 0.25, _a, null);
  tape.sample(m.t + 0.25, _b, null);
  let dx = _b.x - _a.x, dz = _b.z - _a.z, l = Math.hypot(dx, dz);
  if (l < 1e-3) { dx = 1; dz = 0; l = 1; }                     // (stopped dead: any side will do)
  const sx = -dz / l, sz = dx / l;
  tape.sample(m.t, cam.hit, null);
  const h = cam.hit;
  const g1 = heightAt(h.x + sx * CAM_SIDE, h.z + sz * CAM_SIDE), g2 = heightAt(h.x - sx * CAM_SIDE, h.z - sz * CAM_SIDE);
  const s = g1 <= g2 ? 1 : -1;
  cam.sx = s * sx; cam.sz = s * sz; cam.hitT = m.t;
  return cam;
}

/**
 * Where the camera wants to be when the tyre is at pos at run time t: CAM_SIDE m off to the chosen side of the tyre
 * (a little closer at the hit itself), CAM_UP m above it, never in the ground. The caller eases toward it.
 */
export function cameraAt(cam, pos, t, heightAt, out) {
  const u = (t - cam.hitT) / 0.8, d = CAM_SIDE * (1 - CAM_PUSH * Math.exp(-u * u));
  out.x = pos.x + cam.sx * d;
  out.z = pos.z + cam.sz * d;
  out.y = Math.max(pos.y, heightAt(pos.x, pos.z)) + CAM_UP;
  const g = heightAt(out.x, out.z) + CAM_CLEAR;
  if (out.y < g) out.y = g;
  return out;
}
