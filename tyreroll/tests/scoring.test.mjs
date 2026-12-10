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

test("a fence in another place says which fence it was (a boar fence in Japan is not a No.8 wire)", () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  assert.match(s.onPropEvent('wireBreak', { id: 1, name: 'High-tensile wire — Boar fence' }).label, /boar fence/i);
  assert.match(s.onPropEvent('wireTwang', { id: 2, name: 'Netting — Goat fence' }).label, /goat fence/i);
  assert.match(s.onPropEvent('wireBreak', { id: 3, name: 'High-tensile wire — Bach fence' }).label, /bach fence/i);
  // Awhitu's paddock fences keep their No.8 wire
  assert.match(s.onPropEvent('wireBreak', { id: 4, name: 'High-tensile wire — Hay Paddock fence' }).label, /No\.8/);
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

test('walls (Japan, Nepal) count as fences: bouncing off one is "the wall won", smashing two is a Fence Wrecker', async () => {
  const { STUFF } = await import('../js/world/props/stuffData.js');
  const ev = (type, what, id) => ({ kind: type, id, name: STUFF[type].name, what, award: what === 'smash' ? STUFF[type].award : STUFF[type].awards.clang });
  const km = { id: 'kmSenmaida', name: 'Senmaida', difficulty: 1 };
  const s = new Scoring({ tyreSpec: carSpec, site: km });
  s.onPropEvent('stuff', ev('stoneWall', 'clang', 'st1'));
  const r = s.finish({ distance: 25 });
  assert.match(r.headline, /wall/i, r.headline);
  assert.doesNotMatch(r.headline, /Number 8|boar fence/i);
  const s2 = new Scoring({ tyreSpec: carSpec, site: km });
  s2.onPropEvent('stuff', ev('stoneWall', 'smash', 'st2'));
  s2.onPropEvent('stuff', ev('bambooFence', 'smash', 'st3'));
  const r2 = s2.finish({ distance: 300 });
  assert.ok(r2.medals.some((m) => m.id === 'fencewrecker'), JSON.stringify(r2.medals));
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

// ---------------- pass 2: throw style ----------------
const DEG = Math.PI / 180;

test('setThrow: lob carry recorded at first touchdown (airborne -> ground) and scored 5/m', () => {
  const got = [];
  const s = new Scoring({ tyreSpec: carSpec, site, onAward: (a) => got.push(a) });
  s.setThrow({ preset: 'lob', style: 'lob', loft: 37 * DEG, tilt: 0 }, { speed: 5.2, loft: 37 * DEG });
  assert.equal(s.update(0.1, { distance: 3, airborne: true }), null);
  assert.equal(s.update(0.1, { distance: 7.4, airborne: true }), null);
  const a = s.update(0.1, { distance: 7.5, airborne: false });
  assert.ok(a, 'carry award on touchdown');
  assert.equal(a.kind, 'carry');
  assert.match(a.label, /Carry 7\.5 m/);
  assert.equal(a.points, 38);
  assert.equal(s.update(0.1, { distance: 8, airborne: false }), null, 'only once');
  tick(s, 3);
  const r = s.finish({ distance: 40 });
  assert.equal(linePts(r, 'Carry'), 38);
  assert.equal(linePts(r, 'Stuck the landing'), 75);
  assert.equal(r.stats.carry, 7.5);
  assert.equal(r.stats.style, 'lob');
  assert.equal(r.total, r.lines.reduce((x, l) => x + l.points, 0));
});

test('setThrow: first bounce event also counts as touchdown', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.setThrow({ preset: 'lob', loft: 0.6 });
  s.update(0.2, { distance: 9.2, airborne: true });
  const a = s.onBodyEvent('bounce', { height: 1.2 });
  assert.equal(a.kind, 'carry');
  assert.equal(s.carry, 9.2);
  assert.equal(s.bounceCount, 1);
});

test('setThrow: cartwheel when it topples soon after landing', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.setThrow({ preset: 'tumble', style: 'tumble', loft: 22 * DEG, yawOffset: Math.PI / 2 });
  s.update(0.2, { distance: 5, airborne: true });
  s.update(0.1, { distance: 5.2, airborne: false });
  tick(s, 1);
  s.onBodyEvent('toppled');
  const r = s.finish({ distance: 12 });
  assert.equal(linePts(r, 'Cartwheeled'), 40);
  assert.equal(linePts(r, 'Stuck the landing'), undefined);
});

test('setThrow: frisbee landing line', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.setThrow({ preset: 'frisbee', style: 'frisbee', loft: 12 * DEG, tilt: Math.PI / 2 });
  s.update(0.3, { distance: 11, airborne: true });
  s.update(0.1, { distance: 11.3, airborne: false });
  const r = s.finish({ distance: 20 });
  assert.equal(linePts(r, 'Frisbee landing'), 50);
});

test('setThrow: a bowl/shove along the ground gets no carry or landing lines', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.setThrow({ preset: 'roll', style: 'roll', loft: 3 * DEG });
  s.update(0.1, { distance: 0.5, airborne: false });
  tick(s, 4);
  const r = s.finish({ distance: 100 });
  assert.equal(linePts(r, 'Carry'), undefined);
  assert.equal(linePts(r, 'Stuck the landing'), undefined);
  assert.equal(r.total, 100);
});

test('without setThrow, update() returns null and no style lines', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  assert.equal(s.update(0.1, { distance: 5, airborne: false }), null);
  const r = s.finish({ distance: 5 });
  assert.equal(r.stats.style, null);
  assert.ok(!r.lines.some((l) => /Carry|landing|Cartwheel/.test(l.label)));
});

test('big lob headline', () => {
  const s = new Scoring({ tyreSpec: carSpec, site });
  s.setThrow({ preset: 'lob', loft: 0.7 });
  s.update(0.5, { distance: 14, airborne: true });
  s.update(0.1, { distance: 14.2, airborne: false });
  const r = s.finish({ distance: 60 });
  assert.match(r.headline, /lob|over/i);
  assert.ok(r.medals.some((m) => m.id === 'lobber'));
});

test("another place's result names its own water and legend, not the Manukau and Awhitu (seen in a Nepal capture)", async () => {
  const { rareFeats } = await import('../js/game/highlights.js');
  const cases = [['npMuleTrail', /Dudh Kosi/, 'Khumbu Legend'], ['fjTea', /Kawaguchi/, 'Fuji Legend'], ['msBach', /Kenepuru Sound|the Sound/, 'Kenepuru Legend']];
  for (const [id, water, legend] of cases) {
    const s = new Scoring({ tyreSpec: carSpec, site: { id, name: id, difficulty: 3 } });
    s.update(0.1, { distance: 900 });
    for (let k = 0; k < 30; k++) s.onPropEvent('wireBreak', { id: 100 + k, name: 'Wire — Boar fence' });
    const a = s.onBodyEvent('splash', { speed: 8, position: { x: 0, y: 0, z: -720 } });
    assert.doesNotMatch(a.label, /Manukau/, id);
    const r = s.finish({});
    const text = [r.headline, r.subline, ...r.lines.map((l) => `${l.label} ${l.value || ''}`), ...r.medals.map((m) => `${m.name} ${m.desc}`)].join(' | ');
    assert.doesNotMatch(text, /Manukau|Awhitu|Harbour/, `${id}: ${text}`);
    assert.match(text, water, `${id}: ${text}`);
    assert.ok(r.medals.some((m) => m.id === 'harbour'), id + ': the water medal keeps its id');
    assert.ok(r.medals.some((m) => m.id === 'legend' && m.name === legend), `${id}: ${r.medals.map((m) => m.name)}`);
    for (const f of rareFeats(r)) assert.doesNotMatch(`${f.name} ${f.desc}`, /Manukau|Awhitu/, `${id}: feat ${f.name} ${f.desc}`);
  }
  // Awhitu keeps its own words
  const s = new Scoring({ tyreSpec: carSpec, site: { id: 'trig', name: 'Trig', difficulty: 3 } });
  s.update(0.1, { distance: 1400 });
  assert.match(s.onBodyEvent('splash', { speed: 8, position: { x: 0, y: 0, z: -720 } }).label, /Manukau/);
  const r = s.finish({});
  assert.ok(r.medals.some((m) => m.name === 'Harbour Hero'));
});

test('the fence that won is named as the one the tyre hit, not one fixed fence per place (review 14)', () => {
  // (the headline picks one of two lines by the score: try several distances so both come up)
  const seen = new Set();
  for (let d = 20; d < 60; d += 1) {
    const s = new Scoring({ tyreSpec: carSpec, site: { id: 'npMuleTrail', name: 'Trail', difficulty: 3 } });
    s.update(0.1, { distance: d });
    s.onPropEvent('wireTwang', { id: 1, name: 'No. 8 high-tensile wire (7-wire post & batten) — Terrace fence' });
    const r = s.finish({});
    seen.add(r.headline);
    assert.doesNotMatch(r.headline, /goat/i, r.headline);
  }
  assert.ok([...seen].some((h) => /terrace fence/i.test(h)), [...seen].join(', '));
});

test("the river (Nepal) or the lake (Japan) at the bottom of the hill is not a legendary feat (its rarity was measured at Awhitu's harbour; review 14)", async () => {
  const { rareFeats } = await import('../js/game/highlights.js');
  const run = (id) => {
    const s = new Scoring({ tyreSpec: carSpec, site: { id, name: id, difficulty: 3 } });
    s.update(0.1, { distance: 900 });
    s.onBodyEvent('splash', { speed: 8, position: { x: 0, y: 0, z: -720 } });
    return rareFeats(s.finish({}));
  };
  for (const id of ['npRice', 'fjTea', 'msBach']) assert.ok(!run(id).some((f) => f.id === 'harbourrun'), id);
  assert.ok(run('trig').some((f) => f.id === 'harbourrun'), 'still a feat at Awhitu');
});
