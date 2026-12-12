// Tyre Roll: Awhitu — synthesised sound effects (WebAudio only, no files).
//
//   const sfx = new Sfx();
//   window.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
//   per frame: sfx.rolling(speedMps, groundId, airborne); sfx.wind(airborne ? speedMps : 0);
//   one-shots: thud(i) twang(i) crack(i) baa() moo() clang(i) splash(i) whoosh(i) ding() cheer()
// No public method throws. A sound that cannot play is counted in sfx.stats, never silently lost.

import { gust, swell } from './ambience.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// A number the audio engine can take: physics can hand over NaN or Infinity, and an AudioParam throws on those.
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const unit = (v, fallback, lo = 0.1, hi = 1) => clamp(num(v, fallback), lo, hi);
const WAIT_MS = 300;     // a sound asked for while audio was paused is still worth playing this long afterwards
const SPEAKER_HZ = 130;  // a phone speaker plays next to nothing below here

const LOW_OUT = 0.85;    // level of the low-tone path after its shaper
const MAX_VOICES = 16;   // one-shots from memory sounding at once
const MAX_LIVE = 16;     // ... and recipes playing live at once (first use of a sound, or a phone that cannot render)
const NEAR = 10;         // metres: inside this a sound is at full volume
const CULL = 0.04;       // quieter than this (about 250 m away) is not started at all
const FAR_FLOOR = 0.12;  // the least a big bang is ever turned down to
const PAN_WIDTH = 0.75;
const SPREAD = 0.045;    // seconds between two of the same sound asked for at once
const ONE_LEVEL = [0.8];
const aff = (k) => 0.25 + 0.75 * k;   // how loudness follows intensity

// ---- what recipes are made of. `s` is where the sound goes: the game's audio, or an offline renderer. ----
let R_MAX = false;                                  // (measuring a recipe: every random delay takes its longest value)
const rnd = (a, b) => (R_MAX ? b : a + Math.random() * (b - a));

function env(gainNode, t, peak, attack, decay) {
  const g = gainNode.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(0.0001, t);
  g.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function noise(s, t, dur, { type = 'bandpass', freq = 1000, q = 1, peak = 0.5, attack = 0.002, brown = false, freqEnd = null } = {}) {
  if (s.measure) { s.end = Math.max(s.end, t + attack + dur + 0.05); return null; }
  const ctx = s.ctx;
  const src = ctx.createBufferSource();
  src.buffer = brown ? s.brown : s.white;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t, peak * s.gk, attack, dur);
  src.loop = true;        // (it starts somewhere inside 2 s of noise: without this a long hiss could run out)
  src.connect(f).connect(g).connect(s.sfxBus);
  src.start(t, Math.random() * 1.5);
  src.stop(t + attack + dur + 0.05);
  return src;
}

function tone(s, t, dur, { type = 'sine', freq = 440, freqEnd = null, peak = 0.3, attack = 0.005 } = {}) {
  if (s.measure) { s.end = Math.max(s.end, t + attack + dur + 0.05); return null; }
  const ctx = s.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  const up = s.pitchK || 1;
  o.frequency.setValueAtTime(freq * up, t);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd * up, t + dur);
  const g = ctx.createGain();
  env(g, t, peak * s.gk, attack, dur);
  // a low tone's weight is carried by its harmonics on a small speaker
  o.connect(g).connect(freq < 170 ? s.lowBus : s.sfxBus);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
  return o;
}

// name: { gap: seconds inside which the same sound is "the same event", poly: how many of it may be asked for inside
//         that gap (default 1), prio: 3 big moments, 2 impacts, 1 detail, vars: renderings kept (default 1),
//         lv: intensities rendered (default one, at 0.8), k: 0 the recipe ignores intensity, 1 it sets loudness,
//         2 loudness is proportional to it, semis: pitch varied by this much either way (default 0.6, 0 for tunes),
//         core: rendered at start-up, len: seconds (only for recipes that build their own nodes), make(s, t, k) }
import { comboPitch } from '../game/combo.js';

export const RECIPES = Object.create(null);
// (sounds with their own call that takes more than a loudness, and the card's: the hill does not play these by name)
const NOT_BY_NAME = { thud: 1, twang: 1, crack: 1, baa: 1, moo: 1, ding: 1, cheer: 1, cheerBig: 1, cardPop: 1, cardRecord: 1, cardRare: 1 };
// (sounds of the interface, not of the hill: slow motion does not pitch them down)
const TIMELESS = new Set(['ding', 'cheer', 'cheerBig', 'cardPop', 'cardRecord', 'cardRare']);
const def = (name, gap, prio, o, make) => {
  if (RECIPES[name]) throw new Error(`sfx: the sound "${name}" is defined twice`);   // (the second would replace the first)
  RECIPES[name] = { gap, prio, ...o, make };
};
/** The result card's sounds, by the names highlights.js revealPlan gives them (own names: never played by the hill). */
export const UI_SOUNDS = Object.freeze(Object.assign(Object.create(null), { pop: 'cardPop', record: 'cardRecord', rare: 'cardRare' }));
const T = tone, N = noise;

def('thud', 0.05, 2, { poly: 2, lv: [0.3, 0.65, 1], k: 1, core: 1 }, (s, t, k) => {
  T(s, t, 0.18 + 0.2 * k, { freq: 90 + 40 * k, freqEnd: 38, peak: 0.6 * k + 0.15 });
  N(s, t, 0.12 + 0.1 * k, { type: 'lowpass', freq: 500 + 900 * k, peak: 0.35 * k + 0.05, brown: true });
  // the knock of the carcass: the part of a thud a small speaker can play
  T(s, t, 0.07 + 0.05 * k, { type: 'triangle', freq: 260 + 120 * k, freqEnd: 140, peak: 0.3 * k + 0.06, attack: 0.002 });
});
// Karplus-Strong plucked string, computed into a small buffer
def('twang', 0.08, 2, { poly: 3, vars: 3, k: 1, core: 1, len: 1.47 }, (s, t, k) => {
  if (s.measure) return;
  const ctx = s.ctx, sr = ctx.sampleRate, dur = 1.4;
  const f0 = 95 + Math.random() * 60; // tensioned No.8 span
  const buf = ctx.createBuffer(1, Math.floor(sr * dur), sr);
  const d = buf.getChannelData(0);
  const n = Math.max(2, Math.floor(sr / f0));
  const ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < d.length; i++) {
    const nxt = (idx + 1) % n, v = ring[idx];
    ring[idx] = 0.996 * 0.5 * (v + ring[nxt]);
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
  env(g, t, (0.55 * k + 0.1) * s.gk, 0.002, dur);
  src.connect(hp).connect(g).connect(s.sfxBus);
  src.start(t);
  src.stop(t + dur + 0.05);
  T(s, t, 0.5, { type: 'sawtooth', freq: f0 * 6, freqEnd: f0 * 5, peak: 0.04 * k });   // metallic "zing" on top
});
def('crack', 0.06, 2, { poly: 3, vars: 2, k: 1, core: 1 }, (s, t, k) => {
  N(s, t, 0.06, { type: 'highpass', freq: 1800, peak: 0.7 * k + 0.1 });
  for (let i = 0; i < 4; i++) N(s, t + 0.02 + i * rnd(0.025, 0.055), 0.05, { type: 'bandpass', freq: rnd(900, 2400), q: 3, peak: 0.35 * k });
  T(s, t, 0.15, { type: 'square', freq: 180, freqEnd: 60, peak: 0.12 * k });
});
def('baa', 0.4, 2, { poly: 3, vars: 3, core: 1, len: 0.87 }, (s, t) => {
  if (s.measure) return;
  const ctx = s.ctx, dur = 0.75;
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
  env(amp, t, 0.3 * s.gk, 0.04, dur);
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
  mix.connect(trem).connect(amp).connect(s.sfxBus);
  for (const n of [o, vib, tremLfo]) { n.start(t); n.stop(t + dur + 0.1); }
});
def('moo', 0.8, 2, { poly: 2, semis: 1.2, core: 1, len: 1.52 }, (s, t) => {
  if (s.measure) return;
  const ctx = s.ctx, dur = 1.3;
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
  env(g, t, 0.35 * s.gk, 0.12, dur);
  o.connect(f).connect(g).connect(s.sfxBus);
  o.start(t);
  o.stop(t + dur + 0.2);
});
def('clang', 0.1, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => {
  const base = rnd(140, 180);
  [1, 2.76, 5.4, 8.93, 13.3].forEach((m, i) => T(s, t, 1.2 / (1 + i * 0.6), { type: 'sine', freq: base * m, freqEnd: base * m * 0.985, peak: (0.25 * k) / (1 + i * 0.4), attack: 0.001 }));
  N(s, t, 0.25, { type: 'bandpass', freq: 3000, q: 1.5, peak: 0.3 * k });
});
def('splash', 0.3, 2, { lv: [0.4, 0.9], k: 1, core: 1 }, (s, t, k) => {
  N(s, t, 0.9 * k + 0.3, { type: 'lowpass', freq: 4000, freqEnd: 400, peak: 0.6 * k + 0.1, attack: 0.01 });
  T(s, t, 0.25, { freq: 160, freqEnd: 50, peak: 0.4 * k });
  for (let i = 0; i < 8; i++) T(s, t + 0.15 + rnd(0, 0.8), 0.06, { freq: rnd(600, 1500), freqEnd: rnd(1400, 2200), peak: 0.05 });   // droplets
});
def('whoosh', 0.2, 3, { lv: [0.6, 1], k: 1, core: 1 }, (s, t, k) => {
  N(s, t, 0.45, { type: 'bandpass', freq: 300, freqEnd: 2200 * k + 400, q: 2, peak: 0.45 * k + 0.1, attack: 0.08 });
});
def('ding', 0.06, 3, { poly: 2, semis: 0, lv: [1], core: 1 }, (s, t) => {
  T(s, t, 0.35, { type: 'triangle', freq: 880, peak: 0.2, attack: 0.002 });
  T(s, t, 0.25, { type: 'sine', freq: 880 * 2.01, peak: 0.06, attack: 0.002 });
});
const fanfare = (s, t) => [0, 4, 7, 12].forEach((n, i) => T(s, t + i * 0.09, 0.4, { type: 'triangle', freq: 523.25 * Math.pow(2, n / 12), peak: 0.16 }));
def('cheer', 0.6, 3, { semis: 0, lv: [1], core: 1 }, fanfare);
// the result card (highlights.js revealPlan): a line lands; a line beat your best; a rare feat. Never placed in the world
def('cardPop', 0.03, 1, { poly: 3, semis: 0.4, lv: [1], core: 1 }, (s, t) => {
  T(s, t, 0.06, { type: 'sine', freq: 620, freqEnd: 940, peak: 0.07, attack: 0.002 });
  N(s, t, 0.03, { type: 'bandpass', freq: 2400, q: 1.2, peak: 0.05, attack: 0.001 });
});
def('cardRecord', 0.12, 3, { poly: 2, semis: 0, lv: [1], core: 1 }, (s, t) => {
  [0, 7, 12].forEach((n, i) => T(s, t + i * 0.05, 0.3, { type: 'triangle', freq: 784 * Math.pow(2, n / 12), peak: 0.12, attack: 0.002 }));
  N(s, t, 0.35, { type: 'highpass', freq: 5000, peak: 0.06, attack: 0.01 });
});
def('cardRare', 0.3, 3, { semis: 0, lv: [1] }, (s, t) => {
  N(s, t, 0.25, { type: 'lowpass', freq: 3000, freqEnd: 300, peak: 0.35, brown: true });
  T(s, t, 0.3, { freq: 90, freqEnd: 45, peak: 0.4 });
  [0, 4, 7, 11, 14].forEach((n, i) => T(s, t + 0.08 + i * 0.06, 0.45, { type: 'triangle', freq: 659.25 * Math.pow(2, n / 12), peak: 0.11, attack: 0.002 }));
  for (let i = 0; i < 6; i++) T(s, t + 0.3 + i * 0.045, 0.12, { type: 'sine', freq: 2637 * Math.pow(2, (i % 3) / 12), peak: 0.035 });
});
def('cheerBig', 0.6, 3, { semis: 0, lv: [1] }, (s, t) => { fanfare(s, t); N(s, t + 0.1, 1.4, { type: 'bandpass', freq: 1500, q: 0.6, peak: 0.22, attack: 0.25 }); });

// the stuff on the hill
def('boom', 0.25, 3, { poly: 2, core: 1 }, (s, t) => { T(s, t, 0.9, { freq: 70, freqEnd: 24, peak: 0.9 }); N(s, t, 0.9, { type: 'lowpass', freq: 2500, freqEnd: 120, peak: 0.9, brown: true }); N(s, t, 0.25, { type: 'highpass', freq: 900, peak: 0.5 }); });
def('glass', 0.1, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.2, { type: 'highpass', freq: 3500, peak: 0.6 * k }); for (let i = 0; i < 9; i++) T(s, t + rnd(0, 0.5), 0.12, { type: 'triangle', freq: rnd(2200, 6500), peak: 0.07 }); });
def('china', 0.1, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.12, { type: 'highpass', freq: 2200, peak: 0.6 * k }); for (let i = 0; i < 5; i++) T(s, t + rnd(0, 0.3), 0.15, { type: 'triangle', freq: rnd(1200, 3200), peak: 0.09 }); });
def('boing', 0.15, 2, { core: 1 }, (s, t) => { T(s, t, 0.5, { type: 'sine', freq: 110, freqEnd: 420, peak: 0.5 }); T(s, t + 0.02, 0.5, { type: 'triangle', freq: 220, freqEnd: 760, peak: 0.15 }); });
def('splat', 0.08, 2, { poly: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.16, { type: 'lowpass', freq: 1400, freqEnd: 250, peak: 0.6 * k }); T(s, t, 0.1, { freq: 220, freqEnd: 70, peak: 0.3 }); });
def('squelch', 0.15, 2, { k: 1 }, (s, t, k) => { N(s, t, 0.3, { type: 'bandpass', freq: 500, freqEnd: 1500, q: 3, peak: 0.5 * k, attack: 0.03 }); T(s, t + 0.05, 0.18, { freq: 140, freqEnd: 60, peak: 0.25 }); });
def('pop', 0.04, 2, { poly: 2, vars: 2, core: 1 }, (s, t) => { for (let i = 0; i < 6; i++) { const tt = t + i * rnd(0.02, 0.06); T(s, tt, 0.05, { type: 'square', freq: rnd(500, 1300), freqEnd: 150, peak: 0.25 }); N(s, tt, 0.03, { type: 'highpass', freq: 2500, peak: 0.3 }); } });
def('bop', 0.06, 2, { poly: 2, k: 1, core: 1 }, (s, t, k) => { T(s, t, 0.14, { freq: 330, freqEnd: 180, peak: 0.4 * k }); });
def('wood', 0.08, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.08, { type: 'bandpass', freq: 1300, q: 2, peak: 0.6 * k }); for (let i = 0; i < 4; i++) T(s, t + rnd(0, 0.25), 0.08, { type: 'square', freq: rnd(160, 420), freqEnd: 90, peak: 0.12 }); });
def('skittle', 0.05, 2, { poly: 3, vars: 2, core: 1 }, (s, t) => { for (let i = 0; i < 3; i++) T(s, t + i * rnd(0.03, 0.09), 0.09, { type: 'triangle', freq: rnd(620, 900), freqEnd: 420, peak: 0.25 }); });
def('tin', 0.1, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { const b = rnd(180, 240); [1, 2.3, 3.9, 6.1].forEach((m, i) => T(s, t, 0.6 / (1 + i), { freq: b * m, peak: 0.22 * k / (1 + i * 0.5), attack: 0.001 })); N(s, t, 0.3, { type: 'bandpass', freq: 2400, q: 1, peak: 0.35 * k }); });
def('bong', 0.15, 2, { k: 1, semis: 1.5 }, (s, t, k) => { const b = 70; [1, 2.1, 3.6, 5.2].forEach((m, i) => T(s, t, 1.6 / (1 + i * 0.7), { freq: b * m, peak: 0.4 * k / (1 + i), attack: 0.002 })); });
def('tank', 0.15, 2, { k: 1 }, (s, t, k) => { [96, 151, 243].forEach((f, i) => T(s, t, 1.2 / (1 + i * 0.5), { freq: f, peak: 0.35 * k / (1 + i), attack: 0.002 })); });
def('drum', 0.08, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { [130, 212, 345, 520].forEach((f, i) => T(s, t, 0.7 / (1 + i * 0.6), { freq: f * rnd(0.97, 1.03), peak: 0.3 * k / (1 + i * 0.6), attack: 0.001 })); });
def('clink', 0.05, 1, { poly: 2, vars: 2 }, (s, t) => { T(s, t, 0.2, { type: 'triangle', freq: rnd(1800, 2600), peak: 0.2 }); T(s, t + 0.03, 0.15, { type: 'triangle', freq: rnd(2600, 3400), peak: 0.1 }); });
def('ting', 0.08, 2, { vars: 2 }, (s, t) => { T(s, t, 0.9, { freq: rnd(900, 1300), peak: 0.22, attack: 0.001 }); T(s, t, 0.5, { freq: rnd(2300, 2900), peak: 0.08, attack: 0.001 }); });
def('rubber', 0.08, 2, { poly: 2, k: 1, core: 1 }, (s, t, k) => { T(s, t, 0.2, { freq: 150, freqEnd: 70, peak: 0.5 * k }); N(s, t, 0.08, { type: 'lowpass', freq: 600, peak: 0.25, brown: true }); });
def('plastic', 0.08, 2, { poly: 2, k: 1, core: 1 }, (s, t, k) => { T(s, t, 0.12, { type: 'triangle', freq: 260, freqEnd: 140, peak: 0.35 * k }); N(s, t, 0.1, { type: 'bandpass', freq: 900, q: 1.5, peak: 0.3 * k }); });
def('straw', 0.1, 1, { poly: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.3, { type: 'highpass', freq: 2500, peak: 0.25 * k, attack: 0.03 }); });
def('flap', 0.1, 1, { k: 1 }, (s, t, k) => { N(s, t, 0.25, { type: 'bandpass', freq: 500, freqEnd: 1600, q: 0.8, peak: 0.4 * k, attack: 0.02 }); });
def('swish', 0.1, 1, {}, (s, t) => { N(s, t, 0.3, { type: 'bandpass', freq: 1200, freqEnd: 3000, q: 2, peak: 0.25, attack: 0.05 }); });
def('thump', 0.08, 2, { poly: 2, k: 1, core: 1 }, (s, t, k) => { T(s, t, 0.22, { freq: 100, freqEnd: 45, peak: 0.5 * k }); T(s, t, 0.09, { type: 'triangle', freq: 280, freqEnd: 150, peak: 0.25 * k, attack: 0.002 }); });
def('crunch', 0.1, 2, { poly: 2, vars: 2, k: 1, core: 1 }, (s, t, k) => { for (let i = 0; i < 5; i++) N(s, t + i * 0.035, 0.06, { type: 'bandpass', freq: rnd(700, 2200), q: 2, peak: 0.4 * k }); T(s, t, 0.2, { freq: 120, freqEnd: 50, peak: 0.3 }); });
def('rattle', 0.1, 1, { vars: 2 }, (s, t) => { for (let i = 0; i < 8; i++) T(s, t + i * 0.04, 0.05, { type: 'square', freq: rnd(1500, 3200), peak: 0.06 }); });
def('cans', 0.1, 1, { vars: 2 }, (s, t) => { for (let i = 0; i < 9; i++) T(s, t + rnd(0, 0.5), 0.08, { type: 'triangle', freq: rnd(900, 2400), freqEnd: 700, peak: 0.12 }); });
def('squeak', 0.1, 1, { poly: 2 }, (s, t) => { T(s, t, 0.18, { type: 'sine', freq: 900, freqEnd: 1700, peak: 0.25 }); T(s, t + 0.2, 0.2, { type: 'sine', freq: 1700, freqEnd: 800, peak: 0.2 }); });
def('bees', 1.0, 1, {}, (s, t) => { for (let i = 0; i < 3; i++) T(s, t + i * 0.05, 2.2, { type: 'sawtooth', freq: rnd(190, 250), freqEnd: rnd(210, 290), peak: 0.07, attack: 0.3 }); });
def('whistle', 0.5, 2, { semis: 0 }, (s, t) => { T(s, t, 0.7, { type: 'square', freq: 2300, freqEnd: 2250, peak: 0.12, attack: 0.02 }); T(s, t, 0.7, { type: 'square', freq: 2380, peak: 0.08, attack: 0.02 }); });
def('camera', 0.5, 2, { semis: 0 }, (s, t) => { N(s, t, 0.03, { type: 'highpass', freq: 4000, peak: 0.7 }); N(s, t + 0.09, 0.03, { type: 'highpass', freq: 3000, peak: 0.5 }); T(s, t + 0.12, 0.3, { type: 'sawtooth', freq: 300, freqEnd: 900, peak: 0.05 }); });
def('geyser', 0.4, 2, {}, (s, t) => { N(s, t, 1.3, { type: 'bandpass', freq: 800, freqEnd: 4500, q: 0.7, peak: 0.6, attack: 0.08 }); T(s, t, 0.4, { freq: 60, freqEnd: 140, peak: 0.4 }); });
def('ignite', 0.3, 2, { core: 1 }, (s, t) => { N(s, t, 0.7, { type: 'lowpass', freq: 300, freqEnd: 2600, peak: 0.6, attack: 0.12, brown: true }); T(s, t, 0.4, { freq: 60, freqEnd: 120, peak: 0.3, attack: 0.1 }); });
def('douse', 0.3, 2, {}, (s, t) => { N(s, t, 0.9, { type: 'highpass', freq: 3000, freqEnd: 1200, peak: 0.45, attack: 0.01 }); });
def('crackle', 0.25, 1, { vars: 3, core: 1 }, (s, t) => { for (let i = 0; i < 6; i++) N(s, t + rnd(0, 0.4), 0.025, { type: 'highpass', freq: rnd(1500, 4000), peak: rnd(0.15, 0.4) }); });
def('sizzle', 0.4, 1, {}, (s, t) => { N(s, t, 0.8, { type: 'highpass', freq: 5000, peak: 0.3, attack: 0.03 }); });
def('timber', 0.3, 2, { vars: 2, core: 1 }, (s, t) => { for (let i = 0; i < 7; i++) N(s, t + i * rnd(0.03, 0.09), 0.06, { type: 'bandpass', freq: rnd(700, 2600), q: 3, peak: 0.5 }); T(s, t + 0.5, 0.5, { freq: 80, freqEnd: 30, peak: 0.7 }); N(s, t + 0.5, 0.5, { type: 'lowpass', freq: 900, peak: 0.4, brown: true }); });
def('leaves', 0.15, 1, { poly: 2, k: 1, core: 1 }, (s, t, k) => { N(s, t, 0.5, { type: 'highpass', freq: 3200, peak: 0.2 * k, attack: 0.05 }); });
def('fireworks', 1.0, 3, {}, (s, t) => { for (let i = 0; i < 5; i++) { const tt = t + i * 0.42; T(s, tt, 0.35, { type: 'sine', freq: 500, freqEnd: 2600, peak: 0.1, attack: 0.05 }); N(s, tt + 0.38, 0.5, { type: 'lowpass', freq: 3000, freqEnd: 300, peak: 0.5 }); for (let j = 0; j < 6; j++) N(s, tt + 0.5 + rnd(0, 0.5), 0.02, { type: 'highpass', freq: 3500, peak: 0.2 }); } });
// (Greensleeves, as played by every ice-cream van)
def('jingle', 2.5, 2, { semis: 0 }, (s, t) => { [[0, 9], [0.3, 12], [0.9, 14], [1.2, 16], [1.65, 17], [1.8, 16], [2.1, 14], [2.7, 11]].forEach(([d, n]) => T(s, t + d, 0.45, { type: 'triangle', freq: 440 * Math.pow(2, n / 12), peak: 0.14, attack: 0.005 })); });
def('piano', 0.5, 2, { semis: 0 }, (s, t) => { [0, 1, 6, 11, 14, 17, 22].forEach((n) => T(s, t + rnd(0, 0.04), 1.6, { type: 'triangle', freq: 130.8 * Math.pow(2, n / 12), peak: 0.13, attack: 0.003 })); N(s, t, 0.1, { type: 'bandpass', freq: 800, peak: 0.4 }); });
def('strings', 0.4, 2, { semis: 0 }, (s, t) => { [0, 7, 12, 16].forEach((n, i) => T(s, t + i * 0.03, 0.9, { type: 'sawtooth', freq: 98 * Math.pow(2, n / 12), freqEnd: 98 * Math.pow(2, (n - 5 + i * 3) / 12), peak: 0.07, attack: 0.02 })); N(s, t, 0.12, { type: 'bandpass', freq: 700, q: 2, peak: 0.35 }); });
def('zap', 0.15, 2, { vars: 2 }, (s, t) => { for (let i = 0; i < 7; i++) N(s, t + i * 0.03, 0.025, { type: 'highpass', freq: rnd(2500, 6000), peak: 0.6 }); T(s, t, 0.22, { type: 'sawtooth', freq: 110, freqEnd: 95, peak: 0.25 }); T(s, t, 0.22, { type: 'square', freq: 3100, freqEnd: 900, peak: 0.06 }); });
def('creak', 0.5, 1, {}, (s, t) => { T(s, t, 0.8, { type: 'sawtooth', freq: 70, freqEnd: 180, peak: 0.16, attack: 0.1 }); N(s, t, 0.8, { type: 'bandpass', freq: 300, freqEnd: 900, q: 6, peak: 0.3, attack: 0.1 }); });
// (the bullet train: a long two-tone blast, low, with the rush of it going by)
def('trainHorn', 1.6, 1, { semis: 0 }, (s, t) => { T(s, t, 1.2, { type: 'sawtooth', freq: 175, peak: 0.16, attack: 0.03 }); T(s, t, 1.2, { type: 'sawtooth', freq: 220, peak: 0.14, attack: 0.03 }); N(s, t, 1.5, { type: 'bandpass', freq: 900, freqEnd: 250, q: 1.2, peak: 0.5, attack: 0.08 }); });
def('horn', 0.8, 2, { semis: 0 }, (s, t) => { T(s, t, 0.7, { type: 'sawtooth', freq: 233, peak: 0.16, attack: 0.02 }); T(s, t, 0.7, { type: 'sawtooth', freq: 311, peak: 0.14, attack: 0.02 }); N(s, t + 0.1, 0.9, { type: 'bandpass', freq: 1800, freqEnd: 500, q: 3, peak: 0.4, attack: 0.05 }); });
def('plane', 0.7, 1, { k: 2, semis: 0.3 }, (s, t, k) => { T(s, t, 1.4, { type: 'sawtooth', freq: 92, freqEnd: 84, peak: 0.16 * k, attack: 0.3 }); T(s, t, 1.4, { type: 'square', freq: 46, peak: 0.1 * k, attack: 0.3 }); N(s, t, 1.4, { type: 'lowpass', freq: 500, peak: 0.25 * k, attack: 0.3, brown: true }); });
def('zip', 0.5, 2, {}, (s, t) => { N(s, t, 1.6, { type: 'bandpass', freq: 900, freqEnd: 2600, q: 5, peak: 0.3, attack: 0.15 }); T(s, t, 1.6, { type: 'triangle', freq: 400, freqEnd: 950, peak: 0.05, attack: 0.2 }); });
// animals and people
def('snort', 0.4, 2, {}, (s, t) => { N(s, t, 0.25, { type: 'bandpass', freq: 240, q: 2, peak: 0.7, attack: 0.02, brown: true }); N(s, t + 0.3, 0.3, { type: 'bandpass', freq: 200, q: 2, peak: 0.7, attack: 0.02, brown: true }); T(s, t, 0.6, { type: 'sawtooth', freq: 75, freqEnd: 60, peak: 0.2 }); });
def('warble', 0.3, 1, { poly: 2 }, (s, t) => { [0, 0.09, 0.18, 0.3, 0.38].forEach((d, i) => T(s, t + d, 0.1, { type: 'sine', freq: [1300, 1900, 1500, 2200, 1700][i], freqEnd: [1800, 1400, 2100, 1600, 1200][i], peak: 0.12 })); });
def('yell', 0.4, 2, { semis: 1.5 }, (s, t) => { T(s, t, 0.45, { type: 'sawtooth', freq: 320, freqEnd: 520, peak: 0.16, attack: 0.03 }); T(s, t, 0.45, { type: 'square', freq: 640, freqEnd: 900, peak: 0.04, attack: 0.03 }); N(s, t, 0.3, { type: 'bandpass', freq: 1400, q: 2, peak: 0.12 }); });
def('bark', 0.4, 2, { poly: 2, semis: 1.5 }, (s, t) => { for (let i = 0; i < 2; i++) { T(s, t + i * 0.22, 0.12, { type: 'sawtooth', freq: 420, freqEnd: 240, peak: 0.25 }); N(s, t + i * 0.22, 0.1, { type: 'bandpass', freq: 900, q: 1, peak: 0.3 }); } });
def('oink', 0.4, 1, { poly: 2, semis: 1.5 }, (s, t) => { T(s, t, 0.25, { type: 'sawtooth', freq: 180, freqEnd: 420, peak: 0.2 }); T(s, t + 0.28, 0.3, { type: 'sawtooth', freq: 520, freqEnd: 900, peak: 0.16 }); });
def('bleat', 0.4, 1, { poly: 2, semis: 1.5 }, (s, t) => { T(s, t, 0.45, { type: 'sawtooth', freq: 520, freqEnd: 470, peak: 0.2 }); T(s, t, 0.45, { type: 'square', freq: 14, peak: 0.01 }); });
def('hum', 0.4, 1, { poly: 2, semis: 1.5 }, (s, t) => { T(s, t, 0.6, { type: 'triangle', freq: 300, freqEnd: 420, peak: 0.2, attack: 0.1 }); });
def('cluck', 0.3, 1, { poly: 3, vars: 2, semis: 1.5 }, (s, t) => { for (let i = 0; i < 4; i++) T(s, t + i * 0.1, 0.06, { type: 'square', freq: rnd(700, 1000), freqEnd: 500, peak: 0.12 }); T(s, t + 0.45, 0.25, { type: 'square', freq: 900, freqEnd: 1500, peak: 0.12 }); });
def('quack', 0.3, 1, { poly: 3, semis: 1.5 }, (s, t) => { for (let i = 0; i < 3; i++) T(s, t + i * 0.16, 0.11, { type: 'sawtooth', freq: 620, freqEnd: 420, peak: 0.16 }); });
def('squawk', 0.3, 1, { poly: 2, semis: 1.5 }, (s, t) => { T(s, t, 0.35, { type: 'sawtooth', freq: 1500, freqEnd: 900, peak: 0.14 }); T(s, t + 0.1, 0.3, { type: 'square', freq: 1900, freqEnd: 1100, peak: 0.06 }); });

const MEASURE = { measure: true, end: 0, gk: 1 };
const _len = Object.create(null);
/** How long a sound lasts at most, in seconds, at this intensity. */
export function lengthOf(name, k = 0.8) {
  const rec = RECIPES[name];
  if (!rec) return 0;
  if (rec.len) return rec.len;
  const key = rec.k === 1 && rec.lv ? name + '|' + Math.round(k * 20) : name;      // (to the nearest twentieth: a bounded table)
  if (_len[key] !== undefined) return _len[key];
  MEASURE.end = 0; R_MAX = true;
  try { rec.make(MEASURE, 0, k); } finally { R_MAX = false; }
  return (_len[key] = MEASURE.end);
}

export class Sfx {
  /**
   * @param {object} [o]
   * @param {number} [o.volume]
   * @param {Function} [o.AudioContextClass]  for tests and offline rendering; the browser's own by default
   * @param {object} [o.context]              an existing (for example offline) context to play into
   * @param {Function} [o.OfflineAudioContextClass]  what renders the one-shots into memory; the browser's own by default
   * @param {object} [o.bank]                 rendered sounds from another Sfx (to measure them through this one)
   */
  constructor({ volume = 0.9, AudioContextClass = null, OfflineAudioContextClass = null, context = null, bank = null } = {}) {
    this.ambVol = 1;             // the ambience setting (breeze, sea): 0..1
    this._ambT = 0;
    this.timePitch = 1;          // slow motion (game/timeFx.js pitch): world sounds started now play this much lower
    this.ctx = null;
    this.muted = false;
    this.volume = volume;
    this.ok = false;
    this.offline = !!context;      // rendering to a buffer: the context is not "running" until it renders
    this._OAC = OfflineAudioContextClass || ((typeof window !== 'undefined') && (window.OfflineAudioContext || window.webkitOfflineAudioContext)) || null;
    // the rendered one-shots: buf[name][level][variant]; state 1 queued, 2 ready, 3 failed (played live for good)
    this.bank = bank || { buf: Object.create(null), state: Object.create(null), queue: [], waiters: [], need: Object.create(null), done: Object.create(null), flying: 0, busy: false, ready: 0, failed: 0, count: 0, bytes: 0, ms: 0, t0: 0 };
    this.voices = [];
    this.gk = 1;                   // loudness of a recipe played live (see _fire)
    this.pitchK = 1;               // ... and its pitch
    this._liveEnds = new Float64Array(MAX_LIVE).fill(-1);   // when each recipe now playing live will have ended
    this._starts = Object.create(null);
    this._rr = Object.create(null);
    this._rand = Math.random;      // (variation between repeats of a sound: not gameplay)
    this._sync = false;
    this._ear = false; this._lx = 0; this._ly = 0; this._lz = 0; this._rx = 1; this._rz = 0;
    this._placed = false; this._px = 0; this._py = 0; this._pz = 0;
    this._tyre = false; this._tx = 0; this._ty = 0; this._tz = 0;
    this._sg = 1; this._sp = 0;
    this._ended = (e) => { try { e.target.disconnect(); } catch (err) { /* (already gone) */ } };
    this._groundId = '';
    this._AC = AudioContextClass || ((typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext)) || null;
    this._given = context;
    this._visible = true;
    this._watch = 0;
    this._waiting = [];            // sounds asked for while audio was paused
    this._resuming = false;
    this._now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    // what has happened to the audio, for the diagnostics panel: nothing here is hidden
    // played: started. live: of those, played as a recipe because it was not in memory. merged: the same sound asked
    // for again at once, beyond what can be told apart. culled: too far away to hear. stolen: cut short to make room
    // for something more important. dropped: lost (audio stayed paused, or every voice was busy with bigger things).
    this.stats = { played: 0, live: 0, late: 0, merged: 0, culled: 0, stolen: 0, dropped: 0, errors: 0, resumes: 0, resumeFails: 0, createFails: 0, lastError: '', lastState: '' };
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
        this.warm('core');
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
    // (a context made again after the old one was closed starts its clock at zero: forget every time kept from the old one)
    for (const k in this._starts) delete this._starts[k];
    this._liveEnds.fill(-1);
    this._unlocked = false;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted || this.held ? 0 : this.volume;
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
    this.comp = comp;              // (kept so that a checking tool can read how hard it is working)
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    // Low tones (thuds, booms, the tread) go through a shaper that adds their harmonics, so their weight is heard
    // an octave or two up even where the fundamental is not.
    this.lowBus = ctx.createGain();
    this.lowBus.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    if (!this._curve) {
      // (zero in gives exactly zero out: a rendered sound must start and end at rest, or it clicks)
      this._curve = new Float32Array(1025);
      for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; this._curve[i] = Math.tanh(2.6 * x) * 0.8 + 0.25 * x * x; }
    }
    shaper.curve = this._curve;
    this.lowOut = ctx.createGain();
    this.lowOut.gain.value = LOW_OUT;
    this.lowBus.connect(shaper);
    shaper.connect(this.lowOut);
    this.lowOut.connect(this.sfxBus);

    // One-shot voices: a rendered sound plays through one of these (its loudness, then its place left to right).
    // (A panner set to the middle sends 0.707 of a sound to each side, where an unpanned sound sends all of it to
    // both; what goes through a panner is turned up by the same amount, so the middle is as loud as before.)
    const panned = ctx.createStereoPanner ? Math.SQRT2 : 1;
    this.oneBus = ctx.createGain();
    this.oneBus.gain.value = panned;
    this.oneBus.connect(this.sfxBus);
    this.voices.length = 0;
    for (let i = 0; i < MAX_VOICES; i++) {
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { gain.connect(pan); pan.connect(this.oneBus); } else gain.connect(this.oneBus);
      this.voices.push({ gain, pan, src: null, name: '', prio: 0, t0: -1, t1: -1, stolen: false });
    }
    // The rolling and wind loops sit where the tyre is.
    this.loopPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.loopOut = ctx.createGain();
    const loopPost = ctx.createGain();
    loopPost.gain.value = panned;
    loopPost.connect(this.sfxBus);
    if (this.loopPan) { this.loopOut.connect(this.loopPan); this.loopPan.connect(loopPost); } else this.loopOut.connect(loopPost);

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
    this.rollGain.connect(this.loopOut);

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
    n3.connect(this.windFilter).connect(this.windGain).connect(this.loopOut);

    // The place itself (audio/ambience.js): a breeze that comes and goes, and the sea on the coast. Its own level
    // (the ambience setting), under the mute and the effects volume like everything else. Kept where a phone
    // speaker can play it: a low breeze would be heard as nothing.
    this.ambBus = ctx.createGain();
    this.ambBus.gain.value = this.ambVol;
    this.ambBus.connect(this.master);
    const n4 = this._loopSource(this.white);
    this.breezeFilter = ctx.createBiquadFilter();
    this.breezeFilter.type = 'bandpass';
    this.breezeFilter.frequency.value = 500;
    this.breezeFilter.Q.value = 0.7;
    this.breezeGain = ctx.createGain();
    this.breezeGain.gain.value = 0;
    n4.connect(this.breezeFilter).connect(this.breezeGain).connect(this.ambBus);
    const n5 = this._loopSource(this.white);
    this.seaFilter = ctx.createBiquadFilter();
    this.seaFilter.type = 'lowpass';
    this.seaFilter.frequency.value = 900;
    this.seaFilter.Q.value = 0.5;
    this.seaGain = ctx.createGain();
    this.seaGain.gain.value = 0;
    n5.connect(this.seaFilter).connect(this.seaGain).connect(this.ambBus);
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
    let made = false;
    if (!this.ok || this.ctx.state === 'closed') { if (!this._create()) return false; made = true; }
    if (this.ctx.state === 'running') {
      if (made) this._flush();          // (a new engine that starts out running sends no "now running" event)
      return true;
    }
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
    else this._suspend();
  }

  /** Hidden (the app paused, the screen off, a call): the context is suspended, so nothing plays and the phone's audio
   *  hardware can sleep. setVisible(true), a tap or a network event resumes it (ensureRunning). */
  _suspend() {
    const c = this.ctx;
    if (!this.ok || this.offline || !c || c.state !== 'running' || typeof c.suspend !== 'function') return;
    this.stats.suspends = (this.stats.suspends || 0) + 1;
    try { Promise.resolve(c.suspend()).catch(() => {}); } catch (e) { /* (a context that cannot be suspended keeps going, silent) */ }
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
      const placed = this._placed, x = this._px, y = this._py, z = this._pz;
      this._placed = w.placed; this._px = w.x; this._py = w.y; this._pz = w.z;
      this._fire(w.name, w.k, w.pitch);
      this._placed = placed; this._px = x; this._py = y; this._pz = z;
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
      voices: this.voicesBusy(), maxVoices: MAX_VOICES + MAX_LIVE,
      bank: { can: !!this._OAC, ready: this.bank.ready, failed: this.bank.failed, buffers: this.bank.count, mb: +(this.bank.bytes / 1048576).toFixed(1), ms: Math.round(this.bank.ms), busy: this.bank.busy },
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
    try { this.master.gain.setTargetAtTime(this.muted || this.held ? 0 : this.volume, this.ctx.currentTime, 0.03); } catch (e) { this._err(e, 'mute'); }
  }

  /** Silent for a while, whatever the player's setting (Android: another app has the sound). */
  setHeld(h) {
    this.held = !!h;
    this.setMuted(this.muted);
  }

  setVolume(v) {
    this.volume = unit(v, 0.9, 0, 1);
    this.setMuted(this.muted);
  }

  /** Pause all continuous loops (end of run / menus). */
  silence() {
    this.rolling(0, '', true);
    this.wind(0);
    this.ambience(0, 0, false);
  }

  /** The ambience setting, 0..1. */
  setAmbience(v) {
    this.ambVol = unit(v, 1, 0, 1);
    if (!this.ok) return;
    try { this.ambBus.gain.setTargetAtTime(this.ambVol, this.ctx.currentTime, 0.05); } catch (e) { this._err(e, 'ambience'); }
  }

  /**
   * The breeze and the sea; call each frame. sea: 0..1, how near the coast is (ambience.js seaNear). on: false in
   * a pause, or anywhere the place should be quiet.
   */
  ambience(dt, sea = 0, on = true) {
    if (!this.ok) return;
    try {
      this._ambT += clamp(num(dt, 0), 0, 0.1);
      const t = this.ctx.currentTime, g = gust(this._ambT), w = swell(this._ambT), k = on ? 1 : 0, s = Math.sqrt(clamp(num(sea, 0), 0, 1));   // (a far-off coast still just heard)
      this.breezeGain.gain.setTargetAtTime(k * (0.02 + 0.06 * g), t, on ? 0.4 : 0.05);
      this.breezeFilter.frequency.setTargetAtTime(350 + 450 * g, t, 0.4);
      this.seaGain.gain.setTargetAtTime(k * s * (0.035 + 0.11 * w), t, on ? 0.3 : 0.05);
      this.seaFilter.frequency.setTargetAtTime(500 + 1300 * w, t, 0.3);
    } catch (e) { this._err(e, 'ambience'); }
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
      else if (/gravel|road|metal|rock|ash/.test(g)) { bright = 2.8; tex = 0.55; rumble = 0.9; }
      else if (/mud|swamp|sand/.test(g)) { bright = 0.45; tex = 0.35; rumble = 1.2; }
      else if (/long|scrub|gorse|bush/.test(g)) { bright = 1.4; tex = 0.45; rumble = 0.8; }
      else if (/water|paddy/.test(g)) { bright = 0.6; tex = 0.6; rumble = 0.3; }
      const vol = airborne ? 0 : clamp(s / 14, 0, 1) * 0.55;
      this._loopPlace(t);
      this.rollGain.gain.setTargetAtTime(vol, t, airborne ? 0.02 : 0.08);
      this.rollFilter.frequency.setTargetAtTime(clamp((250 + s * 45) * bright, 80, 9000), t, 0.1);
      this.texGain.gain.setTargetAtTime(tex, t, 0.15);
      this.rumbleFilter.frequency.setTargetAtTime(clamp(180 + s * 18, 180, 900), t, 0.1);   // kept where a phone speaker can play it
      this.rumbleGain.gain.setTargetAtTime(rumble, t, 0.15);
      const rot = s / (2 * Math.PI * Math.max(0.1, wheelRadius));
      this.treadLfo.frequency.setTargetAtTime(clamp(rot, 0.2, 40), t, 0.1);
      this.treadAM.gain.setTargetAtTime(airborne ? 0 : clamp(s / 20, 0, 0.2), t, 0.1);
      this.treadRoll.gain.setTargetAtTime(vol * this._sg, t, airborne ? 0.02 : 0.08);
      this.treadOsc.frequency.setTargetAtTime(clamp(60 + s * 3, 60, 180), t, 0.1);
    } catch (e) { this._err(e, 'rolling'); }
  }

  // The loops are as loud, and as far left or right, as the tyre is from the camera.
  _loopPlace(t) {
    if (this._tyre && this._ear) this._spatial(this._tx, this._ty, this._tz); else { this._sg = 1; this._sp = 0; }
    this.loopOut.gain.setTargetAtTime(this._sg, t, 0.1);
    if (this.loopPan) this.loopPan.pan.setTargetAtTime(this._sp, t, 0.1);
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

  // ---------- one-shots ----------
  // Each one-shot is a recipe (see RECIPES below). Played live, a recipe builds up to 30 audio nodes at the moment
  // of impact, and the wire twang computes 1.4 s of string sample by sample. So each is rendered once, off the main
  // thread, into a buffer; playing it is then one buffer source through a voice's gain and panner. Until a sound's
  // buffer is ready (or where offline rendering is missing or fails) the recipe is played live, as before.

  /**
   * Render sounds into memory. 'core' (the default) is the set the first throw needs; 'all' is everything; or a list
   * of names. Anything else is rendered the first time it is asked for. Resolves when the queue is empty.
   */
  warm(which = 'core') {
    const bank = this.bank;
    if (!this._OAC || !this.ok || this.offline) return Promise.resolve(false);
    const names = Array.isArray(which) ? which : Object.keys(RECIPES).filter((n) => which === 'all' || RECIPES[n].core);
    for (const n of names) this._want(n);
    if (!bank.busy && !bank.queue.length) return Promise.resolve(true);
    return new Promise((resolve) => bank.waiters.push(resolve));
  }

  _want(name) {
    const bank = this.bank, rec = RECIPES[name];
    if (!rec || !this._OAC || bank.state[name]) return;
    bank.state[name] = 1;
    const lv = rec.lv || ONE_LEVEL;
    bank.buf[name] = lv.map(() => []);
    bank.need[name] = lv.length * (rec.vars || 1); bank.done[name] = 0;
    for (let li = 0; li < lv.length; li++) for (let vi = 0; vi < (rec.vars || 1); vi++) bank.queue.push({ name, li, vi });
    if (!bank.busy) { bank.busy = true; bank.t0 = this._now(); this._later(() => this._bake()); }
  }

  _later(fn) { if (this._sync) fn(); else setTimeout(fn, 0); }

  // Rendering happens on the browser's own threads; only setting a sound up and receiving the result happen here.
  // Two are in flight at a time, so a busy frame loop does not hold the queue to one sound a frame.
  _bake() {
    const bank = this.bank;
    while (bank.flying < 2 && bank.queue.length) this._bakeOne(bank.queue.shift());
    if (!bank.flying && !bank.queue.length && bank.busy) {
      bank.busy = false; bank.ms += this._now() - bank.t0;
      const w = bank.waiters; bank.waiters = [];
      for (const fn of w) fn(true);
    }
  }

  _bakeOne(job) {
    const bank = this.bank, rec = RECIPES[job.name], level = (rec.lv || ONE_LEVEL)[job.li];
    let open = true;
    const close = () => { if (open) { open = false; bank.flying--; this._bake(); } };
    const fail = (e) => {
      if (bank.state[job.name] !== 3) { bank.state[job.name] = 3; bank.failed++; }
      // (renderings of this sound that had already arrived are thrown away with it: take them off the count)
      for (const level of bank.buf[job.name] || []) for (const b of level) if (b) { bank.count--; bank.bytes -= b.length * 4; }
      bank.buf[job.name] = null;
      bank.queue = bank.queue.filter((j) => j.name !== job.name);
      this.stats.lastError = 'render ' + job.name + ': ' + (e && e.message || e);
      close();
    };
    bank.flying++;
    try {
      const rate = this.ctx.sampleRate, secs = lengthOf(job.name, level) + 0.03;
      const off = new this._OAC(1, Math.ceil(secs * rate), rate);
      const sink = { ctx: off, white: this.white, brown: this.brown, gk: 1, sfxBus: off.createGain(), lowBus: off.createGain() };
      sink.sfxBus.connect(off.destination);
      const sh = off.createWaveShaper(); sh.curve = this._curve;
      const lo = off.createGain(); lo.gain.value = LOW_OUT;
      sink.lowBus.connect(sh); sh.connect(lo); lo.connect(sink.sfxBus);
      rec.make(sink, 0.002, level);
      const done = (buf) => {
        if (!buf) { fail(new Error('no buffer')); return; }
        if (bank.state[job.name] === 3) { close(); return; }      // (another rendering of this sound failed)
        try {       // the last few milliseconds are faded to nothing, so a sound cut at the buffer's end cannot click
          const d = buf.getChannelData(0), n = Math.min(256, d.length);
          for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n;
        } catch (e) { /* (a buffer that cannot be read can still be played) */ }
        bank.buf[job.name][job.li][job.vi] = buf;
        bank.bytes += buf.length * 4;
        bank.count++;
        if (++bank.done[job.name] === bank.need[job.name]) { bank.state[job.name] = 2; bank.ready++; }
        close();
      };
      const p = off.startRendering();
      if (p && p.then) p.then(done, fail); else off.oncomplete = (e) => done(e.renderedBuffer);
    } catch (e) { fail(e); }
  }

  /** Where the camera is and which way its right-hand side points (on the ground plane). Call every frame. */
  listener(x, y, z, rx, rz) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(rx) && Number.isFinite(rz))) return;
    this._lx = x; this._ly = y; this._lz = z; this._rx = rx; this._rz = rz; this._ear = true;
  }

  /** The sounds asked for next come from this place in the world, until here() is called. Returns this. */
  at(x, y, z) {
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) { this._px = x; this._py = y; this._pz = z; this._placed = true; }
    else this._placed = false;
    return this;
  }

  /** The sounds asked for next are not in the world (menus, score sounds): full volume, in the middle. */
  here() { this._placed = false; return this; }

  /** Where the tyre is, for the rolling and wind loops. */
  tyreAt(x, y, z) {
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) { this._tx = x; this._ty = y; this._tz = z; this._tyre = true; }
    else this._tyre = false;
  }

  // Loudness (into _sg) and left-right position (into _sp) of a place, as heard from the camera.
  _spatial(x, y, z) {
    const dx = x - this._lx, dy = y - this._ly, dz = z - this._lz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this._sg = d > NEAR ? NEAR / d : 1;                                    // (half as loud at twice the distance)
    const side = d > 0.5 ? (dx * this._rx + dz * this._rz) / d : 0;
    this._sp = clamp(side, -1, 1) * PAN_WIDTH * clamp((d - 2) / 8, 0, 1);  // (close by is in the middle; never all in one ear)
  }

  _one(name, k = 0.7, pitch = 1) {
    if (!this.ok && !this.ensureRunning('sound')) { if (!this.ok) return; }
    if (this.muted) return;
    if (!this.offline && this.ctx.state !== 'running') {
      // audio is paused: ask for it back, and keep the sound for a moment in case it returns in time
      if (this._waiting.length < 8) this._waiting.push({ name, k, pitch, at: this._now(), placed: this._placed, x: this._px, y: this._py, z: this._pz });
      else this.stats.dropped++;
      this.ensureRunning('sound');
      return;
    }
    this._fire(name, k, pitch);
  }

  _fire(name, k, pitch) {
    try {
      const rec = RECIPES[name], now = this.ctx.currentTime;
      // where it is
      let g = 1, pan = 0;
      if (this._placed && this._ear) {
        this._spatial(this._px, this._py, this._pz);
        g = this._sg; pan = this._sp;
        if (rec.prio >= 3) g = Math.max(g, FAR_FLOOR);                       // (a big bang is heard from anywhere)
        else if (g < CULL) { this.stats.culled++; return; }
      }
      // the same sound again straight away: up to `poly` of them, spread out so they are heard as that many
      const st = this._starts[name] || (this._starts[name] = [-1e9, -1e9, -1e9]);
      let recent = 0, latest = -1e9, oldest = 0;
      for (let i = 0; i < 3; i++) { if (st[i] > now - rec.gap) recent++; if (st[i] > latest) latest = st[i]; if (st[i] < st[oldest]) oldest = i; }
      if (recent >= (rec.poly || 1)) { this.stats.merged++; return; }
      let t = now + 0.005;
      if (recent) t = Math.max(t, latest + SPREAD + this._rand() * 0.02);
      // which rendering, how loud, what pitch
      const lv = rec.lv || ONE_LEVEL;
      let li = 0;
      for (let i = 1; i < lv.length; i++) if (Math.abs(lv[i] - k) < Math.abs(lv[li] - k)) li = i;
      const vary = rec.semis === 0 ? 0 : (rec.semis || 0.6);
      const tp = this.timePitch, slowed = TIMELESS.has(name) || !(tp >= 0.5 && tp < 1) ? 1 : tp;     // slow motion: the world sounds lower
      const rate = pitch * slowed * Math.pow(2, (this._rand() * 2 - 1) * vary / 12);
      g *= Math.pow(10, (this._rand() * 2 - 1) * 1.5 / 20);                  // (and 1.5 dB either way)
      const bufs = this.bank.buf[name] && this.bank.state[name] === 2 ? this.bank.buf[name][li] : null;
      if (bufs && bufs.length) {
        const v = this._slot(rec.prio, now);
        if (!v) { this.stats.dropped++; return; }
        if (v.stolen) { t = Math.max(t, now + 0.016); v.stolen = false; }
        st[oldest] = t;
        const n = (this._rr[name] = ((this._rr[name] || 0) + 1) % bufs.length);
        const buf = bufs[n], src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        g *= rec.k === 2 ? k / lv[li] : rec.k === 1 ? aff(k) / aff(lv[li]) : aff(k);
        v.gain.gain.cancelScheduledValues(t);
        v.gain.gain.setValueAtTime(g, t);
        // (the voice may have been taken from a sound that had not started yet: nothing of that sound's place is kept)
        if (v.pan) { v.pan.pan.cancelScheduledValues(now); v.pan.pan.setValueAtTime(pan, t); }
        src.connect(v.gain);
        src.onended = this._ended;
        src.start(t);
        v.src = src; v.t1 = t + buf.duration / rate + 0.02;
        v.name = name; v.prio = rec.prio; v.t0 = t;
      } else {
        // Not in memory (yet, or ever on a phone that cannot render): play the recipe itself, at the right loudness
        // and pitch, in the middle. It cannot be cut short once started, so it does not take one of the voices (a
        // voice must always be there to take for a score sound or an explosion); it is counted in a list of its own,
        // and when that is full only a big moment is still let through.
        const ends = this._liveEnds;
        let free = -1, soonest = 0;
        for (let i = 0; i < ends.length; i++) { if (ends[i] <= now) { free = i; break; } if (ends[i] < ends[soonest]) soonest = i; }
        if (free < 0) { if (rec.prio < 3) { this.stats.dropped++; return; } free = soonest; }
        st[oldest] = t;
        this.gk = g * (rec.k ? 1 : aff(k)); this.pitchK = pitch * slowed;
        try { rec.make(this, t, k); } finally { this.gk = 1; this.pitchK = 1; }
        ends[free] = Math.max(ends[free], t + lengthOf(name, k) / (pitch * slowed));
        this.stats.live++;
        this._want(name);
      }
      this.stats.played++;
    } catch (e) { this._err(e, name); }   // audio never throws into the game, but it does not hide the failure
  }

  // A voice to play on: a free one, or the oldest of the least important ones (never a more important one).
  _slot(prio, now) {
    const vs = this.voices;
    let pick = null;
    for (let i = 0; i < vs.length; i++) { if (now >= vs[i].t1) return vs[i]; }
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v.src || v.prio > prio) continue;          // (never a more important sound for a lesser one)
      if (!pick || v.prio < pick.prio || (v.prio === pick.prio && v.t0 < pick.t0)) pick = v;
    }
    if (!pick) return null;
    try {
      pick.gain.gain.cancelScheduledValues(now);
      pick.gain.gain.setTargetAtTime(0, now, 0.004);
      pick.src.stop(now + 0.015);
    } catch (e) { /* (already stopped) */ }
    pick.src = null; pick.stolen = true;
    this.stats.stolen++;
    return pick;
  }

  /** How many one-shot voices are sounding now. */
  voicesBusy() {
    if (!this.ok) return 0;
    let n = 0;
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.voices.length; i++) if (now < this.voices[i].t1) n++;
    for (let i = 0; i < this._liveEnds.length; i++) if (now < this._liveEnds[i]) n++;      // (recipes playing live)
    return n;
  }

  /** Bounce / landing thud. intensity 0..1 */
  thud(intensity = 0.5) { this._one('thud', unit(intensity, 0.5, 0.05, 1)); }

  /** Fence-wire twang: a plucked string. */
  twang(intensity = 0.6) { this._one('twang', unit(intensity, 0.6)); }

  /** Wooden post snapping. */
  crack(intensity = 0.7) { this._one('crack', unit(intensity, 0.6)); }

  /** A slightly silly sheep. */
  baa() { this._one('baa', 1); }
  /** A sheep somewhere nearby, just being a sheep: softer and a touch lower than one that was hit, and as loud as
   *  the ambience setting (level 0..1) says. */
  ambientBaa(level = 1) {
    const v = num(level, 0);
    if (!(v > 0)) return;
    this._one('baa', 0.25 + 0.35 * Math.min(1, v), 0.92);
  }

  moo() { this._one('moo', 1); }

  /** Corrugated iron / woolshed / ute panel. */
  clang(intensity = 0.7) { this._one('clang', unit(intensity, 0.6)); }

  splash(intensity = 0.8) { this._one('splash', unit(intensity, 0.6)); }

  /** Launch whoosh. power 0..1 */
  whoosh(power = 0.7) { this._one('whoosh', unit(power, 0.7)); }

  /** Little score ding; pitch rises with level (0..4). Never placed in the world. */
  ding(level = 0) {
    const placed = this._placed;
    this._placed = false;
    this._one('ding', 1, Math.pow(2, unit(level, 0, 0, 6) / 6));
    this._placed = placed;
  }

  /** A hit in a chain: the ding, a semitone higher for each hit (game/combo.js comboPitch). Heard in the middle. */
  comboNote(count) {
    if (!(count >= 2)) return;
    const placed = this._placed;
    this._placed = false;
    this._one('ding', 0.55, comboPitch(count));
    this._placed = placed;
  }

  /** Crowd-ish cheer + arpeggio for the result card. Never placed in the world. */
  cheer(big = false) {
    const placed = this._placed;
    this._placed = false;
    this._one(big ? 'cheerBig' : 'cheer', 1);
    this._placed = placed;
  }

  /** A result-card sound (highlights.js revealPlan: 'pop', 'record', 'rare'). Never placed in the world. */
  ui(name) {
    const rec = typeof name === 'string' ? UI_SOUNDS[name] : undefined;
    if (!rec) return;
    const placed = this._placed;
    this._placed = false;
    this._one(rec, 1);
    this._placed = placed;
  }

  /** The sounds of the stuff on the hill (stuffData.js `snd`), animals and fire. Unknown names make a soft thud. */
  play(name, k = 0.7) {
    k = unit(k, 0.7);
    if (!RECIPES[name] || NOT_BY_NAME[name]) return this.thud(k * 0.6);
    this._one(name, k);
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
