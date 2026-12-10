// Cosmetics bought with credits (they replaced the boosts in 1.17): the catalogue, the wallet, what a look does to a
// wheel's picture (and nothing to its physics), and how the other phone gets to see it.
// Run: node --test tests/cosmetics.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildWheelSpec } from '../js/data/tyres.js';
import { Session, PROTOCOL, cleanSel } from '../js/net/session.js';
import { COSMETICS, SLOTS, SLOT_IDS, STOCK, TIERS, cosmeticById, itemsFor, cleanLook, lookDiff, applyLook,
  fireColours, fireLamp, smokeColour, trailColour, trailOf, puffColours, lookItems } from '../js/data/cosmetics.js';
import { Wallet, START_CREDITS, creditsFor, OLD_BOOST_PRICES } from '../js/game/wallet.js';

const memStore = (init) => { const m = new Map(init !== undefined ? [['tyreroll.wallet.v1', init]] : []); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, JSON.parse(JSON.stringify(v))), m }; };
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
/** The code without its comments (the comments may tell the history). */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('100 to 150 things to buy, each with a unique id, a name, a slot and a tier price; one free stock item a slot', () => {
  const forSale = COSMETICS.filter((c) => c.price > 0);
  assert.ok(forSale.length >= 100 && forSale.length <= 150, `${forSale.length} for sale`);
  assert.equal(new Set(COSMETICS.map((c) => c.id)).size, COSMETICS.length);
  for (const c of COSMETICS) {
    assert.ok(SLOT_IDS.includes(c.slot), c.id);
    assert.ok(c.name && c.name.length <= 18, `${c.id}: a short name (${c.name})`);
    assert.ok(c.id.length <= 24 && /^[a-z]+\.[a-z]+$/.test(c.id), `${c.id}: a plain id (it travels to the other phone)`);
    if (c.price) assert.equal(c.price, TIERS[c.tier].price, c.id);
  }
  for (const s of SLOTS) {
    assert.equal(itemsFor(s.id).filter((c) => c.price === 0).length, 1, `${s.id}: one stock item`);
    assert.equal(cosmeticById(STOCK[s.id]).slot, s.id);
    assert.ok(itemsFor(s.id).length >= 8, `${s.id}: plenty to choose from`);
  }
});

test('they are dear: a plain colour is twenty-odd good throws, the best ones hundreds', () => {
  const perThrow = creditsFor(3000);                               // a good throw: the most a throw pays without bonuses
  const cheapest = Math.min(...COSMETICS.filter((c) => c.price).map((c) => c.price));
  const dearest = Math.max(...COSMETICS.map((c) => c.price));
  assert.ok(cheapest / perThrow >= 10, `cheapest is ${cheapest / perThrow} good throws`);
  assert.ok(dearest / perThrow >= 200, `dearest is ${dearest / perThrow} good throws`);
  assert.ok(COSMETICS.filter((c) => c.tier === 'legendary').length >= 4);
});

test('credits for a throw are as before', () => {
  assert.equal(creditsFor(0), 0);
  assert.equal(creditsFor(300), 1);
  assert.equal(creditsFor(1250, { personalBest: true }), 6);
  assert.equal(creditsFor(1250, { won: true }), 6);
  assert.equal(creditsFor(1e9), 20);
  assert.equal(creditsFor(NaN), 0);
  assert.equal(creditsFor(0, { personalBest: true }), 0);
});

test('wallet: buys, wears, remembers, cannot go into debt, and survives rubbish in storage', () => {
  const store = memStore();
  const w = new Wallet(store);
  assert.equal(w.credits, START_CREDITS);
  assert.deepEqual(w.look, { ...STOCK });
  let changes = 0; w.onChange = () => changes++;
  assert.ok(!w.buy('rim.gold'), 'too dear');
  assert.equal(w.credits, START_CREDITS);
  w.earn(1000);
  assert.ok(w.buy('rim.gold') === false && w.credits === START_CREDITS + 1000, 'still too dear (2000)');
  assert.ok(w.buy('rim.red'));
  assert.equal(w.credits, START_CREDITS + 1000 - 200);
  assert.ok(w.owns('rim.red'));
  assert.equal(w.wearing('rim'), 'rim.red', 'bought things go straight on');
  assert.ok(!w.buy('rim.red'), 'not twice');
  assert.ok(w.wear(STOCK.rim) && w.wearing('rim') === STOCK.rim, 'stock is always yours');
  assert.ok(!w.wear('fire.rainbow'), 'not owned');
  assert.ok(!w.wear('nope') && !w.buy('nope') && !w.buy(STOCK.fire), 'unknown, or free');
  assert.ok(w.wear('rim.red'));
  assert.ok(changes >= 3);
  // a new wallet over the same storage has the same things on
  const w2 = new Wallet(store);
  assert.equal(w2.credits, w.credits);
  assert.ok(w2.owns('rim.red'));
  assert.equal(w2.wearing('rim'), 'rim.red');
  // rubbish
  for (const bad of ['x', 7, null, { credits: -5, own: ['fire.rainbow', 42, 'constructor', '__proto__'], wear: { fire: 'fire.rainbow', rim: 'tread.red', tread: {} } }, { credits: 'many', own: 'all' }, { credits: 1e300 }]) {
    const w3 = new Wallet(memStore(bad));
    assert.ok(Number.isInteger(w3.credits) && w3.credits >= 0 && w3.credits <= 1e7, JSON.stringify(bad));
    for (const s of SLOT_IDS) assert.ok(w3.owns(w3.wearing(s)) && cosmeticById(w3.wearing(s)).slot === s);
  }
  const w5 = new Wallet(memStore({ credits: 9, own: ['fire.rainbow'], wear: { fire: 'fire.rainbow' } }));
  assert.equal(w5.wearing('fire'), 'fire.rainbow', 'a saved purchase is honoured');
  // storage that throws: still works for the session
  const w4 = new Wallet({ get() { throw new Error('no'); }, set() { throw new Error('full'); } });
  assert.equal(w4.credits, START_CREDITS);
  w4.earn(500); assert.ok(w4.buy('tread.red'));
});

test('boosts still in hand from before are paid back once, at what they cost', () => {
  const store = memStore({ credits: 10, inv: { rocket: 2, hop: 1, shove: 'lots', spring: -3, feather: 1e9 } });
  const w = new Wallet(store);
  assert.equal(w.refunded, 2 * OLD_BOOST_PRICES.rocket + OLD_BOOST_PRICES.hop + 99 * OLD_BOOST_PRICES.feather);
  assert.equal(w.credits, 10 + w.refunded);
  const again = new Wallet(store);
  assert.equal(again.refunded, 0, 'only once');
  assert.equal(again.credits, w.credits);
});

test('a look changes the picture of a wheel and nothing that makes it roll', () => {
  const spec = buildWheelSpec('car', 'alloy', 1);
  const look = { tread: 'tread.red', wall: 'wall.whitewall', words: 'words.sendit', rim: 'rim.gold', fire: 'fire.blue' };
  const v = applyLook(spec.visual, look);
  assert.equal(v.tyreColor, cosmeticById('tread.red').hex);
  assert.equal(v.sidewallColor, cosmeticById('wall.whitewall').hex);
  assert.equal(v.sidewallStyle, 'whitewall');
  assert.equal(v.brand, 'SEND IT');
  assert.equal(v.rimPaint, cosmeticById('rim.gold').hex);
  assert.notEqual(spec.visual.tyreColor, v.tyreColor, 'the spec itself is left as it was');
  // stock is stock
  assert.deepEqual(applyLook(spec.visual, {}), { ...spec.visual });
  // no rim: no rim paint
  const bare = buildWheelSpec('car', 'none', 1);
  assert.equal(applyLook(bare.visual, look).rimPaint, undefined);
  // the main game builds the physics from the spec, and the look only reaches .visual (main.js specFor)
  const main = read('../js/main.js');
  assert.match(main, /applyLook\(/);
  assert.doesNotMatch(read('../js/physics/tyreBody.js'), /look|cosmetic/i);
});

test('the effects: fire, smoke, trail and landing colours, rainbow ones changing as time goes', () => {
  const L = (look) => lookItems(look);
  const out = [0, 0];
  assert.deepEqual(fireColours(L({}), 0, out), [0xff6a10, 0xffc21e], 'stock fire is the fire there always was');
  assert.deepEqual(fireColours(null, 0), [0xff6a10, 0xffc21e], 'no look at all: stock');
  assert.deepEqual(fireColours(L({ fire: 'fire.blue' }), 5), cosmeticById('fire.blue').fire.slice(0, 2));
  const seen = new Set();
  for (let t = 0; t < 3; t += 0.05) seen.add(fireColours(L({ fire: 'fire.rainbow' }), t)[0]);
  assert.ok(seen.size >= 5, 'rainbow fire goes through the colours');
  assert.equal(typeof fireLamp(L({ fire: 'fire.ice' })), 'number');
  assert.equal(smokeColour(L({})), 0x34302e);
  assert.equal(trailOf(L({})), null, 'no trail unless you buy one');
  assert.equal(trailColour(L({}), 0, 0), null);
  assert.equal(trailColour(L({ trail: 'trail.red' }), 0, 3), 0xe0302a);
  assert.equal(puffColours(L({})), null);
  assert.ok(puffColours(L({ puff: 'puff.holi' })).length >= 3);
  for (const t of [NaN, -1, -7.3, 1e12, Infinity]) {
    assert.ok(Number.isInteger(fireColours(L({ fire: 'fire.disco' }), t)[0]), `fire at t=${t}`);
    assert.ok(Number.isInteger(trailColour(L({ trail: 'trail.rainbow' }), t, -3)), `trail at t=${t}`);
    assert.ok(Number.isInteger(smokeColour(L({ smoke: 'smoke.rainbow' }), t, -1)), `smoke at t=${t}`);
  }
  // items in the wrong slot (a hand-made object) fall back to stock
  assert.deepEqual(fireColours({ fire: cosmeticById('rim.gold') }, 0), [0xff6a10, 0xffc21e]);
});

test('cleanLook: only real items, in their own slot', () => {
  assert.deepEqual(cleanLook(null), { ...STOCK });
  assert.deepEqual(cleanLook({ fire: 'rim.gold', rim: 'rim.gold', tread: 'tread.nope', words: 42, __proto__: { trail: 'trail.rainbow' } }),
    { ...STOCK, rim: 'rim.gold' });
  assert.deepEqual(lookDiff({ rim: 'rim.gold', fire: STOCK.fire }), { rim: 'rim.gold' }, 'only what differs travels');
});

test('two players: my look goes to the other phone with my tyre, checked on arrival', async () => {
  assert.ok(PROTOCOL >= 12, 'boosts are gone and looks travel: an older phone must not be paired');
  assert.deepEqual(cleanSel({ tyreId: 'car', sizeIndex: 1, rimId: 'alloy', look: { rim: 'rim.gold', fire: 'tread.red', bogus: 'x' } }).look, { rim: 'rim.gold' });
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: 1, rimId: 'alloy' }).look, undefined);
  assert.equal(cleanSel({ tyreId: 'car', sizeIndex: 1, rimId: 'alloy', look: 'rainbow' }).look, undefined);
  const mk = () => ({ onOpen: null, onMessage: null, onClose: null, open: false, other: null,
    host() { return Promise.resolve({ port: 1, ips: ['10.0.0.1'] }); },
    join() { this.open = true; this.other.open = true; this.other.onOpen('peer'); this.onOpen('peer'); return Promise.resolve(); },
    send(m) { const o = this.other, copy = JSON.parse(JSON.stringify(m)); queueMicrotask(() => o.onMessage && o.open && o.onMessage(copy)); },
    close() { this.open = false; } });
  const ta = mk(), tb = mk(); ta.other = tb; tb.other = ta;
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const noTimers = { setInterval: () => 0, clearInterval: () => {} };
  let theirs = null;
  const host = new Session(ta, { onPeerReady: (s) => { theirs = s; } }, noTimers);
  const join = new Session(tb, {}, noTimers);
  await host.host(1); await join.join('10.0.0.1', 1); await tick();
  host.setSite('trig');
  join.setReady({ tyreId: 'car', sizeIndex: 0, rimId: 'alloy', look: { fire: 'fire.rainbow', trail: 'trail.comet' } });
  await tick();
  assert.deepEqual(theirs.look, { fire: 'fire.rainbow', trail: 'trail.comet' });
  // a doctored one from the network: only real items get through
  tb.send({ t: 'ready', pv: PROTOCOL, sel: { tyreId: 'car', sizeIndex: 0, rimId: 'alloy', look: { fire: 'x'.repeat(5000), rim: ['rim.gold'], trail: 'trail.rainbow' } } });
  await tick();
  assert.deepEqual(theirs.look, { trail: 'trail.rainbow' });
});

test('the boosts are gone: no shop, no buttons, no physics or scoring hooks, no message', () => {
  assert.ok(!fs.existsSync(new URL('../js/game/boosts.js', import.meta.url)));
  for (const f of ['../js/main.js', '../js/ui/shell.js', '../js/game/progression.js', '../js/net/session.js', '../js/game/scoring.js', '../js/physics/tyreBody.js']) {
    assert.doesNotMatch(code(f), /boost/i, `${f} still mentions boosts`);
  }
  assert.ok(typeof new Session({ onOpen: null }, {}, { setInterval: () => 0, clearInterval: () => {} }).sendBoost === 'undefined');
});
