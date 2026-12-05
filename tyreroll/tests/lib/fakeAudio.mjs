// A stand-in for the Web Audio API, enough to test the sound module in Node.
// Like the real thing: AudioParams throw on a value that is not finite, a context can be
// 'suspended' | 'running' | 'interrupted' | 'closed', and resume() returns a promise.

class Param {
  constructor(v = 0) { this.value = v; this.last = v; this.events = 0; }
  _chk(...vals) { for (const v of vals) if (!Number.isFinite(v)) throw new TypeError('non-finite AudioParam value'); this.events++; return this; }
  setValueAtTime(v, t) { this.last = v; return this._chk(v, t); }
  linearRampToValueAtTime(v, t) { return this._chk(v, t); }
  exponentialRampToValueAtTime(v, t) { if (v === 0) throw new RangeError('zero target'); return this._chk(v, t); }
  setTargetAtTime(v, t, c) { this.target = v; return this._chk(v, t, c); }
  cancelScheduledValues(t) { return this._chk(t); }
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
  createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
  createDynamicsCompressor() { const n = new Node(this, 'compressor'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0); return n; }
  createBiquadFilter() { const n = new Node(this, 'biquad'); n.type = 'lowpass'; n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); return n; }
  createStereoPanner() { const n = new Node(this, 'panner'); n.pan = new Param(0); return n; }
  createWaveShaper() { const n = new Node(this, 'shaper'); n.curve = null; return n; }
  createBuffer(ch, len, rate) { this.buffersMade = (this.buffersMade || 0) + 1; const data = Array.from({ length: ch }, () => new Float32Array(len)); return { length: len, sampleRate: rate, numberOfChannels: ch, duration: len / rate, getChannelData: (c) => data[c] }; }
  _source(kind) {
    const n = new Node(this, kind);
    n.start = (t = 0) => { if (!Number.isFinite(t)) throw new TypeError('non-finite start'); n.startedAt = t; this.started.push(n); };
    n.stop = (t = 0) => { if (!Number.isFinite(t)) throw new TypeError('non-finite stop'); n.stoppedAt = t; };
    return n;
  }
  createBufferSource() { const n = this._source('buffer'); n.buffer = null; n.loop = false; n.playbackRate = new Param(1); return n; }
  createOscillator() { const n = this._source('osc'); n.type = 'sine'; n.frequency = new Param(440); n.detune = new Param(0); return n; }
  /** sources started since the last call (the loops started at build time are skipped by calling this once first) */
  takeStarted() { const s = this.started; this.started = []; return s; }
}

/** Offline rendering: the same node factories; startRendering() hands back a buffer of the asked-for length. */
export class FakeOfflineAudioContext extends FakeAudioContext {
  static rendered = 0;
  static mode = 'ok';           // 'ok' | 'reject' | 'throw' (the constructor throws)
  constructor(channels, length, sampleRate) {
    if (FakeOfflineAudioContext.mode === 'throw') throw new Error('offline rendering is not supported');
    super({});
    FakeAudioContext.made--;
    this.state = 'suspended'; this.length = length; this.sampleRate = sampleRate; this.channels = channels;
  }
  startRendering() {
    if (FakeOfflineAudioContext.mode === 'reject') return Promise.reject(new Error('render failed'));
    FakeOfflineAudioContext.rendered++;
    const buf = this.createBuffer(this.channels, this.length, this.sampleRate);
    buf.sources = this.started.length;       // what the recipe started, for the tests
    return Promise.resolve(buf);
  }
}
