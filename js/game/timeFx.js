// Tyre Roll: Awhitu — hit-stop and slow motion. Pure logic: each frame it says how fast the game's clock runs (1: as
// usual). main.js multiplies the frame time it hands the physics by that, so the 1 ms step is never touched (rule 7)
// and the tyre's state is never touched either; the camera's shake goes on in real time. Durations are real time.
// Off with reduced motion, and in two-player games (slowing one phone's game would put the two out of step).
//
//   fx.hitStop(ms)            a hard hit: nearly stopped for ms (at most 150), at most once every HITSTOP_GAP_MS
//                             (unless it is bigger than the last one)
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
  reset() { this.stopLeft = 0; this.slowLeft = 0; this.slowScale = 1; this.sinceStop = 1e9; this.sinceSlow = 1e9; this.pitch = 1; this.lastStop = 0; }
  hitStop(ms) {
    if (!this.enabled || typeof ms !== 'number' || !(ms > 0)) return false;
    const want = Math.min(HITSTOP_MAX_MS, ms);
    // (inside the gap only a bigger hit than the last one gets a stop: the bull straight after a fence post)
    if (this.sinceStop < HITSTOP_GAP_MS && !(want > this.lastStop)) { this.stats.skipped++; return false; }
    this.stopLeft = want; this.lastStop = want; this.sinceStop = 0; this.stats.stops++;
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
// (stored and frozen: this runs inside the physics step, which allocates nothing)
const feel = (stop, buzz) => Object.freeze({ stop, buzz });
const STUFF_FEEL = { smash: feel(90, 1), knock: feel(50, 0.6), squash: feel(50, 0.6), clang: feel(0, 0.6), collapse: feel(120, 1) };      // (collapse: a building, wrecks.js)
// sheep and cows have hits of their own name (js/world/props/animals.js); every other animal sends animalHit
const EVENT_FEEL = { bullHit: feel(110, 1), postSnap: feel(45, 0.6), animalHit: feel(50, 0.6), sheepHit: feel(50, 0.6), cowHit: feel(60, 0.6),
  gateBurst: feel(45, 0.6), treeFelled: feel(60, 0.6), wireHit: feel(0, 0.6), wireBreak: feel(0, 0.8) };
const SPLAT = feel(90, 1);

/** An impulse (N·s) this big or bigger is felt at the hit's full strength; a gentler one down to 45 % of it. */
export const IMPULSE_FULL = 400;
/** A thing sent flying this fast (m/s) or faster counts as the full hit, where the event has no impulse. */
export const SPEED_FULL = 12;
/**
 * How strongly a hit is felt (0..1): its kind's buzz, scaled by how hard it really was (the event's impulse, else the
 * speed it sent the thing at; an event with neither is felt at its kind's strength).
 */
export function impactBuzz(f, d) {
  if (!f || !(f.buzz > 0)) return 0;
  let k = f.buzz;
  if (d && Number.isFinite(d.impulse) && d.impulse >= 0) k *= 0.45 + 0.55 * Math.min(1, d.impulse / IMPULSE_FULL);
  else if (d && Number.isFinite(d.speed) && d.speed >= 0) k *= 0.45 + 0.55 * Math.min(1, d.speed / SPEED_FULL);
  return Math.min(1, k);
}
export function impactFeel(type, d) {
  if (typeof type !== 'string') return null;
  if (type === 'stuff') return d && typeof d.what === 'string' && Object.hasOwn(STUFF_FEEL, d.what) ? STUFF_FEEL[d.what] : null;
  if (Object.hasOwn(EVENT_FEEL, type)) return EVENT_FEEL[type];
  return /^[a-z]+Pop$/.test(type) ? SPLAT : null;          // an animal gone splat ('sheepPop', 'cowPop'...)
}
