// Tyre Roll: Awhitu — when a run is called over while the tyre is still moving (1.25): it has run out of puff.
//
// A tyre stops by itself when it comes to rest (TyreBody 'stopped'), and main.js still ends the run then and at two
// minutes. Since every tyre breaks through fences (1.24, kept by the player's choice in 1.25) a tyre can trundle on
// through fence after fence at walking pace for a minute or more: the 162-throw comparison measured a median run of
// 51 s against about 31 s in 1.20. After the first `after` seconds this calls it over once the tyre has been slower
// than `slow` m/s for `slowFor` seconds, whatever it is still nudging. Measured on the same 162 throws: median 34 s,
// 91% of the points kept; car and truck tyres still run 45-55 s, and those are runs still going and breaking things.
//
// (Tried and dropped: "nothing scored for a while". It ended throws down the wreckers' stage at 4-10 m/s just short
// of the yard, and the barrels put where runs finish are reached in exactly such quiet spells; it shortened runs
// no more than this.)
//
//   const e = new RunEnd();  e.reset() at each throw
//   e.step(dt, runTime, speed, mass) -> null | 'slow'      mass: the wheel's kg (spec.mass); heavy wheels are let
//   roll on slower (Release Phase 1: a 700 kg earthmover at 3.9 m/s still carries 5 kN·s, and is still crushing
//   things down the hill): over 80 kg slow is 2.2 m/s, over 25 kg 3.0 m/s, else RUN_END.slow.
//
// Plain numbers in, no DOM and no three.js: tested in Node (tests/runEnd.test.mjs); the planners use it too
// (tools/lib/throws.mjs), so what they plan for is where runs end in the game.

export const RUN_END = { after: 20, slow: 4, slowFor: 4 };
/** The slow speed (m/s) for a wheel of `mass` kg: lower for heavy wheels. */
export function slowSpeedFor(mass, slow = RUN_END.slow) { return mass > 80 ? Math.min(slow, 2.2) : mass > 25 ? Math.min(slow, 3.0) : slow; }

/** What the player is told when a run is called over while the tyre still moves, by number: the number is what
 *  goes to the other phone in two-player (event 'd', w), so the watcher is told the same. */
export const END_SAY = ['Out of puff', 'Adrift', "Time's up"];

export class RunEnd {
  constructor(opts = RUN_END) {
    this.o = { ...RUN_END, ...opts };
    this.reset();
  }

  reset() {
    this.slowFor = 0;      // seconds the tyre has been slower than o.slow, without a break
  }

  step(dt, t, speed, mass = 15) {
    if (!(dt > 0) || !Number.isFinite(t)) return null;
    const slow = slowSpeedFor(Number.isFinite(mass) ? mass : 15, this.o.slow);
    this.slowFor = speed < slow ? this.slowFor + dt : 0;     // (NaN is not slow)
    if (t > this.o.after && this.slowFor >= this.o.slowFor) return 'slow';
    return null;
  }
}
