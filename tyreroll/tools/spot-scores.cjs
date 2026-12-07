#!/usr/bin/env node
// What does a throw score at each launch spot? Random throws (random tyre, size, rim, power, aim, loft and spin),
// thrown and scored BY THE GAME ITSELF in headless Chromium: its own startAim, launch and end-of-run rules
// (window.__tyre.playOut), so the launch ramp, the spot's always-on ramps, hoops, loose stuff, fire at night and the
// end-of-run tail are all in, exactly as a player gets them. (An earlier Node copy of the throw left the launch ramp
// and hoops out and was off by up to ten times at some spots: review 11.) The spot medals in js/data/spotMedals.js
// come from this: bronze about the median throw, silver about the top quarter, gold about the top one in twenty.
//
//   node tools/spot-scores.cjs [throwsPerSpot=300] [seed=1] [pages=3] [spots=all|id,id,...]
//   (spots in another place: list them, all from the one place; the page opens on the first of them)
//
// Prints each spot's spread and a table in tidy numbers to paste. Not in the sample: the stage ramps (a setting),
// boosts, and players who aim at things, so real players will find the medals somewhat easier than this says.
// Development only (CLAUDE.md rule 14): Playwright and Chromium are on the development machine, not in the game.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const RUNS = +(process.argv[2] || 300), SEED = +(process.argv[3] || 1), PAGES = Math.max(1, +(process.argv[4] || 3));
const ONLY = process.argv[5] && process.argv[5] !== 'all' ? process.argv[5].split(',') : null;
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const q = (a, f) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(f * b.length))]; };
/** Two significant figures, a multiple of 50, at least 50. */
const tidy = (v) => { if (!(v > 0)) return 50; const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.max(50, Math.round(Math.round(v / p) * p / 50) * 50); };

(async () => {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(d); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const url = `http://127.0.0.1:${srv.address().port}/?go=aim&site=${ONLY ? ONLY[0] : 'trig'}&tyre=car&gfx=0&lowres&nodraw`;
  const pages = [];
  for (let i = 0; i < PAGES; i++) {
    const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
    p.on('pageerror', (e) => process.stderr.write(`page error: ${e.message}\n`));
    await p.goto(url);
    await p.waitForFunction(() => window.__tyre && window.__tyre.state === 'aim', null, { timeout: 180000 });
    pages.push(p);
  }
  const sites = (await pages[0].evaluate(() => window.__tyre.terrain.launchSites.map((s) => s.id))).filter((id) => !ONLY || ONLY.includes(id));
  const skipped = ONLY ? ONLY.filter((id) => !sites.includes(id)) : [];
  if (skipped.length) { console.error('not in the place of ' + ONLY[0] + ', so not measured (run them separately): ' + skipped.join(', ')); process.exitCode = 2; }
  const out = {}, t0 = Date.now(), queue = sites.slice();
  await Promise.all(pages.map(async (p) => {
    while (queue.length) {
      const siteId = queue.shift();
      const totals = [];
      // a few hundred throws per call is a long call: done in batches so the page stays answerable
      for (let start = 0; start < RUNS; start += 25) {
        const batch = await p.evaluate(async ({ siteId, seed, from, n }) => {
          const { TYRES, rimsFor } = await import('/js/data/tyres.js');
          const T = window.__tyre;
          let s = (seed * 2654435761 + siteId.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) >>> 0 || 1;
          const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
          const pick = (a) => a[Math.floor(rnd() * a.length)];
          const totals = [];
          for (let run = 0; run < from + n; run++) {
            const tyre = pick(TYRES), sizeIndex = Math.floor(rnd() * tyre.sizes.length), rims = rimsFor(tyre.id);
            const rimId = rims.length ? pick(rims).id : 'none';
            const f = { power: 0.45 + rnd() * 0.55, aimYaw: (rnd() - 0.5) * 0.7, loft: rnd() < 0.5 ? 0 : rnd() * 0.5, tilt: 0, yawOffset: 0, spin: rnd(), style: 'roll' };
            const deal = 1 + Math.floor(rnd() * 1e9);
            if (run < from) continue;                     // (the same throws, whichever batch they fall in)
            T.startAim({ tyreId: tyre.id, sizeIndex, rimId, siteId, ramps: false, psi: 1, weights: { kind: 'none', amount: 0 }, seed: deal });
            if (T.limits && !T.limits.canLift) f.loft = 0;   // (the aim screen would not offer it)
            T.launch(f);
            const r = T.playOut(150);
            totals.push(r ? Math.round(r.total) : 0);
          }
          return totals;
        }, { siteId, seed: SEED, from: start, n: Math.min(25, RUNS - start) });
        totals.push(...batch);
      }
      out[siteId] = { n: totals.length, p50: q(totals, 0.5), p75: q(totals, 0.75), p95: q(totals, 0.95), max: Math.max(...totals) };
      process.stderr.write(`${siteId} ${JSON.stringify(out[siteId])} ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
    }
  }));
  const table = {};
  for (const id of sites) {
    const o = out[id];
    let b = tidy(o.p50), sv = tidy(o.p75), g = tidy(o.p95);
    if (sv <= b) sv = tidy(b * 1.25); if (g <= sv) g = tidy(sv * 1.25);
    table[id] = [b, sv, g];
  }
  console.log(JSON.stringify({ throwsPerSpot: RUNS, seed: SEED, spots: out, table }, null, 1));
  await browser.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
