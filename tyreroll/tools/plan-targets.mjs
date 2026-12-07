// Works out where the scoring hoops go for each launch spot and writes js/game/targetData.js.
// Method: throw a few hundred tyres from each spot's launch ramp in the real simulation (different wheels, aims and power),
// note where each one crosses four distance rings, and put a hoop at the busiest point of each ring.
// Usage: node tools/plan-targets.mjs        (one worker process per launch spot; a few minutes on a multi-core machine)
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { launchReach } from '../js/world/ramps.js';
import { simulateThrows, bigAirJump, WHEELS } from './lib/throws.mjs';
import { mergeFresh } from './lib/merge.mjs';

const AREA = (process.argv.find((a) => a.startsWith('--area=')) || '').slice(7);   // another place's spots (world/areas.js); the other places' data is kept
const terrain = new Terrain(undefined, AREA ? { area: AREA } : undefined);
const props = new Props(terrain);
props.shuffle(0);        // (the loose stuff that is somewhere new each roll is left out of the planning)
const AIMS = [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42];
const POWERS = [0.6, 1];
const RADII = [2.6, 3.2, 4.2, 4.8];
const POINTS = [200, 350, 700, 500];
const NAMES = ['Warm-up hoop', 'Paddock hoop', 'Sky hoop', 'Long shot'];
const r1 = (v) => Math.round(v * 10) / 10;

const out = { ...(await import('../js/game/targetData.js')).TARGET_DATA };   // (the other places' spots are kept; this place's are planned again)
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/**
 * The ski-jump stage: every hoop hangs in the air along the flight off the giant jump. One just past the lip that
 * nearly every tyre gets, one either side (aim), then two further out that only the longer flights reach.
 */
function planBigAir(site) {
  const jump = bigAirJump(site);
  const aims = [-0.09, -0.06, -0.03, 0, 0.03, 0.06, 0.09];
  const runs = simulateThrows(terrain, props, site, { aims, powers: [0.6, 1], stage: [jump], seconds: 40 });
  const lipX = jump.x + jump.dx * jump.L, lipZ = jump.z + jump.dz * jump.L;
  // each run's flight off the jump: from the last touch of the jump (ramp index 1) to the next touch of anything
  const flights = [];
  for (const r of runs) {
    let last = -1;
    for (let i = 0; i < r.path.length; i++) if (r.path[i][7] === 1) last = i;
    if (last < 0) continue;
    let end = last + 1;
    while (end < r.path.length && r.path[end][5]) end++;
    if (end - last > 30) flights.push({ aim: r.aim, pts: r.path.slice(last, end), wheel: r.wheel });
  }
  console.log(`bigAir: ${flights.length} of ${runs.length} throws flew off the jump; flight lengths ${flights.map((f) => Math.round(Math.hypot(f.pts[f.pts.length - 1][0] - lipX, f.pts[f.pts.length - 1][2] - lipZ))).sort((a, b) => a - b).join(' ')}`);
  // where a flight crosses the line d metres past the lip (measured along the jump), or null if it has landed by then
  const crossAt = (f, d) => f.pts.find((p) => (p[0] - lipX) * jump.dx + (p[2] - lipZ) * jump.dz >= d) || null;
  const SPECS = [
    { name: 'Take-off hoop', d: 9, side: 0, r: 3.6, points: 150 },
    { name: 'Left hoop', d: 24, side: -1, r: 2.8, points: 350 },
    { name: 'Right hoop', d: 24, side: 1, r: 2.8, points: 350 },
    { name: 'Sky hoop', d: 38, side: 0, r: 3.0, points: 600 },
    { name: 'Long shot', d: 53, side: 0, r: 3.0, points: 900 },
  ];
  const list = [];
  SPECS.forEach((sp, k) => {
    // aim +yaw is to the thrower's left
    const pool = flights.filter((f) => (sp.side === 0 ? Math.abs(f.aim) < 0.04 : sp.side < 0 ? f.aim > 0.04 : f.aim < -0.04));
    const cross = pool.map((f) => crossAt(f, sp.d)).filter(Boolean);
    if (cross.length < 3) { console.log('  no flights reach', sp.name); return; }
    // busiest point among the crossings (sideways and in height)
    let best = cross[0], bestN = -1;
    for (const c of cross) { const n = cross.filter((o) => Math.hypot(c[0] - o[0], c[1] - o[1], c[2] - o[2]) <= sp.r).length; if (n > bestN) { bestN = n; best = c; } }
    const near = cross.filter((o) => Math.hypot(best[0] - o[0], best[1] - o[1], best[2] - o[2]) <= sp.r);
    const x = med(near.map((p) => p[0])), y = med(near.map((p) => p[1])), z = med(near.map((p) => p[2]));
    const all = flights.map((f) => crossAt(f, sp.d)).filter(Boolean).filter((o) => Math.hypot(x - o[0], y - o[1], z - o[2]) <= sp.r).length;
    list.push({ i: k, name: sp.name, x: r1(x), y: r1(y), z: r1(z), r: sp.r, points: sp.points, nx: jump.dx, nz: jump.dz, air: true, share: Math.round(100 * all / runs.length) });
    console.log(`  ${sp.name.padEnd(14)} ${sp.d} m past the lip, ${(y - terrain.heightAt(x, z)).toFixed(0)} m up: ${all} of ${runs.length} throws`);
  });
  return list;
}
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);      // one spot (prints; writes --out=file if given)
const outFile = (process.argv.find((a) => a.startsWith('--out=')) || '').slice(6);
if (!only) {
  // parent: one worker process per spot, then gather
  const dir = mkdtempSync(join(tmpdir(), 'hoops-'));
  const self = fileURLToPath(import.meta.url);
  await Promise.all(terrain.launchSites.map((s) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [self, ...(AREA ? [`--area=${AREA}`] : []), `--only=${s.id}`, `--out=${join(dir, s.id + '.json')}`], { stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${s.id} failed`))));
  })));
  for (const s of terrain.launchSites) out[s.id] = JSON.parse(readFileSync(join(dir, s.id + '.json'), 'utf8'));
}
for (const site of terrain.launchSites) {
  if (site.id !== only) continue;
  if (site.bigAir) { out[site.id] = planBigAir(site); continue; }
  // every throw starts from the launch ramp, pointing where it is aimed
  const runs = simulateThrows(terrain, props, site, { aims: AIMS, powers: POWERS, seconds: 120 });
  const dists = runs.map((r) => r.dist).sort((a, b) => a - b);
  const reach = dists[Math.floor(dists.length * 0.6)];
  // (the first hoop stands clear of the foot of the launch ramp, wherever that is pointing)
  const rings = [Math.max(launchReach(site) + 14, Math.min(60, reach * 0.2)), reach * 0.42, reach * 0.66, reach * 0.9];
  const list = [];
  rings.forEach((D, k) => {
    // first crossing of the ring by each run
    const cross = [];
    for (const r of runs) {
      for (const p of r.path) {
        if (Math.hypot(p[0] - site.position.x, p[2] - site.position.z) >= D) { cross.push(p); break; }
      }
    }
    if (cross.length < 8) return;
    // busiest point: the crossing with the most others within a hoop radius (sideways) of it
    const rad = RADII[k];
    let best = null, bestN = -1;
    for (const c of cross) {
      let n = 0;
      for (const o of cross) if (Math.hypot(c[0] - o[0], c[2] - o[2]) <= rad) n++;
      if (n > bestN) { bestN = n; best = c; }
    }
    const near = cross.filter((o) => Math.hypot(best[0] - o[0], best[2] - o[2]) <= rad);
    const x = med(near.map((p) => p[0])), z = med(near.map((p) => p[2]));
    const gy = terrain.heightAt(x, z);
    // the Sky hoop sits where the tyres are in the air; the rest stand on the ground
    const flyY = k === 2 ? [...near.map((p) => p[1])].sort((a, b) => a - b)[Math.floor(near.length * 0.7)] : med(near.map((p) => p[1]));
    const y = Math.max(gy + rad * 0.92 + 0.25, k === 2 ? Math.max(flyY, gy + rad + 1.2) : gy);
    let vx = 0, vz = 0;
    for (const p of near) { const l = Math.hypot(p[3], p[4]) || 1; vx += p[3] / l; vz += p[4] / l; }
    const vl = Math.hypot(vx, vz) || 1;
    list.push({ i: k, name: NAMES[k], x: r1(x), y: r1(y), z: r1(z), r: rad, points: POINTS[k], nx: Math.round(vx / vl * 1000) / 1000, nz: Math.round(vz / vl * 1000) / 1000,
      air: y - rad > gy + 1.0, share: Math.round(100 * near.length / runs.length) });
  });
  out[site.id] = list;
  console.log(site.id.padEnd(14), `reach ${reach.toFixed(0)} m:`, list.map((t) => `${t.name.split(' ')[0]} @${Math.hypot(t.x - site.position.x, t.z - site.position.z).toFixed(0)} m, ${t.share}% of throws${t.air ? ', in the air' : ''}`).join(' | '));
}
const body = `// Generated by tools/plan-targets.mjs: where the scoring hoops stand for each launch spot.\n// Each hoop is at the busiest point of a distance ring, found by simulating ${WHEELS.length * AIMS.length * POWERS.length} throws per spot.\n// "share" is the percentage of those throws that passed within the hoop's radius.\nexport const TARGET_DATA = ${JSON.stringify(only ? out : await mergeFresh(new URL('../js/game/targetData.js', import.meta.url).href, 'TARGET_DATA', Object.fromEntries(terrain.launchSites.map((s) => [s.id, out[s.id]]))), null, 1)};\n`;
if (only) { if (outFile) writeFileSync(outFile, JSON.stringify(out[only] || [])); process.exit(0); }
writeFileSync(new URL('../js/game/targetData.js', import.meta.url), body);
console.log('wrote js/game/targetData.js');
