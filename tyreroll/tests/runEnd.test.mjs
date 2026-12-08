// When a run is called over while the tyre is still moving (1.25): it has run out of puff. The player asked for
// shorter runs without fences stopping tyres (1.24 measured a median of 51 s, 1.20 about 31 s; with this rule the
// 162-throw comparison gives about 34 s). Numbers: RUN_END.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RunEnd, RUN_END, END_SAY } from '../js/game/runEnd.js';

/** Drive a RunEnd at 60 steps a second with speed(t). The time it calls, or null. */
function drive(seconds, speed) {
  const e = new RunEnd();
  for (let i = 1; i <= seconds * 60; i++) {
    const t = i / 60;
    const why = e.step(1 / 60, t, speed(t));
    if (why) return { t, why };
  }
  return null;
}

test('a tyre still trundling slowly after the first 20 s is called over once it has been slow for 4 s', () => {
  const r = drive(60, (t) => (t < 25 ? 8 : 2));
  assert.ok(r, 'the run is called');
  assert.equal(r.why, 'slow');
  assert.ok(Math.abs(r.t - 29) < 0.05, `called at ${r.t.toFixed(2)} s (slow from 25 s, so at 29 s)`);
});

test('the first 20 s are never cut short, however slow', () => {
  assert.equal(drive(20, () => 1), null);
  const q = drive(40, () => 1);
  assert.ok(q && q.t > RUN_END.after && q.t < RUN_END.after + 0.05, `called at ${q && q.t.toFixed(2)} (slow all along: as soon as it may)`);
});

test('a tyre still going, however long and however quiet, is not cut off (the wreckers\' yard is reached at 4-10 m/s)', () => {
  assert.equal(drive(110, () => 4.5), null);
  assert.equal(drive(110, () => 9.9), null);
});

test('a burst of speed restarts the slow clock', () => {
  const r = drive(40, (t) => (t < 21 ? 8 : t >= 24 && t < 24.5 ? 5 : 2));
  assert.ok(r && r.why === 'slow' && Math.abs(r.t - 28.5) < 0.05, `the half-second burst at 24 s restarted the slow clock: ${JSON.stringify(r)}`);
});

test('reset starts a new run', () => {
  const e = new RunEnd();
  for (let i = 1; i <= 30 * 60; i++) e.step(1 / 60, i / 60, 1);
  e.reset();
  assert.equal(e.slowFor, 0);
  assert.equal(e.step(1 / 60, 25, 1), null, 'one slow step after a reset is not 4 s of slow');
});

test('nonsense in (not a number) neither throws nor ends the run', () => {
  const e = new RunEnd();
  assert.equal(e.step(1 / 60, 25, NaN), null);
  assert.equal(e.step(NaN, 25, 2), null);
  assert.equal(e.slowFor, 0);
});

// The game's side (main.js runEnds, which only runs in a browser): read from the source, as tests/spotmedals does.
import { readFileSync } from 'node:fs';
const MAIN = process.env.TYREROLL_MAIN || new URL('../js/main.js', import.meta.url);
test('main.js: every run end but the water settles the tyre, and an end while still moving says why with a sound', () => {
  const src = readFileSync(MAIN, 'utf8');
  const m = src.match(/\nfunction runEnds\(dt\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(m, 'runEnds is there');
  const body = m[1];
  // (every frame of the pause before the result, so a tyre that was wading at the end is settled once it is out)
  assert.match(body, /if \(endTimer >= 0 && !body\.waterState\) body\.settle\(\);/, 'settled at every end but on the water, until the result (an already stopped tyre too)');
  // and however the run ends (Skip, Android's Back, a tool's playOut): finishRun settles it too
  const fin = src.match(/\nfunction finishRun\(\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(fin, 'finishRun is there');
  assert.match(fin[1], /if \(body && !body\.waterState\) body\.settle\(\);/, 'finishRun settles the tyre (Skip, Back)');
  // (what it says is END_SAY in game/runEnd.js, by number, so the other phone can be told the same: next test)
  assert.match(body, /if \(!stopped && !drifted\) \{[^}]*endSay\(w\)/, 'says why while the tyre is still moving');
  const say = src.match(/\nfunction endSay\(w\) \{([^\n]*)\}\n/);
  assert.ok(say, 'endSay is there');
  assert.match(say[1], /hud\.toast\(END_SAY\[w\][^;]*;\s*sfx\.ding\(\);/, 'in words, with a sound');
});

test('what a run that is called over says: out of puff, adrift, time\'s up, by number', () => {
  assert.deepEqual(END_SAY, ['Out of puff', 'Adrift', "Time's up"]);
});

test('main.js: two-player, the watcher is told why the run ended, and sees and hears it as the thrower did', () => {
  // (1.25 final review: the thrower got a toast and a ding, the watcher saw the tyre stop with no word why)
  const src = readFileSync(MAIN, 'utf8');
  const body = src.match(/\nfunction runEnds\(dt\) \{\n([\s\S]*?)\n\}\n/)[1];
  assert.match(body, /endSay\(w\);\s*mpEvent\(\{ e: 'd', w \}\);/, 'the reason goes to the other phone with the rest of the run\'s events');
  const play = src.match(/\nfunction ghostPlayEvent\(ev, lateMs = 0\) \{\n([\s\S]*?)\n\}\n/);
  assert.ok(play, 'ghostPlayEvent is there');
  assert.match(play[1], /else if \(ev\.e === 'd'\) endSay\(ev\.w\);/, 'played when the picture reaches it, the same words and sound');
});

test('main.js: after the result, a tyre still in the water when the pause ended is settled once it is out', () => {
  // (finishRun does not settle a tyre in the water; the result and watching branches step it on: fifth review)
  const src = readFileSync(MAIN, 'utf8');
  const n = (src.match(/if \(!body\.settling && !body\.waterState\) body\.settle\(\);\s*\n\s*body\.step\(dt, terrain, props\);/g) || []).length;
  assert.equal(n, 2, 'both places that step my tyre after the run (the result card, watching the other phone) settle it first');
});
