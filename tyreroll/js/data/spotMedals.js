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

// from `node tools/spot-scores.cjs 400 1` (400 random throws at each spot, through the game): the median,
// top-quarter and top-twentieth throw, in two-figure numbers. Run it again and update these when the scoring or a
// spot changes a lot.
export const SPOT_MEDALS = {
  trig: [2800, 9400, 30000],
  woolshedRidge: [2900, 7900, 23000],
  gully: [650, 1600, 5400],
  teHihi: [2800, 6900, 16000],
  harbourView: [2400, 10000, 28000],
  lighthouse: [1200, 1400, 3000],
  damPaddock: [2400, 6900, 22000],
  switchback: [3000, 7900, 23000],
  hamiltonsGap: [1400, 2000, 5000],
  campChaos: [1400, 3800, 14000],
  showDay: [2800, 5800, 13000],
  homestead: [2600, 6300, 14000],
  wreckers: [900, 1700, 14000],
  possumRun: [4800, 14000, 24000],
  bigAir: [3000, 4700, 11000],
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

/** Ramps switched on make a throw just for fun: no medals and no records. The ski-jump stage is nothing but ramps, so it keeps them. */
export function rampsTakeMedals(ramps, site) { return !!ramps && !(site && site.alwaysRamps); }

export function bestAtSpot(byCombo, siteId) {
  if (!byCombo || typeof byCombo !== 'object' || typeof siteId !== 'string' || !siteId) return 0;
  const tail = `|${siteId}`;
  let best = 0;
  for (const [k, v] of Object.entries(byCombo)) if (k.endsWith(tail) && okScore(v) && v > best) best = v;
  return Math.round(best);
}
