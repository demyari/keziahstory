// Tyre Roll: Awhitu — how much the phone is asked to draw. Pure logic; main.js applies it (setGfx).
//
//   GFX_ROW                    the Graphics row of the settings screen (values are main.js's gfx levels:
//                              0 = everything, 1 = only the tyre throws a shadow, 2 = that and a coarser picture)
//   firstGfx({ cores, memoryGB, pixels }) -> 0 | 1 | 2   a first guess for a phone the game has not seen before
//                              (the game still steps down by itself if the phone cannot keep up, until the player
//                              picks a level themselves)
//   MENU_FPS                   menus and the pause sheet are drawn this often (the hill behind them barely moves)
//   drawDue(now, lastDraw, fps) -> bool   whether a frame at `now` (ms) should be drawn when capped to fps

export const GFX_ROW = { field: 'graphics', label: 'Graphics', choices: [['Battery saver', 2], ['Balanced', 1], ['Best', 0]] };
export const MENU_FPS = 30;

export function firstGfx({ cores = 0, memoryGB = 0, pixels = 0 } = {}) {
  // (unknown numbers, 0, say nothing: a browser that will not tell is not taken for a slow phone)
  if ((memoryGB > 0 && memoryGB <= 2) || (cores > 0 && cores <= 4)) return 2;
  if ((memoryGB > 0 && memoryGB <= 4) || (cores > 0 && cores <= 6) || pixels > 3.2e6) return 1;
  return 0;
}

export function drawDue(now, lastDraw, fps) {
  if (!(fps > 0)) return true;
  // (a little early is fine: a 60 Hz screen's frames come every 16.7 ms, so "every 33.3 ms" must take every other one)
  return now - lastDraw >= 1000 / fps - 4;
}
