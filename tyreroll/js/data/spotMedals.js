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

// from `node tools/spot-scores.cjs 300 1 3 <spots>` for each place (300 random throws at each spot, through the game;
// measured again for 1.25's weaker slope steer, runs that end when out of puff and re-planned hills; Japan and Nepal
// again for 1.26's smooth hills, the Toll Road and things that give way): the median,
// top-quarter and top-twentieth throw, in two-figure numbers. Run it again and update these when the scoring or a
// spot changes a lot.
export const SPOT_MEDALS = {
  trig: [6000, 13000, 32000],
  woolshedRidge: [6300, 14000, 34000],
  gully: [950, 4600, 21000],
  teHihi: [4100, 9300, 19000],
  harbourView: [5200, 13000, 33000],
  lighthouse: [1400, 2000, 6600],
  damPaddock: [4600, 10000, 29000],
  switchback: [6100, 13000, 31000],
  hamiltonsGap: [1600, 3100, 9100],
  campChaos: [1700, 4500, 16000],
  showDay: [4600, 8700, 18000],
  homestead: [3100, 7100, 18000],
  wreckers: [1300, 2800, 13000],
  possumRun: [6300, 12000, 25000],
  bigAir: [4200, 7700, 14000],
  // Fuji (Japan, 1.29, measured again after every square was filled): `node tools/spot-scores.cjs 300 1 3 fjTea,fjAsh,fjSnow,fjGully,kmHighway,fjLava,fjHairpins,fjPagoda`
  fjTea: [1600, 4900, 15000],
  fjAsh: [4800, 10000, 23000],
  fjSnow: [4500, 7900, 19000],
  fjGully: [3300, 8300, 18000],
  kmHighway: [4500, 9100, 22000],             // (the Toll Road, new in 1.26; measured again with Fuji below the cliff)
  fjLava: [2200, 4200, 15000],
  fjHairpins: [3400, 7300, 19000],
  fjPagoda: [1300, 2500, 6700],
  // Khumbu (Nepal, 1.30): not measured, a middling Fuji spot's medals for now
  npRice: [3000, 7000, 18000],
  npAirstrip: [3000, 7000, 18000],
  npMonastery: [3000, 7000, 18000],
  npMoraine: [3000, 7000, 18000],
  npGlacier: [3000, 7000, 18000],
  npLandslide: [3000, 7000, 18000],
  npMuleTrail: [3000, 7000, 18000],
  npSwingBridge: [3000, 7000, 18000],
  // Kenepuru (Marlborough Sounds): `node tools/spot-scores.cjs 300 1 3 msSaddle,...`
  msSaddle: [6000, 16000, 45000],
  msBush: [800, 1800, 14000],
  msClearfell: [1100, 2900, 18000],
  msBach: [4800, 10000, 27000],
  msRidge: [5500, 14000, 32000],
  msRoad: [1000, 2200, 11000],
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
export function rampsTakeMedals(ramps, site, level = 2) { return (!!ramps && !(site && site.alwaysRamps)) || (Number.isFinite(level) && level > 2); }
// (level: the launch ramp's steepness, world/ramps.js RAMP_LEVELS; steeper than Normal (2) is just for fun too)

// What a throw still counts: ramps the player switched on take the medals, records and goals; ramps the daily
// challenge set leave the daily (and its goals) counting.
export function runCounts({ ramps, site, daily, level } = {}) {
  const off = rampsTakeMedals(ramps, site, level);
  return { medals: !off, goals: !off || !!daily };
}

// Whether a result gets the cheer and the fanfare: a personal or all-time best, or a new best today on the daily.
export function cheersFor(res, dayRec) {
  return !!((res && (res.personalBest || res.overallBest)) || (dayRec && dayRec.newBest));
}

// The "most expensive run" figure on the card: only a bill that is kept can become it.
export function billOnCard(prevBill, bill, counts) {
  return Math.max(prevBill || 0, counts ? bill || 0 : 0);
}

export function bestAtSpot(byCombo, siteId) {
  if (!byCombo || typeof byCombo !== 'object' || typeof siteId !== 'string' || !siteId) return 0;
  const tail = `|${siteId}`;
  let best = 0;
  for (const [k, v] of Object.entries(byCombo)) if (k.endsWith(tail) && okScore(v) && v > best) best = v;
  return Math.round(best);
}
