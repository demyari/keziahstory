// Tyre Roll: Awhitu — how strong a screen flash may be, and when. No more than three flashes a second (CLAUDE.md
// rule 16; WCAG 2.3.1), however many explosions there are; the Screen flashes setting softens or stops them.

/** The least time between two flashes. */
export const FLASH_GAP_MS = 350;

export class FlashLimiter {
  constructor() { this.last = -1e9; this.stats = { shown: 0, held: 0 }; }
  /** The flash to show now (0: none): strength 0..1 as asked, times the setting; 0 if one was shown too lately. */
  level(strength, setting, nowMs) {
    const v = Math.min(1, (Number.isFinite(strength) ? strength : 0) * (Number.isFinite(setting) ? setting : 1));
    if (!(v > 0)) return 0;
    if (nowMs - this.last < FLASH_GAP_MS) { this.stats.held++; return 0; }
    this.last = nowMs; this.stats.shown++;
    return v;
  }
}
