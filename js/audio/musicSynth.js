// The band. Every instrument is built from oscillators, noise and filters inside an OfflineAudioContext, so the
// music costs nothing in the download and nothing to play: each layer of a tune is rendered once into memory
// (music.js) and looped from there.
//
// Rendering is at 24 kHz, mono: half the memory of 48 kHz, and a phone speaker has little to say above 10 kHz anyway.
import { MUSIC_RATE, STEPS_PER_BAR, hzOf, eventsOf } from './songs.js';

const TAIL = 1.5;         // seconds rendered past the end of a loop and folded back onto its start, so that a note
                          // ringing over the bar line carries on round the loop instead of being cut

/** One second of noise, the same every time (so that a tune renders the same on every phone and in every test). */
export function noiseData(rate = MUSIC_RATE) {
  const d = new Float32Array(rate);
  let s = 0x2f6e2b1;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = (s >>> 8) / 8388608 - 1; }
  return d;
}

// ---- small building blocks. S = { ctx, out, noise } ----
function osc(S, type, f, t, end) {
  const o = S.ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t);
  o.start(t); o.stop(end);
  return o;
}
function noise(S, t, end) {
  const n = S.ctx.createBufferSource();
  n.buffer = S.noise; n.loop = true;
  n.start(t, (t * 7.31) % 0.9); n.stop(end);
  return n;
}
function filt(S, type, f, q = 0.7) {
  const b = S.ctx.createBiquadFilter();
  b.type = type; b.frequency.value = f; b.Q.value = q;
  return b;
}
/** A gain that jumps up and dies away: a struck thing. */
function hitEnv(S, t, peak, decay) {
  const g = S.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  g.gain.setValueAtTime(0, t + decay + 0.001);
  g.connect(S.out);
  return g;
}
/** A gain that comes up, holds and lets go: a blown or bowed thing. Returns the gain node and the time it is silent. */
function holdEnv(S, t, dur, peak, attack, release) {
  const g = S.ctx.createGain(), a = Math.min(attack, dur * 0.5), off = t + Math.max(dur, a + 0.005);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, off);
  g.gain.linearRampToValueAtTime(0, off + release);
  g.connect(S.out);
  return g;
}
/** A wobble of `cents` at `hz` on an oscillator's pitch, coming in after `after` seconds. */
function vibrato(S, o, t, end, hz, cents, after = 0) {
  const l = S.ctx.createOscillator(), d = S.ctx.createGain();
  l.frequency.value = hz;
  d.gain.setValueAtTime(0, t);
  if (after > 0) { d.gain.setValueAtTime(0, t + after); d.gain.linearRampToValueAtTime(cents, t + after + 0.12); } else d.gain.setValueAtTime(cents, t);
  l.connect(d); d.connect(o.detune);
  l.start(t); l.stop(end);
  return l;
}

// ---- the drum kit: (S, t, vel) ----
const DRUMS = {
  kick(S, t, v) {
    const end = t + 0.26, o = osc(S, 'sine', 170, t, end);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.08);
    o.connect(hitEnv(S, t, 0.95 * v, 0.24));
    const n = noise(S, t, t + 0.03), f = filt(S, 'highpass', 2000);
    n.connect(f); f.connect(hitEnv(S, t, 0.25 * v, 0.014));
  },
  softkick(S, t, v) {
    const o = osc(S, 'sine', 120, t, t + 0.2);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.07);
    o.connect(hitEnv(S, t, 0.7 * v, 0.17));
  },
  snare(S, t, v) {
    const n = noise(S, t, t + 0.2), f = filt(S, 'bandpass', 2200, 0.7);
    n.connect(f); f.connect(hitEnv(S, t, 0.8 * v, 0.17));
    const o = osc(S, 'triangle', 205, t, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    o.connect(hitEnv(S, t, 0.5 * v, 0.09));
  },
  hat(S, t, v) { const n = noise(S, t, t + 0.06), f = filt(S, 'highpass', 7500); n.connect(f); f.connect(hitEnv(S, t, 0.34 * v, 0.04)); },
  openhat(S, t, v) { const n = noise(S, t, t + 0.2), f = filt(S, 'highpass', 6500); n.connect(f); f.connect(hitEnv(S, t, 0.34 * v, 0.17)); },
  tamb(S, t, v) { const n = noise(S, t, t + 0.08), f = filt(S, 'bandpass', 8500, 1.2); n.connect(f); f.connect(hitEnv(S, t, 0.5 * v, 0.055)); },
  shaker(S, t, v) {
    const n = noise(S, t, t + 0.09), f = filt(S, 'bandpass', 5500, 1), g = S.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4 * v, t + 0.018); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075); g.gain.setValueAtTime(0, t + 0.08);
    n.connect(f); f.connect(g); g.connect(S.out);
  },
  // (two square waves a fifth-and-a-bit apart through a band-pass: the cowbell of every drum machine)
  cowbell(S, t, v) {
    const f = filt(S, 'bandpass', 900, 1.4), g = hitEnv(S, t, 0.55 * v, 0.3);
    osc(S, 'square', 560, t, t + 0.32).connect(f); osc(S, 'square', 845, t, t + 0.32).connect(f);
    f.connect(g);
  },
  tom(S, t, v) {
    const o = osc(S, 'sine', 175, t, t + 0.24);
    o.frequency.exponentialRampToValueAtTime(105, t + 0.15);
    o.connect(hitEnv(S, t, 0.8 * v, 0.22));
  },
  crash(S, t, v) { const n = noise(S, t, t + 1.3), f = filt(S, 'highpass', 5000); n.connect(f); f.connect(hitEnv(S, t, 0.45 * v, 1.2)); },
  rim(S, t, v) {
    osc(S, 'sine', 1750, t, t + 0.04).connect(hitEnv(S, t, 0.4 * v, 0.025));
    const n = noise(S, t, t + 0.03), f = filt(S, 'bandpass', 3000, 1); n.connect(f); f.connect(hitEnv(S, t, 0.25 * v, 0.018));
  },
  blockhi(S, t, v) { osc(S, 'sine', 1150, t, t + 0.08).connect(hitEnv(S, t, 0.5 * v, 0.06)); },
  blocklo(S, t, v) { osc(S, 'sine', 820, t, t + 0.08).connect(hitEnv(S, t, 0.5 * v, 0.06)); },
  // ---- 1.33: the Japanese and Nepali chase bands ----
  // taiko: a big barrel drum, a low boom that drops in pitch with a slap of skin on top
  taiko(S, t, v) {
    const o = osc(S, 'sine', 105, t, t + 0.55);
    o.frequency.exponentialRampToValueAtTime(58, t + 0.18);
    o.connect(hitEnv(S, t, 1.0 * v, 0.5));
    const n = noise(S, t, t + 0.06), f = filt(S, 'lowpass', 900); n.connect(f); f.connect(hitEnv(S, t, 0.45 * v, 0.05));
  },
  // a smaller taiko, higher and drier (the fills)
  taikohi(S, t, v) {
    const o = osc(S, 'sine', 230, t, t + 0.22);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
    o.connect(hitEnv(S, t, 0.75 * v, 0.2));
    const n = noise(S, t, t + 0.03), f = filt(S, 'bandpass', 1400, 1); n.connect(f); f.connect(hitEnv(S, t, 0.3 * v, 0.02));
  },
  // hyoshigi: two hardwood clappers, a hard high clack
  hyoshigi(S, t, v) {
    osc(S, 'sine', 2350, t, t + 0.05).connect(hitEnv(S, t, 0.55 * v, 0.035));
    osc(S, 'sine', 3720, t, t + 0.04).connect(hitEnv(S, t, 0.25 * v, 0.02));
    const n = noise(S, t, t + 0.02), f = filt(S, 'bandpass', 4200, 2); n.connect(f); f.connect(hitEnv(S, t, 0.3 * v, 0.012));
  },
  // madal: the Nepali barrel drum. The big head goes "dhum" with a bend up; the small head "ta"
  madallo(S, t, v) {
    const o = osc(S, 'sine', 92, t, t + 0.3);
    o.frequency.exponentialRampToValueAtTime(128, t + 0.12);
    o.connect(hitEnv(S, t, 0.9 * v, 0.27));
  },
  madalhi(S, t, v) {
    const o = osc(S, 'triangle', 420, t, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(330, t + 0.06);
    o.connect(hitEnv(S, t, 0.55 * v, 0.1));
    const n = noise(S, t, t + 0.02), f = filt(S, 'bandpass', 2600, 1.5); n.connect(f); f.connect(hitEnv(S, t, 0.25 * v, 0.015));
  },
  // a yak bell: a heavy clank with bell overtones that are not in tune with each other
  yakbell(S, t, v) {
    for (const [f, a, d] of [[540, 0.5, 0.7], [1310, 0.3, 0.45], [2170, 0.18, 0.3], [2990, 0.1, 0.2]]) osc(S, 'sine', f, t, t + d + 0.02).connect(hitEnv(S, t, a * v, d));
  },
};

// ---- the players: (S, t, dur, notes (midi), vel) ----
const INSTS = {
  // slap bass: bright at the pluck, closing fast ("bwow")
  slap(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.88, end = t + d + 0.06;
    const lp = filt(S, 'lowpass', 3200, 5);
    lp.frequency.setValueAtTime(Math.min(4200, f0 * 26), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(320, f0 * 3), t + 0.13);
    const g = holdEnv(S, t, d, 0.6 * v, 0.004, 0.03), sq = S.ctx.createGain();
    sq.gain.value = 0.5;
    osc(S, 'sawtooth', f0, t, end).connect(lp);
    osc(S, 'square', f0, t, end).connect(sq); sq.connect(lp);
    lp.connect(g);
  },
  // tuba: round, a little late, and it scoops up to every note
  tuba(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.85, end = t + d + 0.1;
    const o = osc(S, 'sawtooth', f0 * 0.94, t, end);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
    const lp = filt(S, 'lowpass', Math.min(900, f0 * 4.5), 0.9);
    o.connect(lp); lp.connect(holdEnv(S, t, d, 0.8 * v, 0.03, 0.07));
  },
  // a cheap electric organ: a few drawbars and too much vibrato
  organ(S, t, dur, notes, v) {
    const d = dur * 0.9, end = t + d + 0.05, g = holdEnv(S, t, d, 0.28 * v, 0.006, 0.03);
    // (the drawbars are the oscillator's own wave: one oscillator a note, not four)
    if (!S.organ) S.organ = S.ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 0.5, 0.3, 0.2, 0.12]));
    const l = S.ctx.createOscillator(), dep = S.ctx.createGain();
    l.frequency.value = 6.2; dep.gain.value = 7;
    l.connect(dep); l.start(t); l.stop(end);
    for (const n of notes) {
      const o = S.ctx.createOscillator();
      o.setPeriodicWave(S.organ);
      o.frequency.setValueAtTime(hzOf(n), t);
      dep.connect(o.detune);
      o.connect(g);
      o.start(t); o.stop(end);
    }
  },
  // a brass section: two saws a note, opening up as they are blown
  brass(S, t, dur, notes, v) {
    const d = dur * 0.9, end = t + d + 0.08, lp = filt(S, 'lowpass', 600, 1);
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.linearRampToValueAtTime(3400, t + 0.035);
    lp.frequency.linearRampToValueAtTime(1700, t + 0.2);
    const g = holdEnv(S, t, d, 0.2 * v, 0.02, 0.05);
    for (const n of notes) for (const cents of [-7, 7]) { const o = osc(S, 'sawtooth', hzOf(n), t, end); o.detune.value = cents; o.connect(lp); }
    lp.connect(g);
  },
  // the orchestra hit: everyone at once, very briefly
  hit(S, t, dur, notes, v) {
    const end = t + 0.62, lp = filt(S, 'lowpass', 6000, 0.8);
    lp.frequency.setValueAtTime(6000, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.32);
    const g = hitEnv(S, t, 0.24 * v, 0.58);
    for (const n of notes) for (const cents of [-11, 0, 11]) { const o = osc(S, 'sawtooth', hzOf(n), t, end); o.detune.value = cents; o.connect(lp); }
    const sub = osc(S, 'square', hzOf(notes[0] - 12), t, end), sg = S.ctx.createGain();
    sg.gain.value = 0.6; sub.connect(sg); sg.connect(lp);
    const nz = noise(S, t, t + 0.1), bp = filt(S, 'bandpass', 1500, 0.6), ng = S.ctx.createGain();
    ng.gain.setValueAtTime(1.2, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    nz.connect(bp); bp.connect(ng); ng.connect(lp);
    lp.connect(g);
  },
  // a kazoo: a buzz through a tube, scooping up to its notes and wobbling on the long ones
  kazoo(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.92, end = t + d + 0.06;
    const bp = filt(S, 'bandpass', 1600, 1.8), raw = S.ctx.createGain(), g = holdEnv(S, t, d, 0.5 * v, 0.015, 0.04);
    raw.gain.value = 0.28;
    for (const [type, cents] of [['sawtooth', 0], ['sawtooth', 9], ['square', 0]]) {
      const o = osc(S, type, f0 * 0.92, t, end);
      o.frequency.exponentialRampToValueAtTime(f0, t + 0.045);
      o.detune.value = cents;
      if (d >= 0.28 && cents === 0) vibrato(S, o, t, end, 6.5, 16, 0.1);
      o.connect(bp); o.connect(raw);
    }
    bp.connect(g); raw.connect(g);
  },
  // somebody whistling, hands in pockets
  whistle(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.9, end = t + d + 0.08, g = holdEnv(S, t, d, 0.5 * v, 0.03, 0.05);
    const o = osc(S, 'sine', f0 * 0.89, t, end);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.06);
    if (d >= 0.25) vibrato(S, o, t, end, 5.5, 18, 0.14);
    o.connect(g);
    const o2 = osc(S, 'sine', f0 * 2, t, end), a2 = S.ctx.createGain();
    a2.gain.value = 0.07; o2.connect(a2); a2.connect(g);
    const nz = noise(S, t, end), bp = filt(S, 'bandpass', f0, 9), ng = S.ctx.createGain();
    ng.gain.value = 0.35; nz.connect(bp); bp.connect(ng); ng.connect(g);
  },
  // a sheep that can hold a note: a buzz through two mouth-shaped filters, bleating nine times a second
  baa(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.95, end = t + d + 0.1, g = holdEnv(S, t, d, 0.6 * v, 0.05, 0.08);
    const o = osc(S, 'sawtooth', f0 * 1.06, t, end);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.04);
    vibrato(S, o, t, end, 9, 32);
    const trem = S.ctx.createGain(), l = S.ctx.createOscillator(), ld = S.ctx.createGain();
    trem.gain.value = 0.62; l.frequency.value = 9; ld.gain.value = 0.38;
    l.connect(ld); ld.connect(trem.gain); l.start(t); l.stop(end);
    const lp = filt(S, 'lowpass', 3200, 0.7);
    for (const [f, q, lvl] of [[760, 5, 1], [1700, 6, 0.6]]) { const b = filt(S, 'bandpass', f, q), a = S.ctx.createGain(); a.gain.value = lvl; o.connect(b); b.connect(a); a.connect(lp); }
    lp.connect(trem); trem.connect(g);
  },
  // a slide whistle going up
  slideup(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), end = t + dur + 0.08, g = holdEnv(S, t, dur, 0.4 * v, 0.03, 0.05);
    const o = osc(S, 'sine', f0 * 0.5, t, end);
    o.frequency.exponentialRampToValueAtTime(f0 * 2, t + dur);
    vibrato(S, o, t, end, 7, 12);
    o.connect(g);
  },
  // the sad trombone: every note droops, and the last one gives up altogether
  trombone(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), last = dur > 0.9, d = dur * (last ? 0.98 : 0.86), end = t + d + 0.14;
    const o = osc(S, 'sawtooth', f0, t, end);
    o.frequency.setValueAtTime(f0, t + d * 0.55);
    o.frequency.exponentialRampToValueAtTime(f0 * (last ? 0.84 : 0.965), t + d);
    if (last) vibrato(S, o, t, end, 5, 28, 0.2);
    const lp = filt(S, 'lowpass', 350, 2.2);
    lp.frequency.setValueAtTime(350, t);
    lp.frequency.linearRampToValueAtTime(1500, t + 0.09);
    lp.frequency.linearRampToValueAtTime(520, t + d);
    o.connect(lp); lp.connect(holdEnv(S, t, d, 0.6 * v, 0.04, 0.1));
  },
  // ---- 1.33 ----
  // shamisen: a hard plectrum on a skin-covered body: bright twang, a buzz (sawari), dying fast
  shamisen(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = Math.min(0.5, dur * 1.2), end = t + d + 0.04;
    const lp = filt(S, 'lowpass', 5200, 3);
    lp.frequency.setValueAtTime(6000, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(700, f0 * 2.5), t + 0.12);
    const o = osc(S, 'sawtooth', f0 * 1.015, t, end);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.02);
    const o2 = osc(S, 'square', f0 * 2, t, end), a2 = S.ctx.createGain();
    a2.gain.value = 0.18; o2.connect(a2); a2.connect(lp);
    o.connect(lp); lp.connect(hitEnv(S, t, 0.7 * v, d));
    const n = noise(S, t, t + 0.015), f = filt(S, 'highpass', 3000); n.connect(f); f.connect(hitEnv(S, t, 0.3 * v, 0.012));
  },
  // koto: a plucked zither, round and ringing
  koto(S, t, dur, notes, v) {
    for (const m of notes) {
      const f0 = hzOf(m), d = Math.max(0.35, Math.min(1.1, dur * 2)), end = t + d + 0.03;
      osc(S, 'triangle', f0, t, end).connect(hitEnv(S, t, 0.55 * v / notes.length, d));
      osc(S, 'sine', f0 * 2, t, end).connect(hitEnv(S, t, 0.18 * v / notes.length, d * 0.5));
    }
  },
  // synth-brass stab: detuned saws with a filter that opens and snaps shut (the 1990s arcade "BWAP")
  stab(S, t, dur, notes, v) {
    const d = Math.min(dur * 0.8, 0.3), end = t + d + 0.08;
    const lp = filt(S, 'lowpass', 900, 2.5);
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.linearRampToValueAtTime(4200, t + 0.02);
    lp.frequency.exponentialRampToValueAtTime(800, t + d);
    for (const m of notes) for (const c of [-9, 9]) { const o = osc(S, 'sawtooth', hzOf(m), t, end); o.detune.value = c; o.connect(lp); }
    lp.connect(holdEnv(S, t, d, 0.45 * v / Math.sqrt(notes.length), 0.006, 0.06));
  },
  // bansuri: the bamboo flute: a soft tone with plenty of breath, sliding up to each note
  bansuri(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), d = dur * 0.92, end = t + d + 0.08, g = holdEnv(S, t, d, 0.5 * v, 0.035, 0.06);
    const o = osc(S, 'sine', f0 * 0.94, t, end);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
    if (d >= 0.25) vibrato(S, o, t, end, 5.2, 22, 0.12);
    o.connect(g);
    const o3 = osc(S, 'triangle', f0, t, end), a3 = S.ctx.createGain();
    a3.gain.value = 0.25; o3.connect(a3); a3.connect(g);
    const nz = noise(S, t, end), bp = filt(S, 'bandpass', f0 * 2, 3), ng = S.ctx.createGain();
    ng.gain.value = 0.22; nz.connect(bp); bp.connect(ng); ng.connect(g);
  },
  // a jaw harp
  boing(S, t, dur, notes, v) {
    const f0 = hzOf(notes[0]), end = t + dur + 0.02, bp = filt(S, 'bandpass', 500, 9);
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(2800, t + dur * 0.3);
    bp.frequency.exponentialRampToValueAtTime(600, t + dur);
    osc(S, 'sawtooth', f0, t, end).connect(bp);
    bp.connect(hitEnv(S, t, 1.2 * v, dur));
  },
};

export const DRUM_NAMES = Object.keys(DRUMS);
export const INST_NAMES = Object.keys(INSTS);

/** Put one layer's notes into a context. Returns how many notes and hits were placed. */
export function play(S, def, bpm) {
  const step = 60 / bpm / 4;
  let n = 0;
  for (const e of eventsOf(def)) {
    const t = e.step * step;
    if (e.kind === 'drum') { const d = DRUMS[e.name]; if (!d) throw new Error('no such drum: ' + e.name); d(S, t, e.vel); } else { const i = INSTS[e.name]; if (!i) throw new Error('no such instrument: ' + e.name); i(S, t, e.len * step, e.notes, e.vel); }
    n++;
  }
  return n;
}

const barsOf = (def) => Math.max(...def.parts.map((p) => (p.hits || p.bars).length));

/**
 * Render one layer of a tune, or one stinger, into memory.
 *   OAC: the OfflineAudioContext class. def: a stem of a song or a stinger (songs.js). bpm. loop: true for a layer of
 *   a tune (its tail is folded back onto its start and its length is exactly the tune's).
 * Resolves to { data: Float32Array, rate, peak, rms, notes }.
 *   A loop is brought to def.level as its average level (so the mix does not depend on how each instrument was
 *   guessed), or to def.peak as its loudest moment where the layer says so (drums); a stinger to def.level * 4 as
 *   its peak. Nothing is ever brought above 0.9.
 */
export function render(OAC, def, bpm, loop, rate = MUSIC_RATE) {
  return new Promise((resolve, reject) => {
    try {
      const step = 60 / bpm / 4, L = Math.round(barsOf(def) * STEPS_PER_BAR * step * rate), tail = Math.round(TAIL * rate);
      const off = new OAC(1, L + tail, rate);
      const nb = off.createBuffer(1, rate, rate);
      nb.getChannelData(0).set(noiseData(rate));
      const S = { ctx: off, out: off.createGain(), noise: nb };
      S.out.connect(off.destination);
      const notes = play(S, def, bpm);
      const done = (buf) => {
        try {
          if (!buf) throw new Error('no buffer');
          const src = buf.getChannelData(0), n = loop ? L : L + tail, data = new Float32Array(n);
          data.set(src.subarray(0, n));
          if (loop) for (let i = 0; i < tail && i < L; i++) data[i] += src[L + i];
          else for (let i = 0; i < 256; i++) data[n - 1 - i] *= i / 256;
          let peak = 0, sq = 0;
          for (let i = 0; i < n; i++) { const a = data[i] < 0 ? -data[i] : data[i]; if (a > peak) peak = a; sq += a * a; }
          let rms = Math.sqrt(sq / n);
          if (peak > 1e-6) {
            let k = def.peak ? def.peak / peak : loop ? def.level / rms : (def.level * 4) / peak;
            if (peak * k > 0.9) k = 0.9 / peak;
            for (let i = 0; i < n; i++) data[i] *= k;
            peak *= k; rms *= k;
          }
          resolve({ data, rate, peak, rms, notes });
        } catch (e) { reject(e); }
      };
      const p = off.startRendering();
      if (p && p.then) p.then(done, reject); else off.oncomplete = (e) => done(e.renderedBuffer);
    } catch (e) { reject(e); }
  });
}
