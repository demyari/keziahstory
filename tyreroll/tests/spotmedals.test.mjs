// Launch spots as cards: each spot has bronze, silver and gold at three scores measured from throws there, and the
// card shows the best score at the spot (with any tyre) and which medals it has won.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MEDALS, SPOT_MEDALS, spotMedals, medalTier, nextMedal, bestAtSpot, medalWon, rampsTakeMedals, runCounts, cheersFor, billOnCard } from '../js/data/spotMedals.js';
import { Terrain } from '../js/world/terrain.js';

test('every launch spot has three medal scores, rising, in tidy numbers', () => {
  const sites = new Terrain().launchSites;
  assert.ok(sites.length >= 10);
  for (const s of sites) {
    const t = SPOT_MEDALS[s.id];
    assert.ok(Array.isArray(t) && t.length === 3, `${s.id} is measured`);
    assert.ok(t[0] > 0 && t[0] < t[1] && t[1] < t[2], `${s.id}: ${t}`);
    for (const v of t) assert.ok(Number.isInteger(v) && v % 50 === 0, `${s.id}: ${v} is a tidy number`);
    assert.deepEqual(spotMedals(s.id), t);
  }
  assert.equal(spotMedals('nowhere').length, 3, 'a spot not measured yet still has medals');
  assert.equal(spotMedals('__proto__').length, 3);
  assert.deepEqual(MEDALS.map((m) => m.letter), ['B', 'S', 'G'], 'a letter on each, not colour alone');
});

test('the tier a score reaches, and what the next one needs', () => {
  const t = [1000, 4000, 12000];
  assert.equal(medalTier(0, t), 0); assert.equal(medalTier(999, t), 0);
  assert.equal(medalTier(1000, t), 1); assert.equal(medalTier(4000, t), 2); assert.equal(medalTier(99999, t), 3);
  for (const bad of [NaN, -5, Infinity, '5000', null]) assert.equal(medalTier(bad, t), 0, String(bad));
  assert.deepEqual(nextMedal(0, t), { tier: 1, name: 'Bronze', at: 1000, need: 1000 });
  assert.deepEqual(nextMedal(2500, t), { tier: 2, name: 'Silver', at: 4000, need: 1500 });
  assert.equal(nextMedal(12000, t), null, 'gold in hand');
});

test('the best at a spot is the best with any tyre, and junk in the saved bests is ignored', () => {
  const byCombo = { 'car|trig': 3200, 'truck|trig': 5100, 'car|gully': 9000, 'bike|trigger': 99999, 'x|trig': 'lots', 'y|trig': -4, 'z|trig': Infinity };
  assert.equal(bestAtSpot(byCombo, 'trig'), 5100);
  assert.equal(bestAtSpot(byCombo, 'gully'), 9000);
  assert.equal(bestAtSpot(byCombo, 'lighthouse'), 0);
  for (const bad of [null, undefined, 'x', 5]) assert.equal(bestAtSpot(bad, 'trig'), 0);
  assert.equal(bestAtSpot(byCombo, ''), 0);
});

test('the medal chips use short numbers', async () => {
  const { shortScore } = await import('../js/ui/menu.js');
  assert.equal(shortScore(650), '650');
  assert.equal(shortScore(1200), '1.2k');
  assert.equal(shortScore(4000), '4k');
  assert.equal(shortScore(15000), '15k');
  assert.equal(shortScore(NaN), '');
});

test('the medal a throw has just won: the highest new one, none for a throw that wins nothing new', () => {
  const t = [1000, 4000, 12000];
  assert.equal(medalWon(0, 999, t), null);
  assert.equal(medalWon(0, 1000, t).id, 'bronze');
  assert.equal(medalWon(0, 50000, t).id, 'gold', 'straight to gold: gold is the one to say');
  assert.equal(medalWon(4500, 5000, t), null, 'a better silver is not a new medal');
  assert.equal(medalWon(4500, 12000, t).id, 'gold');
  assert.equal(medalWon(NaN, 1500, t).id, 'bronze', 'a broken saved best counts as none');
  assert.equal(medalWon(0, NaN, t), null);
});

test('a won medal keeps its letter, with a tick beside it: never colour alone (review 11)', async () => {
  const { medalChipText } = await import('../js/ui/menu.js');
  assert.deepEqual(medalChipText(MEDALS[0], true, 2200), { coin: 'B', value: '✓ 2.2k' });
  assert.deepEqual(medalChipText(MEDALS[1], true, 11000), { coin: 'S', value: '✓ 11k' });
  assert.deepEqual(medalChipText(MEDALS[2], false, 39000), { coin: 'G', value: '39k' });
});

test('the next medal from a broken best counts from nothing (review 11 test gap)', () => {
  assert.deepEqual(nextMedal(NaN, [1000, 4000, 12000]), { tier: 1, name: 'Bronze', at: 1000, need: 1000 });
  assert.deepEqual(nextMedal(-50, [1000, 4000, 12000]), { tier: 1, name: 'Bronze', at: 1000, need: 1000 });
});

// review 11: the table came from a copy of the throw outside the game, which left out the launch ramp and the hoops
// and was off by up to ten times. The tool now throws through the game itself; this keeps it that way.
test('the medal scores are measured by throwing through the game itself, not a copy of it', async () => {
  const { readFile, access } = await import('node:fs/promises');
  const tool = await readFile(new URL('../tools/spot-scores.cjs', import.meta.url), 'utf8');
  for (const call of ['T.startAim(', 'T.launch(', 'T.playOut(']) assert.ok(tool.includes(call), `the tool uses the game's ${call}`);
  assert.ok(!/new TyreBody|new Scoring|new Props/.test(tool), 'and builds no tyre, scoring or hill of its own');
  await assert.rejects(access(new URL('../tools/spot-scores.mjs', import.meta.url)), 'the old copy is gone');
  const main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.equal((main.match(/endTimer = 1\.6/g) || []).length, 1, 'one end-of-run rule, shared by the frame loop and playOut');
  assert.match(main, /function playOut[\s\S]{0,400}runEnds\(/);
});

test('ramps switched on take away the medals and records; the ski-jump stage, which is nothing but ramps, keeps them', () => {
  assert.equal(rampsTakeMedals(true, { id: 'trig' }), true);
  assert.equal(rampsTakeMedals(false, { id: 'trig' }), false);
  assert.equal(rampsTakeMedals(undefined, { id: 'trig' }), false);
  assert.equal(rampsTakeMedals(true, { id: 'skiJump', alwaysRamps: true }), false);
  assert.equal(rampsTakeMedals(true, null), true);
});

test('review: what a ramps throw still counts, what a result is cheered for, and the bill line', () => {
  // the player chose ramps: no medals, no records, no goals; the daily set them: the daily and its goals still count
  assert.deepEqual(runCounts({ ramps: true, site: { id: 'trig' } }), { medals: false, goals: false });
  assert.deepEqual(runCounts({ ramps: true, site: { id: 'trig' }, daily: true }), { medals: false, goals: true });
  assert.deepEqual(runCounts({ ramps: false, site: { id: 'trig' } }), { medals: true, goals: true });
  assert.deepEqual(runCounts({ ramps: true, site: { id: 'bigAir', alwaysRamps: true } }), { medals: true, goals: true });
  // a new best today is cheered even on a ramps day (no personal best can be set then)
  assert.equal(cheersFor({ personalBest: false, overallBest: false }, { newBest: true }), true);
  assert.equal(cheersFor({ personalBest: false, overallBest: false }, { newBest: false }), false);
  assert.equal(cheersFor({ personalBest: true }, null), true);
  assert.equal(cheersFor(null, null), false);
  // the card names the dearest run there has been: a ramps throw's bill is not one (it is not kept)
  assert.equal(billOnCard(500, 900, false), 500);
  assert.equal(billOnCard(500, 900, true), 900);
  assert.equal(billOnCard(500, 200, true), 500);
});
