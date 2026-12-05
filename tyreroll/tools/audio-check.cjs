#!/usr/bin/env node
// Measure the game's sounds without a speaker: render each one offline in Chromium and report how loud it is,
// and how loud the part a phone speaker can play is (everything under 200 Hz filtered away).
//
//   node tools/audio-check.cjs                 the sound module as it is now
//   node tools/audio-check.cjs --against REF   also the module at a git revision (e.g. HEAD~1), side by side
//   node tools/audio-check.cjs --bank          the sounds as rendered into memory: how many, how big, how long it took
//                                              here, whether each starts and ends at rest, whether it is as loud played
//                                              from memory as played as a recipe, and what asking for a sound costs
//                                              the main thread (add --against REF to compare that cost)
//
// Numbers are dB relative to full scale. "speaker" is the level after a steep 200 Hz high-pass: a stand-in for a
// small speaker, not a measurement of any phone. Whether it sounds right is for ears on the device.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const against = args.includes('--against') ? args[args.indexOf('--against') + 1] : null;

const SOUNDS = [
  ['thud', (s) => s.thud(0.8)], ['twang', (s) => s.twang(0.8)], ['crack', (s) => s.crack(0.8)], ['clang', (s) => s.clang(0.8)],
  ['splash', (s) => s.splash(0.8)], ['whoosh', (s) => s.whoosh(0.8)], ['baa', (s) => s.baa()], ['moo', (s) => s.moo()], ['ding', (s) => s.ding(1)],
  ...['boom', 'bong', 'tank', 'thump', 'rubber', 'drum', 'cave', 'plane', 'glass', 'wood', 'tin', 'boing', 'splat', 'bark'].map((n) => ['play:' + n, new Function('s', `s.play(${JSON.stringify(n)}, 0.8)`)]),
  ['rolling 10 m/s grass', (s) => s.rolling(10, 'pasture', false, 0.33)],
  ['rolling 25 m/s gravel', (s) => s.rolling(25, 'gravelRoad', false, 0.33)],
  ['wind 20 m/s', (s) => s.wind(20)],
];

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      if (req.url === '/blank.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>audio</title>'); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); res.end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// runs in the page
async function measure(modulePath, soundSrc) {
  const mod = await import(modulePath);
  const out = {};
  for (const [name, src] of soundSrc) {
    const fn = new Function('return ' + src)();
    const rate = 48000, secs = 2.5;
    const off = new OfflineAudioContext(1, rate * secs, rate);
    // older versions of the module only play into a context they made themselves and that says it is running
    const face = new Proxy(off, { get(t, k) { if (k === 'state') return 'running'; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
    const Real = window.AudioContext;
    window.AudioContext = function () { return face; };
    let sfx;
    try { sfx = new mod.Sfx({ context: off }); if (sfx.ctx !== off && sfx.ctx !== face) sfx = new mod.Sfx(); } finally { window.AudioContext = Real; }
    sfx._lastShot = new Proxy({}, { get: () => -100, set: () => true });   // the repeat limiter is not what is being measured
    fn(sfx);
    const buf = await off.startRendering();
    // the part a small speaker can play
    const off2 = new OfflineAudioContext(1, rate * secs, rate);
    const src2 = off2.createBufferSource(); src2.buffer = buf;
    let node = src2;
    for (let i = 0; i < 2; i++) { const f = off2.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 200; f.Q.value = i ? 1.31 : 0.54; node.connect(f); node = f; }
    node.connect(off2.destination); src2.start();
    const hi = await off2.startRendering();
    const level = (b) => {
      const d = b.getChannelData(0); let peak = 0, loud = 0;
      const win = Math.floor(rate * 0.05);                // loudest 50 ms stretch, so short and long sounds compare
      let acc = 0;
      for (let i = 0; i < d.length; i++) {
        const v = d[i]; if (Math.abs(v) > peak) peak = Math.abs(v);
        acc += v * v; if (i >= win) acc -= d[i - win] * d[i - win];
        if (i >= win - 1 && acc / win > loud) loud = acc / win;
      }
      const db = (x) => (x > 1e-9 ? +(20 * Math.log10(x)).toFixed(1) : -99);
      return { peak: db(peak), loud: db(Math.sqrt(loud)) };
    };
    out[name] = { all: level(buf), speaker: level(hi), stats: sfx.stats ? { errors: sfx.stats.errors, lastError: sfx.stats.lastError } : null };
  }
  return out;
}

// runs in the page: the rendered sounds
async function bankCheck(modulePath, refPath) {
  const mod = await import(modulePath);
  const live = new mod.Sfx();
  const t0 = performance.now();
  await live.warm('core');
  const core = { ...live.report().bank, wall: Math.round(performance.now() - t0) };
  const t1 = performance.now();
  await live.warm('all');
  const all = { ...live.report().bank, wall: Math.round(performance.now() - t0), extraWall: Math.round(performance.now() - t1) };
  const rate = live.ctx.sampleRate;
  const db = (x) => (x > 1e-9 ? +(20 * Math.log10(x)).toFixed(1) : -99);
  const loudest = (d) => {
    const win = Math.floor(rate * 0.05); let acc = 0, loud = 0, peak = 0;
    for (let i = 0; i < d.length; i++) { const v = d[i]; if (Math.abs(v) > peak) peak = Math.abs(v); acc += v * v; if (i >= win) acc -= d[i - win] * d[i - win]; if (i >= win - 1 && acc / win > loud) loud = acc / win; }
    return { peak, loud: Math.sqrt(loud) };
  };
  const rows = [];
  for (const name of Object.keys(mod.RECIPES)) {
    const rec = mod.RECIPES[name], lv = rec.lv || [0.8];
    for (let li = 0; li < lv.length; li++) {
      const bufs = live.bank.buf[name] && live.bank.buf[name][li];
      if (!bufs || !bufs.length) { rows.push({ name, k: lv[li], missing: true }); continue; }
      // each rendering: starts at rest, ends at rest, no standing offset
      let first = 0, tail = 0, dc = 0, secs = 0;
      for (const b of bufs) {
        const d = b.getChannelData(0); secs = Math.max(secs, b.duration);
        first = Math.max(first, Math.abs(d[0]));
        const n = Math.floor(rate * 0.01); let a = 0, sum = 0;
        for (let i = d.length - n - 256; i < d.length - 256; i++) a += d[i] * d[i];
        tail = Math.max(tail, Math.sqrt(a / n));
        for (let i = 0; i < d.length; i++) sum += d[i];
        dc = Math.max(dc, Math.abs(sum / d.length));
      }
      // the same sound through the whole chain: from memory, and as a recipe
      const through = async (useBank) => {
        const off = new OfflineAudioContext(2, Math.ceil(rate * (secs + 0.3)), rate);
        const s = new mod.Sfx({ context: off, bank: useBank ? live.bank : null });
        s._rand = () => 0.5;
        const call = { thud: () => s.thud(lv[li]), twang: () => s.twang(lv[li]), crack: () => s.crack(lv[li]), baa: () => s.baa(), moo: () => s.moo(), clang: () => s.clang(lv[li]), splash: () => s.splash(lv[li]), whoosh: () => s.whoosh(lv[li]), ding: () => s.ding(0), cheer: () => s.cheer(), cheerBig: () => s.cheer(true) }[name] || (() => s.play(name, lv[li]));
        call();
        const out = await off.startRendering();
        return { ...loudest(out.getChannelData(0)), stats: s.stats };
      };
      const mem = await through(true), recp = await through(false);
      rows.push({ name, k: lv[li], n: bufs.length, secs: +secs.toFixed(2), first: db(first), tail: db(tail), dc: db(dc),
        memLoud: db(mem.loud), recLoud: db(recp.loud), memPeak: db(mem.peak), fromMemory: mem.stats.played === 1 && mem.stats.live === 0, recipeLive: recp.stats.live === 1,
        errors: mem.stats.errors + recp.stats.errors });
    }
  }
  // what asking for a sound costs the main thread: time 200 requests of each, with the limiter out of the way
  const cost = async (m, label) => {
    const s = new m.Sfx();
    if (s.warm) await s.warm('all');
    const out = { label, state: s.ctx.state };
    for (const [name, fn] of [['twang', () => s.twang(0.8)], ['crack', () => s.crack(0.8)], ['glass', () => s.play('glass', 1)], ['baa', () => s.baa()], ['thud', () => s.thud(0.8)]]) {
      const times = [];
      for (let i = 0; i < 200; i++) {
        if (s._starts) s._starts = Object.create(null); else s._lastShot = {};
        if (s.voices) for (const v of s.voices) v.t1 = -1;
        const a = performance.now(); fn(); times.push(performance.now() - a);
      }
      times.sort((x, y) => x - y);
      out[name] = { median: +times[100].toFixed(3), worst: +times[199].toFixed(3), played: s.stats.played };
    }
    return out;
  };
  const costs = [await cost(mod, 'now')];
  if (refPath) costs.push(await cost(await import(refPath), 'before'));
  return { rate, core, all, rows, costs, state: live.ctx.state };
}

async function bankMain() {
  const { chromium } = require('playwright');
  const { srv, url } = await serve();
  const tmp = path.join(ROOT, '.capture');
  fs.mkdirSync(tmp, { recursive: true });
  if (against) fs.writeFileSync(path.join(tmp, 'sfx-ref.js'), execFileSync('git', ['show', `${against}:tyreroll/js/audio/sfx.js`], { cwd: ROOT }));
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(url + '/blank.html');
  const r = await page.evaluate(`(${bankCheck.toString()})('/js/audio/sfx.js', ${against ? "'/.capture/sfx-ref.js'" : 'null'})`);
  await browser.close(); srv.close();
  const pad = (s, n) => String(s).padEnd(n), num = (v, n = 7) => String(v).padStart(n);
  console.log(`audio engine here: ${r.state}, ${r.rate} Hz`);
  console.log(`rendered at start-up: ${r.core.ready} sounds, ${r.core.buffers} buffers, ${r.core.mb} MB, took ${r.core.wall} ms here (failed: ${r.core.failed})`);
  console.log(`everything:           ${r.all.ready} sounds, ${r.all.buffers} buffers, ${r.all.mb} MB, the rest took ${r.all.extraWall} ms here (failed: ${r.all.failed})\n`);
  console.log(pad('sound', 16) + ' level  n   secs   first    tail      dc | loud: memory  recipe  diff');
  let bad = 0;
  for (const x of r.rows) {
    if (x.missing) { console.log(pad(x.name, 16) + ' NOT RENDERED'); bad++; continue; }
    const diff = +(x.memLoud - x.recLoud).toFixed(1);
    const flags = [];
    if (x.first > -60) flags.push('does not start at rest');
    if (x.tail > -50) flags.push('cut off while still sounding');
    if (x.dc > -40) flags.push('standing offset');
    if (Math.abs(diff) > 3) flags.push('loudness differs');
    if (x.memPeak > -0.3) flags.push('clips');
    if (!x.fromMemory) flags.push('was not played from memory');
    if (!x.recipeLive) flags.push('recipe path not taken');
    if (x.errors) flags.push('error');
    if (flags.length) bad++;
    console.log(pad(x.name, 16) + num(x.k, 5) + num(x.n, 3) + num(x.secs) + num(x.first, 8) + num(x.tail, 8) + num(x.dc, 8) + ' |' + num(x.memLoud, 13) + num(x.recLoud, 8) + num(diff, 6) + (flags.length ? '   <-- ' + flags.join(', ') : ''));
  }
  console.log('\nmain-thread time to ask for one sound, ms (median / worst of 200) on this machine, not a phone:');
  for (const c of r.costs) console.log('  ' + pad(c.label, 8) + ['twang', 'crack', 'glass', 'baa', 'thud'].map((n) => `${n} ${c[n].median} / ${c[n].worst}`).join('    ') + `   (engine ${c.state}, ${c.thud.played} started)`);
  console.log(`\nrows with a problem: ${bad}; page errors: ${errs.length}${errs.length ? ' ' + errs.join('; ') : ''}`);
  process.exit(bad || errs.length ? 1 : 0);
}

if (args.includes('--bank')) bankMain().catch((e) => { console.error(e); process.exit(1); });
else (async () => {
  const { chromium } = require('playwright');
  const { srv, url } = await serve();
  const tmp = path.join(ROOT, '.capture');
  fs.mkdirSync(tmp, { recursive: true });
  if (against) fs.writeFileSync(path.join(tmp, 'sfx-ref.js'), execFileSync('git', ['show', `${against}:tyreroll/js/audio/sfx.js`], { cwd: ROOT }));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(url + '/blank.html');
  const srcs = SOUNDS.map(([n, f]) => [n, f.toString()]);
  const now = await page.evaluate(`(${measure.toString()})('/js/audio/sfx.js', ${JSON.stringify(srcs)})`);
  const ref = against ? await page.evaluate(`(${measure.toString()})('/.capture/sfx-ref.js', ${JSON.stringify(srcs)})`) : null;
  await browser.close(); srv.close();

  const pad = (s, n) => String(s).padEnd(n), num = (v) => String(v).padStart(6);
  console.log(pad('sound', 24) + (ref ? `  ${against}: peak  loud  speaker |` : '') + '  now: peak  loud  speaker' + (ref ? '   speaker change' : ''));
  let clip = 0, bad = 0;
  for (const [name] of SOUNDS) {
    const n = now[name], r = ref && ref[name];
    if (n.all.peak > -0.3) clip++;
    if (n.stats && n.stats.errors) bad++;
    console.log(pad(name, 24) + (r ? `  ${' '.repeat(against.length - 2)}${num(r.all.peak)}${num(r.all.loud)}${num(r.speaker.loud)}    |` : '') + `     ${num(n.all.peak)}${num(n.all.loud)}${num(n.speaker.loud)}` + (r ? `      ${num((n.speaker.loud - r.speaker.loud).toFixed(1))} dB` : '') + (n.stats && n.stats.errors ? `   ERROR ${n.stats.lastError}` : ''));
  }
  console.log(`\nsounds at or over full scale (would clip): ${clip}; sounds that raised an error: ${bad}; page errors: ${errs.length}${errs.length ? ' ' + errs.join('; ') : ''}`);
  process.exit(bad || errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
