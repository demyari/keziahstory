#!/usr/bin/env node
// Two pages of the game connect the way two phones do over the internet: through a message broker (a local
// stand-in, tools/dev-broker.mjs), then a real WebRTC link straight between the two pages. Checks that the direct
// link comes up with both of its channels, that positions use the one that never waits, that a round can be
// played and watched over it, and that the link comes back by itself after it is cut.
//
//   node tools/rtc-check.cjs [--drop 0.3] [--cuts 5]
//
//   --drop   fraction of broker messages lost (the set-up messages must get through anyway). Default 0.3
//   --cuts   how many times to cut the direct link and wait for it to come back. Default 5
//
// Both pages are on one machine: this proves the set-up logic and the channels, not that two phones behind two
// mobile networks can reach each other (that needs a relay server the game does not have yet).

const http = require('http');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = { drop: '0.3', cuts: '5' };
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };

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
  const { startBroker } = await import('./dev-broker.mjs');
  const broker = await startBroker(0, { drop: +opt.drop });
  const { srv, url } = await serve();
  // (both pages are on this machine: let them name their real local address instead of a .local name nobody answers for)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errs = [], notes = [];
  const open = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });     // separate contexts: nothing shared but the network
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_|Failed to load resource/.test(m.text())) errs.push(`${name}: ${m.text()}`); });
    await page.goto(`${url}/?brokers=ws://127.0.0.1:${broker.port}&noip&nodraw&gfx=2&lowres&menu=0`);
    await page.waitForFunction(() => window.__tyre && window.__tyre.state === 'title', null, { timeout: 90000 });
    return page;
  };
  const fail = (why) => { errs.push(why); };
  const report = (p) => p.evaluate(() => window.__tyre.mp.t.report());
  const A = await open('host'), B = await open('joiner');
  let out = {};
  try {
    await A.evaluate(() => window.__tyre.lobby.onHost());
    await A.waitForSelector('.tr-lobby-ip', { timeout: 20000 });
    const code = await A.evaluate(() => document.querySelector('.tr-lobby-ip').textContent.trim());
    const t0 = Date.now();
    await B.evaluate((c) => window.__tyre.lobby.onJoin(c), code);
    await Promise.all([A, B].map((p) => p.waitForFunction(() => window.__tyre.mp && window.__tyre.mp.phase === 'setup', null, { timeout: 60000 })));
    out.joinedMs = Date.now() - t0;
    const direct = (p, ms = 60000) => p.waitForFunction(() => { const r = window.__tyre.mp.t.report(); return r.mode === 'direct' && r.net.rtc.game === 'open' && r.net.rtc.state2 === 'open'; }, null, { timeout: ms }).then(() => true, () => false);
    const okA = await direct(A), okB = await direct(B);
    out.directMs = Date.now() - t0;
    out.first = { host: await report(A), joiner: await report(B) };
    if (!okA || !okB) fail('the direct link did not come up on both sides');

    // a round, taking turns, over the direct link
    await A.evaluate(() => window.__tyre.mp.setSite('trig', false, true));
    await B.waitForFunction(() => window.__tyre.mp.siteId === 'trig', null, { timeout: 20000 });
    const sel = { tyreId: 'car', sizeIndex: 1, rimId: 'none' };
    await B.evaluate((s) => window.__tyre.mp.setReady(s), sel);
    await A.evaluate((s) => window.__tyre.mp.setReady(s), sel);
    await A.waitForFunction(() => window.__tyre.state === 'aim', null, { timeout: 30000 });
    await B.waitForFunction(() => window.__tyre.watch === 'aim', null, { timeout: 30000 });
    // count position updates by the channel they arrive on
    await B.evaluate(() => {
      const t = window.__tyre.mp.t.active; window.__chan = { state: 0, game: 0 };
      const s0 = t.sdc.onmessage, g0 = t.dc.onmessage;
      t.sdc.onmessage = (ev) => { window.__chan.state++; s0(ev); };
      t.dc.onmessage = (ev) => { if (/"t":"s"/.test(ev.data)) window.__chan.game++; g0(ev); };
    });
    await B.waitForTimeout(800);
    await A.evaluate(() => window.__tyre.launch({ power: 0.92, aimYaw: 0, loft: 0.2 }));
    await B.waitForFunction(() => window.__tyre.watch === 'run', null, { timeout: 10000 }).catch(() => fail('the watcher never saw the throw'));
    await B.waitForTimeout(6000);
    const snap = await B.evaluate(() => window.__tyre.snapshot().mp);
    out.round = { positionsOnStateChannel: (await B.evaluate(() => window.__chan)).state, positionsOnGameChannel: (await B.evaluate(() => window.__chan)).game, playout: snap.playout, events: snap.events, mode: snap.mode };
    if (!(out.round.positionsOnStateChannel > 60)) fail('positions did not arrive on the channel that never waits');
    if (out.round.positionsOnGameChannel > 0) fail('positions arrived on the must-arrive channel');
    if (!(snap.events.played > 0)) fail('the watcher played none of the thrower\'s events');

    // cut the direct link, again and again: the game must carry on through the relay and the link must come back
    out.cuts = [];
    for (let i = 0; i < +opt.cuts; i++) {
      const before = (await report(A)).net.rtc.attempt;
      const tc = Date.now();
      await (i % 2 ? A : B).evaluate(() => window.__tyre.mp.t.active.pc.close());
      // the side that closed it hears nothing from the browser: its channels are simply dead. The other side notices.
      // while the link is down and the game is finding its way back to the relay, both sides say things that must
      // arrive: once each, in the order they were said
      for (let n = 0; n < 3; n++) {
        await A.evaluate((t) => window.__tyre.mp.sendChat(t), `host cut${i} say${n}`);
        await B.evaluate((t) => window.__tyre.mp.sendChat(t), `joiner cut${i} say${n}`);
        await A.waitForTimeout(250);
      }
      const relayed = await A.waitForFunction(() => window.__tyre.mp.t.report().mode === 'relay', null, { timeout: 30000 }).then(() => Date.now() - tc, () => -1);
      const back = (await direct(A, 60000)) && (await direct(B, 30000));
      const r = await report(A);
      out.cuts.push({ cutBy: i % 2 ? 'host' : 'joiner', noticedMs: relayed, backMs: back ? Date.now() - tc : -1, attempt: r.net.rtc.attempt, fails: r.net.rtc.fails });
      if (!back) { fail(`cut ${i + 1}: the direct link did not come back (${r.net.rtc.state}: ${r.net.rtc.reason})`); break; }
      if (r.net.rtc.attempt <= before) fail(`cut ${i + 1}: no new attempt was made`);
      const rB = await report(B);
      if (rB.mode !== 'direct') fail(`cut ${i + 1}: the joiner is not back on the direct link (${rB.mode})`);
      // what each side was told during the cut
      for (const [page, from, who] of [[B, 'host', 'joiner'], [A, 'joiner', 'host']]) {
        const want = [0, 1, 2].map((n) => `${from} cut${i} say${n}`);
        const got = await page.waitForFunction((w) => { const l = [...document.querySelectorAll('.tr-chat-line')].map((e) => e.textContent).filter((t) => t.includes(w[0].slice(0, -1))); return l.length >= 3 ? l : null; }, want, { timeout: 15000 }).then((h) => h.jsonValue(), () => null);
        const lines = got || await page.evaluate((w) => [...document.querySelectorAll('.tr-chat-line')].map((e) => e.textContent).filter((t) => t.includes(w[0].slice(0, -1))), want);
        const said = lines.map((t) => t.slice(t.indexOf(from)));
        out.cuts[out.cuts.length - 1][`${who}Heard`] = said.length;
        if (JSON.stringify(said) !== JSON.stringify(want)) fail(`cut ${i + 1}: the ${who} heard ${JSON.stringify(said)} instead of the three messages once each, in order`);
      }
    }
    out.stillPlaying = await A.evaluate(() => window.__tyre.mp.active) && await B.evaluate(() => window.__tyre.mp.active);
    if (!out.stillPlaying) fail('the game ended when the direct link was cut');
    out.last = { host: (await report(A)).net.rtc, joiner: (await report(B)).net.rtc };
  } catch (e) { fail(String(e && e.message || e)); }
  out.broker = broker.stats; out.brokerDrop = +opt.drop; out.errors = errs; out.notes = notes;
  await browser.close(); srv.close(); await broker.close();
  console.log(JSON.stringify(out, null, 1));
  process.exit(errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
