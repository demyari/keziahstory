// The daily challenge: one throw a day, the same for everyone (spot, tyre, size, ramps and the hill's layout all come
// from the date), with today's best, the tries, and a streak of days played in a row. No DOM, no network.
//   dayKey(date) -> 'YYYY-MM-DD' (the phone's own date)      dayLabel(key) -> 'Mon 7 Dec'
//   dailyPlan(key, sites, tyres) -> { day, siteId, tyreId, sizeIndex, ramps, seed } | null
//   loadDaily(store, key) -> { day, best, tries, streak }    recordDaily(store, key, score) -> { ..., newBest }
import { mulberry32 } from '../world/terrain/noise.js';

export const DAILY_KEY = 'tyreroll.daily.v1';
const MAX_SCORE = 1e7, MAX_TRIES = 1e6, MAX_STREAK = 1e5;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad2 = (n) => String(n).padStart(2, '0');
export function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

function parse(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return d.getMonth() === +m[2] - 1 ? d : null;
}
export function dayLabel(key) { const d = parse(key); return d ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}` : ''; }
function dayNumber(key) { const d = parse(key); return d ? Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) : NaN; }

// FNV-1a of the text: the date's own number for the generator
function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

export function dailyPlan(key, sites, tyres) {
  if (!parse(key) || !Array.isArray(sites) || !sites.length || !Array.isArray(tyres) || !tyres.length) return null;
  const rnd = mulberry32(hashText('tyreroll daily ' + key));
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
  const site = pick(sites), tyre = pick(tyres);
  const n = Array.isArray(tyre.sizes) && tyre.sizes.length ? tyre.sizes.length : 1;
  const sizeIndex = Math.min(n - 1, Math.floor(rnd() * n));
  const ramps = rnd() < 0.3;
  const seed = 1 + Math.floor(rnd() * 0x7ffffffe);
  return { day: key, siteId: site.id, tyreId: tyre.id, sizeIndex, ramps, seed };
}

const whole = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
function readRec(store) {
  let o = null;
  try { o = JSON.parse(store.getItem(DAILY_KEY)); } catch (_) { o = null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { day: '', best: 0, tries: 0, streak: 0, last: '' };
  return { day: parse(o.day) ? o.day : '', best: whole(+o.best, MAX_SCORE), tries: whole(+o.tries, MAX_TRIES),
    streak: whole(+o.streak, MAX_STREAK), last: parse(o.last) ? o.last : '' };
}

// today's record; the streak still counts if the last day played was today or yesterday
export function loadDaily(store, key) {
  const r = readRec(store);
  const gap = dayNumber(key) - dayNumber(r.last);
  const streak = gap === 0 || gap === 1 ? r.streak : 0;
  if (r.day !== key) return { day: key, best: 0, tries: 0, streak };
  return { day: key, best: r.best, tries: r.tries, streak };
}

export function recordDaily(store, key, score) {
  const r = readRec(store);
  const s = whole(+score, MAX_SCORE);
  const today = r.day === key;
  const gap = dayNumber(key) - dayNumber(r.last);
  // an earlier day than the last one played (a test link to another day): its result is told, and nothing is stored
  if (gap < 0) return { day: key, best: s, tries: 1, streak: r.streak, newBest: false };
  const streak = gap === 0 ? Math.max(1, r.streak) : gap === 1 ? Math.min(MAX_STREAK, r.streak + 1) : 1;
  const best = today ? Math.max(r.best, s) : s;
  const out = { day: key, best, tries: Math.min(MAX_TRIES, (today ? r.tries : 0) + 1), streak, last: key };
  try { store.setItem(DAILY_KEY, JSON.stringify(out)); } catch (_) {}
  return { day: key, best, tries: out.tries, streak, newBest: s > 0 && s > (today ? r.best : 0) };
}
