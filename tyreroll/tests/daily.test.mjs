// node --test tests/daily.test.mjs — the daily challenge (game/daily.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, dayLabel, dailyPlan, loadDaily, recordDaily, DAILY_KEY } from '../js/game/daily.js';
import { PROGRESS_KEYS } from '../js/game/progressCode.js';

const SITES = [{ id: 'trig' }, { id: 'dam' }, { id: 'road' }, { id: 'gap' }, { id: 'camp' }];
const TYRES = [{ id: 'car', sizes: [1, 2, 3] }, { id: 'bmx', sizes: [1] }, { id: 'truck', sizes: [1, 2] }, { id: 'atv', sizes: [1, 2] }];
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('the day is the phone\'s own date, and reads as a short date', () => {
  assert.equal(dayKey(new Date(2026, 11, 7, 23, 59)), '2026-12-07');
  assert.equal(dayKey(new Date(2026, 0, 3, 0, 1)), '2026-01-03');
  assert.equal(dayLabel('2026-12-07'), 'Mon 7 Dec');
  assert.equal(dayLabel('nonsense'), '');
});

test('everyone gets the same throw on the same day: same spot, tyre, size, ramps and seed; another day, another', () => {
  const a = dailyPlan('2026-12-07', SITES, TYRES), b = dailyPlan('2026-12-07', SITES, TYRES);
  assert.deepEqual(a, b);
  assert.ok(SITES.some((s) => s.id === a.siteId));
  const t = TYRES.find((x) => x.id === a.tyreId);
  assert.ok(t && a.sizeIndex >= 0 && a.sizeIndex < t.sizes.length);
  assert.ok(Number.isInteger(a.seed) && a.seed > 0, 'never 0 (0 means "a new random hill")');
  assert.equal(typeof a.ramps, 'boolean');
  // a month of days: not all the same spot or tyre
  const plans = Array.from({ length: 30 }, (_, i) => dailyPlan(dayKey(new Date(2026, 10, i + 1)), SITES, TYRES));
  assert.ok(new Set(plans.map((p) => p.siteId)).size >= 3);
  assert.ok(new Set(plans.map((p) => p.tyreId)).size >= 3);
  assert.ok(new Set(plans.map((p) => p.seed)).size === 30);
  // no spots or tyres to pick from: nothing to play
  assert.equal(dailyPlan('2026-12-07', [], TYRES), null);
  assert.equal(dailyPlan('2026-12-07', SITES, []), null);
});

test('today\'s best, the tries, and a streak of days in a row; a new day starts over', () => {
  const s = mem();
  assert.deepEqual(loadDaily(s, '2026-12-07'), { day: '2026-12-07', best: 0, tries: 0, streak: 0 });
  let r = recordDaily(s, '2026-12-07', 4000);
  assert.deepEqual([r.best, r.tries, r.newBest, r.streak], [4000, 1, true, 1]);
  r = recordDaily(s, '2026-12-07', 3000);
  assert.deepEqual([r.best, r.tries, r.newBest, r.streak], [4000, 2, false, 1]);
  r = recordDaily(s, '2026-12-07', 5000.6);
  assert.deepEqual([r.best, r.newBest], [5001, true]);
  r = recordDaily(s, '2026-12-08', 100);
  assert.deepEqual([r.best, r.tries, r.streak], [100, 1, 2], 'the next day: the streak goes on');
  r = recordDaily(s, '2026-12-10', 100);
  assert.equal(r.streak, 1, 'a day missed: it starts again');
  assert.deepEqual(loadDaily(s, '2026-12-11'), { day: '2026-12-11', best: 0, tries: 0, streak: 1 }, 'kept until a day is missed');
  assert.equal(loadDaily(s, '2026-12-12').streak, 0);
});

test('a damaged or hostile record is ignored, a store that throws is survived, and the record travels in the progress code', () => {
  for (const bad of ['{', '[]', 'null', '{"day":"x","best":"9e99","tries":-4,"streak":1e9}', '{"day":"2026-12-07","best":1e308}']) {
    const d = loadDaily(mem({ [DAILY_KEY]: bad }), '2026-12-07');
    assert.ok(d.best >= 0 && d.best <= 1e7 && d.tries >= 0 && d.tries <= 1e6 && d.streak >= 0 && d.streak <= 1e5, bad);
  }
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(loadDaily(broken, '2026-12-07').best, 0);
  assert.equal(recordDaily(broken, '2026-12-07', 50).best, 50);
  assert.ok(PROGRESS_KEYS.includes(DAILY_KEY));
});

test('playing another day\'s daily (a test link) leaves today\'s record and the streak alone (review 3)', () => {
  const s = mem();
  recordDaily(s, '2026-12-06', 100); recordDaily(s, '2026-12-07', 4000); recordDaily(s, '2026-12-07', 3000);
  const r = recordDaily(s, '2026-12-01', 9000);
  assert.equal(r.best, 9000, 'its own result is still told');
  const today = loadDaily(s, '2026-12-07');
  assert.deepEqual([today.best, today.tries, today.streak], [4000, 2, 2], 'today untouched');
});
