// The sound of the place, under everything else: a breeze that comes and goes, the sea when the coast is near, and
// now and then a sheep somewhere close by. Pure logic (no audio, no DOM): sfx.js turns the levels into sound and
// main.js says where the camera is. Variation here is only for the ear, never for play.
//   gust(t) -> 0..1          the breeze's strength t seconds in (slow, never a buzz)
//   swell(t) -> 0..1         a wave coming in and drawing back, about every 7.5 s
//   seaNear(heightAt, x, z, waterLevel) -> 0..1   how much of the land around is under the sea
//   new SheepCalls(rand).update(dt, animals, x, z, level) -> a sheep to call out, or null

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;

export const SWELL_S = 7.5;           // seconds from one wave to the next
export const SEA_RINGS = [150, 450, 900];   // metres: surf carries a long way on a still day
const DIRS = 8;

export function gust(t) {
  if (!Number.isFinite(t)) return 0.5;
  // summed sines at unrelated rates: gusts that rise and fall over seconds
  return clamp(0.55 + 0.25 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 0.77 + 1.3) + 0.08 * Math.sin(t * 1.9 + 0.4), 0, 1);
}

export function swell(t) {
  if (!Number.isFinite(t)) return 0;
  const s = 0.5 + 0.5 * Math.sin((t / SWELL_S) * TAU);
  return s * s;
}

// Points around the ear at three distances, each one under the water level counts (the near ones more).
export function seaNear(heightAt, x, z, waterLevel) {
  if (typeof heightAt !== 'function' || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(waterLevel)) return 0;
  let wet = 0, all = 0;
  for (let r = 0; r < SEA_RINGS.length; r++) {
    const rad = SEA_RINGS[r], w = SEA_RINGS.length - r;
    for (let i = 0; i < DIRS; i++) {
      const a = (i / DIRS) * TAU;
      const h = heightAt(x + Math.cos(a) * rad, z + Math.sin(a) * rad);
      all += w;
      if (Number.isFinite(h) && h < waterLevel) wet += w;
    }
  }
  return all ? clamp((wet / all) * 1.6, 0, 1) : 0;
}

export const BAA_MIN = 7, BAA_MAX = 18, BAA_RANGE = 90;

export class SheepCalls {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.wait = BAA_MIN + rand() * (BAA_MAX - BAA_MIN);
  }

  // Once the wait is over: the nearest standing sheep within earshot, or null (and the wait starts again either way).
  // level: the ambience setting; at 0 no sheep calls.
  update(dt, animals, x, z, level = 1) {
    if (!(dt > 0) || !Number.isFinite(dt)) return null;
    this.wait -= Math.min(dt, 1);
    if (this.wait > 0) return null;
    this.wait = BAA_MIN + this.rand() * (BAA_MAX - BAA_MIN);
    if (!(level > 0)) return null;
    if (!animals || !animals.length || !Number.isFinite(x) || !Number.isFinite(z)) return null;
    let best = null, bd = BAA_RANGE * BAA_RANGE;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (!a || a.kind !== 'sheep' || a.dead || a.roast || !Number.isFinite(a.x) || !Number.isFinite(a.z)) continue;
      const d = (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }
}
