// Ramps: the giant ski jump and kickers. Run: node --test tests/ramps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { RampSet, launchRampDef, launchReach } from '../js/world/ramps.js';
import { RAMP_DATA } from '../js/world/rampData.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';
import { throwLimits } from '../js/physics/throw.js';
import { Scoring } from '../js/game/scoring.js';
import { Session } from '../js/net/session.js';

const terrain = new Terrain();

test('every launch spot has a ski jump (and kickers where there is room), on dry land', () => {
  for (const site of terrain.launchSites) {
    const defs = RAMP_DATA[site.id];
    // (a short, steep spot like the gully may have room for the ski jump only)
    assert.ok(defs && defs.length >= 1, `${site.id}: ${defs ? defs.length : 0} ramps`);
    assert.ok(defs.length <= 10, `${site.id}: only a few ramps`);
    assert.equal(defs.filter((d) => d.kind === 'ski').length, 1, `${site.id} has one ski jump`);
    for (const d of defs) {
      assert.ok(!terrain.groundAt(d.x, d.z).isWater);
      assert.ok(Math.abs(Math.hypot(d.dx, d.dz) - 1) < 0.02);
      assert.ok(d.lip > 0 && d.lip < 0.4, 'a sensible lip angle');
      assert.ok(d.L >= 7 && d.L <= 36 && d.W >= 5);
    }
    const ski = defs.find((d) => d.kind === 'ski');
    const far = Math.hypot(ski.x - site.position.x, ski.z - site.position.z);
    assert.ok(far > launchReach(site) + 3 && far < 70, `${site.id}: the ski jump starts a short way down, past the launch ramp (${far.toFixed(0)} m)`);
  }
});

test('switching ramps on changes the surface only where they stand, and off restores the hill exactly', () => {
  const site = terrain.launchSites[0];
  const probe = [];
  for (let i = 0; i < 400; i++) probe.push([site.position.x + ((i * 37) % 200) - 100, site.position.z - ((i * 53) % 300)]);
  const plain = probe.map(([x, z]) => terrain.heightAt(x, z));
  const set = new RampSet(terrain, RAMP_DATA[site.id]);
  terrain.setRamps(set);
  let raised = 0;
  probe.forEach(([x, z], i) => {
    const h = terrain.heightAt(x, z);
    assert.ok(h >= plain[i] - 1e-9, 'a ramp never lowers the ground');
    assert.equal(terrain.groundHeightAt(x, z), plain[i], 'the hill itself is untouched');
    if (h > plain[i] + 0.01) raised++;
  });
  assert.ok(raised > 0, 'some probe points are on a ramp');
  terrain.setRamps(null);
  probe.forEach(([x, z], i) => assert.equal(terrain.heightAt(x, z), plain[i]));
});

test('the ramp surface has no steps, and its normals match its slope', () => {
  for (const site of terrain.launchSites) {
    const set = new RampSet(terrain, RAMP_DATA[site.id]);
    terrain.setRamps(set);
    const o = {};
    for (const r of set.ramps) {
      let worst = 0;
      for (let x = r.minX - 1; x < r.maxX + 1; x += 0.37) for (let z = r.minZ - 1; z < r.maxZ + 1; z += 0.1) {
        const extra = Math.abs(terrain.heightAt(x, z + 0.1) - terrain.heightAt(x, z)) - Math.abs(terrain.groundHeightAt(x, z + 0.1) - terrain.groundHeightAt(x, z));
        if (extra > worst) worst = extra;
      }
      // the steepest part is the corner where the 68° back bank meets a 66° side bank: 33 cm of height per 10 cm
      assert.ok(worst < 0.37, `${site.id} ramp ${r.index}: jump of ${(worst * 100).toFixed(0)} cm over 10 cm`);
      for (let s = 1.5; s < r.L - 0.5; s += 1.3) {
        // a little off the centre line: the entry edge is stored every 0.5 m across, and a difference taken exactly
        // on one of those joins would straddle it
        const x = r.x + r.dx * s - r.dz * 0.2, z = r.z + r.dz * s + r.dx * 0.2;
        terrain.sample(x, z, o);
        assert.ok(Math.abs(Math.hypot(o.nx, o.ny, o.nz) - 1) < 1e-6);
        assert.equal(o.h, terrain.heightAt(x, z));
        // only where the deck is clearly above the hill (at the entry the two cross, and a difference straddles the join)
        if (o.ground.id !== 'ramp' || o.h - terrain.groundHeightAt(x, z) < 0.25) continue;
        const e = 0.02, gx = (terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e), gz = (terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e)) / (2 * e);
        const inv = 1 / Math.hypot(gx, gz, 1);
        assert.ok(Math.hypot(o.nx + gx * inv, o.ny - inv, o.nz + gz * inv) < 0.05, 'normal matches the slope');
      }
      assert.ok(r.lipHeight > 0.4, `${site.id} ramp ${r.index} lip stands ${r.lipHeight.toFixed(1)} m above the hill`);
    }
    assert.ok(set.triangles > 0 && set.triangles < 12000, 'cheap to draw');
    terrain.setRamps(null);
  }
});

test('a tyre bowled at the ski jump flies off it, and nothing blows up', () => {
  const site = terrain.launchSites[0];
  const fly = (on, tyre) => {
    // (as in the game: from the launch ramp, pointing dead ahead)
    terrain.setRamps(new RampSet(terrain, [launchRampDef(site, 0), ...(on ? RAMP_DATA[site.id] : [])]));
    const spec = buildWheelSpec(...tyre), lim = throwLimits(spec);
    const b = new TyreBody(spec);
    const stand = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z), z: site.position.z };
    b.applyThrow({ power: 0.9, aimYaw: 0, loft: lim.canLift ? 0.06 : 0, tilt: 0, yawOffset: 0, spin: 0.8, position: stand, heading: site.heading, terrain });
    let maxUp = 0, usedRamp = false, maxSpeed = 0;
    for (let i = 0; i < 60 * 12; i++) {
      b.step(1 / 60, terrain, null);
      assert.ok(Number.isFinite(b.position.y) && Number.isFinite(b.velocity.x));
      if (b.ground && b.ground.rampKind === 'ski') usedRamp = true;
      maxUp = Math.max(maxUp, b.stats.heightAboveGround || 0); maxSpeed = Math.max(maxSpeed, b.stats.speed);
    }
    terrain.setRamps(null);
    return { maxUp, usedRamp, maxSpeed };
  };
  for (const tyre of [['car', 'steel', 1], ['truck', 'truckSteel', 1], ['roadBike', 'bikeSpoked', 0]]) {
    const off = fly(false, tyre), on = fly(true, tyre);
    assert.ok(on.usedRamp, `${tyre[0]} rolled onto the ski jump`);
    assert.ok(on.maxUp > 5, `${tyre[0]} got ${on.maxUp.toFixed(1)} m of air off it`);
    assert.ok(on.maxUp > off.maxUp, 'more air than the plain hill gives in the same time');
    assert.ok(on.maxSpeed < 60, 'no silly speeds');
  }
});

test('scoring: flying off a ramp scores once per ramp', () => {
  const sc = new Scoring({ tyreSpec: { mass: 18 }, site: { id: 'trig' } });
  sc.start(); sc.update(0.1, { distance: 50 });
  assert.equal(sc.onRamp({ index: 0, kind: 'ski' }).points, 250);
  assert.equal(sc.onRamp({ index: 0, kind: 'ski' }), null);
  assert.equal(sc.onRamp({ index: 2, kind: 'kicker' }).points, 100);
  const res = sc.finish({ distance: 50 });
  assert.equal(res.lines.find((l) => /ramp/i.test(l.label)).points, 350);
});

test('two players: the host\'s Ramps switch reaches the joiner with the spot', async () => {
  const mk = () => ({ onOpen: null, onMessage: null, onClose: null, open: false, other: null,
    host() { return Promise.resolve({ port: 1, ips: [] }); },
    join() { this.open = true; this.other.open = true; this.other.onOpen('p'); this.onOpen('p'); return Promise.resolve(); },
    send(m) { const o = this.other, c = JSON.parse(JSON.stringify(m)); queueMicrotask(() => o.open && o.onMessage(c)); }, close() { this.open = false; } });
  const a = mk(), b = mk(); a.other = b; b.other = a;
  const got = [];
  const noTimers = { setInterval: () => 0, clearInterval: () => {} };
  const host = new Session(a, {}, noTimers), join = new Session(b, { onStartAim: (s) => got.push(s) }, noTimers);
  await host.host(1); await join.join('x', 1);
  await new Promise((r) => setTimeout(r, 5));
  host.setSite('trig', true);
  host.setReady({ tyreId: 'car', sizeIndex: 1, rimId: 'none' }); join.setReady({ tyreId: 'mtb', sizeIndex: 0, rimId: 'none' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(got.length, 1);
  assert.equal(got[0].ramps, true); assert.equal(got[0].siteId, 'trig');
  assert.equal(join.ramps, true);
});

test('area kickers (Fuji): built into the ground from the terrain, found by the grid, and none on top of a stage ramp (1.29)', async () => {
  const { areaRampDefs } = await import('../js/world/ramps.js');
  const t = new Terrain();
  const fake = { features: [{ type: 'kicker', x: 0, z: 0, dx: 0, dz: -1, L: 8, W: 7, lip: 0.45 }, { type: 'kicker', x: 300, z: 200, dx: 1, dz: 0, L: 7, W: 7, lip: 0.4 }] };
  const stage = [{ kind: 'kicker', x: 300, z: 205, dx: 0, dz: -1, L: 8, W: 6, lip: 0.4 }];
  const defs = areaRampDefs(fake, stage);
  assert.equal(defs.length, 1, 'the one beside a stage ramp is dropped');
  assert.ok(defs[0].area && defs[0].x === 0);
  const rs = new RampSet(t, defs);
  // along the kicker the surface rises toward the lip and stands above the hill there
  const H = (x, z) => rs.heightAt(x, z, t.heightAt(x, z));
  const a = H(0, -0.5), m = H(0, -4), lip = H(0, -7.9);
  assert.ok(Number.isFinite(a) && Number.isFinite(lip), `${a} ${lip}`);
  assert.ok(lip - t.heightAt(0, -7.9) > m - t.heightAt(0, -4) && m - t.heightAt(0, -4) > a - t.heightAt(0, -0.5) - 1e-9, `rises toward the lip: ${a} ${m} ${lip}`);
  assert.ok(lip > t.heightAt(0, -7.9) + 0.3, 'the lip stands proud of the hill');
  assert.ok(rs.rampAt(0, -4) === 0 && rs.rampAt(60, 60) === -1, 'found where it is, not elsewhere');
  // (behind its foot, beside it and far off, the hill is the hill)
  for (const [x, z] of [[60, 60], [0, 30], [20, -4], [-20, -4]]) assert.equal(H(x, z), t.heightAt(x, z), `the hill at ${x}, ${z} is untouched`);
});
