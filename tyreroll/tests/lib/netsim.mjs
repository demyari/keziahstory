// A tyre whose true path is known exactly at every instant, a lossy jittery link, and the two ways of drawing
// the other player's tyre (the way v1.15 did it, and js/net/playout.js), so they can be measured against the truth.
import { Playout, FL } from '../../js/net/playout.js';

/** Seeded random numbers (mulberry32): the same link behaves the same on every run. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A tyre of radius R rolling and bouncing down a slope at about `speed` m/s. truth(tSeconds) is exact. */
export function makeTruth({ speed = 18, R = 0.33, bounce = 4.5, restitution = 0.7, slope = -0.12 } = {}) {
  // vertical motion: a row of parabolas over a sloping ground line, each bounce a little lower than the last
  const arcs = []; let t0 = 0.3, vy = bounce;
  const g = 9.81;
  while (t0 < 30) {
    const dur = 2 * vy / g;
    if (dur < 0.12) { vy = bounce * 0.9; }            // a new kick (a bump in the paddock) once it has settled
    arcs.push({ t0, t1: t0 + 2 * vy / g, vy });
    t0 += 2 * vy / g; vy *= restitution;
  }
  const ground = (x) => 100 + slope * x;
  return function truth(t) {
    const x = speed * t + 2 * Math.sin(t * 0.7), vx = speed + 1.4 * Math.cos(t * 0.7);
    const z = 3 * Math.sin(t * 0.5), vz = 1.5 * Math.cos(t * 0.5);
    let h = 0, vh = 0, air = false, impactAt = -1;
    for (const a of arcs) {
      if (t >= a.t0 && t < a.t1) { const s = t - a.t0; h = a.vy * s - 0.5 * g * s * s; vh = a.vy - g * s; air = true; impactAt = a.t0; break; }
      if (t >= a.t1) impactAt = a.t1;
    }
    const y = ground(x) + R + h, vyW = slope * vx + vh;
    const v = Math.hypot(vx, vz);
    // rolling: spin about the axis across the direction of travel, at speed / R
    const ang = -(speed * t + 2 * Math.sin(t * 0.7)) / R;              // turned through, about +z (exact for travel along x)
    const q = [0, 0, Math.sin(ang / 2), Math.cos(ang / 2)];
    const w = [0, 0, -vx / R];
    return { t, p: [x, y, z], v: [vx, vyW, vz], q, w, air, impactAt, speed: v };
  };
}

/**
 * What the sender puts on the wire: a sample about every sendMs (frames wobble), and the first frame after a
 * bounce flagged as an impact. Times are the sender's own clock in ms.
 */
export function makeSamples(truth, { seconds = 12, sendMs = 33, frameMs = 16.7, seed = 1 } = {}) {
  const r = rng(seed), out = [];
  let t = 0, acc = 0, lastImpact = -1;
  while (t < seconds) {
    const dt = frameMs * (0.85 + 0.3 * r()) / 1000;
    t += dt; acc += dt * 1000;
    const s = truth(t);
    const impact = s.impactAt > lastImpact && s.impactAt >= 0;
    if (impact) lastImpact = s.impactAt;
    if (acc >= sendMs || impact) {
      acc = 0;
      out.push({ k: Math.round(t * 1000), p: s.p.map((x) => +x.toFixed(3)), v: s.v.map((x) => +x.toFixed(2)), q: s.q.map((x) => +x.toFixed(4)), w: s.w.map((x) => +x.toFixed(2)), fl: (s.air ? FL.AIR : 0) | (impact ? FL.IMPACT : 0) });
    }
  }
  return out;
}

/**
 * Carry samples over a link. Returns [{ at (receiver clock, ms), s }] in arrival order.
 * ordered: a reliable ordered channel (TCP, or the old data channel): a lost packet is resent after `rto` ms and
 * everything behind it waits. Otherwise lost packets are simply gone and late ones arrive out of order.
 */
export function carry(samples, { delay = 40, jitter = 15, loss = 0.02, burstEvery = 0, burstMs = 0, ordered = false, rto = 250, clockSkew = 123456, seed = 2 } = {}) {
  const r = rng(seed), out = [];
  let release = 0;
  for (const s of samples) {
    let lat = delay + jitter * (r() + r() - 1) * 1.0 + (r() < 0.05 ? jitter * 2 * r() : 0);
    if (burstEvery && Math.floor(s.k / burstEvery) !== Math.floor((s.k - 40) / burstEvery)) lat += burstMs;       // a stall on the link now and then
    const lost = r() < loss;
    if (ordered) {
      if (lost) lat += rto;
      let at = s.k + Math.max(1, lat);
      if (at < release) at = release;         // waits behind the one in front
      release = at;
      out.push({ at: at + clockSkew, s });
    } else if (!lost) out.push({ at: s.k + Math.max(1, lat) + clockSkew, s });
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

/** The v1.15 way: stamp on arrival, draw 1.9 gaps in the past (150 to 600 ms), straight lines, shortest-arc turn. */
export class OldGhost {
  constructor() { this.buf = []; this.gap = 0; }
  push(s, now) {
    const b = this.buf;
    if (b.length) { const gap = Math.min(1000, now - b[b.length - 1].t); this.gap = this.gap ? this.gap * 0.9 + gap * 0.1 : gap; }
    b.push({ t: now, s }); if (b.length > 40) b.shift();
  }
  update(now) {
    const b = this.buf; if (!b.length) return null;
    const at = now - Math.min(600, Math.max(150, (this.gap || 90) * 1.9));
    let i = b.length - 1; while (i > 0 && b[i - 1].t > at) i--;
    const s1 = b[i], s0 = b[Math.max(0, i - 1)];
    const f = s1.t > s0.t ? Math.min(1, Math.max(0, (at - s0.t) / (s1.t - s0.t))) : 1;
    const p = [0, 1, 2].map((a) => s0.s.p[a] + (s1.s.p[a] - s0.s.p[a]) * f);
    // shortest-arc blend of the two orientations
    let q0 = s0.s.q, q1 = s1.s.q, dot = q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3];
    if (dot < 0) { q1 = q1.map((x) => -x); dot = -dot; }
    const th = Math.acos(Math.min(1, dot)), sn = Math.sin(th);
    const a = sn > 1e-6 ? Math.sin((1 - f) * th) / sn : 1 - f, c = sn > 1e-6 ? Math.sin(f * th) / sn : f;
    const q = q0.map((x, j) => x * a + q1[j] * c);
    return { p, q, k: s0.s.k + (s1.s.k - s0.s.k) * f };      // k: the sender time this picture corresponds to
  }
}

const angleBetween = (qa, qb) => { const d = Math.abs(qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3]); return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; };

/**
 * Play a delivery list through a drawer at 60 frames a second and measure what a watcher would see.
 *   posRms / posMax   how far the drawn tyre is from where the real one was at the moment being shown (m)
 *   stepWorst         the worst single-frame error in how far the tyre moved, compared with the truth (m):
 *                     a stall followed by a lurch shows up here
 *   stalls            frames in which a moving tyre did not move at all
 *   backwards         frames in which it went back along its path
 *   spinMax           the worst error in how far the wheel turned in one frame (degrees)
 *   behindMs          how far in the past the picture is, on average
 */
export function watch(deliveries, truth, kind, link, { seconds = 12, skew = 123456, warmup = 1.5 } = {}) {
  const drawer = kind === 'old' ? new OldGhost() : new Playout(link);
  let di = 0, prev = null, prevTrue = null;
  const m = { posSq: 0, n: 0, posMax: 0, stepWorst: 0, stalls: 0, backwards: 0, spinMax: 0, behind: 0, frames: 0 };
  for (let now = skew; now < skew + seconds * 1000; now += 1000 / 60) {
    while (di < deliveries.length && deliveries[di].at <= now) { const d = deliveries[di++]; drawer.push(d.s, d.at); }
    let o = drawer.update(now);
    if (kind !== 'old') o = o.ok ? { p: o.p.slice(), q: o.q.slice(), k: o.k } : null;
    if (!o) continue;
    const local = (now - skew) / 1000;
    if (local < warmup) { prev = o; prevTrue = truth(o.k / 1000); continue; }
    const tr = truth(o.k / 1000);
    const e = Math.hypot(o.p[0] - tr.p[0], o.p[1] - tr.p[1], o.p[2] - tr.p[2]);
    m.posSq += e * e; m.n++; if (e > m.posMax) m.posMax = e;
    m.behind += (now - skew) - o.k; m.frames++;
    if (prev) {
      // what the eye sees: how far it moved this frame, against how far the real tyre moves in a frame
      const moved = Math.hypot(o.p[0] - prev.p[0], o.p[1] - prev.p[1], o.p[2] - prev.p[2]);
      const real = truth(local).speed / 60;
      if (Math.abs(moved - real) > m.stepWorst) m.stepWorst = Math.abs(moved - real);
      if (moved < real * 0.05) m.stalls++;
      if (o.k < prev.k - 0.01) m.backwards++;
      const turned = angleBetween(o.q, prev.q), realTurn = angleBetween(tr.q, prevTrue.q);
      if (Math.abs(turned - realTurn) > m.spinMax) m.spinMax = Math.abs(turned - realTurn);
    }
    prev = o; prevTrue = tr;
  }
  return { posRms: Math.sqrt(m.posSq / Math.max(1, m.n)), posMax: m.posMax, stepWorst: m.stepWorst, stalls: m.stalls, backwards: m.backwards, spinMax: m.spinMax, behindMs: m.behind / Math.max(1, m.frames), frames: m.frames, drawer };
}

/** The links the game meets. */
export const LINKS = {
  wifi: { label: 'same Wi-Fi', net: { delay: 8, jitter: 6, loss: 0.005 }, sendOld: 80, link: 'lan' },
  direct: { label: 'direct, mobile data', net: { delay: 60, jitter: 30, loss: 0.03 }, sendOld: 80, link: 'direct' },
  directBad: { label: 'direct, poor signal', net: { delay: 90, jitter: 60, loss: 0.10 }, sendOld: 80, link: 'direct' },
  relay: { label: 'relayed (public broker)', net: { delay: 150, jitter: 60, loss: 0.02, ordered: true, rto: 300, burstEvery: 3000, burstMs: 250 }, sendOld: 120, link: 'relay' },
};
