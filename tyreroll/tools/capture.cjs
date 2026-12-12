#!/usr/bin/env node
// Run the game in headless Chromium, take screenshots and write down what the game says about itself.
//
//   node tools/capture.cjs <scenario> [more scenarios] [options]
//
// Scenarios
//   screens    the 3D shell: ready, shed, ridge overlook, gear card, rolling, run end, roll again (with its time)
//   share      the share picture (polaroid) after a run
//   coach      a new player's first aim (coach cards)
//   panels     the shed's tyre/rim/look categories, pause, the two-player lobby, a brand-new player's first look
//   run        a fixed throw from a fixed spot with a fixed seed: shots and state at set times
//   sizes      ready, shed, overlook, rolling and run end at each phone size (clipped and overlapping UI shows up here)
//   closeups   one close picture of each kind of model on the hill
//   looks      the same views in each area (aim, wide, nearest building, chase at 4 s), HUD hidden; --sites a,b
//   chat       the two-player chat panel, open, at two phone sizes
//   rampaim    drags on the launch ramp and the sky turn the aim; the pad never moves (each steepness level)
//   cards      the Tyre Shed (each tab, Pro Tune) and the run-end card at portrait and landscape sizes: clipping, ROLL AGAIN
//   restore    the WebGL context lost and given back: the baked shadows and reflections must come back
//   career     Release Phase 2: the Lug-Nut pill (no rank, no mission card), a tap on it opens the Shed's looks, every
//              tyre, rim and area open, Settings with no career rows closed by a tap on the backdrop, and the Shed
//              opened from Kumano's Toll Road (the sky studio)
//   look=x,y,z,tx,ty,tz   one picture from a camera at x,y,z looking at tx,ty,tz
//
// Options
//   --out DIR        where pictures and report.json go (default tyreroll/.capture/<scenario>)
//   --size WxH       viewport in CSS pixels (default 915x412, a landscape phone)
//   --gfx N          graphics level 0 (best) to 2 (lightest); default 0
//   --site ID --tyre ID --seed N    for `run` (defaults trig, car, 20251)
//   --url URL        use a server that is already running instead of starting one
//   --dpr N          device pixel ratio (default 1; use 2 for pictures a person will look at)
//   --extra Q        more URL parameters for every page (e.g. textSize=1.5)
//   --shake N        camera shake 0 to 1 (default 0, so the same moment is the same picture every time)
//
// Exit code 1 if the page threw an error or logged one. Headless Chromium draws in software: pictures, state and
// draw-call counts from here are real; frame times are not a phone's, and are reported only as "software".
//
// Playwright and Chromium are already installed where this is meant to run. Never run `playwright install`.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = { size: '915x412', gfx: '0', site: 'trig', tyre: 'car', seed: '20251', dpr: '1', shake: '0' };
const scenarios = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else scenarios.push(args[i]);
}
if (!scenarios.length) { console.error(fs.readFileSync(__filename, 'utf8').split("\n").slice(1, 25).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(2); }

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

const PHONE_SIZES = [[915, 412], [780, 360], [960, 432], [1280, 720], [640, 360]];   // CSS px, landscape

(async () => {
  const { chromium } = require('playwright');
  let srv = null, base = opt.url;
  if (!base) { const s = await serve(); srv = s.srv; base = s.url; }
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const report = { when: new Date().toISOString(), base: opt.url ? base : 'own server', options: opt, shots: [], errors: [], warnings: [] };
  let failed = false;

  async function open(size, query = '') {
    const [w, h] = size.split('x').map(Number);
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +opt.dpr, hasTouch: true, isMobile: true });
    page.on('pageerror', (e) => report.errors.push('pageerror: ' + e.message));
    page.on('console', (m) => {
      const t = m.text().slice(0, 300);
      if (m.type() === 'error') report.errors.push('console.error: ' + t);
      else if (m.type() === 'warning' && !/GPU stall|Automatic fallback to software WebGL|GroupMarkerNotSet/i.test(t)) report.warnings.push(t);
    });
    page.on('requestfailed', (r) => report.errors.push('request failed: ' + r.url().replace(base, '')));
    page.on('response', (r) => { if (r.status() >= 400) report.errors.push(`HTTP ${r.status()}: ` + r.url().replace(base, '')); });
    const t0 = Date.now();
    // (autores=0: software drawing here is slow, and the automatic resolution would blur every picture; a query that
    // names autores itself wins)
    const ar = (/(^|&)autores=/.test(query + '&' + (opt.extra || '')) ? '' : '&autores=0')
      // (1.35: a plain launch opens on the Main Menu; the scenarios here start on the pad unless they ask for the menu)
      + (/(^|&)menu=/.test(query + '&' + (opt.extra || '')) ? '' : '&menu=0');
    await page.goto(`${base}/index.html?gfx=${opt.gfx}${ar}${/(^|&)shake=/.test(query) ? '' : '&shake=' + opt.shake}${query ? '&' + query : ''}${opt.extra ? '&' + opt.extra : ''}`);
    await page.waitForFunction(() => window.__tyre && ['title', 'aim', 'run'].includes(window.__tyre.state), null, { timeout: 300000 });
    report.loadMsSoftware = Date.now() - t0;
    return page;
  }
  const settle = (page, ms = 900) => page.waitForTimeout(ms);
  const innerW = (page) => page.viewportSize().width;
  async function shot(page, dir, name, note = '') {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name + '.png');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: file });
    const snap = await page.evaluate(() => window.__tyre.snapshot());
    report.shots.push({ file: path.relative(process.cwd(), file), note, state: snap });
    const r = snap.render;
    console.log(`  ${name}.png  state=${snap.state}  draws=${r.calls}  tris=${r.triangles}  ${note}`);
    return snap;
  }
  const outDir = (name) => path.resolve(opt.out || path.join(ROOT, '.capture', name));
  // (a button faded to nothing has been put away, e.g. the HUD slid off for the shed: not checked)
  const visibleButtons = (page) => page.evaluate(() => [...document.querySelectorAll('#ui button')].filter((e) => { if (!e.offsetParent || e.hidden) return false; for (let a = e; a; a = a.parentElement) if (getComputedStyle(a).opacity === '0') return false; return true; }).map((e) => {
    const b = e.getBoundingClientRect();
    // (a button inside a scrolling box is reached by scrolling: it is not "off the screen")
    let scrolls = false;
    for (let a = e.parentElement; a && !scrolls; a = a.parentElement) { const o = getComputedStyle(a); scrolls = /auto|scroll/.test(o.overflowY + o.overflowX) && (a.scrollHeight > a.clientHeight || a.scrollWidth > a.clientWidth); }
    return { text: e.textContent.trim().slice(0, 28) || e.getAttribute('aria-label') || e.className, w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top), scrolls };
  }));
  // buttons smaller than 48 CSS px either way, and buttons that run off the screen
  async function checkTargets(page, where) {
    const vp = page.viewportSize();
    for (const b of await visibleButtons(page)) {
      if (b.w < 48 || b.h < 48) report.warnings.push(`${where}: "${b.text}" is ${b.w}x${b.h} px (under 48)`);
      if (!b.scrolls && (b.x < 0 || b.y < 0 || b.x + b.w > vp.width + 1 || b.y + b.h > vp.height + 1)) report.warnings.push(`${where}: "${b.text}" runs off the screen (${b.x},${b.y} ${b.w}x${b.h})`);
    }
  }

  const scenario = {
    async screens() {
      // the 3D shell (Clean-Slate M1): a returning player (?runs: shown, not stored). Each view
      // is opened by its own hook, not by clicking through
      const dir = outDir('screens'), page = await open(opt.size, `runs=3&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2000); await shot(page, dir, '1-ready'); await checkTargets(page, 'ready');
      await page.evaluate(() => window.__tyre.openShed());
      await settle(page, 1200); await shot(page, dir, '2-shed'); await checkTargets(page, 'shed');
      await page.evaluate(() => { window.__tyre.closeShed(); window.__tyre.openOverlook(); });
      await settle(page, 1500); await shot(page, dir, '3-overlook'); await checkTargets(page, 'overlook');
      // (Release Phase 4) a night spot previewed from the map panel (a first tap shows it; it does not go), then Back
      const night = await page.evaluate(() => { const T = window.__tyre; const id = (T.terrain.launchSites.find((x) => x.night) || T.terrain.launchSites[1]).id; T.mapPick('spot', id); return { id, compact: document.querySelectorAll('.sh-pin, .is-compact').length }; });
      if (night.compact) report.errors.push('overlook: map pins or 2-letter initials: ' + night.compact);
      await settle(page, 1500); await shot(page, dir, '3b-overlook-spot', night.id); await checkTargets(page, 'overlook spot');
      await page.evaluate(() => { window.__tyre.closeOverlook(); window.__tyre.openGear("home"); });
      await settle(page, 800); await shot(page, dir, '4-gear'); await checkTargets(page, 'gear card');
      await page.evaluate(() => window.__tyre.closeGear());
      await settle(page, 800);
      await page.evaluate(() => window.__tyre.launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }));
      await page.evaluate(() => window.__tyre.fastForward(3)); await settle(page, 600); await shot(page, dir, '5-rolling-3s'); await checkTargets(page, 'rolling');
      await page.evaluate(() => window.__tyre.fastForward(200));
      await page.waitForFunction(() => window.__tyre.state === 'result', null, { timeout: 120000 });
      await settle(page, 1500); await shot(page, dir, '6-run-end'); await checkTargets(page, 'run end');
      const t0 = await page.evaluate(() => { window.__tyre.rollAgain(); return window.__tyre.perf.againMs; });
      await settle(page, 600); await shot(page, dir, '7-roll-again');
      console.log(`  roll again: back on the pad in ${t0} ms (the spec: under 250)`);
      await page.close();
    },
    async career() {
      const dir = outDir('career');
      let page = await open(opt.size, 'runs=4');
      await settle(page, 2500);
      const pill = await page.evaluate(() => { const c = document.querySelector('.sh-lugpill'); return { text: c.innerText.trim(), aria: c.getAttribute('aria-label'), next: !!document.querySelector('.sh-next'), road: !!document.querySelector('.sh-roadcard'), coins: window.__tyre.wallet.credits }; });
      if (/rank/i.test(pill.text) || pill.aria !== 'Lug-Nuts — open Shed cosmetics' || pill.next || pill.road || pill.text.replace(/,/g, '') !== String(pill.coins)) report.errors.push('career: the Lug-Nut pill is not right: ' + JSON.stringify(pill));
      await shot(page, dir, '1-ready-lugnuts', JSON.stringify(pill)); await checkTargets(page, 'ready');
      await page.click('.sh-lugpill');
      await settle(page, 1200);
      const looks = await page.evaluate(() => ({ state: window.__tyre.state, cat: document.querySelector('.sh-shed-dock').dataset.cat, cards: document.querySelectorAll('.sh-shd-swatch').length }));
      if (looks.state !== 'shed' || looks.cat !== 'shop' || !looks.cards) report.errors.push('career: the Lug-Nut pill did not open the Shed on its looks: ' + JSON.stringify(looks));
      await shot(page, dir, '2-shed-looks', JSON.stringify(looks)); await checkTargets(page, 'shed looks');
      // every tyre and every rim on it: free, nothing locked
      const shed = await page.evaluate(() => {
        // (Phase 8: a tap on a tyre in the strip or a rim fits it, free; every tyre and rim is tried)
        const T = window.__tyre, out = { tyres: 0, rims: 0, bad: [] };
        T.shedCategory('tyre');
        const cards = document.querySelectorAll('.sh-shd-tyre').length;
        for (let i = 0; i < cards; i++) {
          const c = document.querySelectorAll('.sh-shd-tyre')[i]; c.click();
          if (T.prog.equipped !== c.dataset.id || c.disabled) out.bad.push('tyre:' + c.textContent); else out.tyres++;
        }
        T.shedPick('tyre', 'roadRadial'); T.shedCategory('rim');
        for (const c of document.querySelectorAll('.sh-shd-rim')) { c.click(); if ((T.prog.rims.roadRadial || '') !== c.dataset.id || c.disabled) out.bad.push('rim:' + c.textContent); else out.rims++; }
        T.closeShed(); return out;
      });
      if (shed.tyres < 19 || shed.bad.length) report.errors.push('career: a Shed tyre or rim is locked or for sale: ' + JSON.stringify(shed));
      console.log(`  shed: ${shed.tyres} tyres, ${shed.rims} rims on the Ute Radial, ${shed.bad.length} locked`);
      await settle(page, 900);
      await page.evaluate(() => window.__tyre.openOverlook());
      await settle(page, 1500);
      // (Release Phase 4) the region postcards of the map panel; no map pins, no 2-letter initials
      const areas = await page.evaluate(() => [...document.querySelectorAll('.sh-mp-area')].map((b) => ({ name: b.querySelector('.sh-mp-area-name').textContent, locked: b.disabled || b.classList.contains('is-locked') })));
      const pinsLeft = await page.evaluate(() => document.querySelectorAll('.sh-pin, .is-compact').length);
      if (pinsLeft) report.errors.push('career: map pins or 2-letter initials on the map: ' + pinsLeft);
      if (areas.length !== 4 || areas.some((a) => a.locked)) report.errors.push('career: an area is locked: ' + JSON.stringify(areas));
      await shot(page, dir, '3-overlook-areas', JSON.stringify(areas)); await checkTargets(page, 'overlook');
      await page.evaluate(() => window.__tyre.closeOverlook());
      await settle(page, 1500);
      await page.evaluate(() => window.__tyre.openGear('home'));
      await settle(page, 900); await shot(page, dir, '4-settings-open'); await checkTargets(page, 'settings');
      const rows = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.sh-gearcard .sh-set-l > span')].map((e) => e.textContent), text: document.querySelector('.sh-gearcard').innerText }));
      for (const gone of ['Reset Career to Rank 1', 'Sandbox: Unlock Everything']) if (rows.rows.includes(gone)) report.errors.push(`career: Settings still has "${gone}"`);
      if (/Active missions/i.test(rows.text)) report.errors.push('career: Settings still lists missions');
      // a tap on the backdrop, at its top-left corner (outside the card): closed, and the pad takes touches again
      await page.mouse.click(6, page.viewportSize().height - 6);
      await settle(page, 700);
      const after = await page.evaluate(() => ({ open: !!window.__tyre.shell.gearMode, touch: window.__tyre.touch.mode, scrim: getComputedStyle(document.querySelector('.sh-scrim')).pointerEvents }));
      if (after.open || after.touch !== 'aim') report.errors.push('career: the backdrop did not close Settings: ' + JSON.stringify(after));
      await shot(page, dir, '5-settings-closed', JSON.stringify(after));
      await page.close();
      page = await open(opt.size, 'runs=4&site=kmHighway');
      await settle(page, 2500);
      await page.evaluate(() => window.__tyre.openShed());
      await settle(page, 1500);
      const cam = await page.evaluate(() => { const c = window.__tyre.rig.camera; return { y: +c.position.y.toFixed(1), near: c.near, area: window.__tyre.area }; });
      if (cam.y < 590 || cam.near > 0.08) report.errors.push('career: the Shed camera is not in the sky studio: ' + JSON.stringify(cam));
      await shot(page, dir, '6-shed-toll-road', JSON.stringify(cam)); await checkTargets(page, 'shed toll road');
      await page.close();
    },
    // the share picture (the polaroid) after an ordinary run: written as 1-share.png from the game's own canvas
    async share() {
      const dir = outDir('share');
      const page = await open(opt.size, `throws=10&go=run&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await page.waitForFunction(() => window.__tyre && window.__tyre.state === 'run', null, { timeout: 60000 });
      await page.evaluate(() => window.__tyre.fastForward(200));
      await page.waitForFunction(() => window.__tyre.state === 'result', null, { timeout: 120000 });
      await settle(page, 1200);
      await page.evaluate(() => { navigator.share = undefined; navigator.canShare = undefined; });
      await page.locator('#ui button[aria-label="Share a postcard"]').click();
      await page.waitForFunction(() => !!window.__tyre.shareCanvas, null, { timeout: 20000 });
      await settle(page, 800);
      const url = await page.evaluate(() => window.__tyre.shareCanvas.toDataURL('image/png'));
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, '1-share.png'), Buffer.from(url.split(',')[1], 'base64'));
      console.log('  1-share.png  (the share picture, 1080 x 1080)');
      await page.close();
    },
    // a brand-new player's first aim (the three coach cards), and the hilltop binocular view during a run
    async coach() {
      const dir = outDir('coach');
      const page = await open(opt.size, `throws=0&go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2500); await shot(page, dir, '1-first-aim'); await checkTargets(page, 'first aim');
      await page.evaluate(() => window.__tyre.setAimMode('spot'));
      await settle(page, 400); await shot(page, dir, '2-first-aim-spot');
      await page.close();
    },
    // the views 'screens' does not reach: the shed's three categories, the gear card from the run (pause), the
    // two-player lobby, and a brand-new player's first look
    async panels() {
      const dir = outDir('panels'); let page = await open(opt.size, `runs=3&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2000);
      await page.evaluate(() => window.__tyre.openShed());
      for (const cat of ['tyre', 'rim', 'air', 'lead', 'shop']) {
        await page.evaluate((c) => window.__tyre.shedCategory(c), cat);
        await settle(page, 600); await shot(page, dir, `1-shed-${cat}`); await checkTargets(page, `shed ${cat}`);
      }
      await page.evaluate(() => window.__tyre.closeShed());
      await settle(page, 800);
      // (a pause is only allowed mid-run: throw, step a second without drawing, then pause)
      await page.evaluate(() => { const t = window.__tyre; t.hold(true); t.launch({ power: 0.6, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }); t.fastForward(1); t.pause(); });
      await settle(page, 600); await shot(page, dir, '2-pause'); await checkTargets(page, 'pause');
      await page.close();
      page = await open(opt.size, `runs=3&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2000);
      await page.evaluate(() => { window.__tyre.openOverlook(); window.__tyre.shell.on.onMate(); });
      await settle(page, 600); await shot(page, dir, '3-lobby'); await checkTargets(page, 'lobby');
      await page.close();
      page = await open(opt.size, 'runs=0');
      await settle(page, 2500); await shot(page, dir, '4-first-look'); await checkTargets(page, 'first look');
      await page.close();
    },
    async chat() {
      // the two-player chat panel, opened without a second player, on a usual phone and on the smallest
      const dir = outDir('chat');
      for (const size of [opt.size, '640x360']) {
        const page = await open(size, `go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
        await settle(page, 2000);
        await page.evaluate(() => { const c = window.__tyre.chat; c.show(); c.place('aim'); c.add('them', 'Nice roll!'); c.add('me', 'Watch this one'); c.open(); });
        await settle(page, 600); await shot(page, dir, `chat-${size}`, 'chat panel open on the aim screen'); await checkTargets(page, `chat ${size}`);
        await page.close();
      }
    },
    async run() {
      const dir = outDir('run'), page = await open(opt.size, `go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2000); await shot(page, dir, 't0-aim');
      // hold real time still: the run only moves when fastForward says so, so the same seed gives the same pictures
      await page.evaluate(() => { window.__tyre.hold(true); window.__tyre.launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }); });
      let t = 0;
      for (const at of [1, 2, 4, 6, 9, 13, 18]) {
        const st = await page.evaluate((d) => { window.__tyre.fastForward(d); return window.__tyre.state; }, at - t); t = at;
        if (st !== 'run') break;
        await settle(page, 500); await shot(page, dir, `t${at}`, `sim time ${at} s`);
      }
      await page.evaluate(() => { window.__tyre.fastForward(200); window.__tyre.hold(false); });
      await page.waitForFunction(() => window.__tyre.state === 'result', null, { timeout: 120000 }).catch(() => report.errors.push('run did not reach the result screen'));
      await settle(page, 1200); await shot(page, dir, 'result');
      await page.close();
    },
    async sizes() {
      const dir = outDir('sizes');
      for (const [w, h] of PHONE_SIZES) {
        const tag = `${w}x${h}`;
        const page = await open(tag, `runs=3&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
        await settle(page, 2000); await shot(page, dir, `${tag}-ready`); await checkTargets(page, `ready ${tag}`);
        await page.evaluate(() => window.__tyre.openShed());
        await settle(page, 1000); await shot(page, dir, `${tag}-shed`); await checkTargets(page, `shed ${tag}`);
        await page.evaluate(() => { window.__tyre.closeShed(); window.__tyre.openOverlook(); });
        await settle(page, 1200); await shot(page, dir, `${tag}-overlook`); await checkTargets(page, `overlook ${tag}`);
        await page.evaluate(() => window.__tyre.closeOverlook());
        await settle(page, 800);
        await page.evaluate(() => { window.__tyre.launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }); window.__tyre.fastForward(3); });
        await settle(page, 600); await shot(page, dir, `${tag}-rolling`); await checkTargets(page, `rolling ${tag}`);
        await page.evaluate(() => window.__tyre.fastForward(200));
        await page.waitForFunction(() => window.__tyre.state === 'result', null, { timeout: 120000 }).catch(() => {});
        await settle(page, 1200); await shot(page, dir, `${tag}-end`); await checkTargets(page, `end ${tag}`);
        await page.close();
      }
    },
    // (1.36; Release Phase 3) the Tyre Shed (every bench, a Shop try-on, the spec sheet) and the run-end card at portrait, short and landscape
    // phone sizes: anything cut off by a box that does not scroll is an error, and so is a squeezed ROLL AGAIN
    async cards() {
      const dir = outDir('cards');
      const sizes = (opt.sizes || '360x640,390x844,412x915,360x560,640x360,780x360,915x412,1280x720').split(',');
      // (a card that slides in is measured where it comes to rest: wait for its animations, which can start late on a busy page)
      const settled = (page, sel) => page.waitForFunction((sel) => { const c = document.querySelector(sel); return !c || c.getAnimations({ subtree: true }).every((x) => x.playState !== 'running' && x.playState !== 'pending'); }, sel, { timeout: 5000 }).catch(() => {});
      const clipped = async (page, sel) => { await settled(page, sel); return clippedNow(page, sel); };
      const clippedNow = (page, sel) => page.evaluate((sel) => {
        const card = document.querySelector(sel);
        if (!card || card.hidden || !card.offsetParent) return { missing: true };
        const out = [];
        const shown = (e) => { for (let a = e; a; a = a.parentElement) { if (a.hidden) return false; const o = getComputedStyle(a); if (o.display === 'none' || o.visibility === 'hidden' || o.opacity === '0') return false; } return true; };
        for (const e of card.querySelectorAll('*')) {
          if (e.children.length && !/^(BUTTON|IMG|svg)$/i.test(e.tagName)) continue;
          if (!shown(e)) continue;
          const b = e.getBoundingClientRect();
          if (b.width < 1 || b.height < 1) continue;
          for (let a = e.parentElement; a && a !== card.parentElement; a = a.parentElement) {
            const o = getComputedStyle(a), cy = /hidden|clip/.test(o.overflowY), cx = /hidden|clip/.test(o.overflowX);
            if (!cx && !cy) continue;
            // (a box that scrolls one way reaches what is past its edge that way: only the axes it cuts count)
            const r = a.getBoundingClientRect();
            if ((cy && (b.bottom > r.bottom + 1 || b.top < r.top - 1)) || (cx && (b.right > r.right + 1 || b.left < r.left - 1))) {
              out.push(`${(e.textContent || e.getAttribute('aria-label') || e.className.baseVal || e.className || e.tagName).toString().trim().slice(0, 24)} cut by ${a.className}`); break;
            }
          }
        }
        // (words that spill out of their own button or line, or are cut short with "...", are cut off too)
        for (const e of card.querySelectorAll('button, .sh-shd-name, .sh-end-head')) {
          if (!shown(e) || !e.clientWidth) continue;
          if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.textContent.trim().slice(0, 24)} spills (${e.scrollWidth} > ${e.clientWidth})`);
        }
        const r = card.getBoundingClientRect();
        const onScreen = r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
        return { clipped: out, onScreen, scrolls: card.scrollHeight > card.clientHeight + 1, h: Math.round(r.height), w: Math.round(r.width) };
      }, sel);
      for (const tag of sizes) {
        const page = await open(tag, `runs=3&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
        await settle(page, 1500);
        // (Phase 7) the Floating Glass Home: its dock wholly on the screen, nothing cut, no scrolling needed
        await page.evaluate(() => window.__tyre.openMenu());
        await settle(page, 700);
        const menu = await clipped(page, '.sh-home-dock');
        await shot(page, dir, `${tag}-menu`, JSON.stringify(menu));
        if (menu.missing) report.errors.push(`cards ${tag}: no Main Menu dock`);
        else { if (menu.clipped.length) report.errors.push(`cards ${tag} menu: cut off: ${menu.clipped.join('; ')}`); if (!menu.onScreen) report.errors.push(`cards ${tag} menu: runs off the screen`); if (menu.scrolls) report.errors.push(`cards ${tag} menu: has to scroll (${menu.h} px)`); }
        await checkTargets(page, `cards menu ${tag}`);
        await page.evaluate(() => window.__tyre.closeMenu(false));
        await settle(page, 400);
        await page.evaluate(() => window.__tyre.openShed());
        await settle(page, 900);
        for (const cat of ['tyre', 'rim', 'air', 'lead', 'shop']) {
          await page.evaluate((c) => window.__tyre.shedCategory(c), cat);
          await settle(page, 350);
          const c = await clipped(page, '.sh-shed-dock');
          await shot(page, dir, `${tag}-shed-${cat}`, JSON.stringify(c));
          if (c.missing) report.errors.push(`cards ${tag} shed ${cat}: no shed card`);
          else { if (c.clipped.length) report.errors.push(`cards ${tag} shed ${cat}: cut off: ${c.clipped.join('; ')}`); if (!c.onScreen) report.errors.push(`cards ${tag} shed ${cat}: the card runs off the screen`); }
        }
        // (the Shop with a look tried on: the Buy bar takes room from the swatches, a glass bar over the dock)
        await page.evaluate(() => { window.__tyre.shedCategory('shop'); window.__tyre.shedPick('item', 'tread.hotpink'); });
        await settle(page, 350);
        const buy = await clipped(page, '.sh-buybar');
        await shot(page, dir, `${tag}-shed-buy`, JSON.stringify(buy));
        if (buy.clipped && buy.clipped.length) report.errors.push(`cards ${tag} shop try-on: cut off: ${buy.clipped.join('; ')}`);
        // (the name, the three bars and the size tier over the wheel: on the screen, nothing cut)
        const sheet = await clipped(page, '.sh-shd-title');
        if (sheet.clipped && sheet.clipped.length) report.errors.push(`cards ${tag} title pill: cut off: ${sheet.clipped.join('; ')}`);
        if (!sheet.onScreen) report.errors.push(`cards ${tag} title pill: off the screen`);
        await checkTargets(page, `cards shed ${tag}`);
        await page.evaluate(() => window.__tyre.closeShed());
        await settle(page, 600);
        await page.evaluate(() => { window.__tyre.hold(true); window.__tyre.launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }); window.__tyre.fastForward(200); window.__tyre.hold(false); });
        await page.waitForFunction(() => window.__tyre.state === 'result', null, { timeout: 120000 }).catch(() => report.errors.push(`cards ${tag}: no result screen`));
        await settle(page, 1300);
        const end = await clipped(page, '.sh-endcard');
        const btn = await page.evaluate(() => [...document.querySelectorAll('.sh-end-buttons button')].filter((e) => e.offsetParent).map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 16), w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.left), y: Math.round(b.top), over: e.scrollWidth > e.clientWidth + 1 }; }));
        await shot(page, dir, `${tag}-end`, JSON.stringify({ ...end, btn }));
        const again = btn.find((b) => /ROLL AGAIN/.test(b.t));
        if (!again) report.errors.push(`cards ${tag}: no ROLL AGAIN`);
        else if (again.w < 200 || again.h < 64 || again.over) report.errors.push(`cards ${tag}: ROLL AGAIN squeezed (${again.w}x${again.h}${again.over ? ', text overflows' : ''})`);
        for (const b of btn) if (b.w < 48 || b.h < 48) report.errors.push(`cards ${tag}: end button "${b.t}" is ${b.w}x${b.h}`);
        if (end.clipped && end.clipped.length) report.errors.push(`cards ${tag} run end: cut off: ${end.clipped.join('; ')}`);
        await checkTargets(page, `cards end ${tag}`);
        await page.close();
      }
    },
    // (1.36) the launch ramp turns on its fixed pad: a sideways drag on the ramp (off the tyre) and one in the sky each
    // turn aimYaw, the ramp's heading follows it, and the pad (site.position, the ramp's x and z) never moves. Then each
    // steepness level, and the same drags again. Real pointer events on the touch layer, not hooks.
    async rampaim() {
      const dir = outDir('rampaim'), page = await open(opt.size, `go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await settle(page, 2000);
      const read = () => page.evaluate(() => {
        const T = window.__tyre, r = T.rampSet && T.rampSet.ramps[0], p = T.stands[0].site.position;
        return { aim: +T.touch.aimYaw.toFixed(4), pad: [+p.x.toFixed(3), +p.z.toFixed(3)], ramp: r ? [+r.x.toFixed(3), +r.z.toFixed(3), +Math.atan2(-r.dx, -r.dz).toFixed(4)] : null, level: T.rampLevel };
      });
      // a point on the ramp, well off the tyre (what a thumb would drag)
      const findRamp = () => page.evaluate(() => {
        const T = window.__tyre, b = T.touch.bounds(), reach = 1.4 * Math.max(14, b ? b.r : 40) + 8;
        let best = null;
        for (let y = 0; y < innerHeight - 24; y += 6) for (let x = 60; x < innerWidth - 60; x += 6) {
          if (!T.rampHit(x, y)) continue;
          const e = document.elementFromPoint(x, y);
          if (!e || !e.classList.contains('sh-touch')) continue;               // (a button over the ramp takes the touch)
          const d = b ? Math.hypot(x - b.x, y - b.y) : 999;
          // (the platform under and behind the tyre first: below it on screen, where a thumb drags)
          const score = d + (b && y > b.y ? 1000 : 0);
          if (d > reach + 6 && (!best || score > best.score)) best = { x, y, d, below: !!(b && y > b.y), score };
        }
        return best;
      });
      const drag = async (x0, y0, dx) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + dx * i / 12, y0); await page.waitForTimeout(16); } await page.mouse.up(); await settle(page, 700); };
      const home = await read();
      await shot(page, dir, '0-start', JSON.stringify(home));
      const levels = ['low', 'gentle', 'normal', 'steep', 'vsteep'];
      for (let li = -1; li < levels.length; li++) {
        if (li >= 0) { await page.evaluate((l) => window.__tyre.setRampLevel(l), levels[li]); await settle(page, 600); }
        const tag = li < 0 ? 'default' : levels[li];
        await page.evaluate(() => window.__tyre.touch.setAim(0)); await settle(page, 1500);      // (the camera eases round)
        const p = await findRamp();
        if (!p) { report.errors.push(`rampaim ${tag}: no point on the ramp off the tyre to drag`); continue; }
        const a0 = await read();
        await drag(p.x, p.y, p.x > innerW(page) / 2 ? -140 : 140);           // (toward the middle, clear of the edges)
        const a1 = await read();
        await shot(page, dir, `${tag}-1-ramp-drag`, JSON.stringify({ from: p, a0, a1 }));
        await drag(innerW(page) * 0.3, 90, Math.round(innerW(page) * 0.35));
        const a2 = await read();
        await shot(page, dir, `${tag}-2-sky-drag`, JSON.stringify(a2));
        console.log(`  ${tag}: level ${a1.level}; ramp drag at (${p.x}, ${p.y})${p.below ? ' below the tyre' : ''} aim ${a0.aim} -> ${a1.aim}, ramp heading ${a0.ramp[2]} -> ${a1.ramp[2]}; sky drag -> ${a2.aim}; pad ${a2.pad}`);
        if (!p.below) report.warnings.push(`rampaim ${tag}: no point on the ramp below the tyre; dragged at (${p.x}, ${p.y})`);
        const thrown = await page.evaluate(() => window.__tyre.state);
        if (thrown !== 'aim') report.errors.push(`rampaim ${tag}: the drag on the ramp threw (${thrown})`);
        if (!(Math.abs(a1.aim - a0.aim) > 0.03)) report.errors.push(`rampaim ${tag}: a drag on the ramp did not turn the aim (${a0.aim} -> ${a1.aim})`);
        if (!(Math.abs(a2.aim - a1.aim) > 0.03)) report.errors.push(`rampaim ${tag}: a drag in the sky did not turn the aim`);
        for (const a of [a0, a1, a2]) {
          if (a.pad[0] !== home.pad[0] || a.pad[1] !== home.pad[1]) report.errors.push(`rampaim ${tag}: the pad moved ${home.pad} -> ${a.pad}`);
          if (!a.ramp || a.ramp[0] !== home.pad[0] || a.ramp[1] !== home.pad[1]) report.errors.push(`rampaim ${tag}: the ramp is not on the pad (${a.ramp})`);
        }
        if (Math.abs(a1.ramp[2] - a0.ramp[2]) < 0.03) report.errors.push(`rampaim ${tag}: the ramp did not turn with the aim`);
      }
      await page.close();
    },
    async looks() {
      // The same views in every area, for judging lighting and models before and after a change: the aim view, a wide
      // view down the hill from behind the spot, the nearest building close up, and the chase view 4 s into a fixed
      // throw. The HUD is hidden. --sites a,b,c to choose (default: one or two spots per area and the night spot).
      const dir = outDir('looks');
      const sites = (opt.sites || 'trig,harbourView,possumRun,kmHighway,fjTea,fjAsh,npVillage,npBridge,msBach,msRidge').split(',');
      for (const site of sites) {
        const page = await open(opt.size, `go=aim&site=${site}&tyre=${opt.tyre}&seed=${opt.seed}`);
        await page.evaluate(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; });
        await settle(page, 2500); await shot(page, dir, `${site}-1-aim`);
        const v = await page.evaluate((id) => {
          const T = window.__tyre.terrain, s = T.launchSites.find((q) => q.id === id);
          if (!s) return null;
          const p = s.position, dx = -Math.sin(s.heading), dz = -Math.cos(s.heading);
          const wide = [p.x - dx * 30, p.y + 28, p.z - dz * 30, p.x + dx * 160, T.heightAt(p.x + dx * 160, p.z + dz * 160), p.z + dz * 160];
          let best = null, bd = Infinity;
          for (const b of window.__tyre.buildings()) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } }
          let near = null;
          if (best) {
            const r = Math.max(6, best.r || 6), a = 0.7, cx = best.x + Math.sin(a) * r * 2.6, cz = best.z + Math.cos(a) * r * 2.6;
            near = [cx, T.heightAt(cx, cz) + 3 + r * 0.3, cz, best.x, best.y + (best.top ? (best.top - best.y) * 0.4 : 2), best.z];
          }
          return { wide, near };
        }, site);
        if (v) {
          await page.evaluate((a) => window.__tyre.look(...a), v.wide); await settle(page, 1200); await shot(page, dir, `${site}-2-wide`);
          if (v.near) { await page.evaluate((a) => window.__tyre.look(...a), v.near); await settle(page, 1200); await shot(page, dir, `${site}-3-building`); }
          await page.evaluate(() => window.__tyre.look());
        }
        await page.evaluate(() => { window.__tyre.hold(true); window.__tyre.launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 }); window.__tyre.fastForward(4); });
        await settle(page, 900); await shot(page, dir, `${site}-4-run`);
        await page.close();
      }
    },
    // The whole map from the air (CLAUDE.md rule 22c): nine pictures, one over each part of a 3 x 3 grid, looking down the
    // hill at 45 degrees from 260 m up, then one of everything from high above the top. --site picks the area.
    async aerial() {
      const dir = outDir('aerial'), page = await open(opt.size, `go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}`);
      await page.evaluate(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; });
      await settle(page, 2500);
      for (const cz of [600, 0, -600]) for (const cx of [-650, 0, 650]) {
        await page.evaluate(([x, z]) => { const T = window.__tyre.terrain, g = T.heightAt(x, z); window.__tyre.look(x, g + 260, z + 260, x, g, z); }, [cx, cz]);
        await settle(page, 1500); await shot(page, dir, `x${cx}_z${cz}`, `over (${cx}, ${cz})`);
      }
      await page.evaluate(() => { const T = window.__tyre.terrain; window.__tyre.look(0, T.heightAt(0, 900) + 900, 1500, 0, 0, -200); });
      await settle(page, 1500); await shot(page, dir, 'all', 'the whole map from above the top');
      await page.evaluate(() => window.__tyre.look());
      await page.close();
    },
    // the WebGL context lost and given back (Android does this to an app in the background): what was drawn into
    // textures on the GPU (the baked shadows, the sky's reflections) must come back, and the hill must not go dark
    async restore() {
      const dir = outDir('restore'), page = await open(opt.size);
      await settle(page, 1500);
      const lit = () => page.evaluate(() => {
        const b = window.__tyre.baked; if (!b) return null;
        const avg = (a) => { let s = 0; for (const v of a) s += v; return s / a.length; };
        return { hill: avg(b.peek('hill', 64)), obj: avg(b.peek('obj', 64)) };
      });
      const before = await lit(); await shot(page, dir, 'before');
      await page.evaluate(() => window.__tyre.renderer.forceContextLoss());
      await page.waitForTimeout(500);
      await page.evaluate(() => window.__tyre.renderer.forceContextRestore());
      await settle(page, 2500);
      const after = await lit(); await shot(page, dir, 'after');
      report.restore = { before, after };
      console.log('baked light (0..255) before', JSON.stringify(before), 'after', JSON.stringify(after));
      if (before && after && (after.hill < before.hill - 1 || after.obj < before.obj - 1)) report.errors.push('restore: the baked shadows came back darker after the context was restored');
      await page.close();
    },
    async closeups() {
      const dir = outDir('closeups'), page = await open(opt.size === '915x412' ? '900x520' : opt.size);
      await page.evaluate(() => { const u = document.getElementById('ui'); if (u) u.style.display = 'none'; });
      const targets = await page.evaluate(() => {
        const P = window.__tyre.props, out = {};
        const add = (name, x, z, dist, h) => { if (Number.isFinite(x) && Number.isFinite(z)) out[name] = { x, z, dist, h }; };
        const an = (P.animals && P.animals.list) || [];
        for (const kind of [...new Set(an.map((a) => a.kind || a.type))].slice(0, 8)) { const a = an.find((q) => (q.kind || q.type) === kind); add('animal-' + kind, a.x ?? (a.pos && a.pos.x), a.z ?? (a.pos && a.pos.z), 4, 1.1); }
        for (const sp of [...new Set(P.trees.trees.map((t) => t.species))]) { const t = P.trees.trees.find((q) => q.species === sp && !q.off && !q.never); if (t) add('tree-' + sp, t.x, t.z, Math.max(6, t.H * 1.5), Math.max(2, t.H * 0.5)); }
        const seen = new Set();
        for (const o of P.stuff.list) { if (seen.has(o.type) || o.off || o.roam) continue; seen.add(o.type); const r = Math.max(1, o.r || o.radius || 1.5); add('thing-' + o.type, o.x, o.z, Math.min(16, 3 + r * 2.4), Math.min(4, 0.8 + r * 0.5)); }
        return out;
      });
      for (const [name, t] of Object.entries(targets)) {
        await page.evaluate((q) => { const T = window.__tyre.terrain, a = 0.9, cx = q.x + Math.sin(a) * q.dist, cz = q.z + Math.cos(a) * q.dist; window.__tyre.look(cx, T.heightAt(cx, cz) + q.h, cz, q.x, T.heightAt(q.x, q.z) + q.h * 0.55, q.z); }, t);
        await settle(page, 1100); await shot(page, dir, name);
      }
      await page.close();
    },
  };

  for (const s of scenarios) {
    console.log(s);
    try {
      if (s.startsWith('look=')) {
        const v = s.slice(5).split(',').map(Number);
        if (v.length !== 6 || v.some((n) => !Number.isFinite(n))) throw new Error('look needs six numbers: x,y,z,tx,ty,tz');
        // (on the --site's own hill when one is named: the default spot is on Awhitu)
        const page = await open(opt.size, opt.site !== 'trig' ? `go=aim&site=${opt.site}&tyre=${opt.tyre}&seed=${opt.seed}` : '');
        if (opt.site !== 'trig') await settle(page, 2500);
        await page.evaluate((a) => { const u = document.getElementById('ui'); if (u) u.style.display = 'none'; window.__tyre.look(...a); }, v);
        await settle(page, 1500); await shot(page, outDir('look'), 'look-' + v.join('_'));
        await page.close();
      } else if (scenario[s]) await scenario[s]();
      else throw new Error('unknown scenario ' + s);
    } catch (e) { failed = true; report.errors.push(`${s}: ${e.message.split('\n')[0]}`); }
  }

  await browser.close();
  if (srv) srv.close();
  report.errors = [...new Set(report.errors)]; report.warnings = [...new Set(report.warnings)];
  const gl = (report.shots[0] && report.shots[0].state.render.gl) || '';
  report.software = /swiftshader|llvmpipe|lavapipe/i.test(gl);
  const dir = path.resolve(opt.out || path.join(ROOT, '.capture', scenarios[0].split('=')[0]));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 1));
  console.log(`\n${report.shots.length} pictures in ${path.relative(process.cwd(), dir)} (report.json has the state behind each)`);
  console.log(`three.js r${report.shots[0] ? report.shots[0].state.three : '?'}, drawn by: ${gl}${report.software ? '  (software: frame times here are not a phone\'s)' : ''}`);
  console.log(`errors: ${report.errors.length}${report.errors.length ? '\n  ' + report.errors.join('\n  ') : ''}`);
  console.log(`warnings: ${report.warnings.length}${report.warnings.length ? '\n  ' + report.warnings.slice(0, 40).join('\n  ') : ''}`);
  process.exit(failed || report.errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
