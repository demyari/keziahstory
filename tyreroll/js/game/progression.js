// Tyre Roll: Awhitu — progression (Clean-Slate M4). Ranks 1..20, three active missions at a time drawn from a pool of
// 45+, what each rank unlocks, the shed's catalogue (tyres and rims, with their lug-nut prices), the first-time flow
// and the "Sandbox: unlock all" switch. Pure: no DOM, no three.js; storage is handed in ({ getItem, setItem }).
//
//   const p = loadProgress(store)                 the saved state (cleaned: every field range-checked)
//   unlocked(p, what) -> bool                    'shed' 'stance' 'ramps' 'tapSpot' '1v1' 'proTune' 'legendary' or 'area:<id>'
//   rankFor(what) -> rank                        the rank that unlocks it (UNLOCKS)
//   activeMissions(p) -> [{ id, text, reward, done, progress }]   exactly 3
//   recordRun(p, run) -> { p, done: [mission], coins, rankUp: { from, to } | null, starter }   (p is a new object)
//   shedItems(p, cat, tyreId) / ownsItem(p, item) / buyItem(p, item, coins) -> { p, coins } | null
//   saveProgress(store, p)
//   nextUnlock(p) / goalsToRank(p, rank) / lockLabel(p, rank) / rankRoad(p) / resetCareer(p)   (1.33: the Rank Road)
//
// 1.33: the career is saved under its own clean key (tyreroll_career_v3) and a new save starts at Rank 1, whatever the
// phone did before. Nothing is worked out from old keys (the 1.31 guess from old throw counts put long-time players
// straight onto Rank 10, past everything the ranks were meant to show them). Each rank from 2 to 12 gives its
// signature tyre free on the rank-up; lug nuts buy the bonus tyres, rims and looks.
// run: { total, distance, air, height, kmh, bill, combo, siteId, areaId, tyreId, style, medal, medals: [id], hits: { kind: n },
//        snap, wobble, ramps, daily }

export const PROG_KEY = 'tyreroll_career_v3';
/** Earlier saves, never read for the rank again (kept in the reset list so a reset erases them too). */
export const OLD_PROG_KEYS = Object.freeze(['tyreroll.progress.v1']);
/** The Rank Road shows ranks 1..ROAD_MAX. */
export const ROAD_MAX = 12;
export const MAX_RANK = 20;
export const ACTIVE = 3;
export const STARTER_COINS = 40;
export const RANK_BANNER_MS = 1500;

/**
 * What each rank opens up. (1.35, the owner's rule: every screen and control (the Shed, Roll / Lob / Frisbee, the
 * launch ramp, aiming at a spot, 1v1, the daily, Air and Weights) is there from Rank 1, run 0. Ranks only open places
 * and the better tyres, rims and looks inside the Shed, which show in the lists with "Unlocks at Rank N".)
 */
export const UNLOCKS = Object.freeze({
  flick: 1, skyAim: 1, 'area:awhitu': 1,
  shed: 1, stance: 1, ramps: 1, tapSpot: 1, '1v1': 1, proTune: 1,
  'area:kenepuru': 4,
  'area:kumano': 7,
  'area:ghandruk': 10, legendary: 10,
});
/** A rank's one-line news for the banner. */
export const RANK_NEWS = Object.freeze({
  2: 'Tractor Tyre, free in the Shed',
  3: 'BMX Knobbly, free in the Shed',
  4: 'Kenepuru Sound',
  5: 'Whitewall Cruiser, free in the Shed',
  7: 'Kumano Kodō, Japan',
  10: 'Ghandruk, Nepal · gold legendary looks',
});

// ------------------------------------------------------------------ the shed catalogue
// The spec's five tyres are the spine; the rest of the game's tyres come in as the ranks go up (nothing is thrown away).
// sizeIndex: which of the family's sizes (data/tyres.js) the shed tyre is, unless the player picks another (Release
// Phase 1: size 0 for every tyre made the Off-Road Mudder a 4 kg mower wheel and the Aircraft Tyre a Cessna nosewheel).
// Left out: 0. The mudder stays an 'atv' (quad rear 25x10-12) so wheel_monster_mudder.glb still draws it.
export const SHED_TYRES = Object.freeze([
  { id: 'roadRadial', name: 'Ute Radial', tyreId: 'car', rimId: 'alloy', sizeIndex: 1, rank: 1, price: 0, perk: 'The all-rounder: rolls true and keeps going.' },
  { id: 'tractorLug', name: 'Tractor Tyre', tyreId: 'tractorRear', rimId: 'tractorSteel', sizeIndex: 1, rank: 2, price: 60, signature: true, perk: 'Huge and heavy: flattens fences, ignores sheep.' },
  { id: 'semiSlick', name: 'Semi-Slick', tyreId: 'dragSlick', rimId: 'alloy', sizeIndex: 2, rank: 2, price: 45, perk: 'Low drag: the fastest thing down a sealed road.' },
  { id: 'barrow', name: 'Barrow Wheel', tyreId: 'wheelbarrow', rimId: 'steel', rank: 3, price: 30, perk: 'Small and bouncy: hops over everything.' },
  { id: 'bmx', name: 'BMX Knobbly', tyreId: 'bmx', rimId: 'bikeSpoked', rank: 3, price: 35, signature: true, perk: 'Light: big air off every kicker.' },
  { id: 'dirtBike', name: 'Dirt Bike', tyreId: 'motoDirt', rimId: 'motoWire', rank: 4, price: 70, signature: true, perk: 'Knobbly grip that digs into a slope.' },
  { id: 'whitewall', name: 'Whitewall Cruiser', tyreId: 'car', rimId: 'chrome', sizeIndex: 1, look: { wall: 'wall.whitewall', pattern: 'pattern.whitewall' }, rank: 5, price: 150, signature: true, perk: 'Chrome and whitewalls: a Sunday cruise, with style.' },
  { id: 'vanTyre', name: 'Van Tyre', tyreId: 'van', rimId: 'steel', rank: 6, price: 110, signature: true, perk: 'A heavy road tyre that shrugs off bumps.' },
  { id: 'mudder', name: 'Off-Road Mudder', tyreId: 'atv', rimId: 'steel', sizeIndex: 3, rank: 7, price: 220, signature: true, perk: 'Fat and soft: claws through mud and paddies.' },
  { id: 'scooter', name: 'Scooter Tyre', tyreId: 'motoRoad', rimId: 'motoCast', rank: 8, price: 140, signature: true, perk: 'Nimble: leans hard and curves round.' },
  { id: 'forklift', name: 'Solid Forklift', tyreId: 'forklift', rimId: 'steel', sizeIndex: 2, rank: 9, price: 180, signature: true, perk: 'No air at all: hits like a brick.' },
  { id: 'truckTyre', name: 'Heavy Truck', tyreId: 'truck', rimId: 'truckSteel', rank: 10, price: 320, signature: true, perk: 'Momentum for days: nothing stops it.' },
  { id: 'roadBike', name: 'Road Bike', tyreId: 'roadBike', rimId: 'bikeSpoked', rank: 11, price: 160, signature: true, perk: 'Thin and fast, and it falls over a lot.' },
  { id: 'aircraft', name: 'Aircraft Tyre', tyreId: 'aircraft', rimId: 'aircraftAlloy', sizeIndex: 2, rank: 12, price: 420, signature: true, perk: 'Built for landing at 250 km/h.' },
  { id: 'earthmover', name: 'Earthmover', tyreId: 'earthmover', rimId: 'tractorSteel', sizeIndex: 1, rank: 14, price: 650, perk: 'Taller than a ute. Mind the woolshed.' },
  { id: 'dumpTruck', name: 'Dump Truck', tyreId: 'dumpTruck', rimId: 'tractorSteel', sizeIndex: 1, rank: 16, price: 900, perk: 'The biggest wheel on the farm.' },
]);
/** Rims for sale, by id; the tyre's own rim is always free. */
export const RIM_PRICES = Object.freeze({ none: 0, steel: 15, alloy: 25, chrome: 60, bikeSpoked: 10, motoWire: 30, motoCast: 30, truckSteel: 40, aircraftAlloy: 80, tractorSteel: 40, wood: 35 });
/** Legendary (gold) looks are locked until rank 10. */
export const LEGENDARY_PRICE = 1500;

// ------------------------------------------------------------------ missions
const n = (v) => (Number.isFinite(v) ? v : 0);
const hits = (r, re) => { let c = 0; const h = r.hits || {}; for (const k in h) if (re.test(k)) c += n(h[k]); return c; };
const RE = {
  fence: /^(wire|post|gate)/, sheep: /^(sheep|shorn)/, cow: /^cow/, animal: /^(sheep|shorn|cow|pig|goat|dog|chicken|duck|sika|yak|mule|macaque|possum|weka|pukeko|heron|magpie|seagull|crow)/,
  boom: /(Boom|Fire|torched|roast|zap|Pop)$|^(tyreFire|stockFire|grassFire|torched|roast|zap|launchBoom)/, farm: /^(letterbox|woolshed|ute|trough|bale|water_tank|pole|farmUte|quad)/,
  tree: /^(tree|bush)/, target: /^target/, ramp: /^ramp/, vehicle: /^(car|ute|plane|train|quad|tinny|yacht|farmUte|honked|driverFly)/, people: /^(person|trekker|porter|climber)/,
};
/** How far a one-throw mission got: the best value so far is shown as a live counter, "(180/250 m)". */
const U = { m: { post: ' m' }, s: { post: ' s', dp: 1 }, kmh: { post: ' km/h' }, pts: {}, x: { pre: 'x' }, usd: { pre: '$' }, n: {} };
function over(key, target, unit) { return { met: (r) => n(r[key]) >= target, meter: (r) => n(r[key]), target, unit }; }
function hitsOver(re, target) { return { met: (r) => hits(r, re) >= target, meter: (r) => hits(r, re), target, unit: U.n }; }
const fmtUnit = (v, u) => { const d = u.dp || 0; const x = d ? (Math.floor(v * 10 ** d) / 10 ** d).toFixed(d) : String(Math.floor(Math.max(0, v))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return `${u.pre || ''}${x}`; };
/**
 * The pool. tier: the lowest rank it is drawn at. count: missions that add up over several throws ([so far, goal]).
 * Every mission says what to do in plain words.
 */
export const MISSIONS = Object.freeze([
  // rank 1: learn the flick
  { id: 'roll100', tier: 1, reward: 10, text: 'Roll 100 m in one throw', ...over('distance', 100, U.m) },
  { id: 'score500', tier: 1, reward: 10, text: 'Score 500 in one throw', ...over('total', 500, U.pts) },
  { id: 'throws3', tier: 1, reward: 10, text: 'Throw 3 times', add: () => 1, goal: 3 },
  { id: 'air1', tier: 1, reward: 10, text: 'Get 1 second of air', ...over('air', 1, U.s) },
  { id: 'sheep1', tier: 1, reward: 12, text: 'Bowl over a sheep', ...hitsOver(RE.sheep, 1) },
  { id: 'snap1', tier: 1, reward: 12, text: 'Send it: a full-power snap flick', met: (r) => !!r.snap },
  // (1.35: not a Rank 1 goal: the map that teaches you has no fences, so it could never be done there)
  { id: 'fence1', tier: 4, reward: 20, text: 'Smash a fence', ...hitsOver(RE.fence, 1) },
  // rank 2-3: the shed and stances
  { id: 'lob1', tier: 2, reward: 15, text: 'Lob a throw and score 800', met: (r) => r.style === 'lob' && n(r.total) >= 800 },
  { id: 'frisbee1', tier: 2, reward: 15, text: 'Frisbee a tyre 60 m', met: (r) => r.style === 'frisbee' && n(r.distance) >= 60 },
  { id: 'roll300', tier: 2, reward: 15, text: 'Roll 300 m in one throw', ...over('distance', 300, U.m) },
  { id: 'tyres2', tier: 2, reward: 15, text: 'Throw 2 different tyres', set: (r) => r.tyreId, goal: 2 },
  { id: 'farm3', tier: 2, reward: 15, text: 'Hit 3 farm things in one throw', ...hitsOver(RE.farm, 3) },
  { id: 'fast50', tier: 2, reward: 15, text: 'Reach 50 km/h', ...over('kmh', 50, U.kmh) },
  { id: 'score1k', tier: 2, reward: 15, text: 'Score 1,000 in one throw', ...over('total', 1000, U.pts) },
  { id: 'lean1', tier: 2, reward: 15, text: 'Throw with a wobble', met: (r) => !!r.wobble },
  { id: 'ramp1', tier: 3, reward: 20, text: 'Fly off a ramp', ...hitsOver(RE.ramp, 1) },
  { id: 'boom1', tier: 3, reward: 20, text: 'Blow something up', ...hitsOver(RE.boom, 1) },
  { id: 'combo3', tier: 3, reward: 20, text: 'A x3 hit combo', ...over('combo', 3, U.x) },
  { id: 'spots3', tier: 3, reward: 20, text: 'Throw from 3 different spots', set: (r) => r.siteId, goal: 3 },
  { id: 'bronze1', tier: 3, reward: 20, text: 'Win a bronze medal or better', met: (r) => !!r.medal },
  { id: 'high5', tier: 3, reward: 20, text: 'Get 5 m above the ground', ...over('height', 5, U.m) },
  { id: 'hoop1', tier: 3, reward: 20, text: 'Thread a hoop', ...hitsOver(RE.target, 1) },
  // rank 4-6: Kenepuru and further
  { id: 'kenepuru', tier: 4, reward: 25, text: 'Throw at Kenepuru Sound', met: (r) => r.areaId === 'kenepuru' },
  { id: 'roll500', tier: 4, reward: 25, text: 'Roll 500 m in one throw', ...over('distance', 500, U.m) },
  { id: 'score2500', tier: 4, reward: 25, text: 'Score 2,500 in one throw', ...over('total', 2500, U.pts) },
  { id: 'animals3', tier: 4, reward: 25, text: 'Bump 3 animals in one throw', ...hitsOver(RE.animal, 3) },
  { id: 'cow1', tier: 4, reward: 25, text: 'Move a cow', ...hitsOver(RE.cow, 1) },
  { id: 'fence5', tier: 4, reward: 25, text: 'Smash 5 bits of fence in one throw', ...hitsOver(RE.fence, 5) },
  { id: 'air2', tier: 5, reward: 30, text: 'Get 2 seconds of air', ...over('air', 2, U.s) },
  { id: 'fast80', tier: 5, reward: 30, text: 'Reach 80 km/h', ...over('kmh', 80, U.kmh) },
  { id: 'bill10k', tier: 5, reward: 30, text: 'Run up a $10,000 damage bill', ...over('bill', 10000, U.usd) },
  { id: 'vehicle1', tier: 5, reward: 30, text: 'Hit a vehicle', ...hitsOver(RE.vehicle, 1) },
  { id: 'silver1', tier: 5, reward: 30, text: 'Win a silver medal or better', met: (r) => r.medal === 'silver' || r.medal === 'gold' },
  { id: 'throws10', tier: 5, reward: 30, text: 'Throw 10 times', add: () => 1, goal: 10 },
  { id: 'boom3', tier: 6, reward: 35, text: 'Set off 3 explosions or fires', add: (r) => hits(r, RE.boom), goal: 3 },
  { id: 'combo5', tier: 6, reward: 35, text: 'A x5 hit combo', ...over('combo', 5, U.x) },
  { id: 'tree3', tier: 6, reward: 35, text: 'Plough through 3 trees or bushes', ...hitsOver(RE.tree, 3) },
  // rank 7-10: Kumano and Ghandruk
  { id: 'kumano', tier: 7, reward: 40, text: 'Throw on the Kumano Kodō', met: (r) => r.areaId === 'kumano' },
  { id: 'score5k', tier: 7, reward: 40, text: 'Score 5,000 in one throw', ...over('total', 5000, U.pts) },
  { id: 'roll800', tier: 7, reward: 40, text: 'Roll 800 m in one throw', ...over('distance', 800, U.m) },
  { id: 'gold1', tier: 7, reward: 40, text: 'Win a gold medal', met: (r) => r.medal === 'gold' },
  { id: 'high8', tier: 8, reward: 45, text: 'Get 8 m above the ground', ...over('height', 8, U.m) },
  { id: 'people1', tier: 8, reward: 45, text: 'Send a walker diving', ...hitsOver(RE.people, 1) },
  { id: 'tyres5', tier: 8, reward: 45, text: 'Throw 5 different tyres', set: (r) => r.tyreId, goal: 5 },
  { id: 'bill100k', tier: 9, reward: 50, text: 'Run up a $100,000 damage bill', ...over('bill', 100000, U.usd) },
  { id: 'combo8', tier: 9, reward: 50, text: 'A x8 hit combo', ...over('combo', 8, U.x) },
  { id: 'ghandruk', tier: 10, reward: 60, text: 'Throw at Ghandruk', met: (r) => r.areaId === 'ghandruk' },
  { id: 'score10k', tier: 10, reward: 60, text: 'Score 10,000 in one throw', ...over('total', 10000, U.pts) },
  { id: 'spots8', tier: 10, reward: 60, text: 'Throw from 8 different spots', set: (r) => r.siteId, goal: 8 },
  { id: 'fast110', tier: 12, reward: 70, text: 'Reach 110 km/h', ...over('kmh', 110, U.kmh) },
  { id: 'air4', tier: 12, reward: 70, text: 'Get 4 seconds of air', ...over('air', 4, U.s) },
  { id: 'animals8', tier: 14, reward: 80, text: 'Bump 8 animals in one throw', ...hitsOver(RE.animal, 8) },
  { id: 'boom5', tier: 14, reward: 80, text: 'Set off 5 explosions or fires in one throw', ...hitsOver(RE.boom, 5) },
  { id: 'golds3', tier: 16, reward: 90, text: 'Win 3 gold medals', add: (r) => (r.medal === 'gold' ? 1 : 0), goal: 3 },
  { id: 'score20k', tier: 18, reward: 100, text: 'Score 20,000 in one throw', ...over('total', 20000, U.pts) },
  { id: 'bill1m', tier: 18, reward: 100, text: 'A million-dollar roll', ...over('bill', 1000000, U.usd) },
]);
const MISSION = new Map(MISSIONS.map((m) => [m.id, m]));

// ------------------------------------------------------------------ the state
const clampInt = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const strList = (v, max = 64) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 48))].slice(0, max) : []);

/** A fresh player. */
export function freshProgress() {
  return { v: 1, rank: 1, runs: 0, starter: false, sandbox: false, oldAreas: false, active: [], doneNow: [], done: [], count: {}, seen: {}, best: {}, owned: ['tyre:roadRadial'], equipped: 'roadRadial', rims: {} };
}

/** Clean whatever was stored (a hand-edited or old file never breaks the game). */
export function cleanProgress(o) {
  const p = freshProgress();
  if (!o || typeof o !== 'object' || Array.isArray(o)) return fill(p);
  p.rank = clampInt(o.rank, 1, MAX_RANK, 1);
  p.runs = clampInt(o.runs, 0, 1e7, 0);
  p.starter = !!o.starter;
  p.sandbox = !!o.sandbox;
  p.oldAreas = !!o.oldAreas;
  p.done = strList(o.done, 200).filter((id) => MISSION.has(id));
  // (a goal saved from before 1.35 that the rank cannot reach yet, "Smash a fence" at Rank 1, is put back in the pool:
  // fill() draws a goal that can be done in its place)
  const done = strList(o.doneNow, ACTIVE);
  const early = (id) => id === 'fence1' && p.rank < MISSION.get(id).tier && !done.includes(id);   // (one already done keeps counting)
  p.active = strList(o.active, ACTIVE).filter((id) => MISSION.has(id) && !p.done.includes(id) && !early(id));
  p.doneNow = strList(o.doneNow, ACTIVE).filter((id) => p.active.includes(id));
  for (const id of p.active) {
    const c = o.count && o.count[id];
    if (Number.isFinite(+c)) p.count[id] = clampInt(c, 0, 1e7, 0);
    const s = o.seen && o.seen[id];
    if (Array.isArray(s)) p.seen[id] = strList(s, 32);
    const b = o.best && o.best[id];
    if (Number.isFinite(+b) && +b > 0) p.best[id] = Math.min(1e9, +b);
  }
  p.owned = strList(o.owned, 200).filter((k) => /^(tyre|rim):/.test(k));
  if (!p.owned.includes('tyre:roadRadial')) p.owned.unshift('tyre:roadRadial');
  p.equipped = SHED_TYRES.some((t) => t.id === o.equipped) && p.owned.includes(`tyre:${o.equipped}`) ? o.equipped : 'roadRadial';
  if (o.rims && typeof o.rims === 'object') for (const t of SHED_TYRES) if (typeof o.rims[t.id] === 'string' && o.rims[t.id].length < 32) p.rims[t.id] = o.rims[t.id];
  return fill(p);
}

/** Top the active missions up to exactly three, the lowest tiers first, in the pool's order (deterministic). */
export function fill(p) {
  const taken = new Set([...p.active, ...p.done]);
  for (const m of MISSIONS) {
    if (p.active.length >= ACTIVE) break;
    if (m.tier <= p.rank && !taken.has(m.id)) { p.active.push(m.id); taken.add(m.id); }
  }
  // the pool for this rank is used up: draw from higher tiers (never fewer than three)
  for (const m of MISSIONS) {
    if (p.active.length >= ACTIVE) break;
    if (!taken.has(m.id)) { p.active.push(m.id); taken.add(m.id); }
  }
  // everything done (rank 20 and beyond): start the pool again, fresh counters
  if (p.active.length < ACTIVE) {
    p.done = [];
    for (const m of MISSIONS) { if (p.active.length >= ACTIVE) break; if (!p.active.includes(m.id) && m.tier <= p.rank) p.active.push(m.id); }
  }
  return p;
}

/**
 * The saved career, from its own key only. A phone with no career saved yet starts at Rank 1 with the Ute Radial,
 * however much it played before (1.33: no rank is worked out from old keys). legacy.throws only spares a player who has
 * thrown before the first-time screen with no buttons on it (runs) and the starter coins paid twice; it opens nothing.
 */
export function loadProgress(store, legacy = {}) {
  let o = null, raw = null;
  try { raw = store.getItem(PROG_KEY); o = JSON.parse(raw); } catch (_) { o = null; }
  const p = cleanProgress(o);
  const throws = Math.floor(Number(legacy && legacy.throws));
  if (raw == null && throws > 0) { p.runs = Math.min(1e7, throws); p.starter = true; }
  return p;
}

/** Start the career again at Rank 1 (Settings): missions, tyres and rims go; the count of throws stays, so the
 * first-time screen does not come back, and the starter coins are not paid again. */
export function resetCareer(p) {
  const q = freshProgress();
  q.runs = p ? clampInt(p.runs, 0, 1e7, 0) : 0;
  q.starter = q.runs > 0 || !!(p && p.starter);
  return fill(q);
}

/**
 * URL parameters for checks (?rank=N, ?runs=N, ?sandbox=1): a changed copy for this session, and save false so that
 * nothing of it is ever written over the player's own progress (review 1.31).
 */
export function checkParams(p, params) {
  if (!params || !['rank', 'runs', 'sandbox'].some((k) => params.has(k))) return { p, save: true };
  const q = { ...p };
  if (params.has('sandbox')) q.sandbox = params.get('sandbox') !== '0';
  if (params.has('rank')) q.rank = clampInt(params.get('rank'), 1, MAX_RANK, 1);
  if (params.has('runs')) q.runs = clampInt(params.get('runs'), 0, 1e7, 0);
  return { p: q, save: false };
}
export function saveProgress(store, p) {
  try { store.setItem(PROG_KEY, JSON.stringify(p)); } catch (_) { /* full or locked: carry on in memory */ }
}

// ------------------------------------------------------------------ queries
export function rankFor(what) { return UNLOCKS[what] || 1; }
/** Is it open? Sandbox opens everything. */
export function unlocked(p, what) { return !!p && (p.sandbox || p.rank >= rankFor(what) || (p.oldAreas && /^area:/.test(what))); }
/** First-time flow: before the first throw is over, the flick prompt shows (every button stays: 1.35). */
export function ftue(p) { return !!p && p.runs === 0 && !p.sandbox; }

function progressText(p, m, done = false) {
  if (done) return doneText(m);
  if (m.meter) return `${fmtUnit(Math.min(m.target, p.best[m.id] || 0), m.unit)}/${fmtUnit(m.target, m.unit)}${m.unit.post || ''}`;
  if (m.goal && m.set) return `${Math.min(m.goal, (p.seen[m.id] || []).length)}/${m.goal}`;
  if (m.goal) return `${Math.min(m.goal, p.count[m.id] || 0)}/${m.goal}`;
  return '';
}
function doneText(m) {
  if (m.meter) return `${fmtUnit(m.target, m.unit)}/${fmtUnit(m.target, m.unit)}${m.unit.post || ''}`;
  if (m.goal) return `${m.goal}/${m.goal}`;
  return '';
}
/** A mission's counter once it is done ("100/100 m"): a mission met in one throw never had a best kept. */
export function missionDoneText(id) { const m = MISSION.get(id); return m ? doneText(m) : ''; }
export function activeMissions(p) {
  return p.active.map((id) => { const m = MISSION.get(id); return { id, text: m.text, reward: m.reward, done: false, progress: progressText(p, m) }; });
}

/**
 * A finished throw. Missions it completes pay their lug nuts; all three done raises the rank by one and draws three
 * more. The first throw ever also pays the starter coins. Returns a new state (the old one is not changed).
 */
export function recordRun(prev, run) {
  const p = cleanProgress(JSON.parse(JSON.stringify(prev)));
  const r = run || {};
  p.runs = Math.min(1e7, p.runs + 1);
  let coins = 0, starter = 0;
  if (!p.starter) { p.starter = true; starter = STARTER_COINS; coins += STARTER_COINS; }
  const done = [];
  for (const id of p.active) {
    if (p.doneNow.includes(id)) continue;      // (ticked already: it waits for the other two)
    const m = MISSION.get(id);
    let ok = false;
    try {
      if (m.met) ok = !!m.met(r);
      else if (m.set) { const v = m.set(r); const s = p.seen[id] || (p.seen[id] = []); if (typeof v === 'string' && v && !s.includes(v)) s.push(v); ok = s.length >= m.goal; }
      else if (m.add) { p.count[id] = (p.count[id] || 0) + Math.max(0, n(m.add(r))); ok = p.count[id] >= m.goal; }
    } catch (_) { ok = false; }
    if (m.meter && !ok) { try { const v = n(m.meter(r)); if (v > (p.best[id] || 0)) p.best[id] = Math.min(1e9, v); } catch (_) { /* (a bad run leaves the counter) */ } }
    if (ok) { done.push({ id, text: m.text, reward: m.reward }); coins += m.reward; }
  }
  const finished = done.map((d) => d.id);
  // missions stay on the card, ticked, until all three are done; then the rank goes up and three new ones come
  p.doneNow = [...new Set([...p.doneNow, ...finished])];
  let rankUp = null;
  if (p.doneNow.length >= ACTIVE && p.active.every((id) => p.doneNow.includes(id))) {
    const from = p.rank;
    p.rank = Math.min(MAX_RANK, p.rank + 1);
    p.done.push(...p.active);
    for (const id of p.active) { delete p.count[id]; delete p.seen[id]; delete p.best[id]; }
    p.active = []; p.doneNow = [];
    fill(p);
    const award = signatureTyre(p.rank);
    if (award && !p.owned.includes(`tyre:${award.id}`)) p.owned.push(`tyre:${award.id}`);
    rankUp = { from, to: p.rank, news: RANK_NEWS[p.rank] || '', award: award ? { id: award.id, name: award.name } : null };
  }
  return { p, done, coins, starter, rankUp };
}

/** The card's list: the three active missions with ticks for the ones already done this rank. */
export function missionCard(p, fresh = []) {
  const doneNow = new Set(p.doneNow || []);
  return activeMissions(p).map((m) => {
    const done = doneNow.has(m.id);
    return { ...m, done, progress: done ? missionDoneText(m.id) : m.progress, fresh: fresh.includes(m.id) };
  });
}

// ------------------------------------------------------------------ the shed
export function shedTyre(id) { return SHED_TYRES.find((t) => t.id === id) || SHED_TYRES[0]; }
export function ownsItem(p, item) {
  if (!item) return false;
  if (p.sandbox) return true;
  if (item.kind === 'rim') return item.price === 0 || p.owned.includes(`rim:${item.id}`);
  return item.price === 0 || p.owned.includes(`tyre:${item.id}`) || (!!item.signature && p.rank >= item.rank);
}
export function itemLocked(p, item) { return !p.sandbox && p.rank < (item.rank || 1); }
/** Is it a rank's own tyre, given free on the rank-up (never sold)? */
export function isSignature(item) { return !!item && item.kind !== 'rim' && item.kind !== 'look' && !!item.signature; }
/** Buy: the new state and the coins left, or null (locked, owned or too dear). */
export function buyItem(prev, item, coins) {
  const p = cleanProgress(JSON.parse(JSON.stringify(prev)));
  if (!item || ownsItem(p, item) || itemLocked(p, item) || isSignature(item) || !(coins >= item.price)) return null;
  p.owned.push(`${item.kind === 'rim' ? 'rim' : 'tyre'}:${item.id}`);
  return { p, coins: coins - item.price };
}
/** Is anything for sale that the player can afford right now (the Shed button's amber dot)? */
export function affordable(p, coins) {
  if (!unlocked(p, 'shed')) return false;
  return SHED_TYRES.some((t) => !t.signature && !ownsItem(p, t) && !itemLocked(p, t) && coins >= t.price);
}

// ------------------------------------------------------------------ the Rank Road (1.33)
/** What a rank's road stop shows, beyond its tyre: the features from UNLOCKS, in plain words, with a one-letter icon
 * (a picture font is not sure to be on every phone, so the icons are drawn by the stylesheet from these keys). */
export const ROAD_FEATURES = Object.freeze({
  'area:awhitu': { icon: 'map', name: 'Awhitu Peninsula' }, shed: { icon: 'shed', name: 'The Shed: tyres' }, stance: { icon: 'stance', name: 'Stances: Roll · Lob · Frisbee' },
  ramps: { icon: 'ramp', name: 'Launch ramps' }, tapSpot: { icon: 'spot', name: 'Tap a spot to aim' },
  'area:kenepuru': { icon: 'map', name: 'Kenepuru Sound' }, '1v1': { icon: 'mate', name: '1v1 with a mate' },
  proTune: { icon: 'psi', name: 'Pro PSI Tuning' }, 'area:kumano': { icon: 'map', name: 'Kumano Kodō, Japan' },
  'area:ghandruk': { icon: 'map', name: 'Ghandruk, Nepal' }, legendary: { icon: 'gold', name: 'Gold legendary looks' },
});
/** The tyre a rank gives free on its rank-up (ranks 2..12; Rank 1 has the Ute Radial). */
export function signatureTyre(rank) { return SHED_TYRES.find((t) => t.signature && t.rank === rank) || null; }
/** How many mission goals are left before the player reaches that rank (0 once there). */
export function goalsToRank(p, rank) {
  if (!p || p.sandbox || p.rank >= rank) return 0;
  const doneNow = Math.min(ACTIVE, (p.doneNow || []).length);
  return (ACTIVE - doneNow) + ACTIVE * (rank - p.rank - 1);
}
/** The words on a locked button: "UNLOCKS AT RANK 3 (2 more goals)". */
export function lockLabel(p, rank) {
  const k = goalsToRank(p, rank);
  return `UNLOCKS AT RANK ${rank} (${k} more goal${k === 1 ? '' : 's'})`;
}
/** One stop on the road: its tyre and features. */
function roadStop(rank) {
  const feats = Object.keys(UNLOCKS).filter((k) => UNLOCKS[k] === rank && ROAD_FEATURES[k]).map((k) => ({ key: k, ...ROAD_FEATURES[k] }));
  const t = rank === 1 ? SHED_TYRES[0] : signatureTyre(rank);
  return { rank, tyre: t ? { id: t.id, name: t.name } : null, features: feats };
}
/** The next rank and what it brings, for the card on the hill: { rank, label, goals: done/3, tyre, features } or null. */
export function nextUnlock(p) {
  if (!p || p.rank >= MAX_RANK) return null;
  const s = roadStop(p.rank + 1);
  const label = s.tyre ? s.tyre.name : s.features.length ? s.features[0].name : `Rank ${p.rank + 1}`;
  return { ...s, label, done: Math.min(ACTIVE, (p.doneNow || []).length), of: ACTIVE };
}
/** The card's header: "RANK 1 → NEXT: Tractor Tyre (1/3 Goals)". */
export function nextHeader(p) {
  const nx = nextUnlock(p);
  if (!nx) return `RANK ${p.rank} · TOP RANK`;
  return `RANK ${p.rank} → NEXT: ${nx.label} (${nx.done}/${nx.of} Goals)`;
}
/** Ranks 1..ROAD_MAX, each { rank, tyre, features, state: 'done' | 'now' | 'next' | 'later', goals } . */
export function rankRoad(p) {
  const out = [];
  for (let r = 1; r <= ROAD_MAX; r++) {
    const s = roadStop(r);
    const reached = p.sandbox || p.rank >= r;
    out.push({ ...s, state: r === p.rank ? 'now' : reached ? 'done' : r === p.rank + 1 ? 'next' : 'later', goals: goalsToRank(p, r) });
  }
  return out;
}
