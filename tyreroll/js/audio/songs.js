// The game's music, as data: two original tunes and a handful of stingers. No Web Audio here: this file is read by
// the tests in Node, by the renderer (musicSynth.js) and by the director (musicDirector.js).
//
// Notation. Time is counted in sixteenth notes ("steps"), 16 to a bar of 4/4. A melodic part is one string per bar of
// tokens "E4:2" (a note, 2 steps long), "[E3,G#3,B3]:1" (a chord), ".:4" (a rest); "E4!:2" is an accented note and
// "E4?:2" a soft one. The lengths in a bar must add up to 16 (a test checks). A drum part is one 16-character string
// per bar and per drum: "x" a hit, "X" an accent, "o" a soft one, "." nothing.
//
// Tempos are chosen so that a step is a whole number of samples at the rate the music is rendered at (24 kHz):
// 150 beats a minute is 2400 samples a step, 100 is 3600. A loop is then an exact number of samples and several
// layers looping together cannot drift.

export const MUSIC_RATE = 24000;
export const STEPS_PER_BAR = 16;

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "E4" -> 64, "G#3" -> 56, "Bb2" -> 46. Middle C is C4 = 60; A4 = 69 = 440 Hz. */
export function midiOf(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error('not a note: ' + name);
  return 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export const hzOf = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** Bars of tokens -> [{ step, len, notes: [midi...], vel }] (step counted from the start of the part). */
export function parseBars(bars) {
  const out = [];
  bars.forEach((bar, b) => {
    let at = 0;
    for (const tok of bar.trim().split(/\s+/)) {
      const m = /^(\[[^\]]+\]|[A-G][#b]?-?\d|\.)([!?]?):(\d+)$/.exec(tok);
      if (!m) throw new Error(`bar ${b + 1}: cannot read "${tok}"`);
      const len = +m[3];
      if (m[1] !== '.') {
        const names = m[1][0] === '[' ? m[1].slice(1, -1).split(',') : [m[1]];
        out.push({ step: b * STEPS_PER_BAR + at, len, notes: names.map(midiOf), vel: m[2] === '!' ? 1 : m[2] === '?' ? 0.55 : 0.8 });
      }
      at += len;
    }
    if (at !== STEPS_PER_BAR) throw new Error(`bar ${b + 1} is ${at} steps long, not ${STEPS_PER_BAR}: "${bar}"`);
  });
  return out;
}

/** Bars of "x..." strings -> [{ step, vel }]. */
export function parseHits(bars) {
  const out = [];
  bars.forEach((bar, b) => {
    if (bar.length !== STEPS_PER_BAR) throw new Error(`drum bar ${b + 1} is ${bar.length} long: "${bar}"`);
    for (let i = 0; i < STEPS_PER_BAR; i++) {
      const c = bar[i];
      if (c === '.') continue;
      if (c !== 'x' && c !== 'X' && c !== 'o') throw new Error(`drum bar ${b + 1}: "${c}"`);
      out.push({ step: b * STEPS_PER_BAR + i, vel: c === 'X' ? 1 : c === 'o' ? 0.45 : 0.75 });
    }
  });
  return out;
}

const rep = (bar, n) => Array.from({ length: n }, () => bar);

// ------------------------------------------------------------------------------------------------ the roll tune
// "Down the Hill": 150 a minute, E, a rock-and-cowbell arcade racer with a kazoo for a lead and sheep on backing
// vocals. Eight bars: E E D A | E E G-A B.
const ROLL_CHORDS = ['E', 'E', 'D', 'A', 'E', 'E', 'G', 'B'];

const ROLL = {
  name: 'roll', bpm: 150, bars: 8, key: 'E',
  // the chord in each half bar (root as a pitch class, and the notes that belong to it), for the tests and for
  // tuning stingers to the tune
  chords: [['E', 'E'], ['E', 'E'], ['D', 'D'], ['A', 'A'], ['E', 'E'], ['E', 'E'], ['G', 'A'], ['B', 'B']],
  // what may be played against each chord (pitch classes): the chord, plus the passing notes this tune uses
  scale: { E: 'E F# G# A B C# D', D: 'D E F# A B', A: 'A B C# E F#', G: 'G A B D', B: 'B C# D# F# A' },
  // layers, from the one that is always there to the one that only comes in when all hell has broken loose.
  // How loud: `level` is the layer's average level (players that hold their notes); `peak` is its loudest moment
  // (drums: an average says little about something that is mostly silence between hits).
  stems: {
    drums: { peak: 0.9, pan: 0, parts: [
      { drum: 'kick', hits: [...rep('X...x...X...x...', 7), 'X...x...X..x..x.'] },
      { drum: 'hat', hits: rep('x.o.x.o.x.o.x.o.', 8) },
    ] },
    bass: { level: 0.14, pan: 0, parts: [{ inst: 'slap', bars: [
      'E2!:2 E3:1 E2:1 .:1 E2:1 E3:2 E2!:2 E3:1 E2:1 D3:2 B2:2',
      'E2!:2 E3:1 E2:1 .:1 E2:1 E3:2 E2!:2 E3:1 E2:1 G#2:2 B2:2',
      'D2!:2 D3:1 D2:1 .:1 D2:1 D3:2 D2!:2 D3:1 D2:1 F#2:2 A2:2',
      'A2!:2 A3:1 A2:1 .:1 A2:1 A3:2 A2!:2 A3:1 A2:1 C#3:2 E3:2',
      'E2!:2 E3:1 E2:1 .:1 E2:1 E3:2 E2!:2 E3:1 E2:1 D3:2 B2:2',
      'E2!:2 E3:1 E2:1 .:1 E2:1 E3:2 E2!:2 E3:1 E2:1 G#2:2 B2:2',
      'G2!:2 G3:1 G2:1 .:1 G2:1 G3:2 A2!:2 A3:1 A2:1 .:1 A2:1 A3:2',
      'B2!:2 B3:1 B2:1 .:1 B2:1 B3:2 B2:1 B2:1 B2:1 B2:1 D#3:1 D#3:1 F#3:1 F#3:1',
    ] }] },
    kit: { peak: 0.9, pan: 0.1, parts: [
      { drum: 'snare', hits: [...rep('....X..o....X...', 7), '....X..o..x.XxXX'] },
      { drum: 'openhat', hits: [...rep('..x...x...x...x.', 7), '..x...x...x.....'] },
      { drum: 'tom', hits: [...rep('................', 7), '.........x.x....'] },
      { drum: 'crash', hits: ['X...............', ...rep('................', 3), 'x...............', ...rep('................', 3)] },
    ] },
    organ: { level: 0.085, pan: -0.35, parts: [{ inst: 'organ', bars: [
      ...rep('.:2 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:1', 2),
      '.:2 [F#3,A3,D4]:1 .:3 [F#3,A3,D4]:1 .:3 [F#3,A3,D4]:1 .:3 [F#3,A3,D4]:1 .:1',
      '.:2 [A3,C#4,E4]:1 .:3 [A3,C#4,E4]:1 .:3 [A3,C#4,E4]:1 .:3 [A3,C#4,E4]:1 .:1',
      ...rep('.:2 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:3 [G#3,B3,E4]:1 .:1', 2),
      '.:2 [G3,B3,D4]:1 .:3 [G3,B3,D4]:1 .:3 [A3,C#4,E4]:1 .:3 [A3,C#4,E4]:1 .:1',
      '.:2 [F#3,B3,D#4]:1 .:3 [F#3,B3,D#4]:1 .:1 [F#3,B3,D#4]:2 [F#3,B3,D#4]:2 [F#3,B3,D#4]:2 .:2',
    ] }] },
    lead: { level: 0.11, pan: 0.3, parts: [
      { inst: 'kazoo', bars: [
        'B4!:2 B4:1 G#4:1 B4:2 E5!:2 .:2 C#5:2 B4:2 G#4:2',
        'E4:2 G#4:2 B4:2 G#4:2 B4!:4 .:4',
        'A4!:2 A4:1 F#4:1 A4:2 D5!:2 .:2 B4:2 A4:2 F#4:2',
        'E4:2 A4:2 C#5:2 A4:2 C#5!:3 E5:1 C#5:4',
        'B4!:2 B4:1 G#4:1 B4:2 E5!:2 .:2 F#5:2 E5:2 B4:2',
        'G#4:2 B4:2 E5:2 G#5!:2 E5:4 .:4',
        'D5!:2 D5:1 B4:1 D5:2 G4:2 E5!:2 E5:1 C#5:1 E5:2 A4:2',
        'F#5!:2 D#5:2 B4:2 F#4:2 B4:1 B4:1 D#5:1 D#5:1 F#5!:2 .:2',
      ] },
      // the brass section answers in the gaps
      { inst: 'brass', bars: [
        '.:16', '.:12 [E4,G#4,B4]!:1 .:1 [E4,G#4,B4]:2', '.:16', '.:16',
        '.:16', '.:12 [G#4,B4,E5]!:1 .:1 [G#4,B4,E5]:2', '.:16', '.:14 [F#4,B4,D#5]!:2',
      ] },
    ] },
    mayhem: { peak: 0.9, pan: -0.15, parts: [
      { drum: 'cowbell', hits: rep('X...x...X...x.x.', 8) },
      { drum: 'tamb', hits: rep('..xx..xx..xx..xx', 8) },
      { inst: 'hit', bars: ['[E3,E4]!:2 .:14', '.:16', '[D3,D4]!:2 .:14', '.:16', '[E3,E4]!:2 .:14', '.:16', '[G3,G4]!:2 .:6 [A3,A4]!:2 .:6', '.:16'] },
      // the flock joins in
      { inst: 'baa', bars: ['.:16', '.:12 B4:4', '.:16', '.:12 E5:4', '.:16', '.:12 B4:4', '.:16', '.:12 F#4:4'] },
    ] },
  },
};

// ------------------------------------------------------------------------------------------------ the waiting tune
// "Smoko": 100 a minute, A, an oom-pah with a tuba, a whistler and a horse going past. Eight bars:
// A F#m D E | A F#m D-E A.
const PAH = (c) => `.:4 ${c}:2 .:6 ${c}:2 .:2`;
const MENU = {
  name: 'menu', bpm: 100, bars: 8, key: 'A',
  chords: [['A', 'A'], ['F#', 'F#'], ['D', 'D'], ['E', 'E'], ['A', 'A'], ['F#', 'F#'], ['D', 'E'], ['A', 'A']],
  scale: { A: 'A B C# E F# G#', 'F#': 'F# A B C# E', D: 'D E F# A B', E: 'E F# G# B D' },
  stems: {
    rhythm: { level: 0.13, pan: 0, parts: [
      { inst: 'tuba', bars: [
        'A2!:3 .:5 E2:3 .:3 G#2:2', 'F#2!:3 .:5 C#3:3 .:3 E2:2', 'D3!:3 .:5 A2:3 .:3 F#2:2', 'E2!:3 .:5 B2:3 .:1 E2:2 G#2:2',
        'A2!:3 .:5 E2:3 .:3 G#2:2', 'F#2!:3 .:5 C#3:3 .:3 E2:2', 'D3!:3 .:5 E2!:3 .:5', 'A2!:3 .:5 E2:3 .:1 A2:4',
      ] },
      { drum: 'softkick', hits: rep('x.......x.......', 8) },
      { drum: 'shaker', hits: rep('o.x.o.x.o.x.o.x.', 8) },
      { drum: 'rim', hits: rep('....x.......x...', 8) },
      // clip, clop
      { drum: 'blockhi', hits: [...rep('..........x.....', 3), '..x.......x.....', ...rep('..........x.....', 3), '..x.......x.....'] },
      { drum: 'blocklo', hits: [...rep('...........x....', 3), '...x.......x....', ...rep('...........x....', 3), '...x.......x....'] },
    ] },
    chords: { level: 0.075, pan: -0.3, parts: [
      { inst: 'organ', bars: [
        PAH('[A3,C#4,E4]'), PAH('[A3,C#4,F#4]'), PAH('[A3,D4,F#4]'), PAH('[G#3,B3,E4]'),
        PAH('[A3,C#4,E4]'), PAH('[A3,C#4,F#4]'), '.:4 [A3,D4,F#4]:2 .:6 [G#3,B3,E4]:2 .:2', PAH('[A3,C#4,E4]'),
      ] },
      { inst: 'boing', bars: ['.:16', '.:16', '.:16', '.:12 E3:4', '.:16', '.:16', '.:16', '.:12 A2:4'] },
    ] },
    lead: { level: 0.09, pan: 0.25, parts: [{ inst: 'whistle', bars: [
      // (bars 1 and 5 end on B, not A: the tuba walks down through G# under that note)
      'E5!:3 C#5:1 E5:2 A5:2 .:2 E5:2 C#5:2 B4:2',
      'C#5!:3 A4:1 C#5:2 F#5:2 .:2 C#5:2 A4:2 F#4:2',
      'D5!:3 A4:1 D5:2 F#5:2 .:2 E5:2 D5:2 A4:2',
      'B4:2 E5:2 G#5:2 E5:2 B4!:4 .:4',
      'E5!:3 C#5:1 E5:2 A5:2 .:2 E5:2 C#5:2 B4:2',
      'C#5!:3 A4:1 C#5:2 F#5:2 .:2 A5:2 F#5:2 C#5:2',
      'D5:2 F#5:2 A5!:2 F#5:2 E5:2 G#5:2 B5!:2 G#5:2',
      'A5!:6 .:2 E5:2 C#5:2 A4:4',
    ] }] },
  },
};

// ------------------------------------------------------------------------------------------------ the chase tunes (1.33)
// Each place has its own roll tune, with the same six layers as "Down the Hill" (the director brings them in the same
// way). NZ has recorded beds as well (music_nz_cruise / music_nz_overdrive): "Down the Hill" is what NZ plays until
// they are decoded, and what plays if they cannot be.

// "Kumano Dash": 150 a minute, D minor, a frantic arcade chase on the pilgrim trail: shamisen riffing, koto running
// up and down, taiko and hyoshigi clappers, and synth-brass stabs. Eight bars: Dm Dm Bb C | Dm Dm G-A A.
const JP_D = 'D4:2 F4:2 A4:2 D5:2 A4:2 F4:2 D4:2 A3:2';
const ROLL_JP = {
  name: 'rollJp', bpm: 150, bars: 8, key: 'D',
  chords: [['D', 'D'], ['D', 'D'], ['A#', 'A#'], ['C', 'C'], ['D', 'D'], ['D', 'D'], ['G', 'A'], ['A', 'A']],
  scale: { D: 'D E F G A C', 'A#': 'A# C D F G', C: 'C D E G A', G: 'G A A# C D F', A: 'A C# D E G' },
  stems: {
    drums: { peak: 0.9, pan: 0, parts: [
      { drum: 'taiko', hits: [...rep('X.....x.X..x....', 7), 'X..x..x.X.xxXXXX'] },
      { drum: 'hat', hits: rep('x.x.x.x.x.x.x.x.', 8) },
    ] },
    bass: { level: 0.14, pan: 0, parts: [{ inst: 'slap', bars: [
      'D2!:2 D3:1 D2:1 .:1 D2:1 A2:2 D2!:2 D3:1 D2:1 F2:2 A2:2',
      'D2!:2 D3:1 D2:1 .:1 D2:1 A2:2 D2!:2 D3:1 D2:1 C3:2 A2:2',
      'A#2!:2 A#3:1 A#2:1 .:1 A#2:1 F2:2 A#2!:2 A#3:1 A#2:1 D3:2 F3:2',
      'C3!:2 C4:1 C3:1 .:1 C3:1 G2:2 C3!:2 C4:1 C3:1 E3:2 G2:2',
      'D2!:2 D3:1 D2:1 .:1 D2:1 A2:2 D2!:2 D3:1 D2:1 F2:2 A2:2',
      'D2!:2 D3:1 D2:1 .:1 D2:1 A2:2 D2!:2 D3:1 D2:1 C3:2 A2:2',
      'G2!:2 G3:1 G2:1 .:1 G2:1 D3:2 A2!:2 A3:1 A2:1 .:1 A2:1 E3:2',
      'A2!:2 A3:1 A2:1 .:1 A2:1 E3:2 A2:1 A2:1 A2:1 A2:1 C#3:1 C#3:1 E3:1 E3:1',
    ] }] },
    kit: { peak: 0.9, pan: 0.1, parts: [
      { drum: 'snare', hits: [...rep('....X.......X..x', 7), '....X.....x.XxXX'] },
      { drum: 'hyoshigi', hits: rep('..x...x...x...x.', 8) },
      { drum: 'crash', hits: ['X...............', ...rep('................', 3), 'x...............', ...rep('................', 3)] },
    ] },
    organ: { level: 0.085, pan: -0.35, parts: [{ inst: 'koto', bars: [
      JP_D, JP_D,
      'A#3:2 D4:2 F4:2 A#4:2 F4:2 D4:2 A#3:2 F3:2',
      'C4:2 E4:2 G4:2 C5:2 G4:2 E4:2 C4:2 G3:2',
      JP_D, JP_D,
      'G3:2 A#3:2 D4:2 G4:2 A3:2 C#4:2 E4:2 A4:2',
      'A3:2 C#4:2 E4:2 A4:2 E4:2 C#4:2 A3:2 E3:2',
    ] }] },
    lead: { level: 0.11, pan: 0.3, parts: [
      { inst: 'shamisen', bars: [
        'D5!:1 D5:1 A4:1 D5:1 F5:2 D5:1 C5:1 A4:2 G4:1 A4:1 C5:2 D5:2',
        'A4:2 C5:2 D5:2 F5:2 D5!:4 .:4',
        'A#4!:1 A#4:1 F4:1 A#4:1 D5:2 C5:1 A#4:1 G4:2 F4:1 G4:1 A#4:2 C5:2',
        'G4:2 C5:2 E5:2 G5:2 E5!:3 D5:1 C5:4',
        'D5!:1 D5:1 A4:1 D5:1 F5:2 G5:1 F5:1 D5:2 C5:1 D5:1 F5:2 A5:2',
        'G5:2 F5:2 D5:2 C5:2 D5!:4 .:4',
        'G5!:1 F5:1 D5:1 A#4:1 G4:2 A#4:2 A4!:1 C#5:1 E5:1 A5:1 G5:2 E5:2',
        'A4:2 C#5:2 E5:2 A5!:2 G5:1 E5:1 C#5:1 A4:1 E4!:2 .:2',
      ] },
      // synth brass answers in the gaps
      { inst: 'stab', bars: [
        '.:16', '.:12 [D4,F4,A4]!:1 .:1 [D4,F4,A4]:2', '.:16', '.:12 [C4,E4,G4]!:1 .:1 [C4,E4,G4]:2',
        '.:16', '.:12 [D4,F4,A4]!:1 .:1 [D4,F4,A4]:2', '.:16', '.:14 [A3,C#4,E4]!:2',
      ] },
    ] },
    mayhem: { peak: 0.9, pan: -0.15, parts: [
      { drum: 'taikohi', hits: rep('X.x.X.x.XxX.x.xx', 8) },
      { drum: 'hyoshigi', hits: rep('x..x..x.x..x..x.', 8) },
      { inst: 'stab', bars: ['[D4,A4]!:2 .:14', '.:16', '[A#3,F4]!:2 .:14', '.:16', '[D4,A4]!:2 .:14', '.:16', '[G3,D4]!:2 .:6 [A3,E4]!:2 .:6', '.:16'] },
    ] },
  },
};

// "Ghandruk Gallop": 150 a minute, G, a mountain-trail chase: madal drums, a tuba oompah, a harmonium on the
// off-beats, a bansuri flute out in front, yak bells, and the goats having their say. Eight bars: G G F C | G G C-D D.
const NP_PAH = (c) => `.:2 ${c}:2 .:2 ${c}:2 .:2 ${c}:2 .:2 ${c}:2`;
const ROLL_NP = {
  name: 'rollNp', bpm: 150, bars: 8, key: 'G',
  chords: [['G', 'G'], ['G', 'G'], ['F', 'F'], ['C', 'C'], ['G', 'G'], ['G', 'G'], ['C', 'D'], ['D', 'D']],
  scale: { G: 'G A B C D E', F: 'F G A C D', C: 'C D E G A', D: 'D E F# A C' },
  stems: {
    drums: { peak: 0.9, pan: 0, parts: [
      { drum: 'madallo', hits: [...rep('X..x..X...x.X...', 7), 'X..x..X.X.x.XXXX'] },
      { drum: 'madalhi', hits: rep('..x.x..xx...x.xx', 8) },
    ] },
    bass: { level: 0.14, pan: 0, parts: [{ inst: 'tuba', bars: [
      'G2!:3 .:5 D2:3 .:3 B2:2', 'G2!:3 .:5 D3:3 .:3 D2:2', 'F2!:3 .:5 C3:3 .:3 A2:2', 'C3!:3 .:5 G2:3 .:3 E2:2',
      'G2!:3 .:5 D2:3 .:3 B2:2', 'G2!:3 .:5 D3:3 .:3 D2:2', 'C3!:3 .:5 D3!:3 .:5', 'D3!:3 .:5 A2:3 .:1 D3:2 F#2:2',
    ] }] },
    kit: { peak: 0.9, pan: 0.1, parts: [
      { drum: 'tamb', hits: rep('x.x.x.x.x.x.x.x.', 8) },
      { drum: 'rim', hits: rep('....x.......x...', 8) },
      { drum: 'crash', hits: ['X...............', ...rep('................', 3), 'x...............', ...rep('................', 3)] },
    ] },
    organ: { level: 0.085, pan: -0.35, parts: [{ inst: 'organ', bars: [
      NP_PAH('[G3,B3,D4]'), NP_PAH('[G3,B3,D4]'), NP_PAH('[F3,A3,C4]'), NP_PAH('[G3,C4,E4]'),
      NP_PAH('[G3,B3,D4]'), NP_PAH('[G3,B3,D4]'), '.:2 [G3,C4,E4]:2 .:2 [G3,C4,E4]:2 .:2 [F#3,A3,D4]:2 .:2 [F#3,A3,C4]:2', NP_PAH('[F#3,A3,D4]'),
    ] }] },
    lead: { level: 0.11, pan: 0.3, parts: [{ inst: 'bansuri', bars: [
      'D5!:3 B4:1 D5:2 E5:2 D5:2 B4:2 A4:2 G4:2',
      'A4:2 B4:2 D5:2 B4:2 G4!:4 .:4',
      'C5!:3 A4:1 C5:2 D5:2 C5:2 A4:2 G4:2 F4:2',
      'E5:2 D5:2 C5:2 A4:2 G4!:4 .:4',
      'D5!:3 B4:1 D5:2 G5:2 E5:2 D5:2 B4:2 D5:2',
      'E5:2 D5:2 B4:2 A4:2 G4!:4 .:4',
      'E5!:2 D5:2 C5:2 A4:2 F#5!:2 E5:2 D5:2 A4:2',
      'F#5:2 E5:2 D5:2 A4:2 D5!:6 .:2',
    ] }] },
    mayhem: { peak: 0.9, pan: -0.15, parts: [
      { drum: 'yakbell', hits: rep('X.......x...x...', 8) },
      { inst: 'brass', bars: ['[G4,B4,D5]!:2 .:14', '.:16', '[F4,A4,C5]!:2 .:14', '.:16', '[G4,B4,D5]!:2 .:14', '.:16', '[E4,G4,C5]!:2 .:6 [F#4,A4,D5]!:2 .:6', '.:16'] },
      // the goats join in
      { inst: 'baa', bars: ['.:16', '.:12 D5:4', '.:16', '.:12 G4:4', '.:16', '.:12 B4:4', '.:16', '.:12 A4:4'] },
    ] },
  },
};

export const SONGS = { roll: ROLL, menu: MENU, rollJp: ROLL_JP, rollNp: ROLL_NP };
/** Which roll tune each place plays (areas.js ids); anything else plays NZ's. */
export const THEMES = Object.freeze({ awhitu: 'nz', kenepuru: 'nz', kumano: 'jp', ghandruk: 'np' });
export const ROLL_SONG = Object.freeze({ nz: 'roll', jp: 'rollJp', np: 'rollNp' });
export const themeOf = (areaId) => THEMES[areaId] || 'nz';

// ------------------------------------------------------------------------------------------------ stingers
// One-off phrases played over (or after) the tune. `bpm` sets their own step length; `root` is the note they are
// written on, so that a stinger played over the roll tune can be moved to the chord of the moment.
export const STINGERS = {
  // the throw: a crash and a stab on the first beat of the roll tune
  go: { bpm: 150, root: 'E', level: 0.2, parts: [
    { drum: 'crash', hits: ['X...............'] }, { inst: 'hit', bars: ['[E3,B3,E4]!:3 .:13'] }] },
  // a big moment (an explosion, a big score): the orchestra hit of every 1990s arcade game
  hit: { bpm: 150, root: 'E', level: 0.2, parts: [{ inst: 'hit', bars: ['[E3,B3,E4,G#4]!:3 .:13'] }] },
  // an animal has come to grief: the flock comments
  baa: { bpm: 150, root: 'E', level: 0.16, parts: [{ inst: 'baa', bars: ['B4!:3 E5:5 .:8'] }] },
  // a long flight: a slide whistle goes up
  slide: { bpm: 150, root: 'E', level: 0.06, parts: [{ inst: 'slideup', bars: ['E5:8 .:8'] }] },
  // the run is over. An ordinary run: "shave and a haircut, two bits"
  button: { bpm: 150, root: 'E', level: 0.2, parts: [
    { inst: 'brass', bars: ['[G#4,B4,E5]!:4 [E4,G#4,B4]:2 [E4,G#4,B4]:2 [F#4,A4,C#5]:4 [E4,G#4,B4]:4', '.:4 [F#4,B4,D#5]!:4 [G#4,B4,E5]!:6 .:2'] },
    { inst: 'tuba', bars: ['E3!:4 B2:2 B2:2 C#3:4 B2:4', '.:4 B2!:4 E2!:6 .:2'] },
    { drum: 'cowbell', hits: ['................', '....X...X.......'] }] },
  // a best run: a fanfare
  fanfare: { bpm: 150, root: 'E', level: 0.2, parts: [
    { inst: 'brass', bars: ['[E4,G#4,B4]!:2 [E4,G#4,B4]:1 [E4,G#4,B4]:1 [G#4,B4,E5]!:4 [A4,C#5,E5]:2 [A4,C#5,E5]:2 [B4,D#5,F#5]!:4', '[B4,E5,G#5]!:12 .:4'] },
    { inst: 'tuba', bars: ['E3!:4 E3:4 A2:4 B2:4', 'E2!:12 .:4'] },
    { drum: 'crash', hits: ['................', 'X...............'] },
    { drum: 'snare', hits: ['x.xxx...x.x.xxxx', 'X...............'] }] },
  // a landing after big air: the cymbal and the hit slam back in (1.33)
  crash: { bpm: 150, root: 'E', level: 0.2, parts: [{ drum: 'crash', hits: ['X...............'] }, { inst: 'hit', bars: ['[E3,B3,E4]!:2 .:14'] }] },
  // nothing scored at all: the sad trombone
  sad: { bpm: 100, root: 'E', level: 0.15, parts: [{ inst: 'trombone', bars: ['E4!:4 D#4:4 D4:4 C#4:4', 'C#4:10 .:6'] }] },
};

/** Seconds in one step of a song or stinger. */
export const stepSecs = (s) => 60 / s.bpm / 4;
/** Whole samples in one step at the rendering rate (a test checks that it is whole). */
export const stepSamples = (s, rate = MUSIC_RATE) => (60 * rate) / (s.bpm * 4);
export const songSteps = (s) => s.bars * STEPS_PER_BAR;
export const songSecs = (s) => songSteps(s) * stepSecs(s);
/** Seconds of notes in a stinger (what is rendered rings on a little after them: see musicSynth.js). */
export const stingerSecs = (st) => (st.parts[0].bars || st.parts[0].hits).length * STEPS_PER_BAR * stepSecs(st);

const PC = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
export const pitchClass = (name) => PC[name];

/** The root of the chord sounding at a step of a song, as a pitch class 0..11. */
export function rootAt(song, step) {
  const total = songSteps(song), s = ((Math.floor(step) % total) + total) % total;
  const bar = Math.floor(s / STEPS_PER_BAR), half = (s % STEPS_PER_BAR) < 8 ? 0 : 1;
  return PC[song.chords[bar][half]];
}

/** Semitones to move a stinger written on `from` so that it sits on pitch class `to`: the nearer way, -6..5. */
export function shiftTo(from, to) {
  let d = (((to - from) % 12) + 12) % 12;
  if (d > 5) d -= 12;
  return d;
}

/** Every event of a song's stem, parsed: [{ kind: 'drum'|'inst', name, step, len, notes, vel }]. */
export function eventsOf(def) {
  const out = [];
  for (const p of def.parts) {
    if (p.drum) for (const h of parseHits(p.hits)) out.push({ kind: 'drum', name: p.drum, step: h.step, len: 1, notes: null, vel: h.vel });
    else for (const n of parseBars(p.bars)) out.push({ kind: 'inst', name: p.inst, step: n.step, len: n.len, notes: n.notes, vel: n.vel });
  }
  return out;
}
