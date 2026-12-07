// node --test tests/mayhem.test.mjs
// The things to hit: junk with its own behaviour (stuff.js), fire, trees that bend and fall, animals that burst,
// caves, and the awards all of it carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { STUFF, STUFF_IDS } from '../js/world/props/stuffData.js';
import { TREE_SPECIES } from '../js/world/props/flora.js';
import { SPEC } from '../js/world/props/animals.js';
import { Scoring } from '../js/game/scoring.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { simulateThrows } from '../tools/lib/throws.mjs';

const terrain = new Terrain();          // the hill the game is played on
const props = new Props(terrain);
const events = [], fx = [];
props.onEvent = (type, data) => events.push({ type, ...data });
props.onFx = (kind, x, y, z, n) => fx.push({ kind, x, y, z, n });
const fresh = () => { props.reset(); props.update(1 / 60); events.length = 0; fx.length = 0; };
const step = (n = 1) => { for (let i = 0; i < n; i++) props.update(1 / 60); };
const hit = (c, impulse, o = {}) => c.onContact({ force: impulse * 1000, impulse, dt: 0.001, relSpeed: o.relSpeed ?? 10,
  point: o.point || { x: c.x ?? c.cx, y: (c.y0 ?? c.cy) + 0.3, z: c.z ?? c.cz }, normal: o.normal || { x: 1, y: 0, z: 0 }, tyreVelocity: o.v || { x: 10, y: 0, z: 0 } });
const first = (pred) => props.stuff.list.find((o) => o.collider && pred(o.T, o));
const tyreAt = (x, z, onFire = false, r = 0.32) => ({ x, y: terrain.heightAt(x, z) + r, z, r, vx: 8, vz: 0, speed: 8, onFire });

test('the hill is full of things: 80 kinds of junk, 13 kinds of tree, 10 kinds of animal, fires and caves', () => {
  const s = props.stats();
  assert.ok(STUFF_IDS.length >= 75, `${STUFF_IDS.length} kinds`);
  for (const id of STUFF_IDS) assert.ok(props.stuff.count(id) > 0, `no ${id} anywhere`);
  assert.ok(s.stuff > 1000, `things ${s.stuff}`);
  assert.ok(s.trees > 600 && s.bushes > 200, `trees ${s.trees}, bushes ${s.bushes}`);
  const planted = Object.keys(TREE_SPECIES).filter((k) => props.trees.count(k) > 0);
  assert.ok(planted.length >= 14, `species planted: ${planted.join(', ')}`);
  const kinds = new Set(props.animals.list.map((a) => a.kind));
  assert.ok(kinds.size >= 9, [...kinds].join(', '));
  for (const k of kinds) assert.ok(SPEC[k], k);
  assert.ok(s.fires >= 15 && s.flammable > 500, `fires ${s.fires}, flammable ${s.flammable}`);
  assert.ok(props.caves.length >= 5, `caves ${props.caves.length}`);
});

test('every kind of thing has a name, a shape and something that happens to it', () => {
  for (const id of STUFF_IDS) {
    const T = STUFF[id];
    assert.ok(T.name && Array.isArray(T.parts) && T.parts.length, id);
    const does = Number.isFinite(T.mass) || T.smash || T.squash || T.bounce || T.bend || T.spin || T.boom || T.zone || T.fire || T.flam || T.topple || T.jack || (T.awards && T.awards.clang);
    // (the cave mouth is where the tomo lets you out; the pitch is mown grass; the yellow tag says which fences bite)
    assert.ok(does || ['caveMouth', 'cricketPitch', 'shockSign'].includes(id), `${id} does nothing`);
    for (const a of [T.award, ...(T.awards ? Object.values(T.awards) : [])]) if (a) assert.ok(a.key && a.pts > 0 && a.hit && a.line, `${id} award`);
  }
});

test('nothing stands in the water, in a building or under the ground', () => {
  for (const o of props.stuff.list) {
    assert.ok(Number.isFinite(o.x0 + o.y0 + o.z0), o.type);
    if (o.stacked) continue;
    assert.ok(Math.abs(o.base - terrain.heightAt(o.x0, o.z0)) < 1e-6, `${o.type} is on the ground`);
    if (!STUFF[o.type].zone) assert.ok(!terrain.groundAt(o.x0, o.z0).isWater, `${o.type} in the water at ${o.x0.toFixed(0)}, ${o.z0.toFixed(0)}`);
  }
});

test('a thing that breaks: gone at once, scored once, back after reset', () => {
  fresh();
  const o = first((T) => T.smash && T.award);
  hit(o.collider, (o.T.smash.J || 0) + 50);
  step();
  const ev = events.filter((e) => e.type === 'stuff' && e.what === 'smash');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].award.key, o.T.award.key);
  assert.ok(o.collider.broken && o.gone, 'the tyre goes straight through');
  hit(o.collider, 500); step();
  assert.equal(events.filter((e) => e.type === 'stuff' && e.award).length, 1, 'no second award');
  props.reset();
  assert.ok(!o.collider.broken && !o.gone);
});

test('a light thing is knocked flying and comes to rest somewhere else', () => {
  fresh();
  const o = first((T, o) => o.type === 'gnome');
  hit(o.collider, 60);
  for (let i = 0; i < 60 * 20 && (i < 5 || o.state !== 'rest'); i++) step();
  assert.equal(o.state, 'rest', 'it stops somewhere');
  assert.ok(events.some((e) => e.type === 'stuff' && e.what === 'knock' && e.kind === 'gnome' && e.award));
  assert.ok(Math.hypot(o.x - o.x0, o.z - o.z0) > 2, `moved ${Math.hypot(o.x - o.x0, o.z - o.z0).toFixed(1)} m`);
  assert.ok(Number.isFinite(o.y) && o.y > terrain.heightAt(o.x, o.z) - 0.5, 'not under the ground');
  assert.ok(Math.abs(o.collider.x - o.x) < 1e-9, 'its collider goes with it');
  let found = false; const out = []; const n = props.queryColliders(o.x, o.z, 1, out);
  for (let i = 0; i < n; i++) if (out[i] === o.collider) found = true;
  assert.ok(found, 'and can be hit again where it lies');
});

test('a fuel drum goes up, throws the tyre, and sets light to what is around it', () => {
  fresh();
  const o = first((T, o) => o.type === 'redDrum');
  hit(o.collider, 5);
  step();
  const ev = events.find((e) => e.type === 'stuff' && e.what === 'boom');
  assert.ok(ev && ev.award && ev.award.destructive && ev.vy > 0, 'boom, with a kick upward');
  assert.ok(fx.some((f) => f.kind === 'boom'));
  assert.ok(o.gone);
});

test('landing on a trampoline sends the tyre back up', () => {
  fresh();
  const o = first((T) => T.bounce);
  hit(o.collider, 80, { normal: { x: 0, y: -1, z: 0 }, v: { x: 4, y: -9, z: 0 } });
  step();
  const ev = events.find((e) => e.type === 'stuff' && e.what === 'bounce');
  assert.ok(ev && ev.vy >= 8 && ev.down > 0, 'bounce');
});

test('fire: a tyre through a fire pit catches; a burning tyre lights hay; fire spreads; reset puts it out', () => {
  fresh();
  const pit = props.stuff.list.find((o) => o.type === 'firePit');
  props.tyre = tyreAt(pit.x0, pit.z0);
  step();
  assert.ok(events.some((e) => e.type === 'ignite'), 'the tyre should catch');
  events.length = 0;
  const bale = props.stuff.list.find((o) => o.type === 'hayBale' && !o.stacked);
  props.tyre = tyreAt(bale.x0, bale.z0, true);
  step();
  const burn = events.find((e) => e.type === 'burn');
  assert.ok(burn && burn.byTyre && burn.award && burn.award.pts > 0, 'the bale is alight and scores');
  assert.ok(props.fire.burning.length >= 1);
  props.tyre = null;
  step(60 * 6);
  assert.ok(fx.some((f) => f.kind === 'flame'), 'flames are drawn');
  props.reset();
  assert.equal(props.fire.burning.length, 0);
});

test('trees: a knock bends one and brings leaves down; enough push fells it; a big pine shrugs it off', () => {
  fresh();
  const poplar = props.trees.trees.find((t) => t.species === 'poplar' && t.collider);
  hit(poplar.collider, 600);
  step(3);
  assert.ok(fx.some((f) => f.kind === 'leaves'), 'leaves fall');
  assert.ok(!poplar.felled && Math.hypot(poplar.lx, poplar.lz) > 0.001, 'it leans away');
  const small = props.trees.trees.find((t) => t.species === 'manuka' && t.collider && t.fellJ);
  hit(small.collider, small.fellJ + 100);
  step();
  const ev = events.find((e) => e.type === 'treeFelled');
  assert.ok(ev && ev.award.key === 'treeFelled' && small.felled && small.collider.broken, 'timber');
  const pine = props.trees.trees.find((t) => t.species === 'pine' && t.collider);
  hit(pine.collider, 2500); step(3);
  assert.ok(!pine.felled && !pine.collider.broken, 'the pine stands');
  props.reset();
  assert.ok(!small.felled && !small.collider.broken);
});

test('animals: a hard hit bursts one (blood, an award, gone until the next run); a nudge only bowls it over', () => {
  fresh();
  const sheep = props.animals.list.find((a) => a.kind === 'sheep');
  hit(sheep.collider, 150, { relSpeed: 4 });
  step(2);
  assert.ok(!sheep.dead && !events.some((e) => e.type === 'sheepPop'), 'a nudge is a nudge');
  const other = props.animals.list.find((a) => a.kind === 'sheep' && a !== sheep);
  hit(other.collider, 4000, { relSpeed: 25 });
  step();
  const ev = events.find((e) => e.type === 'sheepPop');
  assert.ok(ev && ev.exploded && ev.award.pts >= 200, 'sheep exploded');
  assert.ok(fx.some((f) => f.kind === 'blood' && f.n >= 30), 'blood');
  assert.ok(other.dead && other.collider.broken);
  const cow = props.animals.list.find((a) => a.kind === 'cow');
  hit(cow.collider, 60000, { relSpeed: 30 }); step();
  assert.ok(events.some((e) => e.type === 'cowPop'));
  props.reset();
  assert.ok(!other.dead && !other.collider.broken && !cow.dead);
});

test('caves: every tomo leads to a mouth lower down the hill, and the tyre comes out of it rolling', () => {
  fresh();
  for (const c of props.caves) {
    const a = terrain.heightAt(c.from.x, c.from.z), b = terrain.heightAt(c.to.x, c.to.z);
    assert.ok(b < a - 5, `${c.site}: out ${(a - b).toFixed(0)} m lower`);
    assert.ok(Math.abs(Math.hypot(c.to.dx, c.to.dz) - 1) < 1e-6);
    const d = Math.hypot(c.to.x - c.from.x, c.to.z - c.from.z);
    assert.ok(d > 60 && d < 400, `${c.site}: ${d.toFixed(0)} m underground`);
  }
  const c = props.caves[0];
  props.tyre = tyreAt(c.from.x, c.from.z);
  step();
  const ev = events.find((e) => e.type === 'stuff' && e.what === 'zone' && e.kind === 'tomo');
  assert.ok(ev && ev.to && ev.award, 'down the tomo');
  const body = new TyreBody(buildWheelSpec('car', 'steel', 1));
  const y = terrain.heightAt(ev.to.x, ev.to.z) + body.R + 0.03;
  body.warp(ev.to.x, y, ev.to.z, ev.to.dx, ev.to.dz, 9);
  assert.ok(Math.abs(body.position.x - ev.to.x) < 1e-6 && Math.abs(body.position.z - ev.to.z) < 1e-6);
  assert.ok(Math.abs(Math.hypot(body.velocity.x, body.velocity.z) - 9) < 0.5 && body.velocity.x * ev.to.dx + body.velocity.z * ev.to.dz > 8, 'rolling out the way the cave points');
  for (let i = 0; i < 120; i++) body.step(1 / 60, terrain, props);
  assert.ok(Number.isFinite(body.position.x + body.position.y + body.position.z));
  assert.ok(body.position.y > terrain.heightAt(body.position.x, body.position.z) - 0.2, 'still on top of the ground');
});

test('scoring: an event that carries its own award scores it, once per thing, and it shows on the card', () => {
  const site = terrain.launchSites[0];
  const s = new Scoring({ tyreSpec: buildWheelSpec('car', 'steel', 1), site });
  const aw = STUFF.gnome.award;
  const a = s.onPropEvent('stuff', { award: aw, id: 'st1', name: 'Garden gnome' });
  assert.ok(a && a.points >= aw.pts && a.own, JSON.stringify(a));
  assert.equal(s.onPropEvent('stuff', { award: aw, id: 'st1' }), null, 'the same gnome does not score twice');
  assert.ok(s.onPropEvent('stuff', { award: aw, id: 'st2' }), 'another gnome does');
  assert.equal(s.onPropEvent('stuff', { id: 'st3', what: 'clang' }), null, 'no award, no score');
  const r = s.finish({ distance: 100, topSpeed: 10, longestAir: 0, maxHeightAboveGround: 0, bounces: 0 });
  const line = (r.breakdown || r.lines || []).find((l) => /Gnomes punted/.test(l.label || l.line || l.name || ''));
  assert.ok(line, 'a line for the gnomes');
});

test('ramps take their own ground: what stood in a ramp\'s way is put away while the ramp is there', () => {
  fresh();
  const o = first((T, o) => o.type === 'hayBale' && !o.stacked);
  const tree = props.trees.trees.find((t) => t.species === 'manuka' && t.collider);
  const ramps = [{ kind: 'kicker', x: o.x0 - 6, z: o.z0, dx: 1, dz: 0, L: 12, W: 6, lip: 0.3 }, { kind: 'kicker', x: tree.x - 5, z: tree.z, dx: 1, dz: 0, L: 10, W: 6, lip: 0.3 }];
  assert.equal(props.keepOff(ramps), true);
  assert.ok(o.off && o.gone && o.collider.broken, 'the bale is gone');
  assert.ok(tree.off && tree.collider.broken, 'and so is the sapling');
  props.tyre = tyreAt(o.x0, o.z0, true);
  step(3);
  assert.ok(!events.some((e) => e.type === 'burn' && Math.hypot(e.x - o.x0, e.z - o.z0) < 0.5), 'and cannot be set alight');
  const far = props.stuff.list.find((q) => Math.hypot(q.x0 - o.x0, q.z0 - o.z0) > 60 && Math.hypot(q.x0 - tree.x, q.z0 - tree.z) > 60 && q.collider);
  assert.ok(!far.off && !far.collider.broken, 'everything else stays');
  props.reset();
  assert.ok(o.off && o.collider.broken && tree.off && tree.collider.broken, 'a new run does not bring them back');
  assert.equal(props.keepOff(ramps), false, 'the same ramps again change nothing');
  assert.equal(props.keepOff(null), true);
  assert.ok(!o.off && !o.gone && !o.collider.broken && !tree.off && !tree.collider.broken, 'back when the ramps go');
  // (what was taken away for good to make room for a stage added later stays away)
  assert.equal(props.stuff.list.filter((q) => q.off && !q.never && !q.out).length +      // (out: put away for this roll, roam.js)
    props.trees.trees.filter((t) => t.off && !t.never).length, 0);
});

test('only what is near is drawn: the junk is switched off by distance', () => {
  let worst = 0;
  for (const site of terrain.launchSites) {
    props.stuff.cull(site.position.x, site.position.z, site.position.x, site.position.z);
    let calls = 0, tris = 0;
    props.stuff.group.traverse((m) => { if (m.isInstancedMesh && m.visible && m.count > 0) { calls++; const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * m.count; } });
    worst = Math.max(worst, calls);
    assert.ok(calls <= 150, `${site.id}: ${calls} draw calls of junk`);
    assert.ok(tris <= 60000, `${site.id}: ${tris} triangles of junk`);
  }
  assert.ok(worst > 10, 'and something is always in sight');
});

test('a throw down each new stage runs clean and hits something', () => {
  for (const site of terrain.launchSites.filter((s) => s.theme)) {
    const seen = [];
    props.onEvent = (type, d) => { if (type === 'stuff') seen.push(d.kind); };
    const runs = simulateThrows(terrain, props, site, { wheels: [['truck', 'truckSteel', 1], ['car', 'steel', 1]], aims: [0, 0.15], seconds: 70 });
    for (const r of runs) {
      for (const p of r.path) assert.ok(Number.isFinite(p[0] + p[1] + p[2]), `${site.id}: ${r.wheel} went missing`);
      assert.ok(r.dist > 60, `${site.id}: ${r.wheel} rolled ${r.dist.toFixed(0)} m`);
    }
    assert.ok(seen.length >= 1, `${site.id}: hit ${seen.length} things (${[...new Set(seen)].join(', ')})`);
  }
  props.onEvent = (type, data) => events.push({ type, ...data });
});
