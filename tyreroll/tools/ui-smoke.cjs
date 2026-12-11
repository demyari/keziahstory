// UI smoke test (1.35): a cold boot to the Main Menu, then a click-through of every core screen with real clicks.
//
//   node tools/ui-smoke.cjs [--out DIR] [--size 915x412] [--dpr 1]
//
// Starts its own local server, opens the game with empty storage (a brand-new player, nothing thrown yet) and checks:
//   1. no pageerror and no console.error from the cold boot to the end;
//   2. the Main Menu is up over the hill with PLAY, TYRE SHED, MAPS & SPOTS, 1v1 MULTIPLAYER and SETTINGS;
//   3. TYRE SHED opens the Shed: the wheel on the stand, and the Tyre, Rim, Air and Weights tabs, each tab working
//      (shed.png);
//   4. Back to Hill, the Menu button, MAPS & SPOTS, a spot picked: the pad, with the Tyre Shed, Menu and Map buttons,
//      the ramp steepness control and the Lug-Nut pill, and no mission tracker (hilltop.png);
//   5. Settings opened and closed from the pad, and the pad still takes touches afterwards (a tap on Tyre Shed opens
//      the Shed again).
//   6. a throw to the result card: Tyre Shed and Menu on it, and Tyre Shed opening the Shed (result.png).
// Pictures go to tyreroll/.capture/ui-smoke/ (menu.png, shed.png, shed-air.png, hilltop.png, settings.png, result.png).
// Exits 1 with the list of what failed.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = { size: '915x412', dpr: '1', gfx: '0' };
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const OUT = path.resolve(opt.out || path.join(ROOT, '.capture', 'ui-smoke'));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.mp3': 'audio/mpeg' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

(async () => {
  const { chromium } = require('playwright');
  const { srv, url } = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const [w, h] = opt.size.split('x').map(Number);
  // (a new context: no localStorage, no IndexedDB, a phone that has never seen the game)
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +opt.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [], failures = [], steps = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text().slice(0, 300)); });
  page.on('requestfailed', (r) => errors.push('request failed: ' + r.url().replace(url, '')));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ` + r.url().replace(url, '')); });
  fs.mkdirSync(OUT, { recursive: true });

  const check = (ok, what) => { steps.push(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); return ok; };
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const shot = async (name) => { await frames(); await page.screenshot({ path: path.join(OUT, name + '.png') }); steps.push(`     ${name}.png`); };
  // Seen: in the page, not hidden, with a size, wholly on the screen, not faded to nothing, and not covered.
  // (why() says what failed; seen() is true or false)
  const why = (sel) => page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return 'not in the page';
    if (e.hidden || !e.getClientRects().length) return 'hidden';   // (offsetParent is null for a fixed canvas)
    for (let a = e; a; a = a.parentElement) { const st = getComputedStyle(a); if (st.opacity === '0' || st.visibility === 'hidden' || st.display === 'none') return 'faded or hidden by ' + (a.className || a.tagName); }
    const b = e.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5)) return `off the screen ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`;
    // (and on top where a finger would land: not under a card or another button; a display-only card that lets
    // touches through, the mission tracker, is checked for being on the screen only)
    if (getComputedStyle(e).pointerEvents === 'none' || e.tagName === 'CANVAS' || e.tagName === 'SECTION') return '';
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return top && e.contains(top) ? '' : 'covered by ' + (top ? top.className || top.tagName + ' in ' + (top.parentElement && top.parentElement.className) : 'nothing');
  }, sel);
  const seen = async (sel) => { const w = await why(sel); if (w) steps.push(`     (${sel}: ${w})`); return !w; };
  const waitFor = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const tap = async (sel, what) => {
    if (!check(await seen(sel), `${what} is on the screen`)) return false;
    await page.click(sel);
    await frames();
    return true;
  };

  try {
    // ---- 1 and 2: the cold boot, to the Main Menu ----
    await page.goto(`${url}/index.html?gfx=${opt.gfx}&autores=0`);
    check(await waitFor(() => window.__tyre && window.__tyre.state === 'aim', null, 300000), 'the game boots to the pad');
    await waitFor(() => window.__tyre.menuOpen, null, 10000);
    await page.waitForTimeout(800);
    const fresh = await page.evaluate(() => ({ throws: __tyre.prog.throws, menu: __tyre.menuOpen }));
    check(fresh.throws === 0, `a brand-new player (${fresh.throws} throws)`);
    check(fresh.menu, 'the Main Menu opens on launch');
    check(await seen('.sh-mainmenu'), 'the Main Menu is visible');
    for (const [id, label] of [['onMenuPlay', 'PLAY'], ['onMenuShed', 'TYRE SHED'], ['onMenuMaps', 'MAPS & SPOTS'], ['onMenu1v1', '1v1 MULTIPLAYER'], ['onMenuSettings', 'SETTINGS'], ['onMenuDaily', 'DAILY CHALLENGE']]) {
      const sel = `[data-menu="${id}"]`;
      const text = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : ''; }, sel);
      check(await seen(sel) && text.includes(label), `Main Menu: ${label}`);
    }
    await shot('menu');
    // Android Back on the Main Menu lets the phone leave the game (false); Back on the pad opens the menu (review 1.35)
    const back = await page.evaluate(() => { const onMenu = window.tyreBack(); const shut = __tyre.menuOpen; return { onMenu, shut }; });
    check(back.onMenu === false && back.shut === true, `Back on the Main Menu lets Android leave (returned ${back.onMenu})`);

    // ---- 3: TYRE SHED ----
    await tap('[data-menu="onMenuShed"]', 'TYRE SHED on the menu');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'TYRE SHED opens the Shed');
    await page.waitForTimeout(600);
    const bench = await page.evaluate(() => ({ visible: __tyre.bench.mesh.visible, y: Math.round(__tyre.bench.mesh.position.y), wheel: __tyre.bench.mesh.children.length }));
    check(await seen('canvas') && bench.visible && bench.y >= 590, `the wheel on its stand in the studio (bench at y ${bench.y})`);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.sh-seg-opt')].map((e) => e.textContent.trim()));
    for (const t of ['Tyre', 'Rim', 'Air', 'Weights']) check(tabs.includes(t), `Shed tab: ${t}`);
    check(await seen('.sh-shed-back'), 'Shed: Back to Hill');
    await shot('shed');
    // every tab answers: Air shows the pressure dial, Weights the balance dial, Rim the rims
    const tabSel = (t) => `.sh-seg-opt:nth-child(${tabs.indexOf(t) + 1})`;
    for (const [t, dial] of [['Air', 'pressure'], ['Weights', 'balance'], ['Rim', ''], ['Tyre', '']]) {
      if (tabs.indexOf(t) < 0) continue;
      await page.click(tabSel(t)); await frames();
      const s = await page.evaluate(() => ({ cat: document.querySelector('.sh-shedcard, [data-cat]') && document.querySelector('[data-cat]').dataset.cat, tune: !document.querySelector('.sh-tunebox').hidden }));
      check(dial ? s.tune : !s.tune, `Shed tab ${t} ${dial ? `shows the ${dial} dial` : 'shows the list'} (${s.cat})`);
      if (t === 'Air') await shot('shed-air');
    }

    // ---- 4: back to the hill, the menu, Maps & Spots, a spot ----
    await tap('.sh-shed-back', 'Back to Hill');
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'Back to Hill: the pad');
    await page.waitForTimeout(500);
    await tap('.sh-menubtn', 'the Menu button on the pad');
    check(await waitFor(() => window.__tyre.menuOpen, null, 5000), 'the Menu button opens the Main Menu');
    await tap('[data-menu="onMenuMaps"]', 'MAPS & SPOTS');
    check(await waitFor(() => window.__tyre.state === 'overlook', null, 10000), 'MAPS & SPOTS opens the map');
    await waitFor(() => [...document.querySelectorAll('.sh-pin')].some((e) => !e.hidden && e.offsetParent), null, 15000);
    await page.waitForTimeout(500);
    const pin = await page.evaluate(() => { const i = [...document.querySelectorAll('.sh-pin')].findIndex((e) => { if (e.hidden || !e.offsetParent) return false; const b = e.getBoundingClientRect(); if (!(b.left > 60 && b.right < innerWidth - 60 && b.top > 40 && b.bottom < innerHeight - 40)) return false; const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!top && e.contains(top); }); return i; });   // (a pin on top where a finger would land)
    if (check(pin >= 0, 'a spot pin to tap on the map')) await page.click(`.sh-pin >> nth=${pin}`);
    check(await waitFor(() => window.__tyre.state === 'aim' && window.__tyre.shellState === 'READY_HILLTOP', null, 60000), 'a spot picked: the pad (READY_HILLTOP)');
    await page.waitForTimeout(2500);         // (the camera flies down to the pad)
    check(await seen('.sh-shed'), 'pad: Tyre Shed button');
    check(await seen('.sh-menubtn'), 'pad: Menu button');
    check(await seen('.sh-map'), 'pad: Map button');
    check(await seen('.sh-ramp'), 'pad: the ramp steepness control');
    check(await seen('.sh-lugpill'), 'pad: the Lug-Nut pill');
    check(!(await seen('.sh-next')), 'pad: no mission tracker (Release Phase 2)');
    check(await seen('.sh-stance') || await seen('.sh-stances') || await page.evaluate(() => !!document.querySelector('[class*="stance"]')), 'pad: the stance chips');
    await shot('hilltop');

    // ---- 5: Settings opens and closes, and the pad still answers ----
    await tap('.sh-gear', 'the Settings button');
    await page.waitForTimeout(600);         // (the card fades in)
    check(await seen('.sh-gearcard:not(.sh-roadcard)'), 'Settings opens');
    await shot('settings');
    await tap('.sh-gearcard:not(.sh-roadcard) .sh-close', 'Settings ✕');
    await page.waitForTimeout(600);
    check(!(await seen('.sh-gearcard:not(.sh-roadcard)')), 'Settings closes');
    const mode = await page.evaluate(() => __tyre.touch && __tyre.touch.mode);
    check(mode === 'aim', `the pad takes touches again (touch mode ${mode})`);
    await tap('.sh-shed', 'Tyre Shed on the pad after Settings');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'Tyre Shed opens after Settings: nothing trapped');

    // ---- the result card: Tyre Shed and Menu on it too ----
    await tap('.sh-shed-back', 'Back to Hill');
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'back on the pad');
    await page.evaluate(() => { __tyre.launch({ power: 0.85, aimYaw: 0, loft: 0.05, tilt: 0, yawOffset: 0, spin: 0.6, style: 'roll' }); __tyre.playOut(); });
    check(await waitFor(() => window.__tyre.state === 'result', null, 120000), 'a throw, to the result card');
    await page.waitForTimeout(1500);
    check(await seen('.sh-end-shed'), 'result card: Tyre Shed');
    check(await seen('.sh-menubtn'), 'result card: Menu');
    await shot('result');
    await tap('.sh-end-shed', 'Tyre Shed on the result card');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'Tyre Shed from the result card opens the Shed');
  } catch (e) {
    failures.push('the check itself threw: ' + e.message);
  }

  const real = errors.filter((e) => !/GPU stall|ReadPixels/i.test(e));
  check(real.length === 0, `no page errors and no console errors (${real.length})`);
  console.log(steps.join('\n'));
  for (const f of failures) if (!steps.some((x) => x.endsWith(f))) console.log('FAIL ' + f);
  if (real.length) console.log('errors:\n  ' + real.join('\n  '));
  console.log(`\nerrors: ${real.length}  failed: ${failures.length}  pictures: ${OUT}`);
  await browser.close();
  srv.close();
  process.exit(failures.length ? 1 : 0);
})();
