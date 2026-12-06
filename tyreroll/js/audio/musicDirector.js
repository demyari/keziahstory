// What the music should be doing, decided from what the game is doing. No Web Audio here: this is plain arithmetic,
// run in Node by the tests. music.js carries out what the director asks for.
//
// The director is told every frame which scene the game is in and how the tyre is getting on, and is poked when
// something happens (bump). It answers with: which tune, how loud each of its layers should be, how fast it plays,
// two filters (thin in the air, muffled under water), and a short list of things to do at exact times (start a tune,
// stop it, play a stinger on the next half beat).
import { SONGS, STINGERS, songSecs, stingerSecs, stepSecs, rootAt, shiftTo, pitchClass } from './songs.js';

/** The layers of each tune, in the order music.js keeps them. */
export const LAYERS = { roll: ['drums', 'bass', 'kit', 'organ', 'lead', 'mayhem'], menu: ['rhythm', 'chords', 'lead'] };
export const MAX_LAYERS = 6;

// Rolling: a layer comes in when the excitement passes `on` and goes out again only when it falls below `off`
// (two thresholds, so that a level hovering at one of them does not switch a layer on and off).
const ROLL_ON = [0, 0, 0.18, 0.36, 0.55, 0.8];
const ROLL_OFF = [0, 0, 0.1, 0.26, 0.42, 0.62];
// Before the roll: which layers each scene has (rhythm, chords, the whistler)
const MENU_LAYERS = { title: [1, 1, 1], menu: [1, 1, 0], aim: [1, 0, 0] };

const FAST = 28;          // m/s at which speed alone has done all it can for the excitement (about 100 km/h)
const SLOW = 3;           // m/s below which speed adds nothing
const HEAT_HALF = 5;      // seconds for the excitement of an event to fall by half
const RISE = 4, FALL = 0.5;       // how fast the excitement follows its cause, up and down (1/s)
const AIR_AFTER = 0.3;    // seconds in the air before the music thins out
const SLIDE_AFTER = 1.0;  // ... before the slide whistle
const HIT_AFTER = 0.9;    // a flight this long ends on an orchestra hit
const THIN_HZ = 900, FULL_HZ = 20;          // high-pass: in the air / on the ground
const WET_HZ = 500, DRY_HZ = 12000;         // low-pass: under water / not
const STING_GAP = 0.8;    // seconds between two stingers at the least
const RING = 1.5;         // seconds a stinger rings on after its last note (as long as musicSynth.js renders)
const RATE_SLACK = 0.0075;  // the tune's speed moves in steps of 0.01, and only when the speed wanted is this far from
                          // the one it has (a tyre sitting between two steps does not send the tune back and forth)
const LEAD_IN = 0.04;     // a tune starts this long after it is asked for (time to get the sources ready)
const BUMPS = { small: 0.12, fire: 0.25, animal: 0.2, big: 0.35 };
export const END_HOLD = { button: 3.4, fanfare: 3.6, sad: 4.6, none: 1.2 };  // seconds of quiet for the ending before the waiting tune
export const TAPE_SECS = 0.9;               // how long the roll tune takes to wind down like a record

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

// op: 'start' (name: the tune), 'stop' (name: 'cut' | 'fade' | 'tape'), 'sting' (name; shift: semitones; to: how fast,
// 1 = as written), 'rate' (to, secs), 'duck', 'hush' (the ending that is playing is faded out)
const mkCmd = () => ({ op: '', name: '', at: 0, shift: 0, to: 1, secs: 0 });

export class Director {
  constructor() {
    this.clock = new RateClock();
    this.song = '';                 // the tune now playing: 'menu', 'roll' or ''
    this.startAt = 0;               // when it started (audio time)
    this.gains = new Float32Array(MAX_LAYERS);      // how loud each layer should be, 0 or 1
    this.hp = FULL_HZ; this.lp = DRY_HZ; this.rate = 1;
    this.level = 0;                 // the excitement, 0..1
    this.heat = 0;                  // what events have added to it
    this.on = new Uint8Array(MAX_LAYERS);
    this.airT = 0; this.slid = false;
    this.lastSting = -1e9; this.rateAt = -1e9;
    this.holdUntil = -1e9;          // an ending is playing: nothing else starts before this
    this.endUntil = -1e9;           // ... and it can be heard until this
    this.scene = 'off';
    // things for music.js to do, in order; the objects are reused (nothing is made per frame)
    this.cmds = [mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd(), mkCmd()];
    this.n = 0;
    this.stats = { starts: 0, stings: 0, skipped: 0 };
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
    this.stats.starts++;
    this._cmd('start', song, this.startAt);
  }

  /**
   * The sound engine was made again (Android closed the old one): everything that was playing is gone and its clock
   * with it. Forget, and let the next update start the scene's tune afresh.
   */
  lost() {
    this.song = ''; this.holdUntil = -1e9; this.endUntil = -1e9; this.lastSting = -1e9; this.rateAt = -1e9; this.n = 0;
    this.gains.fill(0); this.on.fill(0);
  }

  /**
   * Every frame. dt: real seconds since the last call. now: the audio clock. sig: { scene, speed, air, fire, water }.
   * scene: 'off' (nothing), 'title', 'menu' (garage, lobby, results), 'aim', 'roll'.
   * After it, read .song, .gains, .hp, .lp, and carry out what is waiting with drain().
   */
  update(dt, now, sig) {
    if (!(dt > 0)) dt = 0;
    if (dt > 0.25) dt = 0.25;
    const scene = sig.scene, rolling = scene === 'roll';
    const want = rolling ? 'roll' : MENU_LAYERS[scene] ? 'menu' : '';
    const held = now < this.holdUntil && !rolling;       // (a throw cuts an ending short; nothing else does)

    if (rolling && this.song !== 'roll') {
      if (this.song) this._cmd('stop', 'cut', now);
      if (now < this.endUntil) this._cmd('hush', '', now);      // (the ending of the last run is still sounding)
      this.holdUntil = -1e9; this.endUntil = -1e9;
      this._start('roll', now);
      this._cmd('sting', 'go', this.startAt);
      this.lastSting = this.startAt;
      // (it starts with drums, bass and the rest of the kit; everything after that has to be earned)
      this.level = 0.3; this.heat = 0.25; this.airT = 0; this.slid = false;
      this.on.fill(0);
    } else if (!rolling && this.song === 'roll') {
      // the roll ended without finish() being called (a menu was opened, the game was left): just fade it
      this._cmd('stop', 'fade', now);
      this.song = '';
    }
    if (!held && !rolling && this.song !== want) {
      if (this.song) { this._cmd('stop', 'fade', now); this.song = ''; }
      if (want) this._start(want, now);
    }
    this.scene = scene;

    const g = this.gains;
    if (this.song === 'roll') {
      // --- how exciting is it?
      const speed = sig.speed > 0 ? sig.speed : 0;
      const sp = clamp01((speed - SLOW) / (FAST - SLOW));
      this.heat *= Math.pow(0.5, dt / HEAT_HALF);
      let raw = clamp01(0.75 * sp + 0.6 * this.heat);
      if (sig.fire && raw < 0.6) raw = 0.6;
      this.level += (raw - this.level) * (1 - Math.exp(-(raw > this.level ? RISE : FALL) * dt));
      for (let i = 0; i < MAX_LAYERS; i++) {
        if (this.on[i]) { if (this.level < ROLL_OFF[i]) this.on[i] = 0; } else if (this.level >= ROLL_ON[i]) this.on[i] = 1;
        g[i] = this.on[i];
      }
      // --- in the air the bottom falls out of the music; a long flight gets a slide whistle and lands on a hit
      if (sig.air) {
        this.airT += dt;
        if (this.airT >= SLIDE_AFTER && !this.slid) { this.slid = true; this._sting('slide', now, STING_GAP); }
      } else {
        // (the hit is what the whistle was leading up to: it follows it however closely)
        if (this.airT >= HIT_AFTER) { this.heat = clamp01(this.heat + BUMPS.big); this._sting('hit', now, this.slid ? 0 : STING_GAP / 2); }
        this.airT = 0; this.slid = false;
      }
      this.hp = this.airT >= AIR_AFTER ? THIN_HZ : FULL_HZ;
      this.lp = sig.water ? WET_HZ : DRY_HZ;
      // --- and it gets a little faster as the tyre does (in steps, and not more often than twice a second)
      const x = 1 + 0.05 * sp * sp * (3 - 2 * sp) + (sig.fire ? 0.02 : 0);
      const r = Math.abs(x - this.rate) > RATE_SLACK ? Math.round(x * 100) / 100 : this.rate;
      if (r !== this.rate && now - this.rateAt >= 0.5 && now >= this.startAt) {
        this.rate = r; this.rateAt = now;
        this.clock.ramp(now, r, 1);
        this._cmd('rate', '', now, 0, r, 1);
      }
    } else {
      const L = this.song === 'menu' ? MENU_LAYERS[scene] : null;
      for (let i = 0; i < MAX_LAYERS; i++) g[i] = L && i < L.length ? L[i] : 0;
      this.hp = FULL_HZ; this.lp = DRY_HZ;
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
   * tune with it). gap: the least time since the last stinger (an important one is let through sooner).
   */
  _sting(name, now, gap) {
    if (this.song !== 'roll') return false;
    if (now - this.lastSting < gap) return false;
    const song = SONGS.roll, step = stepSecs(song), grid = 2 * step;
    const p = this.clock.pos(now + 0.03);
    const next = Math.ceil(p / grid - 1e-9) * grid;
    const at = this.clock.when(now, next);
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
    if (this.song !== 'roll') return;
    const add = BUMPS[kind];
    if (!add) return;
    this.heat = clamp01(this.heat + add);
    if (kind === 'big') { if (this._sting('hit', now, STING_GAP / 2)) this._cmd('duck', '', now); }
    else if (kind === 'animal') this._sting('baa', now, STING_GAP);
  }

  /**
   * The run is over. how: 'fanfare' (a best), 'button' (an ordinary run), 'sad' (nothing scored), 'none'.
   * The roll tune winds down like a record being stopped, the ending plays, and then the waiting tune comes back.
   * (the caller is asked not to call this when the music is off; see Music.finish)
   */
  finish(how, now) {
    const rolling = this.song === 'roll', ending = how !== 'none' && !!STINGERS[how];
    // (in a two-player game the results can come when the roll tune has already gone: the ending is still played)
    if (!rolling && !ending) return;
    const hold = END_HOLD[how] != null ? END_HOLD[how] : END_HOLD.none;
    if (this.song) this._cmd('stop', rolling ? 'tape' : 'fade', now);
    this.endUntil = -1e9;
    if (ending) {
      const at = now + (rolling ? TAPE_SECS * 0.6 : 0.15);
      this._cmd('sting', how, at); this.stats.stings++;
      this.endUntil = at + stingerSecs(STINGERS[how]) + RING;
    }
    this.song = '';
    this.holdUntil = now + hold;
    this.gains.fill(0); this.on.fill(0);
  }

  /** Seconds into the loop of the tune now playing (for the diagnostics, and for joining a layer that was not ready). */
  loopPos(now) {
    if (!this.song) return 0;
    const len = songSecs(SONGS[this.song]), p = this.clock.pos(now);
    return ((p % len) + len) % len;
  }
}
