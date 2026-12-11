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
//   --ramp N the thrower makes the launch ramp steeper or shallower (0..4) before throwing: the watcher's copy of the
//            shared ramp must be built the same (res.ramp: both phones' level and platform height, and the verdict)
//   --turn2  after the first throw the watcher throws too (over what the first left broken) and the hills are compared again
//   --again  (with --turn2) then two more rounds, to check the round changing hands: in round 2 the host throws
//            second over a link that goes quiet for 3 s, so the other phone is still watching its recording when the
//            host has the scores and presses "Again!"; round 3 must then be a whole, ordinary round on both phones
//   --mayhem on the thrower's page: at 2 s the nearest thing that can burn is set alight, at 3 s the plane is brought
//            down, at 4 s the balloon is popped (through the game's own code, as if the tyre had done it). Reports
//            how far apart the two pages had the plane just before, and the hills are compared as usual
//   --puff   at 2 s the thrower's run is called over as out of puff while the tyre is still rolling (1.25): the
//            watcher must be told the same, in words (res.ends: the run-end toasts each page showed, and the verdict)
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
// Taking turns the tool ends with a verdict and exits 1 if the recording misbehaved: an event left unplayed or dropped,
// an update lost, the picture skipping or going backwards, the turn given before the recording got to the end, the two
// hills different, nothing said during a long stall, or (--again) a round that did not hand over cleanly.
//
// Headless Chromium draws in software, about two frames a second for two pages, so for measuring the pages run
// with ?nodraw: the whole game runs each frame but the picture is not drawn. These are real pages and real
// messages, not phones on a real network.

const http = require('http');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = { link: '80,60,5', secs: '12', mode: 'direct', hitch: '0', stall: '0', root: path.resolve(__dirname, '..'), shots: '', tyre: 'car', rim: 'none', size: '1', site: 'trig', yaw: '0', power: '0.92' };
for (let i = 0; i < args.length; i++) if (args[i] === '--json') opt.json = true; else if (args[i] === '--warp') opt.warp = true; else if (args[i] === '--puff') opt.puff = true; else if (args[i] === '--boost') opt.boost = true; else if (args[i] === '--turn2') opt.turn2 = true; else if (args[i] === '--again') { opt.again = true; opt.turn2 = true; } else if (args[i] === '--mayhem') opt.mayhem = true; else if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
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
  window.__link = { sent: 0, lost: 0, bundles: 0, events: 0, states: 0, mustArrive: 0 };
  window.__stall = (ms) => { due = Math.max(due, performance.now() + ms); };
  BroadcastChannel.prototype.postMessage = function (m) {
    const post = () => { try { real.call(this, m); } catch (e) { /* closed */ } };
    if (!m || m.k !== 'msg') { post(); return; }
    if (m.d && m.d.t === 's') {
      window.__link.sent++;
      if (rand() < loss) { window.__link.lost++; return; }
      setTimeout(post, delay + rand() * jitter + (rand() < 0.03 ? jitter * 4 : 0));
    } else {
      // (mustArrive: every message on the path that re-sends; through the relay each one is a publish to every broker)
      if (m.d && m.d.t !== 'p') window.__link.mustArrive++;
      if (m.d && m.d.t === 'sb') { window.__link.bundles++; window.__link.states += Array.isArray(m.d.b) ? m.d.b.length : 0; window.__link.events += Array.isArray(m.d.e) ? m.d.e.length : 0; } else if (m.d && m.d.t === 'ev') window.__link.events++;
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
    await page.goto(`${url}/?mp=tab&mpmode=${opt.mode}&gfx=2&lowres&menu=0${opt.shots ? '' : '&nodraw'}`);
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
  let rampRes = null;
  if (opt.ramp != null) await A.evaluate((n) => window.__tyre.setRampLevel(+n, false), opt.ramp);
  await B.waitForTimeout(1200);          // let the watcher's clock settle on the aim updates
  if (opt.ramp != null) {
    const rampOf = (p) => p.evaluate(() => { const T = window.__tyre, r = T.rampSet && T.rampSet.ramps[0]; return { level: T.stands[0] ? T.stands[0].level : null, top: r ? Math.round(r.yTop * 100) / 100 : null }; });
    rampRes = { asked: +opt.ramp, thrower: await rampOf(A), watcher: await rampOf(B) };
  }
  // every toast each page shows from the throw on (what a run that is called over says: END_SAY)
  const toasts = (p) => p.evaluate(() => { const e = document.querySelector('.tr-toast'), log = window.__toasts = [], t0 = performance.now(); if (!e) return; new MutationObserver(() => { const t = e.textContent.trim(); if (t && log[log.length - 1]?.text !== t) log.push({ text: t, ms: Math.round(performance.now() - t0) }); }).observe(e, { childList: true, characterData: true, subtree: true }); });
  await toasts(A); await toasts(B);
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
    // (once: the override removes itself, so later throws (--turn2, --again) end by the game's own rule)
    if (opt.puff && s === 2) await A.evaluate(() => { const e = window.__tyre.runEnd; e.step = () => { delete e.step; return 'slow'; }; });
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
  // what each page said when the run was called over still rolling (out of puff, adrift, time's up), to the first turn's end
  const SAY = /^(Out of puff|Adrift|Time's up)$/;
  const endsOf = async (p) => ((await p.evaluate(() => window.__toasts || [])) || []).filter((t) => SAY.test(t.text));
  const ends = { thrower: await endsOf(A), watcher: await endsOf(B) };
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
  // --again: the round changes hands while one phone is still watching (A is the host, B the other phone)
  let rounds = null;
  if (opt.again) {
    rounds = {};
    const T = (p, f, ms = 60000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
    const stop = (p) => p.evaluate(() => { if (window.__tyre.state === 'run') window.__tyre.finishRun(); });
    const sent = (p) => p.evaluate(() => ({ ...window.__link }));
    // one line per change of (state, watch, round, phase) on each page
    const watchLog = (p) => p.evaluate(() => {
      const log = window.__changes = []; let was = '';
      const tick = () => { const t = window.__tyre, m = t.mp; const now = [t.state, t.watch || '-', m ? m.round : 0, m ? m.phase : '-'].join(' '); if (now !== was) { was = now; log.push([Math.round(performance.now()), now]); } requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await watchLog(A); await watchLog(B);
    // round 1 ends: B threw second, so B has the scores at once and A when its recording has played out
    await stop(B);
    rounds.round1Scores = [await T(A, () => window.__tyre.state === 'result'), await T(B, () => window.__tyre.state === 'result')];
    rounds.againAfterRound1WentAtOnce = await A.evaluate(() => window.__tyre.mp.next('again'));
    // round 2: B first, then A (the host) second, over a link that goes quiet for 3 s
    rounds.round2Started = (await T(B, () => window.__tyre.state === 'aim' && window.__tyre.mp.round === 2)) && (await T(A, () => window.__tyre.watch === 'aim'));
    await B.waitForTimeout(1000);
    await B.evaluate((o) => window.__tyre.launch({ power: +o.power, aimYaw: +o.yaw - 0.1, loft: 0.2 }), opt);
    await B.waitForTimeout(4000); await stop(B);
    rounds.hostTurnCame = await T(A, () => window.__tyre.state === 'aim');
    await A.waitForTimeout(800);
    await A.evaluate((o) => window.__tyre.launch({ power: +o.power, aimYaw: +o.yaw + 0.2, loft: 0.2 }), opt);
    await A.waitForTimeout(2000);
    await A.evaluate(() => window.__stall(3000));
    await A.waitForTimeout(4500);
    // the host's tyre stops: it has the scores at once and presses "Again!" straight away
    const pressed = await A.evaluate(() => {
      const t = window.__tyre; if (t.state === 'run') t.finishRun();
      // (pressed the way the player does it: the card's own button)
      const again = [...document.querySelectorAll('.tr-res-again')].find((b) => b.offsetParent !== null);
      if (again) again.click();
      const note = document.querySelector('.tr-res-note'), box = note && note.getBoundingClientRect();
      return { at: Math.round(performance.timeOrigin + performance.now()), hostState: t.state, pressed: !!again, wentAtOnce: t.mp.round !== 2 || t.mp.phase !== 'results',
        told: note ? note.textContent : null, toldFits: !!box && box.width > 0 && box.left >= 0 && box.right <= innerWidth && note.scrollWidth <= note.clientWidth + 1,
        buttonsLeft: [...document.querySelectorAll('.tr-result .tr-btn, .tr-res-full')].filter((b) => b.offsetParent !== null).map((b) => b.textContent), round: t.mp.round };
    });
    rounds.hostPressedAgain = pressed;
    rounds.otherPhoneThen = await B.evaluate(() => { const t = window.__tyre; return { state: t.state, watch: t.watch, round: t.mp.round, phase: t.mp.phase, gateHolding: t.snapshot().mp.gate.holding, recordingBehindMs: t.snapshot().mp.playout.behindMs }; });
    if (opt.againshot) { await A.waitForTimeout(700); await A.screenshot({ path: opt.againshot }); }
    rounds.round3Started = await T(A, () => window.__tyre.mp.round === 3 && window.__tyre.state === 'aim', 45000);
    rounds.hostWaitedMs = await A.evaluate((at) => Math.round(performance.timeOrigin + performance.now()) - at, pressed.at);
    rounds.otherPhoneWatching = await T(B, () => window.__tyre.mp.round === 3 && window.__tyre.watch === 'aim', 20000);
    // round 3: the host throws first, as soon as it can
    const sent0 = await sent(A);
    await A.waitForTimeout(600);
    await A.evaluate((o) => window.__tyre.launch({ power: +o.power, aimYaw: +o.yaw - 0.2, loft: 0.2 }), opt);
    await A.waitForTimeout(1500);
    rounds.duringRound3 = await B.evaluate(() => { const t = window.__tyre; return { watch: t.watch, hillToldByTheirPhone: t.hill().puppet, ghostHas: t.ghost.has }; });
    await A.waitForTimeout(4500); await stop(A);
    rounds.otherPhoneTurnCame = await T(B, () => window.__tyre.state === 'aim' && window.__tyre.mp.round === 3, 45000);
    const sent1 = await sent(A);
    rounds.round3 = await B.evaluate(() => { const s = window.__tyre.snapshot().mp; return { gate: s.gate, playout: s.playout, events: { ...s.events }, eventsWaiting: s.eventsWaiting, stale: s.stale }; });
    rounds.round3.statesSent = sent1.states - sent0.states;
    rounds.hill3 = await settle(A, B);
    rounds.hostChanges = await A.evaluate(() => window.__changes.map((c) => c[1]));
    rounds.otherChanges = await B.evaluate(() => window.__changes.map((c) => c[1]));
    // how long each round's score card was on the other phone's screen before something else took its place
    rounds.otherCardUpMs = await B.evaluate(() => {
      const c = window.__changes, out = [];
      for (let i = 0; i < c.length; i++) {
        if (!/^result /.test(c[i][1]) || (i > 0 && /^result /.test(c[i - 1][1]))) continue;
        let j = i + 1; while (j < c.length && /^result /.test(c[j][1])) j++;
        if (j < c.length) out.push(c[j][0] - c[i][0]);
      }
      return out;
    });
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
    mustArrivePerSecond: +(link.mustArrive / Math.max(1, secs + 1.2)).toFixed(1), statesInBundles: link.states,
    throwerFrames: truth.length, throwerFps: +fps(truth).toFixed(1), watcherFrames: seen.length, watcherFps: +fps(seen).toFixed(1),
    measuredFrames: r.frames,
    behindMs: Math.round(med(r.behind)), offPathTypicalM: +med(r.off).toFixed(3), offPath95M: +p95(r.off).toFixed(3), offPathWorstM: +Math.max(0, ...r.off).toFixed(3),
    worstLurchM: +r.lurch.toFixed(3), lurch99M: +pct(r.trace.map((x) => x[4]), 0.99).toFixed(3), stalls: r.stalls, wentBackwards: r.back, teleportsInRun: r.teleports, cameraOffAfterJumpM: camOff == null ? null : +camOff.toFixed(1), throwerHitches: r.hitches,
    watcherSoundsPlayed: snapB.played === null || sounds0 === null ? null : snapB.played - sounds0, watcherAudio: snapB.audio,
    music: musicLog, watcherMusic: snapB.snap ? snapB.snap.music : undefined,
    playout: snapB.snap && snapB.snap.mp ? snapB.snap.mp.playout : null, events: snapB.snap && snapB.snap.mp ? snapB.snap.mp.events : null,
    mayhem: opt.mayhem ? mayhemLog : undefined,
    handover, stall: +opt.stall > 0 ? stallLog : undefined, hill, propSync: snapB.snap && snapB.snap.mp ? snapB.snap.mp.props : undefined, hill2, turn2, rounds,
    ends, timed, three, errors: errs,
  };
  if (opt.trace) fs.writeFileSync(opt.trace, r.trace.map((x) => x.join('\t')).join('\n'));
  // ---- the verdict (taking turns: the picture is a recording, and a recording has rules it can be held to)
  const failed = [];
  if (errs.length) failed.push(`${errs.length} page errors`);
  if (r.frames < 20) failed.push('too few frames measured');
  if (rampRes) res.ramp = rampRes;
  if (opt.puff && !ends.thrower.some((t) => t.text === 'Out of puff')) failed.push(`--puff: the thrower never said "Out of puff" (${JSON.stringify(ends.thrower)})`);
  for (const t of ends.thrower) if (!ends.watcher.some((w) => w.text === t.text)) failed.push(`the thrower said "${t.text}" and the watcher was not told (${JSON.stringify(ends.watcher)})`);
  if (ends.watcher.length > ends.thrower.length) failed.push(`the watcher was told more than the thrower said (${JSON.stringify(ends)})`);
  if (res.ramp && (res.ramp.thrower.level !== res.ramp.asked || res.ramp.watcher.level !== res.ramp.asked || res.ramp.thrower.top !== res.ramp.watcher.top)) failed.push(`the watcher's launch ramp is not the thrower's (${JSON.stringify(res.ramp)})`);
  const po = res.playout;
  if (po && po.recording) {
    const ev = handover ? handover.events : res.events, pf = handover ? handover.playout : po;
    if (pf.lost) failed.push(`${pf.lost} updates lost from the recording`);
    if (pf.snaps || pf.skippedMs) failed.push(`the recording skipped (${pf.snaps} jumps, ${pf.skippedMs} ms passed over)`);
    if (r.back) failed.push(`the picture went backwards ${r.back} times`);
    if (ev && (ev.dropped || ev.lost || ev.refused)) failed.push(`events not played: dropped ${ev.dropped}, lost ${ev.lost}, refused ${ev.refused}`);
    if (!handover) failed.push('the watcher\'s turn was not looked at');
    else {
      if (handover.state !== 'aim') failed.push(`the watcher's turn never came (state ${handover.state})`);
      if (handover.eventsWaiting) failed.push(`${handover.eventsWaiting} events still waiting when the turn came`);
      if (handover.gate && handover.gate.gaveUp) failed.push('the turn was given before the recording got to the end (the gate gave up)');
      if (handover.gate && !handover.gate.held) failed.push('the news that their tyre had stopped did not wait for the recording');
    }
    if (hill && !hill.same) failed.push('the two hills differ after the first go');
    if (hill2 && !hill2.same) failed.push('the two hills differ after the second go');
    if (+opt.stall >= 2500) {
      if (!po.holds && !(handover && handover.playout.holds)) failed.push('a long stall, and the recording never waited');
      if (!stallLog.during || !/waiting for their phone/.test(stallLog.during.text)) failed.push(`during the stall the watcher was told: ${stallLog.during ? stallLog.during.text : 'nothing'}`);
      else if (!stallLog.during.fits) failed.push('the waiting notice does not fit its pill');
      if (stallLog.after && /waiting for their phone/.test(stallLog.after.text)) failed.push('the waiting notice was still up after the link came back');
    }
    if (rounds) {
      const R = rounds, order = R.otherChanges || [];
      const need = (ok, what) => { if (!ok) failed.push(`rounds: ${what}`); };
      need(R.round1Scores && R.round1Scores[0] && R.round1Scores[1], 'round 1 did not get to the scores on both phones');
      need(R.otherCardUpMs && R.otherCardUpMs.length >= 2 && R.otherCardUpMs.every((ms) => ms >= 2400), `the other phone's score card was whisked away (it was up for ${JSON.stringify(R.otherCardUpMs)} ms; 2500 is the least)`);
      need(R.round2Started && R.hostTurnCame, 'round 2 did not get going');
      // (the other phone's recording, a few seconds, then its card's 2.5 s: far short of the 35 s the host waits at most.
      // Waiting that long means the other phone never said it had shown the scores)
      need(R.hostWaitedMs > 0 && R.hostWaitedMs < 20000, `the host's choice waited ${R.hostWaitedMs} ms for the other phone (the 35 s fallback, or a card countdown far too long)`);
      need(R.hostPressedAgain && R.hostPressedAgain.hostState === 'result', 'the host did not have the scores when its own tyre stopped in round 2');
      // (the point of the test: the other phone was still watching when the host pressed)
      if (R.otherPhoneThen && R.otherPhoneThen.state !== 'result') {
        need(R.hostPressedAgain.wentAtOnce === false, 'the host started the next round while the other phone was still watching');
        need(R.hostPressedAgain.pressed, 'no "Again!" button was there to press');
        need(R.hostPressedAgain.told && /Waiting for the other phone/.test(R.hostPressedAgain.told) && R.hostPressedAgain.toldFits, `the host was not told it was waiting (the card says: ${R.hostPressedAgain.told}, fits: ${R.hostPressedAgain.toldFits})`);
      } else failed.push('rounds: the other phone already had the scores when the host pressed (the stall did not make it late: nothing was tested)');
      need(R.round3Started && R.otherPhoneWatching, 'round 3 did not start on both phones');
      const iScores = order.findIndex((c) => /^result \S+ 2 /.test(c)), i3 = order.findIndex((c) => / 3 /.test(c));
      need(iScores >= 0 && i3 > iScores, `the other phone did not show round 2's scores before round 3 (${order.join(' | ')})`);
      need(R.duringRound3 && R.duringRound3.watch === 'run' && R.duringRound3.hillToldByTheirPhone && R.duringRound3.ghostHas, `in round 3 the other phone was not following the host's tyre (${JSON.stringify(R.duringRound3)})`);
      need(R.otherPhoneTurnCame, 'in round 3 the other phone\'s turn never came');
      if (R.round3) {
        const p3 = R.round3.playout, g3 = R.round3.gate;
        need(!p3.lost && !p3.snaps && !p3.skippedMs, 'round 3\'s recording lost or skipped something');
        need(p3.received + p3.duplicate + p3.late >= R.round3.statesSent - 12, `round 3's recording got ${p3.received} of the ${R.round3.statesSent} updates the host sent`);
        need(!g3.gaveUp, 'round 3: the gate gave up');
        need(!R.round3.events.dropped && !R.round3.events.lost, 'round 3: events not played');
      }
      need(R.hill3 && R.hill3.same, 'the two hills differ after round 3');
    }
  }
  res.verdict = failed.length ? { ok: false, failed } : { ok: true };
  console.log(opt.json ? JSON.stringify(res) : JSON.stringify(res, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
