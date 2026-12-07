// node --test tests/goals.test.mjs — goals that pay credits (game/goals.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOALS, GOALS_KEY, loadGoals, checkGoals, goalList } from '../js/game/goals.js';
import { PROGRESS_KEYS } from '../js/game/progressCode.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const run = (o = {}) => ({ total: 0, distance: 0, air: 0, height: 0, kmh: 0, bill: 0, combo: 0, medals: [], siteId: 'trig', tyreId: 'car', daily: false, dailyStreak: 0, ...o });

test('every goal: an id, a short line to read, credits to pay, and a test', () => {
  const ids = new Set();
  assert.ok(GOALS.length >= 15);
  for (const g of GOALS) {
    assert.ok(/^[a-z0-9]+$/i.test(g.id) && !ids.has(g.id), g.id); ids.add(g.id);
    assert.ok(g.text && g.text.length <= 40, g.text);
    assert.ok(Number.isInteger(g.credits) && g.credits >= 5 && g.credits <= 100, g.id);
    assert.equal(typeof g.met, 'function');
  }
  assert.ok(PROGRESS_KEYS.includes(GOALS_KEY), 'goals travel in the progress code');
});

test('a throw meets goals once each, and pays for each once', () => {
  const s = mem();
  let r = checkGoals(s, run({ total: 1200, distance: 320 }));
  const ids = r.done.map((g) => g.id);
  assert.ok(ids.includes('score1k') && ids.includes('roll300'), ids.join());
  assert.ok(!ids.includes('score5k'));
  assert.equal(r.credits, r.done.reduce((a, g) => a + g.credits, 0));
  r = checkGoals(s, run({ total: 1200, distance: 320 }));
  assert.deepEqual(r.done, [], 'the same again: nothing more');
  assert.equal(r.credits, 0);
  r = checkGoals(s, run({ total: 10500 }));
  assert.ok(r.done.some((g) => g.id === 'score5k') && r.done.some((g) => g.id === 'score10k'), 'both, in one throw');
});

test('goals over many throws: five spots, five kinds of tyre, fifty throws, the daily and a streak', () => {
  const s = mem();
  const sites = ['a', 'b', 'c', 'd', 'e'], tyres = ['car', 'bmx', 'truck', 'atv', 'van'];
  let got = [];
  for (let i = 0; i < 50; i++) got.push(...checkGoals(s, run({ siteId: sites[i % 5], tyreId: tyres[Math.floor(i / 10)] })).done.map((g) => g.id));
  for (const id of ['spots5', 'tyres5', 'throws50']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('daily1'));
  got = checkGoals(s, run({ daily: true, dailyStreak: 3 })).done.map((g) => g.id);
  assert.ok(got.includes('daily1') && got.includes('daily3'));
  const list = goalList(s);
  assert.equal(list.length, GOALS.length);
  assert.ok(list.find((g) => g.id === 'spots5').done);
  assert.ok(list.find((g) => g.id === 'score1k').done === false);
  assert.ok(list.find((g) => g.id === 'spots5').progress === undefined || typeof list.find((g) => g.id === 'spots5').progress === 'string');
});

test('progress for the counting goals reads like "3 of 5"', () => {
  const s = mem();
  checkGoals(s, run({ siteId: 'a' })); checkGoals(s, run({ siteId: 'b' })); checkGoals(s, run({ siteId: 'b' }));
  const g = goalList(s).find((x) => x.id === 'spots5');
  assert.equal(g.progress, '2 of 5');
  assert.equal(goalList(s).find((x) => x.id === 'throws50').progress, '3 of 50');
});

test('a damaged record, hostile numbers or a store that throws: no crash, nothing paid twice, nothing huge', () => {
  for (const bad of ['{', '[]', '{"done":"x","sites":5,"tyres":[1,2],"throws":1e99}', '{"done":["score1k","__proto__"],"sites":["a"],"throws":-3}']) {
    const s = mem({ [GOALS_KEY]: bad });
    const g = loadGoals(s);
    assert.ok(g.throws >= 0 && g.throws <= 1e6, bad);
    const r = checkGoals(s, run({ total: 1500 }));
    assert.ok(r.credits >= 0 && r.credits <= 1000);
  }
  const s = mem({ [GOALS_KEY]: '{"done":["score1k"]}' });
  assert.ok(!checkGoals(s, run({ total: 1500 })).done.some((g) => g.id === 'score1k'), 'already done: not paid again');
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.ok(checkGoals(broken, run({ total: 1500 })).credits > 0);
  // long lists stay bounded (sites and tyres seen)
  const big = mem();
  for (let i = 0; i < 300; i++) checkGoals(big, run({ siteId: 's' + i, tyreId: 't' + i }));
  const rec = JSON.parse(big.m.get(GOALS_KEY));
  assert.ok(rec.sites.length <= 64 && rec.tyres.length <= 64);
});

test('storage that cannot be read or written: a goal still pays only once while the game runs (review 2)', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const first = checkGoals(broken, run({ total: 1500 }));
  assert.ok(first.done.some((g) => g.id === 'score1k'));
  const again = checkGoals(broken, run({ total: 1500 }));
  assert.ok(!again.done.some((g) => g.id === 'score1k'), 'not paid twice');
  assert.equal(again.credits, 0);
  const full = { getItem: () => null, setItem() { throw new Error('quota'); } };
  checkGoals(full, run({ total: 1500 }));
  assert.equal(checkGoals(full, run({ total: 1500 })).credits, 0, 'storage full: the same');
});
