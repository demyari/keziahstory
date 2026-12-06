// How often does each feat happen? Random throws with no graphics: random tyre, size, launch spot, power, aim, loft
// and spin, scored the way the game scores them. Prints how often each medal and each pair of medals came up, and the
// spread of each result line's value (and triples), so "rare" on the result screen can be said from measurement, not guessed.
//
// Usage: node tools/feat-sample.mjs [runs=300] [seed=1] [--json]
// Not in the sample: ramps, hoops, boosts, fire and the plane (the game adds them on top), and real players' habits
// (they aim at things; these throws do not). So these numbers say how rare a feat is for a throw, not for a player.
import { TYRES, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { Scoring } from '../js/game/scoring.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const RUNS = +(args[0] || 300), SEED = +(args[1] || 1), JSON_OUT = process.argv.includes('--json');
let s = SEED >>> 0 || 1;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const terrain = new Terrain();
const props = new Props(terrain);
const medalCount = {}, pairCount = {}, tripleCount = {}, lineVals = {}, totals = [];
const t0 = Date.now();
for (let run = 0; run < RUNS; run++) {
  const tyre = pick(TYRES), si = Math.floor(rnd() * tyre.sizes.length), rims = rimsFor(tyre.id);
  const spec = buildWheelSpec(tyre.id, rims.length ? pick(rims).id : 'none', si);
  const site = pick(terrain.launchSites);
  const params = { power: 0.45 + rnd() * 0.55, aimYaw: (rnd() - 0.5) * 0.7, loft: rnd() < 0.5 ? 0 : rnd() * 0.5, tilt: 0, yawOffset: 0, spin: rnd(), style: 'roll' };
  props.reset();
  const b = new TyreBody(spec);
  const sc = new Scoring({ tyreSpec: spec, site, onAward: null });
  sc.start();
  const info = b.applyThrow({ ...params, position: site.position, heading: site.heading, terrain });
  sc.setThrow(params, info);
  let stopped = false;
  b.onEvent = (type, data) => { if (type === 'stopped') stopped = true; sc.onBodyEvent(type, data); };
  props.onEvent = (type, data) => sc.onPropEvent(type, data);
  const dt = 1 / 30;
  for (let i = 0; i < 90 * 30 && !stopped; i++) { b.step(dt, terrain, props); props.update(dt); sc.update(dt, b.stats); }
  const r = sc.finish(b.stats);
  totals.push(r.total);
  const ids = r.medals.map((m) => m.id).sort();
  for (const id of ids) medalCount[id] = (medalCount[id] || 0) + 1;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const k = ids[i] + '+' + ids[j]; pairCount[k] = (pairCount[k] || 0) + 1; }
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (let m = j + 1; m < ids.length; m++) { const k = ids[i] + '+' + ids[j] + '+' + ids[m]; tripleCount[k] = (tripleCount[k] || 0) + 1; }
  for (const l of r.lines) (lineVals[l.label] || (lineVals[l.label] = [])).push(l.points);
  if (!JSON_OUT && (run + 1) % 50 === 0) process.stderr.write(`${run + 1} runs, ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
}
const pct = (n) => +(100 * n / RUNS).toFixed(1);
const q = (a, f) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(f * b.length))]; };
const out = {
  runs: RUNS, seed: SEED,
  totals: { median: q(totals, 0.5), p90: q(totals, 0.9), p99: q(totals, 0.99), max: Math.max(...totals) },
  medalsPct: Object.fromEntries(Object.entries(medalCount).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, pct(n)])),
  pairsPct: Object.fromEntries(Object.entries(pairCount).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, pct(n)])),
  triplesPct: Object.fromEntries(Object.entries(tripleCount).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, pct(n)])),
  lines: Object.fromEntries(Object.entries(lineVals).map(([k, v]) => [k, { inPct: pct(v.length), median: q(v, 0.5), p90: q(v, 0.9), max: Math.max(...v) }])),
};
console.log(JSON.stringify(out, null, JSON_OUT ? 0 : 1));
