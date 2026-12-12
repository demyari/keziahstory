// Tyre Roll: Awhitu — what the game keeps between throws, and the Shed's catalogue. Pure: no DOM, no three.js; storage
// is handed in ({ getItem, setItem }).
//
// Release Phase 2 (the owner's rule): no ranks, no missions, no Rank Road, nothing locked. Every area, launch spot,
// tyre family, size and rim, the daily and 1v1 are open and free from the first boot. Lug-Nuts (game/wallet.js) buy
// looks only (data/cosmetics.js).
//
//   const p = loadProgress(store, { throws })   the saved state, every field range-checked
//   saveProgress(store, p)
//   recordThrow(p, result) -> { p, medal, news: [] }   a new state: throws, bests, the best at each spot, medals
//   unlocked(p, what) -> true                   kept for callers: nothing is ever locked
//   ownsItem(p, item) -> true / itemLocked(p, item) -> false
//   canAffordCosmetic(wallet) -> bool           the Shed's amber dot: an unowned look the wallet can pay for
//   ftue(p)                                     before the first throw is over (the finger prompt)
//   checkParams(p, params)                      ?runs=N for checks: this session only, never saved
//
// result: { total, distance, kmh, siteId, medal: 'bronze' | 'silver' | 'gold' | null }

import { COSMETICS, priceOf } from '../data/cosmetics.js';

export const PROG_KEY = 'tyreroll_career_v3';
/** Earlier saves, never read (kept so a reset erases them too). */
export const OLD_PROG_KEYS = Object.freeze(['tyreroll.progress.v1']);

// ------------------------------------------------------------------ the shed catalogue
// One entry for every tyre family in data/tyres.js, plus the whitewall preset (a car tyre with a look of its own).
// sizeIndex: which of the family's sizes the shed tyre is, unless the player picks another (Release Phase 1: size 0 for
// every tyre made the Off-Road Mudder a 4 kg mower wheel and the Aircraft Tyre a Cessna nosewheel). Left out: 0.
// The mudder stays an 'atv' (quad rear 25x10-12) so wheel_monster_mudder.glb still draws it. 1.39: the earthmover is
// size 2 (29.5R25, 624 kg) now that 20.5R25 leads its list, so it weighs what it did.
export const SHED_TYRES = Object.freeze([
  { id: 'roadRadial', name: 'Ute Radial', tyreId: 'car', rimId: 'alloy', sizeIndex: 1, price: 0, perk: 'The all-rounder: rolls true and keeps going.' },
  { id: 'tractorLug', name: 'Tractor Tyre', tyreId: 'tractorRear', rimId: 'tractorSteel', sizeIndex: 1, price: 0, perk: 'Huge and heavy: flattens fences, ignores sheep.' },
  { id: 'tractorFront', name: 'Tractor Front', tyreId: 'tractorFront', rimId: 'tractorSteel', sizeIndex: 1, price: 0, perk: 'Ribbed and stubborn: tracks straight through the paddock.' },
  { id: 'semiSlick', name: 'Semi-Slick', tyreId: 'dragSlick', rimId: 'alloy', sizeIndex: 2, price: 0, perk: 'Low drag: the fastest thing down a sealed road.' },
  { id: 'barrow', name: 'Barrow Wheel', tyreId: 'wheelbarrow', rimId: 'steel', price: 0, perk: 'Small and bouncy: hops over everything.' },
  { id: 'kidsBike', name: "Kids' Bike", tyreId: 'kidsBike', rimId: 'bikeSpoked', sizeIndex: 1, price: 0, perk: 'Tiny and light: pings off every bump.' },
  { id: 'bmx', name: 'BMX Knobbly', tyreId: 'bmx', rimId: 'bikeSpoked', price: 0, perk: 'Light: big air off every kicker.' },
  { id: 'mtb', name: 'Mountain Bike', tyreId: 'mtb', rimId: 'bikeSpoked', sizeIndex: 0, price: 0, perk: 'Big knobbly 29er: grips a rough slope.' },
  { id: 'dirtBike', name: 'Dirt Bike', tyreId: 'motoDirt', rimId: 'motoWire', price: 0, perk: 'Knobbly grip that digs into a slope.' },
  { id: 'whitewall', name: 'Whitewall Cruiser', tyreId: 'car', rimId: 'chrome', sizeIndex: 1, look: { wall: 'wall.whitewall' }, price: 0, perk: 'Chrome and whitewalls: a Sunday cruise, with style.' },
  { id: 'vanTyre', name: 'Van Tyre', tyreId: 'van', rimId: 'steel', price: 0, perk: 'A heavy road tyre that shrugs off bumps.' },
  { id: 'mudder', name: 'Off-Road Mudder', tyreId: 'atv', rimId: 'steel', sizeIndex: 1, price: 0, perk: 'Fat and soft: claws through mud and paddies.' },
  { id: 'scooter', name: 'Scooter Tyre', tyreId: 'motoRoad', rimId: 'motoCast', price: 0, perk: 'Nimble: leans hard and curves round.' },
  { id: 'forklift', name: 'Solid Forklift', tyreId: 'forklift', rimId: 'steel', sizeIndex: 2, price: 0, perk: 'No air at all: hits like a brick.' },
  { id: 'truckTyre', name: 'Heavy Truck', tyreId: 'truck', rimId: 'truckSteel', price: 0, perk: 'Momentum for days: nothing stops it.' },
  { id: 'roadBike', name: 'Road Bike', tyreId: 'roadBike', rimId: 'bikeSpoked', price: 0, perk: 'Thin and fast, and it falls over a lot.' },
  { id: 'aircraft', name: 'Aircraft Tyre', tyreId: 'aircraft', rimId: 'aircraftAlloy', sizeIndex: 2, price: 0, perk: 'Built for landing at 250 km/h.' },
  { id: 'earthmover', name: 'Earthmover', tyreId: 'earthmover', rimId: 'tractorSteel', sizeIndex: 2, price: 0, perk: 'Taller than a ute. Mind the woolshed.' },
  { id: 'dumpTruck', name: 'Dump Truck', tyreId: 'dumpTruck', rimId: 'tractorSteel', sizeIndex: 1, price: 0, perk: 'The biggest wheel on the farm.' },
]);
/** Every rim, the bare tyre ('none') included: all free. */
export const RIM_PRICES = Object.freeze({ none: 0, steel: 0, alloy: 0, chrome: 0, bikeSpoked: 0, motoWire: 0, motoCast: 0, truckSteel: 0, aircraftAlloy: 0, tractorSteel: 0,
  bikeAlloy: 0, truckAlloy: 0, otrHeavy: 0 });     // (1.39: no wooden cart wheel; an old save's 'wood' is dropped on load)
export const MEDALS = Object.freeze(['bronze', 'silver', 'gold']);

// ------------------------------------------------------------------ the state
const clampInt = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const clampNum = (v, hi) => (Number.isFinite(v) && v > 0 ? Math.min(hi, v) : 0);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
const okKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 48 && k !== '__proto__';

/** A fresh player: the Ute Radial on its own rim, nothing thrown yet. */
export function freshProgress() {
  return { v: 2, throws: 0, bestScore: 0, bestDist: 0, bestSpeed: 0, bestBySpot: {}, medals: { bronze: 0, silver: 0, gold: 0 }, equipped: 'roadRadial', rims: {} };
}

/**
 * Clean whatever was stored (a hand-edited or old file never breaks the game). An old v1 career's ranks, missions and
 * bought items are dropped; its tyre, rims and throw count carry over.
 */
export function cleanProgress(o) {
  const p = freshProgress();
  if (!isObj(o)) return p;
  p.throws = clampInt(o.throws ?? o.runs, 0, 1e7, 0);
  p.bestScore = clampNum(o.bestScore, 1e9);
  p.bestDist = clampNum(o.bestDist, 1e6);
  p.bestSpeed = clampNum(o.bestSpeed, 1e4);
  if (isObj(o.bestBySpot)) {
    let n = 0;
    for (const [k, v] of Object.entries(o.bestBySpot)) { if (n >= 200) break; if (okKey(k) && Number.isFinite(v) && v > 0) { p.bestBySpot[k] = Math.min(1e9, v); n++; } }
  }
  if (isObj(o.medals)) for (const m of MEDALS) p.medals[m] = clampInt(o.medals[m], 0, 1e7, 0) || 0;
  p.equipped = SHED_TYRES.some((t) => t.id === o.equipped) ? o.equipped : 'roadRadial';
  if (isObj(o.rims)) for (const t of SHED_TYRES) { const r = o.rims[t.id]; if (typeof r === 'string' && Object.hasOwn(RIM_PRICES, r)) p.rims[t.id] = r; }
  return p;
}

/**
 * The saved state, from its own key. legacy.throws: a phone that threw before anything was saved here is not shown
 * the first-time prompt again.
 */
export function loadProgress(store, legacy = {}) {
  let o = null, raw = null;
  try { raw = store.getItem(PROG_KEY); o = JSON.parse(raw); } catch (_) { o = null; }
  const p = cleanProgress(o);
  const throws = Math.floor(Number(legacy && legacy.throws));
  if (raw == null && throws > 0) p.throws = Math.min(1e7, throws);
  return p;
}
export function saveProgress(store, p) {
  try { store.setItem(PROG_KEY, JSON.stringify(p)); } catch (_) { /* full or locked: carry on in memory */ }
}

/** ?runs=N for checks (the first-time prompt or not): a changed copy for this session, and save false. */
export function checkParams(p, params) {
  if (!params || !params.has('runs')) return { p, save: true };
  return { p: { ...p, throws: clampInt(params.get('runs'), 0, 1e7, 0) }, save: false };
}

/** A finished throw: a new state (the old one is not changed), the medal it counted, and no news. */
export function recordThrow(prev, result) {
  const p = cleanProgress(JSON.parse(JSON.stringify(prev || {})));
  const r = isObj(result) ? result : {};
  p.throws = Math.min(1e7, p.throws + 1);
  const total = clampNum(r.total, 1e9), dist = clampNum(r.distance, 1e6), kmh = clampNum(r.kmh, 1e4);
  if (total > p.bestScore) p.bestScore = total;
  if (dist > p.bestDist) p.bestDist = dist;
  if (kmh > p.bestSpeed) p.bestSpeed = kmh;
  if (okKey(r.siteId) && total > (p.bestBySpot[r.siteId] || 0)) p.bestBySpot[r.siteId] = total;
  const medal = MEDALS.includes(r.medal) ? r.medal : null;
  if (medal) p.medals[medal] = Math.min(1e7, p.medals[medal] + 1);
  return { p, medal, news: [] };
}

// ------------------------------------------------------------------ queries (nothing is ever locked)
export function unlocked() { return true; }
export function itemLocked() { return false; }
export function ownsItem() { return true; }
/** First-time flow: before the first throw is over, the flick prompt shows (every button stays). */
export function ftue(p) { return !!p && p.throws === 0; }
export function shedTyre(id) { return SHED_TYRES.find((t) => t.id === id) || SHED_TYRES[0]; }

/** Is there a look for sale that this wallet can pay for (the Shed button's amber dot)? */
export function canAffordCosmetic(wallet) {
  if (!wallet || !Number.isFinite(wallet.credits)) return false;
  const owns = (id) => (typeof wallet.owns === 'function' ? wallet.owns(id) : false);
  return COSMETICS.some((c) => { const price = priceOf(c); return price > 0 && !owns(c.id) && wallet.credits >= price; });
}
