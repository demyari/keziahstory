// Tyre Roll: Awhitu — hit-stop and slow motion. Pure logic: each frame it says how fast the game's clock runs (1: as
// usual). main.js multiplies the frame time it hands the physics by that, so the 1 ms step is never touched (rule 7)
// and the tyre's state is never touched either; the camera's shake goes on in real time. Durations are real time.
// Off with reduced motion, and in two-player games (slowing one phone's game would put the two out of step).
//
//   fx.hitStop(ms)            a hard hit: nearly stopped for ms (at most 150), at most once every HITSTOP_GAP_MS
//   fx.slowMo(scale, ms)      very big air or a big bang: scale (0.3 at least) for ms (1 s at most), easing back
//   fx.update(realDt) -> k    each frame: the clock's speed for this frame
//   fx.reset()                a new throw
//   fx.pitch                  the sound's pitch this frame (slow motion pitches the world down; 1 otherwise)
//   impactFeel(type, data)    -> { stop, buzz } | null   how hard a props event hits: ms of hit-stop, vibration 0..1

export const HIT_SLOW = 0.05;           // slowed, not frozen: sound and sparks keep running
export const HITSTOP_MAX_MS = 150;      // longer reads as lag
export const HITSTOP_GAP_MS = 500;      // a fence line gives many hits a second: only the first one stops
export const SLOWMO_MIN = 0.3;
export const SLOWMO_MAX_MS = 1000;
export const SLOWMO_GAP_MS = 4000;
const EASE_MS = 250;                    // the last part of a slow motion eases back up to full speed

export class TimeFx {
  constructor() { this.enabled = true; this.stats = { stops: 0, slows: 0, skipped: 0 }; this.reset(); }
  reset() { this.stopLeft = 0; this.slowLeft = 0; this.slowScale = 1; this.sinceStop = 1e9; this.sinceSlow = 1e9; this.pitch = 1; }
  hitStop(ms) {
    if (!this.enabled || typeof ms !== 'number' || !(ms > 0)) return false;
    if (this.sinceStop < HITSTOP_GAP_MS) { this.stats.skipped++; return false; }
    this.stopLeft = Math.min(HITSTOP_MAX_MS, ms); this.sinceStop = 0; this.stats.stops++;
    return true;
  }
  slowMo(scale, ms) {
    if (!this.enabled || typeof scale !== 'number' || typeof ms !== 'number' || !(ms > 0) || !(scale < 1)) return false;
    if (this.slowLeft > 0 || this.sinceSlow < SLOWMO_GAP_MS) { this.stats.skipped++; return false; }
    this.slowScale = Math.max(SLOWMO_MIN, scale); this.slowLeft = Math.min(SLOWMO_MAX_MS, ms); this.sinceSlow = 0; this.stats.slows++;
    return true;
  }
  update(realDt) {
    const ms = Number.isFinite(realDt) && realDt > 0 ? realDt * 1000 : 0;
    if (!this.enabled) { this.stopLeft = 0; this.slowLeft = 0; this.pitch = 1; return 1; }
    let k = 1, slow = 1;
    if (this.stopLeft > 0) k = HIT_SLOW;
    if (this.slowLeft > 0) {
      const ease = this.slowLeft < EASE_MS ? this.slowLeft / EASE_MS : 1;      // 1 -> 0 over the last EASE_MS
      slow = 1 - (1 - this.slowScale) * ease;
      k = Math.min(k, slow);
    }
    // (sound: halfway to the clock's speed, so a slowed bang is lower and longer but still a bang; a hit-stop is too
    // short to hear as a pitch change)
    this.pitch = 0.5 + 0.5 * slow;
    this.stopLeft = Math.max(0, this.stopLeft - ms); this.slowLeft = Math.max(0, this.slowLeft - ms);
    this.sinceStop += ms; this.sinceSlow += ms;
    return k;
  }
}

/**
 * How hard a props event hits my own tyre: ms of hit-stop (0: none) and how strongly the phone buzzes (0..1), or null
 * for an event that is not a hit at all. The big bangs are not here: the mayhem code stops and buzzes for those itself.
 */
const STUFF_FEEL = { smash: [90, 1], knock: [50, 0.6], squash: [50, 0.6], clang: [0, 0.6] };
const EVENT_FEEL = { bullHit: [110, 1], postSnap: [45, 0.6], animalHit: [50, 0.6], treeFelled: [60, 0.6], wireHit: [0, 0.6], wireBreak: [0, 0.8] };
export function impactFeel(type, d) {
  if (typeof type !== 'string') return null;
  let f = null;
  if (type === 'stuff') f = d && typeof d.what === 'string' && Object.hasOwn(STUFF_FEEL, d.what) ? STUFF_FEEL[d.what] : null;
  else if (Object.hasOwn(EVENT_FEEL, type)) f = EVENT_FEEL[type];
  else if (/Pop$/.test(type)) f = [90, 1];                 // an animal gone splat
  return f ? { stop: f[0], buzz: f[1] } : null;
}
