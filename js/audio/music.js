// The music, as the game hears it. The tunes are written down in songs.js, played by the band in musicSynth.js into
// memory one layer at a time, and what should be heard at any moment is decided by the Director (musicDirector.js).
// This file does what the director asks, on top of the sound engine (sfx.js):
//
//   every layer of the tune, started together and looping  ->  its own gain  ->  its place left to right
//     ->  the tune's bus (dipped for a moment under an explosion)  ->  high-pass (thin, in the air)
//     ->  low-pass (muffled, under water)  ->  the music volume  ->  the engine's master (mute, volume, compressor)
//   stingers (one-off phrases)  ->  the music volume (the ending of a run through a bus of its own, so that a new
//     throw can hush it)
//
// Nothing here decides anything about the game, and nothing is made per frame.
import { SONGS, STINGERS, MUSIC_RATE, songSecs } from './songs.js';
import { Director, LAYERS, MAX_LAYERS, TAPE_SECS, END_HOLD, RECORD_RATE, RECORD_SECS, DRY_HZ } from './musicDirector.js';
import { render } from './musicSynth.js';

/**
 * How loud the music sits under the effects when its setting is "full". Measured, not guessed: tools/music-check.cjs
 * (the made-up run comes out at about -20 LUFS for the music by itself, the effects' explosion on top of it).
 */
export const MUSIC_BASE = 0.22;

// What is rendered, in the order it is needed: the waiting tune first (it plays at once), then enough of the roll
// tune to throw to, then the rest.
const JOBS = [
  ['menu', 'rhythm'], ['menu', 'chords'], ['menu', 'lead'],
  ['roll', 'drums'], ['roll', 'bass'], ['roll', 'kit'], ['roll', 'organ'],
  ['sting', 'go'], ['sting', 'hit'], ['sting', 'button'],
  ['roll', 'lead'], ['roll', 'mayhem'],
  ['sting', 'baa'], ['sting', 'slide'], ['sting', 'fanfare'], ['sting', 'sad'], ['sting', 'crash'],
];
// (the Japanese and Nepali chase tunes are made only when the game goes there: _need)
const JOB_SONGS = new Set(JOBS.filter((j) => j[0] !== 'sting').map((j) => j[0]));
const BREATH_MS = 40;           // between two renderings, so that setting one up never lands on two frames running

const IN = 0.12, OUT = 0.5;     // seconds (time constants) for a layer to come in and to go out

/**
 * The recorded beds (assets/audio/music_*.mp3): a tune that has one is played from it instead of from the band, once it
 * is decoded; until then, and if it cannot be had at all (offline with the file missing, no MP3 decoder, Node), the
 * band's tune plays as before. Each bed's gain brings it to the band's level (tools: ffmpeg's ebur128 gave the menu bed
 * -15.1 LUFS and the run bed -16.8, where the band's tunes come out at about -6.8 before MUSIC_BASE).
 */
export const BED_GAIN = { menu: 2.6, roll: 3.2, rollOd: 3.2, rollJp: 3.2, rollJpOd: 3.2, rollNp: 3.2, rollNpOd: 3.2, finish: 2.2 };
// 1.34: every country's chase is a cruise bed and an overdrive bed (ebur128: all six -14.9..-15.4 LUFS, so one gain).
// Japan's and Nepal's pairs are fetched only when the game goes there, and let go when it leaves (a decoded 40 s
// stereo bed is about 14 MB); the band's own synth tune plays only if a bed cannot be had.
export const OD_BED = { roll: 'rollOd', rollJp: 'rollJpOd', rollNp: 'rollNpOd' };
const LAZY_BEDS = new Set(['rollJp', 'rollJpOd', 'rollNp', 'rollNpOd']);
// 1.33: NZ's roll tune is two beds, cruise (`roll`) and overdrive (`rollOd`), started together and crossfaded by the
// director's mix; `finish` is the recorded stinger for a medal or a best. MIX_TC: seconds (time constant) of the
// crossfade. TRIM_TC: of the tiptoe's half volume coming and going.
const MIX_TC = 0.3, TRIM_TC = 0.15;
const EXTRA_BEDS = { rollOd: 'roll', rollJpOd: 'rollJp', rollNpOd: 'rollNp', finish: '' };

/** Fetch and decode a bed on this context. */
function loadBed(url, ctx) {
  if (typeof fetch !== 'function' || !ctx || typeof ctx.decodeAudioData !== 'function') return Promise.reject(new Error('no fetch or decoder'));
  return fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then((ab) => ctx.decodeAudioData(ab));
}

export class Music {
  /**
   * @param {object} sfx   the sound engine (sfx.js): its context, master and offline renderer are used
   * @param {object} [o]
   * @param {number} [o.volume]  0 (off: nothing is rendered or played), 0.5 or 1
   * @param {boolean} [o.sync]   render the queue without waiting between jobs (tests)
   * @param {object} [o.beds]    { menu, roll }: urls of recorded beds for those tunes (see BED_GAIN)
   * @param {function} [o.loadBed]  (url, ctx) -> Promise<AudioBuffer> (tests hand in their own)
   */
  constructor(sfx, { volume = 1, sync = false, beds = null, loadBed: load = loadBed } = {}) {
    this.sfx = sfx;
    this.dir = new Director();
    this.vol = volume > 0 ? Math.min(1, volume) : 0;
    this.shown = true;            // the page can be seen (a hidden page plays no music, whatever the system does with its audio)
    this.ctx = null;
    this.out = null; this.hp = null; this.lp = null;
    this.endBus = null; this.endSrc = null;       // the ending of a run: its bus, and the one playing now
    this.deck = null;             // the tune now playing
    this.dying = [];              // tunes fading out: unplugged once they are silent
    this.hpNow = 0; this.lpNow = 0;
    this._seen = -1;              // the audio clock at the last update (see _live)
    // rendered sound: buf.menu[i], buf.roll[i] (in the order of LAYERS), buf.sting[name]
    this.buf = { sting: Object.create(null) };
    for (const song of Object.keys(LAYERS)) this.buf[song] = [];
    this.state = Object.create(null);     // 'roll/drums' -> 1 queued, 2 ready, 3 failed, 4 not needed (a bed plays instead)
    this.bedUrl = beds || {};
    this.bed = Object.create(null);       // song -> decoded bed
    this.bedState = Object.create(null);  // song -> 1 loading, 2 ready, 3 failed
    this._loadBed = load;
    this.queue = [];
    this.needed = new Set();          // tunes asked for beyond JOBS (_need)
    this.bedWant = new Set();         // lazy beds asked for (Japan's, Nepal's: _wantBeds)
    this.trimNow = 1; this.mixNow = 0;
    this.busy = false;
    this._sync = sync;
    this._now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.stats = { ready: 0, failed: 0, bytes: 0, renderMs: 0, setupMs: 0, joined: 0, missed: 0, errors: 0, lastError: '', peak: 0 };
    this._t0 = 0;
    this._do = (c) => this._cmd(c);
    this._ended = (e) => { const t = e.target; if (t === this.endSrc) this.endSrc = null; try { t.disconnect(); if (t.ownGain) t.ownGain.disconnect(); } catch (err) { /* (already gone) */ } };
    this._attach();
    this._kick();
    this._beds();
  }

  // ------------------------------------------------------------------------------------------------ recorded beds

  /** Fetch the beds, once each, when the music is on and there is a context. */
  _beds() {
    if (this.vol <= 0 || !this.ctx) return;
    for (const song of Object.keys(this.bedUrl)) {
      if (this.bedState[song] || !(LAYERS[song] || song in EXTRA_BEDS)) continue;
      if (LAZY_BEDS.has(song) && !this.bedWant.has(song)) continue;       // (fetched only when the game goes there)
      this.bedState[song] = 1;
      let p;
      try { p = this._loadBed(this.bedUrl[song], this.ctx); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then((b) => {
        if (!b || !(b.duration > 1)) throw new Error('empty');
        // (a lazy bed let go of while it was loading, the game gone elsewhere: not kept, 14 MB of decoded audio)
        if (LAZY_BEDS.has(song) && !this.bedWant.has(song)) { this.bedState[song] = 0; return; }
        this.bed[song] = b; this.bedState[song] = 2;
        this._bedReady(song);
      }).catch((e) => {
        this.bedState[song] = 3; this.stats.lastError = 'bed ' + song + ': ' + (e && e.message || e);
        if (LAYERS[song] && !JOB_SONGS.has(song) && this.bedWant.has(song)) this._needSynth(song);   // (the band plays it instead)
      });
    }
  }

  /** A bed is ready: the band need not make that tune, and if it is playing now the bed takes over (a crossfade). */
  _bedReady(song) {
    if (song === 'finish') { this.dir.recorded.finish = this.bed.finish.duration; return; }
    if (song in EXTRA_BEDS) {
      // an overdrive bed arrived while its cruise bed is playing: it joins it, in step, silent until the mix asks
      const d = this.deck;
      if (d && d.bed && d.song === EXTRA_BEDS[song] && !d.src[1] && this.ctx) { try { this._bedLayer(d, 1, this.ctx.currentTime + 0.05, true); } catch (e) { this._err(e, 'bed'); } }
      return;
    }
    this.queue = this.queue.filter((k) => { if (k.startsWith(song + '/')) { this.state[k] = 4; return false; } return true; });
    for (const name of LAYERS[song]) this.state[song + '/' + name] = 4;
    this.buf[song] = [];                  // (the band's layers of it, if made already, are let go)
    const d = this.deck;
    if (!this.ctx || !d || d.bed || d.song !== song || this.dir.song !== song) return;
    try { const now = this.ctx.currentTime; this._stop('fade', now); this._start(song, now); } catch (e) { this._err(e, 'bed'); }
  }

  // ------------------------------------------------------------------------------------------------ plumbing

  /** Build this module's own nodes on the engine's context. Again whenever the engine has had to make a new one. */
  _attach() {
    const sfx = this.sfx;
    if (!sfx || !sfx.ok || !sfx.ctx) { this.ctx = null; return false; }
    const ctx = sfx.ctx, again = !!this.ctx;
    this.ctx = ctx;
    this.deck = null; this.dying.length = 0; this.endSrc = null;      // (whatever was playing went with the old context)
    this._seen = -1;
    try {
      this.out = ctx.createGain();
      this.out.gain.value = this.shown ? this.vol * MUSIC_BASE : 0;
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.7;
      this.hp = ctx.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.Q.value = 0.7;
      this.hp.frequency.value = this.hpNow = this.dir.hp;
      this.lp.frequency.value = this.lpNow = this.dir.lp;
      this.hp.connect(this.lp); this.lp.connect(this.out); this.out.connect(sfx.master);
      this.endBus = ctx.createGain(); this.endBus.connect(this.out);
    } catch (e) { this._err(e, 'attach'); this.ctx = null; return false; }
    if (again) this.dir.lost();
    return true;
  }

  _err(e, where) { this.stats.errors++; this.stats.lastError = where + ': ' + (e && e.message || e); }

  // ------------------------------------------------------------------------------------------------ rendering

  _kick() {
    const sfx = this.sfx;
    if (this.vol <= 0 || !sfx || !sfx._OAC || !this.ctx) return;
    for (const [kind, name] of JOBS) {
      const key = kind + '/' + name;
      if (!this.state[key]) { this.state[key] = 1; this.queue.push(key); }
    }
    for (const song of this.needed) this._queueSong(song);
    if (!this.busy && this.queue.length) { this.busy = true; this._t0 = this._now(); this._next(); }
  }
  /** Queue a place's tune ahead of everything not yet started (the job in hand finishes first). */
  _queueSong(song) {
    if (this.bedState[song] === 2) return;
    const mine = [];
    for (const name of LAYERS[song]) {
      const key = song + '/' + name;
      if (!this.state[key]) { this.state[key] = 1; mine.push(key); continue; }
      const at = this.state[key] === 1 ? this.queue.indexOf(key) : -1;   // (not in the queue: made, or being made now)
      if (at >= 0) { this.queue.splice(at, 1); mine.push(key); }
    }
    this.queue.unshift(...mine);
  }
  /** A tune not made at the start (a place's own chase tune): made now, first in the queue after the job in hand. */
  _need(song) {
    if (!LAYERS[song]) return;
    if (this.bedUrl[song] && this.bedState[song] !== 3) {
      // a country's recorded chase: fetch its pair (once), and let the other countries' pairs go
      this._wantBeds(song);
      return;
    }
    this._needSynth(song);
  }
  /** Fetch a lazy bed pair (cruise and overdrive) and let go of the others that are not playing. */
  _wantBeds(song) {
    if (this.bedWant.has(song)) return;
    for (const k of [...this.bedWant]) {
      const owner = EXTRA_BEDS[k] || k;
      if (owner === song || (this.deck && this.deck.song === owner)) continue;
      this.bedWant.delete(k);
      if (this.bedState[k] !== 1) { delete this.bed[k]; this.bedState[k] = 0; }
    }
    this.bedWant.add(song); if (OD_BED[song]) this.bedWant.add(OD_BED[song]);
    this._beds();
  }
  _needSynth(song) {
    this.needed.delete(song); this.needed.add(song);   // (the last one asked for goes first: _kick walks them in order)
    this._kick();
  }

  _next() {
    if (!this.queue.length || this.vol <= 0) {
      if (this.busy) { this.busy = false; this.stats.renderMs += this._now() - this._t0; }
      return;
    }
    const key = this.queue.shift(), [kind, name] = key.split('/');
    const loop = kind !== 'sting', def = loop ? SONGS[kind].stems[name] : STINGERS[name], bpm = loop ? SONGS[kind].bpm : def.bpm;
    const after = () => { if (this._sync) this._next(); else setTimeout(() => this._next(), BREATH_MS); };
    const t0 = this._now();
    let p;
    try { p = render(this.sfx._OAC, def, bpm, loop, MUSIC_RATE); } catch (e) { p = Promise.reject(e); }
    const setup = this._now() - t0;
    if (setup > this.stats.setupMs) this.stats.setupMs = setup;
    p.then((r) => {
      if (this.state[key] === 4) return;        // (its bed arrived while it was being made)
      const ctx = this.ctx || this.sfx.ctx;
      const b = ctx.createBuffer(1, r.data.length, r.rate);
      b.getChannelData(0).set(r.data);
      if (loop) this.buf[kind][LAYERS[kind].indexOf(name)] = b; else this.buf.sting[name] = b;
      this.state[key] = 2;
      this.stats.ready++; this.stats.bytes += r.data.length * 4;
      if (r.peak > this.stats.peak) this.stats.peak = r.peak;
      if (loop) this._join(kind, LAYERS[kind].indexOf(name));
    }).catch((e) => {
      this.state[key] = 3; this.stats.failed++;
      this.stats.lastError = 'render ' + key + ': ' + (e && e.message || e);
    }).then(after);
  }

  /** Resolves when everything asked for so far has been rendered (or has failed). For tests and the checking tool. */
  whenReady() {
    return new Promise((resolve) => {
      // (not busy: everything is made, or the music was turned off and the making has stopped)
      const look = () => { if (!this.busy) resolve(this.report()); else setTimeout(look, 20); };
      look();
    });
  }

  // ------------------------------------------------------------------------------------------------ playing

  /** One layer of a tune. late: it joins a tune that is already playing, so it comes up from silence (no click). */
  _source(deck, i, when, offset, late = false) {
    const ctx = this.ctx, b = this.buf[deck.song][i];
    const src = ctx.createBufferSource();
    src.buffer = b; src.loop = true;
    const g = ctx.createGain(), want = this.dir.song === deck.song ? this.dir.gains[i] : 0;
    if (late) { g.gain.value = 0; if (want > 0) g.gain.setTargetAtTime(want, when, IN); } else g.gain.value = want;
    deck.target[i] = want;
    src.connect(g);
    const pan = SONGS[deck.song].stems[LAYERS[deck.song][i]].pan || 0;
    if (pan && ctx.createStereoPanner) {
      // (a panner sends 0.707 of a sound to each side from the middle, where an unplaced layer sends all of it to
      // both: what is placed is turned up by as much, so that the levels written in songs.js are the levels heard)
      if (!deck.up) { deck.up = ctx.createGain(); deck.up.gain.value = Math.SQRT2; deck.up.connect(deck.bus); }
      const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(deck.up);
    } else g.connect(deck.bus);
    src.start(when, offset);
    deck.src[i] = src; deck.gain[i] = g;
    return src;
  }

  _start(song, at) {
    const ctx = this.ctx, n = LAYERS[song].length, bed = this.bed[song];
    // tune -> its bus (stops, ducks) -> its trim (the pad's half volume) -> the filters
    const deck = { song, bed: !!bed, bus: ctx.createGain(), trim: ctx.createGain(), up: null, src: new Array(n).fill(null), gain: new Array(n).fill(null), target: new Float32Array(MAX_LAYERS), endAt: 0, mix: 0 };
    deck.trim.gain.value = this.trimNow = this.dir.trim;
    deck.bus.connect(deck.trim); deck.trim.connect(this.hp);
    this.deck = deck;
    const when = Math.max(at, ctx.currentTime);
    if (bed) {
      // recorded loops in place of the layers (they are not followed: a bed is the whole tune at every moment).
      // NZ's roll: the cruise bed and, once it is decoded, the overdrive bed, crossfaded (deck.mix)
      deck.src = [null, null]; deck.gain = [null, null];
      this._bedLayer(deck, 0, when, false);
      if (OD_BED[song] && this.bed[OD_BED[song]]) this._bedLayer(deck, 1, when, false);
      return;
    }
    if (LAYERS[song] && !JOB_SONGS.has(song) && this.buf[song].filter(Boolean).length < LAYERS[song].length) this._need(song);
    for (let i = 0; i < n; i++) if (this.buf[song][i]) this._source(deck, i, when, 0);
  }
  /** One bed of a deck: 0 the tune's own (cruise), 1 NZ's overdrive. late: it joins a bed already playing, in step. */
  _bedLayer(deck, i, when, late) {
    const od = OD_BED[deck.song], ctx = this.ctx, b = i === 0 ? this.bed[deck.song] : od ? this.bed[od] : null;
    if (!b) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.loop = true;
    const hasOd = i === 1 || (!!od && !!this.bed[od]);
    const want = (i === 0 ? 1 - (hasOd ? this.dir.mix : 0) : this.dir.mix) * (BED_GAIN[i === 0 ? deck.song : od] || 1);
    g.gain.value = 0; g.gain.setTargetAtTime(want, when, late ? MIX_TC : 0.25);
    src.connect(g); g.connect(deck.bus);
    const r = this.dir.clock.rate(when);
    if (r !== 1) src.playbackRate.setValueAtTime(r, when);
    let off = 0;
    if (late && deck.src[0]) { const p = this.dir.clock.pos(when); off = p > 0 ? p % b.duration : 0; }
    src.start(when, off);
    deck.src[i] = src; deck.gain[i] = g;
    deck.mix = late ? -1 : this.dir.mix;          // (a late overdrive bed: the cruise bed is set again next frame)
  }

  /** A layer that was still being rendered when its tune started comes in where the others have got to. */
  _join(song, i) {
    const deck = this.deck;
    if (!deck || deck.bed || deck.song !== song || this.dir.song !== song || deck.src[i] || !this.ctx) return;
    try {
      const clock = this.dir.clock, len = songSecs(SONGS[song]);
      let when = this.ctx.currentTime + 0.05, pos = clock.pos(when);
      if (pos < 0) { when = clock.when(when, 0); pos = 0; }           // (the tune has not begun yet: begin with it)
      const src = this._source(deck, i, when, ((pos % len) + len) % len, true);
      const r = clock.rate(when);
      if (r !== 1 || when < clock.t1) {
        src.playbackRate.setValueAtTime(r, when);
        if (when < clock.t1) src.playbackRate.linearRampToValueAtTime(clock.r1, clock.t1);
      }
      this.stats.joined++;
    } catch (e) { this._err(e, 'join'); }
  }

  _stop(how, at) {
    const deck = this.deck;
    if (!deck) return;
    this.deck = null;
    const g = deck.bus.gain;
    let end;
    g.cancelScheduledValues(at);
    if (how === 'tape') {
      // like a record with the power pulled: it slows, it sinks, it stops
      end = at + TAPE_SECS + 0.05;
      const r0 = this.dir.clock.rate(at);
      for (const s of deck.src) if (s) { s.playbackRate.cancelScheduledValues(at); s.playbackRate.setValueAtTime(r0, at); s.playbackRate.linearRampToValueAtTime(0.45, at + TAPE_SECS); }
      g.setTargetAtTime(0, at + TAPE_SECS * 0.3, TAPE_SECS * 0.15);
    } else if (how === 'record') {
      // a dud: the record slows to RECORD_RATE in RECORD_SECS, and then it is gone
      end = at + RECORD_SECS + 0.7;
      const r0 = this.dir.clock.rate(at);
      for (const s of deck.src) if (s) { s.playbackRate.cancelScheduledValues(at); s.playbackRate.setValueAtTime(r0, at); s.playbackRate.linearRampToValueAtTime(RECORD_RATE, at + RECORD_SECS); }   // (to 0.55x as written, from 1.18x too)
      g.setTargetAtTime(0, at + RECORD_SECS, 0.12);
    } else if (how === 'cut') { end = at + 0.08; g.setTargetAtTime(0, at, 0.012); } else { end = at + 0.8; g.setTargetAtTime(0, at, 0.15); }
    for (const s of deck.src) if (s) s.stop(end);
    deck.endAt = end + 0.1;
    this.dying.push(deck);
  }

  /** shift: semitones up or down; rate: how fast the tune it is played over is going (1: as written). */
  _sting(name, at, shift, rate) {
    if (name === 'finish') {
      // the recorded run-finish stinger: as recorded, through the ending's bus
      const fb = this.bed.finish;
      if (!fb) { this.stats.missed++; return; }
      const ctx = this.ctx, src = ctx.createBufferSource(), when = Math.max(at, ctx.currentTime), g = ctx.createGain();
      src.buffer = fb; g.gain.value = BED_GAIN.finish;
      const eg = this.endBus.gain;
      eg.cancelScheduledValues(when); eg.setValueAtTime(1, when);
      src.connect(g); g.connect(this.endBus); src.ownGain = g;
      this.endSrc = src;
      src.onended = this._ended;
      src.start(when);
      return;
    }
    const b = this.buf.sting[name];
    if (!b) { this.stats.missed++; return; }
    const ctx = this.ctx, src = ctx.createBufferSource(), when = Math.max(at, ctx.currentTime);
    src.buffer = b;
    const r = (shift ? Math.pow(2, shift / 12) : 1) * (rate > 0 ? rate : 1);
    if (r !== 1) src.playbackRate.value = r;
    if (END_HOLD[name] != null) {
      // the ending of a run: through its own bus, opened again in case the last ending was hushed
      const g = this.endBus.gain;
      g.cancelScheduledValues(when); g.setValueAtTime(1, when);
      src.connect(this.endBus);
      this.endSrc = src;
    } else src.connect(this.out);
    src.onended = this._ended;
    src.start(when);
  }

  /** The ending that is playing is faded out and stopped (a new throw does not wait for it). */
  _hush(at) {
    this.endBus.gain.cancelScheduledValues(at);
    this.endBus.gain.setTargetAtTime(0, at, 0.03);
    const src = this.endSrc;
    this.endSrc = null;
    if (src) src.stop(at + 0.2);
  }

  _cmd(c) {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      if (c.op === 'start') this._start(c.name, c.at);
      else if (c.op === 'stop') this._stop(c.name, Math.max(c.at, now));
      else if (c.op === 'sting') this._sting(c.name, c.at, c.shift, c.to);
      else if (c.op === 'hush') this._hush(Math.max(c.at, now));
      else if (c.op === 'rate') {
        // (1.33: beds as well: the chase speeds up, pitch and all, like an arcade racer's)
        const d = this.deck;
        if (!d) return;
        const at = Math.max(c.at, now), r0 = this.dir.clock.r0;
        for (const s of d.src) if (s) { s.playbackRate.cancelScheduledValues(at); s.playbackRate.setValueAtTime(r0, at); s.playbackRate.linearRampToValueAtTime(c.to, at + c.secs); }
      } else if (c.op === 'slam') {
        // a landing: the muffle is gone at once (no glide)
        const f = this.lp.frequency, at = Math.max(c.at, now);
        f.cancelScheduledValues(at); f.setValueAtTime(DRY_HZ, at);
        this.lpNow = DRY_HZ;
      } else if (c.op === 'duck') {
        const d = this.deck;
        if (!d) return;
        const g = d.bus.gain, at = Math.max(c.at, now);
        g.cancelScheduledValues(at);
        g.setTargetAtTime(0.45, at, 0.015);
        g.setTargetAtTime(1, at + 0.25, 0.18);
      }
    } catch (e) { this._err(e, c.op); }
  }

  // ------------------------------------------------------------------------------------------------ the game's side

  /**
   * Every frame. dt: real seconds. sig: { scene, speed, air, fire, water } (see Director.update); the same object
   * may be passed every time.
   */
  update(dt, sig) {
    const sfx = this.sfx;
    if (!sfx || !sfx.ok || !sfx.ctx) return;
    if (sfx.ctx !== this.ctx) { if (!this._attach()) return; this._kick(); this._beds(); }
    const ctx = this.ctx, now = ctx.currentTime, dir = this.dir;
    // (a tune that has faded out is unplugged, whether or not the music is still on)
    if (this.dying.length && now >= this.dying[0].endAt) { const old = this.dying.shift(); try { old.bus.disconnect(); if (old.trim) old.trim.disconnect(); } catch (e) { /* (gone) */ } }
    const live = this._live();
    this._seen = now;
    if (!live) return;
    dir.update(dt, now, sig);
    dir.drain(this._do);
    const d = this.deck;
    if (dir.song && !JOB_SONGS.has(dir.song) && !this.needed.has(dir.song) && this.bedState[dir.song] !== 2) this._need(dir.song);
    if (d && d.song === dir.song) {
      if (dir.trim !== this.trimNow) { this.trimNow = dir.trim; try { d.trim.gain.setTargetAtTime(dir.trim, now, TRIM_TC); } catch (e) { this._err(e, 'trim'); } }
      if (d.bed && dir.mix !== d.mix) {
        d.mix = dir.mix;
        try {
          // (with no overdrive bed there is nothing to cross into: the cruise bed stays up)
          if (d.gain[0]) d.gain[0].gain.setTargetAtTime((1 - (d.gain[1] ? dir.mix : 0)) * (BED_GAIN[d.song] || 1), now, MIX_TC);
          if (d.gain[1]) d.gain[1].gain.setTargetAtTime(dir.mix * (BED_GAIN[OD_BED[d.song]] || 1), now, MIX_TC);
        } catch (e) { this._err(e, 'mix'); }
      }
    }
    if (d && !d.bed && d.song === dir.song) {
      const want = dir.gains;
      for (let i = 0; i < d.src.length; i++) {
        const w = want[i];
        if (w === d.target[i] || !d.gain[i]) continue;
        try { d.gain[i].gain.setTargetAtTime(w, now, w > d.target[i] ? IN : OUT); } catch (e) { this._err(e, 'layer'); }
        d.target[i] = w;
      }
    }
    if (dir.hp !== this.hpNow) { this.hpNow = dir.hp; try { this.hp.frequency.setTargetAtTime(dir.hp, now, 0.07); } catch (e) { this._err(e, 'hp'); } }
    if (dir.lp !== this.lpNow) { const down = dir.lp < this.lpNow; this.lpNow = dir.lp; try { this.lp.frequency.setTargetAtTime(dir.lp, now, down ? 0.12 : 0.08); } catch (e) { this._err(e, 'lp'); } }
  }

  /**
   * Is there music to direct? Not when it is off, and not while the audio clock stands still (the system has paused
   * the sound): everything decided then would be given the same moment, and all of it would play at once when the
   * sound came back. What happens meanwhile is let go; when the clock runs again the tune of the moment is played.
   * (Both signs are asked for: a context that is rendering to memory, as the checking tool's does, says "suspended"
   * every time the page gets a word in, with its clock moving on between; and a running one may hand out the same
   * time to two frames in a row.)
   */
  _live() {
    const c = this.ctx;
    return !!c && this.vol > 0 && !(c.state !== 'running' && c.currentTime === this._seen);
  }

  /** Something happened on the hill: 'small', 'fire', 'animal', 'big'. */
  bump(kind) {
    if (!this._live()) return;
    this.dir.bump(kind, this.ctx.currentTime);
    this.dir.drain(this._do);
  }

  /** The run is over: 'fanfare', 'button', 'sad' or 'none'. */
  finish(how) {
    if (!this._live()) return;
    // an ending that is not there to be played (not made yet, or it could not be made) is not waited for in silence:
    // the ordinary ending stands in for it, and with none at all the waiting tune comes straight back
    const recorded = how === 'fanfare' && this.bed.finish;
    if (how !== 'none' && how !== 'dud' && !recorded && !this.buf.sting[how]) how = this.buf.sting.button ? 'button' : 'none';
    this.dir.finish(how, this.ctx.currentTime);
    this.dir.drain(this._do);
  }

  /** The music setting: 0 off, 0.5 half, 1 full. Off means off: nothing plays, and nothing is rendered until it is turned on. */
  setVolume(v) {
    const was = this.vol;
    this.vol = v > 0 ? Math.min(1, v) : 0;
    if (!this.ctx) { if (this.sfx && this.sfx.ok) this._attach(); if (!this.ctx) return; }
    const now = this.ctx.currentTime;
    try { this.out.gain.setTargetAtTime(this.shown ? this.vol * MUSIC_BASE : 0, now, 0.05); } catch (e) { this._err(e, 'volume'); }
    if (this.vol <= 0 && was > 0) { this._stop('fade', now); this.dir.lost(); }
    if (this.vol > 0 && was <= 0) { this.dir.lost(); this._kick(); this._beds(); }
  }

  /** A voice line is playing for secs: the tune dips under it and comes back. */
  duck(secs) {
    const d = this.deck;
    if (!d || !this.ctx || !(secs > 0)) return;
    try {
      const g = d.bus.gain, now = this.ctx.currentTime;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(0.5, now, 0.04);
      g.setTargetAtTime(1, now + Math.min(4, secs), 0.25);
    } catch (e) { this._err(e, 'duck'); }
  }

  /** The page was hidden or shown. Hidden: silent at once (Android may or may not pause the audio itself). */
  setVisible(v) {
    this.shown = !!v;
    if (!this.ctx) return;
    try { this.out.gain.setTargetAtTime(this.shown ? this.vol * MUSIC_BASE : 0, this.ctx.currentTime, this.shown ? 0.15 : 0.03); } catch (e) { this._err(e, 'visible'); }
  }

  /** What the music is doing, as plain data (diagnostics panel, tests). */
  report() {
    const dir = this.dir, n = dir.song ? LAYERS[dir.song].length : 0;
    let layers = '';
    for (let i = 0; i < n; i++) layers += (dir.gains[i] ? '1' : '0') + (this.deck && this.deck.src[i] ? '' : '?');
    return {
      volume: this.vol, tune: dir.song || 'none', scene: dir.scene, layers, level: +dir.level.toFixed(2), rate: dir.rate,
      thin: dir.hp > 100, wet: dir.lp < 5000, lp: dir.lp, theme: dir.theme, od: dir.od, mix: dir.mix, trim: dir.trim,
      ready: this.stats.ready, of: JOBS.length, failed: this.stats.failed, busy: this.busy,
      mb: +(this.stats.bytes / 1048576).toFixed(1), renderMs: Math.round(this.stats.renderMs), setupMs: Math.round(this.stats.setupMs),
      starts: dir.stats.starts, stings: dir.stats.stings, missed: this.stats.missed, joined: this.stats.joined,
      errors: this.stats.errors, lastError: this.stats.lastError,
      beds: Object.keys(this.bedUrl).map((k) => k + ':' + (['-', 'loading', 'ready', 'failed'][this.bedState[k] || 0])).join(' '),
      bed: !!(this.deck && this.deck.bed),
    };
  }
}
