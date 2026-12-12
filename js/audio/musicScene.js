// Which music the game's situation calls for, and which things on the hill the music answers to. Plain logic with no
// game objects in it, so that it is tested in Node (main.js only gathers the facts).

/**
 * The scene the Director is told (see Director.update): 'off', 'title', 'menu', 'aim' or 'roll'.
 * g: { state, turns, watch, away, theirsThrown }
 *   state         the game's state ('boot', 'title', 'aim', 'run', 'mpwatch', 'mpwait', anything else is a menu)
 *   turns         a two-player round played in turns
 *   watch         (turns) 'aim' | 'run' | null: what the other player is doing while I watch
 *   away          (turns) the picture shows their tyre on its way (that is a moment after the news of the throw)
 *   theirsThrown  (both at once) their tyre has been thrown, and the results are not in yet
 */
export function musicScene(g) {
  const s = g.state;
  if (s === 'run') return 'roll';
  if (s === 'mpwatch' || s === 'mpwait') {
    if (g.turns) return g.watch === 'run' && g.away ? 'roll' : 'aim';
    // both at once: my tyre has stopped and I am watching theirs finish: the roll goes on until both are down
    return s === 'mpwait' && g.theirsThrown ? 'roll' : 'aim';
  }
  return s === 'aim' ? 'aim' : s === 'title' ? 'title' : s === 'boot' ? 'off' : 'menu';
}

/**
 * What a thing that happened on the hill is to the music: 'big' (an explosion, the plane coming down), 'animal',
 * 'fire', or '' (nothing). Whoever's tyre did it: a watcher's music reacts as the thrower's does.
 */
export function musicBump(type, data) {
  if (type === 'stuff') return data && (data.what === 'boom' || data.what === 'collapse') ? 'big' : '';
  if (type === 'planeDown') return 'big';
  if (/Pop$|^animalHit$|^bullHit$|^roast$/.test(type)) return 'animal';
  if (type === 'ignite' || type === 'animalFire') return 'fire';
  return '';
}

/**
 * How a run ends, in music (1.33). r: { medal, cheer (a best), total, distance, wallStop (it stopped dead against a
 * wall or a building a moment after hitting it hard) }.
 *   'fanfare'  a medal or a best: the recorded run-finish stinger
 *   'dud'      under 40 m, nothing scored, or a dead wall smash: the record slows and fades
 *   'button'   anything else: "shave and a haircut"
 */
export const DUD_RUN_METRES = 40;
export function finishHow(r) {
  if (!r) return 'button';
  if (r.medal || r.cheer) return 'fanfare';
  if (!(r.total > 0) || !(r.distance >= DUD_RUN_METRES) || r.wallStop) return 'dud';
  return 'button';
}

/** What a "dead wall smash" can stop against: walls and buildings, not the things a tyre knocks over (1.33). */
export const WALL_KINDS = new Set(['edgeWall', 'boundary', 'house', 'woolshed', 'shed', 'shrine', 'gompa', 'wall', 'pagoda', 'stupa', 'lighthouse', 'building']);   // (the kinds the colliders carry: world/props)
export const WALL_HIT_SPEED = 8;   // m/s: slower is a bump, not a smash
export function isWallHit(kind, speed) { return WALL_KINDS.has(kind) && speed >= WALL_HIT_SPEED; }
