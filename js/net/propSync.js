// Two-player: what the thrower's tyre did to the hill, so the watcher's hill ends up the same.
//
// Three things travel, all stamped with the sender's clock and acted on when the watcher's (delayed) picture of the
// tyre reaches that moment:
//   contacts  ('c')  every touch between the tyre and a thing, added up per thing per send. The watcher puts each one
//                    through that thing's own onContact(), so wires stretch, bales slide and sheep tumble by the same
//                    code that moved them on the thrower's phone.
//   outcomes  ('o')  what broke (a wire, a post, a gate, something smashed, blown up, squashed, toppled, an animal
//                    burst, a tree felled). While it is watching (props.puppet), this phone never decides by itself
//                    that something has broken: it is told.
//   animals   ('n')  where the animals near the tyre are (they wander by themselves, differently on each phone).
//   the plane ('f')  how far round its loop the top-dressing plane is (each phone flies it on its own clock).
//
// Fire is part of it: watching, nothing catches by itself; each thing the thrower's fire reaches is an outcome.
// What follows from an outcome by the clock alone (a lit thing burning down to a charred heap, the plane falling out
// of the sky) is not sent: both phones work it out the same. A fuse runs on each phone (its length from the hill's
// seeded generator, so it may differ by a third of a second), but a watching phone still waits to be told before the
// thing blows, and the explosion it is told about lights nothing by itself.
//
// Everything read from the network is checked here before it is used (CLAUDE.md rule 18). No three.js, no DOM.

export const REC = 16;              // numbers in one contact record
export const MAX_RECS = 12;         // records in one message
export const ANIMAL_REC = 4;        // id, x, z, yaw
export const MAX_ANIMALS = 12;

// record layout
const ID = 0, N = 1, J = 2, F = 3, PEN = 4, RS = 5, PX = 6, PY = 7, PZ = 8, NX = 9, NY = 10, NZ = 11, TVY = 12, CX = 13, CZ = 14, FLAGS = 15;
const BROKEN = 1, HAS_CENTRE = 2;
export const HILL = 1100;           // nothing on the hill is further out than this (m): the land is 2048 m square
const HIGH = 1500;                  // ... or higher or lower than this
const REACH = 3;                    // a contact point this far from the thing it claims to touch is refused (m)
const NEAR = 20;                    // a contact this far from where the watched tyre is drawn is refused (m) ...
const LATE_MS = 2000, SLACK_MS = 120; // ... or, played late, from where it was drawn at the time (looked up in its Trail, up to 2 s back)
const TELEPORT = 30;                // two drawn places of the watched tyre further apart than this are a jump, not a path (m)
const FETCH = 40;                   // a thing this far from where the message says it is, is not fetched there (m)
const HERD = 120;                   // animals are led about only this near the watched tyre (m)

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;

/** Where a collider is, for the kinds that move (0 = it has no single centre). */
function centreOf(c, out) {
  if (c.type === 'sphere' || c.type === 'box') { out.x = c.cx; out.z = c.cz; return true; }
  if (c.type === 'cylinder') { out.x = c.x; out.z = c.z; return true; }
  return false;
}
const _ctr = { x: 0, z: 0 };

/**
 * The thrower's side: adds up the tyre's contacts between sends.
 *   body.onPropContact = (c, info) => tap.add(c, info)      (every 1 ms substep in contact: no allocation)
 *   tap.take() -> flat array of records, or null if nothing was touched
 */
export class ContactTap {
  constructor(max = MAX_RECS * 2) {
    this.recs = [];
    for (let i = 0; i < max; i++) this.recs.push({ c: null, n: 0, J: 0, F: 0, pen: 0, rs: 0, px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0, tvy: 0 });
    this.used = 0;
    this.dropped = 0;               // contacts with more things at once than there is room for
  }

  add(c, info) {
    const Fi = info.force;
    if (!(Fi > 0) || !c || !(c.id > 0)) return;
    let r = null;
    for (let i = 0; i < this.used; i++) if (this.recs[i].c === c) { r = this.recs[i]; break; }
    if (!r) {
      if (this.used >= this.recs.length) { this.dropped++; return; }
      r = this.recs[this.used++];
      r.c = c; r.n = 0; r.J = 0; r.F = 0; r.pen = 0; r.rs = 0; r.nx = 0; r.ny = 0; r.nz = 0; r.tvy = 0;
    }
    const Ji = info.impulse > 0 ? info.impulse : Fi * (info.dt > 0 ? info.dt : 0.001);
    r.n++; r.J += Ji;
    if (Fi > r.F) r.F = Fi;
    if (info.penetration > r.pen) r.pen = info.penetration;
    if (info.relSpeed > r.rs) r.rs = info.relSpeed;
    const p = info.point, n = info.normal, tv = info.tyreVelocity;
    if (p) { r.px = p.x; r.py = p.y; r.pz = p.z; }
    if (n) { r.nx += n.x * Ji; r.ny += n.y * Ji; r.nz += n.z * Ji; }
    if (tv && tv.y < r.tvy) r.tvy = tv.y;
  }

  /** Everything since the last take(), as numbers ready to send. Returns null if there is nothing. */
  take() {
    if (!this.used) return null;
    const out = [];
    for (let i = 0; i < this.used; i++) {
      const r = this.recs[i], c = r.c;
      r.c = null;
      const nl = Math.hypot(r.nx, r.ny, r.nz);
      // (a touch so light that it rounds to nothing is no news: sent as 0 it would have the whole message refused)
      const Jr = r2(r.J), Fr = Math.round(r.F);
      if (!(nl > 0) || !(Jr > 0) || !(Fr > 0)) continue;
      const has = centreOf(c, _ctr);
      out.push(c.id, r.n, Jr, Fr, r3(r.pen), r2(Math.max(0, r.rs)), r2(r.px), r2(r.py), r2(r.pz),
        r3(r.nx / nl), r3(r.ny / nl), r3(r.nz / nl), r2(r.tvy), has ? r2(_ctr.x) : 0, has ? r2(_ctr.z) : 0, (c.broken ? BROKEN : 0) | (has ? HAS_CENTRE : 0));
    }
    this.used = 0;
    return out.length ? out : null;
  }

  reset() { for (let i = 0; i < this.used; i++) this.recs[i].c = null; this.used = 0; this.dropped = 0; }
}

/** Contact records from the network, each number checked. Returns a new array, or null if any of it is wrong. */
export function cleanContacts(a) {
  if (!Array.isArray(a) || a.length < REC || a.length > REC * MAX_RECS || a.length % REC) return null;
  const out = new Array(a.length);
  for (let i = 0; i < a.length; i++) if (!fin(a[i])) return null;
  for (let o = 0; o < a.length; o += REC) {
    const id = a[o + ID], n = a[o + N], fl = a[o + FLAGS];
    if (!Number.isInteger(id) || id < 1 || id > 1e6) return null;
    if (!Number.isInteger(n) || n < 1 || n > 1000) return null;
    if (!Number.isInteger(fl) || fl < 0 || fl > 3) return null;
    if (!(a[o + J] > 0) || a[o + J] > 1e6 || !(a[o + F] > 0) || a[o + F] > 1e8) return null;
    if (a[o + PEN] < 0 || a[o + PEN] > 5 || a[o + RS] < 0 || a[o + RS] > 500 || Math.abs(a[o + TVY]) > 500) return null;
    if (Math.abs(a[o + PX]) > HILL || Math.abs(a[o + PZ]) > HILL || Math.abs(a[o + CX]) > HILL || Math.abs(a[o + CZ]) > HILL || Math.abs(a[o + PY]) > HIGH) return null;
    const nl = Math.hypot(a[o + NX], a[o + NY], a[o + NZ]);
    if (!(nl > 0.9 && nl < 1.1)) return null;
    for (let k = 0; k < REC; k++) out[o + k] = a[o + k];
    out[o + NX] /= nl; out[o + NY] /= nl; out[o + NZ] /= nl;
  }
  return out;
}

// one info object for every replayed contact (the handlers copy what they keep)
const _info = { force: 0, impulse: 0, dt: 0.001, relSpeed: 0, penetration: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 },
  tyreVelocity: { x: 0, y: 0, z: 0 }, collider: null, replay: true };

/** How far (x, z) is outside the collider's footprint as this phone has it (0 = on it). */
function outside(c, x, z) {
  if (!fin(c._minx)) return 0;
  const dx = Math.max(c._minx - x, 0, x - c._maxx), dz = Math.max(c._minz - z, 0, z - c._maxz);
  return Math.hypot(dx, dz);
}

/**
 * Where the watched tyre has been drawn over the last few seconds: a ring of places and times, nothing made per frame.
 * A contact that is played late is checked against this, so the sender's own time stamp cannot widen the check:
 * however late a message claims to be, it can only touch what was beside the path the tyre was really drawn along.
 */
export class Trail {
  constructor(n = 128, everyMs = 30) {
    this.n = n; this.every = everyMs; this.i = 0; this.last = -Infinity;
    this.x = new Float64Array(n); this.z = new Float64Array(n); this.t = new Float64Array(n).fill(-Infinity);
  }
  clear() { this.t.fill(-Infinity); this.last = -Infinity; this.i = 0; }
  /** Each frame: the tyre is drawn at (x, z) and the picture is at time t (ms). */
  push(x, z, t) {
    if (!(x === x && z === z && t === t)) return;
    if (t < this.last) this.clear();                    // (the clock went back: a new round)
    if (t - this.last < this.every) return;
    this.x[this.i] = x; this.z[this.i] = z; this.t[this.i] = t; this.last = t;
    this.i = (this.i + 1) % this.n;
  }
  /**
   * Was the tyre drawn within r of (x, z) at any time from `ms` before t up to t? Between two drawn places it is taken
   * to have gone straight (frames can be far apart on a slow phone), unless they are a teleport apart (a cave).
   */
  near(x, z, r, t, ms) {
    const from = t - ms, r2 = r * r, n = this.n;
    let px = 0, pz = 0, pt = -Infinity;
    for (let c = 0; c < n; c++) {
      const j = (this.i + c) % n, tj = this.t[j];            // oldest first
      if (tj === -Infinity) continue;
      const qx = this.x[j], qz = this.z[j];
      if (tj >= from && tj <= t) { const dx = qx - x, dz = qz - z; if (dx * dx + dz * dz <= r2) return true; }
      if (pt !== -Infinity && tj >= from && pt <= t) {
        const sx = qx - px, sz = qz - pz, len2 = sx * sx + sz * sz;
        if (len2 < TELEPORT * TELEPORT) {
          // the part of the straight line between them that falls inside the time asked about (a tyre that stood
          // still between the two was at that one place the whole time: neither end need be inside the time asked)
          const span = tj - pt, u0 = Math.max(0, (from - pt) / span), u1 = Math.min(1, (t - pt) / span);
          const u = len2 > 1e-6 ? Math.max(u0, Math.min(u1, ((x - px) * sx + (z - pz) * sz) / len2)) : u0;
          const dx = px + sx * u - x, dz = pz + sz * u - z;
          if (dx * dx + dz * dz <= r2) return true;
        }
      }
      px = qx; pz = qz; pt = tj;
    }
    return false;
  }
}

/**
 * The watcher's side: put the thrower's contacts through this phone's things.
 * flat: from cleanContacts(). tyre: the watched tyre as this phone draws it now { x, z, vx, vz, k?, trail? } (null:
 * there is no picture of it, and every contact is refused). lateMs: how long ago the picture passed the moment the
 * contacts are stamped with. stats: { contacts, refused, skipped, moved }.
 * A contact has to be where the watched tyre is, or (played late) where it was drawn at the time, from tyre.trail at
 * picture time tyre.k: a message cannot reach across the hill and move things there, whatever time it claims.
 * While props.puppet is set nothing breaks by itself here (see applyOutcome); a thing that is out of the way on this
 * phone (in the air, lying flat) while the thrower's tyre is still pushing on it is counted (skipped).
 */
export function replayContacts(props, flat, tyre, stats, lateMs = 0) {
  const late = lateMs > 0 ? lateMs : 0, trail = tyre && late > 0 && late <= LATE_MS && tyre.trail && tyre.k === tyre.k ? tyre.trail : null;
  for (let o = 0; o < flat.length; o += REC) {
    const id = flat[o + ID], fl = flat[o + FLAGS];
    const c = props.colliders[id - 1];
    if (!c || c.id !== id || typeof c.onContact !== 'function') { stats.refused++; continue; }
    const px = flat[o + PX], py = flat[o + PY], pz = flat[o + PZ];
    // (late: where the picture was `late` ago, give or take a few frames; not everywhere it has been since. Late by
    // less than those few frames, "then" includes now: where the tyre is drawn in this very frame, which the trail may
    // not hold yet, since it keeps one place every 30 ms)
    if (!tyre || !(trail ? trail.near(px, pz, NEAR, tyre.k - late + SLACK_MS, 2 * SLACK_MS) || (late <= SLACK_MS && Math.hypot(px - tyre.x, pz - tyre.z) <= NEAR)
      : late === 0 && Math.hypot(px - tyre.x, pz - tyre.z) <= NEAR)) { stats.refused++; continue; }
    const mover = c._a || (c._o && Number.isFinite(c.mass)) || c.air;
    if (mover && (fl & HAS_CENTRE)) {
      // it moves by itself or has been shoved: it is where the thrower's phone says it is
      const cx = flat[o + CX], cz = flat[o + CZ];
      if (Math.hypot(px - cx, pz - cz) > REACH + 4) { stats.refused++; continue; }
      const has = centreOf(c, _ctr), off = has ? Math.hypot(_ctr.x - cx, _ctr.z - cz) : 0;
      // (a thing that is nowhere near there on this phone is not fetched: the plane keeps to its loop, see putPlane)
      if (off > FETCH && !c.air) { stats.refused++; continue; }
      if (has && off > 0.4) {
        if (c._a && props.animals && props.animals.put) { props.animals.put(c._a, cx, cz); stats.moved++; }
        else if (c._o && props.stuff && props.stuff.put) { props.stuff.put(c._o, cx, cz); stats.moved++; }
        else if (c.air && props.extras && props.extras.putPlane) { if (props.extras.putPlane(c, cx, cz)) stats.moved++; }
      }
    } else if (outside(c, px, pz) > REACH) { stats.refused++; continue; }      // (not the same thing on both phones)
    if (c.broken) { if (!(fl & BROKEN)) stats.skipped++; continue; }
    const Fp = flat[o + F], Jt = flat[o + J];
    _info.force = Fp; _info.impulse = Jt;
    // a square pulse as high as the real one's peak and with the same area
    _info.dt = Math.max(0.001, Math.min(flat[o + N] * 0.001, Jt / Fp));
    _info.relSpeed = flat[o + RS]; _info.penetration = flat[o + PEN];
    _info.point.x = px; _info.point.y = py; _info.point.z = pz;
    _info.normal.x = flat[o + NX]; _info.normal.y = flat[o + NY]; _info.normal.z = flat[o + NZ];
    _info.tyreVelocity.x = tyre.vx || 0; _info.tyreVelocity.y = flat[o + TVY]; _info.tyreVelocity.z = tyre.vz || 0;
    _info.collider = c;
    try { c.onContact(_info); stats.contacts++; } catch (e) { stats.refused++; }
  }
}

// ---------------------------------------------------------------------------------------------- outcomes
const STUFF_WHAT = ['smash', 'boom', 'squash', 'topple', 'zone', 'jack'];
const EXTRA_WHAT = ['plane', 'pop', 'loose', 'wreck'];          // (wreck: traffic.js, 1.17)
const KINDS = 'wpgtasefbrh';      // wire, post, gate, tree, animal burst, stuff, extras (plane, balloon), fire, animal alight (b), animal roasted, house (a building fell: wrecks.js)
const unit = (x, z) => { const l = Math.hypot(x, z); return l > 1e-6 ? [r3(x / l), r3(z / l)] : [1, 0]; };
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const one = (v) => Math.max(-1, Math.min(1, r3(+v || 0)));

/** The thrower's side: the part of a props event the other phone needs to end up the same (or null). */
export function outcomeOf(type, d) {
  const c = d && d.collider;
  if (type === 'wireBreak' && c && c.type === 'wire') {
    const dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-9 ? ((d.x - c.ax) * dx + (d.z - c.az) * dz) / l2 : 0.5;
    return { ty: 'w', id: c.id, a: [r3(Math.max(0, Math.min(1, t)))] };
  }
  if (type === 'postSnap' && c && c._post) return { ty: 'p', id: c.id, a: unit(c._post.sx || 0, c._post.sz || 0) };
  if (type === 'gateBurst' && c && c._gate) return { ty: 'g', id: c.id, a: [] };
  if (type === 'treeFelled' && c && c._t) return { ty: 't', id: c.id, a: unit(c._t.dx || 0, c._t.dz || 0) };
  if (d && d.exploded && c && c._a) return { ty: 'a', id: c.id, a: [] };
  if (type === 'stuff' && d && STUFF_WHAT.includes(d.what) && typeof d.id === 'string' && /^st\d{1,6}$/.test(d.id)) {
    const o = c && c._o;
    // (which way it fell, or which way the rig folded: the watcher's phone does not throw its own dice for it)
    const a = d.what === 'topple' && o && o.fall ? unit(o.fall.dx, o.fall.dz) : d.what === 'jack' && o && o.jk ? [o.jk.s < 0 ? -1 : 1] : [];
    return { ty: 's', id: +d.id.slice(2), w: d.what, a };
  }
  if (type === 'stuff' && d && d.what === 'collapse' && typeof d.id === 'string' && /^bd\d{1,5}$/.test(d.id)) return { ty: 'h', id: +d.id.slice(2), a: [one(d.dx), one(d.dz)] };
  if (type === 'planeDown' && c && c.air) return { ty: 'e', id: c.id, w: 'plane', a: [r5(Math.max(0, Math.min(1, +d.frac || 0))), one(d.nx), one(d.nz)] };
  if (type === 'traffic' && d.what === 'wreck' && c && c._veh) return { ty: 'e', id: c.id, w: 'wreck', a: [one(d.nx), one(d.nz)] };
  if (type === 'balloon' && c && (d.what === 'pop' || d.what === 'loose')) return { ty: 'e', id: c.id, w: d.what, a: d.what === 'loose' ? [one(d.nx), one(d.nz)] : [] };
  if (type === 'burn' && d && d.n > 0) return { ty: 'f', id: d.n, a: [] };
  if (type === 'animalFire' && c && c._a) return { ty: 'b', id: c.id, a: [] };
  if (type === 'roast' && c && c._a) return { ty: 'r', id: c.id, a: [] };
  return null;
}

/** An outcome from the network, checked. Returns { ty, id, w, a } or null. */
export function cleanOutcome(m) {
  if (!m || typeof m.ty !== 'string' || m.ty.length !== 1 || !KINDS.includes(m.ty)) return null;
  if (!Number.isInteger(m.id) || m.id < 1 || m.id > 1e6) return null;
  const a = Array.isArray(m.a) ? m.a : [];
  if (a.length > 3) return null;
  for (const v of a) if (!fin(v) || Math.abs(v) > 1.001) return null;
  const out = { ty: m.ty, id: m.id, w: '', a: [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0] };
  if (m.ty === 's') { if (!STUFF_WHAT.includes(m.w)) return null; out.w = m.w; }
  if (m.ty === 'e') { if (!EXTRA_WHAT.includes(m.w)) return null; out.w = m.w; }
  // a direction is made unit length here; none given (or nearly none) stays 0, 0 and the thing picks its own
  const dirAt = m.ty === 'p' || m.ty === 't' || m.ty === 'h' || (m.ty === 's' && m.w === 'topple') ? 0 : -1;
  if (dirAt >= 0) {
    const l = Math.hypot(out.a[dirAt], out.a[dirAt + 1]);
    if (l > 0.5) { out.a[dirAt] /= l; out.a[dirAt + 1] /= l; } else { out.a[dirAt] = 0; out.a[dirAt + 1] = 0; }
  }
  if (m.ty === 'w' || (m.ty === 'e' && m.w === 'plane')) { if (out.a[0] > 1) return null; if (out.a[0] < 0) { if (m.ty === 'e') return null; out.a[0] = 0; } }   // a place along the wire, or round the loop
  return out;
}

/**
 * The watcher's side: what broke there breaks here. Returns true if it did (false: it already had, or this phone has
 * no such thing). stats: { told, refused }.
 */
export function applyOutcome(props, ev, stats) {
  const c = ev.ty === 's' || ev.ty === 'f' || ev.ty === 'h' ? null : props.colliders[ev.id - 1];
  let did = null;                   // null = not a thing this phone knows; false = already so; true = forced now
  props._told = true;
  try {
  if (ev.ty === 'w') { if (c && c.type === 'wire' && props.fences) did = props.fences.forceBreak(c, ev.a[0]); }
  else if (ev.ty === 'p') { if (c && c._post && props.fences) did = props.fences.forceSnap(c, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'g') { if (c && c._gate && props.fences) did = props.fences.forceBurst(c); }
  else if (ev.ty === 't') { if (c && c._t && props.trees) did = props.trees.forceFell(c, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'a') { if (c && c._a && props.animals) did = props.animals.forcePop(c); }
  else if (ev.ty === 's') { const o = props.stuff && props.stuff.list[ev.id - 1]; if (o && o.id === ev.id) did = props.stuff.force(o, ev.w, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'e') {
    if (c && ev.w === 'wreck') { if (props.traffic) did = props.traffic.force(c, ev.w, ev.a[0], ev.a[1]); }
    else if (c && props.extras && props.extras.force) did = props.extras.force(c, ev.w, ev.a[0], ev.a[1], ev.a[2]);
  }
  else if (ev.ty === 'f') { if (props.fire && props.fire.forceIgnite) did = props.fire.forceIgnite(ev.id); }
  else if (ev.ty === 'h') { if (props.wrecks) did = props.wrecks.force(ev.id, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'b') { if (c && c._a && props.animals) did = props.animals.forceLight(c); }
  else if (ev.ty === 'r') { if (c && c._a && props.animals) did = props.animals.forceRoast(c); }
  } finally { props._told = false; }
  if (did === null) { stats.refused++; return false; }
  if (did) stats.told++;
  return !!did;
}

// ---------------------------------------------------------------------------------------------- animals
const GROUND_STATES = { graze: 1, walk: 1, flee: 1, freeze: 1, chase: 1, charge: 1 };
const _near = [];

/** The thrower's side: the animals on their feet within r of (x, z), nearest first, as [id, x, z, yaw, ...] (or null). */
export function nearbyAnimals(props, x, z, r = 45, max = MAX_ANIMALS) {
  const A = props.animals;
  if (!A || !A.list) return null;
  _near.length = 0;
  for (const a of A.list) {
    if (a.dead || a.hidden || !GROUND_STATES[a.state] || (a.collider && a.collider.broken)) continue;
    const dx = a.x - x, dz = a.z - z;
    if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    a._d2 = d2; _near.push(a);
  }
  if (!_near.length) return null;
  if (_near.length > max) { _near.sort((p, q) => p._d2 - q._d2); _near.length = max; }
  const out = [];
  for (const a of _near) out.push(a.collider.id, r2(a.x), r2(a.z), r2(a.yaw || 0));
  _near.length = 0;
  return out;
}

/** Animal positions from the network, checked. Returns a new array or null. */
export function cleanAnimals(a) {
  if (!Array.isArray(a) || a.length < ANIMAL_REC || a.length > ANIMAL_REC * MAX_ANIMALS || a.length % ANIMAL_REC) return null;
  const out = new Array(a.length);
  for (let o = 0; o < a.length; o += ANIMAL_REC) {
    const id = a[o], x = a[o + 1], z = a[o + 2], yaw = a[o + 3];
    if (!Number.isInteger(id) || id < 1 || id > 1e6 || !fin(x) || !fin(z) || !fin(yaw)) return null;
    if (Math.abs(x) > HILL || Math.abs(z) > HILL || Math.abs(yaw) > 100) return null;
    out[o] = id; out[o + 1] = x; out[o + 2] = z; out[o + 3] = yaw;
  }
  return out;
}

/** The watcher's side: walk this phone's animals to where the thrower's phone has them (only those near the watched tyre). */
export function steerAnimals(props, flat, stats, tyre) {
  const A = props.animals;
  if (!A || !A.steer) return;
  for (let o = 0; o < flat.length; o += ANIMAL_REC) {
    const c = props.colliders[flat[o] - 1];
    if (!c || !c._a || c._sys !== A || !tyre || !(Math.hypot(flat[o + 1] - tyre.x, flat[o + 2] - tyre.z) <= HERD)) { if (stats) stats.refused++; continue; }
    A.steer(c._a, flat[o + 1], flat[o + 2], flat[o + 3]);
  }
}

// ---------------------------------------------------------------------------------------------- the plane
/** The thrower's side: the traffic clock (s, two decimals; traffic.js), or -1 if there is no traffic. */
export function trafficClock(props) {
  const T = props.traffic;
  return T && Number.isFinite(T.t) ? Math.round(Math.min(36000, Math.max(0, T.t)) * 100) / 100 : -1;
}

/** The thrower's side: how far round its loop the plane is (0..1), or -1 if there is none in the air. */
export function planeFrac(props) {
  const E = props.extras;
  return E && E.planeFrac ? E.planeFrac() : -1;
}

// ---------------------------------------------------------------------------------------------- one event
/**
 * The watcher's side: act on one cleaned event if it is about the hill. Returns false if it is some other kind.
 *   run: their tyre is away and this phone has a picture of it. Contacts, animal positions and the plane's place
 *        belong to that moment only: one that turns up before or after is left alone.
 *   tyre: the watched tyre as drawn now { x, z, vx, vz }; lateMs: how long ago the picture passed the event's moment.
 * What broke ('o') is acted on whenever it arrives.
 */
export function hillEvent(props, ev, run, tyre, stats, lateMs = 0) {
  if (ev.e === 'c') { if (run) replayContacts(props, ev.c, tyre, stats, lateMs); return true; }
  if (ev.e === 'o') { applyOutcome(props, ev, stats); return true; }
  if (ev.e === 'n') { if (run) steerAnimals(props, ev.a, stats, tyre); return true; }
  if (ev.e === 'f') { if (run && props.extras && props.extras.flyTo) props.extras.flyTo(ev.s); return true; }
  if (ev.e === 'v') { if (run && props.traffic) props.traffic.setClock(ev.t); return true; }
  return false;
}
