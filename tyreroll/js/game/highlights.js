// Tyre Roll: Awhitu — what the result card makes a fuss of: a line that beat the player's own best for that line (a
// record), and a rare feat (a rare medal, or medals that seldom come together). Also the order and timing in which the
// card shows it all. Pure logic: no DOM, no storage; the HUD hands in what was stored and stores what comes back.
//
//   lineRecords(lines, bests)          -> [bool]   which lines beat the stored best for that line (one stored before)
//   mergeBests(lines, bests)           -> bests    the stored bests with this run's lines on top
//   rareFeats(result, table = FEATS)   -> [feat]   the rare feats in this result, rarest first, at most MAX_FEATS
//   topMoments(lines, records)         -> [index]  the lines the card shows first (records, then most points), best first
//   revealPlan(n, records, feats, o)   -> [step]   when each thing appears, with a sound for each (see below)
//   new RevealPacer(plan).run(now, fn) -> ms        runs the steps that are due; keeps bursts apart when timers are late
//
// How rare a feat is was measured, not guessed: tools/feat-sample.mjs scores thousands of random throws and counts
// how often each medal and each pair of medals comes up (js/data/featRarity.js holds the result). Real players aim at
// things, so for them some feats are less rare; the card says "rare", never "1 in N".

import { FEAT_TABLE } from '../data/featRarity.js';

export const LINE_BESTS_KEY = 'tyreroll.lineBests';
export const MAX_FEATS = 2;
const MAX_LABELS = 300, MAX_LABEL = 60;

/** Tiers, by how often the feat came up in the sample (per cent of throws). */
export const TIERS = [
  { id: 'legendary', name: 'Legendary', under: 0.25 },
  { id: 'veryrare', name: 'Very rare', under: 1 },
  { id: 'rare', name: 'Rare', under: 4 },
];
export function tierFor(pct) {
  if (!(pct >= 0)) return null;
  for (const t of TIERS) if (pct < t.under) return t;
  return null;
}

const label = (l) => (l && typeof l.label === 'string' ? l.label.slice(0, MAX_LABEL) : '');
const pts = (l) => (l && typeof l.points === 'number' && Number.isFinite(l.points) ? l.points : 0);

/** Which lines beat a best stored for that line. A line seen for the first time is not a record (everything would be). */
export function lineRecords(lines, bests) {
  const b = bests && typeof bests === 'object' ? bests : {};
  return (Array.isArray(lines) ? lines : []).map((l) => {
    const k = label(l), p = pts(l), was = Object.hasOwn(b, k) ? +b[k] : NaN;
    return !!k && p > 0 && was > 0 && p > was;
  });
}

/** The stored bests with this run's lines on top (kept small: labels cut short, at most MAX_LABELS of them). */
export function mergeBests(lines, bests) {
  const out = {};
  const b = bests && typeof bests === 'object' && !Array.isArray(bests) ? bests : {};
  for (const k of Object.keys(b)) { const v = +b[k]; if (typeof k === 'string' && k.length <= MAX_LABEL && v > 0 && Number.isFinite(v)) out[k] = v; }
  for (const l of Array.isArray(lines) ? lines : []) {
    const k = label(l), p = pts(l);
    if (k && p > 0 && !(out[k] >= p)) out[k] = p;
  }
  const keys = Object.keys(out);
  if (keys.length > MAX_LABELS) for (const k of keys.slice(0, keys.length - MAX_LABELS)) delete out[k];
  return out;
}

/**
 * The rare feats in this result: table entries whose medals are all in it (a feat that needs more medals beats one
 * it contains), rarest first. Each: { id, name, desc, pct, tier: { id, name } }.
 */
export function rareFeats(result, table = FEAT_TABLE) {
  const have = new Set(((result && result.medals) || []).map((m) => m && m.id).filter(Boolean));
  const hit = [];
  const stats = (result && result.stats) || {};
  for (const f of table) {
    if (!f.needs.every((id) => have.has(id))) continue;
    if (f.id === 'harbourrun' && stats.waterFeat === false) continue;   // (rare at Awhitu only: placeWords.js)
    const tier = tierFor(f.pct);
    // (the water at the bottom is the place's own: the Manukau at Awhitu, the Dudh Kosi in the Khumbu...)
    const desc = f.id === 'harbourrun' && result && result.stats && result.stats.water ? `Rolled into ${result.stats.water}` : f.desc;
    if (tier) hit.push({ id: f.id, name: f.name, desc, pct: f.pct, combo: f.needs.length > 1, needs: f.needs, tier: { id: tier.id, name: tier.name } });
  }
  // a feat whose medals are all part of a rarer one that is also here says nothing new
  const kept = hit.filter((f) => !hit.some((g) => g !== f && g.needs.length > f.needs.length && f.needs.every((id) => g.needs.includes(id))));
  kept.sort((a, b) => a.pct - b.pct || b.needs.length - a.needs.length);
  return kept.slice(0, MAX_FEATS).map(({ needs, ...f }) => f);
}

/**
 * The card leads with the run's best moments; the full breakdown is one tap away. Records come first (the player beat
 * their own best for that line), then the most points; ties keep the card's order. A line that lost points is never a
 * best moment, but if too few lines scored the list is filled from the rest so the card is never empty. With
 * TOP_MOMENTS + 1 lines or fewer nothing is folded away: every line, in card order.
 */
export const TOP_MOMENTS = 3;
export function topMoments(lines, records) {
  if (!Array.isArray(lines)) return [];
  const ok = [];
  lines.forEach((l, i) => { if (l && typeof l === 'object' && typeof l.label === 'string') ok.push(i); });
  if (ok.length <= TOP_MOMENTS + 1) return ok;
  const rec = (i) => !!(Array.isArray(records) && records[i]);
  const scored = ok.filter((i) => pts(lines[i]) > 0)
    .sort((a, b) => rec(b) - rec(a) || pts(lines[b]) - pts(lines[a]) || a - b);
  const out = scored.slice(0, TOP_MOMENTS);
  for (const i of ok) { if (out.length >= TOP_MOMENTS) break; if (pts(lines[i]) === 0 && !out.includes(i)) out.push(i); }
  return out;
}

/**
 * When each thing on the card appears, from the moment the card is up (ms). Every step has a sound (rule 15).
 *   { at, what: 'line', index, sound: 'pop' }       a line slides in
 *   { at, what: 'record', index, sound: 'record' }  ...and beat the player's best for it: it bursts and glows
 *   { at, what: 'feat', index, sound: 'rare' }      a rare feat's banner explodes in
 *   { at, what: 'pb', sound: 'record' }             the score is a personal best
 * A burst lights things up, so bursts are at least BURST_GAP_MS apart: never more than three a second (rule 16). So
 * with many records the personal best comes after them, later than the end of the count-up (eight records: ~3 s).
 * calm (reduced motion): the lines come in together, no bursts; the highlights are still there, as text.
 */
export const LINE_GAP_MS = 70, BURST_GAP_MS = 350, FIRST_MS = 250;
export function revealPlan(nLines, records, feats, o = {}) {
  const n = Math.max(0, Math.min(40, nLines | 0)), calm = !!o.calm, steps = [];
  if (calm) {
    if (n) steps.push({ at: FIRST_MS, what: 'lines', sound: 'pop' });
    return steps;
  }
  // the lines first, each record as its line lands; the score's personal best when its count-up ends (or after the records' bursts); the rare feats
  // last, as the finale
  const t = FIRST_MS, bursts = [];
  for (let i = 0; i < n; i++) {
    steps.push({ at: t + i * LINE_GAP_MS, what: 'line', index: i, sound: 'pop' });
    if (records && records[i]) bursts.push({ want: t + i * LINE_GAP_MS + 120, what: 'record', index: i, sound: 'record' });
  }
  if (o.pb) bursts.push({ want: o.pbAt > 0 ? o.pbAt : t, what: 'pb', sound: 'record' });
  const after = t + Math.max(0, n - 1) * LINE_GAP_MS + 300;
  for (let i = 0; i < (feats ? feats.length : 0); i++) bursts.push({ want: after, what: 'feat', index: i, sound: 'rare', late: 1 });
  bursts.sort((a, b) => (a.late || 0) - (b.late || 0) || a.want - b.want);
  let last = -Infinity;
  for (const { want, late, ...b } of bursts) { const at = Math.max(want, last + BURST_GAP_MS); last = at; steps.push({ at, ...b }); }
  steps.sort((a, b) => a.at - b.at);
  return steps;
}

/**
 * Runs a reveal plan against the clock. Timers on a busy page come late and all at once; played as they come, the
 * bursts would bunch (more than three flashes a second) and the pops would stack into one loud click. So: steps run
 * in order; a burst waits until BURST_GAP_MS after the last one that was actually shown; pops that land within
 * POP_GAP_MS of the last one heard stay quiet (that pop already answered them).
 *   run(now, fn(step, loud)) -> ms to wait before calling again, or -1 when everything has run. now: ms since card up.
 */
export const POP_GAP_MS = 40;
export class RevealPacer {
  constructor(plan) { this.plan = plan; this.i = 0; this.lastBurst = -Infinity; this.lastPop = -Infinity; }
  run(now, fn) {
    while (this.i < this.plan.length) {
      const s = this.plan[this.i];
      const isBurst = s.what === 'record' || s.what === 'feat' || s.what === 'pb';
      const due = isBurst ? Math.max(s.at, this.lastBurst + BURST_GAP_MS) : s.at;
      if (now < due) return due - now;
      this.i++;
      if (isBurst) this.lastBurst = now;
      let loud = true;
      if (s.sound === 'pop') { loud = now - this.lastPop >= POP_GAP_MS; if (loud) this.lastPop = now; }
      fn(s, loud);
    }
    return -1;
  }
}
