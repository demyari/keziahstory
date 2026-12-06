// What does a throw score at each launch spot? Random throws with no graphics (random tyre, size, power, aim, loft and
// spin, the spot's loose stuff dealt as the game deals it), scored the way the game scores them. Prints each spot's
// spread, from which the spot medals in js/data/spotMedals.js are set (bronze about the median throw, silver about
// the top quarter, gold about the top 5%).
//
// Usage: node tools/spot-scores.mjs [runsPerSpot=120] [seed=1]
// Not in the sample: ramps, hoops, boosts, fire and the plane (the game adds them on top), and players who aim at
// things. So real players will find the medals somewhat easier than these numbers say.
import { TYRES, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { Scoring } from '../js/game/scoring.js';

const RUNS = +(process.argv[2] || 120), SEED = +(process.argv[3] || 1);
let s = SEED >>> 0 || 1;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const q = (a, f) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(f * b.length))]; };

const terrain = new Terrain();
const props = new Props(terrain);
const out = {};
const t0 = Date.now();
for (const site of terrain.launchSites) {
  const totals = [];
  for (let run = 0; run < RUNS; run++) {
    const tyre = pick(TYRES), si = Math.floor(rnd() * tyre.sizes.length), rims = rimsFor(tyre.id);
    const spec = buildWheelSpec(tyre.id, rims.length ? pick(rims).id : 'none', si);
    const params = { power: 0.45 + rnd() * 0.55, aimYaw: (rnd() - 0.5) * 0.7, loft: rnd() < 0.5 ? 0 : rnd() * 0.5, tilt: 0, yawOffset: 0, spin: rnd(), style: 'roll' };
    props.reset();
    props.shuffle(1 + Math.floor(rnd() * 1e9), site.id);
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
    totals.push(sc.finish(b.stats).total);
  }
  out[site.id] = { p50: q(totals, 0.5), p75: q(totals, 0.75), p95: q(totals, 0.95), max: Math.max(...totals) };
  process.stderr.write(`${site.id} ${JSON.stringify(out[site.id])} ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
}
console.log(JSON.stringify({ runsPerSpot: RUNS, seed: SEED, spots: out }, null, 1));
