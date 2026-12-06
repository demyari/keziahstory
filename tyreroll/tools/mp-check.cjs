#!/usr/bin/env node
// Two real pages of the game play each other (taking turns) over a deliberately bad link, and the watched tyre is
// measured from the watcher's side against the thrower's real tyre.
//
//   node tools/mp-check.cjs [--link delay,jitter,loss%] [--root DIR] [--secs 12] [--shots DIR]
//
//   --link   what the link does to position updates: base delay ms, extra random delay ms, percent lost
//            (now and then one is 4x later: a burst). Default 80,60,5. Other messages arrive late but in order.
//   --mode   lan | direct | relay: which kind of link the game is told it is on (sets send rate and buffer). Default direct
//   --root   serve another copy of the game (for example the last release, unpacked with git archive) to compare
//   --stall  MS: 3 s into the roll, nothing that must arrive gets through for that long (then all of it, in order).
//            Taking turns everything travels that way, so this is the whole link going quiet.
//            (--stallshot FILE: a picture of the watcher's screen two seconds into it)
//   --hitch  MS: freeze the thrower's page for that long every other second (a slow phone)
//   --boost  the thrower uses a boost at 2 s; reports how far ahead of the watcher's picture the news came, and when it was acted on
//   --tyre ID --rim ID --size N --site ID --yaw RAD --power 0..1   what is thrown, from where (default a car tyre from the trig)
//   --turn2  after the first throw the watcher throws too (over what the first left broken) and the hills are compared again
//   --mayhem on the thrower's page: at 2 s the nearest thing that can burn is set alight, at 3 s the plane is brought
//            down, at 4 s the balloon is popped (through the game's own code, as if the tyre had done it). Reports
//            how far apart the two pages had the plane just before, and the hills are compared as usual
//   --warp   move the thrower's tyre 85 m in one step at 3 s (what a cave does), and report where the watcher's camera looked
//   --trace  FILE: one line per watcher frame (ms since the throw, frame ms, picture ms, speed, lurch m, off path m)
//   --raw    FILE: every frame both pages wrote down (wall-clock ms, x, y, z[, speed]), as JSON
//   --shots  save a picture of the watcher's screen every second (the pages then draw, at a few frames a second:
//            use it to look, not to measure)
//
// What the numbers mean
//   behind       how far in the past the watcher's picture is (ms)
//   off path     how far the drawn tyre is from where the real one went (m): typical and worst
//   lurch        the worst single-frame jump along its path beyond the tyre's own movement (m), and the level
//                99 frames in 100 stay under. Where the game itself moves the tyre (a cave), and where the
//                thrower's own page missed frames, is left out and counted.
//   stalls       times the picture stood still for 100 ms or more while the real tyre was moving
//   sounds       sounds the watcher's phone played during the run
//
// Headless Chromium draws in software, about two frames a second for two pages, so for measuring the pages run
// with ?nodraw: the whole game runs each frame but the picture is not drawn. These are real pages and real
// messages, not phones on a real network.

const http = require('http');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = { link: '80,60,5', secs: '12', mode: 'direct', hitch: '0', stall: '0', root: path.resolve(__dirname, '..'), shots: '', tyre: 'car', rim: 'none', size: '1', site: 'trig', yaw: '0', power: '0.92' };
for (let i = 0; i < args.length; i++) if (args[i] === '--json') opt.json = true; else if (args[i] === '--warp') opt.warp = true; else if (args[i] === '--boost') opt.boost = true; else if (args[i] === '--turn2') opt.turn2 = true; else if (args[i] === '--mayhem') opt.mayhem = true; else if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const ROOT = path.resolve(opt.root);
const LINK = opt.link.split(',').map(Number);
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

// runs in each page before the game: makes the link between the two tabs bad, the same way for any build
function badLink(delay, jitter, loss) {
  let seed = 4242, due = 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const real = BroadcastChannel.prototype.postMessage;
  window.__link = { sent: 0, lost: 0, bundles: 0, events: 0 };
  window.__stall = (ms) => { due = Math.max(due, performance.now() + ms); };
  BroadcastChannel.prototype.postMessage = function (m) {
    const post = () => { try { real.call(this, m); } catch (e) { /* closed */ } };
    if (!m || m.k !== 'msg') { post(); return; }
    if (m.d && m.d.t === 's') {
      window.__link.sent++;
      if (rand() < loss) { window.__link.lost++; return; }
      setTimeout(post, delay + rand() * jitter + (rand() < 0.03 ? jitter * 4 : 0));
    } else {
      if (m.d && m.d.t === 'sb') window.__link.bundles++; else if (m.d && m.d.t === 'ev') window.__link.events++;
      const now = performance.now();
      due = Math.max(due + 1, now + delay + rand() * jitter);
      setTimeout(post, due - now);
    }
  };
}

// runs in a page: write down one line per frame
function record(which) {
  const rows = [];
  window.__rows = rows;
  const wall = () => performance.timeOrigin + performance.now();
  const tick = () => {
    const t = window.__tyre;
    if (which === 'truth') {
      const b = t.body, w = t.wheel || b;      // (what is sent is the wheel as drawn; an older build only shows its body)
      if (b && t.state === 'run') rows.push([wall(), w.position.x, w.position.y, w.position.z, Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z), t.snapshot ? t.snapshot().run.t * 1000 : 0, b.stats.airborne ? 1 : 0]);
    } else {
      const g = t.ghost;
      if (g && g.has && t.watch === 'run') rows.push([wall(), g.position.x, g.position.y, g.position.z, g.po ? g.po.out.k : 0, g.po ? g.po.out.fl : 0, g.po && g.po.out.starved ? 1 : 0, t.rig && t.rig.lookSmooth ? t.rig.lookSmooth.distanceTo(g.position) : 0]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function analyse(truth, seen) {
  // for each frame the watcher drew, the place on the real path nearest to it, searching forward from the last one
  const out = { frames: 0, behind: [], off: [], lurch: 0, stalls: 0, back: 0, teleports: 0, hitches: 0, trace: [] };
  const t00 = truth.length ? truth[0][0] : 0;
  if (truth.length < 10 || seen.length < 10) return out;
  let i = 0, lastTau = NaN, lastW = NaN, still = 0, last = null, away = false;
  for (const g of seen) {
    let best = Infinity, bi = i, bu = 0;
    for (let j = Math.max(0, i - 3); j < Math.min(truth.length - 1, i + 400); j++) {
      const a = truth[j], b = truth[j + 1];
      const dx = b[1] - a[1], dy = b[2] - a[2], dz = b[3] - a[3];
      const len2 = dx * dx + dy * dy + dz * dz;
      let u = len2 > 1e-9 ? ((g[1] - a[1]) * dx + (g[2] - a[2]) * dy + (g[3] - a[3]) * dz) / len2 : 0;
      u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(g[1] - a[1] - dx * u, g[2] - a[2] - dy * u, g[3] - a[3] - dz * u);
      if (d < best - 1e-6) { best = d; bi = j; bu = u; }
    }
    i = bi;
    const a = truth[bi], b = truth[bi + 1];
    const tau = a[0] + (b[0] - a[0]) * bu, speed = a[4];
    // the game itself moves the tyre somewhere else now and then (into a cave and out of another): the frames either
    // side of that are not a fault of the link. Counted, not judged.
    let jump = false;
    for (let j = Math.max(0, bi - 4); j < Math.min(truth.length - 1, bi + 5); j++) if (Math.hypot(truth[j + 1][1] - truth[j][1], truth[j + 1][2] - truth[j][2], truth[j + 1][3] - truth[j][3]) > 5) jump = true;
    if (jump) { if (!out._inJump) out.teleports++; out._inJump = true; lastTau = NaN; last = null; still = 0; continue; }
    out._inJump = false;
    // likewise where the thrower's own page missed frames (this machine was busy): its tyre jumped on its own screen
    let hitch = false;
    for (let j = Math.max(0, bi - 4); j < Math.min(truth.length - 1, bi + 5); j++) if (truth[j + 1][0] - truth[j][0] > 40) hitch = true;
    if (hitch) { if (!out._inHitch) out.hitches++; out._inHitch = true; lastTau = NaN; last = null; still = 0; continue; }
    out._inHitch = false;
    if (speed < 3 || g[0] > truth[truth.length - 1][0]) { lastTau = NaN; last = null; still = 0; continue; }   // only while the real tyre is properly moving
    // The watcher is told "thrown" at once, but its picture runs a little behind: until the drawn tyre has left the
    // hand there is nothing to judge (it is rightly still while the real one is already away).
    if (!away) { if (tau - truth[0][0] < 5) continue; away = true; }
    out.frames++;
    out.behind.push(g[0] - tau); out.off.push(best);
    if (Number.isFinite(lastTau)) {
      const dW = g[0] - lastW, dTau = tau - lastTau;
      if (dTau < -5) out.back++;
      if (dTau < dW * 0.2) { still += dW; if (still >= 100 && still - dW < 100) out.stalls++; } else still = 0;
      // how much further (or less far) along its path the tyre was drawn to move than a steady picture would have
      const lurch = Math.abs(dTau - dW) / 1000 * speed;
      if (lurch > out.lurch) out.lurch = lurch;
      out.trace.push([Math.round(g[0] - t00), +dW.toFixed(1), +dTau.toFixed(1), +speed.toFixed(1), +lurch.toFixed(3), +best.toFixed(3)]);
    }
    lastTau = tau; lastW = g[0]; last = g;
  }
  return out;
}

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN; };
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length * 0.95)] : NaN; };

(async () => {
  const { chromium } = require('playwright');
  const { srv, url } = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.addInitScript(`(${badLink.toString()})(${LINK[0]}, ${LINK[1]}, ${LINK[2] / 100})`);
  const errs = [];
  const open = async (name) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(`${name}: ${m.text()}`); });
    await page.goto(`${url}/?mp=tab&mpmode=${opt.mode}&gfx=2&lowres${opt.shots ? '' : '&nodraw'}`);
    await page.waitForFunction(() => window.__tyre && window.__tyre.state === 'title', null, { timeout: 90000 });
    return page;
  };
  const A = await open('thrower'), B = await open('watcher');
  await A.evaluate(() => window.__tyre.lobby.onHost());
  await A.waitForFunction(() => window.__tyre.mp && window.__tyre.mp.phase === 'waiting');
  await B.evaluate(() => window.__tyre.lobby.onJoin('tab'));
  await Promise.all([A, B].map((p) => p.waitForFunction(() => window.__tyre.mp && window.__tyre.mp.phase === 'setup', null, { timeout: 20000 })));
  await A.evaluate((id) => window.__tyre.mp.setSite(id, false, true), opt.site);
  await B.waitForFunction((id) => window.__tyre.mp.siteId === id, opt.site);
  const sel = { tyreId: opt.tyre, sizeIndex: +opt.size, rimId: opt.rim };
  await B.evaluate((s) => window.__tyre.mp.setReady(s), sel);
  await A.evaluate((s) => window.__tyre.mp.setReady(s), sel);
  await A.waitForFunction(() => window.__tyre.state === 'aim', null, { timeout: 30000 });
  await B.waitForFunction(() => window.__tyre.watch === 'aim', null, { timeout: 30000 });
  await A.evaluate(`(${record.toString()})('truth')`);
  await B.evaluate(`(${record.toString()})('seen')`);
  const sounds0 = await B.evaluate(() => { const s = window.__tyre.sfx; return s && s.stats ? s.stats.played : null; });
  await B.waitForTimeout(1200);          // let the watcher's clock settle on the aim updates
  await A.evaluate((o) => window.__tyre.launch({ power: +o.power, aimYaw: +o.yaw, loft: 0.2 }), opt);
  const secs = +opt.secs;
  const mayhemLog = {}, stallLog = {};
  if (opt.shots) fs.mkdirSync(opt.shots, { recursive: true });
  const musicLog = [];
  const musicOf = (p) => p.evaluate(() => { const m = window.__tyre.music; if (!m) return null; const r = m.report(); return `${r.tune} ${r.layers}`; });
  for (let s = 1; s <= secs; s++) {
    await B.waitForTimeout(1000);
    // what each page's music is doing, once a second (the watcher's should follow the watched tyre, not its own)
    if (s === 1 || s === 3 || s === Math.min(6, secs)) musicLog.push({ s, thrower: await musicOf(A), watcher: await musicOf(B) });
    // --hitch MS: the thrower's page freezes for that long every other second (a slow phone, a notification)
    if (+opt.stall > 0 && s === 3) await A.evaluate((ms) => window.__stall(ms), +opt.stall);
    // what the watcher is told while the recording waits (2 s into the stall) and after it has carried on
    const pill = () => B.evaluate(() => { const e = document.querySelector('.tr-mp-pill'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { text: e.textContent, w: Math.round(r.width), h: Math.round(r.height), fits: e.scrollWidth <= e.clientWidth + 1 && r.left >= 0 && r.right <= innerWidth }; });
    if (+opt.stall >= 2500 && s === 5) { stallLog.during = await pill(); stallLog.speedShown = await B.evaluate(() => window.__tyre.ghost.speed); if (opt.stallshot) await B.screenshot({ path: opt.stallshot }); }
    if (+opt.stall > 0 && s === secs) stallLog.after = await pill();
    if (+opt.hitch > 0 && s % 2 === 0) await A.evaluate((ms) => { const t = performance.now(); while (performance.now() - t < ms); }, +opt.hitch);
    // --boost: at 2 s the thrower uses a boost; the watcher writes down when the news came and when it acted on it
    if (opt.boost && s === 1) await B.evaluate(() => {
      const q = window.__tyre.ghost.events, log = window.__timed = [], push = q.push, play = q.play;
      q.push = function (m) { if (m && (m.e === 'h' || m.e === 'x')) log.push({ e: m.e, id: m.id, cameAheadOfPictureMs: Math.round(m.k - window.__tyre.ghost.po.out.k) }); return push.call(this, m); };
      q.play = function (k, late, fn) { return play.call(this, k, late, (ev, lateMs) => { if (ev.e === 'h' || ev.e === 'x') log.push({ e: ev.e, id: ev.id, actedAfterItsMomentMs: Math.round(lateMs) }); fn(ev, lateMs); }); };
    });
    if (opt.boost && s === 2) await A.evaluate(() => { const t = window.__tyre; t.wallet.earn(50); t.wallet.buy && t.wallet.buy('hop'); window.__boosted = t.useBoost('hop'); });
    // --warp: at 3 s the thrower's tyre is moved 85 m in one step, the way a cave does it
    if (opt.warp && s === 3) await A.evaluate(() => { const t = window.__tyre, b = t.body; if (!b) return; const x = b.position.x + 60, z = b.position.z - 60; b.warp(x, t.terrain.heightAt(x, z) + 1, z, 0, -1, 12); t.mayhem.warped = true; });
    if (opt.mayhem && s === 2) mayhemLog.fire = await A.evaluate(() => {
      const t = window.__tyre, P = t.props, b = t.body; if (!b) return null;
      let best = null, bd = 1e9;
      for (const it of P.fire.items) { if (it.lit || it.burnt || it.gone) continue; const d = Math.hypot(it.x - b.position.x, it.z - b.position.z); if (d < bd) { bd = d; best = it; } }
      return best ? { n: best.n, name: best.name, metresFromTyre: Math.round(bd), lit: P.fire.ignite(best, true) } : null;
    });
    if (opt.mayhem && s === 3) {
      const frac = (p) => p.evaluate(() => { const pl = window.__tyre.props.extras.plane; return pl ? { state: pl.state, s: pl.s, len: pl.len } : null; });
      const a = await frac(A), b = await frac(B);
      if (a && b) { let d = Math.abs(a.s - b.s); d = Math.min(d, a.len - d); mayhemLog.planeApartM = Math.round(d); mayhemLog.planeBefore = [a.state, b.state]; }
      mayhemLog.plane = await A.evaluate(() => { const E = window.__tyre.props.extras, pl = E.plane; if (!pl || pl.state !== 'fly') return null; E._planeDown(pl, 1, 0); return pl.state; });
    }
    if (opt.mayhem && s === 4) mayhemLog.balloon = await A.evaluate(() => { const E = window.__tyre.props.extras, b = E.balloon; if (!b || b.state !== 'tied') return null; E._balloonPop(b); return b.state; });
    if (opt.shots) await B.screenshot({ path: path.join(opt.shots, `watcher-${String(s).padStart(2, '0')}.png`) });
  }
  const truth = await A.evaluate(() => window.__rows);
  const seen = await B.evaluate(() => window.__rows);
  const link = await A.evaluate(() => window.__link);
  const timed = opt.boost ? { used: await A.evaluate(() => window.__boosted), log: await B.evaluate(() => window.__timed) } : undefined;
  const snapB = await B.evaluate(() => { const t = window.__tyre; return { snap: t.snapshot ? t.snapshot() : null, played: t.sfx && t.sfx.stats ? t.sfx.stats.played : null, audio: t.sfx && t.sfx.ctx ? t.sfx.ctx.state : null }; });
  const three = await A.evaluate(() => (window.__tyre.snapshot ? window.__tyre.snapshot().three : null));
  // what is broken on each page's hill (builds that can say)
  const hillOf = (p) => p.evaluate(() => (window.__tyre.hill ? window.__tyre.hill() : null));
  const compare = (a, b) => {
    if (!a || !b) return null;
    const n = (h) => Object.fromEntries(Object.entries(h.broken).map(([k, v]) => [k, v.length]).filter((e) => e[1]));
    const diff = {};
    for (const k of Object.keys(a.broken)) { const x = a.broken[k].filter((v) => !b.broken[k].includes(v)), y = b.broken[k].filter((v) => !a.broken[k].includes(v)); if (x.length || y.length) diff[k] = { onlyThrower: x, onlyWatcher: y }; }
    return { same: !Object.keys(diff).length, colliders: [a.colliders, b.colliders], thrower: n(a), watcher: n(b), diff };
  };
  // The watcher's picture is behind the thrower's, so what broke in the last moment has not happened there yet:
  // look now, then keep looking (up to 8 s) until the two hills agree. `caughtUpMs` is how long that took.
  const settle = async (T, W) => {
    const first = compare(await hillOf(T), await hillOf(W));
    if (!first) return null;
    let last = first, waited = 0;
    const t0 = Date.now();
    while (!last.same && Date.now() - t0 < 8000) { await T.waitForTimeout(250); last = compare(await hillOf(T), await hillOf(W)); waited = Date.now() - t0; }
    return { ...last, sameAtFirstLook: first.same, caughtUpMs: last.same ? waited : null };
  };
  const hill = await settle(A, B);
  // taking turns the watcher's picture is a recording: its turn comes when the recording has got to the end
  let handover = null;
  if (snapB.snap && snapB.snap.mp && snapB.snap.mp.playout && snapB.snap.mp.playout.recording) {
    const t0 = Date.now();
    await A.waitForFunction(() => window.__tyre.state !== 'run', null, { timeout: 120000 }).catch(() => {});
    const stoppedAt = Date.now();
    await B.waitForFunction(() => window.__tyre.state === 'aim', null, { timeout: 60000 }).catch(() => {});
    handover = await B.evaluate(() => { const t = window.__tyre, s = t.snapshot().mp; return { state: t.state, gate: s.gate, eventsWaiting: s.eventsWaiting, events: { ...s.events }, playout: s.playout }; });
    handover.throwerRolledOnMs = stoppedAt - t0; handover.watcherTurnCameAfterMs = Date.now() - stoppedAt;
  }
  // --turn2: now the other player throws over the wreckage and the first watches
  let hill2 = null, turn2 = null;
  if (opt.turn2) {
    await A.waitForFunction(() => window.__tyre.watch === 'aim', null, { timeout: 60000 }).catch(() => {});
    await B.waitForFunction(() => window.__tyre.state === 'aim', null, { timeout: 60000 }).catch(() => {});
    const before = await hillOf(B);
    await B.waitForTimeout(1200);
    await B.evaluate((o) => window.__tyre.launch({ power: +o.power, aimYaw: +o.yaw + 0.1, loft: 0.2 }), opt);
    await B.waitForTimeout(secs * 1000);
    hill2 = await settle(B, A);
    const hb = await hillOf(B);
    const cnt = (h) => (h ? Object.values(h.broken).reduce((n, a) => n + a.length, 0) : null);
    turn2 = { brokenBefore: cnt(before), brokenAfter: cnt(hb), sync: await A.evaluate(() => { const s = window.__tyre.snapshot(); return s.mp ? s.mp.props : null; }) };
  }
  await browser.close(); srv.close();

  if (opt.raw) fs.writeFileSync(opt.raw, JSON.stringify({ truth, seen }));
  const r = analyse(truth, seen);
  // after the game moved the tyre somewhere else in one step: how far from it the watcher's camera was still looking
  let camOff = null;
  for (let i = 1; i < seen.length; i++) {
    if (Math.hypot(seen[i][1] - seen[i - 1][1], seen[i][2] - seen[i - 1][2], seen[i][3] - seen[i - 1][3]) < 20) continue;
    for (let j = i; j < Math.min(seen.length, i + 6); j++) camOff = Math.max(camOff || 0, seen[j][7] || 0);
  }
  const fps = (rows) => (rows.length > 1 ? (rows.length - 1) / ((rows[rows.length - 1][0] - rows[0][0]) / 1000) : 0);
  const res = {
    build: ROOT, mode: opt.mode, link: { delayMs: LINK[0], jitterMs: LINK[1], lossPct: LINK[2], sent: link.sent, lost: link.lost, bundles: link.bundles, events: link.events, stallMs: +opt.stall || undefined },
    throwerFrames: truth.length, throwerFps: +fps(truth).toFixed(1), watcherFrames: seen.length, watcherFps: +fps(seen).toFixed(1),
    measuredFrames: r.frames,
    behindMs: Math.round(med(r.behind)), offPathTypicalM: +med(r.off).toFixed(3), offPath95M: +p95(r.off).toFixed(3), offPathWorstM: +Math.max(0, ...r.off).toFixed(3),
    worstLurchM: +r.lurch.toFixed(3), lurch99M: +pct(r.trace.map((x) => x[4]), 0.99).toFixed(3), stalls: r.stalls, wentBackwards: r.back, teleportsInRun: r.teleports, cameraOffAfterJumpM: camOff == null ? null : +camOff.toFixed(1), throwerHitches: r.hitches,
    watcherSoundsPlayed: snapB.played === null || sounds0 === null ? null : snapB.played - sounds0, watcherAudio: snapB.audio,
    music: musicLog, watcherMusic: snapB.snap ? snapB.snap.music : undefined,
    playout: snapB.snap && snapB.snap.mp ? snapB.snap.mp.playout : null, events: snapB.snap && snapB.snap.mp ? snapB.snap.mp.events : null,
    mayhem: opt.mayhem ? mayhemLog : undefined,
    handover, stall: +opt.stall > 0 ? stallLog : undefined, hill, propSync: snapB.snap && snapB.snap.mp ? snapB.snap.mp.props : undefined, hill2, turn2,
    timed, three, errors: errs,
  };
  if (opt.trace) fs.writeFileSync(opt.trace, r.trace.map((x) => x.join('\t')).join('\n'));
  console.log(opt.json ? JSON.stringify(res) : JSON.stringify(res, null, 1));
  process.exit(errs.length || r.frames < 20 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
