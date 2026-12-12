// The navigation shell's state machine (Clean-Slate M1), as plain data. No DOM, no three.js: Node tests import it.
//
// One live 3D scene; the shell only says which view of it is up and which few controls float over it.
//   READY_HILLTOP   the tyre on its launch pad, ready to flick (the home screen)
//   SHED_WORKBENCH  the woolshed workbench by the pad: the wheel on its axle stand
//   RIDGE_OVERLOOK  Maps & Spots: a live preview of a launch spot beside the map panel (Release Phase 4: no map pins)
//   ROLLING_CHASE   the tyre is away
//   RUN_END_ORBIT   the run is over: the camera circles the tyre where it stopped

export const SHELL = Object.freeze({
  READY_HILLTOP: 'READY_HILLTOP',
  SHED_WORKBENCH: 'SHED_WORKBENCH',
  RIDGE_OVERLOOK: 'RIDGE_OVERLOOK',
  ROLLING_CHASE: 'ROLLING_CHASE',
  RUN_END_ORBIT: 'RUN_END_ORBIT',
});
export const SHELL_STATES = Object.freeze(Object.values(SHELL));

/** Where each state may go next. Anything else is refused (and says so: go() returns false). */
export const TRANSITIONS = Object.freeze({
  READY_HILLTOP: ['SHED_WORKBENCH', 'RIDGE_OVERLOOK', 'ROLLING_CHASE', 'READY_HILLTOP'],
  SHED_WORKBENCH: ['READY_HILLTOP'],
  RIDGE_OVERLOOK: ['READY_HILLTOP'],
  ROLLING_CHASE: ['RUN_END_ORBIT', 'READY_HILLTOP'],
  RUN_END_ORBIT: ['READY_HILLTOP', 'SHED_WORKBENCH', 'ROLLING_CHASE', 'RIDGE_OVERLOOK'],
});

/** The most floating controls READY_HILLTOP may ever show: the Lug-Nut pill ('rank'), gear, Menu, Shed, stance, map
 * and (1.39) PUSH. */
export const HUD_CEILING = 7;

/**
 * Which overlay elements show, for a state and what the player has unlocked.
 * f: { ftue (first run: the finger prompt shows too), overlook, coldBoot (wordmark still up), twoPlayer, watching
 *      (two-player: their go), rampButton (false: no launch-ramp controls in this mode: two-player, the daily),
 *      modal (the 1v1 lobby is up), menu (the Main Menu is up), pushBusy (a throw is in already: PUSH would do nothing) }
 * The seven HUD slots are rank (since Release Phase 2 the Lug-Nut pill: no ranks), gear, menu, shed, stance, push and map; everything else is a card or a label that belongs to
 * one state only. (1.35, the owner's rule: no navigation is ever hidden by the first run or by rank; the shed and stance
 * flags of older callers are ignored.)
 */
export function hudFor(state, f = {}) {
  const ready = state === SHELL.READY_HILLTOP;
  const ftue = !!f.ftue;
  const out = {
    rank: ready && !f.twoPlayer,          // (the Lug-Nut pill: nothing to spend in two-player)
    gear: state !== SHELL.SHED_WORKBENCH && state !== SHELL.RIDGE_OVERLOOK,
    menu: (ready || state === SHELL.RUN_END_ORBIT) && !f.twoPlayer,
    shed: ready && !f.twoPlayer,
    stance: ready,
    push: ready && !f.watching && !f.pushBusy,   // (1.39: a throw without a flick; never on the other player's go, nor while
                                                 //  a throw is already in: my 1v1 throw sent, a spot throw lining up)
    map: ready && f.overlook !== false && !f.twoPlayer,
    wordmark: ready && !!f.coldBoot,
    finger: ready && ftue,
    distance: state === SHELL.ROLLING_CHASE || !!f.watching,
    shedCard: state === SHELL.SHED_WORKBENCH,
    mapPanel: state === SHELL.RIDGE_OVERLOOK,      // (Release Phase 4: the map panel; there are no floating map pins)
    endCard: state === SHELL.RUN_END_ORBIT,
    rampButton: ready && f.rampButton !== false,
    // (1.42) steer and BRAKE: only while my own tyre rolls (never on the other player's go, under a sheet or the menu;
    // rollOver: my run is over and the tyre is settling, mpwait). Not one of the seven HUD slots: hudCount leaves it out
    runControls: state === SHELL.ROLLING_CHASE && !f.watching && !f.modal && !f.menu && !f.rollOver,
    // (Release Phase 2: no missions, so no next-unlock card under the Lug-Nut pill, ever)
    nextCard: false,
  };
  // (a sheet of its own over the pad, the 1v1 lobby: nothing of the shell under it can be tapped, review 1.31)
  // (the Main Menu over the hill, 1.35: its own buttons only; Settings opens over it)
  if (f.modal || f.menu) for (const k of ['rank', 'gear', 'menu', 'shed', 'stance', 'push', 'map', 'wordmark', 'finger', 'rampButton', 'nextCard']) out[k] = false;
  out.mainMenu = !!f.menu && !f.modal;
  return out;
}

/** How many of the seven HUD slots a hudFor() answer uses (never more than HUD_CEILING). */
export function hudCount(h) {
  return ['rank', 'gear', 'menu', 'shed', 'stance', 'push', 'map'].reduce((n, k) => n + (h[k] ? 1 : 0), 0);
}

export class ShellMachine {
  constructor(initial = SHELL.READY_HILLTOP) {
    this.state = initial;
    this.prev = null;
    this.onChange = null;          // (next, prev, opts)
    this.log = [];                 // the last few changes, for checks
  }

  can(next) { return SHELL_STATES.includes(next) && TRANSITIONS[this.state].includes(next); }

  /** Change state. Returns false (and changes nothing) when the move is not allowed from here. */
  go(next, opts = {}) {
    if (!this.can(next)) return false;
    const prev = this.state;
    this.prev = prev;
    this.state = next;
    this.log.push(`${prev}>${next}`);
    if (this.log.length > 20) this.log.shift();
    if (this.onChange) this.onChange(next, prev, opts);
    return true;
  }

  /** Put the machine in a state without the transition rules (a hill swap, a two-player round starting). */
  force(next, opts = {}) {
    if (!SHELL_STATES.includes(next)) return false;
    const prev = this.state;
    this.prev = prev; this.state = next;
    this.log.push(`${prev}>>${next}`);
    if (this.log.length > 20) this.log.shift();
    if (this.onChange) this.onChange(next, prev, opts);
    return true;
  }
}

/** The game's own states (main.js) as shell states. */
export function shellOf(gameState) {
  switch (gameState) {
    case 'run': case 'mpwatch': return SHELL.ROLLING_CHASE;
    case 'result': case 'mpwait': return SHELL.RUN_END_ORBIT;
    case 'shed': return SHELL.SHED_WORKBENCH;
    case 'overlook': return SHELL.RIDGE_OVERLOOK;
    default: return SHELL.READY_HILLTOP;
  }
}
