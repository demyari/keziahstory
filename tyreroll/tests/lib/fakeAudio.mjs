// A stand-in for the Web Audio API, enough to test the sound module in Node.
// Like the real thing: AudioParams throw on a value that is not finite, a context can be
// 'suspended' | 'running' | 'interrupted' | 'closed', and resume() returns a promise.

class Param {
  constructor(v = 0) { this.value = v; this.last = v; this.events = 0; this.evs = []; }
  _chk(...vals) { for (const v of vals) if (!Number.isFinite(v)) throw new TypeError('non-finite AudioParam value'); this.events++; return this; }
  _ev(kind, v, t) { this.evs.push({ kind, v, t }); }
  setValueAtTime(v, t) { this._chk(v, t); this.last = v; this._ev('set', v, t); return this; }
  linearRampToValueAtTime(v, t) { this._chk(v, t); this._ev('lin', v, t); return this; }
  exponentialRampToValueAtTime(v, t) { if (v === 0) throw new RangeError('zero target'); this._chk(v, t); this._ev('exp', v, t); return this; }
  setTargetAtTime(v, t, c) { this._chk(v, t, c); this.target = v; this._ev('target', v, t); return this; }
  // like the real thing: every event at or after t is removed
  cancelScheduledValues(t) { this._chk(t); this.evs = this.evs.filter((e) => e.t < t); return this; }
  /** What the value settles at around time t: the latest event at or before t (a ramp or target counts as arrived). */
  valueAt(t) {
    let best = null;
    for (const e of this.evs) if (e.t <= t && (!best || e.t >= best.t)) best = e;
    return best ? best.v : this.value;
  }
  /** The largest value any event asks for. */
  peak() { let m = 0; for (const e of this.evs) if (e.v > m) m = e.v; return m; }
}

/** Can sound get from node `from` to node `to` through the connections made? */
export function reaches(from, to, seen = new Set()) {
  if (from === to) return true;
  if (!from || seen.has(from)) return false;
  seen.add(from);
  return (from.out || []).some((n) => reaches(n, to, seen));
}

/** Does this node (through any chain) drive an AudioParam, as a vibrato oscillator does? */
function drives(from, seen = new Set()) {
  if (!from || seen.has(from)) return false;
  if (from instanceof Param) return true;
  seen.add(from);
  return (from.out || []).some((n) => drives(n, seen));
}

class Node {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.out = []; ctx.nodes.push(this); }
  connect(to) { this.out.push(to); return to; }
  disconnect() { this.out.length = 0; }
}

export class FakeAudioContext {
  static made = 0;
  static failNext = 0;          // make the next n constructions throw
  static startState = 'running';
  constructor(opts = {}) {
    if (FakeAudioContext.failNext > 0) { FakeAudioContext.failNext--; throw new Error('no audio device'); }
    FakeAudioContext.made++;
    this.opts = opts;
    this.state = FakeAudioContext.startState;
    this.sampleRate = 48000; this.currentTime = 0; this.baseLatency = 0.01; this.outputLatency = 0.04;
    this.nodes = []; this.started = []; this.resumeCalls = 0;
    this.resumeMode = 'ok';     // 'ok' | 'reject' | 'stay'
    this.listeners = {};
    this.destination = new Node(this, 'destination');
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  _set(state) { this.state = state; for (const fn of this.listeners.statechange || []) fn({ type: 'statechange' }); if (this.onstatechange) this.onstatechange(); }
  resume() {
    this.resumeCalls++;
    if (this.resumeMode === 'reject') return Promise.reject(new Error('InvalidStateError: interrupted'));
    if (this.resumeMode === 'stay') return Promise.resolve();
    return Promise.resolve().then(() => { if (this.state !== 'closed') this._set('running'); });
  }
  suspend() { this.suspendCalls = (this.suspendCalls || 0) + 1; return Promise.resolve().then(() => { if (this.state !== 'closed') this._set('suspended'); }); }
  createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
  createDynamicsCompressor() { const n = new Node(this, 'compressor'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0); return n; }
  createBiquadFilter() { const n = new Node(this, 'biquad'); n.type = 'lowpass'; n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); return n; }
  createStereoPanner() { const n = new Node(this, 'panner'); n.pan = new Param(0); return n; }
  createWaveShaper() { const n = new Node(this, 'shaper'); n.curve = null; return n; }
  createBuffer(ch, len, rate) { this.buffersMade = (this.buffersMade || 0) + 1; const data = Array.from({ length: ch }, () => new Float32Array(len)); return { length: len, sampleRate: rate, numberOfChannels: ch, duration: len / rate, getChannelData: (c) => data[c] }; }
  _source(kind) {
    const n = new Node(this, kind);
    n.onended = null;
    n.start = (t = 0, offset = 0) => { n.offset = offset; if (!Number.isFinite(t)) throw new TypeError('non-finite start'); n.startedAt = t; this.started.push(n); };
    n.stop = (t = 0) => { if (!Number.isFinite(t)) throw new TypeError('non-finite stop'); n.stoppedAt = t; };
    return n;
  }
  createBufferSource() { const n = this._source('buffer'); n.buffer = null; n.loop = false; n.playbackRate = new Param(1); return n; }
  createOscillator() { const n = this._source('osc'); n.type = 'sine'; n.frequency = new Param(440); n.detune = new Param(0); n.setPeriodicWave = (w) => { if (!w || !w.imag) throw new TypeError('not a PeriodicWave'); n.type = 'custom'; n.wave = w; }; return n; }
  createPeriodicWave(real, imag) { if (real.length !== imag.length || real.length < 2) throw new RangeError('bad wave'); return { real, imag }; }
  /** sources started since the last call (the loops started at build time are skipped by calling this once first) */
  takeStarted() { const s = this.started; this.started = []; return s; }
}

/** Offline rendering: the same node factories; startRendering() hands back a buffer of the asked-for length. */
export class FakeOfflineAudioContext extends FakeAudioContext {
  static rendered = 0;
  static mode = 'ok';           // 'ok' | 'reject' | 'throw' (the constructor throws)
  static plan = null;           // optional (n) => 'ok' | 'reject' for the n-th rendering asked for (0-based)
  static asked = 0;
  constructor(channels, length, sampleRate) {
    if (FakeOfflineAudioContext.mode === 'throw') throw new Error('offline rendering is not supported');
    super({});
    FakeAudioContext.made--;
    this.state = 'suspended'; this.length = length; this.sampleRate = sampleRate; this.channels = channels;
  }
  startRendering() {
    const n = FakeOfflineAudioContext.asked++;
    if (FakeOfflineAudioContext.mode === 'reject') return Promise.reject(new Error('render failed'));
    if (FakeOfflineAudioContext.plan && FakeOfflineAudioContext.plan(n) === 'reject') return Promise.reject(new Error('render failed'));
    FakeOfflineAudioContext.rendered++;
    const buf = this.createBuffer(this.channels, this.length, this.sampleRate);
    buf.sources = this.started.length;       // what the recipe started, for the tests
    // ... and how many of them can be heard (a wobble that drives another node's setting counts: it is heard through that node)
    buf.heard = this.started.filter((src) => reaches(src, this.destination) || drives(src)).length;
    return Promise.resolve(buf);
  }
}
