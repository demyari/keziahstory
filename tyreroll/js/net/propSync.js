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
//
// Everything read from the network is checked here before it is used (CLAUDE.md rule 18). No three.js, no DOM.

export const REC = 16;              // numbers in one contact record
export const MAX_RECS = 12;         // records in one message
export const ANIMAL_REC = 4;        // id, x, z, yaw
export const MAX_ANIMALS = 12;

// record layout
const ID = 0, N = 1, J = 2, F = 3, PEN = 4, RS = 5, PX = 6, PY = 7, PZ = 8, NX = 9, NY = 10, NZ = 11, TVY = 12, CX = 13, CZ = 14, FLAGS = 15;
const BROKEN = 1, HAS_CENTRE = 2;
const WORLD = 1e5;                  // nothing on the hill is further out than this (m)
const REACH = 3;                    // a contact point this far from the thing it claims to touch is refused (m)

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
      if (!(nl > 0) || !(r.J > 0)) continue;
      const has = centreOf(c, _ctr);
      out.push(c.id, r.n, r2(r.J), Math.round(r.F), r3(r.pen), r2(Math.max(0, r.rs)), r2(r.px), r2(r.py), r2(r.pz),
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
    for (const k of [PX, PY, PZ, CX, CZ]) if (Math.abs(a[o + k]) > WORLD) return null;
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
 * The watcher's side: put the thrower's contacts through this phone's things.
 * flat: from cleanContacts(). tyreV: the watched tyre's velocity now { x, z }. stats: { contacts, refused, skipped, moved }.
 * While props.puppet is set nothing breaks by itself here (see applyOutcome); a thing that is out of the way on this
 * phone (in the air, lying flat) while the thrower's tyre is still pushing on it is counted (skipped).
 */
export function replayContacts(props, flat, tyreV, stats) {
  for (let o = 0; o < flat.length; o += REC) {
    const id = flat[o + ID], fl = flat[o + FLAGS];
    const c = props.colliders[id - 1];
    if (!c || c.id !== id || typeof c.onContact !== 'function') { stats.refused++; continue; }
    const px = flat[o + PX], py = flat[o + PY], pz = flat[o + PZ];
    const mover = c._a || (c._o && Number.isFinite(c.mass)) || c._b;
    if (mover && (fl & HAS_CENTRE)) {
      // it moves by itself or has been shoved: it is where the thrower's phone says it is
      const cx = flat[o + CX], cz = flat[o + CZ];
      if (Math.hypot(px - cx, pz - cz) > REACH + 4) { stats.refused++; continue; }
      if (centreOf(c, _ctr) && Math.hypot(_ctr.x - cx, _ctr.z - cz) > 0.4) {
        if (c._a && props.animals && props.animals.put) { props.animals.put(c._a, cx, cz); stats.moved++; }
        else if (c._o && props.stuff && props.stuff.put) { props.stuff.put(c._o, cx, cz); stats.moved++; }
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
    _info.tyreVelocity.x = tyreV ? tyreV.x : 0; _info.tyreVelocity.y = flat[o + TVY]; _info.tyreVelocity.z = tyreV ? tyreV.z : 0;
    _info.collider = c;
    try { c.onContact(_info); stats.contacts++; } catch (e) { stats.refused++; }
  }
}

// ---------------------------------------------------------------------------------------------- outcomes
const STUFF_WHAT = ['smash', 'boom', 'squash', 'topple', 'zone', 'jack'];
const unit = (x, z) => { const l = Math.hypot(x, z); return l > 1e-6 ? [r3(x / l), r3(z / l)] : [1, 0]; };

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
    return { ty: 's', id: +d.id.slice(2), w: d.what, a: d.what === 'topple' && o && o.fall ? unit(o.fall.dx, o.fall.dz) : [] };
  }
  return null;
}

/** An outcome from the network, checked. Returns { ty, id, w, a } or null. */
export function cleanOutcome(m) {
  if (!m || typeof m.ty !== 'string' || !'wpgtas'.includes(m.ty) || m.ty.length !== 1) return null;
  if (!Number.isInteger(m.id) || m.id < 1 || m.id > 1e6) return null;
  const a = Array.isArray(m.a) ? m.a : [];
  if (a.length > 2) return null;
  for (const v of a) if (!fin(v) || Math.abs(v) > 1.001) return null;
  const out = { ty: m.ty, id: m.id, w: '', a: [a[0] ?? 0, a[1] ?? 0] };
  if (m.ty === 's') { if (!STUFF_WHAT.includes(m.w)) return null; out.w = m.w; }
  return out;
}

/**
 * The watcher's side: what broke there breaks here. Returns true if it did (false: it already had, or this phone has
 * no such thing). stats: { told, refused }.
 */
export function applyOutcome(props, ev, stats) {
  const c = ev.ty === 's' ? null : props.colliders[ev.id - 1];
  let did = null;                   // null = not a thing this phone knows; false = already so; true = forced now
  props._told = true;
  try {
  if (ev.ty === 'w') { if (c && c.type === 'wire' && props.fences) did = props.fences.forceBreak(c, ev.a[0]); }
  else if (ev.ty === 'p') { if (c && c._post && props.fences) did = props.fences.forceSnap(c, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'g') { if (c && c._gate && props.fences) did = props.fences.forceBurst(c); }
  else if (ev.ty === 't') { if (c && c._t && props.trees) did = props.trees.forceFell(c, ev.a[0], ev.a[1]); }
  else if (ev.ty === 'a') { if (c && c._a && props.animals) did = props.animals.forcePop(c); }
  else if (ev.ty === 's') { const o = props.stuff && props.stuff.list[ev.id - 1]; if (o && o.id === ev.id) did = props.stuff.force(o, ev.w, ev.a[0], ev.a[1]); }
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
    if (Math.abs(x) > WORLD || Math.abs(z) > WORLD || Math.abs(yaw) > 100) return null;
    out[o] = id; out[o + 1] = x; out[o + 2] = z; out[o + 3] = yaw;
  }
  return out;
}

/** The watcher's side: walk this phone's animals to where the thrower's phone has them. */
export function steerAnimals(props, flat, stats) {
  const A = props.animals;
  if (!A || !A.steer) return;
  for (let o = 0; o < flat.length; o += ANIMAL_REC) {
    const c = props.colliders[flat[o] - 1];
    if (!c || !c._a || c._sys !== A) { if (stats) stats.refused++; continue; }
    A.steer(c._a, flat[o + 1], flat[o + 2], flat[o + 3]);
  }
}
