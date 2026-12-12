// Tyre Roll: Awhitu — what the next throw uses (Clean-Slate M1/M4): the tyre equipped in the shed, its rim, the spot,
// the ramps, and the Pro Tune dials. Pure: no DOM, no three.js.
//
//   loadPicks(store) / savePicks(store, picks)   { siteId, ramps, psi 0.33..1.6, weightKind, weightAmount, sizes { shedId: index } }
//     (Release Phase 3: the Air bench's slider and the Lead bench's chips. A save from before, with the 1.35 dials'
//      pressure 0..4 and balance 0..4, is read through PRESSURE_PSI and BALANCE)
//   shedSizeIndex(shedTyre, picks) -> the size a shed tyre is thrown at: the player's pick, else its own sizeIndex
//   throwSelection(prog, picks, fallbackSite, look) -> the selection startAim takes
//   shedStats(spec) -> [{ label, value 1..10 }]   Speed, Bounce, Stability, from the wheel's own physics numbers
import { shedTyre, unlocked, SHED_TYRES } from './progression.js';
import { TYRES, rimFits } from '../data/tyres.js';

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
/** The Air bench's range: a third of the usual pressure up to 1.6 times it (data/tyres.js pressureRange). */
export const PSI_MIN = 0.33, PSI_MAX = 1.6;
export const WEIGHT_KIND_IDS = Object.freeze(['none', 'balanced', 'lopsided', 'wobble']);
export const WEIGHT_AMOUNT_VALUES = Object.freeze([0.05, 0.2, 0.5]);
/** The nearest of the Lead bench's amounts (a tie goes to the larger). */
const nearAmount = (a) => WEIGHT_AMOUNT_VALUES.reduce((b, v) => (Math.abs(v - a) <= Math.abs(b - a) + 1e-9 ? v : b), WEIGHT_AMOUNT_VALUES[0]);

const sizeCount = (tyreId) => { const f = TYRES.find((t) => t.id === tyreId); return f ? f.sizes.length : 1; };
/** A size index for a shed tyre, or null: an integer within its family's sizes. */
function cleanSize(t, v) {
  return t && Number.isInteger(v) && v >= 0 && v < sizeCount(t.tyreId) ? v : null;
}
/** The sizes families had before 1.39 (code and kg), for the families whose size lists changed then: a size index
 * saved by 1.38 or earlier is moved to the same code, or else to the size nearest its weight (review 1.39: an old
 * Earthmover pick of 29.5R25 must stay the 624 kg tyre, not become the 410 kg one at the same index). */
const SIZES_138 = Object.freeze({
  atv: [['15x6.00-6', 1.8], ['18x8.50-8', 3.2], ['25x8-12', 7], ['25x10-12', 8.6]],
  car: [['175/65R14', 6.7], ['205/55R16', 8.6], ['265/70R17', 23.5]],
  tractorFront: [['7.50-16', 18], ['11.2R24', 45], ['380/70R24', 70]],
  earthmover: [['23.5R25', 410], ['29.5R25', 624], ['40.00R57', 3900]],
  dragSlick: [['26x4.5-15', 4.6], ['28x10.5-15', 9.8], ['33x16-15', 17], ['36x17.5-16', 23]],
});
export const PICKS_VERSION = 2;
function sizeFrom138(tyreId, v) {
  const was = SIZES_138[tyreId] && Number.isInteger(v) ? SIZES_138[tyreId][v] : null;
  const f = TYRES.find((t) => t.id === tyreId);
  if (!was || !f) return v;
  const same = f.sizes.findIndex((s) => s.code === was[0]);
  if (same >= 0) return same;
  let best = 0;
  for (let i = 1; i < f.sizes.length; i++) if (Math.abs(Math.log(f.sizes[i].mass / was[1])) < Math.abs(Math.log(f.sizes[best].mass / was[1]))) best = i;
  return best;
}
export function cleanPicks(o) {
  const x = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  const old = x.v !== PICKS_VERSION;      // (a save from before 1.39: its size indexes are moved to the new lists)
  // (sizes picked in the shed, per shed tyre: only known tyres and sizes their family has)
  const sizes = {};
  if (x.sizes && typeof x.sizes === 'object' && !Array.isArray(x.sizes)) {
    for (const t of SHED_TYRES) {
      if (!Object.hasOwn(x.sizes, t.id)) continue;
      const s = cleanSize(t, old ? sizeFrom138(t.tyreId, x.sizes[t.id]) : x.sizes[t.id]);
      if (s !== null) sizes[t.id] = s;
    }
  }
  // air: the slider's fraction of the usual pressure; an old save's dial stop if there is no slider value yet
  const psiRaw = Number.isFinite(x.psi) ? x.psi : x.pressure != null && Number.isFinite(+x.pressure) ? PRESSURE_PSI[stop(x.pressure, 2)] : 1;
  const psi = Math.round(Math.max(PSI_MIN, Math.min(PSI_MAX, psiRaw)) * 100) / 100;
  // lead: a kind and how much; an old save's balance dial if neither is there
  let weightKind = 'none', weightAmount = 0.2;
  if (typeof x.weightKind === 'string' || x.weightAmount != null) {
    weightKind = WEIGHT_KIND_IDS.includes(x.weightKind) ? x.weightKind : 'none';
    weightAmount = WEIGHT_AMOUNT_VALUES.includes(x.weightAmount) ? x.weightAmount : 0.2;
  } else if (x.balance != null && Number.isFinite(+x.balance)) {
    const b = BALANCE[stop(x.balance, 0)];
    if (b) { weightKind = b.kind; weightAmount = nearAmount(b.amount); }
  }
  return { v: PICKS_VERSION, siteId: typeof x.siteId === 'string' && x.siteId.length <= 48 ? x.siteId : null, ramps: !!x.ramps, psi, weightKind, weightAmount, sizes };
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
  const want = prog && prog.rims && prog.rims[t.id];
  const rimId = want && rimFits(t.tyreId, want) ? want : t.rimId;         // (1.39: a rim it no longer takes falls back)
  const tune = unlocked(prog, 'proTune');
  const p = cleanPicks(picks);
  const w = tune && p.weightKind !== 'none' ? { kind: p.weightKind, amount: p.weightAmount } : null;
  return {
    tyreId: t.tyreId, sizeIndex: shedSizeIndex(t, picks), rimId, siteId: picks.siteId || fallbackSite, ramps: !!picks.ramps,
    psi: tune ? p.psi : 1,
    weights: w || undefined,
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
