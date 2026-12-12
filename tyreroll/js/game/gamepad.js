// Keyboard and game controller. No DOM here (main.js reads navigator.getGamepads() and the buttons on screen):
//   new PadReader().poll(gamepads, nowMs) -> ['Enter', 'ArrowLeft', ...]   keys pressed this frame (standard layout)
//   keyAction(key, { state, paused, overlay, typing }) -> 'throw' | 'press' | 'focus' | 'back' | 'pause' | 'resume' | null
//   nearestInDirection(rects, from, arrowKey) -> index of the button to move the focus to, or -1
//
// A controller is turned into the same keys as a keyboard: A = Enter, B = Escape, Start = P, d-pad and left stick =
// arrows (held, they repeat, so aiming can be held down).

export const PAD_KEYS = { 0: 'Enter', 1: 'Escape', 9: 'p', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
const PAD_BUTTONS = [0, 1, 9, 12, 13, 14, 15];
const REPEATS = new Set([12, 13, 14, 15]);
export const REPEAT_DELAY = 350, REPEAT_EVERY = 90;     // ms
const DEAD = 0.5;

export class PadReader {
  constructor() { this.down = new Map(); this.out = []; }    // button -> time of its next repeat

  poll(pads, now) {
    const out = this.out; out.length = 0;
    const held = this._held(pads);
    for (const b of PAD_BUTTONS) {
      const on = held & (1 << b);
      if (!on) { this.down.delete(b); continue; }
      if (!this.down.has(b)) { out.push(PAD_KEYS[b]); this.down.set(b, REPEATS.has(b) ? now + REPEAT_DELAY : Infinity); }
      else if (now >= this.down.get(b)) { out.push(PAD_KEYS[b]); this.down.set(b, now + REPEAT_EVERY); }
    }
    return out;
  }

  // every standard-layout pad's buttons, as bits (the left stick counts as the d-pad)
  _held(pads) {
    let bits = 0;
    if (!pads) return 0;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || p.mapping !== 'standard' || !p.buttons) continue;
      for (const b of PAD_BUTTONS) if (p.buttons[b] && p.buttons[b].pressed) bits |= 1 << b;
      const x = p.axes && Number.isFinite(p.axes[0]) ? p.axes[0] : 0, y = p.axes && Number.isFinite(p.axes[1]) ? p.axes[1] : 0;
      if (x < -DEAD) bits |= 1 << 14; else if (x > DEAD) bits |= 1 << 15;
      if (y < -DEAD) bits |= 1 << 12; else if (y > DEAD) bits |= 1 << 13;
    }
    return bits;
  }
}

const PLAY = new Set(['aim', 'run']);
export function keyAction(key, { state = '', paused = false, overlay = false, typing = false } = {}) {
  if (typing) return null;
  if (key === 'Escape' || key === 'Backspace') return 'back';
  if (key === 'p' || key === 'P') return state === 'run' ? (paused ? 'resume' : 'pause') : null;
  if (key === 'Enter' || key === ' ') {
    if (overlay) return 'press';
    if (state === 'aim') return 'throw';
    return state === 'run' ? null : 'press';
  }
  if (/^Arrow(Up|Down|Left|Right)$/.test(key)) return overlay || !PLAY.has(state) ? 'focus' : null;
  return null;
}

// Rects { x, y, w, h }: the one nearest the middle of rects[from], in the arrow's direction (distance along the way,
// with sideways distance counting double). Nothing focused yet (from < 0): the first.
export function nearestInDirection(rects, from, key) {
  if (!rects.length) return -1;
  if (!(from >= 0 && from < rects.length)) return 0;
  const a = rects[from], ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0, dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
  let best = -1, bestCost = Infinity;
  for (let i = 0; i < rects.length; i++) {
    if (i === from) continue;
    const r = rects[i], bx = r.x + r.w / 2, by = r.y + r.h / 2;
    const along = (bx - ax) * dx + (by - ay) * dy;
    if (along <= 1) continue;
    const side = Math.abs((bx - ax) * dy) + Math.abs((by - ay) * dx);
    const cost = along + 2 * side;
    if (cost < bestCost) { bestCost = cost; best = i; }
  }
  return best;
}

/**
 * (1.42) The keyboard's steer and brake keys while the tyre rolls: 'l' | 'r' | 'b', or null (not one of them, or not
 * rolling, or paused / a card over the run, where the arrows move between buttons as keyAction says).
 */
const RUN_KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowDown: 'b', KeyS: 'b' };
export function runKey(code, key, { state = '', paused = false, overlay = false, typing = false } = {}) {
  if (state !== 'run' || paused || overlay || typing) return null;
  return RUN_KEYS[code] || RUN_KEYS[key] || null;
}

/**
 * (1.42) Steer and brake from the controllers while the tyre rolls, into out { steer, brake } (no allocation: every
 * frame). Steer: the left stick across (past STICK_DEAD, scaled up from there) or the d-pad left / right. Brake: the
 * left trigger (button 6) or the d-pad down. Standard-layout pads only, as poll().
 */
const STICK_DEAD = 0.25;
export function padRun(pads, out) {
  let s = 0, b = 0;
  if (pads) for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || p.mapping !== 'standard' || !p.buttons) continue;
    const x = p.axes && Number.isFinite(p.axes[0]) ? p.axes[0] : 0;
    if (Math.abs(x) > STICK_DEAD) s += Math.sign(x) * Math.min(1, (Math.abs(x) - STICK_DEAD) / (1 - STICK_DEAD));
    if (p.buttons[14] && p.buttons[14].pressed) s -= 1;
    if (p.buttons[15] && p.buttons[15].pressed) s += 1;
    const lt = p.buttons[6];
    if (lt && (lt.pressed || lt.value > 0.3)) b = 1;
    if (p.buttons[13] && p.buttons[13].pressed) b = 1;
  }
  out.steer = s > 1 ? 1 : s < -1 ? -1 : s;
  out.brake = b;
  return out;
}
