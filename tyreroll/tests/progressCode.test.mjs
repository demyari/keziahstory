// node --test tests/progressCode.test.mjs — the progress code and Reset progress (game/progressCode.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PROGRESS_KEYS, SETTING_KEYS, LOCAL_KEYS, MAX_CODE, makeCode, readCode, applyCode, resetProgress } from '../js/game/progressCode.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };

test('every key the game stores is sorted into progress, settings or this-phone-only', () => {
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(new URL('../js', import.meta.url).pathname);
  const known = new Set([...PROGRESS_KEYS, ...SETTING_KEYS, ...LOCAL_KEYS]), found = new Set();
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/['"`](tyreroll\.[A-Za-z0-9_.-]+)['"`]/g)) found.add(m[1]);
  for (const k of found) assert.ok(known.has(k), `${k} is stored by the game: add it to PROGRESS_KEYS, SETTING_KEYS or LOCAL_KEYS`);
  assert.ok(found.size >= 12, `found ${found.size} keys`);
});

test('a code carries progress and settings to another phone, and nothing of this phone only', () => {
  const a = mem({ 'tyreroll.best.v1': '{"car@trig":2328}', 'tyreroll.wallet.v1': '{"credits":15,"owned":["gold"]}', 'tyreroll.settings': '{"v":1,"music":0.5}', 'tyreroll.mp.lastIp': '192.168.1.5', 'other.app': 'x' });
  const code = makeCode(a);
  assert.match(code, /^TR1-[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
  assert.ok(!code.includes('192.168'));
  const r = readCode(' ' + code.slice(0, 20) + '\n' + code.slice(20) + ' ');           // (pasted with line breaks)
  assert.equal(r.ok, true);
  const b = mem({ 'tyreroll.best.v1': '{"old":1}', 'tyreroll.throws': '9', 'tyreroll.mp.lastIp': '10.0.0.2' });
  applyCode(b, r.data);
  assert.equal(b.getItem('tyreroll.best.v1'), '{"car@trig":2328}');
  assert.equal(b.getItem('tyreroll.wallet.v1'), '{"credits":15,"owned":["gold"]}');
  assert.equal(b.getItem('tyreroll.settings'), '{"v":1,"music":0.5}');
  assert.equal(b.getItem('tyreroll.throws'), null, 'replaced, not merged: the other phone\'s count goes');
  assert.equal(b.getItem('tyreroll.mp.lastIp'), '10.0.0.2', 'this phone\'s own address stays');
});

test('bad codes are refused before anything is written', () => {
  const good = makeCode(mem({ 'tyreroll.best.v1': '{"a":1}' }));
  for (const bad of ['', 'hello', 'TR1-', good.slice(0, -1), good.slice(0, 12) + 'x' + good.slice(13), good.replace('TR1-', 'TR2-'), 'TR1-' + 'A'.repeat(MAX_CODE)]) {
    const r = readCode(bad);
    assert.equal(r.ok, false, bad.slice(0, 30)); assert.ok(r.why.length > 5);
  }
  // a well-formed code with a key the game does not know, or a value that is not text
  const forge = (d) => { const body = Buffer.from(JSON.stringify({ v: 1, d })).toString('base64url'); let h = 0x811c9dc5; for (let i = 0; i < body.length; i++) { h ^= body.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return `TR1-${body}.${h.toString(16).padStart(8, '0')}`; };
  const r1 = readCode(forge({ 'tyreroll.best.v1': '{}', 'evil.key': 'x', 'tyreroll.mp.lastIp': '1.2.3.4' }));
  assert.equal(r1.ok, true); assert.deepEqual(Object.keys(r1.data), ['tyreroll.best.v1'], 'unknown and this-phone-only keys are dropped');
  assert.equal(readCode(forge({ 'tyreroll.best.v1': { a: 1 } })).ok, false);
  assert.equal(readCode(forge([1, 2])).ok, false);
});

test('Reset progress erases scores, medals and credits and keeps the settings', () => {
  const s = mem({ 'tyreroll.best.v1': '{}', 'tyreroll.wallet.v1': '{}', 'tyreroll.lineBests': '{}', 'tyreroll.throws': '30', 'tyreroll.settings': '{"v":1}', 'tyreroll.muted': '1', 'tyreroll.mp.lastIp': 'x' });
  resetProgress(s);
  for (const k of PROGRESS_KEYS) assert.equal(s.getItem(k), null, k);
  assert.equal(s.getItem('tyreroll.settings'), '{"v":1}'); assert.equal(s.getItem('tyreroll.muted'), '1'); assert.equal(s.getItem('tyreroll.mp.lastIp'), 'x');
});

test('the About screen lists every third-party part in CREDITS.md, with its licence text shipped', async () => {
  const { CREDITS } = await import('../js/data/credits.js');
  const md = readFileSync(new URL('../CREDITS.md', import.meta.url), 'utf8');
  const rows = md.split('\n').filter((l) => /^\| /.test(l) && !/^\| What \|/.test(l));
  assert.ok(rows.length >= 1);
  for (const r of rows) {
    const what = r.split('|')[1].trim();
    assert.ok(CREDITS.some((c) => what.startsWith(c.name)), `"${what}" is in CREDITS.md but not on the About screen (js/data/credits.js)`);
  }
  for (const c of CREDITS) if (c.licenceFile) assert.ok(statSync(new URL('../' + c.licenceFile, import.meta.url)).size > 100, c.licenceFile);
  // and the privacy page the About screen opens is shipped in the APK and the web build
  const gradle = readFileSync(new URL('../../tyreroll-android/build.gradle.kts', import.meta.url), 'utf8');
  const wf = readFileSync(new URL('../../.github/workflows/tyreroll.yml', import.meta.url), 'utf8');
  assert.match(gradle, /"privacy\.html"/); assert.match(wf, /tyreroll\/privacy\.html/);
  assert.match(readFileSync(new URL('../privacy.html', import.meta.url), 'utf8'), /<main>[\s\S]*<\/main>/);
});

test('main.js never hands localStorage itself to anything: reading it can throw when site data is blocked', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  const bare = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /[:(,=]\s*localStorage\b(?!\s*\.)/.test(l));
  assert.deepEqual(bare, [], 'pass safeStore instead');
});

test('the graphics level belongs to the phone: a code does not carry it, and loading one leaves this phone\'s alone', async () => {
  const { makeCode, readCode, applyCode, LOCAL_KEYS } = await import('../js/game/progressCode.js');
  for (const k of ['tyreroll.gfx', 'tyreroll.gfxChosen']) assert.ok(LOCAL_KEYS.includes(k), k);
  const mem = (o) => { const m = new Map(Object.entries(o)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
  const fast = mem({ 'tyreroll.gfx': '0', 'tyreroll.gfxChosen': '1', 'tyreroll.throws': '9' });
  const r = readCode(makeCode(fast));
  assert.ok(r.ok);
  assert.ok(!('tyreroll.gfx' in r.data) && !('tyreroll.gfxChosen' in r.data));
  const slow = mem({ 'tyreroll.gfx': '2' });
  applyCode(slow, r.data);
  assert.equal(slow.getItem('tyreroll.gfx'), '2', 'kept');
  assert.equal(slow.getItem('tyreroll.throws'), '9');
});

test('a code that cannot all be written (storage full) leaves the old progress exactly as it was', async () => {
  const { applyCode } = await import('../js/game/progressCode.js');
  const m = new Map([['tyreroll.throws', '5'], ['tyreroll.wallet.v1', '{"c":10}'], ['tyreroll.learn', 'x']]);
  let writes = 0;
  const store = { getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k),
    setItem: (k, v) => { if (++writes === 2) throw new DOMException('full', 'QuotaExceededError'); m.set(k, String(v)); } };
  const before = new Map(m);
  assert.throws(() => applyCode(store, { 'tyreroll.throws': '99', 'tyreroll.wallet.v1': '{"c":999}', 'tyreroll.best.v1': '{}' }));
  assert.deepEqual([...m].sort(), [...before].sort());
});

test('Release Phase 2: a code carries the Lug-Nuts, the looks, the picks and the bests; an old ranked career in it still loads', async () => {
  const { loadProgress, recordThrow, freshProgress, saveProgress, PROG_KEY } = await import('../js/game/progression.js');
  const { Wallet } = await import('../js/game/wallet.js');
  const { loadPicks, PICKS_KEY } = await import('../js/game/selection.js');
  const wStore = (s) => ({ get: (k) => JSON.parse(s.getItem(k)), set: (k, v) => s.setItem(k, JSON.stringify(v)) });
  // a new save: Lug-Nuts, a bought look, picks and bests
  const a = mem();
  const w = new Wallet(wStore(a)); w.earn(500); assert.ok(w.buy('tread.brick'));
  a.setItem(PICKS_KEY, JSON.stringify({ siteId: 'trig', pressure: 1, sizes: { roadRadial: 2 } }));
  const p = recordThrow({ ...freshProgress(), equipped: 'dumpTruck' }, { total: 2000, distance: 400, kmh: 60, siteId: 'trig', medal: 'gold' }).p;
  saveProgress(a, p);
  const b = mem();
  applyCode(b, readCode(makeCode(a)).data);
  const w2 = new Wallet(wStore(b));
  assert.equal(w2.credits, w.credits); assert.ok(w2.owns('tread.brick')); assert.equal(w2.wearing('tread'), 'tread.brick');
  assert.deepEqual(loadPicks(b), loadPicks(a));
  assert.deepEqual(loadProgress(b), p);
  // a code made before Phase 2: a Rank 6 career with missions and bought tyres
  const old = mem({ [PROG_KEY]: JSON.stringify({ v: 1, rank: 6, runs: 31, starter: true, sandbox: false, active: ['roll500', 'air2', 'fast80'], doneNow: ['air2'], done: ['roll100'], owned: ['tyre:roadRadial', 'tyre:semiSlick', 'rim:chrome'], equipped: 'semiSlick', rims: { semiSlick: 'chrome' } }), 'tyreroll.wallet.v1': JSON.stringify({ credits: 77, own: [], wear: {} }) });
  const c = mem();
  const r = readCode(makeCode(old));
  assert.equal(r.ok, true);
  applyCode(c, r.data);
  const q = loadProgress(c);
  assert.deepEqual([q.equipped, q.rims.semiSlick, q.throws], ['semiSlick', 'chrome', 31]);
  assert.ok(!('rank' in q) && !('active' in q));
  assert.equal(new Wallet(wStore(c)).credits, 77);
});
