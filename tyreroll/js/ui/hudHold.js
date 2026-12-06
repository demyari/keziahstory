// Keeps the run HUD's air-time and hit-chain badges steady. Pure logic, no DOM.
//
//   air = new AirHold();   air.step(airborne, airTime s, dt) -> { show, value }
//     Shows only once the tyre has been in the air AIR_SHOW_AFTER s (a bounce over a bump never shows it), then keeps
//     showing that jump's time for AIR_HOLD s after landing; little hops meanwhile do not hide it or start it again.
//   combo = new ComboHold(); combo.step(comboView or null, dt) -> { show, ending, count, mult, frac }
//     When a chain runs out it stays on screen COMBO_LINGER s, marked as ending; a new chain inside that time carries on
//     in the same place instead of the badge going and coming back.

export const AIR_SHOW_AFTER = 0.4, AIR_HOLD = 1.2, COMBO_LINGER = 0.9;

export class AirHold {
  constructor() { this.out = { show: false, value: 0 }; this.reset(); }
  reset() { this.hold = 0; this.out.show = false; this.out.value = 0; }
  step(airborne, airTime, dt) {
    const o = this.out, t = Number.isFinite(airTime) ? airTime : 0, d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (airborne && t >= AIR_SHOW_AFTER) { o.show = true; o.value = t; this.hold = AIR_HOLD; }
    else if (o.show) { this.hold -= d; if (this.hold <= 0) { o.show = false; this.hold = 0; } }
    return o;
  }
}

export class ComboHold {
  constructor() { this.out = { show: false, ending: false, count: 0, mult: 1, frac: 0 }; this.reset(); }
  reset() { this.linger = 0; const o = this.out; o.show = false; o.ending = false; o.count = 0; o.mult = 1; o.frac = 0; }
  step(v, dt) {
    const o = this.out, d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (v && v.show) { o.show = true; o.ending = false; o.count = v.count; o.mult = v.mult; o.frac = v.frac; this.linger = COMBO_LINGER; }
    else if (o.show) {
      o.ending = true; o.frac = 0;
      this.linger -= d;
      if (this.linger <= 0) { o.show = false; o.ending = false; this.linger = 0; }
    }
    return o;
  }
}
