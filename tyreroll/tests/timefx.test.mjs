// Hit-stop and slow motion: what they do to the game's clock, measured in real time. They scale the time handed to
// the physics (never its 1 ms step), they always come back to full speed, and they never pile up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TimeFx, HIT_SLOW, HITSTOP_GAP_MS, SLOWMO_GAP_MS, HITSTOP_MAX_MS, impactFeel } from '../js/game/timeFx.js';

const run = (fx, ms, step = 16) => { const out = []; for (let t = 0; t < ms; t += step) out.push(fx.update(step / 1000)); return out; };

test('a hit-stop slows the game nearly to a stop for as long as asked, in real time, then gives it back', () => {
  const fx = new TimeFx();
  assert.equal(fx.update(0.016), 1, 'nothing asked: full speed');
  assert.equal(fx.hitStop(96), true);
  const s = run(fx, 200);
  assert.equal(s[0], HIT_SLOW); assert.ok(HIT_SLOW > 0 && HIT_SLOW <= 0.1, 'slowed, not frozen (sound and sparks go on)');
  const slowFrames = s.filter((v) => v < 1).length;
  assert.ok(slowFrames >= 5 && slowFrames <= 7, `about 96 ms of 16 ms frames: ${slowFrames}`);
  assert.equal(s[s.length - 1], 1, 'and back to full speed');
});

test('hit-stops never come closer than half a second, and are never longer than 150 ms', () => {
  const fx = new TimeFx();
  assert.equal(fx.hitStop(60), true);
  run(fx, 100);
  assert.equal(fx.hitStop(60), false, 'a fence line gives many hits a second: only the first stops');
  run(fx, HITSTOP_GAP_MS);
  assert.equal(fx.hitStop(5000), true);
  const slow = run(fx, 1000).filter((v) => v < 1).length;
  assert.ok(slow * 16 <= 160, `held to 150 ms (${slow} frames)`);
  for (const bad of [NaN, -5, 0, '80']) { run(fx, 1000); assert.equal(fx.hitStop(bad), false, String(bad)); }
});

test('slow motion: a few tenths of full speed for up to a second, easing back, and not again straight away', () => {
  const fx = new TimeFx();
  assert.equal(fx.slowMo(0.4, 800), true);
  const s = run(fx, 1500);
  assert.equal(s[0], 0.4);
  const slowMs = s.filter((v) => v < 0.999).length * 16;
  assert.ok(slowMs >= 750 && slowMs <= 1020, `${slowMs} ms`);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] >= s[i - 1] - 1e-9, 'it never slows further once going: it eases back up');
  assert.equal(s[s.length - 1], 1);
  assert.equal(fx.slowMo(0.4, 800), false, 'not again so soon');
  run(fx, SLOWMO_GAP_MS);
  assert.equal(fx.slowMo(0.01, 99999), true);
  const t = run(fx, 3000);
  assert.ok(Math.min(...t) >= 0.3, 'never slower than 0.3');
  assert.ok(t.filter((v) => v < 0.999).length * 16 <= 1020, 'never longer than a second');
});

test('a hit-stop inside slow motion: the slower of the two, and both end', () => {
  const fx = new TimeFx();
  fx.slowMo(0.5, 600); fx.update(0.016);
  fx.hitStop(80);
  assert.equal(fx.update(0.016), HIT_SLOW);
  const s = run(fx, 2000);
  assert.equal(s[s.length - 1], 1);
});

test('switched off (reduced motion, two players): nothing is asked of the clock; a reset ends what was going on', () => {
  const fx = new TimeFx();
  fx.enabled = false;
  assert.equal(fx.hitStop(80), false); assert.equal(fx.slowMo(0.4, 800), false);
  assert.equal(fx.update(0.016), 1);
  const g = new TimeFx();
  g.slowMo(0.4, 800); g.hitStop(80); g.update(0.016);
  g.reset();
  assert.equal(g.update(0.016), 1, 'a new throw starts at full speed');
  assert.equal(g.hitStop(80), true, 'and the gaps start again');
  const h = new TimeFx(); h.slowMo(0.4, 800); h.update(0.016);
  h.enabled = false;
  assert.equal(h.update(0.016), 1, 'switched off while it was slow: full speed at once');
  for (const bad of [NaN, -1, Infinity]) assert.ok(new TimeFx().update(bad) === 1);
});

test('which hits stop the clock and buzz the hand: the hard ones, the hardest longest; soft things and other people\'s hits do not', () => {
  const smash = impactFeel('stuff', { what: 'smash' }), knock = impactFeel('stuff', { what: 'knock' });
  assert.ok(smash.stop > knock.stop && knock.stop > 0, 'a smash stops longer than a knock');
  assert.ok(smash.buzz > knock.buzz && knock.buzz > 0);
  for (const [t, d] of [['stuff', { what: 'squash' }], ['postSnap', {}], ['bullHit', {}], ['sheepPop', { kind: 'sheep' }], ['animalHit', { kind: 'cow' }], ['treeFelled', {}]]) {
    const f = impactFeel(t, d); assert.ok(f && f.stop > 0 && f.stop <= HITSTOP_MAX_MS && f.buzz > 0 && f.buzz <= 1, t);
  }
  assert.ok(impactFeel('bullHit', {}).stop >= smash.stop, 'tossed by the bull is the biggest hit there is');
  // felt but not stopped for: wires, a metal clang
  for (const [t, d] of [['wireHit', {}], ['wireBreak', {}], ['stuff', { what: 'clang' }]]) { const f = impactFeel(t, d); assert.ok(f && f.stop === 0 && f.buzz > 0, t); }
  // nothing at all: soft or far-off things, and anything not known
  for (const [t, d] of [['stuff', { what: 'bounce' }], ['stuff', { what: 'boom' }], ['magpie', {}], ['dogChase', {}], ['burn', {}], ['nonsense', {}], ['stuff', null], [null, null]]) assert.equal(impactFeel(t, d), null, String(t));
});

test('the sound\'s pitch follows slow motion (down while slowed, back after), not a hit-stop, and is 1 when off', () => {
  const fx = new TimeFx();
  fx.update(0.016); assert.equal(fx.pitch, 1);
  fx.hitStop(100); fx.update(0.016); assert.equal(fx.pitch, 1, 'a hit-stop is too short to hear as a pitch change');
  fx.reset(); fx.slowMo(0.45, 800); fx.update(0.016);
  assert.ok(fx.pitch < 0.85 && fx.pitch >= 0.5, `slowed: ${fx.pitch}`);
  for (let t = 0; t < 1200; t += 16) fx.update(0.016);
  assert.equal(fx.pitch, 1, 'back once it is over');
  fx.reset(); fx.slowMo(0.45, 800); fx.enabled = false; fx.update(0.016); assert.equal(fx.pitch, 1);
});
