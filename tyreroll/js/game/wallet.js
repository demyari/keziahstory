// The wallet: credits earned by throwing, the cosmetics bought with them, and which ones the tyre is wearing.
// No DOM and no rendering in here.
//
//   wallet = new Wallet(store?)          kept in localStorage (tyreroll.wallet.v1, the same file the boosts used)
//   wallet.credits                       to spend
//   wallet.earn(n)                       a finished run's pay (creditsFor)
//   wallet.owns(id) / canBuy(id) / buy(id)
//   wallet.wear(id) / wearing(slot) / look   what the tyre has on; look is { slot: id } for every slot
//   creditsFor(total, { personalBest, won, medal, daily })
//
// 1.16 and before sold boosts (one-shot helpers fired during a run). They are gone: a player who still had some is
// paid back what they cost, once, when this wallet first reads their file.

import { COSMETICS, STOCK, SLOT_IDS, cosmeticById, cleanLook } from '../data/cosmetics.js';

export const START_CREDITS = 6;

/** What the boosts cost, to pay back the ones still in hand. */
export const OLD_BOOST_PRICES = { shove: 2, hop: 2, standup: 2, spring: 3, feather: 3, magnet: 3, gold: 3, rocket: 4 };
/** The Tread looks 1.38 sold (the slot went in 1.39): what each cost, paid back once to whoever owns one. */
export const OLD_PATTERN_PRICES = Object.freeze({ 'pattern.highway': 200, 'pattern.allterrain': 500, 'pattern.slick': 1000, 'pattern.tractor': 1000,
  'pattern.tractorrev': 500, 'pattern.worn': 200, 'pattern.whitewall': 2000 });

/** Lug-Nuts on top for the medal a throw won, and for a Daily Challenge throw (Release Phase 2). */
export const MEDAL_BONUS = Object.freeze({ bronze: 4, silver: 8, gold: 15 });
export const DAILY_BONUS = 10;

/**
 * Credits for a finished run: one per 300 points (20 at most), two more for a personal best, two for beating the other
 * player; and, for a throw that scored, the medal's bonus (MEDAL_BONUS) and DAILY_BONUS for the daily.
 */
export function creditsFor(total, { personalBest = false, won = false, medal = null, daily = false } = {}) {
  const t = Number.isFinite(total) ? Math.max(0, total) : 0;
  const extra = t > 0 ? (Object.hasOwn(MEDAL_BONUS, medal) ? MEDAL_BONUS[medal] : 0) + (daily === true ? DAILY_BONUS : 0) : 0;
  return Math.min(20, Math.floor(t / 300)) + (personalBest && t > 0 ? 2 : 0) + (won ? 2 : 0) + extra;
}

const KEY = 'tyreroll.wallet.v1';
const MAX_CREDITS = 1e7;
const defaultStore = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: keep it in memory */ } },
};

export class Wallet {
  constructor(store = defaultStore) {
    this.store = store;
    this.onChange = null;
    let d = null;
    try { d = store.get(KEY); } catch (e) { /* unreadable storage: start afresh */ }
    const ok = d && typeof d === 'object';
    this.credits = ok && Number.isFinite(d.credits) ? Math.min(MAX_CREDITS, Math.max(0, Math.floor(d.credits))) : START_CREDITS;
    this.own = new Set();
    if (ok && Array.isArray(d.own)) for (const id of d.own) { const c = cosmeticById(id); if (c && c.price > 0) this.own.add(c.id); }
    this.look = cleanLook(ok ? d.wear : null);
    for (const slot of SLOT_IDS) if (!this.owns(this.look[slot])) this.look[slot] = STOCK[slot];
    // boosts still in hand from 1.16 or before: paid back once
    let refund = 0;
    if (ok && d.inv && typeof d.inv === 'object') {
      for (const [id, price] of Object.entries(OLD_BOOST_PRICES)) {
        const n = d.inv[id];
        if (Number.isFinite(n) && n > 0) refund += Math.min(99, Math.floor(n)) * price;
      }
    }
    // Tread looks from 1.38 or before: paid back once (review 1.39)
    let oldTread = false;
    if (ok && Array.isArray(d.own)) for (const id of new Set(d.own)) if (Object.hasOwn(OLD_PATTERN_PRICES, id)) { refund += OLD_PATTERN_PRICES[id]; oldTread = true; }
    this.refunded = refund;
    if (refund > 0) this.credits = Math.min(MAX_CREDITS, this.credits + refund);
    if (ok && (d.inv || oldTread)) this._save();   // (the old boosts and Tread looks are gone from the file: paid back only once)
  }

  _save() {
    try { this.store.set(KEY, { credits: this.credits, own: [...this.own], wear: { ...this.look } }); } catch (e) { /* keep it in memory */ }
  }

  _changed() {
    this._save();
    if (this.onChange) try { this.onChange(this); } catch (e) { console.error(e); }
  }

  /** Stock items are everybody's. */
  owns(id) { const c = cosmeticById(id); return !!c && (c.price === 0 || this.own.has(c.id)); }
  canBuy(id) { const c = cosmeticById(id); return !!c && c.price > 0 && !this.own.has(c.id) && this.credits >= c.price; }
  wearing(slot) { return this.look[slot] || STOCK[slot] || null; }
  get owned() { return this.own.size; }
  get forSale() { return COSMETICS.filter((c) => c.price > 0).length; }

  earn(n) {
    n = Math.max(0, Math.floor(n) || 0);
    if (!n) return 0;
    this.credits = Math.min(MAX_CREDITS, this.credits + n);
    this._changed();
    return n;
  }

  /** Buy it and put it on. */
  buy(id) {
    if (!this.canBuy(id)) return false;
    const c = cosmeticById(id);
    this.credits -= c.price;
    this.own.add(c.id);
    this.look[c.slot] = c.id;
    this._changed();
    return true;
  }

  /** Put on something already owned (or a stock item). */
  wear(id) {
    const c = cosmeticById(id);
    if (!c || !this.owns(id)) return false;
    if (this.look[c.slot] === c.id) return true;
    this.look[c.slot] = c.id;
    this._changed();
    return true;
  }
}
