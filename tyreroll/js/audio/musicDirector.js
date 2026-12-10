// What the music should be doing, decided from what the game is doing. No Web Audio here: this is plain arithmetic,
// run in Node by the tests. music.js carries out what the director asks for.
//
// The director is told every frame which scene the game is in and how the tyre is getting on, and is poked when
// something happens (bump). It answers with: which tune, how loud each of its layers should be, how fast it plays,
// two filters (thin in the air, muffled under water), and a short list of things to do at exact times (start a tune,
// stop it, play a stinger on the next half beat).
import { SONGS, STINGERS, songSecs, stingerSecs, stepSecs, rootAt, shiftTo, pitchClass, ROLL_SONG, themeOf } from './songs.js';

/** The layers of each tune, in the order music.js keeps them. */
const ROLL_LAYERS = ['drums', 'bass', 'kit', 'organ', 'lead', 'mayhem'];
export const LAYERS = { roll: ROLL_LAYERS, menu: ['rhythm', 'chords', 'lead'], rollJp: ROLL_LAYERS, rollNp: ROLL_LAYERS };
export const MAX_LAYERS = 6;

// Rolling: a layer comes in when the excitement passes `on` and goes out again only when it falls below `off`
// (two thresholds, so that a level hovering at one of them does not switch a layer on and off).
const ROLL_ON = [0, 0, 0.18, 0.36, 0.55, 0.8];
const ROLL_OFF = [0, 0, 0.1, 0.26, 0.42, 0.62];
// Before the roll: which layers each scene has (rhythm, chords, the whistler)
const MENU_LAYERS = { title: [1, 1, 1], menu: [1, 1, 0] };
// The pad (1.33): the place's own roll tune, tiptoeing: drums and bass only, half volume, muffled (TIPTOE_HZ). On the
// flick it opens straight out into the full band without starting again.
const AIM_LAYERS = [1, 1, 0, 0, 0, 0];
export const TIPTOE_HZ = 650, TIPTOE_TRIM = 0.5, TIPTOE_RATE = 0.94;   // (1.34: muffled at 650 Hz, a sneaky 0.94x)

const FAST = 28;          // m/s at which speed alone has done all it can for the excitement (about 100 km/h)
const SLOW = 3;           // m/s below which speed adds nothing
const HEAT_HALF = 5;      // seconds for the excitement of an event to fall by half
const RISE = 4, FALL = 0.5;       // how fast the excitement follows its cause, up and down (1/s)
// Overdrive (1.33): from 16 m/s, or a combo of 3, the chase tune crosses into its overdrive (NZ: the overdrive bed;
// the synth tunes: lead and mayhem in), and from there the tune speeds up with the tyre, 1.00x at 16 m/s to 1.18x at
// 38 m/s and over. It drops out again below 13 m/s with the combo gone (two thresholds: no flapping).
export const OD_ON = 16, OD_OFF = 13, OD_TOP = 38, OD_COMBO = 3, RATE_MAX = 1.18;
const SNAP_SECS = 0.05;          // (the launch's snap back to 1.00x)
export const AIR_AFTER = 0.35;    // seconds in the air before the music is muffled and its drums drop out
export const AIR_HZ = 600;        // ... to this
const SLIDE_AFTER = 1.0;  // ... before the slide whistle
const FULL_HZ = 20;                         // the high-pass: always open (1.33: the air muffles from the top instead)
const WET_HZ = 500;                          // low-pass under water
export const DRY_HZ = 20000;                 // ... and open (a landing slams it straight back here)
const STING_GAP = 0.8;    // seconds between two stingers at the least
const RING = 1.5;         // seconds a stinger rings on after its last note (as long as musicSynth.js renders)
const RATE_SLACK = 0.0075;  // the tune's speed moves in steps of 0.01, and only when the speed wanted is this far from
                          // the one it has (a tyre sitting between two steps does not send the tune back and forth)
const LEAD_IN = 0.04;     // a tune starts this long after it is asked for (time to get the sources ready)
const BUMPS = { small: 0.12, fire: 0.25, animal: 0.2, big: 0.35 };
export const END_HOLD = { button: 3.4, fanfare: 3.6, sad: 4.6, dud: 1.5, none: 1.2 };  // seconds of quiet for the ending before the waiting tune
export const TAPE_SECS = 0.9;               // how long the roll tune takes to wind down like a record
// A dud (under 40 m, or nothing scored): the record slows from where it was to 0.55x in 0.45 s, then fades (1.33)
export const RECORD_RATE = 0.55, RECORD_SECS = 0.45;
export const DUD_METRES = 40;

const ROLL_SONGS = new Set(['roll', 'rollJp', 'rollNp']);
export const isRollSong = (s) => ROLL_SONGS.has(s);

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * How far through a tune the players are, when its speed is being changed. The speed moves in straight lines
 * (music.js uses linearRampToValueAtTime), so the place is known exactly.
 */
export class RateClock {
  constructor() { this.reset(0); }
  reset(t, pos = 0) { this.t0 = t; this.p0 = pos; this.r0 = 1; this.r1 = 1; this.t1 = t; }
  rate(t) {
    if (t >= this.t1) return this.r1;
    if (t <= this.t0) return this.r0;
    return this.r0 + (this.r1 - this.r0) * (t - this.t0) / (this.t1 - this.t0);
  }
  /** Seconds of the tune played by time t (negative before it has started). */
  pos(t) {
    if (t <= this.t0) return this.p0 + (t - this.t0) * this.r0;
    const span = this.t1 - this.t0;
    if (t >= this.t1) return this.p0 + (this.r0 + this.r1) * 0.5 * span + (t - this.t1) * this.r1;
    const d = t - this.t0;
    return this.p0 + this.r0 * d + (this.r1 - this.r0) * d * d / (2 * span);
  }
  /** From time t, go to speed `to` over `secs`. */
  ramp(t, to, secs) {
    const p = this.pos(t), r = this.rate(t);
    this.t0 = t; this.p0 = p; this.r0 = r; this.r1 = to; this.t1 = t + (secs > 0 ? secs : 0);
  }
  /** The time at which the tune reaches `pos` (which must lie ahead of time t). */
  when(t, pos) {
    let w = t;
    for (let i = 0; i < 6; i++) { const r = this.rate(w); w += (pos - this.pos(w)) / (r > 0.05 ? r : 0.05); }
    return w;
  }
}

// op: 'start' (name: the tune), 'stop' (name: 'cut' | 'fade' | 'tape' | 'record'), 'sting' (name; shift: semitones;
// to: how fast, 1 = as written), 'rate' (to, secs), 'duck', 'hush' (the ending that is playing is faded out), 'slam'
// (the low-pass jumps open at once: a landing)
const mkCmd = () => ({ op: '', name: '', at: 0, shift: 0, to: 1, secs: 0 });

export class Director {
  constructor() {
    this.clock = new RateClock();
    this.song = '';                 // the tune now playing: 'menu', 'roll', 'rollJp', 'rollNp' or ''
    this.theme = 'nz';              // the place's music: 'nz', 'jp', 'np' (songs.js THEMES)
    this.startAt = 0;               // when it started (audio time)
    this.gains = new Float32Array(MAX_LAYERS);      // how loud each layer should be, 0 or 1
    this.hp = FULL_HZ; this.lp = DRY_HZ; this.rate = 1;
    this.trim = 1;                  // the tune's own volume: TIPTOE_TRIM on the pad, 1 rolling
    this.od = false;                // overdrive
    this.mix = 0;                   // the NZ beds' crossfade: 0 cruise, 1 overdrive (music.js glides to it)
    this.aired = false;             // in the air long enough to be muffled
    this.level = 0;                 // the excitement, 0..1
    this.heat = 0;                  // what events have added to it
    this.on = new Uint8Array(MAX_LAYERS);
    this.airT = 0; this.slid = false;
    this.lastSting = -1e9; this.rateAt = -1e9;
    this.holdUntil = -1e9;          // an ending is playing: nothing else starts before this
    this.endUntil = -1e9;           // ... and it can be heard until this
    this.scene = 'off';
    this.recorded = { finish: 0 };  // seconds of the recorded run-finish stinger, once music.js has it (0: not yet)
    // things for music.js to do, in order; the objects are reused (nothing is made per frame)
    this.cmds = [mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd()];
    this.n = 0;
    this.stats = { starts: 0, stings: 0, skipped: 0, slams: 0, od: 0 };
  }

  _cmd(op, name, at, shift = 0, to = 1, secs = 0) {
    if (this.n >= this.cmds.length) { this.stats.skipped++; return; }
    const c = this.cmds[this.n++];
    c.op = op; c.name = name; c.at = at; c.shift = shift; c.to = to; c.secs = secs;
  }

  _start(song, now) {
    this.song = song; this.startAt = now + LEAD_IN;
    this.clock.reset(this.startAt);
    this.rate = 1; this.rateAt = now;
    this.od = false; this.mix = 0;
    this.stats.starts++;
    this._cmd('start', song, this.startAt);
  }

  /**
   * The sound engine was made again (Android closed the old one): everything that was playing is gone and its clock
   * with it. Forget, and let the next update start the scene's tune afresh.
   */
  lost() {
    this.song = ''; this.holdUntil = -1e9; this.endUntil = -1e9; this.lastSting = -1e9; this.rateAt = -1e9; this.n = 0;
    this.gains.fill(0); this.on.fill(0); this.od = false; this.mix = 0;
  }

  /**
   * Every frame. dt: real seconds since the last call. now: the audio clock.
   * sig: { scene, speed, air, fire, water, combo, area }.
   * scene: 'off' (nothing), 'title', 'menu' (garage, lobby, results), 'aim', 'roll'. area: the place (its tune).
   * After it, read .song, .gains, .hp, .lp, .trim, .mix, and carry out what is waiting with drain().
   */
  update(dt, now, sig) {
    if (!(dt > 0)) dt = 0;
    if (dt > 0.25) dt = 0.25;
    const scene = sig.scene, rolling = scene === 'roll', aim = scene === 'aim';
    if (sig.area) this.theme = themeOf(sig.area);
    const rollSong = ROLL_SONG[this.theme] || 'roll';
    const want = rolling || aim ? rollSong : MENU_LAYERS[scene] ? 'menu' : '';
    const held = now < this.holdUntil && !rolling;       // (a throw cuts an ending short; nothing else does)
    const wasRolling = this.scene === 'roll';

    if (rolling && (this.song !== want || !wasRolling)) {
      if (this.song !== want && this.song) this._cmd('stop', 'cut', now);
      if (now < this.endUntil) this._cmd('hush', '', now);      // (the ending of the last run is still sounding)
      if (this.song !== want) this._start(want, now);
      this.holdUntil = -1e9; this.endUntil = -1e9;
      // the launch: the tiptoe's 0.94x snaps to 1.00x at once
      if (this.rate !== 1) { this.rate = 1; this.rateAt = now; this.clock.ramp(now, 1, SNAP_SECS); this._cmd('rate', '', now, 0, 1, SNAP_SECS); }
      // the flick: the tiptoe opens straight into the band, with a crash and a stab on the next beat
      const at = Math.max(this.startAt, now + 0.01);
      this._cmd('sting', 'go', at);
      this.lastSting = at;
      // (it starts with drums, bass and the rest of the kit; everything after that has to be earned)
      this.level = 0.3; this.heat = 0.25; this.airT = 0; this.slid = false; this.aired = false;
      this.on.fill(0);
    } else if (!rolling && wasRolling && this.song && isRollSong(this.song) && this.song !== want) {
      // the roll ended without finish() being called and the pad is not next (a menu was opened, the game was left)
      this._cmd('stop', 'fade', now);
      this.song = '';
    }
    if (!held && !rolling && this.song !== want) {
      if (this.song) { this._cmd('stop', 'fade', now); this.song = ''; }
      if (want) this._start(want, now);
    }
    this.scene = scene;

    const g = this.gains;
    if (rolling && this.song === want) {
      // --- how exciting is it?
      const speed = sig.speed > 0 ? sig.speed : 0, combo = sig.combo > 0 ? sig.combo : 0;
      const sp = clamp01((speed - SLOW) / (FAST - SLOW));
      this.heat *= Math.pow(0.5, dt / HEAT_HALF);
      let raw = clamp01(0.75 * sp + 0.6 * this.heat);
      if (sig.fire && raw < 0.6) raw = 0.6;
      this.level += (raw - this.level) * (1 - Math.exp(-(raw > this.level ? RISE : FALL) * dt));
      // --- overdrive
      const odNow = this.od ? (speed >= OD_OFF || combo >= OD_COMBO) : (speed >= OD_ON || combo >= OD_COMBO);
      if (odNow && !this.od) this.stats.od++;
      this.od = odNow; this.mix = odNow ? 1 : 0;
      for (let i = 0; i < MAX_LAYERS; i++) {
        if (this.on[i]) { if (this.level < ROLL_OFF[i]) this.on[i] = 0; } else if (this.level >= ROLL_ON[i]) this.on[i] = 1;
        g[i] = this.on[i] || (this.od && i >= 4) ? 1 : 0;
      }
      // --- big air: the music is muffled and its drums drop out; the landing slams it back with a crash
      if (sig.air) {
        this.airT += dt;
        if (this.airT >= AIR_AFTER) this.aired = true;
        if (this.airT >= SLIDE_AFTER && !this.slid) { this.slid = true; this._sting('slide', now, STING_GAP); }
      } else {
        if (this.aired) {
          this._cmd('slam', '', now); this.stats.slams++;
          this.heat = clamp01(this.heat + BUMPS.big);
          // (the crash is what the muffle was waiting for: it comes however soon after the last stinger)
          this._sting('crash', now, 0, true);
        }
        this.airT = 0; this.slid = false; this.aired = false;
      }
      if (this.aired) { g[0] = 0; g[2] = 0; }
      this.hp = FULL_HZ;
      this.lp = sig.water ? WET_HZ : this.aired ? AIR_HZ : DRY_HZ;
      this.trim = 1;
      // --- and in overdrive it speeds up with the tyre (in steps, and not more often than twice a second)
      const x = this.od ? 1 + (RATE_MAX - 1) * clamp01((speed - OD_ON) / (OD_TOP - OD_ON)) : 1;
      const r = Math.abs(x - this.rate) > RATE_SLACK ? Math.round(x * 100) / 100 : this.rate;
      if (r !== this.rate && now - this.rateAt >= 0.5 && now >= this.startAt) {
        this.rate = r; this.rateAt = now;
        this.clock.ramp(now, r, 1);
        this._cmd('rate', '', now, 0, r, 1);
      }
    } else if (aim && this.song === want) {
      // the pad: tiptoe (and back to its own speed, if the last roll left it fast)
      for (let i = 0; i < MAX_LAYERS; i++) g[i] = AIM_LAYERS[i];
      this.hp = FULL_HZ; this.lp = sig.water ? WET_HZ : TIPTOE_HZ; this.trim = TIPTOE_TRIM;
      this.od = false; this.mix = 0; this.aired = false; this.airT = 0;
      this.level += (0 - this.level) * (1 - Math.exp(-FALL * dt));
      if (this.rate !== TIPTOE_RATE && now - this.rateAt >= 0.5) { this.rate = TIPTOE_RATE; this.rateAt = now; this.clock.ramp(now, TIPTOE_RATE, 0.6); this._cmd('rate', '', now, 0, TIPTOE_RATE, 0.6); }
    } else {
      const L = this.song === 'menu' ? MENU_LAYERS[scene] || MENU_LAYERS.menu : null;
      for (let i = 0; i < MAX_LAYERS; i++) g[i] = L && i < L.length ? L[i] : 0;
      this.hp = FULL_HZ; this.lp = DRY_HZ; this.trim = 1; this.od = false; this.mix = 0; this.aired = false;
      this.level += (0 - this.level) * (1 - Math.exp(-FALL * dt));
      this.airT = 0;
    }
    return this;
  }

  /** Hand each waiting thing-to-do to fn, oldest first, and forget them. Call after update, bump and finish. */
  drain(fn) {
    for (let i = 0; i < this.n; i++) fn(this.cmds[i]);
    this.n = 0;
  }

  /**
   * A stinger over the roll tune, on the next half beat, moved to the chord of that moment and played as fast as the
   * tune is playing then (a tune 7% fast is more than a semitone sharp: a stinger played as written would be out of
   * tune with it). gap: the least time since the last stinger (an important one is let through sooner). now: at once,
   * not on the beat (a landing).
   */
  _sting(name, now, gap, atOnce = false) {
    if (!isRollSong(this.song)) return false;
    if (now - this.lastSting < gap) return false;
    const song = SONGS[this.song], step = stepSecs(song), grid = 2 * step;
    const p = this.clock.pos(now + 0.03);
    const next = atOnce ? p : Math.ceil(p / grid - 1e-9) * grid;
    const at = atOnce ? now + 0.01 : this.clock.when(now, next);
    const st = STINGERS[name];
    // (the slide whistle is a slide: it has no note to be in or out of tune)
    const slide = name === 'slide';
    const shift = slide ? 0 : shiftTo(pitchClass(st.root), rootAt(song, Math.round(next / step)));
    this._cmd('sting', name, at, shift, slide ? 1 : this.clock.rate(at));
    this.lastSting = now;
    this.stats.stings++;
    return true;
  }

  /**
   * Something happened on the hill. kind: 'small' (a score), 'fire', 'animal', 'big' (an explosion, a big score).
   */
  bump(kind, now) {
    if (!isRollSong(this.song) || this.scene !== 'roll') return;
    const add = BUMPS[kind];
    if (!add) return;
    this.heat = clamp01(this.heat + add);
    if (kind === 'big') { if (this._sting('hit', now, STING_GAP / 2)) this._cmd('duck', '', now); }
    else if (kind === 'animal') this._sting('baa', now, STING_GAP);
  }

  /**
   * The run is over. how: 'fanfare' (a medal or a best: the recorded run-finish stinger once music.js has it),
   * 'button' (an ordinary run), 'sad' (nothing scored), 'dud' (under DUD_METRES, or a dead stop against a wall: the
   * record slows and fades, nothing more), 'none'. Then the waiting tune comes back.
   * (the caller is asked not to call this when the music is off; see Music.finish)
   */
  finish(how, now) {
    const rolling = isRollSong(this.song) && this.scene === 'roll';
    const rec = how === 'fanfare' && this.recorded.finish > 0;
    const ending = how !== 'none' && how !== 'dud' && (rec || !!STINGERS[how]);
    // (in a two-player game the results can come when the roll tune has already gone: the ending is still played)
    if (!rolling && !ending) return;
    let hold = END_HOLD[how] != null ? END_HOLD[how] : END_HOLD.none;
    if (this.song) this._cmd('stop', !rolling ? 'fade' : how === 'dud' ? 'record' : rec ? 'fade' : 'tape', now);
    this.endUntil = -1e9;
    if (ending) {
      const at = now + (!rolling ? 0.15 : rec ? 0.12 : TAPE_SECS * 0.6);
      const secs = rec ? this.recorded.finish : stingerSecs(STINGERS[how]) + RING;
      this._cmd('sting', rec ? 'finish' : how, at); this.stats.stings++;
      this.endUntil = at + secs;
      if (rec) hold = Math.max(hold, secs + 0.3);
    }
    this.song = '';
    this.holdUntil = now + hold;
    this.gains.fill(0); this.on.fill(0); this.od = false; this.mix = 0; this.aired = false; this.trim = 1;
  }

  /** Seconds into the loop of the tune now playing (for the diagnostics, and for joining a layer that was not ready). */
  loopPos(now) {
    if (!this.song) return 0;
    const len = songSecs(SONGS[this.song]), p = this.clock.pos(now);
    return ((p % len) + len) % len;
  }
}
