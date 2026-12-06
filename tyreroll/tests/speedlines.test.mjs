// Speed lines: streaks at the edges of the screen when the tyre is really going (from about 70 km/h, full by 110),
// in the chase camera only (from the hilltop the view is a spotter's, not the tyre's). They fade in and out smoothly,
// the same at any frame rate, and the motion setting turns them off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { speedLineTarget, SpeedLines, LINES_FROM_KMH, LINES_FULL_KMH } from '../js/ui/speedLines.js';

const ms = (kmh) => kmh / 3.6;

test('none below about 70 km/h, building to full by 110, chase camera only, none with reduced motion', () => {
  assert.ok(LINES_FROM_KMH >= 60 && LINES_FROM_KMH <= 75 && LINES_FULL_KMH > LINES_FROM_KMH);
  assert.equal(speedLineTarget(ms(60), 'chase', 1), 0);
  assert.equal(speedLineTarget(ms(LINES_FROM_KMH), 'chase', 1), 0);
  const mid = speedLineTarget(ms(90), 'chase', 1);
  assert.ok(mid > 0.2 && mid < 0.8, String(mid));
  assert.equal(speedLineTarget(ms(110), 'chase', 1), 1);
  assert.equal(speedLineTarget(ms(300), 'chase', 1), 1, 'never past full');
  for (const mode of ['hilltop', 'drone', 'aim', undefined]) assert.equal(speedLineTarget(ms(120), mode, 1), 0, String(mode));
  assert.equal(speedLineTarget(ms(120), 'chase', 0), 0, 'reduced motion');
  for (const bad of [NaN, -5, Infinity, '30', null]) assert.equal(speedLineTarget(bad, 'chase', 1), 0, String(bad));
});

test('they fade in and out smoothly, the same at 30 and 144 frames a second, and a restart clears them at once', () => {
  const at = (n) => { const s = new SpeedLines(null); for (let i = 0; i < n; i++) s.update(1, 0.5 / n); return s.level; };
  const a = at(15), b = at(72);
  assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  assert.ok(a > 0.5 && a < 1, 'most of the way in half a second, not snapped');
  const s = new SpeedLines(null);
  for (let i = 0; i < 60; i++) s.update(1, 1 / 60);
  for (let i = 0; i < 60; i++) s.update(0, 1 / 60);
  assert.ok(s.level < 0.1, 'gone within a second of slowing down');
  s.update(1, 0.1); s.reset(); assert.equal(s.level, 0);
  s.update(1, NaN); assert.equal(s.level, 0, 'a bad frame time changes nothing');
});

test('the screen element is touched only when the level changes enough to see, and only its opacity', () => {
  const writes = [];
  const style = new Proxy({}, { set(o, k, v) { writes.push(k); o[k] = v; return true; } });
  const el = { style, classList: { toggle: (c, on) => writes.push(`class:${c}:${on}`) } };
  const s = new SpeedLines(el);
  for (let i = 0; i < 30; i++) s.update(0, 1 / 60);
  assert.equal(writes.filter((w) => w === 'opacity').length, 0, 'nothing to show: nothing written');
  for (let i = 0; i < 120; i++) s.update(1, 1 / 60);
  const n = writes.filter((w) => w === 'opacity').length;
  assert.ok(n > 3 && n < 120, `opacity written ${n} times over 2 s, not every frame once settled`);
  assert.ok(writes.every((w) => w === 'opacity' || w.startsWith('class:')), 'nothing but opacity (rule 21)');
  assert.ok(writes.includes('class:is-on:true'), 'the streaks move only while they can be seen');
});

// review finding 2: the stepped drift (2° every 90 ms) lit any one spot about 3.7 times a second, past the limit of
// three flashes a second (rule 16). The drift is smooth and slow: a streak passes any one spot less than once a second.
test('the streaks drift smoothly, never flickering: under one streak a second past any spot', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../css/game.css', import.meta.url), 'utf8');
  const on = css.match(/\.tr-speedlines\.is-on\s*\{\s*animation:\s*([^;]+);/);
  assert.ok(on, 'the drift is there');
  const [, anim] = on;
  assert.ok(!/steps\(/.test(anim), `no stepped animation: ${anim}`);
  const secs = parseFloat(anim.match(/([\d.]+)s/)[1]);
  const turn = parseFloat(css.match(/@keyframes tr-speedlines\s*\{[^}]*\}\s*to\s*\{\s*transform:\s*rotate\(([\d.]+)deg\)/)[1]);
  const period = parseFloat(css.match(/repeating-conic-gradient\([^;]*transparent [\d.]+deg ([\d.]+)deg\)/)[1]);
  const perSecond = (turn / secs) / period;
  assert.ok(perSecond < 1, `${perSecond.toFixed(2)} streaks a second past a spot`);
});

test('closing the gaps the mutation pass found: how fast they come in, when they are gone, and the class touched once', () => {
  const s = new SpeedLines(null);
  for (let i = 0; i < 30; i++) s.update(1, 1 / 60);
  assert.ok(s.level > 0.8 && s.level < 0.92, `about 86% of the way in half a second (${s.level})`);
  for (let i = 0; i < 600; i++) s.update(0, 1 / 60);
  assert.equal(s.level, 0, 'gone to nothing, not a long tail of tiny values');
  const writes = [];
  const el = { style: {}, classList: { toggle: (c, on) => writes.push(`${c}:${on}`) } };
  const t = new SpeedLines(el);
  for (let i = 0; i < 120; i++) t.update(1, 1 / 60);
  for (let i = 0; i < 600; i++) t.update(0, 1 / 60);
  assert.deepEqual(writes, ['is-on:true', 'is-on:false'], 'the class changes once each way');
  assert.equal(el.style.opacity, '0.000');
});
