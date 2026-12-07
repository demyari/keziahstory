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
