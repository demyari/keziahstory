// Buildings and big things give way to a fast tyre (physics/tyreBody.js, TUNING.give): once the tyre has pushed on one
// as hard as about a quarter of its speed, it falls, bursts or is bowled aside and the tyre goes on (1.26, at the
// user's request: "reduce the slow down of the tyre when hitting buildings and large objects").
// Run: node --test tests/give.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain } from '../js/world/terrain.js';
import { Props } from '../js/world/props.js';
import { TyreBody } from '../js/physics/tyreBody.js';
import { buildWheelSpec } from '../js/data/tyres.js';

const T = new Terrain(undefined, { area: 'kumano' }), P = new Props(T);

/** A car tyre rolled at 13 m/s at (x, z) from 9 m beyond r, from three sides. Speed lost to the thing: its speed
 *  1.6 s later against the same throw with the thing taken away. */
function lossInto(x, z, r, cols) {
  const out = [];
  for (const ang of [0, 2.1, 4.2]) {
    const one = (off) => {
      P.reset(); if (off) for (const c of cols) c.broken = true;
      const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
      const ax = Math.sin(ang), az = Math.cos(ang), sx = x - ax * (r + 9), sz = z - az * (r + 9);
      b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: sx, y: T.heightAt(sx, sz), z: sz }, heading: Math.atan2(ax, az), terrain: T });
      b.kick(ax * 13 - b.velocity.x, 0, az * 13 - b.velocity.z);
      for (let i = 0; i < 96; i++) { b.step(1 / 60, T, P); P.update(1 / 60); }
      return Math.hypot(b.vx, b.vz);
    };
    out.push(one(true) - one(false));
  }
  P.reset();
  return out;
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

test('a car tyre at 13 m/s through a farmhouse keeps most of its speed (it lost about 4 m/s before 1.26)', () => {
  const houses = P.wrecks.list.filter((w) => /farmhouse/i.test(w.name)).slice(0, 4);
  assert.ok(houses.length >= 3);
  const loss = houses.flatMap((w) => { const c = w.colliders[0]; return lossInto(c.cx, c.cz, Math.max(c.hx, c.hz), w.colliders); });
  assert.ok(mean(loss) < 2.5, `speed lost through a farmhouse: ${loss.map((v) => v.toFixed(1)).join(' ')}`);
  assert.ok(houses.every((w) => !w.down), 'and they stand again for the next roll');
});

test('big things that move (a hay bale, a vending machine) are bowled aside, not walls', () => {
  // on the cleared launch lane of the first spot, one at a time, 26 m in front of a car tyre thrown at 13 m/s down the line (it has landed and slowed to about 8 by then)
  // (1.25: a hay bale cost a car tyre 3.2 m/s of 8 and a vending machine 7.5; with the give-way 2.1 and 1.8)
  const fl = P.fallLines[0], at = (s) => fl.reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a));
  const p0 = at(8), p1 = at(30), L = Math.hypot(p1.x - p0.x, p1.z - p0.z), ax = (p1.x - p0.x) / L, az = (p1.z - p0.z) / L;
  const ox = p0.x + ax * 26, oz = p0.z + az * 26;
  for (const type of ['hayBale', 'vendingMachine']) {
    const o = P.stuff.add(type, ox, oz, Math.atan2(ax, az));
    const one = (off) => {
      P.reset(); o.collider.broken = off;
      const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
      b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: p0.x, y: T.heightAt(p0.x, p0.z), z: p0.z }, heading: Math.atan2(ax, az), terrain: T });
      b.kick(ax * 13 - b.velocity.x, 0, az * 13 - b.velocity.z);
      let touched = false;
      for (let i = 0; i < 240; i++) { b.step(1 / 60, T, P); P.update(1 / 60); if (Math.hypot(b.position.x - ox, b.position.z - oz) < 1.2) touched = true; }
      return { v: Math.hypot(b.vx, b.vz), touched };
    };
    const hit = one(false), clear = one(true);
    assert.ok(hit.touched, `${type}: the tyre reached it`);
    assert.ok(clear.v - hit.v < 2.8, `${type}: speed lost ${(clear.v - hit.v).toFixed(1)} m/s (${clear.v.toFixed(1)} without it, ${hit.v.toFixed(1)} with)`);
    o.off = true; o.collider.broken = true; P.stuff.list.splice(P.stuff.list.indexOf(o), 1);
  }
  P.reset();
});

test('watching (two-player), nothing gives way by itself: the thrower\'s phone says what broke', () => {
  P.reset(); P.puppet = true;
  try {
    const w = P.wrecks.list[0], c = w.colliders[0];
    assert.equal(c.onGive(c, 1, 0, 12), false);
    assert.equal(w.down, false);
    const o = P.stuff.list.find((q) => q.collider && q.collider.onGive && q.T.smash);
    assert.equal(o.collider.onGive(o.collider, 1, 0, 12), false);
    assert.equal(o.gone || false, false);
  } finally { P.puppet = false; P.reset(); }
});

test('a slow tyre does not get the give-way: under 4 m/s a house is a wall', () => {
  const w = P.wrecks.list.find((q) => /farmhouse/i.test(q.name)), c = w.colliders[0];
  P.reset();
  const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
  const ax = -Math.sin(c.yaw), az = -Math.cos(c.yaw), sx = c.cx + ax * (c.hz + 3), sz = c.cz + az * (c.hz + 3);
  b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: sx, y: T.heightAt(sx, sz), z: sz }, heading: Math.atan2(-ax, -az), terrain: T });
  b.kick(-ax * 3 - b.velocity.x, 0, -az * 3 - b.velocity.z);
  for (let i = 0; i < 120; i++) { b.step(1 / 60, T, P); P.update(1 / 60); }
  assert.equal(w.down, false);
  P.reset();
});

test('trees give way like buildings: a car tyre at 13 m/s that reaches a big tree fells it and keeps most of its speed', () => {
  // (1.26, the user: "trees need to be the same as buildings. The game's supposed to be fun." Before: a car tyre at
  // 14 m/s lost up to 6 m/s into a nikau or a macrocarpa and bounced off; only the smallest trees ever fell)
  P.reset();
  // (the biggest trees standing on level ground: 9 m up a Fuji slope a car tyre thrown at 13 m/s arrives at 2 m/s, which
  // is the hill's doing, not the tree's; 1.28 moved Kumano onto Mount Fuji's flank, where nearly everything slopes)
  const level = (t) => Math.hypot(T.heightAt(t.x + 6, t.z) - T.heightAt(t.x - 6, t.z), T.heightAt(t.x, t.z + 6) - T.heightAt(t.x, t.z - 6)) / 12 < 0.06;
  const big = P.trees.trees.filter((t) => !t.S.bush && t.fellJ && level(t)).sort((a, b) => b.fellJ - a.fellJ).slice(0, 4);
  assert.ok(big.length >= 3);
  const loss = [], notes = [];
  let felled = 0;
  for (const t of big) for (const ang of [0, 2.1, 4.2]) {
    const ax = Math.sin(ang), az = Math.cos(ang), sx = t.x - ax * (t.r + 9), sz = t.z - az * (t.r + 9);
    const one = (off) => {
      P.reset(); t.collider.broken = off;
      const b = new TyreBody(buildWheelSpec('car', 'carAlloy', 1));
      b.applyThrow({ power: 0.5, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, position: { x: sx, y: T.heightAt(sx, sz), z: sz }, heading: Math.atan2(ax, az), terrain: T });
      b.kick(ax * 13 - b.velocity.x, 0, az * 13 - b.velocity.z);
      let touched = false;
      for (let i = 0; i < 96; i++) { b.step(1 / 60, T, P); P.update(1 / 60); if (Math.hypot(b.position.x - t.x, b.position.z - t.z) < t.r + 0.6) touched = true; }
      return { v: Math.hypot(b.vx, b.vz), touched, felled: t.felled };
    };
    const clear = one(true), hit = one(false);
    if (!hit.touched) continue;
    loss.push(clear.v - hit.v);
    notes.push(`${t.species}${hit.felled ? '' : ' STOOD'} ${(clear.v - hit.v).toFixed(1)}`);
    if (hit.felled) felled++;
  }
  assert.ok(loss.length >= 4, `the tyre reached a tree in only ${loss.length} throws`);
  // (a glancing brush, under 4 m/s into the trunk, is not a hit hard enough to fell it, as with a building)
  assert.ok(felled >= loss.length * 0.75, `felled in ${felled} of ${loss.length}: ${notes.join(', ')}`);
  assert.ok(mean(loss) < 2.5, `speed lost into a big tree: ${notes.join(', ')}`);
  P.puppet = true;
  try { const t = big[0]; P.reset(); assert.equal(t.collider.onGive ? t.collider.onGive(t.collider, 1, 0, 12) : false, false, 'watching: the thrower says what fell'); assert.equal(t.felled, false); }
  finally { P.puppet = false; P.reset(); }
});

test('a milk tanker that has already jack-knifed is in the way again: the next fast tyre does not pass through it (1.26 review)', () => {
  const o = P.stuff.list.find((q) => q.T.jack && q.T.jack.main) || P.stuff.add('tankerTrailer', 0, 0, 0);
  P.reset();
  assert.equal(P.stuff._give(o, 1, 0, 12), true, 'the first fast hit jack-knifes it');
  assert.ok(o.jk, 'jack-knifed');
  assert.equal(P.stuff._give(o, 1, 0, 12), false, 'a second fast hit meets a solid tanker');
  P.reset();
});
