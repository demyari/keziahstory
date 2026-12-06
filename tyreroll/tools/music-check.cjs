#!/usr/bin/env node
// Measure the game's music without a speaker, and write it out so that somebody with ears can listen.
//
//   node tools/music-check.cjs [--out DIR]
//
// In headless Chromium, with the real Web Audio:
//   1. every layer of both tunes and every stinger is rendered as the game renders it, and checked: exactly as long
//      as its tune, no click where the loop turns over, level, how much of it a phone's speaker filter removes,
//      how long it took here;
//   2. every instrument is played on one note and its pitch measured (is the band in tune?);
//   3. a made-up run is played through the game's own music code and sound engine (title, menu, aim, a throw, speed,
//      a long flight, an explosion, fire, water, a fanfare, back to the menu) and recorded;
//   4. with the tune playing 7% fast, an orchestra hit and the sheep are played over it and the speed they really came
//      out at is measured from the recording (are they in tune with the tune?);
//   5. the roll is started with one layer missing, the layer arrives three seconds in, in the middle of a change of
//      speed, and its place in the recording is compared with the same run where it was there from the start.
// With --out, the recording and three listening files are written there as WAV (and, where ffmpeg is on this
// machine, as MP3, with a loudness reading and a picture of the spectrum).
//
// Whether it is a good tune is for ears. This tool can only say that it is in tune, in time, not clipping, and that
// nothing threw.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : null;

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      if (req.url === '/blank.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>music</title>'); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); res.end(data);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// ---------------------------------------------------------------------------------------------- runs in the page
async function inPage(wantFiles) {
  const songs = await import('/js/audio/songs.js');
  const synth = await import('/js/audio/musicSynth.js');
  const { Sfx } = await import('/js/audio/sfx.js');
  const { Music, MUSIC_BASE } = await import('/js/audio/music.js');
  const { LAYERS } = await import('/js/audio/musicDirector.js');
  const { SONGS, STINGERS, MUSIC_RATE } = songs;
  const db = (x) => (x > 1e-9 ? +(20 * Math.log10(x)).toFixed(1) : -99);
  const level = (d) => { let peak = 0, sq = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sq += a * a; } return { peak, rms: Math.sqrt(sq / d.length) }; };
  const out = { rate: MUSIC_RATE, stems: [], tuning: [], files: {} };

  // --- 1. every layer and stinger, as the game renders it
  const jobs = [];
  for (const [s, song] of Object.entries(SONGS)) for (const name of LAYERS[s]) jobs.push({ key: s + '/' + name, def: song.stems[name], bpm: song.bpm, loop: true, want: Math.round(songs.songSecs(song) * MUSIC_RATE) });
  for (const [name, def] of Object.entries(STINGERS)) jobs.push({ key: 'sting/' + name, def, bpm: def.bpm, loop: false, want: 0 });
  const data = {};
  for (const j of jobs) {
    const t0 = performance.now();
    const p = synth.render(OfflineAudioContext, j.def, j.bpm, j.loop);
    const setup = performance.now() - t0;
    const r = await p;
    const ms = performance.now() - t0;
    const d = r.data; data[j.key] = d;
    // the biggest step from one sample to the next anywhere, and the step where the loop turns over
    let maxStep = 0, sum = 0, bad = 0;
    for (let i = 1; i < d.length; i++) { const s = Math.abs(d[i] - d[i - 1]); if (s > maxStep) maxStep = s; }
    for (let i = 0; i < d.length; i++) { sum += d[i]; if (!Number.isFinite(d[i])) bad++; }
    const seam = Math.abs(d[0] - d[d.length - 1]);
    // what the engine's 130 Hz speaker filter leaves of it
    const off = new OfflineAudioContext(1, d.length, MUSIC_RATE), src = off.createBufferSource(), b = off.createBuffer(1, d.length, MUSIC_RATE);
    b.getChannelData(0).set(d); src.buffer = b;
    const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 130; hp.Q.value = 0.7;
    src.connect(hp); hp.connect(off.destination); src.start();
    const kept = level((await off.startRendering()).getChannelData(0));
    const lv = level(d);
    out.stems.push({ key: j.key, notes: r.notes, secs: +(d.length / MUSIC_RATE).toFixed(3), lengthOk: j.loop ? d.length === j.want : true,
      peak: db(lv.peak), rms: db(lv.rms), wantRms: j.loop && j.def.level ? db(j.def.level) : null, speakerLoss: +(db(kept.rms) - db(lv.rms)).toFixed(1),
      seamOk: j.loop ? seam <= maxStep + 1e-6 : Math.abs(d[d.length - 1]) < 1e-4, seam: +seam.toFixed(4), maxStep: +maxStep.toFixed(4),
      dc: db(Math.abs(sum / d.length)), bad, setupMs: Math.round(setup), ms: Math.round(ms), mb: +(d.length * 4 / 1048576).toFixed(2) });
  }

  // --- 2. is the band in tune? One note from each player; its pitch from where the sound best matches itself shifted
  const pitchOf = (d, from, to, guess) => {
    const lo = Math.floor(MUSIC_RATE / (guess * 1.09)), hi = Math.ceil(MUSIC_RATE / (guess / 1.09));
    const corr = (lag) => { let a = 0, e1 = 0, e2 = 0; for (let i = from; i < to - hi - 1; i++) { a += d[i] * d[i + lag]; e1 += d[i] * d[i]; e2 += d[i + lag] * d[i + lag]; } return a / Math.sqrt(e1 * e2 + 1e-12); };
    let best = lo, bv = -2;
    for (let lag = lo; lag <= hi; lag++) { const v = corr(lag); if (v > bv) { bv = v; best = lag; } }
    const y0 = corr(best - 1), y1 = bv, y2 = corr(best + 1), dd = y0 - 2 * y1 + y2;
    const lag = best + (dd ? 0.5 * (y0 - y2) / dd : 0);
    return { hz: MUSIC_RATE / lag, sure: bv };
  };
  const NOTE = { slap: 'E3', tuba: 'A2', organ: 'A3', brass: 'E4', hit: 'E4', kazoo: 'B4', whistle: 'E5', baa: 'B4', trombone: 'E4', boing: 'E3' };
  for (const [inst, note] of Object.entries(NOTE)) {
    const def = { level: 0.1, parts: [{ inst, bars: [`${note}:8 .:8`] }] };
    const r = await synth.render(OfflineAudioContext, def, 150, false);
    const want = songs.hzOf(songs.midiOf(note));
    // (the middle of the note: after the scoop up to it, before it is let go or made to droop)
    const got = pitchOf(r.data, Math.round(0.14 * MUSIC_RATE), Math.round((inst === 'hit' || inst === 'boing' ? 0.4 : 0.42) * MUSIC_RATE), want);
    out.tuning.push({ inst, note, wantHz: +want.toFixed(2), gotHz: +got.hz.toFixed(2), cents: +(1200 * Math.log2(got.hz / want)).toFixed(1), sure: +got.sure.toFixed(3) });
  }

  // --- the two tunes with everything playing, before the engine: how loud the sum is
  const sumOf = (s) => { const n = data[s + '/' + LAYERS[s][0]].length, m = new Float32Array(n); for (const name of LAYERS[s]) { const d = data[s + '/' + name]; for (let i = 0; i < n; i++) m[i] += d[i]; } return m; };
  const rollMix = sumOf('roll'), menuMix = sumOf('menu');
  out.mix = { roll: { peak: db(level(rollMix).peak), rms: db(level(rollMix).rms) }, menu: { peak: db(level(menuMix).peak), rms: db(level(menuMix).rms) }, base: MUSIC_BASE };

  // --- 3. a made-up run through the game's own music code and sound engine
  const RATE = 48000, SECS = 47, FPS = 30;
  const off = new OfflineAudioContext(2, RATE * SECS, RATE);
  const sfx = new Sfx({ context: off });
  const music = new Music(sfx, { volume: 1 });
  const ready = await music.whenReady();
  const sig = { scene: 'title', speed: 0, air: false, fire: false, water: false };
  const lerp = (t, a, b, v0, v1) => v0 + (v1 - v0) * Math.min(1, Math.max(0, (t - a) / (b - a)));
  const T = 11;                                   // the throw
  const events = [[T + 5, () => music.bump('small')], [T + 6, () => music.bump('small')], [T + 8, () => music.bump('animal')],
    [T + 14, () => { music.bump('big'); try { sfx.play('boom', 0.8); } catch (e) { /* (counted below) */ } }],
    [T + 25, () => music.finish('fanfare')]];
  const log = [], red = [];
  let maxRed = 0, last = '';
  for (let f = 1; f < SECS * FPS; f++) {
    const t = f / FPS;
    off.suspend(t).then(() => {
      sig.scene = t < 5 ? 'title' : t < 8.5 ? 'menu' : t < T ? 'aim' : t < T + 25 ? 'roll' : 'menu';
      const r = t - T;
      sig.speed = r < 0 || r > 25 ? 0 : r < 4 ? lerp(r, 0, 4, 0, 12) : r < 10 ? lerp(r, 4, 10, 12, 30) : r < 20 ? 30 : lerp(r, 20, 25, 30, 4);
      sig.air = r >= 10 && r < 11.7;
      sig.fire = r >= 16 && r < 19;
      sig.water = r >= 20.5 && r < 21.8;
      while (events.length && events[0][0] <= t) events.shift()[1]();
      music.update(1 / FPS, sig);
      const rep = music.report(), now = `${rep.tune} ${rep.layers} x${rep.rate}${rep.thin ? ' thin' : ''}${rep.wet ? ' wet' : ''}`;
      if (now !== last) { log.push(`${t.toFixed(2)}s ${now}`); last = now; }
      const g = sfx.comp ? sfx.comp.reduction : 0;
      if (g < maxRed) maxRed = g;
      red.push(g);
      off.resume();
    });
  }
  const perf = await off.startRendering();
  const L = perf.getChannelData(0), R = perf.getChannelData(1);
  const lvl = level(L), lvr = level(R);
  // the level of the loudest stretch of the roll (all six layers, after the engine)
  const seg = (a, b) => level(L.subarray(Math.round(a * RATE), Math.round(b * RATE)));
  red.sort((a, b) => a - b);
  out.run = { report: music.report(), rendered: ready, sfx: { errors: sfx.stats.errors, lastError: sfx.stats.lastError }, log,
    peak: db(Math.max(lvl.peak, lvr.peak)), rms: db(lvl.rms), title: db(seg(1, 5).rms), aim: db(seg(9, 11).rms), rollEarly: db(seg(T + 1, T + 4).rms), rollFull: db(seg(T + 12, T + 14).rms),
    inAir: db(seg(T + 10.6, T + 11.6).rms), fanfare: db(seg(T + 26, T + 28.4).rms),
    compressorMaxDb: +maxRed.toFixed(1), compressorMedianDb: +red[red.length >> 1].toFixed(1), compressorBusyShare: +(red.filter((g) => g < -1).length / red.length).toFixed(2) };

  // --- 4 and 5 are measured on the music's own output, before the engine (whose wind and compressor are not the point)
  const alone = async (secs, { volume = 1 } = {}) => {
    const ctx = new OfflineAudioContext(2, RATE * secs, RATE), fx = new Sfx({ context: ctx }), m = new Music(fx, { volume });
    m.out.disconnect(); m.out.connect(ctx.destination);
    return { ctx, m };
  };
  const frames = (ctx, secs, each) => { for (let f = 1; f < secs * FPS; f++) { const t = f / FPS; ctx.suspend(t).then(async () => { await each(t); ctx.resume(); }); } };
  const quiet = (m, keep) => m.buf.roll.forEach((b, i) => { if (i !== keep) b.getChannelData(0).fill(0); });

  // --- 4. stingers over a tune that has sped up: how fast did they really come out?
  {
    const { ctx, m } = await alone(13);
    await m.whenReady();
    quiet(m, -1);                                   // (the layers are silenced: only the stingers are to be measured)
    const said = [], heard = [], sting = m._sting;
    m._sting = function (name, at, shift, rate) { said.push({ name, at: Math.max(at, ctx.currentTime), shift }); return sting.call(this, name, at, shift, rate); };
    const s4 = { scene: 'roll', speed: 40, air: false, fire: true, water: false };
    const todo = [[8, 'big'], [10.5, 'animal']];
    frames(ctx, 13, (t) => {
      while (todo.length && todo[0][0] <= t) m.bump(todo.shift()[1]);
      m.update(1 / FPS, s4);
      // (the speed the browser is really playing the tune at, read from the layer itself)
      if (m.deck && m.deck.src[0]) heard.push({ t, rate: m.deck.src[0].playbackRate.value });
    });
    const rec = (await ctx.startRendering()).getChannelData(0);
    const rateOf = (at, ref, guess) => {
      const N = Math.round(0.6 * RATE), i0 = Math.round(at * RATE);
      let best = { c: -2, r: guess, lag: 0 };
      const look = (r, lag) => {
        let a = 0, e1 = 0, e2 = 0;
        for (let i = 0; i < N; i += 2) { const x = rec[i0 + lag + i] || 0, p = i / RATE * MUSIC_RATE * r, j = p | 0, y = j + 1 < ref.length ? ref[j] + (ref[j + 1] - ref[j]) * (p - j) : 0; a += x * y; e1 += x * x; e2 += y * y; }
        const c = a / Math.sqrt(e1 * e2 + 1e-20);
        if (c > best.c) best = { c, r, lag };
      };
      for (let k = -60; k <= 60; k++) for (let lag = -48; lag <= 48; lag += 4) look(guess * (1 + k * 0.002), lag);
      const mid = best;
      for (let k = -12; k <= 12; k++) for (let lag = mid.lag - 6; lag <= mid.lag + 6; lag++) look(mid.r * (1 + k * 0.0002), lag);
      return best;
    };
    out.stingers = said.filter((x) => x.name === 'hit' || x.name === 'baa').map((x) => {
      const tune = heard.reduce((a, b) => (Math.abs(b.t - x.at) < Math.abs(a.t - x.at) ? b : a), heard[0]).rate;
      const written = Math.pow(2, x.shift / 12), got = rateOf(x.at, data['sting/' + x.name], written * tune);
      return { name: x.name, at: +x.at.toFixed(3), shift: x.shift, tuneRate: +tune.toFixed(4), playedRate: +got.r.toFixed(4), match: +got.c.toFixed(3),
        centsOffTune: +(1200 * Math.log2(got.r / (written * tune))).toFixed(1), centsIfPlayedAsWritten: +(1200 * Math.log2(1 / tune)).toFixed(1) };
    });
    out.stingersErrors = m.report().errors + m.report().missed;
  }

  // --- 5. a layer that arrives late: is it where the others are?
  {
    const LEAD = LAYERS.roll.indexOf('lead'), SECS5 = 9, JOIN = 3.4;
    const speedAt = (t) => (t < 3 ? 12 : 30);         // (at 3 s the tune begins a change of speed that takes a second)
    const play = async (late) => {
      const { ctx, m } = await alone(SECS5, { volume: late ? 0 : 1 });
      const make = async (keys) => { for (const k of keys) { m.state[k] = 1; m.queue.push(k); } m.busy = true; m._next(); await m.whenReady(); };
      if (late) { m.vol = 1; m.out.gain.value = MUSIC_BASE; await make([...LAYERS.roll.filter((n) => n !== 'lead').map((n) => 'roll/' + n), 'sting/go']); } else await m.whenReady();
      const s5 = { scene: 'roll', speed: 12, air: false, fire: false, water: false };
      let joined = false, info = null;
      frames(ctx, SECS5, async (t) => {
        s5.speed = speedAt(t);
        if (late && !joined && t >= JOIN) {
          joined = true;
          await make(['roll/lead']);
          const src = m.deck.src[LEAD];
          info = { joinedAt: +ctx.currentTime.toFixed(3), midChange: m.dir.clock.t1 > ctx.currentTime, joined: m.report().joined, started: !!src };
        }
        // (only the lead is to be heard: the other layers keep the time, silently)
        quiet(m, LEAD);
        m.update(1 / FPS, s5);
      });
      const d = (await ctx.startRendering()).getChannelData(0);
      return { d, info, rep: m.report() };
    };
    const there = await play(false), came = await play(true);
    const a0 = Math.round(5.5 * RATE), n = Math.round(3 * RATE);
    let best = { c: -2, lag: 0 };
    for (let lag = -96; lag <= 96; lag++) {
      let a = 0, e1 = 0, e2 = 0;
      for (let i = 0; i < n; i += 2) { const x = there.d[a0 + i], y = came.d[a0 + i + lag]; a += x * y; e1 += x * x; e2 += y * y; }
      const c = a / Math.sqrt(e1 * e2 + 1e-20);
      if (c > best.c) best = { c, lag };
    }
    // how it comes in: its first 10 ms against the same 10 ms of the run where it was already playing (it comes up
    // from silence, so it should be far below; a layer switched on at full strength would be level with it: a click)
    const at = came.info ? came.info.joinedAt + 0.05 : JOIN;
    const first = (d) => level(d.subarray(Math.round(at * RATE), Math.round((at + 0.01) * RATE))).rms;
    out.lateLayer = { ...came.info, lagMs: +(best.lag / RATE * 1000).toFixed(3), match: +best.c.toFixed(4), silentBefore: db(level(came.d.subarray(Math.round(1.5 * RATE), Math.round(3.3 * RATE))).peak),
      entryDb: +(db(first(came.d)) - db(first(there.d))).toFixed(1), thereDb: db(first(there.d)), errors: came.rep.errors + there.rep.errors };
  }

  if (!wantFiles) return out;
  // --- files to listen to. Each is brought up to the same peak (-1 dB), so the levels between files mean nothing;
  //     inside a file the balance is the game's.
  const wav = (chans, rate) => {
    let peak = 0;
    for (const c of chans) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > peak) peak = a; }
    const k = peak > 0 ? 0.89 / peak : 1, n = chans[0].length, nc = chans.length, buf = new ArrayBuffer(44 + n * nc * 2), v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * nc * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * nc * 2, true);
    for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < nc; c++, o += 2) v.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(chans[c][i] * k * 32767))), true);
    const u = new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return { b64: btoa(s), gainDb: db(k) };
  };
  // the waiting tune: once round with everything, and two bars more to hear it turn over
  const bars = (d, n, song) => d.subarray(0, Math.round(n * 16 * songs.stepSecs(song) * MUSIC_RATE));
  const cat = (...parts) => { const n = parts.reduce((a, p) => a + p.length, 0), o = new Float32Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
  out.files['1-before-the-roll'] = wav([cat(menuMix, bars(menuMix, 2, SONGS.menu))], MUSIC_RATE);
  // the roll tune: layers coming in two bars at a time, then once round with everything
  const two = Math.round(2 * 16 * songs.stepSecs(SONGS.roll) * MUSIC_RATE), build = new Float32Array(two * 4 + rollMix.length);
  const upTo = [['drums', 'bass'], ['drums', 'bass', 'kit'], ['drums', 'bass', 'kit', 'organ'], ['drums', 'bass', 'kit', 'organ', 'lead']];
  upTo.forEach((names, k) => { for (const name of names) { const d = data['roll/' + name]; for (let i = 0; i < two; i++) build[k * two + i] += d[k * two + i]; } });
  build.set(rollMix, two * 4);
  out.files['2-during-the-roll-layers-building'] = wav([build], MUSIC_RATE);
  // the stingers, half a second apart
  const gap = new Float32Array(MUSIC_RATE / 2);
  out.files['3-stingers'] = wav([cat(...Object.keys(STINGERS).flatMap((n) => [data['sting/' + n], gap]))], MUSIC_RATE);
  out.files['4-a-whole-run-as-the-game-plays-it'] = wav([L, R], RATE);
  return out;
}

// ---------------------------------------------------------------------------------------------- here
(async () => {
  const { chromium } = require('playwright');
  const { srv, url } = await serve();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url + '/blank.html');
  const r = await page.evaluate(inPage, !!OUT);
  await browser.close(); srv.close();

  const pad = (s, n) => String(s).padEnd(n), num = (v, n) => String(v).padStart(n);
  console.log('LAYERS AND STINGERS (rendered at ' + r.rate + ' Hz, as the game does)');
  console.log(pad('', 16) + ' notes   secs  length  peak dB  rms dB (asked)  speaker  loop seam  setup ms  total ms    MB');
  let fail = 0, mb = 0, ms = 0, setup = 0;
  for (const s of r.stems) {
    const ok = s.lengthOk && s.seamOk && s.bad === 0 && s.peak <= -0.9;
    if (!ok) fail++;
    mb += s.mb; ms += s.ms; if (s.setupMs > setup) setup = s.setupMs;
    console.log(pad(s.key, 16) + num(s.notes, 6) + num(s.secs, 7) + num(s.lengthOk ? 'exact' : 'WRONG', 8) + num(s.peak, 9) + num(s.rms, 8) + num(s.wantRms == null ? '' : `(${s.wantRms})`, 8)
      + num(s.speakerLoss, 9) + num(s.seamOk ? 'ok' : `CLICK ${s.seam}`, 11) + num(s.setupMs, 10) + num(s.ms, 10) + num(s.mb, 6) + (s.bad ? '  NOT NUMBERS: ' + s.bad : ''));
  }
  console.log(`total: ${mb.toFixed(1)} MB in memory, ${ms} ms to render here one after another, longest setup on the page's own thread ${setup} ms`);
  console.log('"speaker": dB lost to the engine\'s 130 Hz filter (what a phone speaker cannot play anyway).');
  console.log('\nTUNING (one note from each player; cents off the written note)');
  for (const t of r.tuning) {
    const off = Math.abs(t.cents) > 25;
    console.log(pad(t.inst, 10) + pad(t.note, 4) + ` written ${num(t.wantHz, 7)} Hz, played ${num(t.gotHz, 7)} Hz, ${num((t.cents > 0 ? '+' : '') + t.cents, 6)} cents` + (t.sure < 0.5 ? '  (not a steady pitch: reading unsure)' : '') + (off ? '  <-- OUT OF TUNE' : ''));
    if (off && t.sure >= 0.5) fail++;
  }
  console.log(`\nEVERYTHING PLAYING, before the engine: roll peak ${r.mix.roll.peak} dB rms ${r.mix.roll.rms} dB; waiting tune peak ${r.mix.menu.peak} dB rms ${r.mix.menu.rms} dB; music level under effects x${r.mix.base}`);
  const run = r.run;
  console.log('\nA MADE-UP RUN through the game\'s music code and sound engine');
  for (const l of run.log) console.log('  ' + l);
  console.log(`  after the engine: peak ${run.peak} dB; title ${run.title} dB, aiming ${run.aim} dB, early roll ${run.rollEarly} dB, full roll ${run.rollFull} dB, in the air ${run.inAir} dB, the fanfare ${run.fanfare} dB (rms)`);
  console.log(`  compressor: at most ${run.compressorMaxDb} dB, typically ${run.compressorMedianDb} dB, working (more than 1 dB) ${Math.round(run.compressorBusyShare * 100)}% of the time`);
  console.log('  music: ' + JSON.stringify(run.report));
  console.log('  engine errors: ' + run.sfx.errors + (run.sfx.lastError ? ' (' + run.sfx.lastError + ')' : ''));
  if (run.report.errors || run.report.failed || run.report.missed || run.sfx.errors || run.peak > -1) fail++;
  console.log('\nSTINGERS OVER A TUNE PLAYING FAST (the speed each really came out at, measured from the recording)');
  for (const x of r.stingers) {
    const bad = Math.abs(x.centsOffTune) > 12 || x.match < 0.8;
    if (bad) fail++;
    console.log(`  ${pad(x.name, 4)} at ${x.at} s, moved ${x.shift} semitones: the tune is at x${x.tuneRate}; it came out at x${x.playedRate} (match ${x.match}): ${x.centsOffTune} cents off the tune`
      + ` (played as written it would be ${x.centsIfPlayedAsWritten})` + (bad ? '  <-- OUT OF TUNE WITH THE TUNE' : ''));
  }
  if (r.stingers.length !== 2 || r.stingersErrors) { fail++; console.log(`  expected an orchestra hit and the sheep: got ${r.stingers.length}, errors ${r.stingersErrors}`); }
  const ll = r.lateLayer;
  console.log('\nA LAYER THAT ARRIVES LATE (the kazoo, 3.4 s into the roll, against the same run with it there from the start)');
  console.log(`  joined at ${ll.joinedAt} s${ll.midChange ? ', in the middle of a change of speed' : ''}; silent before (${ll.silentBefore} dB); once in, it is ${ll.lagMs} ms from where it would have been (match ${ll.match})`);
  const click = !(ll.entryDb < -12) || !(ll.thereDb > -70);
  console.log(`  coming in: its first 10 ms are ${ll.entryDb} dB against the run where it was already playing (${ll.thereDb} dB there)` + (click ? '  <-- NOT FADED IN: A CLICK' : ': it comes up from silence'));
  if (!ll.started || ll.joined !== 1 || !ll.midChange || Math.abs(ll.lagMs) > 0.3 || ll.match < 0.95 || click || ll.silentBefore > -90 || ll.errors) { fail++; console.log('  <-- NOT RIGHT: ' + JSON.stringify(ll)); }
  console.log('\npage errors: ' + errors.length + (errors.length ? '\n  ' + errors.join('\n  ') : ''));
  if (errors.length) fail++;

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true });
    const ff = spawnSync('ffmpeg', ['-version']).status === 0;
    console.log('\nFILES in ' + OUT + (ff ? '' : '  (no ffmpeg here: WAV only, no loudness reading)'));
    for (const [name, f] of Object.entries(r.files)) {
      const w = path.join(OUT, name + '.wav');
      fs.writeFileSync(w, Buffer.from(f.b64, 'base64'));
      let extra = '';
      if (ff) {
        try {
          execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', w, '-codec:a', 'libmp3lame', '-b:a', '160k', path.join(OUT, name + '.mp3')]);
          const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', w, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
          const I = /I:\s+(-?[\d.]+) LUFS/.exec(e.slice(e.lastIndexOf('Summary'))), P = /Peak:\s+(-?[\d.]+) dBFS/.exec(e.slice(e.lastIndexOf('Summary')));
          // (the file was turned up by gainDb to be easy to listen to: take that off again to get the game's own level)
          if (I) extra = name[0] === '4' ? `  in the game: ${(+I[1] - f.gainDb).toFixed(1)} LUFS, true peak ${(+P[1] - f.gainDb).toFixed(1)} dB` : `  as rendered, before the game's music volume: ${(+I[1] - f.gainDb).toFixed(1)} LUFS`;
          execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', w, '-lavfi', 'showspectrumpic=s=1800x700:legend=1:scale=log:fscale=log:start=40:stop=12000', path.join(OUT, name + '.png')]);
        } catch (e) { extra = '  (ffmpeg: ' + String(e.message).split('\n')[0] + ')'; }
      }
      console.log(`  ${name}.wav  ${(fs.statSync(w).size / 1048576).toFixed(1)} MB, turned up ${f.gainDb} dB for listening${extra}`);
    }
  }
  console.log(fail ? `\n${fail} PROBLEM(S)` : '\nNothing wrong that can be measured. How it sounds is for ears.');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
