// Settings (and the pause card, which is the same card) must never trap the player (playtest bug, 2026-12-10). Pure
// logic, no DOM: main.js wires it to the shell's card (ui/shell.js), the touch layer and the pause control.
//
//   const m = new SettingsModal({ show(mode), hide(), input: { off(), restore(returnState) }, resume() })
//   m.open(mode, returnState)   mode 'home' | 'pause'; returnState: the game state under the card (RETURN_STATES).
//                               Opened again while open, the first returnState is kept (never 'SETTINGS').
//   m.run(label, fn)            a setting's action: an error in it is logged and goes no further
//   m.exit(reason)              one of the four ways out (SETTINGS_EXITS): always ends in forceClose
//   m.forceClose(reason)        closes, whatever throws on the way: the card goes, a paused run carries on, the input
//                               the state under the card had is put back. Returns that state (null if it was not open).
//
// Every step of opening and closing is guarded on its own, so one broken subsystem (the haptics, the graphics, the
// touch layer) can never leave the card on screen or the input switched off.

export const RETURN_STATES = Object.freeze(['READY_HILLTOP', 'SHED_WORKBENCH', 'RIDGE_OVERLOOK', 'PAUSED_ROLL', 'RUN_END_ORBIT']);
export const SETTINGS_EXITS = Object.freeze(['x', 'backdrop', 'escape', 'back']);

/** Run fn; an error is logged as a Settings error and `fallback` returned instead. */
export function guard(label, fn, fallback = undefined, log = (...a) => console.error(...a)) {
  try { return fn(); } catch (err) { try { log('[Settings]', label, err); } catch (_) { /* (the log itself) */ } return fallback; }
}

/** The game state under the card, from the game's own state ('aim', 'shed', 'overlook', 'run', 'result', ...). */
export function returnStateOf({ state } = {}) {
  if (state === 'shed') return 'SHED_WORKBENCH';
  if (state === 'overlook') return 'RIDGE_OVERLOOK';
  if (state === 'run' || state === 'mpwatch') return 'PAUSED_ROLL';     // (paused, or a two-player run that cannot pause)
  if (state === 'result' || state === 'mpwait') return 'RUN_END_ORBIT';
  return 'READY_HILLTOP';
}

/** The touch layer's mode for a state (ui/touchRig.js setMode). aimReady: the tyre on the pad can be flicked now. */
export function inputModeFor(returnState, { aimReady = true } = {}) {
  switch (returnState) {
    case 'READY_HILLTOP': return aimReady ? 'aim' : 'off';
    case 'PAUSED_ROLL': return 'run';
    case 'SHED_WORKBENCH': return 'shed';
    default: return 'off';
  }
}

export class SettingsModal {
  constructor({ show = () => {}, hide = () => {}, input = {}, resume = () => {}, now = null, sound = null, log } = {}) {
    this.show = show; this.hide = hide; this.input = input; this.resume = resume;
    this.now = now;           // () -> the return state the game is in now (it can change under the card: a run ends)
    this.sound = sound;       // () -> the closing sound (rule 15: every way out is heard)
    this.log = log || ((...a) => console.error(...a));
    this.mode = null;
    this.returnState = null;
    this.exits = [];          // (the last few ways out taken, for the diagnostics)
  }

  get isOpen() { return this.mode !== null; }

  open(mode, returnState) {
    mode = mode === 'pause' ? 'pause' : 'home';
    // (opened again while open: the card is refreshed, the state under it is the first one)
    if (!this.isOpen) this.returnState = RETURN_STATES.includes(returnState) ? returnState : 'READY_HILLTOP';
    else if (mode === 'pause' && this.mode !== 'pause') this.returnState = 'PAUSED_ROLL';
    this.mode = mode;
    const FAILED = {};
    if (guard('show', () => { this.show(mode); return true; }, FAILED, this.log) === FAILED) {
      // (the card could not be built: nothing is on screen, so nothing could close it; give the input straight back)
      this.forceClose('show-failed');
      return;
    }
    guard('input off', () => this.input.off && this.input.off(), undefined, this.log);
  }

  run(label, fn) { return guard(label, fn, undefined, this.log); }

  exit(reason) {
    this.exits.push(reason); if (this.exits.length > 8) this.exits.shift();
    return this.forceClose(reason);
  }

  forceClose(reason = 'code') {
    if (!this.isOpen) return null;
    const was = this.mode, back = this.returnState;
    // (marked closed first: anything called from here that closes the card again finds it closed)
    this.mode = null; this.returnState = null;
    guard('hide', () => this.hide(reason), undefined, this.log);
    if (reason !== 'show-failed' && this.sound) guard('sound', () => this.sound(), undefined, this.log);
    if (was === 'pause' || back === 'PAUSED_ROLL') guard('resume', () => this.resume(), undefined, this.log);
    const live = this.now ? guard('now', () => this.now(), null, this.log) : null;
    const into = RETURN_STATES.includes(live) ? live : back;
    guard('input', () => this.input.restore && this.input.restore(into), undefined, this.log);
    return back;
  }
}
