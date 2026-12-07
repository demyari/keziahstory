// Aim at a spot: the player puts a marker on the hill where they would like the tyre to go, and this finds the aim
// that rolls the tyre through it at the player's power (1.24; without one given, also the power). It rolls a copy of the tyre down the bare hill (as the
// projected path does: no fences, no junk, no animals; steering for the spot as the real tyre will), sees where that went by the marker, turns the aim by what it
// missed by, and goes again; a few goes are enough. The same marker, tyre and grip give the same answer every time.
//
//   const job = aimSolver(spec, params, site, terrain, target, { maxAim, ramp, power })   a generator: next() does a little work
//     power (optional): the player's power; only the aim is worked out (1.24). Without it, 0.85 then full power
//     ramp (optional) { on(aimYaw), off() }: the launch ramp turns with the aim, so each try is rolled with it turned that
//     way: on() is called before the copy rolls and off() before every pause and at the end (what is drawn never moves)
//   const r = solveAimNow(spec, params, site, terrain, target, opts)         all at once (tests, tools)
//   r = { aimYaw, power, miss, reached, edge, tries }   miss: how far (m) the copy's line passed from the marker
//                                                  reached: false when even full power stops short of it
//                                                  edge: the aim is as far round as it goes (maxAim)
//
// aimYaw follows the throw's own convention: + is to the left, and the tyre leaves along heading site.heading + aimYaw,
// direction (-sin h, -cos h).
import { TyreBody } from '../physics/tyreBody.js';

const FRAME = 1 / 60;
const MAX_SIM = 30;          // s looked ahead at most
const GOOD = 1.2;            // m: near enough
const TRIES = 7;
const POWERS = [0.85, 1];    // the power the projected path is drawn at, then everything

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const NOTHING = { queryColliders: () => 0 };   // (the bare hill: nothing to hit, but the tyre still steers for the spot)
const bearing = (sx, sz, x, z) => Math.atan2(-(x - sx), -(z - sz));

/** Roll a copy and report where it crossed the marker's distance from the start (or how near it came). */
function* rollPast(spec, params, site, terrain, target, aimYaw, power, ramp) {
  if (ramp) ramp.on(aimYaw);
  try {
    const b = new TyreBody(spec);
    b.applyThrow({ ...params, held: null, aimYaw, power, position: site.position, heading: site.heading, terrain });
    b.goal = { x: target.x, z: target.z };
    let stopped = false;
    b.onEvent = (type) => { if (type === 'stopped') stopped = true; };
    const sx = site.position.x, sz = site.position.z;
    const R = Math.hypot(target.x - sx, target.z - sz);
    let closest = Infinity, cross = null, far = 0, px = b.position.x, pz = b.position.z;
    for (let t = 0, k = 0; t < MAX_SIM; t += FRAME, k++) {
      b.step(FRAME, terrain, NOTHING);
      const x = b.position.x, z = b.position.z;
      if (!Number.isFinite(x) || !Number.isFinite(z)) break;
      closest = Math.min(closest, Math.hypot(x - target.x, z - target.z));
      const d0 = Math.hypot(px - sx, pz - sz), d1 = Math.hypot(x - sx, z - sz);
      far = Math.max(far, d1);
      if (!cross && d0 < R && d1 >= R) {
        const f = (R - d0) / Math.max(1e-9, d1 - d0);
        cross = { x: px + (x - px) * f, z: pz + (z - pz) * f };
      }
      px = x; pz = z;
      if (cross && d1 > R + 15) break;
      if (stopped || b.submerged > 0.3) break;
      if ((k & 15) === 15) { if (ramp) ramp.off(); yield; if (ramp) ramp.on(aimYaw); }
    }
    return { cross, closest, far };
  } finally {
    if (ramp) ramp.off();      // (whatever happens, the real ramp is put back)
  }
}

export function* aimSolver(spec, params, site, terrain, target, { maxAim = 0.61, ramp = null, power: fixedPower = null } = {}) {
  // (power given: the player's own, 1.24; only the aim is worked out. Not given: the path's power, then everything)
  const powers = Number.isFinite(fixedPower) ? [Math.max(0, Math.min(1, fixedPower))] : POWERS;
  const sx = site.position.x, sz = site.position.z;
  const want = bearing(sx, sz, target.x, target.z);
  const clampAim = (a) => Math.max(-maxAim, Math.min(maxAim, a));
  let best = { aimYaw: clampAim(wrap(want - site.heading)), power: powers[0], miss: Infinity, reached: false, tries: 0 };
  let tries = 0;
  for (const power of powers) {
    let aim = best.aimYaw, prevAim = null, prevErr = null;
    let reached = false;
    for (let i = 0; i < TRIES; i++) {
      const r = yield* rollPast(spec, params, site, terrain, target, aim, power, ramp);
      tries++;
      if (!r.cross) {
        // stopped short of it: remember how near it came; more power is the only help
        if (!best.reached && r.closest < best.miss) best = { aimYaw: aim, power, miss: r.closest, reached: false, tries };
        break;
      }
      reached = true;
      const err = wrap(want - bearing(sx, sz, r.cross.x, r.cross.z));
      const miss = Math.min(r.closest, Math.abs(err) * Math.hypot(target.x - sx, target.z - sz));
      if (!best.reached || miss < best.miss) best = { aimYaw: aim, power, miss, reached: true, tries };
      if (miss <= GOOD) break;
      // turn the aim by what it missed by; once there are two goes, by the secant through them (the hill bends lines)
      let next = aim + err;
      if (prevErr !== null && Math.abs(err - prevErr) > 1e-6) {
        const slope = (aim - prevAim) / (err - prevErr);          // d(aim)/d(err)
        const s = aim - slope * err;
        if (Number.isFinite(s) && Math.abs(s - aim) < 1.5 * Math.abs(err) + 0.05) next = s;
      }
      prevAim = aim; prevErr = err;
      next = clampAim(next);
      if (Math.abs(next - aim) < 1e-4) break;                    // (at the edge of the aim and still off: as near as it gets)
      aim = next;
    }
    if (reached) break;
  }
  best.tries = tries;
  best.edge = Math.abs(best.aimYaw) >= maxAim - 1e-9;          // (as far round as the aim goes)
  return best;
}

/** Run the solver to the end. */
export function solveAimNow(spec, params, site, terrain, target, opts) {
  const job = aimSolver(spec, params, site, terrain, target, opts);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}
