// Tyre Roll: Awhitu — the Tyre Shed's five benches as plain data (Release Phase 3). Pure: no DOM, no three.js, so
// Node tests drive it exactly as the game does. The Shed panel (ui/shedPanel.js) draws what shedModel() returns and
// calls back; main.js hands each call to shedApply() and draws again.
//
//   SHED_CATEGORIES, categoryOf(family)          the Tyre bench's filter chips (Bike .. Other)
//   shedTyresIn(cat) / shedCategories()           the Shed tyres of a kind, and the kinds that have any
//   sizesOf(shedTyre) / rimChoicesFor(shedTyre)   its family's sizes; "No rim" (air-filled tyres) and the rims that fit
//   WEIGHT_KINDS / WEIGHT_AMOUNTS                 the Weights bench: None / Balanced / Lopsided / Wobbly, Light / Heavy / Max
//   hillOMeter(spec) / telemetry(spec)            the 7-bar spec sheet: Bounce, Size, Roll, Width, Heft, Weight, Air
//   shownLook(walletLook, shedTyre, trying)       the look on the Shed wheel: what is worn, the tyre's own, a try-on
//   shedModel(ctx) -> the panel's model           ctx: { prog, picks, view, wallet, specFor, mp }
//   shedApply(ctx, kind, value) -> what changed   'tab' | 'cat' | 'tyre' | 'size' | 'rim' | 'psi' | 'usual' | 'airStop'
//                                                 | 'weight' | 'amount' | 'balanceStop' | 'slot' | 'item' | 'buy'
//   (Phase 8) sizeTierLabel(i, n), AIR_STOPS / BALANCE_STOPS, airStopOf / balanceStopOf; shedModel adds allTyres (all
//   19 in kind order), sizeShort and sizes[].short (S/M/L/XL, the tyre code only for a screen reader), meters (Speed,
//   Bounce, Smash, 0..1), airStops / offReason (Solid or No rim, when there is no air), balanceStops, and done ('Done →', or two players' next step)
//
// view (main.js owns it, the panel only shows it): { tab, cat, slot, trying }. A look tried on in the Shop is shown on
// the Shed wheel only: throwSelection() reads the wallet's look, never view.trying, and closing the Shed clears it.

import { SHED_TYRES, shedTyre } from './progression.js';
import { shedSizeIndex, PSI_MIN, PSI_MAX } from './selection.js';
import { TYRES, RIMS, rimsFor } from '../data/tyres.js';
import { SLOTS, TIERS, itemsFor, cosmeticById, priceOf } from '../data/cosmetics.js';

// (Phase 8, the Floating Glass Shed) four benches in the dock: Tyre, Rim, Feel (the air and the balance together) and
// Paint (the looks for Lug-Nuts)
export const SHED_TABS = Object.freeze([
  { id: 'tyre', label: 'Tyre' }, { id: 'rim', label: 'Rim' }, { id: 'air', label: 'Air' }, { id: 'lead', label: 'Weights' },
  { id: 'shop', label: 'Paint' },
]);
/** Other names for the benches: 1.38's 'feel' is Air (1.39 split it again); 'weights' is Weights (lead); the Lug-Nut
 *  pill's 'look' and 'paint' are Paint. */
export function shedTabId(id) {
  if (id === 'feel' || id === 'air') return 'air';
  if (id === 'weights' || id === 'lead') return 'lead';
  if (id === 'look' || id === 'looks' || id === 'paint' || id === 'shop') return 'shop';
  return SHED_TABS.some((t) => t.id === id) ? id : 'tyre';
}

/** A size as an arcade tier, never its tyre code: one size is M; two S, L; ... five XS .. XL; more S1, S2, ... */
export function sizeTierLabel(i, count) {
  if (count === 1) return 'M';
  if (count === 2) return ['S', 'L'][i];
  if (count === 3) return ['S', 'M', 'L'][i];
  if (count === 4) return ['S', 'M', 'L', 'XL'][i];
  if (count === 5) return ['XS', 'S', 'M', 'L', 'XL'][i];
  return 'S' + (i + 1);
}

/** The three Air stops (a share of the tyre's usual pressure) and the three Balance stops (the lead on it). */
export const AIR_STOPS = Object.freeze([{ id: 'soft', label: 'Soft', psi: 0.6 }, { id: 'stock', label: 'Stock', psi: 1.0 }, { id: 'hard', label: 'Hard', psi: 1.4 }]);
export const BALANCE_STOPS = Object.freeze([
  { id: 'true', label: 'True', kind: 'none', amount: 0.2 }, { id: 'lumpy', label: 'Lumpy', kind: 'lopsided', amount: 0.2 }, { id: 'wild', label: 'Wild', kind: 'wobble', amount: 0.5 },
]);
/** The Air stop nearest a pressure share. */
export function airStopOf(psi) {
  let best = AIR_STOPS[1], d = Infinity;
  for (const a of AIR_STOPS) { const e = Math.abs(a.psi - (Number.isFinite(psi) ? psi : 1)); if (e < d - 1e-9) { d = e; best = a; } }
  return best.id;
}
/** The Balance stop a lead pick shows as: none is True, two lumps (wobble) Wild, anything else Lumpy. */
export const balanceStopOf = (kind) => (!kind || kind === 'none' ? 'true' : kind === 'wobble' ? 'wild' : 'lumpy');

export const SHED_CATEGORIES = Object.freeze([
  { id: 'bike', label: 'Bike' },
  { id: 'motorbike', label: 'Motorbike' },
  { id: 'car', label: 'Car/4x4' },
  { id: 'truck', label: 'Truck' },
  { id: 'tractor', label: 'Tractor' },
  { id: 'earthmover', label: 'Earthmover' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'other', label: 'Other' },
]);

/** A tyre family's (data/tyres.js) kind, as one of the filter chips. */
export function categoryOf(family) {
  const c = String((family && (family.category || family.type)) || '').toLowerCase();
  if (/aircraft|plane|aero/.test(c)) return 'aircraft';
  if (/motor|moto|dirt|scooter/.test(c)) return 'motorbike';
  if (/bike|bicycle|cycle|bmx|mtb/.test(c)) return 'bike';
  if (/car|4x4|suv|ute|van|passenger/.test(c)) return 'car';
  if (/truck|lorry|bus/.test(c)) return 'truck';
  if (/tractor|farm/.test(c)) return 'tractor';
  if (/earth|mining|loader|dozer|haul|otr/.test(c)) return 'earthmover';
  return 'other';
}
const familyOf = (t) => TYRES.find((f) => f.id === (t && t.tyreId)) || null;
/** The kind a Shed tyre is filed under. */
export const shedCategoryOf = (t) => categoryOf(familyOf(t));
export function shedTyresIn(cat) { return SHED_TYRES.filter((t) => shedCategoryOf(t) === cat); }
export function shedCategories() { return SHED_CATEGORIES.filter((c) => shedTyresIn(c.id).length > 0); }

/** "Tractor Tyre" -> its card picture: a tyreIcon() option set (ui/dom.js). */
export function iconFor(t) {
  const cat = shedCategoryOf(t);
  const ratio = { bike: 0.82, motorbike: 0.62, car: 0.62, truck: 0.55, tractor: 0.5, earthmover: 0.45, aircraft: 0.55 }[cat] || 0.6;
  const tread = cat === 'tractor' ? 'lug' : cat === 'earthmover' || cat === 'motorbike' || t.id === 'mudder' || t.id === 'bmx' || t.id === 'mtb' ? 'knobby' : 'road';
  return { ratio, rim: true, spokes: cat === 'bike' || t.rimId === 'motoWire' ? 16 : 5, tread };
}

export function sizesOf(t) {
  const f = familyOf(t);
  return f ? f.sizes.map((s, i) => ({ i, label: s.label || `Size ${i + 1}` })) : [];
}
/** "No rim" first for a tyre that holds air (never for a solid one), then every rim that fits its family. */
export function rimChoicesFor(t) {
  const f = familyOf(t);
  const list = rimsFor(t.tyreId).filter((r) => r.id !== 'none').map((r) => ({ id: r.id, name: r.name }));
  const bare = RIMS.find((r) => r.id === 'none');
  if (!(f && f.solid)) list.unshift({ id: 'none', name: bare ? bare.name : 'No rim' });
  return list;
}
/** The rim a Shed tyre is on: the player's pick for it if it still fits, else its own. */
export function rimOf(prog, t) {
  const r = prog && prog.rims && prog.rims[t.id];
  return r && rimChoicesFor(t).some((c) => c.id === r) ? r : t.rimId;
}

export const WEIGHT_KINDS = Object.freeze([
  { id: 'none', label: 'None', tip: 'No lead on it' },
  { id: 'balanced', label: 'Balanced', tip: 'Lead all the way round: heavier, harder to stop' },
  { id: 'lopsided', label: 'Lopsided', tip: 'One lump of lead: it gallops' },
  { id: 'wobble', label: 'Wobbly', tip: 'Two lumps on opposite sides: it shimmies' },
]);
export const WEIGHT_AMOUNTS = Object.freeze([{ v: 0.05, label: 'Light' }, { v: 0.2, label: 'Heavy' }, { v: 0.5, label: 'Max' }]);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fmt1 = (v) => (Math.round(v * 10) / 10).toString();
export const KPA_TO_PSI = 0.145038;

/** How it rolls, 0..1 (015ab6c's Hill-o-Meter): bounce, roll, heft. mounted: it holds air (or is solid). */
export function hillOMeter(spec, mounted = true) {
  const mass = Math.max(0.1, spec.mass || 1);
  const R = Math.max(0.05, spec.outerRadius || 0.3);
  const heft = clamp(Math.log10(mass) / Math.log10(4000), 0.04, 1);
  const rr = spec.rollingResistance ?? 0.015;
  const roll = clamp((0.3 + 0.7 * Math.sqrt(R / 1.4)) * (1 - clamp(rr * 12, 0, 0.6)), 0.05, 1);
  const kpa = spec.airPressureKPa || 0;
  const bounce = mounted ? clamp(0.25 + (kpa / 650) * 0.65 - heft * 0.2, 0.08, 1) : clamp(0.5 - heft * 0.25, 0.1, 1);
  return { bounce, roll, heft };
}

/**
 * The spec sheet: seven bars on the scale of every tyre in the Shed, a kids' bike's to a dump truck's (size and
 * weight on a log scale). [{ id, label, f 0..1, value 'text', fun }] in sheet order.
 */
export function telemetry(spec) {
  const ROWS = [['bounce', 'Bounce', true], ['size', 'Size'], ['roll', 'Roll', true], ['width', 'Width'], ['heft', 'Heft', true], ['mass', 'Weight'], ['air', 'Air']];
  if (!spec) return ROWS.map(([id, label, fun]) => ({ id, label, f: 0, value: '—', fun: !!fun }));
  const dM = 2 * (spec.outerRadius || 0), kpa = spec.airPressureKPa || 0, mounted = kpa > 0, mass = spec.mass || 0;
  const psi = Math.round(kpa * KPA_TO_PSI);
  const logBar = (v, lo, hi) => (v > 0 ? clamp((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)), 0, 1) : 0);
  const fun = hillOMeter(spec, mounted || !!spec.solid);
  const v = {
    bounce: [fun.bounce, `${Math.round(fun.bounce * 10)}/10`],
    size: [logBar(dM, 0.25, 4), `${Math.round(dM * 100)} cm`],
    roll: [fun.roll, `${Math.round(fun.roll * 10)}/10`],
    width: [logBar(spec.width || 0, 0.02, 1.2), `${Math.round((spec.width || 0) * 1000)} mm`],
    heft: [fun.heft, `${Math.round(fun.heft * 10)}/10`],
    mass: [logBar(mass, 0.3, 5000), mass >= 1000 ? `${fmt1(mass / 1000)} t` : `${mass >= 10 ? Math.round(mass) : fmt1(mass)} kg`],
    air: [mounted ? clamp(psi / 130, 0, 1) : 0, mounted ? `${psi} psi` : spec.solid ? 'Solid' : 'None'],
  };
  return ROWS.map(([id, label, f]) => ({ id, label, f: v[id][0], value: v[id][1], fun: !!f }));
}

/** The look on the Shed wheel: what the wallet has on, the Shed tyre's own look over it, and a try-on over that. */
export function shownLook(walletLook, t, trying) {
  const look = { ...(walletLook || {}), ...((t && t.look) || {}) };
  const c = cosmeticById(trying);
  if (c) look[c.slot] = c.id;
  return look;
}

/** A fresh view: the bench open, the kind of the equipped tyre, the first look slot, nothing tried on. */
export function freshShedView(prog, tab = 'tyre') {
  return { tab: shedTabId(tab), cat: shedCategoryOf(shedTyre(prog && prog.equipped)), slot: SLOTS[0].id, trying: null };
}

/** The selection the Shed wheel is built from (main.js's specFor takes it): the throw's, with any try-on shown. */
export function shedSelection(prog, picks, view, walletLook) {
  const t = shedTyre(prog && prog.equipped);
  const w = picks.weightKind && picks.weightKind !== 'none' ? { kind: picks.weightKind, amount: picks.weightAmount } : undefined;
  return { shedId: t.id, tyreId: t.tyreId, rimId: rimOf(prog, t), sizeIndex: shedSizeIndex(t, picks), psi: picks.psi, weights: w, look: shownLook(walletLook, t, view && view.trying) };
}

/**
 * Everything the panel draws. ctx: { prog, picks, view, wallet, specFor(selection) -> spec, mp: { garageLabel } | null }.
 */
/** What the wheel on the axle looks like, as a string: the Shed builds the mesh again only when this changes. Only
 *  what the mesh is drawn from (tyre, size, rim, look, lead, glTF model); never the name or the air pressure, so a drag
 *  of the Air slider never rebuilds the wheel (review, 2026-12-11). */
export function benchKey(spec, look, extra = '') {
  if (!spec) return '';
  const v = spec.visual || {};
  return `${spec.tyreId}|${spec.sizeIndex}|${spec.rimId}|${JSON.stringify([v.tyreColor, v.sidewallColor, v.brand, v.rimPaint, v.treadArt])}|${JSON.stringify(look || null)}|${JSON.stringify(spec.weights || null)}|${JSON.stringify(spec.model || null)}|${extra}`;
}

export function shedModel(ctx) {
  const { prog, picks, view, wallet } = ctx;
  const t = shedTyre(prog.equipped);
  const sel = shedSelection(prog, picks, view, wallet ? wallet.look : null);
  let spec = null;
  try { spec = ctx.specFor ? ctx.specFor(sel) : null; } catch (e) { spec = null; }
  const sizes = sizesOf(t), size = sizes[sel.sizeIndex];
  const rims = rimChoicesFor(t), rim = rims.find((r) => r.id === sel.rimId);
  const range = spec && spec.pressureRange;
  const psi = range ? {
    on: true, value: Math.round(picks.psi * 100), read: `${Math.round(spec.airPressureKPa * KPA_TO_PSI)} psi`,
    usual: `Usual: ${Math.round(range.rated * KPA_TO_PSI)}`, atUsual: Math.abs(picks.psi - 1) < 0.02,
  } : { on: false, value: Math.round(picks.psi * 100), usual: '', atUsual: false,
    // (no air: a solid tyre, no rim at all, or a rim that holds none, as the wooden cart wheel)
    read: spec && spec.solid ? 'Solid: no air' : !rim || rim.id === 'none' ? 'No rim: no air' : `${rim.name}: no air` };
  const kind = WEIGHT_KINDS.find((k) => k.id === picks.weightKind) || WEIGHT_KINDS[0];
  // the Shop: the slot's looks, what each costs or that it is owned or on, and the Buy bar for a try-on
  const slot = SLOTS.find((s) => s.id === view.slot) || SLOTS[0];
  const coins = wallet ? wallet.credits : 0;
  const items = itemsFor(slot.id).map((c) => {
    const own = wallet ? wallet.owns(c.id) : priceOf(c) === 0, on = wallet ? wallet.wearing(c.slot) === c.id : false;
    return { id: c.id, name: c.name, slot: c.slot, tier: c.tier || null, tierName: c.price ? (TIERS[c.tier] || {}).name || '' : 'Free',
      price: priceOf(c), own, on, trying: view.trying === c.id, poor: !own && coins < priceOf(c), swatch: c };
  });
  const tc = cosmeticById(view.trying);
  const buy = tc ? { id: tc.id, name: tc.name, price: priceOf(tc), short: Math.max(0, priceOf(tc) - coins),
    info: `${(TIERS[tc.tier] || {}).name || ''} · ${priceOf(tc) > coins ? `${(priceOf(tc) - coins).toLocaleString('en-NZ')} more needed` : `you have ${coins.toLocaleString('en-NZ')}`}` } : null;
  const air = range ? psi.read : spec && spec.solid ? 'Solid' : 'No air';
  const fun = spec ? hillOMeter(spec, (spec.airPressureKPa || 0) > 0 || !!spec.solid) : { roll: 0, bounce: 0, heft: 0 };
  const airOn = airStopOf(picks.psi), balOn = balanceStopOf(picks.weightKind);
  const amount = WEIGHT_AMOUNTS.find((a) => a.v === picks.weightAmount);
  const leadRead = kind.id === 'none' ? 'None' : `${kind.label} · ${amount ? amount.label : ''}`;
  const order = SHED_CATEGORIES.map((c) => c.id);
  const allTyres = SHED_TYRES.map((x, k) => ({ x, k, c: order.indexOf(shedCategoryOf(x)) })).sort((a, b) => a.c - b.c || a.k - b.k)
    .map(({ x }) => ({ id: x.id, name: x.name, cat: shedCategoryOf(x), icon: iconFor(x), on: x.id === t.id }));
  return {
    tab: view.tab, name: t.name, sizeLabel: size ? size.label : '', sizeShort: size ? sizeTierLabel(size.i, sizes.length) : '', perk: t.perk || '', telemetry: telemetry(spec), spec, selection: sel,
    tabs: SHED_TABS.map((x) => ({ ...x, on: x.id === view.tab, value: x.id === 'tyre' ? t.name : x.id === 'rim' ? (rim ? rim.name : 'None')
      : x.id === 'air' ? air : x.id === 'lead' ? leadRead : `${coins.toLocaleString('en-NZ')} Lug-Nuts` })),
    allTyres,
    meters: [{ id: 'speed', label: 'Speed', f: fun.roll }, { id: 'bounce', label: 'Bounce', f: fun.bounce }, { id: 'smash', label: 'Smash', f: fun.heft }],
    airStops: AIR_STOPS.map((a) => ({ id: a.id, label: a.label, psi: a.psi, on: !!psi.on && a.id === airOn })),
    offReason: psi.on ? '' : !rim || rim.id === 'none' ? 'No rim' : 'Solid',          // (a solid tyre, or a wooden wheel: Solid)
    balanceStops: BALANCE_STOPS.map((b) => ({ id: b.id, label: b.label, on: b.id === balOn })),
    cats: shedCategories().map((c) => ({ ...c, on: c.id === view.cat })),
    tyres: shedTyresIn(view.cat).map((x) => ({ id: x.id, name: x.name, icon: iconFor(x), on: x.id === t.id })),
    sizes: sizes.map((s) => ({ ...s, short: sizeTierLabel(s.i, sizes.length), on: s.i === sel.sizeIndex })),
    rims: rims.map((r) => ({ ...r, on: r.id === sel.rimId })),
    psi,
    weights: WEIGHT_KINDS.map((k) => ({ ...k, on: k.id === kind.id })),
    amounts: WEIGHT_AMOUNTS.map((a) => ({ ...a, on: kind.id !== 'none' && a.v === picks.weightAmount, off: kind.id === 'none' })),
    shop: { coins, owned: wallet ? wallet.owned : 0, forSale: wallet ? wallet.forSale : 0, slot: slot.id, blurb: slot.blurb,
      slots: SLOTS.map((s) => ({ id: s.id, name: s.name, on: s.id === slot.id })), items, buy },
    back: ctx.mp ? ctx.mp.garageLabel || 'Pick a launch spot' : '← Back to Hill',
    done: ctx.mp ? ctx.mp.garageLabel || 'Pick a launch spot' : 'Done →', mp: !!ctx.mp,
  };
}

/**
 * One tap in the panel. Changes prog / picks / view (and the wallet, for wear and buy) in place and says what changed:
 * { prog, picks, look, wheel (the Shed wheel must be built again), sound: 'pop' | 'try' | 'wear' | 'buy' | 'no' | 'tab' }.
 * Nothing it does can change a throw but the equipped tyre, its size and rim, the air, the lead and what is worn.
 */
export function shedApply(ctx, kind, value) {
  const { prog, picks, view, wallet } = ctx;
  const out = { prog: false, picks: false, look: false, wheel: false, sound: 'pop' };
  const t = shedTyre(prog.equipped);
  switch (kind) {
    case 'tab': view.tab = shedTabId(value); out.sound = 'tab'; break;
    case 'cat': {
      if (!SHED_CATEGORIES.some((c) => c.id === value)) return null;
      view.cat = value;
      // (the kind's first tyre goes on, unless the one on the axle is of that kind already)
      if (shedCategoryOf(t) !== value) { const first = shedTyresIn(value)[0]; if (first) { prog.equipped = first.id; out.prog = out.wheel = true; } }
      break;
    }
    case 'tyre': {
      const x = SHED_TYRES.find((s) => s.id === value);
      if (!x) return null;
      prog.equipped = x.id; view.cat = shedCategoryOf(x); out.prog = out.wheel = true;
      break;
    }
    case 'size': {
      const n = sizesOf(t).length, i = Number(value);
      if (!Number.isInteger(i) || i < 0 || i >= n) return null;
      picks.sizes = { ...(picks.sizes || {}), [t.id]: i }; out.picks = out.wheel = true;
      break;
    }
    case 'rim': {
      if (!rimChoicesFor(t).some((r) => r.id === value)) return null;
      prog.rims = { ...(prog.rims || {}), [t.id]: value }; out.prog = out.wheel = true;
      break;
    }
    case 'psi': {
      let v = Number(value);
      if (!Number.isFinite(v)) return null;
      v = clamp(v, PSI_MIN, PSI_MAX);
      if (Math.abs(v - 1) <= 0.04 + 1e-9) v = 1;         // (snaps to the usual pressure, 0.96 and 1.04 included)
      picks.psi = Math.round(v * 100) / 100; out.picks = true;
      break;
    }
    case 'usual': picks.psi = 1; out.picks = true; break;
    case 'airStop': {
      const a = AIR_STOPS.find((x) => x.id === value);
      if (!a) return null;
      const sp = (() => { try { return ctx.specFor ? ctx.specFor(shedSelection(prog, picks, view, wallet ? wallet.look : null)) : null; } catch (_) { return null; } })();
      if (sp && !sp.pressureRange) return null;                // (a solid tyre or no rim: no air to set)
      picks.psi = a.psi; out.picks = true;
      break;
    }
    case 'balanceStop': {
      const b = BALANCE_STOPS.find((x) => x.id === value);
      if (!b) return null;
      picks.weightKind = b.kind; picks.weightAmount = b.amount; out.picks = out.wheel = true;
      break;
    }
    case 'weight': {
      if (!WEIGHT_KINDS.some((k) => k.id === value)) return null;
      picks.weightKind = value; out.picks = out.wheel = true;
      break;
    }
    case 'amount': {
      if (picks.weightKind === 'none' || !WEIGHT_AMOUNTS.some((a) => a.v === Number(value))) return null;
      picks.weightAmount = Number(value); out.picks = out.wheel = true;
      break;
    }
    case 'slot': {
      if (!SLOTS.some((s) => s.id === value)) return null;
      view.slot = value; view.trying = null; out.wheel = true; out.sound = 'try';
      break;
    }
    case 'item': {
      const c = cosmeticById(value);
      if (!c || !wallet) return null;
      if (wallet.owns(c.id)) { view.trying = null; wallet.wear(c.id); out.look = true; out.sound = 'wear'; }
      else { view.trying = view.trying === c.id ? null : c.id; out.sound = 'try'; }
      view.slot = c.slot; out.wheel = true;
      break;
    }
    case 'buy': {
      const id = view.trying;
      if (!wallet || !id) return null;
      const ok = wallet.buy(id);
      if (ok) { view.trying = null; out.look = true; }
      out.wheel = true; out.sound = ok ? 'buy' : 'no'; out.bought = ok ? id : null;
      break;
    }
    default: return null;
  }
  return out;
}
