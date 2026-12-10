// Works out where the ramps go for each launch spot and writes js/world/rampData.js.
// Method: one giant ski jump a short way down each spot's line (past the foot of the launch ramp), then smaller kickers further down. After each
// ramp is placed the throws are simulated again WITH the ramps so far, so each next ramp stands where tyres
// really go once they have come off the previous ones. A ramp is only placed on clear ground (no fence, tree,
// building, water or road in its footprint) and its lip is kept low enough that tyres arriving at the usual
// speed make it over.
// Usage: node tools/plan-ramps.mjs        (one worker process per launch spot; a few minutes on a multi-core machine)
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { RampSet, launchReach } from '../js/world/ramps.js';
import { simulateThrows, bigAirJump, WHEELS } from './lib/throws.mjs';
import { mergeFresh } from './lib/merge.mjs';

const AREA = (process.argv.find((a) => a.startsWith('--area=')) || '').slice(7);   // another place's spots (world/areas.js); the other places' data is kept
const terrain = new Terrain(undefined, AREA ? { area: AREA } : undefined);
const props = new Props(terrain);
props.shuffle(0);        // (the loose stuff that is somewhere new each roll is left out of the planning)
const AIMS = [-0.3, -0.15, 0, 0.15, 0.3];
const POWERS = [0.65, 1];
const g = 9.81;
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
const out = [];

// every throw starts from the launch ramp, pointing where it is aimed; `placed` = the stage ramps built so far
const SIM_WHEELS = WHEELS.filter((w) => w[0] !== 'mtb' && w[0] !== 'aircraft');
const simulate = (site, placed = []) => simulateThrows(terrain, props, site, { wheels: SIM_WHEELS, aims: AIMS, powers: POWERS, stage: placed, seconds: 80 });

/** Is the ground under a ramp of this size clear and sensible? */
// (a spot whose throws all go down a gully of scrub would get no ramps at all, Bush Edge 1.23: there the planning is
// done again with the scrub allowed, the deck built over it)
let scrubOK = false;
function clear(def, others, allowRoad = false) {
  const dl = Math.hypot(def.dx, def.dz), dx = def.dx / dl, dz = def.dz / dl, hw = def.W / 2;
  const cols = [];
  let lo = Infinity, hi = -Infinity;
  for (let s = -3; s <= def.L + 10; s += 2) for (let u = -hw - 7; u <= hw + 7; u += 2) {
    const x = def.x + dx * s - dz * u, z = def.z + dz * s + dx * u;
    if (Math.abs(x) > 980 || Math.abs(z) > 980) return 'edge of the world';
    const gr = terrain.groundAt(x, z);
    if (gr.isWater) return 'water';
    if (!allowRoad && /Road/.test(gr.id) && Math.abs(u) <= hw + 1) return 'road';
    // (never on a runway or where the plane taxis, even when a road is allowed: Nepal's Lukla, props.trackOut)
    if (props.trackOut && props.trackOut(x, z, 0) && Math.abs(u) <= hw + 1) return "the plane's way";
    if (!scrubOK && gr.id === 'scrub' && Math.abs(u) <= hw && s >= 0 && s <= def.L) return 'scrub';
    // (junk, tents and the like are cleared away for a ramp; fences, trees, buildings and stock are not)
    const nc = props.queryColliders(x, z, 1.6, cols);
    for (let i = 0; i < nc; i++) if (cols[i]._sys !== props.stuff) return 'something in the way: ' + (cols[i].kind || '?');
    if (Math.abs(s) < 0.1) { const h = terrain.groundHeightAt(x, z); if (Math.abs(u) <= hw) { lo = Math.min(lo, h); hi = Math.max(hi, h); } }
  }
  if (hi - lo > def.W * 0.22) return 'too much side slope';
  for (const o of others) if (Math.hypot(o.x - def.x, o.z - def.z) < o.L + def.L + 14) return 'too close to another ramp';
  for (const s of terrain.launchSites) if (Math.hypot(s.position.x - def.x, s.position.z - def.z) < launchReach(s) + 4) return 'on a launch ramp';
  return null;
}

/** The lip slope for a ramp at this place: as steep as the tyres' usual speed allows, never more than maxLip. */
function lipFor(def, speed, maxLip) {
  const dl = Math.hypot(def.dx, def.dz), dx = def.dx / dl, dz = def.dz / dl;
  const G = (s) => terrain.groundHeightAt(def.x + dx * s, def.z + dz * s);
  const m0 = (G(6) - G(-6)) / 12;
  const head = speed * speed / (2 * g) * 1.4;      // rolling energy as a height (translation + spin)
  let m1 = maxLip;
  for (; m1 > 0.05; m1 -= 0.01) {
    // climb from the lowest point of the curve to the lip
    const sMin = m1 > m0 ? Math.max(0, Math.min(def.L, -m0 * def.L / (m1 - m0))) : 0;
    const y = (s) => m0 * s + (m1 - m0) * s * s / (2 * def.L);
    const climb = y(def.L) - y(sMin);
    const net = y(def.L);                           // lip relative to the entry (negative = lower)
    if (climb <= 0.3 * head + Math.max(0, -net) * 0.6) break;
  }
  return r3(Math.max(0.05, m1));
}

/** Keep a ramp from towering on steep ground: shorten it until its lip stands no more than maxLipHeight above the hill. */
export function capLength(def, maxLipHeight, minL) {
  const dl = Math.hypot(def.dx, def.dz), dx = def.dx / dl, dz = def.dz / dl;
  const G = (s) => terrain.groundHeightAt(def.x + dx * s, def.z + dz * s);
  const y0 = G(0), m0 = (G(6) - G(-6)) / 12;
  let L = def.L;
  for (; L > minL; L -= 1) {
    const lipY = y0 + m0 * L + (def.lip - m0) * L / 2;
    if (lipY - G(L) <= maxLipHeight) break;
  }
  def.L = L;
  return def;
}

/** Busiest point where the simulated tyres cross a ring of radius D around the launch spot, on the ground. */
function busiest(runs, site, D, rad) {
  const cross = [];
  for (const r of runs) for (const p of r.path) {
    if (Math.hypot(p[0] - site.position.x, p[2] - site.position.z) >= D) { cross.push(p); break; }
  }
  const grounded = cross.filter((p) => !p[5]);
  const use = grounded.length >= 6 ? grounded : cross;
  const scored = use.map((c) => ({ c, n: use.filter((o) => Math.hypot(c[0] - o[0], c[2] - o[2]) <= rad).length })).sort((a, b) => b.n - a.n);
  return { scored, total: runs.length };
}

function candidate(scoredItem, use, rad, L, W, kind) {
  const c = scoredItem.c;
  const near = use.filter((o) => Math.hypot(c[0] - o[0], c[2] - o[2]) <= rad);
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  let vx = 0, vz = 0;
  for (const p of near) { const l = Math.hypot(p[3], p[4]) || 1; vx += p[3] / l; vz += p[4] / l; }
  const vl = Math.hypot(vx, vz) || 1;
  return { kind, x: med(near.map((p) => p[0])), z: med(near.map((p) => p[2])), dx: vx / vl, dz: vz / vl, L, W, speed: med(near.map((p) => p[6])), share: near.length };
}

const stats = (runs) => {
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  return `median run ${med(runs.map((r) => r.dist)).toFixed(0)} m, longest air ${med(runs.map((r) => r.air)).toFixed(1)} s, highest ${med(runs.map((r) => r.maxH)).toFixed(1)} m`;
};

if (process.argv.includes('--cap')) {
  // apply the height cap to the existing data without planning again
  const { RAMP_DATA } = await import('../js/world/rampData.js');
  const head = readFileSync(new URL('../js/world/rampData.js', import.meta.url), 'utf8').split('export const')[0];
  for (const list of Object.values(RAMP_DATA)) for (const d of list) { const L0 = d.L; capLength(d, d.kind === 'ski' ? 9 : 3.2, d.kind === 'ski' ? 14 : 7); if (d.L !== L0) console.log(d.kind, 'at', d.x, d.z, 'shortened', L0, '->', d.L); }
  writeFileSync(new URL('../js/world/rampData.js', import.meta.url), head + 'export const RAMP_DATA = ' + JSON.stringify(RAMP_DATA, null, 1) + ';\n');
  process.exit(0);
}
const onlySite = (process.argv.find((a) => a.startsWith('--site=')) || '').slice(7);
const outFile = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
if (!onlySite) {
  // parent: one worker per spot, then gather
  const dir = mkdtempSync(join(tmpdir(), 'ramps-'));
  const self = fileURLToPath(import.meta.url);
  await Promise.all(terrain.launchSites.map((s) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [self, ...(AREA ? [`--area=${AREA}`] : []), `--site=${s.id}`, `--out=${join(dir, s.id + '.json')}`], { stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${s.id} failed`))));
  })));
  const mine = {};
  for (const s of terrain.launchSites) mine[s.id] = JSON.parse(readFileSync(join(dir, s.id + '.json'), 'utf8'));
  // a spot left with no clear ground for any ramp keeps the ramps it had (the ground under them has not changed; Kenepuru's
  // bach, 1.25: its throws now go down over scrub and fences, yet 40 of 70 still go over its old ski jump)
  const { RAMP_DATA: before } = await import('../js/world/rampData.js');
  for (const s of terrain.launchSites) if (!mine[s.id].length && before[s.id] && before[s.id].length) { mine[s.id] = before[s.id]; console.log(`${s.id.padEnd(14)} no ramps found: kept the ${before[s.id].length} it had`); }
  const all = await mergeFresh(new URL('../js/world/rampData.js', import.meta.url).href, 'RAMP_DATA', mine);   // (the other places' spots are kept)
  const body = `// Generated by tools/plan-ramps.mjs: the ramps for each launch spot when "Ramps" is switched on.\n// kind 'ski' = the giant ski jump near the top, 'kicker' = a smaller ramp further down. x, z = centre of the entry edge;\n// dx, dz = direction of travel; L, W = deck length and width (m); lip = slope of the deck at its end.\nexport const RAMP_DATA = ${JSON.stringify(all, null, 1)};\n`;
  writeFileSync(new URL('../js/world/rampData.js', import.meta.url), body);
  console.log('wrote js/world/rampData.js');
  process.exit(0);
}

const data = {};
for (const site of terrain.launchSites.filter((s) => s.id === onlySite)) {
  if (site.bigAir) {
    // the ski-jump stage: one giant jump straight down the line, nothing else
    data[site.id] = [bigAirJump(site)];
    console.log(site.id.padEnd(14), 'the giant jump:', stats(simulate(site, data[site.id])));
    continue;
  }
  let runs0 = simulate(site), runs, placed = [];
  const before = stats(runs0);
  for (scrubOK of [false, true]) {
  runs = runs0; placed = [];
  const reach0 = [...runs0.map((r) => r.dist)].sort((a, b) => a - b)[Math.floor(runs.length * 0.6)];
  // ---- the ski jump: starts 24-40 m down the line, as long as the clear ground allows
  let ski = null;
  // (a spot that starts on a farm track may have nowhere off the road: then the jump is built on the track)
  search: for (const allowRoad of [false, true]) for (const D of [32, 38, 28, 44, 50, 24]) {
    // (the launch ramp points wherever the throw is aimed, so the jump goes where a throw aimed dead ahead arrives)
    const { scored } = busiest(runs.filter((r) => r.aim === 0), site, D, 4);
    const use = scored.map((s) => s.c);
    for (const item of scored.slice(0, 6)) for (const L of [34, 28, 22, 17, 14]) {
      const c = candidate(item, use, 4, L, 9, 'ski');
      const why = clear(c, placed, allowRoad);
      if (process.env.RAMP_WHY) console.error(`  ski @${D} L${L} at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}${allowRoad ? ' (road allowed)' : ''}: ${why || 'clear'}`);
      if (!why) { ski = c; break search; }
    }
  }
  if (ski) {
    ski.lip = lipFor(ski, Math.max(6, ski.speed), 0.33);
    capLength(ski, 9, 14);
    placed.push(ski);
  }
  // ---- kickers further down: one at a time, re-simulating with what is already built
  for (const frac of [0.34, 0.52, 0.7, 0.86]) {
    runs = simulate(site, placed);
    const reach = Math.max(reach0, [...runs.map((r) => r.dist)].sort((a, b) => a - b)[Math.floor(runs.length * 0.6)]);
    const D = Math.max(90, reach * frac);
    // up to two kickers on each ring: the busiest clear spot, and the next busiest well away from it
    let made = 0;
    for (const dD of [0, 14, -14, 28, -28]) {
      const { scored } = busiest(runs, site, D + dD, 6);
      const use = scored.map((s) => s.c);
      for (const item of scored.slice(0, 14)) {
        if (item.n < 2 || made >= 2) break;
        const c = candidate(item, use, 6, 12, 10, 'kicker');
        if (!clear(c, placed)) { c.lip = lipFor(c, Math.max(6, c.speed), 0.3); capLength(c, 3.2, 7); placed.push(c); made++; }
      }
      if (made >= 2) break;
    }
  }
  // a kicker whose lip ends up level with the hill (the ground rises under it) is no ramp at all
  { const built = new RampSet(terrain, placed); for (let i = placed.length - 1; i >= 0; i--) if (!(built.ramps[i].lipHeight > 0.45)) placed.splice(i, 1); }
  if (placed.length) break;
  if (!scrubOK) console.log(site.id.padEnd(14), 'no clear ground for a ramp: trying again over the scrub');
  }
  const after = stats(simulate(site, placed));
  data[site.id] = placed.map((p) => ({ kind: p.kind, x: r1(p.x), z: r1(p.z), dx: r3(p.dx), dz: r3(p.dz), L: p.L, W: p.W, lip: p.lip }));
  console.log(site.id.padEnd(14), `${placed.length} ramps:`, placed.map((p) => `${p.kind} L${p.L} lip ${(Math.atan(p.lip) * 180 / Math.PI).toFixed(0)}° @${Math.hypot(p.x - site.position.x, p.z - site.position.z).toFixed(0)} m (${p.share} of ${runs.length} throws, ${(p.speed * 3.6).toFixed(0)} km/h)`).join(' | '));
  console.log(' '.repeat(15) + `plain: ${before}`);
  console.log(' '.repeat(15) + `ramps: ${after}`);
}
writeFileSync(outFile, JSON.stringify(data[onlySite] || []));
