// Tyre Roll: Awhitu — the phone's vibration: which moments are felt, how strongly, and how often. Pure logic; the
// backend is handed in: the Android app's AndroidBridge (hapticTick, hapticLaunch, hapticImpact(0..1), see
// tyreroll-android AndroidBridge.kt) where there is one, else its older TyreHaptics bridge (HapticsBridge.kt). In a
// browser there is none, and navigator.vibrate() is never used: it can only buzz, and Android's guidance is "given the
// choice of buzzy haptics or no haptics, choose no haptics" (docs/research/audio-feel.md, section d).
//
//   const h = new Haptics({ backend: (prim, scale) => ..., now: () => ms })
//   h.strength = 0..1      the Vibration setting (0: none)
//   h.play(kind, k)        kind from HAPTIC_KINDS; k 0..1 how big the moment was. Returns true if it was sent.

/** Each kind of moment and how it feels (the primitive names are those of HapticsBridge.kt). */
export const HAPTIC_KINDS = {
  land: { prim: 'thud', min: 0.15 },      // the tyre comes down (k: how hard)
  hit: { prim: 'click', min: 0.2 },       // it knocks something over
  clang: { prim: 'click', min: 0 },       // a rim strike
  boom: { prim: 'thud', min: 0 },         // an explosion
  throw: { prim: 'tick', min: 0 },        // it leaves the hand (k: power)
  best: { prim: 'rise', min: 0 },         // a personal best
  ui: { prim: 'tick', min: 0 },           // a setting was changed (so the player feels what they chose)
  press: { prim: 'tick', min: 0 },        // a chunky button pressed down (the UI's press feedback, ui/dom.js)
};
/** At least this long between two (Android: an actuator rings on for 20-50 ms; under 50 ms apart they blur). */
export const MIN_GAP_MS = 100;
/** And no more than this many in any second ("less is more"; a roll over rough ground would buzz). */
export const MAX_PER_SECOND = 5;
// three levels, each at least 1.4 times the last, so the difference is felt (Android: 0.5, 0.7, 1.0)
const LEVELS = [0.5, 0.7, 1];

export class Haptics {
  constructor({ backend = null, now = () => performance.now() } = {}) {
    this.backend = typeof backend === 'function' ? backend : null;
    this.now = now;
    this.strength = 1;
    this._times = [-1e9, -1e9, -1e9, -1e9, -1e9];      // (the last MAX_PER_SECOND times one was sent, oldest first)
    this.stats = { sent: 0, dropped: 0, errors: 0 };
  }
  get supported() { return !!this.backend; }
  play(kind, k = 1) {
    const def = Object.hasOwn(HAPTIC_KINDS, kind) ? HAPTIC_KINDS[kind] : null;
    if (!def || !this.backend || !(this.strength > 0) || typeof k !== 'number' || !(k >= 0) || !Number.isFinite(k)) return false;
    if (k < def.min) return false;
    const t = this.now(), times = this._times;
    if (t - times[times.length - 1] < MIN_GAP_MS || t - times[0] < 1000) { this.stats.dropped++; return false; }
    const level = LEVELS[k < 0.35 ? 0 : k < 0.75 ? 1 : 2];
    const scale = Math.max(0.05, Math.min(1, level * this.strength));
    // (and the moment's own size, unrounded, for a backend that can follow it: a hit felt as hard as it was)
    const exact = Math.max(0.05, Math.min(1, k * this.strength));
    try { this.backend(def.prim, scale, kind, exact); } catch (e) { this.stats.errors++; console.error(e); return false; }
    for (let i = 0; i < times.length - 1; i++) times[i] = times[i + 1];
    times[times.length - 1] = t;
    this.stats.sent++;
    return true;
  }
}

/** Which of AndroidBridge's three a kind of moment is: the hits are impacts, the throw a launch, the rest ticks. */
export const BRIDGE_CALL = { land: 'impact', hit: 'impact', clang: 'impact', boom: 'impact', throw: 'launch', best: 'launch', ui: 'tick', press: 'tick' };

/**
 * The Android app's bridge, if this page is inside it (and the phone can do it); otherwise null. AndroidBridge first
 * (an impact at its own strength), else TyreHaptics (the older one: a primitive at one of three levels).
 */
export function nativeHaptics(win) {
  try {
    const a = win && win.AndroidBridge;
    if (a && typeof a.hapticImpact === 'function' && typeof a.hapticTick === 'function' && typeof a.hapticLaunch === 'function'
      && !(typeof a.hapticsSupported === 'function' && !a.hapticsSupported())) {
      return (prim, scale, kind, exact) => {
        const call = BRIDGE_CALL[kind] || (prim === 'tick' ? 'tick' : 'impact');
        if (call === 'tick') a.hapticTick(scale);
        else if (call === 'launch') a.hapticLaunch(scale);
        else a.hapticImpact(Number.isFinite(exact) ? exact : scale);
      };
    }
  } catch (_) { /* (fall through to the older bridge) */ }
  try {
    const b = win && win.TyreHaptics;
    if (!b || typeof b.play !== 'function' || (typeof b.supported === 'function' && !b.supported())) return null;
    return (prim, scale) => b.play(prim, scale);
  } catch (_) { return null; }
}
