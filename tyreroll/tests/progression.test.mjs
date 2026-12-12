// node --test tests/progression.test.mjs — what the game keeps between throws (Release Phase 2: no ranks, no missions,
// nothing locked), the shed's catalogue and the first-run flow. Lug-Nuts buy looks only (wallet.js, cosmetics.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as PROG from '../js/game/progression.js';
import { SHED_TYRES, RIM_PRICES, PROG_KEY, OLD_PROG_KEYS, freshProgress, cleanProgress, loadProgress, saveProgress, checkParams,
  unlocked, ftue, recordThrow, ownsItem, itemLocked, canAffordCosmetic, shedTyre } from '../js/game/progression.js';
import { throwSelection, shedStats, cleanPicks, PRESSURE_PSI, BALANCE } from '../js/game/selection.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec } from '../js/data/tyres.js';
import { COSMETICS, cosmeticById, priceOf } from '../js/data/cosmetics.js';
import { Wallet } from '../js/game/wallet.js';
import { PROGRESS_KEYS } from '../js/game/progressCode.js';
import { hudFor, SHELL } from '../js/ui/shellState.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const walletStore = (d) => { let v = d; return { get: () => v, set: (k, x) => { v = x; } }; };

test('Release Phase 2: no ranks, no missions, no Rank Road, no sandbox left in progression.js', () => {
  for (const gone of ['MISSIONS', 'UNLOCKS', 'RANK_XP', 'RANK_TITLES', 'RANK_NEWS', 'rankRoad', 'nextUnlock', 'nextHeader', 'activeMissions', 'missionCard',
    'setSandboxUnlocked', 'rankFor', 'lockLabel', 'goalsToRank', 'resetCareer', 'buyItem', 'affordable', 'signatureTyre', 'recordRun', 'MAX_RANK'])
    assert.equal(PROG[gone], undefined, `${gone} is gone`);
  const p = freshProgress();
  for (const k of ['rank', 'sandbox', 'active', 'doneNow', 'done', 'owned']) assert.ok(!(k in p), `a fresh save has no ${k}`);
});

test('every tyre family in data/tyres.js is in the Shed, free, with a real rim, and the whitewall preset too', () => {
  assert.equal(TYRES.length, 18);
  for (const f of TYRES) assert.ok(SHED_TYRES.some((t) => t.tyreId === f.id), `${f.id} is in the Shed`);
  for (const id of ['kidsBike', 'mtb', 'tractorFront']) assert.ok(SHED_TYRES.some((t) => t.tyreId === id), id);
  assert.ok(SHED_TYRES.some((t) => t.id === 'whitewall' && t.look), 'the whitewall preset');
  assert.equal(new Set(SHED_TYRES.map((t) => t.id)).size, SHED_TYRES.length, 'ids are unique');
  assert.equal(SHED_TYRES[0].id, 'roadRadial', 'a fresh save starts on the Ute Radial');
  const p = freshProgress();
  for (const t of SHED_TYRES) {
    assert.equal(t.price, 0, `${t.id} is free`);
    assert.ok(!('rank' in t), `${t.id} has no rank`);
    assert.ok(!t.signature, `${t.id} is not a rank award`);
    const fam = TYRES.find((x) => x.id === t.tyreId);
    assert.ok(fam, t.id);
    assert.ok(Number.isInteger(t.sizeIndex ?? 0) && (t.sizeIndex ?? 0) < fam.sizes.length, `${t.id} size`);
    assert.ok(rimsFor(t.tyreId).some((r) => r.id === t.rimId), `${t.id} on ${t.rimId}`);
    assert.ok(Number.isFinite(buildWheelSpec(t.tyreId, t.rimId, t.sizeIndex ?? 0).mass), t.id);
    assert.equal(ownsItem(p, { ...t, kind: 'tyre' }), true, `${t.id} owned on a fresh save`);
    assert.equal(itemLocked(p, { ...t, kind: 'tyre' }), false, `${t.id} not locked on a fresh save`);
  }
  assert.ok(cosmeticById(SHED_TYRES.find((t) => t.id === 'whitewall').look.wall), 'the whitewall look is a real look');
});

test('Release Phase 1 sizes are kept on the Shed tyres', () => {
  const size = (id) => SHED_TYRES.find((t) => t.id === id).sizeIndex;
  assert.deepEqual(['roadRadial', 'tractorLug', 'semiSlick', 'whitewall', 'mudder', 'forklift', 'aircraft', 'earthmover', 'dumpTruck'].map(size), [1, 1, 2, 1, 1, 2, 2, 2, 1]);
  // (1.39: the mudder's and the earthmover's lists changed, so their index moved; the tyre each one is did not)
  const tyre = (id) => { const t = SHED_TYRES.find((x) => x.id === id); return TYRES.find((f) => f.id === t.tyreId).sizes[t.sizeIndex]; };
  assert.deepEqual(['mudder', 'earthmover', 'semiSlick'].map((id) => [tyre(id).code, tyre(id).mass]), [['25x10-12', 8.6], ['29.5R25', 624], ['33x16-15', 17]]);
});

test('every rim, the bare "none" included, is free and owned on a fresh save', () => {
  // (1.39: every rim a tyre can be given; the wooden cart wheel is offered on none, so an old save's 'wood' is dropped)
  assert.deepEqual(Object.keys(RIM_PRICES).sort(), RIMS.filter((r) => r.id !== 'wood').map((r) => r.id).sort(), 'one price for every rim in data/tyres.js');
  assert.ok('none' in RIM_PRICES && !('wood' in RIM_PRICES));
  const p = freshProgress();
  for (const [id, price] of Object.entries(RIM_PRICES)) {
    assert.equal(price, 0, `${id} is free`);
    assert.equal(ownsItem(p, { kind: 'rim', id, price }), true, `${id} owned`);
    assert.equal(itemLocked(p, { kind: 'rim', id, price }), false, `${id} not locked`);
  }
});

test('everything is open from the first boot: every area, the daily, 1v1, Pro Tune, legendary looks', () => {
  for (const p of [freshProgress(), cleanProgress(null), cleanProgress({ rank: 1, runs: 0 }), loadProgress(mem())]) {
    for (const what of ['shed', 'stance', 'ramps', 'tapSpot', '1v1', 'proTune', 'daily', 'legendary', 'area:awhitu', 'area:kenepuru', 'area:kumano', 'area:ghandruk', 'anything'])
      assert.equal(unlocked(p, what), true, what);
  }
  for (const c of COSMETICS.filter((x) => x.tier === 'legendary')) assert.equal(itemLocked(freshProgress(), { kind: 'look', ...c }), false, c.id);
});

test('looks still cost Lug-Nuts: the Shed dot shows only when an unowned look is affordable', () => {
  const cheapest = Math.min(...COSMETICS.filter((c) => priceOf(c) > 0).map(priceOf));
  assert.ok(cheapest > 0);
  const poor = new Wallet(walletStore({ credits: cheapest - 1, own: [] }));
  assert.equal(canAffordCosmetic(poor), false);
  const rich = new Wallet(walletStore({ credits: cheapest, own: [] }));
  assert.equal(canAffordCosmetic(rich), true);
  const legend = COSMETICS.find((c) => c.tier === 'legendary');
  assert.equal(rich.buy(legend.id), false, 'a legendary look is not free');
  const rich2 = new Wallet(walletStore({ credits: priceOf(legend), own: [] }));
  assert.equal(rich2.buy(legend.id), true, 'and is for sale from boot');
  const all = new Wallet(walletStore({ credits: 1e6, own: COSMETICS.filter((c) => c.price > 0).map((c) => c.id) }));
  assert.equal(canAffordCosmetic(all), false, 'everything owned: nothing to buy');
  assert.equal(canAffordCosmetic(null), false);
});

test('recordThrow keeps throws, bests, the best at each spot and medals, with no missions or news', () => {
  let p = freshProgress();
  assert.equal(ftue(p), true);
  let r = recordThrow(p, { total: 1200, distance: 180.5, kmh: 42, siteId: 'trig', medal: 'bronze' });
  assert.deepEqual(r.news, []);
  assert.equal(r.medal, 'bronze');
  p = r.p;
  assert.equal(p.throws, 1); assert.equal(ftue(p), false);
  assert.deepEqual([p.bestScore, p.bestDist, p.bestSpeed], [1200, 180.5, 42]);
  assert.deepEqual(p.bestBySpot, { trig: 1200 });
  assert.deepEqual(p.medals, { bronze: 1, silver: 0, gold: 0 });
  r = recordThrow(p, { total: 500, distance: 300, kmh: 10, siteId: 'trig', medal: 'platinum' });
  p = r.p;
  assert.equal(r.medal, null, 'an unknown medal is not counted');
  assert.deepEqual([p.throws, p.bestScore, p.bestDist, p.bestSpeed, p.bestBySpot.trig], [2, 1200, 300, 42, 1200]);
  p = recordThrow(p, { total: NaN, distance: -5, kmh: Infinity, siteId: 7 }).p;
  assert.deepEqual([p.throws, p.bestScore, p.bestDist, p.bestSpeed], [3, 1200, 300, 42], 'bad numbers are ignored');
  assert.equal(recordThrow(freshProgress(), null).p.throws, 1);
  const f = freshProgress(); recordThrow(f, { total: 9 }); assert.equal(f.throws, 0, 'the old state is not changed');
});

test('stored and read back, cleaned; old career saves load without their ranks; part of the progress code', () => {
  const s = mem();
  const r = recordThrow(freshProgress(), { total: 900, distance: 50, kmh: 30, siteId: 'trig', medal: 'gold' });
  r.p.equipped = 'dumpTruck'; r.p.rims.dumpTruck = 'tractorSteel';
  saveProgress(s, r.p);
  const back = loadProgress(s);
  assert.deepEqual(back, r.p);
  s.setItem(PROG_KEY, '{nonsense');
  assert.deepEqual(loadProgress(s), freshProgress());
  // an old Rank 6 career with missions: its tyre and rims and throw count carry over, the rest is dropped
  s.setItem(PROG_KEY, JSON.stringify({ v: 1, rank: 6, runs: 40, sandbox: true, active: ['roll100'], owned: ['tyre:roadRadial'], equipped: 'mudder', rims: { mudder: 'alloy', x: 5 } }));
  const old = loadProgress(s);
  assert.equal(old.equipped, 'mudder'); assert.deepEqual(old.rims, { mudder: 'alloy' }); assert.equal(old.throws, 40);
  assert.ok(!('rank' in old) && !('active' in old) && !('sandbox' in old));
  for (const junk of [5, 'x', [], { equipped: 'nope', bestBySpot: { a: 'x', b: -1, c: 50 }, medals: { gold: -2, silver: 'x', bronze: 3.4 } }]) {
    const p = cleanProgress(junk);
    assert.equal(p.equipped, 'roadRadial');
    assert.ok(Number.isInteger(p.medals.gold) && p.medals.gold >= 0);
    if (junk && junk.bestBySpot) { assert.deepEqual(p.bestBySpot, { c: 50 }); assert.deepEqual(p.medals, { bronze: 3, silver: 0, gold: 0 }); }
  }
  // a phone that threw before progression was saved skips the first-time prompt
  assert.equal(loadProgress(mem(), { throws: 12 }).throws, 12);
  assert.equal(PROG_KEY, 'tyreroll_career_v3');
  assert.ok(PROGRESS_KEYS.includes(PROG_KEY), 'progressCode.js carries it');
  assert.ok(OLD_PROG_KEYS.every((k) => PROGRESS_KEYS.includes(k)), 'a reset erases the old save too');
});

test('?runs is for checks: it changes this session only, never what is saved; ?rank and ?sandbox do nothing now', async () => {
  const p = freshProgress();
  const r = checkParams(p, new URLSearchParams('runs=4'));
  assert.equal(r.p.throws, 4); assert.equal(r.save, false);
  assert.equal(p.throws, 0, 'the loaded progress is not changed in place');
  const n = checkParams(p, new URLSearchParams('rank=20&sandbox=1'));
  assert.equal(n.save, true); assert.equal(n.p, p);
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /function saveProg\(\) \{ if \(progSave\)/, 'main.js saves only when checkParams says so');
});

test('first-time flow: the finger prompt shows, and every button stays', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, coldBoot: true });
  assert.deepEqual([h.rank, h.gear, h.menu, h.shed, h.stance, h.map, h.rampButton], [true, true, true, true, true, true, true]);
  assert.equal(h.finger, true, 'and the finger prompt');
  assert.equal(h.nextCard, false, 'no mission card');
});

test('the throw selection: the equipped tyre, its rim, the spot, and Pro Tune only once it is open', () => {
  const picks = cleanPicks({ siteId: 'trig', pressure: 0, balance: 4, ramps: true });
  // (1.35: Air and Weights are in the Shed from Rank 1)
  const hi = throwSelection(cleanProgress({ rank: 1, equipped: 'roadRadial' }), picks, 'x');
  assert.deepEqual([hi.tyreId, hi.rimId, hi.siteId, hi.ramps], ['car', 'alloy', 'trig', true]);
  // (Release Phase 3: an old save's dial stops are read into the Air slider and the Lead chips)
  assert.equal(hi.psi, PRESSURE_PSI[0]);
  assert.deepEqual(hi.weights, { kind: BALANCE[4].kind, amount: 0.5 }, 'Wild wobble: wobbly, the nearest amount (0.35 -> Ridiculous)');
  const ww = throwSelection(cleanProgress({ rank: 5, sandbox: true, equipped: 'whitewall', owned: ['tyre:whitewall'] }), cleanPicks({}), 'x', { tread: 'tread.stock' });
  assert.equal(ww.look.wall, 'wall.whitewall');
  assert.equal(ww.siteId, 'x', 'no saved spot: the one handed in');
  // (Release Phase 1: picks also carry the sizes picked in the shed, per shed tyre; none here)
  assert.deepEqual(cleanPicks({ pressure: 99, balance: -4, siteId: 7 }), { v: 2, siteId: null, ramps: false, psi: PRESSURE_PSI[4], weightKind: 'none', weightAmount: 0.2, sizes: {} });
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

test('Lug-Nuts reward medals and the daily on top of the throw pay; the old amounts are unchanged', async () => {
  const { creditsFor } = await import('../js/game/wallet.js');
  assert.deepEqual([creditsFor(300), creditsFor(1250, { personalBest: true }), creditsFor(3000), creditsFor(1e9), creditsFor(0, { personalBest: true })], [1, 6, 10, 20, 0]);
  assert.equal(creditsFor(1250, { won: true }), 6);
  assert.equal(creditsFor(300, { medal: 'bronze' }), 1 + 4);
  assert.equal(creditsFor(300, { medal: 'silver' }), 1 + 8);
  assert.equal(creditsFor(300, { medal: 'gold' }), 1 + 15);
  assert.equal(creditsFor(300, { daily: true }), 1 + 10);
  assert.equal(creditsFor(1250, { personalBest: true, medal: 'gold', daily: true }), 6 + 15 + 10);
  assert.equal(creditsFor(300, { medal: 'platinum' }), 1, 'an unknown medal pays nothing extra');
  assert.equal(creditsFor(0, { medal: 'gold', daily: true }), 0, 'no score, no bonus');
  assert.equal(creditsFor(NaN, { medal: 'gold' }), 0);
});

test('Phase 3: the Air slider (psi 0.33..1.6) and the Lead chips (weightKind, weightAmount) are kept, range-checked, migrated and thrown', async () => {
  const { cleanPicks: clean, throwSelection: sel, savePicks, loadPicks, PICKS_KEY } = await import('../js/game/selection.js');
  const { makeCode, readCode, applyCode } = await import('../js/game/progressCode.js');
  const prog = cleanProgress({ equipped: 'tractorLug' });
  for (const [psi, want] of [[0.33, 0.33], [0.5, 0.5], [1, 1], [1.37, 1.37], [1.6, 1.6], [9, 1.6], [0.01, 0.33], [NaN, 1], ['1.2', 1], [undefined, 1]]) {
    const p = clean({ psi });
    assert.equal(p.psi, want, `psi ${psi}`);
    assert.equal(sel(prog, p, 'x').psi, want);
  }
  for (const [k, a, want] of [['balanced', 0.05, { kind: 'balanced', amount: 0.05 }], ['lopsided', 0.2, { kind: 'lopsided', amount: 0.2 }], ['wobble', 0.5, { kind: 'wobble', amount: 0.5 }],
    ['wobble', 0.3, { kind: 'wobble', amount: 0.2 }], ['bogus', 0.5, undefined], ['none', 0.5, undefined]]) {
    assert.deepEqual(sel(prog, clean({ weightKind: k, weightAmount: a }), 'x').weights, want, `${k} ${a}`);
  }
  // an old save (the 1.35 dials) is read once into the new fields; a new save keeps them
  const old = clean({ pressure: 3, balance: 3 });
  assert.deepEqual([old.psi, old.weightKind, old.weightAmount], [1.25, 'lopsided', 0.2]);
  assert.ok(!('pressure' in old) && !('balance' in old));
  assert.equal(clean({ psi: 0.7, pressure: 4 }).psi, 0.7, 'the slider wins over an old dial');
  // round trips: storage, and a progress code to another phone
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const a = mem(), b = mem();
  const picks = clean({ siteId: 'trig', psi: 1.42, weightKind: 'wobble', weightAmount: 0.05, sizes: { tractorLug: 3, dumpTruck: 2 } });
  savePicks(a, picks);
  assert.deepEqual(loadPicks(a), picks);
  applyCode(b, readCode(makeCode(a)).data);
  assert.deepEqual(loadPicks(b), picks);
  const t = sel(prog, loadPicks(b), 'x');
  assert.deepEqual([t.psi, t.weights, t.sizeIndex], [1.42, { kind: 'wobble', amount: 0.05 }, 3]);
  assert.ok(JSON.parse(a.getItem(PICKS_KEY)).psi === 1.42);
});

test('Phase 3: the Shed bench catalogue: every Shed tyre filed under a kind, the 7-bar sheet from a real spec', async () => {
  const { shedCategories, shedTyresIn, telemetry, hillOMeter, rimChoicesFor, sizesOf } = await import('../js/game/shedBench.js');
  const filed = shedCategories().flatMap((c) => shedTyresIn(c.id).map((t) => t.id));
  assert.deepEqual([...filed].sort(), SHED_TYRES.map((t) => t.id).sort());
  assert.deepEqual(shedTyresIn('car').map((t) => t.name).filter((n) => /Ute Radial|Whitewall/.test(n)), ['Ute Radial', 'Whitewall Cruiser']);
  for (const t of SHED_TYRES) {
    assert.ok(sizesOf(t).length >= 2, t.id);
    assert.ok(rimChoicesFor(t).length >= 1, t.id);
    const rows = telemetry(buildWheelSpec(t.tyreId, t.rimId, t.sizeIndex || 0));
    assert.equal(rows.length, 7);
    for (const r of rows) assert.ok(r.f >= 0 && r.f <= 1 && typeof r.value === 'string', `${t.id} ${r.id}`);
  }
  const bike = hillOMeter(buildWheelSpec('kidsBike', 'bikeSpoked', 0)), dump = hillOMeter(buildWheelSpec('dumpTruck', 'tractorSteel', 2));
  assert.ok(dump.heft > bike.heft && dump.roll > bike.roll);
  assert.match(telemetry(buildWheelSpec('dumpTruck', 'tractorSteel', 2))[5].value, / t$/, 'a dump truck tyre weighs tonnes');
  assert.equal(telemetry(buildWheelSpec('forklift', 'steel', 0))[6].value, 'Solid');
  assert.equal(telemetry(null)[0].value, '—');
});

// Review of Release Phase 3 (2026-12-11): three things the first build got wrong.
test('Shed review: the Air slider never rebuilds the wheel; a wooden rim is not called "No rim"; the snap to 1 is inclusive', async () => {
  const B = await import('../js/game/shedBench.js');
  const { cleanPicks } = await import('../js/game/selection.js');
  const { freshProgress } = await import('../js/game/progression.js');
  const specFor = (sel) => {
    const fam = buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex, {});
    return buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex, { pressureKPa: fam.ratedPressureKPa ? fam.ratedPressureKPa * sel.psi : undefined, weights: sel.weights });
  };
  const ctx = { prog: freshProgress(), picks: cleanPicks({}), view: null, wallet: null, specFor, mp: null };
  ctx.view = B.freshShedView(ctx.prog, 'air');
  // 1. one drag of the slider, end to end: the wheel on the axle (the key that rebuilds it) never changes
  const keys = new Set();
  for (let p = 33; p <= 160; p += 3) { assert.ok(B.shedApply(ctx, 'psi', p / 100)); keys.add(B.benchKey(B.shedModel(ctx).spec, null)); }
  assert.equal(keys.size, 1, `the slider rebuilt the wheel ${keys.size} times`);
  // ... while another size, rim, look or lead does
  const k0 = B.benchKey(specFor({ tyreId: 'car', rimId: 'alloy', sizeIndex: 0, psi: 1 }), null);
  assert.notEqual(B.benchKey(specFor({ tyreId: 'car', rimId: 'alloy', sizeIndex: 1, psi: 1 }), null), k0);
  assert.notEqual(B.benchKey(specFor({ tyreId: 'car', rimId: 'steel', sizeIndex: 0, psi: 1 }), null), k0);
  assert.notEqual(B.benchKey(specFor({ tyreId: 'car', rimId: 'alloy', sizeIndex: 0, psi: 1, weights: { kind: 'wobble', amount: 0.5 } }), null), k0);
  assert.notEqual(B.benchKey(specFor({ tyreId: 'car', rimId: 'alloy', sizeIndex: 0, psi: 1 }), { tread: 'x' }), k0);
  // 2. (1.39) the wooden cart wheel is offered on nothing: an old save with the barrow on it gets the barrow's own
  // steel rim back, with its air; and a solid tyre's Air is locked as Solid, never "No rim"
  const barrow = SHED_TYRES.find((t) => t.tyreId === 'wheelbarrow');
  assert.ok(barrow, 'the wheelbarrow is a Shed tyre');
  ctx.prog = { ...ctx.prog, equipped: barrow.id, rims: { ...(ctx.prog.rims || {}), [barrow.id]: 'wood' } };
  const m = B.shedModel(ctx);
  assert.equal(m.spec.rimId, 'steel', 'the old wooden wheel is the barrow\'s steel rim again');
  assert.equal(m.psi.on, true);
  ctx.prog = { ...ctx.prog, equipped: 'forklift' };
  assert.equal(B.shedModel(ctx).offReason, 'Solid');
  // 3. 0.96 and 1.04 are within 0.04 of the usual pressure: they snap
  ctx.prog = freshProgress();
  for (const v of [0.96, 1.04]) { B.shedApply(ctx, 'psi', v); assert.equal(ctx.picks.psi, 1, `${v} did not snap`); }
  B.shedApply(ctx, 'psi', 1.06); assert.equal(ctx.picks.psi, 1.06);
});
