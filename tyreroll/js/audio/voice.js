// The announcer's voice: the recorded lines (assets/audio/callout_*.mp3, listed in manifest.json under
// audio.kiwi_callouts) decoded once on the sound engine's context and played on top of everything, under the effects
// volume and the mute. Which line and when is decided by callouts.js; this only plays it.
//
// Nothing is fetched until the setting is on and the engine has a context; a line that is not decoded yet, or could
// not be (offline file missing, a browser with no MP3 decoder, Node), is simply not said. While a line plays the
// music dips a little so the words come through.
import { Callouts, COOLDOWN } from './callouts.js';

const LEVEL = 0.75;             // the voice's gain into the engine's master (the clips are loud: about -12 LUFS)
const WAIT = 1.5;               // seconds a line asked for while the sound is suspended waits for it to come back

export class Voice {
  /**
   * @param {object} sfx    the sound engine (sfx.js): its context and master
   * @param {object} [o]
   * @param {boolean} [o.on]          the "Voice callouts" setting
   * @param {object} [o.lines]        id -> url of each clip (from the manifest)
   * @param {object} [o.music]        the music (music.js), dipped while a line plays
   * @param {function} [o.now]        seconds on the page's clock (tests hand in their own)
   */
  constructor(sfx, { on = true, lines = null, music = null, now = null } = {}) {
    this.sfx = sfx;
    this.music = music;
    this.urls = lines || {};
    this.calls = new Callouts({ on, cooldown: COOLDOWN });
    this.buf = Object.create(null);         // id -> AudioBuffer
    this.state = Object.create(null);       // id -> 1 loading, 2 ready, 3 failed
    this.ctx = null; this.gain = null;
    this.playing = null;
    this.pending = null; this.pendingAt = 0;     // a line asked for while the sound was suspended, and when
    this._clock = now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000);
    this.stats = { said: 0, missed: 0, failed: 0, lastLine: '', lastError: '' };
    this._ended = (e) => { if (e.target === this.playing) this.playing = null; try { e.target.disconnect(); } catch (err) { /* (gone) */ } };
  }

  get on() { return this.calls.on; }

  /** The setting: on or off. Turned on, the clips are fetched (once). */
  setOn(on) {
    this.calls.on = !!on;
    if (on) { this.calls.reset(); this.load(); } else this.stop();
  }

  /** Fetch and decode the clips, once each. Safe to call often; does nothing without a context or with the setting off. */
  load() {
    if (!this.calls.on || !this._attach() || typeof fetch !== 'function') return;
    const ctx = this.ctx;
    for (const id of Object.keys(this.urls)) {
      if (this.state[id]) continue;
      this.state[id] = 1;
      fetch(this.urls[id])
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then((ab) => ctx.decodeAudioData(ab))
        .then((b) => { this.buf[id] = b; this.state[id] = 2; })
        .catch((e) => { this.state[id] = 3; this.stats.failed++; this.stats.lastError = id + ': ' + (e && e.message || e); });
    }
  }

  _attach() {
    const sfx = this.sfx;
    if (!sfx || !sfx.ok || !sfx.ctx || !sfx.master) return false;
    if (sfx.ctx === this.ctx && this.gain) return true;
    try {
      this.ctx = sfx.ctx;
      this.gain = this.ctx.createGain();
      this.gain.gain.value = LEVEL;
      this.gain.connect(sfx.master);
      this.playing = null;
    } catch (e) { this.ctx = null; this.gain = null; this.stats.lastError = 'attach: ' + (e && e.message || e); return false; }
    return true;
  }

  /** The clock the cooldown runs on: the page's, always (the audio clock stops while suspended and starts again at 0
   *  on a new context, so the two must never be mixed). */
  _now() { return this._clock(); }

  /** Every frame: a line that waited for the sound to come back is played now, or let go once it is too late. */
  update() {
    const id = this.pending;
    if (!id) return;
    if (this._clock() - this.pendingAt > WAIT) { this.pending = null; this.stats.missed++; return; }
    if (this.sfx && this.sfx._live) { this.pending = null; this._start(id); }
  }

  /** Say a line, if callouts.js allows it now. what: see Callouts.pick. Returns the line said, or null. */
  say(what) { return this._play(this.calls.pick(what, this._now())); }
  launched(power) { return this._play(this.calls.launched(power, this._now())); }
  air(height, airTime) { return this._play(this.calls.air(height, airTime, this._now())); }
  result(gold, best) { return this._play(this.calls.result(gold, best, this._now())); }
  newThrow() { this.calls.newThrow(); }

  _play(id) {
    if (!id) return null;
    this.stats.lastLine = id;
    const b = this.buf[id];
    // (asked for before it is decoded, or on a page with no sound: counted, and the quiet after it still holds)
    if (!b || !this._attach()) { this.stats.missed++; if (!this.state[id]) this.load(); return id; }
    // (the sound is suspended: the line waits a moment for it, as the engine's own sounds do)
    if (!this.sfx._live) { this.pending = id; this.pendingAt = this._clock(); try { this.sfx.ensureRunning('voice'); } catch (e) { /* (asked) */ } return id; }
    this._start(id);
    return id;
  }

  _start(id) {
    const b = this.buf[id];
    if (!b || !this._attach()) { this.stats.missed++; return; }
    try {
      this.stop();
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.connect(this.gain);
      src.onended = this._ended;
      src.start();
      this.playing = src;
      this.stats.said++;
      if (this.music && this.music.duck) this.music.duck(b.duration);
    } catch (e) { this.stats.lastError = 'play: ' + (e && e.message || e); }
  }

  /** Stop the line that is playing (the setting turned off, the page hidden). */
  stop() {
    this.pending = null;
    const s = this.playing;
    this.playing = null;
    if (s) { try { s.stop(); } catch (e) { /* (already stopped) */ } }
  }

  report() {
    let ready = 0;
    for (const k in this.state) if (this.state[k] === 2) ready++;
    return { on: this.calls.on, ready, of: Object.keys(this.urls).length, said: this.stats.said, missed: this.stats.missed,
      failed: this.stats.failed, lastLine: this.stats.lastLine, lastError: this.stats.lastError, playing: !!this.playing };
  }
}
