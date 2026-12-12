// Tyre Roll: Awhitu — the combo as the player sees and hears it. Pure logic: the scoring counts the chain
// (game/scoring.js: COMBO_WINDOW, COMBO_STEP, COMBO_MAX); this says what the HUD's ring shows and how high the chime is.
//
//   comboView(count, sinceLastHit s, window s, out) -> out { show, count, mult, frac }   frac: share of the window left
//   litSegments(frac) -> how many of the ring's RING_SEGMENTS are lit
//   comboPitch(count) -> playback rate for the chime: a semitone higher each hit from the second, an octave at most

import { COMBO_STEP, COMBO_MAX } from './scoring.js';

export const RING_SEGMENTS = 12;
/** (out: an object to write into, so the frame loop makes none) */
export function comboView(count, since, window, out = {}) {
  out.show = false; out.count = 0; out.mult = 1; out.frac = 0;
  if (typeof count !== 'number' || !(count >= 2) || !Number.isFinite(since) || !(window > 0)) return out;
  const left = window - Math.max(0, since);
  if (!(left > 0)) return out;
  out.show = true; out.count = count; out.mult = Math.min(COMBO_MAX, Math.max(1, 1 + COMBO_STEP * (count - 1))); out.frac = Math.min(1, left / window);
  return out;
}

export function litSegments(frac) {
  if (!(frac > 0)) return 0;
  return Math.min(RING_SEGMENTS, Math.ceil(frac * RING_SEGMENTS));
}

export function comboPitch(count) {
  if (!(count >= 2)) return 1;
  return Math.pow(2, Math.min(12, Math.floor(count) - 2) / 12);
}
