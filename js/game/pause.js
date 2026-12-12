// Tyre Roll: Awhitu — when a run may be paused, and whether it is. Pure logic (the pause card is the shell's gear card, ui/shell.js).
//
//   canPause({ state, twoPlayer }) -> bool     only my own run, single-player: a two-player game never stops for one
//                                              phone (the other player would be left waiting on a frozen tyre)
//   const p = new PauseControl({ allowed: () => bool, onPause: (why) => void, onResume: () => void })
//   p.request(why) -> bool   pause, if allowed and not already ('button' | 'back' | 'background' | 'test')
//   p.resume() -> bool       carry on, if paused
//   p.clear()                the run has gone (restart, quit, finished): not paused, without onResume
//   p.paused                 while true the simulation gets no time

export function canPause({ state, twoPlayer }) {
  return state === 'run' && !twoPlayer;
}

export class PauseControl {
  constructor({ allowed = () => false, onPause = () => {}, onResume = () => {} } = {}) {
    this.allowed = allowed; this.onPause = onPause; this.onResume = onResume;
    this.paused = false; this.why = '';
  }

  request(why = 'button') {
    if (this.paused) return false;
    let ok = false;
    try { ok = !!this.allowed(); } catch (e) { console.error(e); }
    if (!ok) return false;
    this.paused = true; this.why = why;
    try { this.onPause(why); } catch (e) { console.error(e); }
    return true;
  }

  resume() {
    if (!this.paused) return false;
    this.paused = false; this.why = '';
    try { this.onResume(); } catch (e) { console.error(e); }
    return true;
  }

  clear() { this.paused = false; this.why = ''; }
}
