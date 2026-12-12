// A finished run against the records kept on this phone (bests here, best ever, the line records, the dearest damage
// bill), and the medal it won at its spot. Moved out of the old HUD (Clean-Slate M1) so the run-end card is a view
// of it; no DOM. store: { getItem, setItem } (localStorage or a stand-in).
import { spotMedals, bestAtSpot, medalWon } from '../data/spotMedals.js';
import { lineRecords, mergeBests, rareFeats, LINE_BESTS_KEY, topMoments } from './highlights.js';
import { shareData } from '../ui/sharePic.js';

export const BEST_KEY = 'tyreroll.best.v1';

function read(store, key, fallback) {
  try { const v = JSON.parse(store.getItem(key)); return v == null ? fallback : v; } catch (_) { return fallback; }
}
function write(store, key, v) { try { store.setItem(key, JSON.stringify(v)); } catch (_) { /* full or locked: keep going */ } }

/** The records as kept: { overall: { score, tyreName, siteName } | null, byCombo: { 'tyre|site': score }, byTyre, bill }. */
export function loadBest(store) {
  const b = read(store, BEST_KEY, null);
  return b && typeof b === 'object' ? { overall: b.overall || null, byCombo: b.byCombo || {}, byTyre: b.byTyre || {}, bill: b.bill || 0 } : { overall: null, byCombo: {}, byTyre: {}, bill: 0 };
}

/** The best medal won at a spot so far ('gold' | 'silver' | 'bronze' | null). */
export function spotMedal(store, siteId) {
  const m = medalWon(0, bestAtSpot(loadBest(store).byCombo, siteId), spotMedals(siteId));
  return m ? m.id : null;
}

/**
 * Record a run. result: scoring.finish(); ctx: { tyreId, siteId, tyreName, siteName, noMedals }.
 * Returns what the card shows: { total, personalBest, overallBest, medal, here, ever, records, top, feats, bill,
 * dearestRun, prevBill, share }.
 */
export function recordRun(store, result, ctx = {}) {
  const r = result || { total: 0, lines: [], medals: [], headline: '' };
  const total = Math.round(r.total || 0);
  const best = loadBest(store);
  const comboKey = `${ctx.tyreId || '?'}|${ctx.siteId || '?'}`;
  const prevCombo = best.byCombo[comboKey] || 0;
  const prevTyre = best.byTyre[ctx.tyreId || '?'] || 0;
  const prevOverall = best.overall ? best.overall.score : 0;
  const counts = !ctx.noMedals;           // (ramps on: a throw just for fun, no medals and no records)
  const personalBest = counts && total > 0 && total > prevCombo;
  const medal = counts && ctx.siteId ? medalWon(bestAtSpot(best.byCombo, ctx.siteId), total, spotMedals(ctx.siteId)) : null;
  const overallBest = counts && total > 0 && total > prevOverall;
  if (personalBest) best.byCombo[comboKey] = total;
  if (counts && total > prevTyre) best.byTyre[ctx.tyreId || '?'] = total;
  if (overallBest) best.overall = { score: total, tyreName: ctx.tyreName || '', siteName: ctx.siteName || '' };
  const lines = r.lines || [];
  const bests = read(store, LINE_BESTS_KEY, {});
  const records = counts ? lineRecords(lines, bests) : lines.map(() => false);
  if (counts) write(store, LINE_BESTS_KEY, mergeBests(lines, bests));
  const bill = Math.round(r.bill || 0), prevBill = best.bill || 0;
  const dearestRun = counts && bill > 0 && bill > prevBill;
  if (dearestRun) best.bill = bill;
  if (counts) write(store, BEST_KEY, best);
  const top = topMoments(lines, records);
  const stamp = personalBest ? (overallBest && prevOverall > 0 ? 'New all-time record!' : 'Personal best!') : '';
  return {
    total, personalBest, overallBest, medal, counts,
    here: counts ? Math.max(prevCombo, total) : prevCombo,
    ever: best.overall ? best.overall.score : counts ? total : 0,
    records, top, feats: rareFeats(r), bill, dearestRun, prevBill,
    share: shareData(r, ctx, top, records, { stamp, medal }),
  };
}
