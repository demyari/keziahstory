// Two-player, taking turns: the faults a third independent review found (in the fixes for the second one), each as a
// test that failed before its fix. The scenes are the reviewer's own proofs. Unlike the earlier files, these put the
// hill's events through the real Scoring with the game's own rule for whose they are, because that is where the
// earlier tests were blind: they looked at whether an event carried an award, not at whether it scored.
// Run: node --test tests/propsync-review3.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { Scoring } from '../js/game/scoring.js';
import { cleanEvent } from '../js/net/playout.js';
import { mulberry32 } from '../js/world/terrain/noise.js';
import * as sync from '../js/net/propSync.js';

const { Trail, replayContacts } = sync;
const terrain = new Terrain();
const B = new Props(terrain, 1), S = B.stuff;
const newStats = () => ({ sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 });
/** The other phone says this happened to that thing. */
const told = (o, w = 'boom', a = [0, 0, 0]) => sync.applyOutcome(B, cleanEvent({ e: 'o', k: 1, ...sync.cleanOutcome({ ty: 's', id: o.id, w, a }) }), newStats());
/** What main.js does with an event from the hill (propEvent): mine unless watching or told; mine goes to the scoring. */
function wire(log) {
  const scoring = new Scoring({ tyreSpec: { mass: 20 }, site: {}, onAward: null });
  scoring.start();
  B.onEvent = (type, data) => {
    const mine = !B.puppet && !data.told;
    const aw = mine ? scoring.onPropEvent(type, data) : null;
    log.push({ type, id: data.id, what: data.what, told: !!data.told, scored: aw ? aw.points : 0, label: aw ? aw.label : '' });
  };
  return scoring;
}
/** The second thrower lets go, as main.js release() does. */
const letGo = () => { if (B.puppet) { B.puppet = false; B.disownFires(); } };
const fresh = (puppet) => { B.onEvent = null; B.tyre = null; B.reset(); B.puppet = puppet; };
const giant = () => S.list.find((q) => q.T.topple && !q.off && !q.gone && !q.fell);
const scoredOf = (log) => log.filter((e) => e.scored).map((e) => `${e.type}${e.what ? ':' + e.what : ''} +${e.scored} "${e.label}"`);
const run = (secs) => { for (let i = 0; i < 60 * secs; i++) B.update(1 / 60); };

// ---------------------------------------------------------------------------------------------- F1

test('their toppling thing lands on an animal after I have let go: it bursts, and I am paid nothing for it', () => {
  for (const kind of ['sheep', 'cow', 'pig']) {
    const got = {};
    for (const whose of ['theirs', 'mine']) {
      fresh(whose === 'theirs');
      const o = giant(), beast = B.animals.list.find((a) => a.kind === kind && !a.hidden && !a.night && !a.dead && (a.S.popSpeed || Number.isFinite(a.S.popDv)));
      assert.ok(beast, 'a ' + kind + ' that bursts');
      beast.x = o.x + 4.5; beast.z = o.z;
      if (whose === 'theirs') { told(o, 'topple', [1, 0, 0]); letGo(); } else S._fall(o, 1, 0);
      const log = []; wire(log);
      for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
      B.update(1 / 60);
      const pop = log.find((e) => /Pop$/.test(e.type));
      assert.ok(pop, `${kind}: it burst (${whose})`);
      got[whose] = pop.scored;
    }
    assert.equal(got.theirs, 0, `${kind}: their toppling thing, my score`);
    assert.ok(got.mine > 0, `${kind}: my own toppling thing still scores (${got.mine})`);
  }
});

test('... and an animal too big to burst is only shoved by it: not my hit either; my own tyre hitting it afterwards is', () => {
  for (const kind of ['bull', 'person']) {
    fresh(true);
    const o = giant(), beast = B.animals.list.find((a) => a.kind === kind && !a.hidden && !a.night && !a.dead);
    assert.ok(beast, 'a ' + kind);
    beast.x = o.x + 4.5; beast.z = o.z;
    told(o, 'topple', [1, 0, 0]); letGo();
    const log = []; wire(log);
    for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
    run(0.1);
    const hit = log.find((e) => /Hit$/.test(e.type));
    assert.ok(hit, kind + ': it was shoved');
    assert.equal(hit.scored, 0, `${kind}: shoved by their thing, scored "${hit.label}"`);
    // two seconds later my own tyre runs into the same animal: that one is mine
    run(2);
    log.length = 0;
    const c = beast.collider, J = beast.S.mass * 3;
    c.onContact({ impulse: J, force: 0, dt: 0.001, relSpeed: 10, penetration: 0.05, point: { x: beast.x - 0.3, y: beast.cy, z: beast.z }, normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 10, y: 0, z: 0 }, collider: c });
    run(0.1);
    const mine = log.find((e) => /Hit$|Charge$/.test(e.type) && e.scored > 0);
    assert.ok(mine, `${kind}: my own hit scores (events: ${log.map((e) => e.type + ':' + e.scored).join(' ')})`);
  }
});

test('... and if my own tyre hits it in the very frame their thing shoved it, the knock is mine', () => {
  fresh(false);
  const beast = B.animals.list.find((a) => a.kind === 'bull' && !a.hidden && !a.night && !a.dead);
  const log = []; wire(log);
  B.animals.crush(beast.x - 3, beast.z, beast.x + 3, beast.z, 1.3, true);      // their thing comes down on it
  assert.equal(beast.nsHit, true);
  const c = beast.collider;
  c.onContact({ impulse: beast.S.mass * 3, force: 0, dt: 0.001, relSpeed: 10, penetration: 0.05, point: { x: beast.x - 0.3, y: beast.cy, z: beast.z }, normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 10, y: 0, z: 0 }, collider: c });
  run(0.1);
  const hit = log.find((e) => /Hit$/.test(e.type));
  assert.ok(hit && hit.scored > 0, 'my tyre hit it: ' + JSON.stringify(hit));
});

// ---------------------------------------------------------------------------------------------- F2

test('somebody runs out of a portaloo their explosion threw: seen, heard, and not my 350 points', () => {
  const got = {};
  for (const whose of ['theirs', 'mine']) {
    fresh(whose === 'theirs');
    const loo = S.list.find((q) => q.inside && !q.off && !q.gone), bang = S.list.find((q) => q.T.boom && !q.off && !q.gone && q.collider);
    bang.x = loo.x + 2; bang.z = loo.z; S._sync(bang);
    bang.fuse = 0.4; S._wake(bang);                  // lit by a chain: theirs (still on its fuse when I let go), or my own
    letGo();
    const log = []; wire(log);
    run(1.5);
    const ran = log.find((e) => e.type === 'looRun');
    assert.ok(ran, 'they ran out (' + whose + ')');
    got[whose] = log.filter((e) => e.scored).reduce((s, e) => s + e.scored, 0);
    if (whose === 'theirs') assert.deepEqual(scoredOf(log), [], 'nothing of their chain is mine');
  }
  assert.ok(got.mine >= 350, `my own chain doing the same pays (${got.mine})`);
});

test('... the same when their toppling thing lands on the portaloo', () => {
  fresh(true);
  const o = giant(), loo = S.list.find((q) => q.inside && !q.off && !q.gone);
  loo.x = o.x + 3; loo.z = o.z; S._sync(loo);
  told(o, 'topple', [1, 0, 0]); B.update(1 / 60); letGo();
  const log = []; wire(log);
  for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
  run(0.5);
  assert.ok(log.some((e) => e.type === 'looRun'), 'they ran out');
  assert.deepEqual(scoredOf(log), []);
});

test('the last stump of a set knocked out by their toppling thing: no HOWZAT for me', () => {
  fresh(true);
  const o = giant(), stump = S.list.find((q) => q.set && q.T.setAward && !q.off);
  for (const q of stump.set.slice(0, -1)) told(q, 'smash');          // their tyre took the first two while I watched
  const last = stump.set[stump.set.length - 1];
  last.x = o.x + 3; last.z = o.z;
  told(o, 'topple', [1, 0, 0]); B.update(1 / 60); letGo();
  const log = []; wire(log);
  for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
  B.update(1 / 60);
  assert.ok(last.gone, 'the last one went');
  assert.ok(log.some((e) => e.what === 'set'), 'the set was announced');
  assert.deepEqual(scoredOf(log), []);
});

// ---------------------------------------------------------------------------------------------- F3

const tyreOn = (o) => ({ x: o.x, y: o.base + 0.45, z: o.z, r: 0.4, vx: 6, vz: 0, speed: 20, onFire: false });

test('a cow pat that was under their toppled thing still pays me when my own tyre goes through it', () => {
  const got = {};
  for (const whose of ['theirs toppled over it', 'nothing toppled']) {
    fresh(true);
    const o = giant();
    const zone = S.list.find((q) => q.T.zone && !q.T.body && !q.off && !q.gone && ((q.T.awards && q.T.awards.zone) || q.T.award) && !q.T.zone.hmin && !q.T.zone.minSpeed);
    zone.x = o.x + 3; zone.z = o.z; zone.base = terrain.heightAt(zone.x, zone.z);
    if (whose.startsWith('theirs')) { told(o, 'topple', [1, 0, 0]); for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60); }
    letGo();
    const log = []; wire(log);
    B.tyre = tyreOn(zone);
    run(0.1);
    const z = log.find((e) => e.type === 'stuff' && e.what === 'zone');
    assert.ok(z, 'the tyre went through it (' + whose + ')');
    got[whose] = z.scored;
    B.tyre = null;
  }
  assert.ok(got['nothing toppled'] > 0);
  assert.equal(got['theirs toppled over it'], got['nothing toppled'], 'my own tyre, my own points');
});

test('a blast does not change whose a thing already on a fuse is, either way', () => {
  const bangers = () => S.list.filter((q) => q.T.boom && !q.off && !q.gone && q.collider && Number.isFinite(q.T.mass) && ((q.T.awards && q.T.awards.boom) || q.T.award));
  for (const dir of ['mine shoved by theirs', 'theirs shoved by mine']) {
    fresh(false);
    const [a, b] = bangers();
    b.x = a.x + 2; b.z = a.z; S._sync(b);
    const log = []; wire(log);
    if (dir.startsWith('mine')) { b.fuse = 5; b.ns = false; S._wake(b); told(a, 'boom'); assert.equal(b.ns, false, 'my fused drum stays mine'); }
    else { b.fuse = 5; b.ns = true; S._wake(b); S._boom(a); assert.equal(b.ns, true, 'their fused drum stays theirs'); }
    b.fuse = 0.05; b.state = 'rest'; b.vx = b.vy = b.vz = 0; b.Jx = b.Jy = b.Jz = 0; b.collider.broken = false;
    run(0.4);
    const boom = log.find((e) => e.type === 'stuff' && e.what === 'boom' && e.id === 'st' + b.id);
    assert.ok(boom, 'it went off');
    if (dir.startsWith('mine')) assert.ok(boom.scored > 0, 'and scored for me'); else assert.equal(boom.scored, 0, 'and did not score for me');
  }
});

test('a thing their blast nudged, long at rest, pays me when a giant thing my own tyre pushed over lands on it', () => {
  const got = {};
  for (const whose of ['nudged by their blast', 'never touched']) {
    fresh(true);
    const o = giant();
    const under = S.list.find((q) => q !== o && q.collider && Number.isFinite(q.T.mass) && q.T.mass > 40 && !q.T.boom && !q.T.squash && !q.T.smash && !q.T.rocket && !q.inside && !q.group && !q.off && !q.gone && q.T.award);
    const bang = S.list.find((q) => q.T.boom && !q.off && !q.gone && q.collider && q !== under);
    under.x = o.x + 3; under.z = o.z; S._sync(under);
    if (whose.startsWith('nudged')) {
      bang.x = under.x; bang.z = under.z + (bang.T.boom.r || 5) * 0.95; S._sync(bang);
      told(bang, 'boom');
      run(8);
      under.x = o.x + 3; under.z = o.z; S._sync(under);
    }
    letGo();
    const log = []; wire(log);
    S._fall(o, 1, 0);                                  // my own tyre pushes the giant over
    for (let i = 0; i < 60 * 6 && o.fall; i++) B.update(1 / 60);
    run(0.2);
    const k = log.find((e) => e.type === 'stuff' && e.what === 'knock' && e.id === 'st' + under.id);
    assert.ok(k, 'it was knocked (' + whose + ')');
    got[whose] = k.scored;
  }
  assert.ok(got['never touched'] > 0);
  assert.equal(got['nudged by their blast'], got['never touched']);
});

test('a new round forgets whose things were: a thing whose only mark is "not mine" is clean after reset', () => {
  fresh(false);
  const zone = S.list.find((q) => q.T.zone && !q.T.body && !q.off && !q.gone);
  zone.ns = true;
  const beast = B.animals.list.find((q) => q.kind === 'bull');
  beast.nsHit = true;
  B.reset();
  assert.equal(zone.ns, false);
  assert.equal(beast.nsHit, false);
});

// ---------------------------------------------------------------------------------------------- F4

test('a watched tyre standing still between two drawn frames was still there: a late touch beside it is felt', () => {
  const tr = new Trail(); tr.push(100, 100, 50000); tr.push(100, 100, 50400);          // a 400 ms hitch on the watcher's phone
  assert.equal(tr.near(101, 100, 20, 50320, 240), true, 'it was 1 m away the whole time');
  assert.equal(tr.near(140, 100, 20, 50320, 240), false, 'but not 40 m away');
  assert.equal(tr.near(101, 100, 20, 49800, 100), false, 'and not before the first of them');
  const props = { colliders: [{ id: 1, onContact() {} }] }, st = newStats();
  replayContacts(props, [1, 10, 50, 5000, 0.02, 5, 101, 1, 100, 1, 0, 0, 0, 0, 0, 0], { x: 100, z: 100, vx: 0, vz: 0, k: 50400, trail: tr }, st, 200);
  assert.equal(st.refused, 0); assert.equal(st.contacts, 1);
  // two places a cave apart are still not a path between them
  const cave = new Trail(); cave.push(0, 0, 1000); cave.push(80, 0, 1400);
  assert.equal(cave.near(40, 0, 20, 1200, 100), false);
});

test('a touch stamped a few milliseconds ago beside where the tyre is drawn in this very frame is felt', () => {
  const c = new Trail(); let k = 70000;
  c.push(0, 0, k);                    // at the mouth of a cave (kept)
  k += 16.7; c.push(80, 0, k);        // a frame later it is drawn out of the far end; under 30 ms since the last, so not kept
  const props = { colliders: [{ id: 1, onContact() {} }] };
  const st = newStats();
  replayContacts(props, [1, 10, 50, 5000, 0.02, 5, 80.5, 1, 0, 1, 0, 0, 0, 0, 0, 0], { x: 80, z: 0, vx: 0, vz: 0, k, trail: c }, st, 4);
  assert.equal(st.refused, 0, 'half a metre from the tyre, four milliseconds late');
  // ... but "a few milliseconds" is not a way round the check: half a second late, 80 m from anywhere it was then
  const far = newStats();
  replayContacts(props, [1, 10, 50, 5000, 0.02, 5, 80.5, 1, 0, 1, 0, 0, 0, 0, 0, 0], { x: 80, z: 0, vx: 0, vz: 0, k, trail: c }, far, 500);
  assert.equal(far.refused, 1);
});

// ---------------------------------------------------------------------------------------------- rule 8

test('where a burning tyre sets the grass alight, and for how long, does not come from Math.random', async () => {
  const { Mayhem } = await import('../js/game/mayhem.js');
  const was = Math.random, got = [];
  try {
    for (const r of [0.02, 0.98]) {
      const hot = [];
      const m = { terrain, spec: { outerRadius: 0.4 }, trail: hot, trailD: 0, trailM: 0, trailN: 0, lastX: NaN, lastZ: NaN, zip: null, score: null, splat() {}, rand: mulberry32(7) };
      const x0 = 300, z0 = 300, body = { position: { x: x0, y: terrain.heightAt(x0, z0) + 0.4, z: z0 }, ground: { id: 'pasture' } };
      Math.random = () => r;
      Mayhem.prototype._trail.call(m, 1 / 60, body);
      body.position.x += 2; body.position.y = terrain.heightAt(body.position.x, z0) + 0.4;
      Mayhem.prototype._trail.call(m, 1 / 60, body);
      assert.equal(hot.length, 1, 'a patch of grass was lit');
      got.push(hot[0]);
    }
  } finally { Math.random = was; }
  assert.deepEqual({ x: got[0].x, z: got[0].z, t: got[0].t }, { x: got[1].x, z: got[1].z, t: got[1].t });
  assert.ok(got[0].t >= 4.5 && got[0].t <= 8);
});

// ---------------------------------------------------------------------------------------------- found on the way

test('a burning tyre lights the animal it hits, not one that something else knocked while the tyre was far away', () => {
  const hitBy = (how) => {
    fresh(false);
    const beast = B.animals.list.find((a) => a.kind === 'bull' && !a.hidden && !a.night && !a.dead);
    B.tyre = { x: beast.x + 300, y: beast.cy, z: beast.z, r: 0.4, vx: 0, vz: 0, speed: 0, onFire: true };
    const log = []; wire(log);
    if (how === 'crush') B.animals.crush(beast.x - 3, beast.z, beast.x + 3, beast.z, 1.3, false);      // my own toppled thing
    else {
      const c = beast.collider;
      c.onContact({ impulse: beast.S.mass * 3, force: 0, dt: 0.001, relSpeed: 10, penetration: 0.05, point: { x: beast.x - 0.3, y: beast.cy, z: beast.z }, normal: { x: 1, y: 0, z: 0 }, tyreVelocity: { x: 10, y: 0, z: 0 }, collider: c });
    }
    run(0.1);
    B.tyre = null;
    assert.ok(log.some((e) => /Hit$/.test(e.type)), how + ': it was knocked');
    return beast.fireT > 0 || !!beast.roast;
  };
  assert.equal(hitBy('tyre'), true, 'the burning tyre hit it: it catches (or roasts)');
  assert.equal(hitBy('crush'), false, 'a thing fell on it 300 m from the burning tyre: it does not');
});
