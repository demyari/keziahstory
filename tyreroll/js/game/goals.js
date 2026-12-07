// Goals: things to do, each paying credits once. No DOM.
//   checkGoals(store, run) -> { done: [goal...], credits }     run: what one finished throw did (see main.js goalRun)
//   goalList(store) -> [{ id, text, credits, done, progress? }]  for the Goals screen
//   loadGoals(store) -> { done: Set, sites: [], tyres: [], throws }
// run: { total, distance (m), air (s), height (m), kmh, bill ($), combo, medals: [id], siteId, tyreId, daily, dailyStreak }

export const GOALS_KEY = 'tyreroll.goals.v1';
const MAX_SEEN = 64, MAX_THROWS = 1e6;

const has = (r, id) => Array.isArray(r.medals) && r.medals.includes(id);
export const GOALS = Object.freeze([
  { id: 'score1k', text: 'Score 1,000 in one throw', credits: 10, met: (r) => r.total >= 1000 },
  { id: 'score5k', text: 'Score 5,000 in one throw', credits: 25, met: (r) => r.total >= 5000 },
  { id: 'score10k', text: 'Score 10,000 in one throw', credits: 50, met: (r) => r.total >= 10000 },
  { id: 'roll300', text: 'Roll 300 m', credits: 10, met: (r) => r.distance >= 300 },
  { id: 'roll800', text: 'Roll 800 m', credits: 30, met: (r) => r.distance >= 800 },
  { id: 'air2', text: '2 seconds in the air', credits: 15, met: (r) => r.air >= 2 },
  { id: 'high8', text: '8 m above the ground', credits: 20, met: (r) => r.height >= 8 },
  { id: 'fast80', text: 'Reach 80 km/h', credits: 15, met: (r) => r.kmh >= 80 },
  { id: 'combo5', text: 'A x5 hit combo', credits: 20, met: (r) => r.combo >= 5 },
  { id: 'combo10', text: 'A x10 hit combo', credits: 40, met: (r) => r.combo >= 10 },
  { id: 'bill10k', text: 'A $10,000 damage bill', credits: 20, met: (r) => r.bill >= 10000 },
  { id: 'bill100k', text: 'A $100,000 damage bill', credits: 50, met: (r) => r.bill >= 100000 },
  { id: 'sheep', text: 'Bowl over a sheep', credits: 10, met: (r) => has(r, 'shepherd') },
  { id: 'cow', text: 'Move a cow', credits: 10, met: (r) => has(r, 'moo') },
  { id: 'harbour', text: 'Roll all the way down into the water', credits: 40, met: (r) => has(r, 'harbour') },
  { id: 'spots5', text: 'Throw from 5 different spots', credits: 25, met: (r, g) => g.sites.length >= 5, count: (g) => [g.sites.length, 5] },
  { id: 'tyres5', text: 'Throw 5 kinds of tyre', credits: 25, met: (r, g) => g.tyres.length >= 5, count: (g) => [g.tyres.length, 5] },
  { id: 'throws50', text: 'Throw 50 times', credits: 30, met: (r, g) => g.throws >= 50, count: (g) => [g.throws, 50] },
  { id: 'daily1', text: 'Play the daily challenge', credits: 15, met: (r) => !!r.daily },
  { id: 'daily3', text: 'Daily challenge 3 days in a row', credits: 40, met: (r) => !!r.daily && r.dailyStreak >= 3 },
]);
const BY_ID = new Map(GOALS.map((g) => [g.id, g]));

const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length <= 40).slice(-MAX_SEEN) : []);
// Goals already paid while the game runs, per store: storage that cannot be read or written (a locked-down WebView,
// a full disk) must not pay the same goal on every throw.
const paid = new WeakMap();
function paidFor(store) {
  if (!store || (typeof store !== 'object' && typeof store !== 'function')) return null;
  let p = paid.get(store);
  if (!p) { p = new Set(); paid.set(store, p); }
  return p;
}

export function loadGoals(store) {
  let o = null;
  try { o = JSON.parse(store.getItem(GOALS_KEY)); } catch (_) { o = null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  const t = Number(o.throws);
  const done = new Set(ids(o.done).filter((id) => BY_ID.has(id)));
  const mem = paidFor(store);
  if (mem) for (const id of mem) done.add(id);
  return { done, sites: [...new Set(ids(o.sites))], tyres: [...new Set(ids(o.tyres))],
    throws: Number.isFinite(t) ? Math.max(0, Math.min(MAX_THROWS, Math.round(t))) : 0 };
}
function save(store, g) {
  try { store.setItem(GOALS_KEY, JSON.stringify({ done: [...g.done], sites: g.sites, tyres: g.tyres, throws: g.throws })); } catch (_) {}
}
const num = (v) => (Number.isFinite(v) ? v : 0);

export function checkGoals(store, run) {
  const g = loadGoals(store);
  const r = { ...run, total: num(run && run.total), distance: num(run && run.distance), air: num(run && run.air), height: num(run && run.height),
    kmh: num(run && run.kmh), bill: num(run && run.bill), combo: num(run && run.combo), dailyStreak: num(run && run.dailyStreak) };
  const add = (list, id) => { if (typeof id === 'string' && id && id.length <= 40 && !list.includes(id)) { list.push(id); if (list.length > MAX_SEEN) list.shift(); } };
  add(g.sites, r.siteId); add(g.tyres, r.tyreId);
  g.throws = Math.min(MAX_THROWS, g.throws + 1);
  const done = [];
  for (const goal of GOALS) {
    if (g.done.has(goal.id)) continue;
    let ok = false;
    try { ok = !!goal.met(r, g); } catch (_) { ok = false; }
    if (ok) { g.done.add(goal.id); done.push(goal); const mem = paidFor(store); if (mem) mem.add(goal.id); }
  }
  save(store, g);
  return { done, credits: done.reduce((a, x) => a + x.credits, 0) };
}

export function goalList(store) {
  const g = loadGoals(store);
  return GOALS.map((goal) => {
    const done = g.done.has(goal.id);
    const out = { id: goal.id, text: goal.text, credits: goal.credits, done };
    if (goal.count && !done) { const [n, of] = goal.count(g); out.progress = `${Math.min(n, of)} of ${of}`; }
    return out;
  });
}
