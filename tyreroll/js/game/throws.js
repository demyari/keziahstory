// How many throws this player has made (moved out of the old flick controls, Clean-Slate M2). The first-time flow
// (game/progression.js, game/learning.js) reads it. ?throws=N overrides it for the page (checks; never saved).
import { LEARN_THROWS } from './learning.js';

const THROWN_KEY = 'tyreroll.thrownOnce';      // (older builds: '1' after the first throw)
const THROWS_KEY = 'tyreroll.throws';
const LEARN_KEY = 'tyreroll.learn';           // '1': this player's count started in a build with the first-run screen
const HINT_THROWS = 2;        // (older builds showed how-to hints for this many throws)

let throwsOverride = null;                     // ?throws=N (checks): the count for this page only, never saved

/** How many throws this player has made. A player from a build older than the count, or one whose count was started
 *  by a build without the first-run screen (1.10-1.15 saved it too), has thrown before: they count as past the
 *  first-run screen and the how-to hints. */
export function throwCount() {
  if (throwsOverride != null) return throwsOverride;
  try {
    const n = Number(localStorage.getItem(THROWS_KEY));
    if (Number.isFinite(n) && n > 0) return localStorage.getItem(LEARN_KEY) === '1' ? n : Math.max(n, HINT_THROWS, LEARN_THROWS);
    return localStorage.getItem(THROWN_KEY) === '1' ? Math.max(HINT_THROWS, LEARN_THROWS) : 0;
  } catch (_) { return 0; }
}

/** Set (n >= 0) or clear (null) the page-only count. */
export function overrideThrows(n) {
  throwsOverride = typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function countThrow() {
  if (throwsOverride != null) { throwsOverride++; return throwsOverride; }
  const was = throwCount(), n = was + 1;
  try {
    if (was === 0) localStorage.setItem(LEARN_KEY, '1');      // (a new player: their count starts here)
    localStorage.setItem(THROWS_KEY, String(n)); localStorage.setItem(THROWN_KEY, '1');
  } catch (_) {}
  return n;
}
