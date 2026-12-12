// UI smoke test (1.35): a cold boot to the Main Menu, then a click-through of every core screen with real clicks.
//
//   node tools/ui-smoke.cjs [--out DIR] [--size 915x412] [--dpr 1]
//
// Starts its own local server, opens the game with empty storage (a brand-new player, nothing thrown yet) and checks:
//   1. no pageerror and no console.error from the cold boot to the end;
//   2. the Main Menu (Phase 7: Floating Glass Home) is up over the hill with Roll Now, Shed, the world, Daily, 1v1 and
//      Settings, and 85 % or more of the hill uncovered;
//   3. TYRE SHED opens the Shed (Phase 8: the Floating Glass Shed): the wheel on the stand, 78 % of the screen
//      uncovered on every bench, the Tyre, Rim, Feel and Paint benches each working, a tyre from the strip, a size pill,
//      Hard air and Wild balance thrown, Done → to the pad (shed*.png);
//   4. Back to Hill, the Home button, Worlds & Spots (Phase 7: no pins or 2-letter initials, four region tabs, every
//      spot by its whole name in the list; › and ‹ step, Possum Run previewed at night, Jumps, Back puts the pad's day
//      back; the Worlds button, Woolshed Ridge and Roll →; 85 % of the hill uncovered): the pad, with the Tyre Shed,
//      Home and Worlds buttons,
//      the ramp steepness control and the Lug-Nut pill, and no mission tracker (hilltop.png);
//   5. Settings opened and closed from the pad, and the pad still takes touches afterwards (a tap on Tyre Shed opens
//      the Shed again).
//   6. a throw to the result card: Tyre Shed and Home on it, and Tyre Shed opening the Shed (result.png); on the way
//      (1.42) steer and BRAKE are on the screen while rolling, and a held BRAKE ends the run braked (rolling-*.png).
// Pictures go to tyreroll/.capture/ui-smoke/ (menu.png, shed.png, shed-feel.png, shed-shop.png, maps.png, maps-night.png, hilltop.png,
// settings.png, result.png).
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
  // (Phase 7) how much of the screen the glass under a root covers: the visible .sh-glass capsules' areas, clipped to the
  // window, as a share of it (they do not overlap one another)
  await page.addInitScript(() => { window.__glassCover = (root) => {
    const r0 = document.querySelector(root); if (!r0) return 1;
    let a = 0;
    for (const g of r0.querySelectorAll('.sh-glass')) { if (g.hidden || !g.getClientRects().length) continue; const b = g.getBoundingClientRect();
      a += Math.max(0, Math.min(b.right, innerWidth) - Math.max(b.left, 0)) * Math.max(0, Math.min(b.bottom, innerHeight) - Math.max(b.top, 0)); }
    return a / (innerWidth * innerHeight);
  }; });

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
    for (const [id, label] of [['onMenuPlay', 'Roll Now'], ['onMenuShed', 'Tyre Shed'], ['onMenuMaps', 'Worlds'], ['onMenu1v1', '1v1'], ['onMenuSettings', 'Settings'], ['onMenuDaily', 'Daily']]) {
      const sel = `[data-menu="${id}"]`;
      const text = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent + ' ' + (e.getAttribute('aria-label') || '') : ''; }, sel);
      check(await seen(sel) && text.includes(label), `Main Menu: ${label}`);
    }
    const homeCover = await page.evaluate(() => window.__glassCover('.sh-mainmenu'));
    check(homeCover <= 0.15, `the Main Menu leaves 85 % of the hill uncovered (${(100 * homeCover).toFixed(1)} % under glass)`);
    await shot('menu');
    // Android Back on the Main Menu lets the phone leave the game (false); Back on the pad opens the menu (review 1.35)
    const back = await page.evaluate(() => { const onMenu = window.tyreBack(); const shut = __tyre.menuOpen; return { onMenu, shut }; });
    check(back.onMenu === false && back.shut === true, `Back on the Main Menu lets Android leave (returned ${back.onMenu})`);

    // ---- 3: TYRE SHED ----
    await tap('[data-menu="onMenuShed"]', 'Shed on the menu');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'TYRE SHED opens the Shed');
    await page.waitForTimeout(600);
    const bench = await page.evaluate(() => ({ visible: __tyre.bench.mesh.visible, y: Math.round(__tyre.bench.mesh.position.y), wheel: __tyre.bench.mesh.children.length }));
    check(await seen('canvas') && bench.visible && bench.y >= 590, `the wheel on its stand in the studio (bench at y ${bench.y})`);
    // (Phase 8) the Floating Glass Shed: the wheel in the open middle, the four benches in a glass dock, 78 % of the
    // screen uncovered, no spec sheet, no slider, no tyre codes on the buttons
    const shedCover = await page.evaluate(() => window.__glassCover('.sh-garage'));
    check(shedCover <= 0.22, `the Shed leaves 78 % of the screen to the woolshed (${(100 * shedCover).toFixed(1)} % under glass)`);
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.sh-shd-tab')].map((e) => e.textContent.trim()));
    check(tabs.join() === 'Tyre,Rim,Air,Weights,Paint', `Shed benches: ${tabs.join(', ')}`);
    check(!(await page.$('.sh-specsheet')) && !(await page.$('.sh-slider')), 'Shed: no spec sheet and no slider');
    check(await page.evaluate(() => [...document.querySelectorAll('.sh-garage button')].every((b) => !/\d{2,3}\/\d{2}\s*R?\d{2}/.test(b.textContent))), 'Shed: no tyre code on any button');
    check(await seen('.sh-shd-back') && await seen('.sh-shd-done') && await seen('.sh-shd-size'), 'Shed: Back, Done → and the size tier');
    check(await page.evaluate(() => document.querySelectorAll('.sh-meters .sh-meter-fill').length === 3), 'Shed: three bars (Speed, Bounce, Smash)');
    await shot('shed');
    for (const [id, inside] of [['rim', '.sh-shd-rim'], ['air', '.sh-shd-air .sh-shd-stop'], ['lead', '.sh-shd-lead .sh-shd-stop'], ['shop', '.sh-shd-swatch'], ['tyre', '.sh-shd-tyre.is-on']]) {
      await tap(`.sh-shd-tab[data-tab="${id}"]`, `the ${id} bench`);
      await page.waitForTimeout(250);
      const on = await page.evaluate((t) => __tyre.shedView.tab === t && document.querySelector('.sh-shed-dock').dataset.cat === t, id);
      check(on, `the ${id} bench opens`);
      check(await seen(inside), `the ${id} bench shows ${inside}`);
      const cov = await page.evaluate(() => window.__glassCover('.sh-garage'));
      check(cov <= 0.22, `the ${id} bench: ${(100 * cov).toFixed(1)} % under glass`);
      // (1.39) the S / M / L / XL pills are on the Tyre bench only
      const sz = await page.evaluate(() => { const r = document.querySelector('.sh-shd-sizes'); return !!r && !r.hidden && r.getClientRects().length > 0; });
      check(sz === (id === 'tyre'), `the ${id} bench: size pills ${sz ? 'shown' : 'hidden'}`);
      if (id === 'lead' || id === 'shop') await shot(`shed-${id}`);
    }
    // a tyre from the strip (scrolled to, as a thumb would), a size pill, Hard air and Wild balance
    const before = await page.evaluate(() => __tyre.prog.equipped);
    await page.evaluate(() => document.querySelector('.sh-shd-tyre[data-id*="tractor" i], .sh-shd-tyre[data-cat="tractor"]').scrollIntoView({ inline: 'center', block: 'nearest' }));
    await frames();
    const tractor = await page.evaluate(() => document.querySelector('.sh-shd-tyre[data-id*="tractor" i], .sh-shd-tyre[data-cat="tractor"]').dataset.id);
    await tap(`.sh-shd-tyre[data-id="${tractor}"]`, 'a tractor tyre in the strip');
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => __tyre.prog.equipped);
    check(after !== before && after === tractor, `a tyre in the strip goes on in one tap (${before} -> ${after})`);
    const nSizes = await page.evaluate(() => document.querySelectorAll('.sh-shd-sz').length);
    if (nSizes > 1) {
      await tap('.sh-shd-sz:last-child', 'the last size pill');
      check(await page.evaluate((n) => __tyre.picks.sizes[__tyre.prog.equipped] === n - 1, nSizes), 'a size pill is the size thrown');
    } else check(false, `the tractor tyre has ${nSizes} size pills`);
    await page.evaluate(() => __tyre.shedPick('tyre', 'roadRadial'));
    await tap('.sh-shd-tab[data-tab="air"]', 'the Air bench again');
    await tap('.sh-shd-seg[aria-label="Air"] .sh-shd-stop[data-id="hard"]', 'Air: Hard');
    await tap('.sh-shd-tab[data-tab="lead"]', 'the Weights bench');
    await tap('.sh-shd-seg[aria-label="Weights"] .sh-shd-stop[data-id="wobble"]', 'Weights: Wobbly');
    await tap('.sh-shd-seg[aria-label="How much lead"] .sh-shd-stop[data-id="0.5"]', 'Weights: Max');
    const feel = await page.evaluate(() => ({ psi: __tyre.picks.psi, kind: __tyre.picks.weightKind, amount: __tyre.picks.weightAmount }));
    check(feel.psi === 1.4 && feel.kind === 'wobble' && feel.amount === 0.5, `Hard air and Wobbly Max lead are what is thrown (${JSON.stringify(feel)})`);
    await shot('shed-feel-set');
    await tap('.sh-shd-tab[data-tab="tyre"]', 'back to the Tyre bench');
    await tap('.sh-shd-done', 'Done →');
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'Done →: back to the pad');
    await page.waitForTimeout(500);
    await tap('.sh-shed', 'Tyre Shed on the pad, to leave by Back');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'the Shed again from the pad');

    // ---- 4: back to the hill, the menu, Maps & Spots, a spot ----
    await tap('.sh-shd-back', 'Back');
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'Back: the pad');
    await page.waitForTimeout(500);
    check(await page.evaluate(() => { const b = document.querySelector('.sh-menubtn'); return b.textContent.trim() === 'Home' && b.getAttribute('aria-label') === 'Home — Main menu' && !!b.querySelector('svg path'); }), 'the Home button: a house and Home');
    await tap('.sh-menubtn', 'the Home button on the pad');
    check(await waitFor(() => window.__tyre.menuOpen, null, 5000), 'the Home button opens the Main Menu');
    await tap('[data-menu="onMenuMaps"]', 'the world button');
    check(await waitFor(() => window.__tyre.state === 'overlook', null, 10000), 'the world button opens Worlds & Spots');
    // (Phase 7) Worlds & Spots: the live spot full-screen, the glass top bar and stepper dock; no pins, no initials
    check(await waitFor(() => !!document.querySelector('.sh-mapscreen:not([hidden]) .sh-mp-dock'), null, 15000), 'the map is up');
    await page.waitForTimeout(1200);         // (the camera flies to the spot)
    const pinsLeft = await page.evaluate(() => document.querySelectorAll('.sh-pin, .is-compact, .sh-pin-short').length);
    check(pinsLeft === 0, `no map pins and no 2-letter initials (${pinsLeft})`);
    const map = await page.evaluate(() => ({
      areas: [...document.querySelectorAll('.sh-mp-area')].map((b) => ({ id: b.dataset.id, art: /area_/.test(b.querySelector('img').src), name: b.querySelector('.sh-mp-area-name').textContent })),
      spots: [...document.querySelectorAll('.sh-mp-spot')].map((b) => ({ id: b.dataset.id, name: b.querySelector('.sh-mp-spot-name').textContent })),
      want: __tyre.terrain.launchSites.map((s) => ({ id: s.id, name: s.name })),
    }));
    check(map.areas.length === 4 && map.areas.every((a) => a.art) && map.areas.map((a) => a.id).join() === 'awhitu,kenepuru,kumano,ghandruk', `four region tabs with their pictures (${map.areas.map((a) => a.name).join(', ')})`);
    check(JSON.stringify(map.spots) === JSON.stringify(map.want), `every spot card has its spot's whole name (${map.spots.length}: ${map.spots.map((x) => x.name).join(', ')})`);
    check(map.spots.every((x) => x.name.length > 2 && !/^[A-Z]{2}$/.test(x.name)), 'no spot name is two letters');
    for (const sel of ['.sh-mp-back', '.sh-mp-jumps', '.sh-mp-area[data-id="awhitu"]', '.sh-mp-go', '.sh-mp-prev', '.sh-mp-next', '.sh-mp-sum']) check(await seen(sel), `map: ${sel} on the screen and uncovered`);
    check(await page.evaluate(() => document.querySelector('.sh-mp-pop').hidden), 'the spot list is closed at first');
    const mapCover = await page.evaluate(() => window.__glassCover('.sh-mapscreen'));
    check(mapCover <= 0.15, `Worlds & Spots leaves 85 % of the hill uncovered (${(100 * mapCover).toFixed(1)} % under glass)`);
    const sizes = await page.evaluate(() => [...document.querySelectorAll('.sh-mapscreen button')].filter((b) => !b.hidden && b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { c: b.className, w: Math.round(r.width), h: Math.round(r.height) }; }).filter((r) => r.w < 48 || r.h < 48 || (/sh-mp-go/.test(r.c) && r.h < 56)));
    check(sizes.length === 0, `every map control 48 px or more, Roll → 56 (${JSON.stringify(sizes)})`);
    await shot('maps');
    // › steps to the next spot (a preview, not a launch)
    const spotWas = await page.evaluate(() => __tyre.mapView.siteId);
    await tap('.sh-mp-next', 'the next-spot arrow');
    check(await waitFor((b) => __tyre.state === 'overlook' && __tyre.mapView.siteId !== b, spotWas, 5000), '› previews the next spot');
    // a night spot from the list: the first tap previews it (its night sky), it does not go
    await tap('.sh-mp-sum', 'the spot name (opens the list)');
    check(await page.evaluate(() => !document.querySelector('.sh-mp-pop').hidden), 'the spot list is open');
    await page.evaluate(() => document.querySelector('.sh-mp-spot[data-id="possumRun"]').scrollIntoView({ block: 'center' }));
    await frames();
    check(await seen('.sh-mp-spot[data-id="possumRun"]'), 'Possum Run in the list, scrolled to');
    await shot('maps-list');
    await tap('.sh-mp-spot[data-id="possumRun"]', 'Possum Run in the list');
    check(await waitFor(() => __tyre.state === 'overlook' && __tyre.mapView.siteId === 'possumRun' && __tyre.night === true && __tyre.targets.site && __tyre.targets.site.id === 'possumRun', null, 10000), 'a first tap previews Possum Run: still on the map, at night, its hoops up');
    check(await page.evaluate(() => document.querySelector('.sh-mp-card-name').textContent.startsWith('Possum Run')), 'the dock names Possum Run');
    await tap('.sh-mp-jumps', 'Jumps');
    check(await waitFor(() => __tyre.picks.ramps === true && __tyre.rampSet && __tyre.rampSet.mesh.children.length > 1, null, 10000), 'Jumps on: the stage ramps in the preview');
    check(await page.evaluate(() => [...document.querySelectorAll('.sh-mp-tags .sh-mp-tag')].some((t) => t.textContent === 'Jumps on')), 'Jumps on: the badge in the dock');
    await page.waitForTimeout(1200);
    await shot('maps-night');
    await tap('.sh-mp-jumps', 'Jumps off again');
    // Back without picking: the pad's own day sky and spot again
    await tap('.sh-mp-back', 'Back on the map');
    check(await waitFor(() => __tyre.state === 'aim' && __tyre.night === false && __tyre.picks.siteId !== 'possumRun' && __tyre.targets.site && __tyre.targets.site.id !== 'possumRun', null, 20000), 'Back: the pad again, in daylight, with its own hoops');
    await page.waitForTimeout(800);
    await tap('.sh-map', 'the Worlds button on the pad');
    check(await waitFor(() => __tyre.state === 'overlook', null, 10000), 'the Worlds button opens Worlds & Spots');
    await page.waitForTimeout(600);
    await tap('.sh-mp-sum', 'the spot name (opens the list)');
    await page.evaluate(() => document.querySelector('.sh-mp-spot[data-id="woolshedRidge"]').scrollIntoView({ block: 'center' }));
    await frames();
    await tap('.sh-mp-spot[data-id="woolshedRidge"]', 'Woolshed Ridge in the list');
    check(await waitFor(() => __tyre.mapView.siteId === 'woolshedRidge', null, 5000), 'Woolshed Ridge previewed');
    await tap('.sh-mp-go', 'Roll →');
    check(await waitFor(() => window.__tyre.state === 'aim' && window.__tyre.shellState === 'READY_HILLTOP' && window.__tyre.picks.siteId === 'woolshedRidge', null, 60000), 'Roll →: the pad at Woolshed Ridge (READY_HILLTOP)');
    await page.waitForTimeout(2500);         // (the camera flies down to the pad)
    check(await seen('.sh-shed'), 'pad: Tyre Shed button');
    check(await seen('.sh-pushbtn'), 'pad: PUSH after Worlds');
    check(await seen('.sh-menubtn'), 'pad: Home button');
    check(await seen('.sh-map') && await page.evaluate(() => document.querySelector('.sh-map').textContent.trim() === 'Worlds'), 'pad: Worlds button');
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
    check(await seen('.sh-pushbtn'), 'pad: PUSH after Settings');
    // (review 1.39) Settings opening over a held PUSH: no throw when the finger lifts
    { const r = await page.evaluate(() => { const b = document.querySelector('.sh-pushbtn').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      await page.mouse.move(r.x, r.y); await page.mouse.down(); await page.waitForTimeout(300);
      await page.evaluate(() => __tyre.openGear('home')); await page.waitForTimeout(700);
      const pull = await page.evaluate(() => __tyre.rig._pullTo);
      check(pull === 0, `Settings over a held PUSH: the charge stops (wind-up ${pull})`);
      await page.mouse.up(); await page.waitForTimeout(600);
      check(await page.evaluate(() => __tyre.state === 'aim' && !__tyre.shell.push.held && __tyre.rig._pullTo === 0), `Settings over a held PUSH: no throw, no wind-up left (${await page.evaluate(() => __tyre.state)})`);
      await page.evaluate(() => __tyre.closeGear()); await page.waitForTimeout(600); }
    await tap('.sh-shed', 'Tyre Shed on the pad after Settings');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'Tyre Shed opens after Settings: nothing trapped');

    // ---- the result card: Tyre Shed and Home on it too ----
    await tap('.sh-shd-back', 'Back to the pad');
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'back on the pad');
    await page.waitForTimeout(800);
    // (1.39) PUSH: a tap on it throws the tyre; held, it charges first (a scaleX bar)
    check(await seen('.sh-pushbtn'), 'pad: PUSH after the Shed');
    await shot('hilltop-push');
    const pb = await page.evaluate(() => { const r = document.querySelector('.sh-pushbtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    check(pb.w >= 96 && pb.h >= 56, `PUSH is 96 x 56 or more (${Math.round(pb.w)} x ${Math.round(pb.h)})`);
    await page.mouse.move(pb.x, pb.y); await page.mouse.down();
    // (software rendering is slow: wait for the bar, up to 5 s, rather than a fixed time)
    await waitFor(() => parseFloat((document.querySelector('.sh-push-fill').style.transform || 'scaleX(0)').slice(7)) > 0.3, null, 5000);
    const charge = await page.evaluate(() => ({ fill: document.querySelector('.sh-push-fill').style.transform, wind: __tyre.rig._pullTo }));
    check(/^scaleX\((0\.\d+|1)\)$/.test(charge.fill) && parseFloat(charge.fill.slice(7)) > 0.2, `held PUSH charges (${charge.fill})`);
    check(charge.wind > 0.4 && charge.wind <= 1, `held PUSH winds the camera up (${charge.wind})`);
    await page.mouse.up();
    check(await waitFor(() => window.__tyre.state === 'run', null, 20000), 'a held PUSH, let go: the tyre is thrown');
    await page.evaluate(() => __tyre.playOut());
    check(await waitFor(() => window.__tyre.state === 'result', null, 120000), 'the held PUSH throw ends on the result card');
    await page.waitForTimeout(1200);
    await page.evaluate(() => __tyre.rollAgain());
    check(await waitFor(() => window.__tyre.state === 'aim', null, 20000), 'ROLL AGAIN: the pad');
    await page.waitForTimeout(800);
    check(await seen('.sh-pushbtn'), 'pad: PUSH after ROLL AGAIN');
    await tap('.sh-pushbtn', 'PUSH (a tap)');
    check(await waitFor(() => window.__tyre.state === 'run', null, 20000), 'a tap on PUSH throws the tyre');
    check(!(await seen('.sh-pushbtn')), 'PUSH hides while rolling');
    // (1.42) steer at the sides, faint; BRAKE at the bottom, solid; held, BRAKE reaches the tyre and the run ends braked
    for (const sel of ['.sh-steer-l', '.sh-steer-r', '.sh-brake']) check(await seen(sel), `rolling: ${sel} on the screen, uncovered`);
    const rc = await page.evaluate(() => { const op = (s) => getComputedStyle(document.querySelector(s)).opacity, r = (s) => { const q = document.querySelector(s).getBoundingClientRect(); return { x: q.left, y: q.top, left: q.left, right: q.right, width: q.width, height: q.height }; };
      return { brake: op('.sh-brake'), steer: parseFloat(op('.sh-steer-l')), sl: r('.sh-steer-l'), sr: r('.sh-steer-r'), b: r('.sh-brake'), w: innerWidth }; });
    check(rc.brake === '1', `BRAKE is solid (opacity ${rc.brake})`);
    check(rc.steer < 0.6, `steer buttons are faint at rest (opacity ${rc.steer})`);
    check(rc.sl.width >= 48 && rc.sl.height >= 48 && rc.sr.width >= 48 && rc.b.height >= 64, `run controls big enough (steer ${Math.round(rc.sl.width)}, BRAKE ${Math.round(rc.b.width)} x ${Math.round(rc.b.height)})`);
    check(rc.sl.left >= 20 && rc.w - rc.sr.right >= 20, `steer buttons clear of the edge strips (${Math.round(rc.sl.left)}, ${Math.round(rc.w - rc.sr.right)} px)`);
    await shot('rolling-controls');
    await page.evaluate(() => { window.__toastLog = []; const t = document.querySelector('.sh-toast'); new MutationObserver(() => window.__toastLog.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
    await page.mouse.move(rc.b.x + rc.b.width / 2, rc.b.y + rc.b.height / 2); await page.mouse.down();
    check(await waitFor(() => __tyre.shell.runInput.brake === 1 && document.querySelector('.sh-brake').classList.contains('is-held'), null, 5000), 'BRAKE held: the run controls say so');
    await page.waitForTimeout(300);
    const held = await page.evaluate(() => ({ brake: __tyre.body.brake, state: __tyre.state }));
    check(held.state === 'run' && held.brake === 1, `BRAKE held reaches the tyre while it rolls (${held.state}, body.brake ${held.brake})`);
    await shot('rolling-brake');
    await page.evaluate(() => __tyre.playOut());
    check(await waitFor(() => window.__tyre.state === 'result', null, 120000), 'a throw braked to a stop, to the result card');
    const said = await page.evaluate(() => window.__toastLog.join(' | '));
    check(!/Out of puff/.test(said), `braked to a stop: not "out of puff" (${said || 'nothing said'})`);
    const why = await page.evaluate(() => __tyre.endReason);
    check(why === 'braked', `the run ended braked to a stop (endReason ${why})`);
    await page.mouse.up();
    check(await page.evaluate(() => __tyre.shell.runInput.brake === 0 && __tyre.body.brake === 0), 'let go: nothing held');
    await page.waitForTimeout(1500);
    check(await seen('.sh-end-shed'), 'result card: Tyre Shed');
    check(await seen('.sh-menubtn'), 'result card: Home');
    await shot('result');
    await tap('.sh-end-shed', 'Tyre Shed on the result card');
    check(await waitFor(() => window.__tyre.state === 'shed', null, 10000), 'Tyre Shed from the result card opens the Shed');

    // ---- (Release Phase 4 review) Maps & Spots while another hill loads: taps and Back are refused, nothing throws ----
    await tap('.sh-shd-back', 'Back to the pad, for the map');
    await waitFor(() => window.__tyre.state === 'aim', null, 20000);
    const swap = await page.evaluate(() => { const T = __tyre, r = []; T.openOverlook(); T.overlookBiome('kumano');
      for (const f of [() => T.mapPick('spot', 'trig'), () => T.mapPick('go'), () => T.closeOverlook(), () => window.tyreBack()]) { try { f(); r.push('ok'); } catch (e) { r.push('threw: ' + e.message); } } return r; });
    check(swap.every((x) => x === 'ok'), `map taps and Back while a hill loads do not throw (${swap.join(', ')})`);
    check(await waitFor(() => !__tyre.worldBusy && __tyre.area === 'kumano' && __tyre.state === 'overlook' && __tyre.terrain.launchSites.some((s) => s.id === __tyre.mapView.siteId), null, 300000), 'Fuji loaded: the map shows its spots');
    check(await page.evaluate(() => [...document.querySelectorAll('.sh-mp-spot')].map((b) => b.dataset.id).join() === __tyre.terrain.launchSites.map((s) => s.id).join()), 'the spot list is Fuji\'s');
    await shot('maps-fuji');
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
