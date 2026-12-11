// Moving the launch ramp on the hillside (1.34): the player drags the ramp (and the tyre standing on it) to another
// place near the spot. Pure: no three.js, no DOM (tests/rampMove.test.mjs).
//
//   RAMP_MOVE                       how far it may go (max, from the spot's own pad) and how clear it must stand
//   clampMove(home, x, z)           the wanted place, kept within RAMP_MOVE.max of home
//   rampClear(def, blockers, ground) is the ramp's whole footprint clear of buildings, walls and fences?
//   pickGround(o, d, heightAt)      where a ray from the camera meets the ground (null: it does not)

export const RAMP_MOVE = Object.freeze({ max: 12, margin: 0.5, overhead: 2.5, step: 2 });

/** Keep (x, z) within RAMP_MOVE.max of home ({ x, z }). */
export function clampMove(home, x, z, max = RAMP_MOVE.max) {
  const dx = x - home.x, dz = z - home.z, d = Math.hypot(dx, dz);
  if (!(d > max)) return { x, z };
  const k = max / d;
  return { x: home.x + dx * k, z: home.z + dz * k };
}

/** How far (x, z) is from collider c across the ground (0 inside), and how high its underside is; null if not solid. */
function reach(c, x, z) {
  if (c.type === 'cylinder') return { d: Math.max(0, Math.hypot(x - c.x, z - c.z) - (c.r || 0)), bottom: Number.isFinite(c.y0) ? c.y0 : -Infinity };
  if (c.type === 'wire') {
    const ex = c.bx - c.ax, ez = c.bz - c.az, L2 = ex * ex + ez * ez;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - c.ax) * ex + (z - c.az) * ez) / L2)) : 0;
    return { d: Math.max(0, Math.hypot(x - (c.ax + ex * t), z - (c.az + ez * t)) - (c.r || 0)), bottom: Math.min(c.ay, c.by) };
  }
  if (c.type === 'box' || (c.hx > 0 && c.hz > 0)) {
    const yaw = c.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const lx = (x - c.cx) * cs - (z - c.cz) * sn, lz = (x - c.cx) * sn + (z - c.cz) * cs;
    const ox = Math.max(0, Math.abs(lx) - c.hx), oz = Math.max(0, Math.abs(lz) - c.hz);
    return { d: Math.hypot(ox, oz), bottom: Number.isFinite(c.cy) && Number.isFinite(c.hy) ? c.cy - c.hy : -Infinity };
  }
  return null;              // (a sphere: loose stuff, which keepOff puts away)
}

/**
 * def: a launch ramp ({ x, z, dx, dz, L, W, B }: ramps.js launchRampDef); blockers(x, z, r) -> colliders near (x, z);
 * ground(x, z) -> the ground's height. A collider whose underside is more than RAMP_MOVE.overhead over the ground (a
 * tunnel's roof, a bridge) is overhead, not in the way. Returns the first thing in the way, or null when clear.
 */
export function rampBlocker(def, blockers, ground) {
  const { margin, overhead, step } = RAMP_MOVE;
  const L = def.L || 0, W = def.W || 0, B = def.B || 0;
  const sx = -def.dz, sz = def.dx;              // (sideways)
  for (let a = -B; a <= L + 1e-9; a += step) {
    for (let k = -1; k <= 1; k++) {
      const s = k * W / 2, x = def.x + def.dx * a + sx * s, z = def.z + def.dz * a + sz * s;
      const list = blockers(x, z, margin) || [];
      for (const c of list) {
        if (!c || c.broken) continue;           // (a live tree is in the way too: nothing puts away a tree under a moved launch ramp)
        const r = reach(c, x, z);
        if (!r || r.bottom > ground(x, z) + overhead) continue;
        if (r.d <= margin) return c;
      }
    }
  }
  return null;
}
export function rampClear(def, blockers, ground) { return rampBlocker(def, blockers, ground) === null; }

/** Where the ray o + t d (d need not be unit) first meets the ground, to `far` metres; null if it does not. */
export function pickGround(o, d, heightAt, far = 400) {
  const len = Math.hypot(d.x, d.y, d.z) || 1, ux = d.x / len, uy = d.y / len, uz = d.z / len;
  let t0 = 0, prev = o.y - heightAt(o.x, o.z);
  if (prev < 0) return null;
  for (let t = 0.5; t <= far; t += t < 30 ? 0.5 : 2) {
    const x = o.x + ux * t, y = o.y + uy * t, z = o.z + uz * t, h = y - heightAt(x, z);
    if (h <= 0) {
      let lo = t0, hi = t;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (o.y + uy * m - heightAt(o.x + ux * m, o.z + uz * m) > 0) lo = m; else hi = m; }
      const m = (lo + hi) / 2;
      return { x: o.x + ux * m, y: heightAt(o.x + ux * m, o.z + uz * m), z: o.z + uz * m, t: m };
    }
    t0 = t; prev = h;
  }
  void prev;
  return null;
}
