#!/usr/bin/env node
// Swapping places in the real page (CLAUDE.md rule 3: no clicking through menus). Checks two things a two-player
// round depends on (review 12): a second swap asked for while one is under way is not dropped (it waits, then goes),
// and a place that fails to build leaves the player on a working hill instead of a frozen screen.
//   node tools/swap-check.cjs      exits 1 on a failure
// Development only: Playwright and Chromium are on the development machine, not in the game.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
(async () => {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/?go=aim&site=trig&tyre=car&gfx=0&lowres`);
  await p.waitForFunction(() => window.__tyre && window.__tyre.state === 'aim', null, { timeout: 180000 });
  const out = {};
  // 1. two swaps asked for back to back: the second must happen once the first is done
  out.backToBack = await p.evaluate(async () => {
    const T = window.__tyre;
    const a = T.loadArea('kumano'), b = T.loadArea('ghandruk');
    const r = [await a, await b];
    return { results: r, area: T.area, sites: T.terrain.launchSites.map((s) => s.id).slice(0, 2) };
  });
  // 2. a place that throws while it is built: back on a working hill, not a frozen screen
  out.broken = await p.evaluate(async () => {
    const T = window.__tyre;
    let r;
    T.failNextBuild();
    try { r = await T.loadArea('kenepuru'); } catch (e) { r = 'threw: ' + e.message; }
    await new Promise((res) => setTimeout(res, 300));
    return { result: r, area: T.area, hasTerrain: !!T.terrain, busy: T.worldBusy };
  });
  console.log(JSON.stringify(out, null, 1));
  const bad = [];
  if (out.backToBack.area !== 'ghandruk') bad.push('the second swap was dropped (ended on ' + out.backToBack.area + ')');
  if (!out.broken.hasTerrain || out.broken.busy) bad.push('a failed build left no hill');
  if (errors.length) bad.push('page errors: ' + errors.join(' | '));
  console.log(bad.length ? 'FAIL: ' + bad.join('; ') : 'ok');
  await browser.close(); srv.close();
  process.exit(bad.length ? 1 : 0);
})();
