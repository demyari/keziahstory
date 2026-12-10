// The announcer: which recorded line is said for what happened, and when to keep quiet. Plain logic, no audio and no
// DOM, so it can be tested in Node; voice.js plays what this picks.
//
// One line at a time and never two close together: after any line nothing more is said for COOLDOWN seconds, whatever
// happens. Each throw has its own once-only lines (the launch, big air), and the end of a run picks one line for the
// best thing about it (a gold medal over a high score).

export const COOLDOWN = 6;              // seconds of quiet after any line (the spec: "never spam")
export const HARD_LAUNCH = 0.85;        // throw power (0..1) that counts as sending it
export const BIG_AIR_HEIGHT = 9;        // metres above the ground ...
export const BIG_AIR_TIME = 1.6;        // ... or seconds in the air, for "massive air"
export const SHEEP_NEAR = 2.6;          // metres: a sheep this close to a tyre going ...
export const SHEEP_NEAR_SPEED = 7;      // ... at least this fast (m/s) is a near miss

/** The recorded lines (ids in manifest.json -> audio.kiwi_callouts). */
export const LINES = {
  launch: ['callout_sent_it'],
  fence: ['callout_through_the_fence'],
  letterbox: ['callout_munted_letterbox'],
  sheep: ['callout_watch_the_sheep'],
  air: ['callout_massive_air'],
  best: ['callout_choice_roll', 'callout_absolute_ripper'],
  gold: ['callout_gold_medal'],
};

/** What a prop event from the hill is, as far as the announcer cares: 'fence', 'letterbox', 'sheep' or ''. */
export function calloutForEvent(type, data) {
  if (type === 'postSnap' || type === 'gateBurst' || type === 'wireBreak') return 'fence';
  if (type === 'letterboxLaunched') return 'letterbox';
  if (type === 'sheepHit') return 'sheep';
  if (type === 'animalHit' && data && /sheep|ram|lamb/i.test(String(data.kind || data.name || ''))) return 'sheep';
  return '';
}

export class Callouts {
  /** @param {{ on?: boolean, cooldown?: number }} [o] */
  constructor({ on = true, cooldown = COOLDOWN } = {}) {
    this.on = !!on;
    this.cooldown = cooldown;
    this.last = -Infinity;      // when the last line was said (the caller's clock, seconds)
    this.said = 0;
    this.n = 0;                 // (alternates the two high-score lines)
    this.once = new Set();      // this throw's once-only lines already said
    this.lastLine = '';
  }

  /** A new throw: the launch and big-air lines can be said again (the quiet after the last line still holds). */
  newThrow() { this.once.clear(); }

  /** Forget everything (a new game, the setting turned on again). */
  reset() { this.last = -Infinity; this.once.clear(); this.lastLine = ''; }

  /**
   * Something happened: the line to say now, or null. now: seconds on any clock that only goes forward.
   * what: 'launch' | 'fence' | 'letterbox' | 'sheep' | 'air' | 'best' | 'gold'.
   */
  pick(what, now) {
    if (!this.on || !Number.isFinite(now)) return null;
    const lines = LINES[what];
    if (!lines) return null;
    if (now - this.last < this.cooldown) return null;
    if ((what === 'launch' || what === 'air') && this.once.has(what)) return null;
    if (what === 'launch' || what === 'air') this.once.add(what);
    const line = lines.length > 1 ? lines[this.n++ % lines.length] : lines[0];
    this.last = now; this.said++; this.lastLine = line;
    return line;
  }

  /** The throw left the hand with this power (0..1). */
  launched(power, now) { return power >= HARD_LAUNCH ? this.pick('launch', now) : null; }

  /** In the air: height above the ground (m) and time airborne (s). */
  air(height, airTime, now) {
    if (this.once.has('air')) return null;
    return height >= BIG_AIR_HEIGHT || airTime >= BIG_AIR_TIME ? this.pick('air', now) : null;
  }

  /** The run is over. gold: a gold medal was won; best: a personal best or a high score. */
  result(gold, best, now) {
    if (gold) return this.pick('gold', now);
    if (best) return this.pick('best', now);
    return null;
  }
}

/**
 * Is a sheep close enough to a fast tyre to call it? list: animals ({ x, z, kind, dead, hidden }); x, z: the tyre;
 * speed: the tyre's (m/s). No allocation.
 */
export function sheepNear(list, x, z, speed) {
  if (!list || !(speed >= SHEEP_NEAR_SPEED)) return false;
  const r2 = SHEEP_NEAR * SHEEP_NEAR;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || a.dead || a.hidden || a.kind !== 'sheep') continue;
    const dx = a.x - x, dz = a.z - z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}
