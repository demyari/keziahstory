// The launch ramp's steepness, chosen on the aim screen. Run: node --test tests/rampLevel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { RampSet, launchRampDef, rampLevel, RAMP_LEVELS, RAMP_NORMAL, LAUNCH } from '../js/world/ramps.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { cleanSample } from '../js/net/playout.js';
import { rampsTakeMedals, runCounts } from '../js/data/spotMedals.js';

const terrain = new Terrain();
const site = terrain.launchSites[0];

test('ramp levels: five of them, Normal is the ramp as it always was', () => {
  assert.equal(RAMP_LEVELS.length, 5);
  assert.equal(RAMP_LEVELS[RAMP_NORMAL].id, 'normal');
  const a = launchRampDef(site, 0), b = launchRampDef(site, 0, site.launch || {}, RAMP_NORMAL);
  assert.deepEqual(a, b);
  assert.equal(a.H, (site.launch && site.launch.H) ?? LAUNCH.H);
  // every step up is higher and no longer
  for (let i = 1; i < RAMP_LEVELS.length; i++) {
    const lo = launchRampDef(site, 0, {}, i - 1), hi = launchRampDef(site, 0, {}, i);
    assert.ok(hi.H > lo.H && hi.L <= lo.L, `level ${i} is steeper than ${i - 1}`);
    assert.ok(hi.H / hi.L > lo.H / lo.L);
  }
});

test('ramp level from anything: whole numbers 0..4 or a name, Normal otherwise', () => {
  assert.equal(rampLevel(0), 0);
  assert.equal(rampLevel(4), 4);
  assert.equal(rampLevel('3'), 3);
  assert.equal(rampLevel('steep'), 3);
  assert.equal(rampLevel(' Vsteep '), 4);
  assert.equal(rampLevel(9), 4);
  assert.equal(rampLevel(-3), 0);
  assert.equal(rampLevel(1.6), 2);
  for (const bad of [undefined, null, '', 'banana', NaN, Infinity, {}, [], true]) assert.equal(rampLevel(bad), RAMP_NORMAL, String(bad));
});

test('a steeper ramp stands higher and sends a tyre let go on it down faster', () => {
  const roll = (level) => {
    const rs = new RampSet(terrain, [launchRampDef(site, 0, site.launch || {}, level)]);
    terrain.setRamps(rs);
    const top = terrain.heightAt(site.position.x, site.position.z);
    const b = new TyreBody(buildWheelSpec('car', 'steel', 1));
    b.applyThrow({ power: 0, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: site.position.x, y: top, z: site.position.z }, heading: site.heading, terrain });
    const r0 = rs.ramps[0];
    let at30 = 0;
    for (let i = 0; i < 60 * 10 && !at30; i++) {
      b.step(1 / 60, terrain, null);
      assert.ok(Number.isFinite(b.position.y) && Number.isFinite(b.velocity.x));
      const s = (b.position.x - r0.x) * r0.dx + (b.position.z - r0.z) * r0.dz;
      if (s > 30) at30 = Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z);      // (the same place for every level)
    }
    terrain.setRamps(null);
    return { top: top - terrain.heightAt(site.position.x, site.position.z), at30 };
  };
  const runs = RAMP_LEVELS.map((_, i) => roll(i));
  for (let i = 1; i < runs.length; i++) assert.ok(runs[i].top > runs[i - 1].top + 1, `level ${i} platform ${runs[i].top.toFixed(1)} m above the hill`);
  const say = runs.map((r) => r.at30.toFixed(1)).join(', ');
  assert.ok(runs[0].at30 > 5, `even the low ramp gets a tyre going (${say} m/s)`);
  assert.ok(runs[0].at30 < runs[RAMP_NORMAL].at30 && runs[RAMP_NORMAL].at30 < runs[4].at30, `low < normal < very steep, 30 m down (${say} m/s)`);
  assert.ok(runs[4].at30 > runs[0].at30 * 1.15, `a real difference between the ends (${say} m/s)`);
  assert.ok(runs[4].at30 < 30, 'no silly speeds off the steepest');
});

test('two players: their ramp level is range-checked on the way in', () => {
  const base = { k: 1, p: [0, 0, 0], v: [0, 0, 0], w: [0, 0, 0], q: [0, 0, 0, 1] };
  assert.equal(cleanSample({ ...base, rl: 3 }).rl, 3);
  assert.equal(cleanSample({ ...base, rl: 0 }).rl, 0);
  for (const bad of [5, -1, 2.5, '3', null, NaN, 1e9]) assert.equal(cleanSample({ ...base, rl: bad }).rl, -1, String(bad));
  assert.equal(cleanSample(base).rl, -1, 'an older phone says nothing: not a level');
});

test('steeper than normal is just for fun: no medals or records; lower ramps still count', () => {
  for (const lv of [0, 1, 2]) assert.equal(rampsTakeMedals(false, site, lv), false, `level ${lv}`);
  for (const lv of [3, 4]) assert.equal(rampsTakeMedals(false, site, lv), true, `level ${lv}`);
  assert.equal(rampsTakeMedals(false, site), false, 'no level given: normal');
  assert.deepEqual(runCounts({ ramps: false, site, level: 4 }), { medals: false, goals: false });
  assert.deepEqual(runCounts({ ramps: false, site, level: 1 }), { medals: true, goals: true });
});

test('two players side by side: their ramp is rebuilt whenever it is not the level they say, stale or not', async () => {
  const { theirRampChanged } = await import('../js/world/ramps.js');
  // (review: their ramp was built from a level left over from the last round, the remembered level was then put back
  // to Normal, and a phone that really was on Normal never looked different from what was remembered)
  assert.equal(theirRampChanged({ rl: 2, a: 0 }, { rl: 2, aim: 0 }, { level: 4 }), true, 'stand built steep, they say normal');
  assert.equal(theirRampChanged({ rl: 2, a: 0 }, { rl: 2, aim: 0 }, { level: 2 }), false, 'nothing new');
  assert.equal(theirRampChanged({ rl: 3, a: 0 }, { rl: 2, aim: 0 }, { level: 2 }), true, 'a new level');
  assert.equal(theirRampChanged({ rl: -1, a: 0.2 }, { rl: 2, aim: 0 }, { level: 2 }), true, 'a new aim');
  assert.equal(theirRampChanged({ rl: -1, a: NaN }, { rl: 2, aim: 0 }, { level: 4 }), false, 'an older phone that says no level: left as it is');
  assert.equal(theirRampChanged({ rl: 2, a: 0 }, { rl: 2, aim: 0 }, null), false, 'no second stand');
});
