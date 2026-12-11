// Tyre Roll: Awhitu — what the next throw uses (Clean-Slate M1/M4): the tyre equipped in the shed, its rim, the spot,
// the ramps, and the Pro Tune dials. Pure: no DOM, no three.js.
//
//   loadPicks(store) / savePicks(store, picks)   { siteId, ramps, pressure 0..4, balance 0..4, sizes { shedId: index } }
//   shedSizeIndex(shedTyre, picks) -> the size a shed tyre is thrown at: the player's pick, else its own sizeIndex
//   throwSelection(prog, picks, fallbackSite, look) -> the selection startAim takes
//   shedStats(spec) -> [{ label, value 1..10 }]   Speed, Bounce, Stability, from the wheel's own physics numbers
import { shedTyre, unlocked, SHED_TYRES } from './progression.js';
import { TYRES } from '../data/tyres.js';

export const PICKS_KEY = 'tyreroll.selection.v1';
/** Pro Tune: the air-pressure dial's stops, as a fraction of the tyre's usual pressure (Soft grip .. Hard bounce). */
export const PRESSURE_PSI = Object.freeze([0.5, 0.75, 1, 1.25, 1.55]);
/** The wheel-balance dial's stops (True .. Wild wobble): lead on the rim (data/tyres.js weights). */
export const BALANCE = Object.freeze([
  null,
  Object.freeze({ kind: 'balanced', amount: 0.2 }),
  Object.freeze({ kind: 'lopsided', amount: 0.12 }),
  Object.freeze({ kind: 'lopsided', amount: 0.3 }),
  Object.freeze({ kind: 'wobble', amount: 0.35 }),
]);
const stop = (v, d) => (Number.isFinite(+v) ? Math.max(0, Math.min(4, Math.round(+v))) : d);

const sizeCount = (tyreId) => { const f = TYRES.find((t) => t.id === tyreId); return f ? f.sizes.length : 1; };
/** A size index for a shed tyre, or null: an integer within its family's sizes. */
function cleanSize(t, v) {
  return t && Number.isInteger(v) && v >= 0 && v < sizeCount(t.tyreId) ? v : null;
}
export function cleanPicks(o) {
  const x = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  // (sizes picked in the shed, per shed tyre: only known tyres and sizes their family has)
  const sizes = {};
  if (x.sizes && typeof x.sizes === 'object' && !Array.isArray(x.sizes)) {
    for (const t of SHED_TYRES) { const s = Object.hasOwn(x.sizes, t.id) ? cleanSize(t, x.sizes[t.id]) : null; if (s !== null) sizes[t.id] = s; }
  }
  return { siteId: typeof x.siteId === 'string' && x.siteId.length <= 48 ? x.siteId : null, ramps: !!x.ramps, pressure: stop(x.pressure, 2), balance: stop(x.balance, 0), sizes };
}
/** The size a shed tyre is thrown at: the one picked for it in the shed, else its own default (SHED_TYRES sizeIndex). */
export function shedSizeIndex(t, picks) {
  const own = picks && picks.sizes && Object.hasOwn(picks.sizes, t.id) ? cleanSize(t, picks.sizes[t.id]) : null;
  if (own !== null) return own;
  return cleanSize(t, t.sizeIndex ?? 0) ?? 0;
}
export function loadPicks(store) {
  let o = null;
  try { o = JSON.parse(store.getItem(PICKS_KEY)); } catch (_) { o = null; }
  return cleanPicks(o);
}
export function savePicks(store, p) {
  try { store.setItem(PICKS_KEY, JSON.stringify(cleanPicks(p))); } catch (_) { /* carry on in memory */ }
}

/** The selection for the next throw. look: the wallet's look (the tyre's own look, if it has one, goes on top). */
export function throwSelection(prog, picks, fallbackSite, look = undefined) {
  const t = shedTyre(prog && prog.equipped);
  const rimId = (prog && prog.rims && prog.rims[t.id]) || t.rimId;
  const tune = unlocked(prog, 'proTune');
  const w = tune ? BALANCE[picks.balance] : null;
  return {
    tyreId: t.tyreId, sizeIndex: shedSizeIndex(t, picks), rimId, siteId: picks.siteId || fallbackSite, ramps: !!picks.ramps,
    psi: tune ? PRESSURE_PSI[picks.pressure] : 1,
    weights: w ? { kind: w.kind, amount: w.amount } : undefined,
    look: t.look ? { ...(look || {}), ...t.look } : look,
    shedId: t.id,
  };
}

const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const to10 = (u) => Math.max(1, Math.min(10, Math.round(1 + 9 * c01(u))));
/**
 * The shed card's three bars, 1..10, from the physics spec (data/tyres.js buildWheelSpec):
 *   Speed      low rolling resistance and a big wheel (rolls over bumps)
 *   Bounce     restitution, raised by pressure
 *   Stability  wide for its size, and heavy
 */
export function shedStats(s) {
  if (!s) return [];
  const R = s.outerRadius || 0.3, crr = Number.isFinite(s.rollingResistance) ? s.rollingResistance : 0.015;
  const speed = 0.55 * c01(1 - (crr - 0.004) / 0.026) + 0.45 * c01(Math.log(R / 0.15) / Math.log(6.5));
  const e = Number.isFinite(s.restitution) ? s.restitution : 0.8;
  const pr = Number.isFinite(s.pressureRatio) ? s.pressureRatio : 1;
  const bounce = c01((e - 0.55) / 0.38) * 0.85 + c01((pr - 0.5) / 1.1) * 0.15;
  const ratio = (s.width || 0.1) / R;
  const stab = 0.55 * c01(ratio / 0.75) + 0.45 * c01(Math.log10(Math.max(1, s.mass || 1)) / 3);
  return [{ label: 'Speed', value: to10(speed) }, { label: 'Bounce', value: to10(bounce) }, { label: 'Stability', value: to10(stab) }];
}
