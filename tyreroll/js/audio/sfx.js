// Tyre Roll: Awhitu — synthesised sound effects (WebAudio only, no files).
//
//   const sfx = new Sfx();
//   window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
//   per frame: sfx.rolling(speedMps, groundId, airborne); sfx.wind(airborne ? speedMps : 0);
//   one-shots: thud(i) twang(i) crack(i) baa() moo() clang(i) splash(i) whoosh(i) ding() cheer()
// No public method throws. A sound that cannot play is counted in sfx.stats, never silently lost.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// A number the audio engine can take: physics can hand over NaN or Infinity, and an AudioParam throws on those.
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const unit = (v, fallback, lo = 0.1, hi = 1) => clamp(num(v, fallback), lo, hi);
const WAIT_MS = 300;     // a sound asked for while audio was paused is still worth playing this long afterwards
const SPEAKER_HZ = 130;  // a phone speaker plays next to nothing below here

export class Sfx {
  /**
   * @param {object} [o]
   * @param {number} [o.volume]
   * @param {Function} [o.AudioContextClass]  for tests and offline rendering; the browser's own by default
   * @param {object} [o.context]              an existing (for example offline) context to play into
   */
  constructor({ volume = 0.9, AudioContextClass = null, context = null } = {}) {
    this.ctx = null;
    this.muted = false;
    this.volume = volume;
    this.ok = false;
    this.offline = !!context;      // rendering to a buffer: the context is not "running" until it renders
    this._lastShot = {};
    this._groundId = '';
    this._AC = AudioContextClass || ((typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext)) || null;
    this._given = context;
    this._visible = true;
    this._watch = 0;
    this._waiting = [];            // sounds asked for while audio was paused
    this._resuming = false;
    this._now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    // what has happened to the audio, for the diagnostics panel: nothing here is hidden
    this.stats = { played: 0, late: 0, dropped: 0, errors: 0, resumes: 0, resumeFails: 0, createFails: 0, lastError: '', lastState: '' };
    this._create();
  }

  _create() {
    if (!this._AC && !this._given) return false;
    try {
      this.ctx = this._given || new this._AC({ latencyHint: 'interactive' });
      this._build();
      this.ok = true;
      this.stats.lastState = this.ctx.state;
      if (!this.offline) {
        const on = () => this._onState();
        if (this.ctx.addEventListener) this.ctx.addEventListener('statechange', on); else this.ctx.onstatechange = on;
      }
      return true;
    } catch (e) {
      this.ctx = null;
      this.ok = false;
      this.stats.createFails++;
      this.stats.lastError = 'create: ' + (e && e.message || e);
      return false;
    }
  }

  _build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    // Bass a phone speaker cannot play would still push the compressor down and take the audible part with it,
    // so it is cut before the compressor.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = SPEAKER_HZ;
    hp.Q.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.master.connect(hp);
    hp.connect(comp);
    comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    // Low tones (thuds, booms, the tread) go through a shaper that adds their harmonics, so their weight is heard
    // an octave or two up even where the fundamental is not.
    this.lowBus = ctx.createGain();
    this.lowBus.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(2.6 * x) * 0.8 + 0.25 * x * x - 0.08; }
    shaper.curve = curve;
    this.lowOut = ctx.createGain();
    this.lowOut.gain.value = 0.85;
    this.lowBus.connect(shaper);
    shaper.connect(this.lowOut);
    this.lowOut.connect(this.sfxBus);

    // Shared noise buffers (white + brown), 2 s each.
    const len = Math.floor(ctx.sampleRate * 2);
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const r = Math.random() * 2 - 1;
      w[i] = r;
      last = (last + 0.02 * r) / 1.02;
      b[i] = last * 3.5;
    }

    // Continuous rolling loop: noise -> bandpass (texture) + brown -> lowpass (rumble), both gated by rollGain.
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    this.rollGain.connect(this.sfxBus);

    const n1 = this._loopSource(this.white);
    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.value = 600;
    this.rollFilter.Q.value = 0.8;
    this.texGain = ctx.createGain();
    this.texGain.gain.value = 0.25;
    n1.connect(this.rollFilter).connect(this.texGain).connect(this.rollGain);

    const n2 = this._loopSource(this.brown);
    this.rumbleFilter = ctx.createBiquadFilter();
    this.rumbleFilter.type = 'lowpass';
    this.rumbleFilter.frequency.value = 260;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0.9;
    n2.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.rollGain);

    // Tread "thump": a low oscillator amplitude-modulated at the wheel rotation rate, through the harmonic shaper.
    this.treadOsc = ctx.createOscillator();
    this.treadOsc.type = 'triangle';
    this.treadOsc.frequency.value = 70;
    this.treadAM = ctx.createGain();
    this.treadAM.gain.value = 0;
    this.treadLfo = ctx.createOscillator();
    this.treadLfo.frequency.value = 2;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.12;
    this.treadLfo.connect(lfoDepth).connect(this.treadAM.gain);
    this.treadRoll = ctx.createGain();     // the tread follows the rolling volume, but takes the shaper's path
    this.treadRoll.gain.value = 0;
    this.treadOsc.connect(this.treadAM).connect(this.treadRoll).connect(this.lowBus);
    this.treadOsc.start();
    this.treadLfo.start();

    // Wind loop (airborne).
    const n3 = this._loopSource(this.white);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 1.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    n3.connect(this.windFilter).connect(this.windGain).connect(this.sfxBus);
  }

  _loopSource(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = Math.random();
    s.start(0, Math.random() * 1.5);
    return s;
  }

  // ---------- keeping the audio alive ----------
  // Android can pause a page's audio at any time: the app goes to the background, a call comes in, another app
  // takes the speaker. The context then sits in 'suspended' or 'interrupted' until someone asks for it back.
  // Everything that shows the player is here asks: any touch, the page becoming visible, the app resuming,
  // a message from the other player, a sound being wanted, and a once-a-second check from the frame loop.

  /**
   * Make sure the audio is running, or ask for it back. Cheap to call often. Returns true if it is running now.
   * @param {string} [why]   for the diagnostics
   * @param {boolean} [force] ask again even if an earlier request has not been answered yet
   */
  ensureRunning(why = '', force = false) {
    if (this.offline) return true;
    if (!this.ok || this.ctx.state === 'closed') { if (!this._create()) return false; }
    if (this.ctx.state === 'running') return true;
    if (this._resuming && !force) return false;
    this._resuming = true;
    this.stats.resumes++;
    let p;
    try { p = this.ctx.resume(); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(
      () => { this._resuming = false; if (this.ctx && this.ctx.state === 'running') this._flush(); },
      (e) => { this._resuming = false; this.stats.resumeFails++; this.stats.lastError = `resume (${why}): ` + (e && e.message || e); },
    );
    return false;
  }

  _onState() {
    const st = this.ctx.state;
    this.stats.lastState = st;
    if (st === 'running') this._flush();
    else if (st !== 'closed' && this._visible) this.ensureRunning('statechange');
  }

  /** The page was hidden or shown. Hidden: stop asking (the system has paused us on purpose). Shown: ask at once. */
  setVisible(visible) {
    this._visible = !!visible;
    if (this._visible) this.ensureRunning('visible', true);
  }

  /** Call every frame with the real frame time: once a second, checks the audio is still running. */
  tick(dt) {
    if (!this._visible || this.offline) return;
    this._watch += dt;
    if (this._watch < 1) return;
    this._watch = 0;
    if (!this.ok || this.ctx.state !== 'running') this.ensureRunning('watchdog', true);
    this._expire();
  }

  _expire() {
    if (!this._waiting.length) return;
    const now = this._now();
    while (this._waiting.length && now - this._waiting[0].at > WAIT_MS) { this._waiting.shift(); this.stats.dropped++; }
  }

  _flush() {
    if (!this._waiting.length) return;
    const q = this._waiting, now = this._now();
    this._waiting = [];
    for (const w of q) {
      if (now - w.at > WAIT_MS) { this.stats.dropped++; continue; }   // too late to mean anything
      this.stats.late++;
      this._fire(w.name, w.minGap, w.fn);
    }
  }

  _err(e, where = '') {
    this.stats.errors++;
    this.stats.lastError = (where ? where + ': ' : '') + (e && e.message || e);
  }

  /** What the audio is doing, as plain data (diagnostics panel, tests). */
  report() {
    const c = this.ctx, ms = (v) => (Number.isFinite(v) ? Math.round(v * 1000) : null);
    return {
      ok: this.ok, state: c ? c.state : 'none', muted: this.muted, visible: this._visible,
      sampleRate: c ? c.sampleRate : 0, baseLatencyMs: c ? ms(c.baseLatency) : null, outputLatencyMs: c ? ms(c.outputLatency) : null,
      time: c ? +c.currentTime.toFixed(2) : 0, waiting: this._waiting.length, ...this.stats,
    };
  }

  /** Call from a user gesture (pointerdown / pointerup / touchend / keydown). Safe to call repeatedly. */
  unlock() {
    this.ensureRunning('gesture');
    if (!this.ok || this._unlocked) return;
    try {
      // some browsers only start audio from a sound made inside a gesture: a silent blip, once
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      g.gain.value = 0;
      o.connect(g).connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + 0.02);
      this._unlocked = true;
    } catch (e) { this._err(e, 'unlock'); }
  }

  setMuted(m) {
    this.muted = !!m;
    if (!this.ok) return;
    try { this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); } catch (e) { this._err(e, 'mute'); }
  }

  setVolume(v) {
    this.volume = unit(v, 0.9, 0, 1);
    this.setMuted(this.muted);
  }

  /** Pause all continuous loops (end of run / menus). */
  silence() {
    this.rolling(0, '', true);
    this.wind(0);
  }

  get _live() {
    return this.ok && !this.muted && (this.offline || this.ctx.state === 'running');
  }

  /** Continuous rolling sound. speed m/s, groundId e.g. 'pasture'|'gravelRoad'|'mud', airborne bool. Call each frame. */
  rolling(speed, groundId = 'pasture', airborne = false, wheelRadius = 0.4) {
    if (!this.ok) return;
    try {
      const t = this.ctx.currentTime;
      const s = Math.max(0, num(speed, 0));
      wheelRadius = num(wheelRadius, 0.4);
      const g = String(groundId || '').toLowerCase();
      let bright = 1, rumble = 1, tex = 0.25;
      if (/seal|tarmac|asphalt/.test(g)) { bright = 2.2; tex = 0.18; rumble = 0.7; }
      else if (/gravel|road|metal|rock/.test(g)) { bright = 2.8; tex = 0.55; rumble = 0.9; }
      else if (/mud|swamp|sand/.test(g)) { bright = 0.45; tex = 0.35; rumble = 1.2; }
      else if (/long|scrub|gorse|bush/.test(g)) { bright = 1.4; tex = 0.45; rumble = 0.8; }
      else if (/water/.test(g)) { bright = 0.6; tex = 0.6; rumble = 0.3; }
      const vol = airborne ? 0 : clamp(s / 14, 0, 1) * 0.55;
      this.rollGain.gain.setTargetAtTime(vol, t, airborne ? 0.02 : 0.08);
      this.rollFilter.frequency.setTargetAtTime(clamp((250 + s * 45) * bright, 80, 9000), t, 0.1);
      this.texGain.gain.setTargetAtTime(tex, t, 0.15);
      this.rumbleFilter.frequency.setTargetAtTime(clamp(180 + s * 18, 180, 900), t, 0.1);   // kept where a phone speaker can play it
      this.rumbleGain.gain.setTargetAtTime(rumble, t, 0.15);
      const rot = s / (2 * Math.PI * Math.max(0.1, wheelRadius));
      this.treadLfo.frequency.setTargetAtTime(clamp(rot, 0.2, 40), t, 0.1);
      this.treadAM.gain.setTargetAtTime(airborne ? 0 : clamp(s / 20, 0, 0.2), t, 0.1);
      this.treadRoll.gain.setTargetAtTime(vol, t, airborne ? 0.02 : 0.08);
      this.treadOsc.frequency.setTargetAtTime(clamp(60 + s * 3, 60, 180), t, 0.1);
    } catch (e) { this._err(e, 'rolling'); }
  }

  /** Wind rush; pass airborne speed (m/s) or 0. */
  wind(speed) {
    if (!this.ok) return;
    try {
      const t = this.ctx.currentTime;
      const s = Math.max(0, num(speed, 0));
      this.windGain.gain.setTargetAtTime(clamp(s / 30, 0, 0.5), t, 0.12);
      this.windFilter.frequency.setTargetAtTime(clamp(300 + s * 40, 200, 3000), t, 0.2);
    } catch (e) { this._err(e, 'wind'); }
  }

  // ---------- one-shot helpers ----------
  _rate(name, minGap) {
    const now = this.ctx.currentTime;
    const last = this._lastShot[name];
    if (last !== undefined && now - last < minGap) return false;     // (never the first time: the clock starts at 0)
    this._lastShot[name] = now;
    return true;
  }

  _env(gainNode, t, peak, attack, decay) {
    const g = gainNode.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + attack);
    g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _noise(t, dur, { type = 'bandpass', freq = 1000, q = 1, peak = 0.5, attack = 0.002, brown = false, freqEnd = null } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = brown ? this.brown : this.white;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    this._env(g, t, peak, attack, dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + attack + dur + 0.05);
    return src;
  }

  _tone(t, dur, { type = 'sine', freq = 440, freqEnd = null, peak = 0.3, attack = 0.005, dest = null } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    this._env(g, t, peak, attack, dur);
    // a low tone's weight is carried by its harmonics on a small speaker
    o.connect(g).connect(dest || (freq < 170 ? this.lowBus : this.sfxBus));
    o.start(t);
    o.stop(t + attack + dur + 0.05);
    return o;
  }

  _shot(name, minGap, fn) {
    if (!this.ok && !this.ensureRunning('sound')) { if (!this.ok) return; }
    if (this.muted) return;
    if (!this.offline && this.ctx.state !== 'running') {
      // audio is paused: ask for it back, and keep the sound for a moment in case it returns in time
      if (this._waiting.length < 8) this._waiting.push({ name, minGap, fn, at: this._now() }); else this.stats.dropped++;
      this.ensureRunning('sound');
      return;
    }
    this._fire(name, minGap, fn);
  }

  _fire(name, minGap, fn) {
    try {
      if (!this._rate(name, minGap)) return;
      fn(this.ctx.currentTime + 0.005);
      this.stats.played++;
    } catch (e) { this._err(e, name); }   // audio never throws into the game, but it does not hide the failure
  }

  /** Bounce / landing thud. intensity 0..1 */
  thud(intensity = 0.5) {
    const k = unit(intensity, 0.5, 0.05, 1);
    this._shot('thud', 0.05, (t) => {
      this._tone(t, 0.18 + 0.2 * k, { freq: 90 + 40 * k, freqEnd: 38, peak: 0.6 * k + 0.15 });
      this._noise(t, 0.12 + 0.1 * k, { type: 'lowpass', freq: 500 + 900 * k, peak: 0.35 * k + 0.05, brown: true });
      // the knock of the carcass: the part of a thud a small speaker can play
      this._tone(t, 0.07 + 0.05 * k, { type: 'triangle', freq: 260 + 120 * k, freqEnd: 140, peak: 0.3 * k + 0.06, attack: 0.002 });
    });
  }

  /** Fence-wire twang: Karplus-Strong plucked string rendered into a small buffer. */
  twang(intensity = 0.6) {
    const k = unit(intensity, 0.6);
    this._shot('twang', 0.08, (t) => {
      const ctx = this.ctx;
      const sr = ctx.sampleRate;
      const dur = 1.4;
      const f0 = 95 + Math.random() * 60; // tensioned No.8 span
      const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
      const d = buf.getChannelData(0);
      const N = Math.max(2, Math.floor(sr / f0));
      const ring = new Float32Array(N);
      for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
      let idx = 0;
      const decay = 0.996;
      for (let i = 0; i < d.length; i++) {
        const nxt = (idx + 1) % N;
        const v = ring[idx];
        ring[idx] = decay * 0.5 * (v + ring[nxt]);
        d[i] = v;
        idx = nxt;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(1.15, t); // a little pitch drop as the wire relaxes
      src.playbackRate.exponentialRampToValueAtTime(0.92, t + dur);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 70;
      const g = ctx.createGain();
      this._env(g, t, 0.55 * k + 0.1, 0.002, dur);
      src.connect(hp).connect(g).connect(this.sfxBus);
      src.start(t);
      src.stop(t + dur + 0.05);
      // metallic "zing" on top
      this._tone(t, 0.5, { type: 'sawtooth', freq: f0 * 6, freqEnd: f0 * 5, peak: 0.04 * k });
    });
  }

  /** Wooden post snapping. */
  crack(intensity = 0.7) {
    const k = unit(intensity, 0.6);
    this._shot('crack', 0.06, (t) => {
      this._noise(t, 0.06, { type: 'highpass', freq: 1800, peak: 0.7 * k + 0.1 });
      for (let i = 0; i < 4; i++) {
        const tt = t + 0.02 + i * (0.025 + Math.random() * 0.03);
        this._noise(tt, 0.05, { type: 'bandpass', freq: 900 + Math.random() * 1500, q: 3, peak: 0.35 * k });
      }
      this._tone(t, 0.15, { type: 'square', freq: 180, freqEnd: 60, peak: 0.12 * k });
    });
  }

  /** A slightly silly sheep. */
  baa() {
    this._shot('baa', 0.4, (t) => {
      const ctx = this.ctx;
      const dur = 0.75;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f = 310 + Math.random() * 80;
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 1.08, t + 0.15);
      o.frequency.linearRampToValueAtTime(f * 0.92, t + dur);
      const vib = ctx.createOscillator();
      vib.frequency.value = 24; // the bleat
      const vibG = ctx.createGain();
      vibG.gain.value = f * 0.06;
      vib.connect(vibG).connect(o.frequency);
      const amp = ctx.createGain();
      this._env(amp, t, 0.3, 0.04, dur);
      const trem = ctx.createGain();
      trem.gain.value = 0.6;
      const tremLfo = ctx.createOscillator();
      tremLfo.frequency.value = 24;
      const tremD = ctx.createGain();
      tremD.gain.value = 0.4;
      tremLfo.connect(tremD).connect(trem.gain);
      // formants "eh-eh"
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 650; f1.Q.value = 5;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1900; f2.Q.value = 7;
      const mix = ctx.createGain(); mix.gain.value = 2.2;
      o.connect(f1).connect(mix);
      o.connect(f2).connect(mix);
      mix.connect(trem).connect(amp).connect(this.sfxBus);
      [o, vib, tremLfo].forEach((n) => { n.start(t); n.stop(t + dur + 0.1); });
    });
  }

  moo() {
    this._shot('moo', 0.8, (t) => {
      const ctx = this.ctx;
      const dur = 1.3;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(105, t);
      o.frequency.linearRampToValueAtTime(150, t + 0.35);
      o.frequency.linearRampToValueAtTime(95, t + dur);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 6;
      f.frequency.setValueAtTime(300, t);
      f.frequency.linearRampToValueAtTime(900, t + 0.4); // "mmm-OOO"
      f.frequency.linearRampToValueAtTime(350, t + dur);
      const g = ctx.createGain();
      this._env(g, t, 0.35, 0.12, dur);
      o.connect(f).connect(g).connect(this.sfxBus);
      o.start(t);
      o.stop(t + dur + 0.2);
    });
  }

  /** Corrugated iron / woolshed / ute panel. */
  clang(intensity = 0.7) {
    const k = unit(intensity, 0.6);
    this._shot('clang', 0.1, (t) => {
      const base = 140 + Math.random() * 40;
      [1, 2.76, 5.4, 8.93, 13.3].forEach((r, i) => {
        this._tone(t, 1.2 / (1 + i * 0.6), { type: 'sine', freq: base * r, freqEnd: base * r * 0.985, peak: (0.25 * k) / (1 + i * 0.4), attack: 0.001 });
      });
      this._noise(t, 0.25, { type: 'bandpass', freq: 3000, q: 1.5, peak: 0.3 * k });
    });
  }

  splash(intensity = 0.8) {
    const k = unit(intensity, 0.6);
    this._shot('splash', 0.3, (t) => {
      this._noise(t, 0.9 * k + 0.3, { type: 'lowpass', freq: 4000, freqEnd: 400, peak: 0.6 * k + 0.1, attack: 0.01 });
      this._tone(t, 0.25, { freq: 160, freqEnd: 50, peak: 0.4 * k });
      for (let i = 0; i < 8; i++) { // droplets / bubbles
        const tt = t + 0.15 + Math.random() * 0.8;
        this._tone(tt, 0.06, { freq: 600 + Math.random() * 900, freqEnd: 1400 + Math.random() * 800, peak: 0.05 });
      }
    });
  }

  /** Launch whoosh. power 0..1 */
  whoosh(power = 0.7) {
    const k = unit(power, 0.7);
    this._shot('whoosh', 0.2, (t) => {
      this._noise(t, 0.45, { type: 'bandpass', freq: 300, freqEnd: 2200 * k + 400, q: 2, peak: 0.45 * k + 0.1, attack: 0.08 });
    });
  }

  /** Little score ding; pitch rises with level (0..4). */
  ding(level = 0) {
    this._shot('ding', 0.06, (t) => {
      const f = 880 * Math.pow(2, unit(level, 0, 0, 6) / 6);
      this._tone(t, 0.35, { type: 'triangle', freq: f, peak: 0.2, attack: 0.002 });
      this._tone(t, 0.25, { type: 'sine', freq: f * 2.01, peak: 0.06, attack: 0.002 });
    });
  }

  /** Crowd-ish cheer + arpeggio for the result card. */
  cheer(big = false) {
    this._shot('cheer', 0.6, (t) => {
      [0, 4, 7, 12].forEach((s, i) => this._tone(t + i * 0.09, 0.4, { type: 'triangle', freq: 523.25 * Math.pow(2, s / 12), peak: 0.16 }));
      if (big) this._noise(t + 0.1, 1.4, { type: 'bandpass', freq: 1500, q: 0.6, peak: 0.22, attack: 0.25 });
    });
  }

  /**
   * The sounds of the stuff on the hill (stuffData.js `snd`), animals and fire. Unknown names make a soft thud.
   * Each is a few tones and bursts of noise: nothing is loaded.
   */
  play(name, k = 0.7) {
    k = unit(k, 0.7);
    const N = (t, d, o) => this._noise(t, d, o), T = (t, d, o) => this._tone(t, d, o);
    const r = (a, b) => a + Math.random() * (b - a);
    const S = {
      boom: [0.25, (t) => { T(t, 0.9, { freq: 70, freqEnd: 24, peak: 0.9 }); N(t, 0.9, { type: 'lowpass', freq: 2500, freqEnd: 120, peak: 0.9, brown: true }); N(t, 0.25, { type: 'highpass', freq: 900, peak: 0.5 }); }],
      glass: [0.1, (t) => { N(t, 0.2, { type: 'highpass', freq: 3500, peak: 0.6 * k }); for (let i = 0; i < 9; i++) T(t + r(0, 0.5), 0.12, { type: 'triangle', freq: r(2200, 6500), peak: 0.07 }); }],
      china: [0.1, (t) => { N(t, 0.12, { type: 'highpass', freq: 2200, peak: 0.6 * k }); for (let i = 0; i < 5; i++) T(t + r(0, 0.3), 0.15, { type: 'triangle', freq: r(1200, 3200), peak: 0.09 }); }],
      boing: [0.15, (t) => { T(t, 0.5, { type: 'sine', freq: 110, freqEnd: 420, peak: 0.5 }); T(t + 0.02, 0.5, { type: 'triangle', freq: 220, freqEnd: 760, peak: 0.15 }); }],
      splat: [0.08, (t) => { N(t, 0.16, { type: 'lowpass', freq: 1400, freqEnd: 250, peak: 0.6 * k }); T(t, 0.1, { freq: 220, freqEnd: 70, peak: 0.3 }); }],
      squelch: [0.15, (t) => { N(t, 0.3, { type: 'bandpass', freq: 500, freqEnd: 1500, q: 3, peak: 0.5 * k, attack: 0.03 }); T(t + 0.05, 0.18, { freq: 140, freqEnd: 60, peak: 0.25 }); }],
      pop: [0.04, (t) => { for (let i = 0; i < 6; i++) { const tt = t + i * r(0.02, 0.06); T(tt, 0.05, { type: 'square', freq: r(500, 1300), freqEnd: 150, peak: 0.25 }); N(tt, 0.03, { type: 'highpass', freq: 2500, peak: 0.3 }); } }],
      bop: [0.06, (t) => { T(t, 0.14, { freq: 330, freqEnd: 180, peak: 0.4 * k }); }],
      wood: [0.08, (t) => { N(t, 0.08, { type: 'bandpass', freq: 1300, q: 2, peak: 0.6 * k }); for (let i = 0; i < 4; i++) T(t + r(0, 0.25), 0.08, { type: 'square', freq: r(160, 420), freqEnd: 90, peak: 0.12 }); }],
      skittle: [0.05, (t) => { for (let i = 0; i < 3; i++) T(t + i * r(0.03, 0.09), 0.09, { type: 'triangle', freq: r(620, 900), freqEnd: 420, peak: 0.25 }); }],
      tin: [0.1, (t) => { const b = r(180, 240); [1, 2.3, 3.9, 6.1].forEach((m, i) => T(t, 0.6 / (1 + i), { freq: b * m, peak: 0.22 * k / (1 + i * 0.5), attack: 0.001 })); N(t, 0.3, { type: 'bandpass', freq: 2400, q: 1, peak: 0.35 * k }); }],
      bong: [0.15, (t) => { const b = r(62, 78); [1, 2.1, 3.6, 5.2].forEach((m, i) => T(t, 1.6 / (1 + i * 0.7), { freq: b * m, peak: 0.4 * k / (1 + i), attack: 0.002 })); }],
      tank: [0.15, (t) => { [96, 151, 243].forEach((f, i) => T(t, 1.2 / (1 + i * 0.5), { freq: f, peak: 0.35 * k / (1 + i), attack: 0.002 })); }],
      drum: [0.08, (t) => { [130, 212, 345, 520].forEach((f, i) => T(t, 0.7 / (1 + i * 0.6), { freq: f * r(0.97, 1.03), peak: 0.3 * k / (1 + i * 0.6), attack: 0.001 })); }],
      clink: [0.05, (t) => { T(t, 0.2, { type: 'triangle', freq: r(1800, 2600), peak: 0.2 }); T(t + 0.03, 0.15, { type: 'triangle', freq: r(2600, 3400), peak: 0.1 }); }],
      ting: [0.08, (t) => { T(t, 0.9, { freq: r(900, 1300), peak: 0.22, attack: 0.001 }); T(t, 0.5, { freq: r(2300, 2900), peak: 0.08, attack: 0.001 }); }],
      rubber: [0.08, (t) => { T(t, 0.2, { freq: 150, freqEnd: 70, peak: 0.5 * k }); N(t, 0.08, { type: 'lowpass', freq: 600, peak: 0.25, brown: true }); }],
      plastic: [0.08, (t) => { T(t, 0.12, { type: 'triangle', freq: 260, freqEnd: 140, peak: 0.35 * k }); N(t, 0.1, { type: 'bandpass', freq: 900, q: 1.5, peak: 0.3 * k }); }],
      straw: [0.1, (t) => { N(t, 0.3, { type: 'highpass', freq: 2500, peak: 0.25 * k, attack: 0.03 }); }],
      flap: [0.1, (t) => { N(t, 0.25, { type: 'bandpass', freq: 500, freqEnd: 1600, q: 0.8, peak: 0.4 * k, attack: 0.02 }); }],
      swish: [0.1, (t) => { N(t, 0.3, { type: 'bandpass', freq: 1200, freqEnd: 3000, q: 2, peak: 0.25, attack: 0.05 }); }],
      thump: [0.08, (t) => { T(t, 0.22, { freq: 100, freqEnd: 45, peak: 0.5 * k }); T(t, 0.09, { type: 'triangle', freq: 280, freqEnd: 150, peak: 0.25 * k, attack: 0.002 }); }],
      crunch: [0.1, (t) => { for (let i = 0; i < 5; i++) N(t + i * 0.035, 0.06, { type: 'bandpass', freq: r(700, 2200), q: 2, peak: 0.4 * k }); T(t, 0.2, { freq: 120, freqEnd: 50, peak: 0.3 }); }],
      rattle: [0.1, (t) => { for (let i = 0; i < 8; i++) T(t + i * 0.04, 0.05, { type: 'square', freq: r(1500, 3200), peak: 0.06 }); }],
      cans: [0.1, (t) => { for (let i = 0; i < 9; i++) T(t + r(0, 0.5), 0.08, { type: 'triangle', freq: r(900, 2400), freqEnd: 700, peak: 0.12 }); }],
      squeak: [0.1, (t) => { T(t, 0.18, { type: 'sine', freq: 900, freqEnd: 1700, peak: 0.25 }); T(t + 0.2, 0.2, { type: 'sine', freq: 1700, freqEnd: 800, peak: 0.2 }); }],
      bees: [1.0, (t) => { for (let i = 0; i < 3; i++) T(t + i * 0.05, 2.2, { type: 'sawtooth', freq: r(190, 250), freqEnd: r(210, 290), peak: 0.07, attack: 0.3 }); }],
      whistle: [0.5, (t) => { T(t, 0.7, { type: 'square', freq: 2300, freqEnd: 2250, peak: 0.12, attack: 0.02 }); T(t, 0.7, { type: 'square', freq: 2380, peak: 0.08, attack: 0.02 }); }],
      camera: [0.5, (t) => { N(t, 0.03, { type: 'highpass', freq: 4000, peak: 0.7 }); N(t + 0.09, 0.03, { type: 'highpass', freq: 3000, peak: 0.5 }); T(t + 0.12, 0.3, { type: 'sawtooth', freq: 300, freqEnd: 900, peak: 0.05 }); }],
      geyser: [0.4, (t) => { N(t, 1.3, { type: 'bandpass', freq: 800, freqEnd: 4500, q: 0.7, peak: 0.6, attack: 0.08 }); T(t, 0.4, { freq: 60, freqEnd: 140, peak: 0.4 }); }],
      cave: [0.5, (t) => { T(t, 1.2, { freq: 55, freqEnd: 38, peak: 0.5, attack: 0.05 }); for (let i = 1; i < 5; i++) N(t + i * 0.16, 0.14, { type: 'bandpass', freq: 500, q: 2, peak: 0.3 / i }); }],
      ignite: [0.3, (t) => { N(t, 0.7, { type: 'lowpass', freq: 300, freqEnd: 2600, peak: 0.6, attack: 0.12, brown: true }); T(t, 0.4, { freq: 60, freqEnd: 120, peak: 0.3, attack: 0.1 }); }],
      douse: [0.3, (t) => { N(t, 0.9, { type: 'highpass', freq: 3000, freqEnd: 1200, peak: 0.45, attack: 0.01 }); }],
      crackle: [0.25, (t) => { for (let i = 0; i < 6; i++) N(t + r(0, 0.4), 0.025, { type: 'highpass', freq: r(1500, 4000), peak: r(0.15, 0.4) }); }],
      sizzle: [0.4, (t) => { N(t, 0.8, { type: 'highpass', freq: 5000, peak: 0.3, attack: 0.03 }); }],
      timber: [0.3, (t) => { for (let i = 0; i < 7; i++) N(t + i * r(0.03, 0.09), 0.06, { type: 'bandpass', freq: r(700, 2600), q: 3, peak: 0.5 }); T(t + 0.5, 0.5, { freq: 80, freqEnd: 30, peak: 0.7 }); N(t + 0.5, 0.5, { type: 'lowpass', freq: 900, peak: 0.4, brown: true }); }],
      leaves: [0.15, (t) => { N(t, 0.5, { type: 'highpass', freq: 3200, peak: 0.2 * k, attack: 0.05 }); }],
      fireworks: [1.0, (t) => { for (let i = 0; i < 5; i++) { const tt = t + i * 0.42; T(tt, 0.35, { type: 'sine', freq: 500, freqEnd: 2600, peak: 0.1, attack: 0.05 }); N(tt + 0.38, 0.5, { type: 'lowpass', freq: 3000, freqEnd: 300, peak: 0.5 }); for (let j = 0; j < 6; j++) N(tt + 0.5 + r(0, 0.5), 0.02, { type: 'highpass', freq: 3500, peak: 0.2 }); } }],
      // (Greensleeves, as played by every ice-cream van)
      jingle: [2.5, (t) => { [[0, 9], [0.3, 12], [0.9, 14], [1.2, 16], [1.65, 17], [1.8, 16], [2.1, 14], [2.7, 11]].forEach(([d, n]) => T(t + d, 0.45, { type: 'triangle', freq: 440 * Math.pow(2, n / 12), peak: 0.14, attack: 0.005 })); }],
      piano: [0.5, (t) => { [0, 1, 6, 11, 14, 17, 22].forEach((n) => T(t + r(0, 0.04), 1.6, { type: 'triangle', freq: 130.8 * Math.pow(2, n / 12), peak: 0.13, attack: 0.003 })); N(t, 0.1, { type: 'bandpass', freq: 800, peak: 0.4 }); }],
      strings: [0.4, (t) => { [0, 7, 12, 16].forEach((n, i) => T(t + i * 0.03, 0.9, { type: 'sawtooth', freq: 98 * Math.pow(2, n / 12), freqEnd: 98 * Math.pow(2, (n - 5 + i * 3) / 12), peak: 0.07, attack: 0.02 })); N(t, 0.12, { type: 'bandpass', freq: 700, q: 2, peak: 0.35 }); }],
      zap: [0.15, (t) => { for (let i = 0; i < 7; i++) N(t + i * 0.03, 0.025, { type: 'highpass', freq: r(2500, 6000), peak: 0.6 }); T(t, 0.22, { type: 'sawtooth', freq: 110, freqEnd: 95, peak: 0.25 }); T(t, 0.22, { type: 'square', freq: 3100, freqEnd: 900, peak: 0.06 }); }],
      creak: [0.5, (t) => { T(t, 0.8, { type: 'sawtooth', freq: 70, freqEnd: 180, peak: 0.16, attack: 0.1 }); N(t, 0.8, { type: 'bandpass', freq: 300, freqEnd: 900, q: 6, peak: 0.3, attack: 0.1 }); }],
      horn: [0.8, (t) => { T(t, 0.7, { type: 'sawtooth', freq: 233, peak: 0.16, attack: 0.02 }); T(t, 0.7, { type: 'sawtooth', freq: 311, peak: 0.14, attack: 0.02 }); N(t + 0.1, 0.9, { type: 'bandpass', freq: 1800, freqEnd: 500, q: 3, peak: 0.4, attack: 0.05 }); }],
      plane: [0.7, (t) => { T(t, 1.4, { type: 'sawtooth', freq: 92, freqEnd: 84, peak: 0.16 * k, attack: 0.3 }); T(t, 1.4, { type: 'square', freq: 46, peak: 0.1 * k, attack: 0.3 }); N(t, 1.4, { type: 'lowpass', freq: 500, peak: 0.25 * k, attack: 0.3, brown: true }); }],
      zip: [0.5, (t) => { N(t, 1.6, { type: 'bandpass', freq: 900, freqEnd: 2600, q: 5, peak: 0.3, attack: 0.15 }); T(t, 1.6, { type: 'triangle', freq: 400, freqEnd: 950, peak: 0.05, attack: 0.2 }); }],
      // animals and people
      snort: [0.4, (t) => { N(t, 0.25, { type: 'bandpass', freq: 240, q: 2, peak: 0.7, attack: 0.02, brown: true }); N(t + 0.3, 0.3, { type: 'bandpass', freq: 200, q: 2, peak: 0.7, attack: 0.02, brown: true }); T(t, 0.6, { type: 'sawtooth', freq: 75, freqEnd: 60, peak: 0.2 }); }],
      warble: [0.3, (t) => { [0, 0.09, 0.18, 0.3, 0.38].forEach((d, i) => T(t + d, 0.1, { type: 'sine', freq: [1300, 1900, 1500, 2200, 1700][i], freqEnd: [1800, 1400, 2100, 1600, 1200][i], peak: 0.12 })); }],
      yell: [0.4, (t) => { T(t, 0.45, { type: 'sawtooth', freq: 320, freqEnd: 520, peak: 0.16, attack: 0.03 }); T(t, 0.45, { type: 'square', freq: 640, freqEnd: 900, peak: 0.04, attack: 0.03 }); N(t, 0.3, { type: 'bandpass', freq: 1400, q: 2, peak: 0.12 }); }],
      bark: [0.4, (t) => { for (let i = 0; i < 2; i++) { T(t + i * 0.22, 0.12, { type: 'sawtooth', freq: 420, freqEnd: 240, peak: 0.25 }); N(t + i * 0.22, 0.1, { type: 'bandpass', freq: 900, q: 1, peak: 0.3 }); } }],
      oink: [0.4, (t) => { T(t, 0.25, { type: 'sawtooth', freq: 180, freqEnd: 420, peak: 0.2 }); T(t + 0.28, 0.3, { type: 'sawtooth', freq: 520, freqEnd: 900, peak: 0.16 }); }],
      bleat: [0.4, (t) => { T(t, 0.45, { type: 'sawtooth', freq: 520, freqEnd: 470, peak: 0.2 }); T(t, 0.45, { type: 'square', freq: 14, peak: 0.01 }); }],
      hum: [0.4, (t) => { T(t, 0.6, { type: 'triangle', freq: 300, freqEnd: 420, peak: 0.2, attack: 0.1 }); }],
      cluck: [0.3, (t) => { for (let i = 0; i < 4; i++) T(t + i * 0.1, 0.06, { type: 'square', freq: r(700, 1000), freqEnd: 500, peak: 0.12 }); T(t + 0.45, 0.25, { type: 'square', freq: 900, freqEnd: 1500, peak: 0.12 }); }],
      quack: [0.3, (t) => { for (let i = 0; i < 3; i++) T(t + i * 0.16, 0.11, { type: 'sawtooth', freq: 620, freqEnd: 420, peak: 0.16 }); }],
      squawk: [0.3, (t) => { T(t, 0.35, { type: 'sawtooth', freq: 1500, freqEnd: 900, peak: 0.14 }); T(t + 0.1, 0.3, { type: 'square', freq: 1900, freqEnd: 1100, peak: 0.06 }); }],
    };
    const e = S[name];
    if (!e) return this.thud(k * 0.6);
    this._shot('p_' + name, e[0], e[1]);
  }

  /** Map a scoring award kind to a sound. */
  forAward(kind, intensity = 0.7) {
    switch (kind) {
      case 'wireTwang': return this.twang(intensity);
      case 'wireBreak': this.twang(1); return this.crack(0.5);
      case 'postHit': return this.thud(0.4);
      case 'postSnap': return this.crack(intensity);
      case 'sheep': return this.baa();
      case 'cow': return this.moo();
      case 'woolshed': case 'ute': case 'letterbox': case 'trough': case 'water_tank': case 'trig':
        return this.clang(intensity);
      case 'splash': return this.splash(intensity);
      default: return this.thud(intensity * 0.6);
    }
  }
}

export default Sfx;
