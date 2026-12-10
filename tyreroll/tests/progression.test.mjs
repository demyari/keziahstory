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
  const r = recordRun(p, bigRun);
  assert.deepEqual(r.done.map((d) => d.id).sort(), first.slice().sort());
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

test('the unlock table: Shed and stances at 2, ramps and tap-spot at 3, Kenepuru and 1v1 at 4, Pro Tune at 5, Kumano at 7, Ghandruk and legendary at 10', () => {
  const at = (rank, what) => unlocked(cleanProgress({ rank }), what);
  for (const [what, rank] of [['shed', 2], ['stance', 2], ['ramps', 3], ['tapSpot', 3], ['area:kenepuru', 4], ['1v1', 4], ['proTune', 5], ['area:kumano', 7], ['area:ghandruk', 10], ['legendary', 10]]) {
    assert.equal(rankFor(what), rank, what);
    assert.equal(at(rank - 1, what), false, `${what} locked at ${rank - 1}`);
    assert.equal(at(rank, what), true, `${what} open at ${rank}`);
  }
  assert.equal(at(1, 'flick'), true); assert.equal(at(1, 'skyAim'), true); assert.equal(at(1, 'area:awhitu'), true);
  assert.equal(UNLOCKS.shed, 2);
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

test('first-time flow: no buttons at all until the first run is over', () => {
  const p = start();
  assert.equal(ftue(p), true);
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.deepEqual([h.rank, h.gear, h.shed, h.stance, h.map, h.rampButton], [false, false, false, false, false, false]);
  assert.equal(h.finger, true, 'only the finger prompt');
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
  const lo = throwSelection(cleanProgress({ rank: 4, equipped: 'roadRadial' }), picks, 'x');
  assert.deepEqual([lo.tyreId, lo.rimId, lo.siteId, lo.ramps, lo.psi, lo.weights], ['car', 'alloy', 'trig', true, 1, undefined], 'before rank 5: stock air, no lead');
  const hi = throwSelection(cleanProgress({ rank: 5, equipped: 'roadRadial' }), picks, 'x');
  assert.equal(hi.psi, PRESSURE_PSI[0]);
  assert.deepEqual(hi.weights, { ...BALANCE[4] });
  const ww = throwSelection(cleanProgress({ rank: 5, sandbox: true, equipped: 'whitewall', owned: ['tyre:whitewall'] }), cleanPicks({}), 'x', { tread: 'tread.stock' });
  assert.equal(ww.look.wall, 'wall.whitewall');
  assert.equal(ww.siteId, 'x', 'no saved spot: the one handed in');
  assert.deepEqual(cleanPicks({ pressure: 99, balance: -4, siteId: 7 }), { siteId: null, ramps: false, pressure: 4, balance: 0 });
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

// (review 1.31: an update must not turn a player who has been rolling for weeks into a first-timer)
test('a player from before missions keeps going: their throws count as runs, the places they had stay open', async () => {
  const { loadProgress, ftue, unlocked, recordRun, PROG_KEY } = await import('../js/game/progression.js');
  const store = (o = {}) => ({ m: new Map(Object.entries(o)), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, String(v)); } });
  const old = loadProgress(store(), { throws: 60 });
  assert.equal(old.runs, 60);
  assert.equal(ftue(old), false, 'no first-time screen');
  assert.equal(old.starter, true, 'the starter coins are not paid twice');
  for (const a of ['area:kenepuru', 'area:kumano', 'area:ghandruk', 'shed']) assert.ok(unlocked(old, a), `${a} stays open`);
  assert.equal(recordRun(old, { distance: 50, score: 10 }).starter, 0);
  const few = loadProgress(store(), { throws: 3 });
  assert.ok(few.rank >= 2 && unlocked(few, 'shed') && !ftue(few), 'a few throws: past the first run, the Shed open');
  assert.ok(unlocked(few, 'area:ghandruk'), 'and every place they could already go to');
  assert.ok(!unlocked(few, 'legendary'), 'but not the rewards of a rank they have not reached');
  assert.equal(cleanProgress(JSON.parse(JSON.stringify(few))).oldAreas, true, 'kept when saved and loaded');
  const fresh = loadProgress(store(), { throws: 0 });
  assert.equal(fresh.runs, 0); assert.equal(fresh.rank, 1);
  // once there is saved progress, the old count no longer matters
  const saved = loadProgress(store({ [PROG_KEY]: JSON.stringify({ rank: 3, runs: 7, starter: true }) }), { throws: 500 });
  assert.equal(saved.rank, 3); assert.equal(saved.runs, 7);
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
