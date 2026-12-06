// Tyre Roll: Awhitu — the first run teaches by doing. A brand-new player's Play goes straight to one tyre on the
// easiest hill, with one prompt (drag to aim, flick to throw) and none of the other controls. Loft, spin, the holds
// (frisbee, lob...) and the button-and-slider way of throwing appear after a few throws, with a note saying so.
//
//   aimStage(throws)        'first' (only aim and flick) | 'full'
//   unlocksNow(throws)      true on the throw that brings the full controls in (show the note once)
//   firstRunPick(tyres)     the selection a first Play starts from (null if the car tyre is missing)
//   throwsFromText(text)    a ?throws= value as a count, or null
//
// Pure: no DOM, no storage (rule 6). The count itself is kept by the aim screen (js/ui/flick.js).

export const LEARN_THROWS = 3;            // throws made with the simple screen before the full controls appear
export const FIRST_SITE = 'trig';         // Trig Hill: difficulty 1, a long clear run straight down
export const FIRST_TYRE = 'car';

const okCount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

export function aimStage(throws) {
  return okCount(throws) && throws < LEARN_THROWS ? 'first' : 'full';
}

/** throws = the count after the throw just made. */
export function unlocksNow(throws) {
  return okCount(throws) && Math.floor(throws) === LEARN_THROWS;
}

/** The garage's own defaults for the car tyre (the middle size, its usual rim, usual pressure, no weights). */
export function firstRunPick(tyres = []) {
  const t = (Array.isArray(tyres) ? tyres : []).find((x) => x && x.id === FIRST_TYRE);
  if (!t) return null;
  const n = Array.isArray(t.sizes) && t.sizes.length ? t.sizes.length : 1;
  return { tyreId: FIRST_TYRE, sizeIndex: Math.floor((n - 1) / 2), rimId: t.preferredRim, siteId: FIRST_SITE, ramps: false,
    psi: 1, weights: { kind: 'none', amount: 0 } };
}

/** ?throws=N for checks: a whole number 0..9999, anything else is ignored. */
export function throwsFromText(text) {
  if (typeof text !== 'string' || !/^\d{1,4}$/.test(text.trim())) return null;
  return Number(text.trim());
}
