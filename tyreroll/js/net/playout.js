// Tyre Roll: Awhitu — drawing the other player's tyre smoothly from updates that arrive late, bunched or not at all.
//
// The sender stamps each update with its own clock (k, real milliseconds) and with how much game time has passed
// (sk: the game runs slower than the clock when its frames are long), and sends position, velocity, orientation
// and spin. This module keeps a steady playback clock a little behind the sender's, and for any moment on that
// clock gives the tyre's position and orientation along a curve through the updates, so that:
//   - network jitter moves nothing: an update is placed by when it was made, never by when it arrived;
//   - the playback clock never jumps: it runs slightly fast or slow to stay the chosen distance behind;
//   - bounces keep their tops and the path has no corners (a cubic through position and velocity);
//   - the wheel turns at its true rate at any speed (it is turned from the spin rate, then nudged to the sample).
//
// Taking turns, nobody is waiting on the watcher, so the picture is a recording instead (configure(link, true)):
// every update must arrive (they travel in bundles on the path that re-sends), the clock never skips anything that
// happened and never races to catch up, and when the link stalls the picture waits where it is and then carries on
// from there, further behind. Everything is played; the price is being a little late.
// The one thing a recording does not play out is time in which the thrower's own phone stood still (they looked at
// another app; one frame took a second). Each update says how much game time has passed as well as what the clock
// read, so such a stretch can be told from slow going: the picture holds still for it, as their screen did, the wait
// is cut short if the recording is behind, and the little the game did do in that frame is played at its true speed.
//
// Pure logic: no rendering, no DOM, no allocation while running. Positions in metres, time in milliseconds.
//
//   const po = new Playout(LINK.direct);
//   po.push({ k, sk, p: [x, y, z], v: [x, y, z], q: [x, y, z, w], w: [x, y, z], fl }, performance.now());
//   const out = po.update(performance.now());      // out.ok, out.p, out.v, out.q, out.k, out.fl, out.starved
//
// Sources for the method: G. Fiedler, "Snapshot Interpolation" and "State Synchronization" (gafferongames.com);
// RFC 3550 section 6.4.1 (the jitter estimate); Mirror's snapshot interpolation (the catch-up and slow-down rates).

import { cleanContacts, cleanOutcome, cleanAnimals } from './propSync.js';

/** Flags carried in a sample's `fl`. */
export const FL = { AIR: 1, IMPACT: 2, FIRE: 4, REST: 8, JUMP: 16, AIM: 32, WET: 64 };

/**
 * How far behind to play, by kind of link. sendMs is how often the sender sends while the tyre is moving.
 * turns: taking turns, the watcher plays a recording. `pack` samples travel together in one message that must arrive,
 * with whatever happened to the tyre in that time (session.js), so a relayed game sends 5 messages a second however
 * busy the hill is: the public brokers are paid for by the message. Through the relay that is 15 samples a second, as
 * it is when both throw at once; phone to phone it is 30. The delays are longer than for a live picture: nobody is
 * waiting, and a longer buffer rides out more.
 */
export const LINK = {
  lan: { sendMs: 33, startDelay: 100, minDelay: 70, maxDelay: 250, turns: { sendMs: 33, pack: 3, startDelay: 300, minDelay: 250, maxDelay: 6000 } },
  direct: { sendMs: 33, startDelay: 150, minDelay: 100, maxDelay: 300, turns: { sendMs: 33, pack: 3, startDelay: 450, minDelay: 350, maxDelay: 6000 } },
  relay: { sendMs: 66, startDelay: 400, minDelay: 250, maxDelay: 1000, turns: { sendMs: 66, pack: 3, startDelay: 1000, minDelay: 700, maxDelay: 6000 } },
};

/**
 * The stamp for an update made now: the clock in whole milliseconds, but always later than the last one given. (Two
 * made in the same frame, the tyre's last moving one and the one that says it has stopped, would share a stamp, and
 * the second would be taken for a copy of the first.)
 */
export function nextStamp(clockMs, lastK) { const k = Math.round(clockMs); return lastK >= k ? lastK + 1 : k; }

const G = -9.81;
const KEEP = 64;            // samples kept (about 2 s at 30 a second)
const KEEP_RECORDING = 3600; // a recording keeps everything not yet played: two minutes of it at 30 a second
const STOPPED_MS = 200;     // a recording: the clock ran this much further than the game between two updates: their phone stood still
const CATCH_UP = 0.06;      // a recording that is behind where it means to be runs this much fast, no more (it is not noticed)
const EXTRAPOLATE_MS = 100; // how long to coast on the last velocity when updates stop, before holding still
const JUMP_M = 30;          // further than this between two updates is a teleport (a cave), not a dash
const MAX_SPEED = 450;      // m/s: two updates that would need more than this between them are a teleport too

function quatMul(a, b, out) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}
/** The rotation made by turning at (wx, wy, wz) rad/s for t seconds, as a quaternion. */
function quatFromSpin(wx, wy, wz, t, out) {
  const rate = Math.sqrt(wx * wx + wy * wy + wz * wz), half = rate * t * 0.5;
  if (rate < 1e-9) { out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 1; return out; }
  const s = Math.sin(half) / rate;
  out[0] = wx * s; out[1] = wy * s; out[2] = wz * s; out[3] = Math.cos(half);
  return out;
}
/** A fraction f of the (small) rotation c. */
function quatFraction(c, f, out) {
  let x = c[0], y = c[1], z = c[2], w = c[3];
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z);
  if (s < 1e-9) { out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 1; return out; }
  const half = Math.atan2(s, w) * f, k = Math.sin(half) / s;
  out[0] = x * k; out[1] = y * k; out[2] = z * k; out[3] = Math.cos(half);
  return out;
}
function quatNormalize(q) {
  const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1;
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
  return q;
}

const finite3 = (a) => Array.isArray(a) && a.length >= 3 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);

/**
 * Check an update that came over the network and copy it into a clean sample, or return null.
 * Nothing from the network is used without passing through here.
 */
export function cleanSample(m, into = null) {
  if (!m || !Number.isFinite(m.k) || m.k < 0 || m.k > 4e9) return null;
  if (!finite3(m.p) || !finite3(m.v) || !finite3(m.w)) return null;
  if (!Array.isArray(m.q) || m.q.length < 4 || !m.q.every(Number.isFinite)) return null;
  for (let i = 0; i < 3; i++) if (Math.abs(m.p[i]) > 5000 || Math.abs(m.v[i]) > 400 || Math.abs(m.w[i]) > 2000) return null;
  const ql = Math.sqrt(m.q[0] * m.q[0] + m.q[1] * m.q[1] + m.q[2] * m.q[2] + m.q[3] * m.q[3]);
  if (!(ql > 0.5 && ql < 1.5)) return null;
  const s = into || { k: 0, sk: 0, p: [0, 0, 0], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], fl: 0, d: 0, sc: 0, a: NaN, rl: -1, g: '' };
  s.k = m.k;
  // game time: optional (without it the game is taken to have kept up with the clock)
  s.sk = typeof m.sk === 'number' && Number.isFinite(m.sk) && m.sk >= 0 && m.sk <= 4e9 ? m.sk : m.k;
  for (let i = 0; i < 3; i++) { s.p[i] = m.p[i]; s.v[i] = m.v[i]; s.w[i] = m.w[i]; }
  for (let i = 0; i < 4; i++) s.q[i] = m.q[i] / ql;
  s.fl = (m.fl | 0) & 127;
  // what the sender's HUD showed at that moment (the watcher's shows it when the picture gets there, not on arrival)
  s.d = Number.isFinite(m.d) ? Math.max(0, Math.min(1e5, m.d)) : 0;
  s.sc = Number.isFinite(m.sc) ? Math.max(-1e6, Math.min(1e7, m.sc)) : 0;
  s.a = Number.isFinite(m.a) ? Math.max(-0.7, Math.min(0.7, m.a)) : NaN;
  // how steep their launch ramp is (world/ramps.js RAMP_LEVELS): a whole number 0..4, or -1 for not said
  s.rl = Number.isInteger(m.rl) && m.rl >= 0 && m.rl <= 4 ? m.rl : -1;
  s.g = typeof m.g === 'string' ? m.g.slice(0, 20).replace(/[^\w]/g, '') : '';
  return s;
}

export class Playout {
  constructor(link = LINK.direct) {
    this.out = { ok: false, starved: false, held: false, k: 0, fl: 0, p: [0, 0, 0], v: [0, 0, 0], q: [0, 0, 0, 1], d: 0, sc: 0, a: NaN, rl: -1, g: '' };
    this._pool = [];
    this._qa = [0, 0, 0, 1]; this._qb = [0, 0, 0, 1]; this._qc = [0, 0, 0, 1]; this._qd = [0, 0, 0, 1];
    this._fix = [0, 0, 0];
    this.stats = { received: 0, refused: 0, late: 0, duplicate: 0, starvedFrames: 0, frames: 0, snaps: 0, delayMs: 0, jitterMs: 0, aheadMs: 0, rate: 1, behindMs: 0, heldFrames: 0, holds: 0, lost: 0, skippedMs: 0 };
    this.configure(link);
    this.reset();
  }

  /** recording: taking turns, play everything, however late (see the top of this file). */
  configure(link, recording = false) {
    const was = this.recording;
    this.recording = !!(recording && link.turns);
    const L = this.recording ? link.turns : link;
    // (a recording's updates arrive `pack` at a time: that is the interval the buffer has to cover)
    this.sendMs = this.recording ? L.sendMs * L.pack : L.sendMs;
    this.minDelay = L.minDelay; this.maxDelay = L.maxDelay; this.startDelay = L.startDelay;
    if (was !== this.recording || !(this.delay >= this.minDelay && this.delay <= this.maxDelay)) this.delay = this.startDelay;
  }

  reset() {
    if (this.buf) for (const s of this.buf) this._pool.push(s);
    this.buf = [];
    this.playK = NaN;          // the sender's clock time being drawn
    this._drawnK = NaN;        // ...and what the last frame drew (a recording: see skippedMs)
    this.lastNow = NaN;
    this.base = NaN;           // the smallest (arrival time - sender time) seen lately: the link at its quickest
    this._minA = Infinity; this._minB = Infinity; this._minAt = 0;
    this._lastOffset = NaN; this._slow = 0;
    this.jitter = 0;
    this.peak = 0; this._peakAt = 0;
    this.delay = this.startDelay;
    this._fix[0] = 0; this._fix[1] = 0; this._fix[2] = 0;
    this._wasStarved = false; this._early = 0; this._earlyOffset = NaN;
    this._still = false; this._held = false;
    const o = this.out;
    o.ok = false; o.starved = false; o.held = false; o.k = 0; o.fl = 0; o.d = 0; o.sc = 0; o.a = NaN; o.rl = -1; o.g = '';      // (nothing of the last round's)
    // a new round counts from nothing (the diagnostics panel shows these)
    const st = this.stats;
    st.received = 0; st.refused = 0; st.late = 0; st.duplicate = 0; st.starvedFrames = 0; st.frames = 0; st.snaps = 0; st.aheadMs = 0; st.rate = 1;
    st.behindMs = 0; st.heldFrames = 0; st.holds = 0; st.lost = 0; st.skippedMs = 0;
  }

  /**
   * An update has arrived. recvMs is the local clock (performance.now()). Returns false if it was not used.
   * clock: false for the older updates of a bundle (they were held back to travel together, so when they arrived
   * says nothing about the link: only the newest one of a bundle sets the clock).
   */
  push(m, recvMs, clock = true) {
    const spare = this._pool.pop() || null;
    const s = cleanSample(m, spare);
    if (!s) { if (spare) this._pool.push(spare); this.stats.refused++; return false; }
    const b = this.buf;

    // the clock: how late did this one arrive, compared with the quickest lately?
    const offset = recvMs - s.k;
    // Stamped seconds ahead of everything else: a broken update (it would sit in the buffer as "the newest" for the
    // rest of the round). Refused, unless three in a row tell the same story (within half a second of each other),
    // which means the sender's clock really has moved.
    // (not a recording: its updates arrive in order on the path that loses nothing, so one "ahead" is simply the next
    // one, sent after their phone stood still while the link was quiet. Refusing it threw away what had not been played)
    // (The price: a broken or hostile sender's one update stamped far ahead is taken, and the recording plays on towards
    // it. There is no simple bound: a thrower's phone may truly stand still for minutes. The gate gives up on it.)
    if (!this.recording && Number.isFinite(this.base) && offset < this.base - 2000) {
      if (!(Math.abs(offset - this._earlyOffset) < 500)) { this._early = 0; this._earlyOffset = offset; }
      if (++this._early < 3) { this._pool.push(s); this.stats.refused++; return false; }
      for (const old of b) this._pool.push(old);
      b.length = 0; this.base = NaN; this.playK = NaN; this._lastOffset = NaN;
    }
    this._early = 0; this._earlyOffset = NaN;
    this.stats.received++;
    if (clock || !Number.isFinite(this.base)) {
    if (!Number.isFinite(this.base)) { this.base = offset; this._minA = offset; this._minB = Infinity; this._minAt = recvMs; }
    if (recvMs - this._minAt > 5000) { this._minB = this._minA; this._minA = Infinity; this._minAt = recvMs; }   // two 5 s windows
    if (offset < this._minA) this._minA = offset;
    let base = Math.min(this._minA, this._minB);
    // the sender stopped for a while (their app was in the background): everything is later from now on
    if (offset - base > 500) { if (++this._slow >= 3) { this._minA = offset; this._minB = Infinity; this._minAt = recvMs; base = offset; this._slow = 0; } }
    else this._slow = 0;
    this.base = base;
    if (Number.isFinite(this._lastOffset)) this.jitter += (Math.min(500, Math.abs(offset - this._lastOffset)) - this.jitter) / 16;
    this._lastOffset = offset;
    // the latest any update has been lately (it fades over about ten seconds): the buffer must cover this
    const lateBy = Math.min(2000, offset - base);
    this.peak *= Math.exp(-Math.max(0, recvMs - this._peakAt) / 10000);
    this._peakAt = recvMs;
    if (lateBy > this.peak) this.peak = lateBy;
    }

    // into its place by the sender's clock
    if (Number.isFinite(this.playK) && s.k < this.playK - 1000) { this.stats.late++; this._pool.push(s); return false; }
    let i = b.length;
    while (i > 0 && b[i - 1].k > s.k) i--;
    if (i > 0 && b[i - 1].k === s.k) { this.stats.duplicate++; this._pool.push(s); return false; }
    if (i < b.length && Number.isFinite(this.playK) && s.k < this.playK) this.stats.late++;      // (still kept: it may help the curve)
    b.splice(i, 0, s);
    // (a recording keeps everything it has not played yet: update() lets go of what it has. Past two minutes of it,
    // something is broken at the other end, and the oldest goes, counted)
    if (!this.recording) { if (b.length > KEEP) this._pool.push(b.shift()); }
    else if (b.length > KEEP_RECORDING) { this._pool.push(b.shift()); this.stats.lost++; }
    return true;
  }

  /**
   * Where the picture is on the sender's clock: what is being drawn, or, before the first frame of a round has been
   * drawn, the start of what has arrived. NaN: there is nothing to draw.
   */
  where() { return this.playK === this.playK ? this.playK : this.buf.length ? this.buf[0].k : NaN; }

  /** Advance the playback clock to the local time nowMs and work out where the tyre is. Returns this.out. */
  update(nowMs) {
    const o = this.out, b = this.buf, st = this.stats;
    if (!b.length || !Number.isFinite(this.base)) { o.ok = false; return o; }
    st.frames++;
    const wasK = this._drawnK;

    // how far behind to play: far enough that the latest update lately would still have been in time, plus one
    // send interval (so there is always a sample ahead to curve towards) and a frame. It moves gently.
    const want = Math.min(this.maxDelay, Math.max(this.minDelay, this.sendMs + this.peak * 1.15 + 2 * this.jitter + 17));
    const dtMs = Number.isFinite(this.lastNow) ? Math.max(0, Math.min(250, nowMs - this.lastNow)) : 0;
    this.lastNow = nowMs;
    this.delay += Math.max(-dtMs * 0.1, Math.min(dtMs * 0.1, want - this.delay));      // at most 100 ms a second
    const target = nowMs - this.base - this.delay, rec = this.recording;
    if (!Number.isFinite(this.playK) || (!rec && Math.abs(target - this.playK) > 2500)) {
      if (Number.isFinite(this.playK)) st.snaps++;       // seconds adrift: give up and be where we should be
      // (a recording begins at the beginning of what it has, however late this first frame is)
      this.playK = rec ? Math.min(target, b[0].k) : target;
      // (it never should start past the first thing it holds: counted if it does, as any skip is, below)
      if (rec && this.playK - b[0].k > 1) st.skippedMs += this.playK - b[0].k;
    } else if (rec) {
      // A recording: however far behind it has fallen it skips nothing. It makes the time up too slowly to notice
      // while the tyre is moving, and quickly while nothing is (they are aiming, or it has stopped).
      const gap = target - (this.playK + dtMs);
      let rate = 1 + Math.max(-0.08, Math.min(CATCH_UP, gap / 500));
      if (gap > 100 && this._still) rate += Math.min(1, (gap - 100) / 300);
      this.playK += dtMs * rate;
      st.rate = rate;
    } else {
      // run a little fast or slow to close the gap: never a jump, never backwards. A small gap is closed too
      // gently to notice (8% at most); after a stall on the link, up to half as fast again until caught up.
      const gap = target - (this.playK + dtMs);
      let rate = 1 + Math.max(-0.08, Math.min(0.08, gap / 500));
      if (gap > 100) rate += Math.min(0.5, (gap - 100) / 600);
      this.playK += dtMs * rate;
      st.rate = rate;
    }
    st.delayMs = this.delay; st.jitterMs = this.jitter;
    const lastS = b[b.length - 1];
    // Out of updates: the clock waits just past the last one instead of running on. When they come, playback
    // carries on from where it stopped and catches up a little fast, so nothing is skipped and nothing lurches.
    // (a recording does not guess at all: it stops on the last update it has, and is "held" until the next one comes)
    const reach = rec ? lastS.k : lastS.k + EXTRAPOLATE_MS;
    let held = false;
    if (this.playK >= reach) { held = rec && this.playK > reach && (lastS.fl & (FL.REST | FL.AIM)) === 0; this.playK = reach; }
    let k = this.playK;
    if (held) { st.heldFrames++; if (!this._held) st.holds++; }
    this._held = held; o.held = held;

    let i = b.length - 1;
    while (i > 0 && b[i].k > k) i--;
    let s0 = b[i], s1 = b[i + 1] || null;
    // A recording: between these two updates their phone stood still (the clock ran on, the game did not: see the top
    // of this file). The stop is at the front of the stretch; what the game did do is the last `live` ms of it. If the
    // recording is behind where it means to be, the rest of the stop is not sat through.
    let live = -1, jumped = 0;
    while (rec && s1) {
      const tw = s1.k - s0.k, tg = Math.max(0, Math.min(tw, s1.sk - s0.sk));
      if (tw - tg <= STOPPED_MS) break;
      const from = s1.k - tg;
      if (k < from && target > k) { const to = Math.min(target, from); jumped += to - k; k = this.playK = to; }
      if (k < s1.k) { live = tg; break; }
      i++; s0 = s1; s1 = b[i + 1] || null;
    }
    st.aheadMs = lastS.k - k; st.behindMs = nowMs - this.base - k;
    // A recording skips nothing. This counts any of their time it passed over all the same, other than time their
    // phone stood still (it should stay 0: the two-page check fails on it)
    if (rec) {
      const over = k - wasK - jumped - dtMs * (1 + CATCH_UP + 1);      // (NaN on the first frame of a round)
      if (over > 1) st.skippedMs += over;
      this._drawnK = k;
    }
    if (rec) while (i > 0 && b.length > 2) { this._pool.push(b.shift()); i--; }      // (played: let go)
    let starved = false;
    this._still = (s0.fl & (FL.REST | FL.AIM)) !== 0 && (!s1 || (s1.fl & (FL.REST | FL.AIM)) !== 0);
    o.d = s0.d; o.sc = s0.sc; o.g = s0.g; if (s0.a === s0.a) o.a = s0.a; if (s0.rl >= 0) o.rl = s0.rl;

    if (k <= s0.k || !s1) {
      // before the first sample, or past the last one: coast briefly on its velocity, then hold
      let e = (k - s0.k) / 1000;
      if (e < 0) e = 0;
      if (e > 0) { starved = true; if (e > EXTRAPOLATE_MS / 1000) e = EXTRAPOLATE_MS / 1000; }
      const still = (s0.fl & (FL.REST | FL.AIM)) !== 0;
      if (still) e = 0;
      const air = (s0.fl & FL.AIR) !== 0;
      for (let a = 0; a < 3; a++) { o.p[a] = s0.p[a] + s0.v[a] * e; o.v[a] = still ? 0 : s0.v[a]; }
      if (air) { o.p[1] += 0.5 * G * e * e; o.v[1] += G * e; }
      quatMul(quatFromSpin(s0.w[0], s0.w[1], s0.w[2], e, this._qa), s0.q, o.q);
      o.fl = s0.fl;
    } else {
      // Tw: the time between the two updates on the sender's clock. T: the game time that passed in it, which is
      // less when the sender's frames were long (the game does at most 50 ms of work a frame). The velocities are
      // per second of game time, so the curve is built with T and played back over Tw.
      let Tw = (s1.k - s0.k) / 1000, u = (k - s0.k) / (s1.k - s0.k);
      let T = Math.max(0, Math.min(Tw, (s1.sk - s0.sk) / 1000));
      // (their phone stood still for the front of this stretch: `still` while the picture is in that part of it)
      const still = live >= 0 && (live < 1 || k < s1.k - live);
      if (live >= 1 && !still) { u = (k - (s1.k - live)) / live; Tw = T = live / 1000; }
      const t = u * T;
      const dx = s1.p[0] - s0.p[0], dy = s1.p[1] - s0.p[1], dz = s1.p[2] - s0.p[2], d2 = dx * dx + dy * dy + dz * dz;
      const far = MAX_SPEED * T + 1;
      if (still) {
        for (let a = 0; a < 3; a++) { o.p[a] = s0.p[a]; o.v[a] = 0; }
        o.q[0] = s0.q[0]; o.q[1] = s0.q[1]; o.q[2] = s0.q[2]; o.q[3] = s0.q[3];
      } else if ((s1.fl & FL.JUMP) || d2 > JUMP_M * JUMP_M || d2 > far * far) {
        // out of a cave: stay, then be there
        for (let a = 0; a < 3; a++) { o.p[a] = s0.p[a]; o.v[a] = 0; }
        o.q[0] = s0.q[0]; o.q[1] = s0.q[1]; o.q[2] = s0.q[2]; o.q[3] = s0.q[3];
        this._fix[0] = 0; this._fix[1] = 0; this._fix[2] = 0;
      } else {
        if (s1.fl & FL.IMPACT) {
          // s1 was taken just after a bounce, so its velocity belongs to the way out, not the way in.
          // A parabola from s0 with s0's velocity that ends at s1: exact for a tyre in the air.
          for (let a = 0; a < 3; a++) {
            const d = s1.p[a] - s0.p[a], c = d - s0.v[a] * T;
            o.p[a] = s0.p[a] + s0.v[a] * T * u + c * u * u;
            o.v[a] = (s0.v[a] * T + 2 * c * u) / Tw;
          }
        } else {
          // cubic through both positions and both velocities
          const u2 = u * u, u3 = u2 * u;
          const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
          const d00 = 6 * u2 - 6 * u, d10 = 3 * u2 - 4 * u + 1, d01 = -d00, d11 = 3 * u2 - 2 * u;
          for (let a = 0; a < 3; a++) {
            o.p[a] = h00 * s0.p[a] + h10 * T * s0.v[a] + h01 * s1.p[a] + h11 * T * s1.v[a];
            o.v[a] = (d00 * s0.p[a] + d01 * s1.p[a] + T * (d10 * s0.v[a] + d11 * s1.v[a])) / Tw;
          }
        }
        // orientation: turn s0 at the measured spin (which changes evenly from s0's to s1's), then close
        // whatever small difference is left by the time we reach s1
        const w0 = s0.w, w1 = (s1.fl & FL.IMPACT) ? s0.w : s1.w;
        const a2 = T > 1e-6 ? t * t / (2 * T) : 0, a1 = t - a2;                     // integral of the blend up to t
        const sx = w0[0] * a1 + w1[0] * a2, sy = w0[1] * a1 + w1[1] * a2, sz = w0[2] * a1 + w1[2] * a2;
        const ex = (w0[0] + w1[0]) * T / 2, ey = (w0[1] + w1[1]) * T / 2, ez = (w0[2] + w1[2]) * T / 2;
        const qa = quatMul(quatFromSpin(sx, sy, sz, 1, this._qa), s0.q, this._qb);     // where spin alone has taken it
        const qe = quatMul(quatFromSpin(ex, ey, ez, 1, this._qa), s0.q, this._qc);     // where spin alone would end
        // what is left over at the end: c = s1.q * inverse(qe)
        this._qd[0] = -qe[0]; this._qd[1] = -qe[1]; this._qd[2] = -qe[2]; this._qd[3] = qe[3];
        const c = quatMul(s1.q, this._qd, this._qa);
        quatNormalize(quatMul(quatFraction(c, u, this._qd), qa, o.q));
      }
      o.fl = u < 1 ? (s0.fl & ~FL.IMPACT) : s1.fl;
    }

    // After a gap the truth can be a little way from where we coasted to: close that distance over a few frames
    // instead of in one.
    if (this._wasStarved && !starved && o.ok) {
      // (where coasting would have put it now, less where it really is)
      const adv = (k - this._lastK) / 1000;
      const fx = this._lastP0 + this._lastV0 * adv - o.p[0], fy = this._lastP1 + this._lastV1 * adv - o.p[1], fz = this._lastP2 + this._lastV2 * adv - o.p[2];
      if (fx * fx + fy * fy + fz * fz < 25) { this._fix[0] = fx; this._fix[1] = fy; this._fix[2] = fz; }
    }
    const keep = Math.exp(-dtMs * 0.012);
    for (let a = 0; a < 3; a++) { this._fix[a] *= keep; o.p[a] += this._fix[a]; }
    this._lastP0 = o.p[0]; this._lastP1 = o.p[1]; this._lastP2 = o.p[2];
    this._lastV0 = o.v[0]; this._lastV1 = o.v[1]; this._lastV2 = o.v[2]; this._lastK = k;
    this._wasStarved = starved;
    if (starved || held) st.starvedFrames++;
    o.starved = starved || held; o.k = k; o.ok = true;
    return o;
  }

  /** For the diagnostics panel. */
  report() {
    const s = this.stats;
    return { samples: this.buf.length, refused: s.refused, delayMs: Math.round(s.delayMs), jitterMs: +s.jitterMs.toFixed(1), peakLateMs: Math.round(this.peak), aheadMs: Math.round(s.aheadMs),
      rate: +s.rate.toFixed(3), received: s.received, late: s.late, duplicate: s.duplicate, starvedFrames: s.starvedFrames, frames: s.frames, snaps: s.snaps,
      recording: this.recording, behindMs: Math.round(s.behindMs), holds: s.holds, heldFrames: s.heldFrames, lost: s.lost, skippedMs: Math.round(s.skippedMs) };
  }
}

// ------------------------------------------------------------------ things that happened (a bounce, a splash, an award)
// These travel on the path that must arrive, stamped with the sender's clock, and are played when the picture
// (which runs a little behind) reaches that moment: the thud is heard as the tyre is seen to land.

// bounce, splash, rim strike, award, hoop taken; and what the tyre did to the hill (propSync.js):
// contacts, outcomes (what broke), where the animals near it are, where the plane is; why the run was called over
// (d, 1.25: game/runEnd.js END_SAY, by number)
const isEventKind = (e) => e === 'b' || e === 's' || e === 'r' || e === 'a' || e === 'h' || e === 'c' || e === 'o' || e === 'n' || e === 'f' || e === 'v' || e === 'd';
const mustHappen = (e) => e === 'h' || e === 'c' || e === 'o';       // these change the game, so they are acted on however late
const word = (v, max) => (typeof v === 'string' ? v.slice(0, max).replace(/[^\w]/g, '') : '');
const range = (v, lo, hi, or) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);

/** An event from the network, with every field checked. Returns a new plain object, or null. */
export function cleanEvent(m) {
  if (!m || typeof m !== 'object' || !isEventKind(m.e)) return null;
  if (typeof m.k !== 'number' || !Number.isFinite(m.k) || m.k < 0 || m.k > 4e9) return null;
  const ev = { e: m.e, k: m.k };
  if (m.e === 'c') { const c = cleanContacts(m.c); if (!c) return null; ev.c = c; return ev; }
  if (m.e === 'o') { const o = cleanOutcome(m); if (!o) return null; ev.ty = o.ty; ev.id = o.id; ev.w = o.w; ev.a = o.a; return ev; }
  if (m.e === 'n') { const a = cleanAnimals(m.a); if (!a) return null; ev.a = a; return ev; }
  if (m.e === 'f') { if (typeof m.s !== 'number' || !(m.s >= 0 && m.s <= 1)) return null; ev.s = m.s; return ev; }
  if (m.e === 'd') { if (m.w !== 0 && m.w !== 1 && m.w !== 2) return null; ev.w = m.w; return ev; }
  if (m.e === 'v') { if (typeof m.t !== 'number' || !(m.t >= 0 && m.t <= 36000)) return null; ev.t = m.t; return ev; }
  if (m.e === 'h') {
    if (typeof m.id !== 'string' || !/^[\w-]{1,24}$/.test(m.id)) return null;      // (hoop ids look like "trig-t1")
    ev.id = m.id;
    return ev;
  }
  if (m.e === 'a') {
    ev.kind = word(m.kind, 24);
    ev.label = typeof m.label === 'string' ? m.label.slice(0, 60) : '';
    ev.pts = Math.round(range(m.pts, -100000, 100000, 0));
    ev.combo = typeof m.combo === 'string' ? m.combo.slice(0, 24) : '';
    ev.own = m.own === 1 || m.own === true;
    ev.cc = Number.isInteger(m.cc) && m.cc >= 0 && m.cc <= 60 ? m.cc : 0;     // the chain's count (for the chime), 0 if none
    return ev;
  }
  ev.i = range(m.i, 0, 1.5, 0.5);
  if (m.e === 'b') { ev.h = range(m.h, 0, 50, 0); ev.g = word(m.g, 20); }
  if (m.e === 's' && m.q === 1) ev.q = 1;                                    // (quiet: a paddy, no toast)
  return ev;
}

export class EventQueue {
  /** max: how many wait before the ones that only decorate start making way; cap: the most it will ever hold. */
  // (cap: never under 512 unless asked for: a heavy tyre through a fence line breaks fifty wires in a fifth of a
  // second, so must-happen events can come far faster than "a few a second" in a burst)
  constructor(max = 192, cap = Math.max(max * 8, 512)) { this.max = max; this.cap = Math.max(max, cap); this.q = []; this.stats = { received: 0, played: 0, dropped: 0, refused: 0, lost: 0 }; }
  get length() { return this.q.length; }
  reset() { this.q.length = 0; const st = this.stats; st.received = 0; st.played = 0; st.dropped = 0; st.refused = 0; st.lost = 0; }
  /** Change how many may wait (a recording played well behind has more waiting for it than a live picture). */
  limit(max, cap = Math.max(max * 8, 512)) { this.max = max; this.cap = Math.max(max, cap); }
  /** From the network. Returns false if it was not kept. */
  push(m) {
    const ev = cleanEvent(m);
    if (!ev) { this.stats.refused++; return false; }
    const q = this.q, st = this.stats, must = mustHappen(ev.e);
    if (q.length >= this.max) {
      // Full (the picture has stalled and events are piling up). What only decorates (a thud, where the sheep are)
      // makes way first, the one furthest in the future; what must happen is never turned away for one of those.
      let far = -1;
      for (let i = 0; i < q.length; i++) if (!mustHappen(q[i].e) && (far < 0 || q[i].k > q[far].k)) far = i;
      if (!must) {
        if (far < 0 || q[far].k <= ev.k) { st.refused++; return false; }
        q.splice(far, 1); st.refused++;
      } else if (far >= 0) { q.splice(far, 1); st.refused++; }
      else if (q.length >= this.cap) {
        // nothing but things that must happen, up to the hard limit (a broken sender): the one furthest in the future
        // makes way, so that stamping events years ahead cannot shut out real ones. Counted: the hills may now differ.
        let f2 = 0;
        for (let i = 1; i < q.length; i++) if (q[i].k > q[f2].k) f2 = i;
        st.lost++;
        if (q[f2].k <= ev.k) return false;
        q.splice(f2, 1);
      }
      // (otherwise it grows past max: must-happen events are a few a second, and the cap is 8 times max)
    }
    st.received++;
    q.push(ev);
    return true;
  }
  /** The round is over or the picture is gone: hand over what must still happen (fn(ev)), and forget the rest. */
  flush(fn) {
    const q = this.q;
    for (let i = 0; i < q.length; i++) if (mustHappen(q[i].e)) { this.stats.played++; fn(q[i], 0); }
    q.length = 0;
  }
  /** Call fn(ev, lateMs) for each event whose moment (k) the picture has reached. Older than tooLateMs: dropped unplayed. */
  play(k, tooLateMs, fn) {
    const q = this.q;
    for (let i = 0; i < q.length; i++) {
      const ev = q[i];
      if (ev.k > k) continue;
      q.splice(i--, 1);
      if (k - ev.k > tooLateMs && !mustHappen(ev.e)) { this.stats.dropped++; continue; }
      this.stats.played++;
      fn(ev, k - ev.k);
    }
  }
}
