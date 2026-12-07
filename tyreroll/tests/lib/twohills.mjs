// Two copies of the hill, as two phones have them when taking turns: A is the thrower's (a real tyre rolls down it),
// B is the watcher's (told what that tyre touched and what broke, through the same checks the game uses).
import { Props } from '../../js/world/props.js';
import { TyreBody } from '../../js/physics/tyreBody.js';
import { buildWheelSpec } from '../../js/data/tyres.js';
import { throwLimits } from '../../js/physics/throw.js';
import { EventQueue } from '../../js/net/playout.js';
import { ContactTap, Trail, outcomeOf, hillEvent, nearbyAnimals, planeFrac, trafficClock, REC, MAX_RECS } from '../../js/net/propSync.js';
import { brokenOn, brokenCount } from '../../js/net/propState.js';

/** What is broken on a hill, as sorted lists of ids: the same comparison the game and tools/mp-check.cjs use. */
export const broken = brokenOn;
export const count = brokenCount;

/**
 * Roll a real tyre down hill A and tell hill B about it.
 *   opts: { terrain, site, tyre, rim, deal, power, aimYaw, loft, spin, secs, sendEvery (frames), delay (frames the
 *           watcher's picture is behind), lose(m) -> true to drop a message that may be lost (animal positions),
 *           tell: false = B is told nothing (the control), outcomes: false = contacts only, contacts: false = outcomes only }
 * Returns { A, B, a: broken(A), b: broken(B), stats, sent: { c, o, n }, kinds: { type: n } (A's events), frames }.
 */
export function roll(opts) {
  const { terrain, site, tyre = 'car', rim = 'alloy', deal = 7, power = 0.9, aimYaw = 0, loft = 0.06, spin = 0.8, secs = 40,
    sendEvery = 2, delay = 0, tell = true, outcomes = true, contacts = true, puppet = true } = opts;
  const spec = buildWheelSpec(tyre, rim, 0);
  const A = opts.A || new Props(terrain, 1), B = opts.B || new Props(terrain, 1);
  if (!opts.keep) { A.shuffle(deal, site.id); B.shuffle(deal, site.id); }
  const body = new TyreBody(spec), lim = throwLimits(spec);
  const stand = { x: site.position.x, y: terrain.heightAt(site.position.x, site.position.z), z: site.position.z };
  body.applyThrow({ power, aimYaw, loft: lim.canLift ? loft : 0, tilt: 0, yawOffset: 0, spin, position: stand, heading: site.heading, terrain });

  const tap = new ContactTap(), q = new EventQueue(opts.queueMax);
  const stats = { sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 };
  const sent = { c: 0, o: 0, n: 0, f: 0 }, kinds = {}, wire = [];
  let clock = 0;
  const send = (m) => { sent[m.e]++; wire.push({ at: clock, m: JSON.parse(JSON.stringify(m)) }); };      // (as text, like the real link)
  const flush = () => { const c = tap.take(); if (!c || !contacts) return; for (let i = 0; i < c.length; i += REC * MAX_RECS) send({ e: 'c', k: clock, c: c.slice(i, i + REC * MAX_RECS) }); };
  body.onPropContact = (c, info) => tap.add(c, info);
  A.onEvent = (type, d) => {
    kinds[type === 'stuff' ? 'stuff:' + d.what : type] = (kinds[type === 'stuff' ? 'stuff:' + d.what : type] || 0) + 1;
    const o = outcomeOf(type, d);
    if (o && outcomes) { flush(); send({ e: 'o', k: clock, ...o }); }
  };
  const bEvents = {};
  B.onEvent = (type, d) => { const key = (type === 'stuff' ? 'stuff:' + d.what : type) + (d.told ? ' (told)' : ''); bEvents[key] = (bEvents[key] || 0) + 1; };
  A.puppet = false; B.puppet = puppet && tell;      // (the thrower's phone decides; the watcher's is told)

  const tA = { x: 0, y: 0, z: 0, r: spec.outerRadius, vx: 0, vz: 0, speed: 0, onFire: false }, hist = [];
  const dt = 1 / 60;
  let frames = 0, animalsAt = -1e9;
  const trail = new Trail();                         // where the watched tyre has been drawn, as the game keeps it
  const play = (ev, late) => { hillEvent(B, ev, true, hist.length ? hist[0] : tA, stats, late); };
  const total = Math.round(secs * 60);
  for (let i = 0; i < total; i++, frames++) {
    clock = Math.round(i * 1000 / 60);
    const live = body.state !== 'stopped' && body.state !== 'sunk';
    if (live) body.step(dt, terrain, A);
    tA.x = body.position.x; tA.y = body.position.y; tA.z = body.position.z; tA.vx = body.velocity.x; tA.vz = body.velocity.z; tA.speed = body.stats.speed;
    A.tyre = tA; A.update(dt);
    if (i % sendEvery === 0) {
      flush();
      if (clock - animalsAt >= 200) {
        animalsAt = clock;
        const an = nearbyAnimals(A, tA.x, tA.z); if (an) send({ e: 'n', k: clock, a: an });
        const pf = planeFrac(A); if (pf >= 0) send({ e: 'f', k: clock, s: pf });
        const tc = trafficClock(A); if (tc >= 0) send({ e: 'v', k: clock, t: tc });
      }
    }
    // the link: everything arrives (in order); positions of animals may be lost
    while (wire.length) { const w = wire.shift(); if (!tell) continue; if ((w.m.e === 'n' || w.m.e === 'f' || w.m.e === 'v') && opts.lose && opts.lose(w.m)) continue; q.push(w.m); }
    // the watcher's picture is `delay` frames behind
    hist.push({ x: tA.x, y: tA.y, z: tA.z, r: tA.r, vx: tA.vx, vz: tA.vz, speed: tA.speed, onFire: false, k: clock, trail });
    while (hist.length > delay + 1) hist.shift();
    const g = hist[0];
    trail.push(g.x, g.z, g.k);
    q.play(g.k, 400, play);
    B.tyre = tell ? g : null; B.update(dt);
    if (!live && i > 60 * 6 && frames > delay + 240 && !A.stuff.active.length) break;
  }
  // the watcher plays `delay` frames behind: let it reach the moment the thrower's
  // hill stopped at, or something burning down by the clock is caught a few frames short of its charred heap
  if (tell) for (let j = 0; j < delay; j++) {
    clock += Math.round(1000 / 60);
    while (wire.length) q.push(wire.shift().m);
    hist.push({ ...hist[hist.length - 1], k: clock });
    while (hist.length > delay + 1) hist.shift();
    q.play(hist[0].k, 400, play);
    B.tyre = hist[0]; B.update(dt);
  }
  B.puppet = false; A.onEvent = B.onEvent = null;
  return { A, B, a: broken(A), b: broken(B), stats, sent, kinds, bEvents, frames, body, queue: q.stats };
}
