// Tyre Roll: Awhitu — medals for each launch spot: bronze, silver and gold at three scores. The scores come from
// measurement, not from guessing: tools/spot-scores.cjs throws random tyres at each spot through the game itself
// (launch ramp, hoops, loose stuff, night fire and all; an earlier copy of the throw outside the game left the ramp
// and hoops out and was badly wrong, review 11). Bronze is about what a middling throw scores there, silver about the
// top quarter of throws, gold about the top one in twenty. Real players aim at things and use the stage ramps and
// boosts, so they will find the medals a little easier than the random throws did.
//
//   SPOT_MEDALS[siteId]            [bronze, silver, gold]
//   medalTier(score, thresholds)   0 (none) .. 3 (gold)
//   bestAtSpot(byCombo, siteId)    the best score at a spot with any tyre (the result card keeps bests per tyre+spot)
//   nextMedal(score, thresholds)   { tier, name, need } for the next medal up, or null with gold in hand
//   medalWon(best, total, thr)     the medal a throw has just won there (the highest new one), or null
//   spotMedals(siteId)             the spot's thresholds (a sensible fallback for a spot not measured yet)

export const MEDALS = [
  { tier: 1, id: 'bronze', name: 'Bronze', letter: 'B' },
  { tier: 2, id: 'silver', name: 'Silver', letter: 'S' },
  { tier: 3, id: 'gold', name: 'Gold', letter: 'G' },
];

// from `node tools/spot-scores.mjs 120 1` (120 random throws at each spot): the median, top-quarter and top-twentieth
// throw, rounded to tidy numbers. Run it again and update these when the scoring or a spot changes a lot.
export const SPOT_MEDALS = {
  trig: [2200, 11000, 39000],
  woolshedRidge: [2000, 3900, 20000],
  gully: [550, 3900, 10000],
  teHihi: [1800, 5500, 15000],
  harbourView: [3300, 9500, 24000],
  lighthouse: [950, 1200, 1600],
  damPaddock: [1500, 6600, 15000],
  switchback: [2700, 7400, 22000],
  hamiltonsGap: [1200, 1500, 4700],
  campChaos: [100, 300, 1600],
  showDay: [1000, 2400, 6100],
  homestead: [1500, 5900, 13000],
  wreckers: [750, 2500, 6200],
  possumRun: [1800, 5600, 15000],
  bigAir: [2000, 5600, 15000],
};

const FALLBACK = [1000, 4000, 12000];

const okScore = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e9;

export function spotMedals(siteId) {
  const t = Object.prototype.hasOwnProperty.call(SPOT_MEDALS, siteId) ? SPOT_MEDALS[siteId] : null;
  return Array.isArray(t) && t.length === 3 ? t : FALLBACK;
}

export function medalTier(score, thresholds) {
  if (!okScore(score) || !Array.isArray(thresholds)) return 0;
  let tier = 0;
  for (let i = 0; i < 3; i++) if (okScore(thresholds[i]) && score >= thresholds[i]) tier = i + 1;
  return tier;
}

export function nextMedal(score, thresholds) {
  const tier = medalTier(score, thresholds);
  if (tier >= 3 || !Array.isArray(thresholds)) return null;
  const at = thresholds[tier];
  if (!okScore(at)) return null;
  return { tier: tier + 1, name: MEDALS[tier].name, at, need: Math.max(0, Math.ceil(at - (okScore(score) ? score : 0))) };
}

/** The medal a throw has just won at a spot (the highest new one), or null: best = the spot's best before the throw. */
export function medalWon(best, total, thresholds) {
  const was = medalTier(okScore(best) ? best : 0, thresholds), now = medalTier(total, thresholds);
  return now > was ? MEDALS[now - 1] : null;
}

export function bestAtSpot(byCombo, siteId) {
  if (!byCombo || typeof byCombo !== 'object' || typeof siteId !== 'string' || !siteId) return 0;
  const tail = `|${siteId}`;
  let best = 0;
  for (const [k, v] of Object.entries(byCombo)) if (k.endsWith(tail) && okScore(v) && v > best) best = v;
  return Math.round(best);
}
