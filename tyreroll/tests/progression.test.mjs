// node --test tests/progression.test.mjs — ranks, missions, unlocks, the shed's catalogue and the first-run flow
// (Clean-Slate M4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, UNLOCKS, MAX_RANK, ACTIVE, STARTER_COINS, SHED_TYRES, PROG_KEY, freshProgress, fill, cleanProgress, loadProgress, saveProgress,
  unlocked, ftue, activeMissions, missionCard, recordRun, ownsItem, itemLocked, buyItem, affordable, shedTyre, rankFor } from '../js/game/progression.js';
import { throwSelection, shedStats, cleanPicks, PRESSURE_PSI, BALANCE } from '../js/game/selection.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { cosmeticById } from '../js/data/cosmetics.js';
import { PROGRESS_KEYS } from '../js/game/progressCode.js';
import { hudFor, SHELL } from '../js/ui/shellState.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const start = () => fill(freshProgress());
/** A run that does everything (meets any mission met by one throw). */
const bigRun = { total: 1e6, distance: 5000, air: 9, height: 50, kmh: 300, bill: 5e6, combo: 50, siteId: 's1', areaId: 'awhitu', tyreId: 't1', style: 'roll',
  snap: true, wobble: true, medal: 'gold', hits: { postSnap: 9, sheep: 9, cow: 9, letterbox: 9, woolshed: 9, ute: 9, tree: 9, bush: 9, target: 9, ramp: 9, carBoom: 9, person: 9, trekker: 9 } };

test('45+ missions, every one with an id, words, a reward and a way to be met', () => {
  assert.ok(MISSIONS.length >= 45, `${MISSIONS.length}`);
  const ids = new Set();
  for (const m of MISSIONS) {
    assert.ok(!ids.has(m.id), `unique: ${m.id}`); ids.add(m.id);
    assert.ok(typeof m.text === 'string' && m.text.length > 4 && m.text.length < 60, m.id);
    assert.ok(m.reward > 0 && m.tier >= 1 && m.tier <= MAX_RANK, m.id);
    assert.ok(!!(m.met || m.add || m.set), m.id);
    if (m.add || m.set) assert.ok(m.goal > 0, m.id);
  }
});

test('exactly three missions are active, always, from a fresh start or any stored mess', () => {
  assert.equal(start().active.length, ACTIVE);
  for (const junk of [null, 5, 'x', [], { active: ['nope', 'nope'], rank: 99 }, { rank: -3, active: [1, 2, 3, 4, 5] }, { done: MISSIONS.map((m) => m.id) }]) {
    const p = cleanProgress(junk);
    assert.equal(p.active.length, ACTIVE, JSON.stringify(junk));
    assert.equal(new Set(p.active).size, ACTIVE, 'three different ones');
    assert.ok(p.rank >= 1 && p.rank <= MAX_RANK);
  }
});

test('completing all three raises the rank by one (to 20 at most) and draws three new ones', () => {
  let p = start();
  const first = [...p.active];
  // (Rank 1's goals are roll 100 m, score 500 and throw 3 times: the third throw finishes them)
  const r1 = recordRun(p, bigRun), r2 = recordRun(r1.p, bigRun), r = recordRun(r2.p, bigRun);
  assert.equal(r1.rankUp, null); assert.equal(r2.rankUp, null);
  assert.deepEqual([...r1.done, ...r2.done, ...r.done].map((d) => d.id).sort(), first.slice().sort());
  assert.deepEqual(r.rankUp && [r.rankUp.from, r.rankUp.to], [1, 2]);
  assert.equal(r.p.rank, 2);
  assert.equal(r.p.active.length, ACTIVE);
  assert.ok(r.p.active.every((id) => !first.includes(id)), 'three new ones');
  assert.equal(p.rank, 1, 'the old state is not changed');
  p = r.p;
  // (a different tyre, spot and place each time, so the missions that want variety are met too)
  const areas = ['awhitu', 'kenepuru', 'kumano', 'ghandruk'];
  for (let i = 0; i < 200 && p.rank < MAX_RANK; i++) p = recordRun(p, { ...bigRun, tyreId: `t${i}`, siteId: `s${i}`, areaId: areas[i % 4], style: ['roll', 'lob', 'frisbee'][i % 3] }).p;
  assert.equal(p.rank, MAX_RANK);
  const after = recordRun(p, bigRun);
  assert.equal(after.p.rank, MAX_RANK, 'no further than 20');
  assert.equal(after.p.active.length, ACTIVE, 'still three missions after the pool runs out');
});

test('one or two done: ticked, paid once, and the rank waits for the third', () => {
  const p = start();
  const [a] = p.active;
  assert.equal(a, 'roll100');
  const r1 = recordRun(p, { distance: 150, total: 10 });
  assert.deepEqual(r1.done.map((d) => d.id), ['roll100']);
  assert.equal(r1.rankUp, null);
  assert.ok(missionCard(r1.p).find((m) => m.id === 'roll100').done);
  const r2 = recordRun(r1.p, { distance: 150, total: 10 });
  assert.deepEqual(r2.done, [], 'not paid twice');
  assert.equal(r2.coins, 0);
});

test('the first throw ever pays the starter coins; only once', () => {
  const r = recordRun(start(), { total: 0 });
  assert.equal(r.starter, STARTER_COINS);
  assert.ok(r.coins >= STARTER_COINS);
  assert.equal(recordRun(r.p, { total: 0 }).starter, 0);
});

test('missions that add up over throws keep count, and say how far along they are', () => {
  let p = cleanProgress({ rank: 1, active: ['throws3', 'air1', 'sheep1'] });
  assert.equal(activeMissions(p).find((m) => m.id === 'throws3').progress, '0/3');
  p = recordRun(p, {}).p; p = recordRun(p, {}).p;
  assert.equal(activeMissions(p).find((m) => m.id === 'throws3').progress, '2/3');
  const r = recordRun(p, {});
  assert.ok(r.done.some((d) => d.id === 'throws3'));
  let q = cleanProgress({ rank: 2, active: ['tyres2', 'lob1', 'frisbee1'] });
  q = recordRun(q, { tyreId: 'a' }).p; q = recordRun(q, { tyreId: 'a' }).p;
  assert.equal(activeMissions(q).find((m) => m.id === 'tyres2').progress, '1/2', 'the same tyre twice is one');
  assert.ok(recordRun(q, { tyreId: 'b' }).done.some((d) => d.id === 'tyres2'));
});

test('the unlock table: every screen and control at Rank 1; Kenepuru at 4, Kumano at 7, Ghandruk and legendary at 10', () => {
  const at = (rank, what) => unlocked(cleanProgress({ rank }), what);
  for (const what of ['shed', 'stance', 'ramps', 'tapSpot', '1v1', 'proTune']) {
    assert.equal(rankFor(what), 1, what);
    assert.equal(unlocked(cleanProgress({ rank: 1, runs: 0 }), what), true, `${what} open at Rank 1, run 0`);
  }
  for (const [what, rank] of [['area:kenepuru', 4], ['area:kumano', 7], ['area:ghandruk', 10], ['legendary', 10]]) {
    assert.equal(rankFor(what), rank, what);
    assert.equal(at(rank - 1, what), false, `${what} locked at ${rank - 1}`);
    assert.equal(at(rank, what), true, `${what} open at ${rank}`);
  }
  assert.equal(at(1, 'flick'), true); assert.equal(at(1, 'skyAim'), true); assert.equal(at(1, 'area:awhitu'), true);
  assert.equal(UNLOCKS.shed, 1);
  assert.equal(unlocked(cleanProgress({ rank: 1, sandbox: true }), 'area:ghandruk'), true, 'Sandbox: unlock all');
});

test('the shed\'s tyres: the spec\'s five at their ranks, every entry a real tyre and rim', () => {
  const by = (id) => SHED_TYRES.find((t) => t.id === id);
  assert.deepEqual([by('roadRadial').tyreId, by('roadRadial').rank, by('roadRadial').price], ['car', 1, 0]);
  assert.deepEqual([by('tractorLug').tyreId, by('tractorLug').rank], ['tractorRear', 2]);
  assert.deepEqual([by('semiSlick').tyreId, by('semiSlick').rank], ['dragSlick', 2]);
  assert.deepEqual([by('whitewall').rank, by('whitewall').rimId], [5, 'chrome']);
  assert.ok(cosmeticById(by('whitewall').look.wall), 'the whitewall look is a real look');
  assert.deepEqual([by('mudder').tyreId, by('mudder').rank], ['atv', 7]);
  for (const t of SHED_TYRES) {
    assert.ok(TYRES.some((x) => x.id === t.tyreId), t.id);
    assert.ok(rimsFor(t.tyreId).some((r) => r.id === t.rimId), `${t.id} on ${t.rimId}`);
    assert.ok(Number.isFinite(buildWheelSpec(t.tyreId, t.rimId, 0).mass), t.id);
  }
});

test('buying: locked or too dear is refused; a buy keeps the change and costs the price', () => {
  const p = cleanProgress({ rank: 2 });
  const slick = SHED_TYRES.find((t) => t.id === 'semiSlick'), mudder = SHED_TYRES.find((t) => t.id === 'mudder');
  assert.equal(ownsItem(p, slick), false);
  assert.equal(buyItem(p, slick, slick.price - 1), null, 'too dear');
  assert.equal(itemLocked(p, mudder), true);
  assert.equal(buyItem(p, mudder, 1e6), null, 'locked');
  const r = buyItem(p, { ...slick, kind: 'tyre' }, 100);
  assert.equal(r.coins, 100 - slick.price);
  assert.equal(ownsItem(r.p, slick), true);
  assert.equal(buyItem(r.p, slick, 100), null, 'already owned');
  assert.equal(affordable(cleanProgress({ rank: 1 }), 1e6), false, 'no Shed yet: no dot');
  assert.equal(affordable(p, slick.price), true, 'something on sale it can afford: the amber dot');
  assert.equal(ownsItem(cleanProgress({ sandbox: true }), mudder), true, 'sandbox owns everything');
});

test('first-time flow: the finger prompt shows, and every button stays (1.35)', () => {
  const p = start();
  assert.equal(ftue(p), true);
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.deepEqual([h.rank, h.gear, h.menu, h.shed, h.stance, h.map, h.rampButton], [true, true, true, true, true, true, true]);
  assert.equal(h.finger, true, 'and the finger prompt');
  const after = recordRun(p, { total: 1 }).p;
  assert.equal(ftue(after), false);
  assert.equal(ftue(cleanProgress({ sandbox: true })), false);
});

test('stored and read back, cleaned; and part of the progress a code carries and a reset erases', () => {
  const s = mem();
  const r = recordRun(start(), bigRun);
  saveProgress(s, r.p);
  const back = loadProgress(s);
  assert.equal(back.rank, r.p.rank);
  assert.deepEqual(back.active, r.p.active);
  s.setItem(PROG_KEY, '{nonsense');
  assert.equal(loadProgress(s).rank, 1);
  assert.ok(PROGRESS_KEYS.includes(PROG_KEY), 'progressCode.js carries it');
});

test('the throw selection: the equipped tyre, its rim, the spot, and Pro Tune only once it is open', () => {
  const picks = cleanPicks({ siteId: 'trig', pressure: 0, balance: 4, ramps: true });
  // (1.35: Air and Weights are in the Shed from Rank 1)
  const hi = throwSelection(cleanProgress({ rank: 1, equipped: 'roadRadial' }), picks, 'x');
  assert.deepEqual([hi.tyreId, hi.rimId, hi.siteId, hi.ramps], ['car', 'alloy', 'trig', true]);
  assert.equal(hi.psi, PRESSURE_PSI[0]);
  assert.deepEqual(hi.weights, { ...BALANCE[4] });
  const ww = throwSelection(cleanProgress({ rank: 5, sandbox: true, equipped: 'whitewall', owned: ['tyre:whitewall'] }), cleanPicks({}), 'x', { tread: 'tread.stock' });
  assert.equal(ww.look.wall, 'wall.whitewall');
  assert.equal(ww.siteId, 'x', 'no saved spot: the one handed in');
  // (Release Phase 1: picks also carry the sizes picked in the shed, per shed tyre; none here)
  assert.deepEqual(cleanPicks({ pressure: 99, balance: -4, siteId: 7 }), { siteId: null, ramps: false, pressure: 4, balance: 0, sizes: {} });
  assert.equal(hi.sizeIndex, 1, 'the Ute Radial is thrown at 205/55R16');
});

test('shed stat bars are 1..10 and tell the tyres apart', () => {
  const vals = SHED_TYRES.map((t) => shedStats(buildWheelSpec(t.tyreId, t.rimId, 0)));
  for (const v of vals) {
    assert.deepEqual(v.map((s) => s.label), ['Speed', 'Bounce', 'Stability']);
    for (const s of v) assert.ok(Number.isInteger(s.value) && s.value >= 1 && s.value <= 10);
  }
  const key = (v) => v.map((s) => s.value).join(',');
  assert.ok(new Set(vals.map(key)).size >= 10, 'most tyres read differently');
  const stab = (id) => vals[SHED_TYRES.findIndex((t) => t.id === id)][2].value;
  assert.ok(stab('earthmover') > stab('bmx'), 'an earthmover is steadier than a BMX tyre');
  assert.deepEqual(shedStats(null), []);
  assert.ok(RIMS.length > 3);
  assert.equal(shedTyre('nope').id, 'roadRadial');
});

// (1.33, the Rank 10 bug: 1.31 worked a rank out of old throw counts, and a phone that had played a lot opened on
// Rank 10 with everything already open. The career now lives under its own key and always starts at Rank 1.)
test('a career starts at Rank 1 under tyreroll_career_v3, whatever the phone did before', async () => {
  const { loadProgress, ftue, unlocked, recordRun, PROG_KEY, OLD_PROG_KEYS } = await import('../js/game/progression.js');
  const store = (o = {}) => ({ m: new Map(Object.entries(o)), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, String(v)); } });
  assert.equal(PROG_KEY, 'tyreroll_career_v3');
  for (const throws of [0, 3, 60, 5000]) {
    const old = loadProgress(store({ 'tyreroll.progress.v1': JSON.stringify({ rank: 10, runs: 99 }) }), { throws });
    assert.equal(old.rank, 1, `${throws} old throws and an old Rank 10 save: still Rank 1`);
    assert.equal(old.doneNow.length, 0, '0/3 goals');
    assert.equal(old.equipped, 'roadRadial');
    assert.equal(old.oldAreas, false);
    for (const a of ['area:kenepuru', 'area:kumano', 'area:ghandruk', 'legendary']) assert.ok(!unlocked(old, a), `${a} is not open at Rank 1`);
    assert.ok(unlocked(old, 'shed'), 'the Shed is open at Rank 1');
    assert.equal(old.runs, throws, 'old throws only spare the first-time screen');
    assert.equal(ftue(old), throws === 0);
    if (throws) assert.equal(recordRun(old, { distance: 5 }).starter, 0, 'the starter coins are not paid twice');
  }
  assert.ok(OLD_PROG_KEYS.includes('tyreroll.progress.v1'));
  assert.ok(OLD_PROG_KEYS.every((k) => PROGRESS_KEYS.includes(k)), 'a reset erases the old save too');
  // once there is a career saved, it is what is read
  const saved = loadProgress(store({ [PROG_KEY]: JSON.stringify({ rank: 3, runs: 7, starter: true }) }), { throws: 500 });
  assert.equal(saved.rank, 3); assert.equal(saved.runs, 7);
});

test('rank-up gives the rank its signature tyre free; signature tyres are never sold; reset goes back to Rank 1', async () => {
  const { signatureTyre, resetCareer, isSignature, nextUnlock, nextHeader } = await import('../js/game/progression.js');
  const sigs = [];
  for (let r = 2; r <= 12; r++) { const t = signatureTyre(r); assert.ok(t, `rank ${r} has a tyre`); sigs.push(t.id); }
  assert.equal(new Set(sigs).size, 11, 'a different tyre every rank');
  assert.equal(signatureTyre(2).name, 'Tractor Tyre');
  let p = start();
  assert.equal(nextHeader(p), 'RANK 1 → NEXT: Tractor Tyre (0/3 Goals)');
  assert.equal(nextUnlock(p).rank, 2);
  const tractor = { ...signatureTyre(2), kind: 'tyre' };
  assert.equal(ownsItem(p, tractor), false);
  assert.equal(buyItem(p, tractor, 9999), null, 'not for sale');
  assert.ok(isSignature(tractor));
  const r = recordRun(recordRun(recordRun(p, bigRun).p, bigRun).p, bigRun);
  assert.deepEqual(r.rankUp.award, { id: 'tractorLug', name: 'Tractor Tyre' });
  assert.ok(r.p.owned.includes('tyre:tractorLug'));
  assert.ok(ownsItem(r.p, tractor));
  assert.equal(r.p.equipped, 'roadRadial', 'the award does not swap the tyre on the player');
  const z = resetCareer({ ...r.p, rank: 9, runs: 40 });
  assert.equal(z.rank, 1); assert.equal(z.runs, 40); assert.equal(z.starter, true);
  assert.deepEqual(z.owned, ['tyre:roadRadial']); assert.equal(z.equipped, 'roadRadial'); assert.equal(z.active.length, 3);
  assert.equal(z.doneNow.length, 0);
});

test('lock labels count the goals left; the Rank Road shows ranks 1-12 with what each brings', async () => {
  const { lockLabel, goalsToRank, rankRoad } = await import('../js/game/progression.js');
  const p = start();
  assert.equal(lockLabel(p, 3), 'UNLOCKS AT RANK 3 (6 more goals)');
  const q = { ...p, doneNow: p.active.slice(0, 2) };
  assert.equal(goalsToRank(q, 2), 1);
  assert.equal(lockLabel(q, 2), 'UNLOCKS AT RANK 2 (1 more goal)');
  assert.equal(lockLabel({ ...p, rank: 2, doneNow: p.active.slice(0, 1) }, 3), 'UNLOCKS AT RANK 3 (2 more goals)', 'the spec\'s own example');
  assert.equal(goalsToRank({ ...p, rank: 5 }, 3), 0);
  const road = rankRoad({ ...p, rank: 3 });
  assert.deepEqual(road.map((s) => s.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(road.map((s) => s.state).slice(0, 5), ['done', 'done', 'now', 'next', 'later']);
  const names = road.flatMap((s) => s.features.map((f) => f.name)).join(' | ');
  for (const w of ['Shed', 'Stances', 'ramps', 'Kenepuru', 'Pro PSI Tuning', 'Kumano', 'Ghandruk']) assert.ok(names.includes(w), `${w} is on the road`);
  assert.ok(road.every((s) => s.tyre && s.tyre.name), 'every stop has its tyre');
});

test('one-throw missions show a live counter of the best so far', async () => {
  const { activeMissions } = await import('../js/game/progression.js');
  let p = start();
  const roll = () => activeMissions(p).find((m) => m.id === 'roll100');
  assert.equal(roll().text, 'Roll 100 m in one throw');
  assert.equal(roll().progress, '0/100 m');
  p = recordRun(p, { distance: 63.7 }).p;
  assert.equal(roll().progress, '63/100 m');
  p = recordRun(p, { distance: 20 }).p;
  assert.equal(roll().progress, '63/100 m', 'the best stays');
  assert.equal(activeMissions(p).find((m) => m.id === 'score500').progress, '0/500');
  const back = cleanProgress(JSON.parse(JSON.stringify(p)));
  assert.equal(back.best.roll100, 63.7, 'kept when saved');
  assert.equal(cleanProgress({ ...p, best: { roll100: 'x', score500: -4 } }).best.roll100, undefined);
});

test('?rank, ?runs and ?sandbox are for checks: they change this session only, never what is saved', async () => {
  const { checkParams, freshProgress } = await import('../js/game/progression.js');
  const p = freshProgress();
  const r = checkParams(p, new URLSearchParams('rank=20&runs=4&sandbox=1'));
  assert.equal(r.p.rank, 20); assert.equal(r.p.runs, 4); assert.equal(r.p.sandbox, true);
  assert.equal(r.save, false, 'nothing of this session is saved');
  assert.equal(p.rank, 1, 'the loaded progress is not changed in place');
  const n = checkParams(p, new URLSearchParams('go=aim'));
  assert.equal(n.save, true); assert.equal(n.p, p);
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /function saveProg\(\) \{ if \(progSave\)/, 'main.js saves only when checkParams says so');
});

test('a mission that is done shows its full count, never 0/100 (on the card and on a rank-up result)', async () => {
  const { missionDoneText } = await import('../js/game/progression.js');
  let p = start();
  p = recordRun(p, { distance: 383 }).p;           // roll100 met in one throw: it never had a "best" recorded
  const row = missionCard(p).find((m) => m.id === 'roll100');
  assert.equal(row.done, true);
  assert.equal(row.progress, '100/100 m');
  assert.equal(typeof missionDoneText, 'function');
  assert.equal(missionDoneText('roll100'), '100/100 m');
  assert.equal(missionDoneText('score500'), '500/500');
  assert.equal(missionDoneText('no-such-mission'), '');
});

// (1.35, the owner: the map that teaches you has no fences, so a Rank 1 goal of smashing one can never be done and the
// career never gets past Rank 1. No first-rank goal needs a fence, and a career already holding that goal loses it.)
test('no Rank 1 goal needs a fence: a new career, and one saved with "Smash a fence" in its goals', () => {
  const fresh = fill(freshProgress());
  assert.ok(!fresh.active.some((id) => /fence/.test(id)), `a new career's goals: ${fresh.active.join(', ')}`);
  assert.ok(MISSIONS.filter((m) => m.tier === 1).every((m) => !/fence/i.test(m.id + m.text)), 'no fence goal is drawn at Rank 1');
  const stuck = cleanProgress({ rank: 1, runs: 12, active: ['roll100', 'score500', 'fence1'], doneNow: ['roll100', 'score500'] });
  assert.ok(!stuck.active.includes('fence1'), `a saved Rank 1 career: ${stuck.active.join(', ')}`);
  assert.equal(stuck.active.length, ACTIVE);
  assert.deepEqual(stuck.doneNow, ['roll100', 'score500'], 'the two goals already done stay done');
});

test('a saved Rank 1 "Smash a fence" that was already done keeps counting (review 1.35)', () => {
  const p = cleanProgress({ rank: 1, runs: 5, active: ['roll100', 'fence1', 'score500'], doneNow: ['roll100', 'fence1'] });
  assert.ok(p.active.includes('fence1'), 'a done goal stays');
  assert.deepEqual(p.doneNow.slice().sort(), ['fence1', 'roll100'], 'still 2/3');
});
