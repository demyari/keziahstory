// 1.39 playtest: a tyre only takes the rims its kind of vehicle really runs (no wooden cart wheel on a tractor, no car
// chrome on a truck or a motorbike), and there is no Tread look to buy (the tread is the tyre's own).
// Run: node --test tests/fitment.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYRES, RIMS, rimsFor, rimFits, buildWheelSpec } from '../js/data/tyres.js';
import { SLOTS, SLOT_IDS, COSMETICS, cleanLook, applyLook } from '../js/data/cosmetics.js';
import { SHED_TYRES, RIM_PRICES, cleanProgress, freshProgress } from '../js/game/progression.js';
import { throwSelection, cleanPicks } from '../js/game/selection.js';
import { Wallet } from '../js/game/wallet.js';

const ids = (t) => rimsFor(t).map((r) => r.id);
const fam = (f) => TYRES.filter((t) => t.family === f).map((t) => t.id);

test('every kind of vehicle gets only its own rims, the usual one first', () => {
  const want = {
    bike: ['bikeSpoked', 'bikeAlloy'],
    moto: ['motoWire', 'motoCast'],
    car: ['steel', 'alloy', 'chrome'],
    atv: ['steel', 'alloy'],
    small: ['steel'],
    truck: ['truckSteel', 'truckAlloy'],
    ag: ['tractorSteel', 'otrHeavy'],
    otr: ['tractorSteel', 'otrHeavy'],
    aircraft: ['aircraftAlloy'],
  };
  const seen = new Set();
  for (const t of TYRES) {
    assert.ok(want[t.family], `${t.id}: family ${t.family} has a rule`);
    assert.deepEqual([...ids(t.id)].sort(), [...want[t.family]].sort(), `${t.id} (${t.family})`);
    assert.equal(ids(t.id)[0], t.preferredRim, `${t.id}: its usual rim first`);
    seen.add(t.family);
  }
  assert.deepEqual([...seen].sort(), Object.keys(want).sort());
  assert.equal(TYRES.find((t) => t.id === 'atv').family, 'atv');
  for (const t of ['wheelbarrow', 'forklift']) assert.deepEqual(ids(t), ['steel'], t);
  assert.ok(!fam('moto').some((t) => ids(t).includes('chrome')), 'no car chrome on a motorbike');
  assert.ok(!ids('truck').includes('chrome'), 'no car chrome on a truck');
  for (const t of TYRES) assert.ok(!ids(t.id).includes('wood'), `${t.id}: no wooden cart wheel`);
  // the new rims are real ones
  const R = Object.fromEntries(RIMS.map((r) => [r.id, r]));
  assert.equal(R.bikeAlloy.name, 'Aero alloy bike wheel'); assert.equal(R.bikeAlloy.spokeCount, 5);
  assert.equal(R.truckAlloy.ref.mass, 22); assert.ok(R.truckAlloy.ref.mass < R.truckSteel.ref.mass, 'forged alloy is lighter than steel');
  assert.equal(R.otrHeavy.ref.mass, 128);
  for (const id of ['bikeAlloy', 'truckAlloy', 'otrHeavy']) assert.equal(RIM_PRICES[id], 0, `${id} is free`);
  // every rim offered builds, and is what is built
  for (const t of TYRES) for (const r of ids(t.id)) assert.equal(buildWheelSpec(t.id, r, 0).rimId, r, `${t.id} on ${r}`);
});

test('No rim on a tyre with air, never on a solid one; an old wooden or wrong rim falls back to the tyre\'s own', () => {
  for (const t of TYRES) assert.equal(rimFits(t.id, 'none'), !t.solid, t.id);
  assert.equal(rimFits('forklift', 'tractorSteel'), false);
  assert.equal(rimFits('tractorRear', 'wood'), false);
  assert.equal(buildWheelSpec('tractorRear', 'wood', 0).rimId, 'tractorSteel');
  assert.equal(buildWheelSpec('atv', 'wood', 1).rimId, 'steel');
  // an old save: the barrow on the wooden wheel, the truck on chrome
  const prog = cleanProgress({ ...freshProgress(), equipped: 'barrow', rims: { barrow: 'wood', truckTyre: 'chrome' } });
  assert.equal(prog.rims.barrow, undefined, 'the wooden wheel is dropped on load');
  const sel = throwSelection({ ...freshProgress(), equipped: 'truckTyre', rims: { truckTyre: 'chrome' } }, cleanPicks({}), 'trig');
  assert.equal(sel.rimId, 'truckSteel', 'a rim that no longer fits is not thrown');
  const ok = throwSelection({ ...freshProgress(), equipped: 'truckTyre', rims: { truckTyre: 'truckAlloy' } }, cleanPicks({}), 'trig');
  assert.equal(ok.rimId, 'truckAlloy');
  assert.equal(throwSelection({ ...freshProgress(), equipped: 'roadRadial', rims: { roadRadial: 'none' } }, cleanPicks({}), 'trig').rimId, 'none');
});

test('there is no Tread look: the slot is gone, the Whitewall is just its whitewalls, and an old save\'s tread is ignored', () => {
  assert.ok(!SLOT_IDS.includes('pattern'));
  assert.deepEqual(SLOTS.map((s) => s.name), ['Rubber', 'Sidewall', 'Words', 'Rim paint', 'Fire', 'Smoke', 'Trail', 'Landing']);
  assert.ok(!COSMETICS.some((c) => c.slot === 'pattern' || c.id.startsWith('pattern.')));
  assert.deepEqual(SHED_TYRES.find((t) => t.id === 'whitewall').look, { wall: 'wall.whitewall' });
  assert.equal(cleanLook({ pattern: 'pattern.slick' }).pattern, undefined);
  assert.equal(applyLook({ tyreColor: 1 }, { pattern: 'pattern.slick' }).treadArt, undefined, 'no tread picture from an old look');
  const saved = { credits: 900, own: ['pattern.slick', 'tread.red'], wear: { pattern: 'pattern.slick', tread: 'tread.red' } };
  const w = new Wallet({ get: () => saved, set: () => {} });
  assert.equal(w.owns('pattern.slick'), false);
  assert.equal(w.look.pattern, undefined);
  assert.equal(w.look.tread, 'tread.red', 'the rest of the old look is kept');
  const n = COSMETICS.filter((c) => c.price > 0).length;
  assert.ok(n >= 100 && n <= 150, `${n} looks for sale`);
});

test('review 1.39: a size picked before 1.39 stays the same tyre (by its code, else the nearest weight), so a heavy throw stays heavy', async () => {
  const { cleanPicks, shedSizeIndex } = await import('../js/game/selection.js');
  const { SHED_TYRES } = await import('../js/game/progression.js');
  const { TYRES } = await import('../js/data/tyres.js');
  const sizeOf = (shedId, picks) => { const t = SHED_TYRES.find((x) => x.tyreId === shedId || x.id === shedId); return TYRES.find((f) => f.id === t.tyreId).sizes[shedSizeIndex(t, picks)]; };
  const shedOf = (tyreId) => SHED_TYRES.find((x) => x.tyreId === tyreId).id;
  const old = (tyreId, i) => cleanPicks({ sizes: { [shedOf(tyreId)]: i } });       // (a 1.38 save: no version)
  assert.equal(sizeOf('earthmover', old('earthmover', 1)).code, '29.5R25', 'the 624 kg loader tyre is still the 624 kg loader tyre');
  assert.equal(sizeOf('earthmover', old('earthmover', 1)).mass, 624);
  assert.equal(sizeOf('earthmover', old('earthmover', 0)).code, '23.5R25');
  assert.equal(sizeOf('earthmover', old('earthmover', 2)).code, '29.5R25', 'the haul-truck size is gone: the heaviest left');
  assert.equal(sizeOf('tractorFront', old('tractorFront', 0)).code, '7.50-16');
  assert.equal(sizeOf('atv', old('atv', 3)).code, '25x10-12');
  // a 1.39 save keeps its index as it is, and saving again does not move it twice
  const now = cleanPicks({ v: 2, sizes: { [shedOf('earthmover')]: 1 } });
  assert.equal(sizeOf('earthmover', now).code, '23.5R25');
  const again = cleanPicks(JSON.parse(JSON.stringify(old('earthmover', 1))));
  assert.equal(sizeOf('earthmover', again).code, '29.5R25');
});

test('review 1.39: Tread looks bought before 1.39 are paid back in Lug-Nuts, once', async () => {
  const { Wallet } = await import('../js/game/wallet.js');
  let file = { credits: 100, own: ['pattern.whitewall', 'pattern.slick', 'tread.hotpink'], wear: { pattern: 'pattern.slick' } };
  const store = { get: () => file, set: (k, v) => { file = JSON.parse(JSON.stringify(v)); } };
  const w = new Wallet(store);
  assert.equal(w.credits, 100 + 2000 + 1000, 'the epic whitewall and the rare slick, at what they cost');
  assert.ok(w.owns('tread.hotpink'));
  assert.ok(!file.own.some((id) => id.startsWith('pattern.')), 'gone from the save');
  const again = new Wallet(store);
  assert.equal(again.credits, 3100, 'paid back only once');
});
