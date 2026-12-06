// The air-time and hit-chain badges: steady, not blinking. Run: node --test tests/hudhold.test.mjs
// (1.16c showed the air badge on any frame the tyre was off the ground and hid the chain the instant its window ran out,
//  so on bumpy ground and through fence lines both flicked on and off many times a second.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { AirHold, ComboHold, AIR_SHOW_AFTER, AIR_HOLD, COMBO_LINGER } from '../js/ui/hudHold.js';

const DT = 1 / 60;
/** How many times a badge appears over a run of frames. */
function appearances(frames, step) { let n = 0, was = false; for (let i = 0; i < frames; i++) { const on = step(i); if (on && !was) n++; was = on; } return n; }

test('rolling over bumps (a few frames off the ground at a time) never shows the air badge', () => {
  const h = new AirHold();
  let air = 0;
  const n = appearances(600, (i) => { const off = i % 9 < 4; air = off ? air + DT : 0; return h.step(off, air, DT).show; });
  assert.equal(n, 0);
});

test('a real jump shows the air badge once, it stays up through small hops after landing, then goes', () => {
  const h = new AirHold();
  let air = 0, shownFor = 0, last = 0;
  const n = appearances(60 * 6, (i) => {
    const t = i * DT;
    const off = t < 1.5 || (t > 1.6 && t < 1.65) || (t > 1.8 && t < 1.85);     // a 1.5 s jump, then two little bounces
    air = off ? air + DT : 0;
    const v = h.step(off, air, DT);
    if (v.show) { shownFor += DT; last = v.value; }
    return v.show;
  });
  assert.equal(n, 1, 'one appearance');
  assert.ok(Math.abs(last - 1.5) < 0.05, `it keeps showing the jump's time after landing: ${last}`);
  assert.ok(shownFor > 1.5 - AIR_SHOW_AFTER + AIR_HOLD - 0.1 && shownFor < 1.5 + AIR_HOLD + 0.1, `shown ${shownFor.toFixed(2)} s`);
});

test('a hit chain that ends and starts again straight away stays on screen, and goes a moment after it really ends', () => {
  const h = new ComboHold();
  const view = (show, count) => ({ show, count, mult: 1 + 0.25 * (count - 1), frac: show ? 0.5 : 0 });
  let gone = -1;
  const n = appearances(60 * 4, (i) => {
    const t = i * DT;
    // chain of 3 until 1.0 s, nothing for 0.3 s, a new chain of 2 until 2.0 s, then nothing
    const v = t < 1 ? view(true, 3) : t < 1.3 ? view(false, 0) : t < 2 ? view(true, 2) : view(false, 0);
    const o = h.step(v, DT);
    if (!o.show && gone < 0 && t > 2) gone = t;
    if (o.show && !v.show) assert.ok(o.ending && o.count > 0, 'while it lingers it shows the last chain, marked as ending');
    return o.show;
  });
  assert.equal(n, 1, 'one appearance across both chains');
  assert.ok(gone > 2 + COMBO_LINGER - 0.05 && gone < 2 + COMBO_LINGER + 0.05, `gone at ${gone}`);
});

test('reset clears both (a new run starts with no badges)', () => {
  const a = new AirHold(), c = new ComboHold();
  a.step(true, 2, DT); c.step({ show: true, count: 4, mult: 2, frac: 1 }, DT);
  a.reset(); c.reset();
  assert.equal(a.step(false, 0, DT).show, false);
  assert.equal(c.step(null, DT).show, false);
});
