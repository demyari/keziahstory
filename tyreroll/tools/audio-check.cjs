#!/usr/bin/env node
// Measure the game's sounds without a speaker: render each one offline in Chromium and report how loud it is,
// and how loud the part a phone speaker can play is (everything under 200 Hz filtered away).
//
//   node tools/audio-check.cjs                 the sound module as it is now
//   node tools/audio-check.cjs --against REF   also the module at a git revision (e.g. HEAD~1), side by side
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

(async () => {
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
