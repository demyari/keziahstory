// node --test tests/scoring.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scoring, POINTS, classifyKind } from '../js/game/scoring.js';

const tick = (s, secs) => { for (let t = 0; t < secs - 1e-9; t += 0.1) s.update(0.1, {}); };
const carSpec = { mass: 22, outerRadius: 0.33 };
const site = { id: 'summit', name: 'Summit', difficulty: 1 };

function linePts(res, label) {
  const l = res.lines.find((x) => x.label === label);
  return l ? l.points : undefined;
}

test('finish() shape', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.start();
  const r = s.finish({ distance: 0 });
  assert.equal(typeof r.total, 'number');
  assert.ok(Array.isArray(r.lines));
  assert.ok(Array.isArray(r.medals));
  assert.equal(typeof r.headline, 'string');
  assert.ok(r.headline.length > 0);
  for (const l of r.lines) {
    assert.equal(typeof l.label, 'string');
    assert.equal(typeof l.value, 'string');
    assert.ok(Number.isInteger(l.points));
  }
  assert.equal(r.total, r.lines.reduce((a, l) => a + l.points, 0));
});

test('distance 1 pt/m, height x20, air x30', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.update(0.016, { distance: 100, maxHeightAboveGround: 2, longestAir: 1.5, maxSpeed: 0 });
  const r = s.finish({});
  assert.equal(linePts(r, 'Distance'), 100);
  assert.equal(linePts(r, 'Big air'), 40);
  assert.equal(linePts(r, 'Hang time'), 45);
  assert.equal(linePts(r, 'Tiddler bonus'), undefined);
  assert.equal(r.total, 185);
});

test('bounces diminish and tiny bounces ignored', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.onBodyEvent('bounce', { height: 0.05 });
  assert.equal(s.bounceCount, 0);
  for (let i = 0; i < 20; i++) s.onBodyEvent('bounce', { height: 1 });
  const r = s.finish({});
  const b = linePts(r, 'Bounces');
  assert.ok(b > 20 && b < 100, `bounce pts ${b}`);
});

test('top speed bonus above 20 km/h', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  const r = s.finish({ maxSpeed: 20 }); // 72 km/h
  assert.equal(linePts(r, 'Top speed'), Math.round((72 - 20) * 2));
});

test('collision points by kind, prop events with assorted names', () => {
  const cases = [
    ['wireTwang', POINTS.wireTwang], ['wireBreak', POINTS.wireBreak], ['postSnap', POINTS.postSnap],
    ['sheepHit', POINTS.sheep], ['cowHit', POINTS.cow], ['letterboxLaunched', POINTS.letterbox],
    ['woolshedHit', POINTS.woolshed], ['uteHit', POINTS.ute], ['treeHit', POINTS.tree], ['trigHit', POINTS.trig],
  ];
  for (const [type, pts] of cases) {
    const s = new Scoring({ tyreSpec: carSpec, site });
    const a = s.onPropEvent(type, { id: 1 });
    assert.ok(a, type);
    assert.equal(a.points, pts, type);
    assert.ok(a.label.length > 0);
  }
});

test('classifyKind spellings', () => {
  assert.equal(classifyKind('wire', { broken: true }), 'wireBreak');
  assert.equal(classifyKind('fence_wire'), 'wireTwang');
  assert.equal(classifyKind('post'), 'postHit');
  assert.equal(classifyKind('postbox'), 'letterbox');
  assert.equal(classifyKind('cattle'), 'cow');
  assert.equal(classifyKind('Woolshed'), 'woolshed');
  assert.equal(classifyKind('zorb'), 'other');
});

test('unknown events handled gracefully', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  assert.doesNotThrow(() => s.onPropEvent('alienAbduction', null));
  assert.doesNotThrow(() => s.onBodyEvent('quantumTunnel', undefined));
  assert.doesNotThrow(() => s.onBodyEvent('impact', {}));
  assert.doesNotThrow(() => s.update(NaN, null));
  const r = s.finish(undefined);
  assert.ok(Number.isFinite(r.total));
});

test('combo multiplier for hits within 3 s, resets after', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  const a1 = s.onPropEvent('sheepHit', { id: 'a' });
  tick(s, 1);
  const a2 = s.onPropEvent('sheepHit', { id: 'b' });
  tick(s, 1);
  const a3 = s.onPropEvent('sheepHit', { id: 'c' });
  assert.equal(a1.points, 150);
  assert.equal(a2.points, Math.round(150 * 1.25));
  assert.equal(a3.points, Math.round(150 * 1.5));
  tick(s, 3.5);
  const a4 = s.onPropEvent('sheepHit', { id: 'd' });
  assert.equal(a4.points, 150);
  const r = s.finish({});
  assert.equal(linePts(r, 'Sheep bowled'), 600);
  assert.equal(linePts(r, 'Combo bonus'), Math.round(150 * 0.25 + 150 * 0.5));
});

test('same collider deduped within window (prop + body impact)', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  assert.ok(s.onPropEvent('sheepHit', { id: 7 }));
  assert.equal(s.onBodyEvent('impact', { collider: { kind: 'sheep', id: 7 }, speed: 5 }), null);
  s.update(0.1, {});
  assert.equal(s.onPropEvent('sheepHit', { id: 7 }), null);
  assert.equal(s.hits.length, 1);
});

test('splash into harbour 300 + headline', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.update(0.1, { distance: 1400 });
  const a = s.onBodyEvent('splash', { speed: 8, position: { x: 0, y: 0, z: -720 } });
  assert.equal(a.points, POINTS.splash);
  assert.equal(s.onBodyEvent('splash', { speed: 8 }), null, 'only once');
  const r = s.finish({});
  assert.equal(linePts(r, 'Harbour splashdown'), 300);
  assert.match(r.headline, /harbour|Manukau|fishing/i);
  assert.ok(r.medals.some((m) => m.id === 'harbour'));
});

test('road crossing bonus counts on leaving road', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.onBodyEvent('groundChange', { ground: { id: 'pasture' } });
  assert.equal(s.onBodyEvent('groundChange', { ground: { id: 'gravelRoad' } }), null);
  const a = s.onBodyEvent('groundChange', { ground: { id: 'pasture' } });
  assert.equal(a.points, POINTS.roadCross);
  const r = s.finish({});
  assert.equal(linePts(r, 'Road crossings'), POINTS.roadCross);
});

test('heft handicap: tiny wheel distance bonus, earthmover destruction bonus', () => {
  const bike = new Scoring({ tyreSpec: { mass: 1.2 }, site });
  assert.ok(bike.distanceMult > 1.4);
  const r = bike.finish({ distance: 100 });
  assert.ok(linePts(r, 'Tiddler bonus') > 40);

  const big = new Scoring({ tyreSpec: { mass: 3000 }, site });
  assert.equal(big.distanceMult, 1);
  assert.ok(big.destructionMult > 1.5);
  const a = big.onPropEvent('postSnap', { id: 1 });
  assert.equal(a.points, Math.round(150 * big.destructionMult));
  const b = big.onPropEvent('sheepHit', { id: 2 });
  assert.equal(b.points, Math.round(150 * 1.25), 'non-destructive hit: combo only');
  const r2 = big.finish({ distance: 50 });
  assert.ok(linePts(r2, 'Heft bonus') > 0);
});

test('headlines: fence won, short roll', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.onPropEvent('wireTwang', { id: 1 });
  const r = s.finish({ distance: 20 });
  assert.match(r.headline, /fence|Number 8/i);
  const s2 = new Scoring({ tyreSpec: carSpec, site });
  assert.match(s2.finish({ distance: 3 }).headline, /lawn|fizzer/i);
});

test('liveScore increases with progress', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  const a = s.liveScore;
  s.update(0.1, { distance: 50 });
  s.onPropEvent('cowHit', { id: 'daisy' });
  assert.ok(s.liveScore > a + 250);
});

test('onAward callback fires', () => {
  const got = [];
  const s = new Scoring({ tyreSpec: carSpec, site, onAward: (x) => got.push(x) });
  s.onPropEvent('trigHit', {});
  assert.equal(got.length, 1);
  assert.equal(got[0].points, 500 * s.destructionMult);
});
