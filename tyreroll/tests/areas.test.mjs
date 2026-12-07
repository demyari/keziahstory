// The places (world/areas.js) and what stands on them: each area builds its own hill and its own things, the same
// seed lays out the same hill twice, every new kind of thing is named, drawn, scored and actually used somewhere,
// every place has its barrels, and every launch spot has its planned data (ramps, hoops, ends, medals).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, ALL_SITE_IDS, areaOfSite } from '../js/world/areas.js';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { STUFF, AREA_STUFF_IDS } from '../js/world/props/stuffData.js';
import { ROAM_KITS } from '../js/world/props/kits.js';
import { RAMP_DATA } from '../js/world/rampData.js';
import { TARGET_DATA } from '../js/game/targetData.js';
import { END_DATA } from '../js/world/props/endData.js';
import { SPOT_MEDALS } from '../js/data/spotMedals.js';

const built = new Map();
const world = (id) => {
  if (!built.has(id)) { const T = new Terrain(undefined, { area: id }); built.set(id, { T, P: new Props(T) }); }
  return built.get(id);
};
const countOf = (P, type) => P.stuff.list.filter((o) => o.type === type).length;

test('every area has its own launch spots, and every spot belongs to one area', () => {
  const ids = AREAS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ALL_SITE_IDS).size, ALL_SITE_IDS.length, 'a spot id is used twice');
  for (const a of AREAS) for (const s of a.siteIds) assert.equal(areaOfSite(s), a.id);
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const { T } = world(id);
    assert.deepEqual(T.launchSites.map((s) => s.id).filter((s) => s !== 'bigAir').sort(), AREAS.find((a) => a.id === id).siteIds.filter((s) => s !== 'bigAir').sort());
  }
});

test('every new kind of thing has a name, a model and a score', () => {
  assert.ok(AREA_STUFF_IDS.length >= 20);
  for (const k of AREA_STUFF_IDS) {
    const t = STUFF[k];
    assert.ok(t.name && typeof t.name === 'string', k + ' has no name');
    assert.ok(Array.isArray(t.parts) && t.parts.length > 0, k + ' has no parts');
    assert.ok(t.award || t.awards, k + ' scores nothing');
  }
});

test('every new kind of thing stands somewhere in one of the new places (laid out or dealt down the hill)', () => {
  const used = new Set();
  for (const id of ['kumano', 'ghandruk', 'kenepuru']) {
    const { P } = world(id);
    for (const o of P.stuff.list) used.add(o.type);
    const kit = ROAM_KITS[AREAS.find((a) => a.id === id).kit];
    if (kit) for (const k of Object.keys(kit.pool)) used.add(k);
  }
  const unused = AREA_STUFF_IDS.filter((k) => !used.has(k));
  assert.deepEqual(unused, []);
});

test('barrels everywhere: every place has plenty of red drums', () => {
  for (const a of AREAS) {
    const { P } = world(a.id);
    P.shuffle(7, a.siteIds[0]);
    assert.ok(countOf(P, 'redDrum') >= 40, `${a.id}: only ${countOf(P, 'redDrum')} red drums`);
  }
});

test('the same seed lays out the same hill (both phones in a two-player game see one hill)', () => {
  for (const id of ['kumano', 'kenepuru']) {
    const sig = (P) => P.stuff.list.filter((o) => !o.roam).map((o) => `${o.type}${o.x0.toFixed(2)},${o.z0.toFixed(2)}`).join('|') + '#' + P.trees.trees.length + '#' + P.animals.list.length;
    const a = world(id).P, T2 = new Terrain(undefined, { area: id }), b = new Props(T2);
    assert.equal(sig(b), sig(a), id + ' laid out differently the second time');
  }
});

test('the Sounds: the jetty runs out over the water, the baches look at the sea, the mussel floats are afloat', () => {
  const { T, P } = world('kenepuru');
  const J = P.bay.jetty;
  assert.ok(J, 'no jetty');
  assert.ok(T.heightAt(J.x, J.z) > -1.5, 'the jetty does not start at the shore');
  assert.ok(T.heightAt(J.x1, J.z1) < -2, 'the jetty does not end over the water');
  assert.ok(P.bay.baches.length >= 6);
  for (const h of P.bay.baches) assert.ok(Math.cos(h.yaw) <= 1e-9, 'a bach faces up the hill');
  const floats = P.stuff.list.filter((o) => o.type === 'musselBuoy');
  assert.ok(floats.length >= 60);
  for (const o of floats) assert.ok(T.heightAt(o.x0, o.z0) < -1, 'a mussel float is on dry land');
  assert.ok(P.trees.trees.filter((t) => t.species === 'pine').length > 300, 'no pine block');
  assert.ok(P.trees.trees.filter((t) => t.species === 'beech').length > 100, 'no beech in the bush');
  assert.ok(countOf(P, 'pineStump') > 50 && countOf(P, 'logPile') > 4, 'no clear-fell');
  assert.ok(P.animals.list.some((a) => a.look === 'weka'), 'no weka');
});

test("Awhitu's farm has none of the other places' things laid out on it", () => {
  const { P } = world('awhitu');
  assert.equal(P.kit, 'nz');
  assert.equal(P.bay, undefined);
  const set = new Set(P.stuff.list.filter((o) => !o.roam).map((o) => o.type));
  for (const k of AREA_STUFF_IDS) assert.ok(!set.has(k), k + ' laid out at Awhitu');
});

test('every launch spot has its ramps, hoops, run ends and medals planned', () => {
  for (const id of ALL_SITE_IDS) {
    assert.ok(Array.isArray(RAMP_DATA[id]), id + ': no ramps (node tools/plan-ramps.mjs --area=...)');
    assert.ok(Array.isArray(TARGET_DATA[id]) && TARGET_DATA[id].length > 0, id + ': no hoops (node tools/plan-targets.mjs --area=...)');
    assert.ok(Array.isArray(END_DATA[id]) && END_DATA[id].length > 0, id + ': no run ends (node tools/plan-ends.mjs --area=...)');
    const m = SPOT_MEDALS[id];
    assert.ok(Array.isArray(m) && m.length === 3 && m[0] < m[1] && m[1] < m[2], id + ': no medals (node tools/spot-scores.cjs)');
  }
});
