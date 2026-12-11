// Release Phase 4: Maps & Spots. The model (game/mapPicker.js) and its view (ui/mapPanel.js, in the fake DOM): every
// spot by its whole name and never a 2-letter pin, the four region postcards, the Spot Detail Card's medals, the
// preview's sky / ramps / hoops put back on Back, and the preview camera's framing on every spot of every area.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AREAS, siteName } from '../js/world/areas.js';
import { Terrain } from '../js/world/terrain.js';
import { AREA_ART } from '../js/ui/art.js';
import { viewFov } from '../js/render/cameraRig.js';
import {
  MAP_AREA_ORDER, JUMPS_NOTE, TURNS_TEXT, VIEW, difficulty5, shortScore, spotCard, areaCards, spotRows, mapModel, mapApply,
  previewWorld, syncWorld, spotView, startPreviewId,
} from '../js/game/mapPicker.js';

const terrains = new Map();
const sitesOf = (id) => { if (!terrains.has(id)) terrains.set(id, new Terrain(undefined, { area: id })); return terrains.get(id).launchSites; };
const all = (n, out = []) => { out.push(n); for (const c of n.children || []) all(c, out); return out; };
const ctxFor = (areaId, over = {}) => ({ sites: sitesOf(areaId), areaId, view: { siteId: null }, picks: { ramps: false }, byCombo: {},
  tyre: { name: 'Tractor Tyre', size: '20.8R38', rim: 'Tractor steel' }, mp: null, daily: { label: 'Daily challenge · Fri 11 Dec', sub: '' }, ...over });

async function panelRig() {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  const { MapPanel } = await import('../js/ui/mapPanel.js?' + Math.random());
  const calls = [];
  const p = new MapPanel({ on: { onMapPick: (k, v) => calls.push([k, v]), onMapBack: () => calls.push(['back']) } });
  document.body.appendChild(p.el);
  p.el.hidden = false;                                         // (the shell shows it in RIDGE_OVERLOOK)
  return { p, dom, calls };
}

test('every launch spot in all four areas is called by its whole name: no 2-letter initials anywhere', async () => {
  assert.deepEqual([...MAP_AREA_ORDER].sort(), AREAS.map((a) => a.id).sort());
  const { p, dom } = await panelRig();
  try {
    let n = 0;
    for (const a of AREAS) {
      const sites = sitesOf(a.id);
      assert.deepEqual(sites.map((s) => s.id).sort(), [...a.siteIds].sort(), a.id);
      const rows = spotRows(sites, {}, sites[0].id);
      for (const [i, r] of rows.entries()) {
        assert.equal(r.name, sites[i].name, r.id);
        assert.equal(r.name, siteName(r.id), `${r.id}: the same name the rest of the game uses`);
        assert.ok(r.name.length > 3 && /\s|[a-z]/.test(r.name), `${r.id}: "${r.name}" is a whole name`);
        assert.doesNotMatch(r.name, /^[A-Z]{2}$/);
        assert.ok(r.label.startsWith(r.name), 'and a screen reader hears the whole name first');
      }
      p.render(mapModel(ctxFor(a.id)));
      const shown = p.spotList.children.map((b) => b.children[0].textContent);
      assert.deepEqual(shown, sites.map((s) => s.name), `${a.id}: each card shows its spot's whole name`);
      for (const b of p.spotList.children) assert.equal(b.getAttribute('data-id') && b.getAttribute('aria-label').startsWith(sites.find((s) => s.id === b.getAttribute('data-id')).name), true);
      n += shown.length;
    }
    assert.equal(n, AREAS.reduce((k, a) => k + a.siteIds.length, 0));
    for (const name of ['Woolshed Ridge', 'Hamiltons Gap', 'Possum Run (night)', 'Big Air']) assert.ok(sitesOf('awhitu').some((s) => s.name === name), name);
    const nodes = all(p.el);
    assert.equal(nodes.filter((x) => /\bis-compact\b|\bsh-pin/.test(x.className || '')).length, 0, 'no compact pins, no pins at all');
  } finally { dom.uninstall(); }
});

test('the shell has no map pins left: no placePins, no pin layer, no 2-letter initials in the overlay', async () => {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  try {
    const { Shell } = await import('../js/ui/shell.js?' + Math.random());
    const root = document.createElement('div');
    document.body.appendChild(root);
    const s = new Shell({ root, art: {}, on: {} });
    assert.equal(typeof s.placePins, 'undefined');
    assert.equal(s.pinLayer, undefined);
    s.setOverlook(mapModel(ctxFor('awhitu')));
    s.setView('RIDGE_OVERLOOK', {});
    assert.equal(s.mapScreen.hidden, false, 'the map screen is up in RIDGE_OVERLOOK');
    const nodes = all(root);
    assert.equal(nodes.filter((x) => /\bis-compact\b|\bsh-pin/.test(x.className || '')).length, 0);
    for (const x of nodes) if (/sh-mp-spot-name/.test(x.className || '')) assert.ok(x.textContent.length > 2, x.textContent);
    s.setView('READY_HILLTOP', {});
    assert.equal(s.mapScreen.hidden, true);
  } finally { dom.uninstall(); }
});

test('the region postcards: all four areas in order, each with its illustration, and the medals won there', async () => {
  // gold at Trig, bronze at Possum Run, nothing at the Gully (too low), silver at the Kenepuru saddle
  const byCombo = { 'car|trig': 32000, 'tractor|possumRun': 6300, 'car|gully': 100, 'bike|msSaddle': 17000 };
  const cards = areaCards('kenepuru', byCombo);
  assert.deepEqual(cards.map((c) => c.id), ['awhitu', 'kenepuru', 'kumano', 'ghandruk']);
  assert.deepEqual(cards.map((c) => c.name), ['Awhitu', 'Kenepuru', 'Fuji', 'Ghandruk']);
  for (const c of cards) {
    assert.equal(c.art, AREA_ART[c.id]);
    assert.ok(c.place.length > 5, c.place);
    assert.equal(c.total, AREAS.find((a) => a.id === c.id).siteIds.length);
  }
  assert.deepEqual(cards.map((c) => [c.won, c.on]), [[2, false], [1, true], [0, false], [0, false]]);
  assert.equal(cards[0].medalText, `2/${cards[0].total}`);
  const { p, dom, calls } = await panelRig();
  try {
    p.render(mapModel(ctxFor('kenepuru', { byCombo })));
    const kids = p.areaRow.children;
    assert.equal(kids.length, 4);
    for (const [i, b] of kids.entries()) {
      assert.equal(b.style.backgroundImage, `url("${AREA_ART[cards[i].id]}")`, 'its illustration behind it');
      assert.equal(b.getAttribute('aria-checked'), String(cards[i].id === 'kenepuru'));
      assert.match(b.textContent, new RegExp(cards[i].name));
    }
    kids[2].click();
    assert.deepEqual(calls.at(-1), ['area', 'kumano']);
  } finally { dom.uninstall(); }
});

test('the Spot Detail Card: medal thresholds, the ones won, what the next one needs, and the Jumps note', () => {
  const trig = sitesOf('awhitu').find((s) => s.id === 'trig'), bigAir = sitesOf('awhitu').find((s) => s.id === 'bigAir');
  assert.ok(bigAir.alwaysRamps && bigAir.bigAir);
  const none = spotCard(trig, 0, false);
  assert.equal(none.name, trig.name);
  assert.equal(none.description, trig.description);
  assert.equal(none.bestText, 'Not rolled here yet');
  assert.deepEqual(none.medals.map((m) => [m.id, m.at, m.atText, m.won]), [['bronze', 6000, '6k', false], ['silver', 13000, '13k', false], ['gold', 32000, '32k', false]]);
  assert.deepEqual(none.next, { name: 'Bronze', need: 6000, at: 6000 });
  assert.equal(none.nextText, '6,000 to Bronze');
  assert.equal(none.jumpsNote, '');
  const silver = spotCard(trig, 13500, false);
  assert.equal(silver.tier, 2);
  assert.deepEqual(silver.medals.map((m) => m.won), [true, true, false]);
  assert.equal(silver.bestText, 'Best 13,500');
  assert.deepEqual(silver.next, { name: 'Gold', need: 18500, at: 32000 });
  assert.match(silver.medals[1].label, /Silver: 13,000 points, won/);
  const gold = spotCard(trig, 40000, false);
  assert.equal(gold.next, null);
  assert.equal(gold.nextText, 'Gold won here');
  assert.deepEqual(gold.medals.map((m) => m.won), [true, true, true]);
  // Jumps: on at an ordinary spot, just for fun (no medals); the ski-jump stage is all jump and keeps its medals
  assert.equal(spotCard(trig, 0, true).jumpsNote, JUMPS_NOTE);
  assert.equal(JUMPS_NOTE, 'Jumps on: just for fun, no medals or records');
  assert.equal(spotCard(bigAir, 0, true).jumpsNote, '');
  assert.equal(spotCard(bigAir, 0, false).jumpsNote, '');
  const m = mapModel(ctxFor('awhitu', { view: { siteId: 'bigAir' } }));
  assert.deepEqual(m.jumps, { on: true, locked: true });
  assert.equal(mapApply(ctxFor('awhitu', { view: { siteId: 'bigAir' } }), 'jumps'), null, 'the switch cannot turn the ski jump off');
  // pips and tags
  assert.deepEqual([difficulty5(0.6), difficulty5(5), difficulty5(9), difficulty5('x')], [3, 5, 5, 1]);
  assert.deepEqual([shortScore(640), shortScore(1200), shortScore(15000)], ['640', '1.2k', '15k']);
  const rows = spotRows(sitesOf('awhitu'), {}, 'trig');
  assert.deepEqual(rows.find((r) => r.id === 'possumRun').tags, ['Night']);
  assert.deepEqual(rows.find((r) => r.id === 'bigAir').tags, ['Ski jump']);
  assert.equal(rows.find((r) => r.id === 'teHihi').difficulty, 5);
});

test('the panel draws the card, the medal chips with their letters, the tyre badge and the header for one and two players', async () => {
  const { p, dom, calls } = await panelRig();
  try {
    const ctx = ctxFor('awhitu', { view: { siteId: 'trig' }, picks: { ramps: true }, byCombo: { 'car|trig': 13500 } });
    p.render(mapModel(ctx));
    assert.equal(p.badge.textContent, 'Tractor Tyre · 20.8R38 · Tractor steel');
    assert.equal(p.cardName.textContent, sitesOf('awhitu')[0].name);
    assert.equal(p.cardMedals.children.length, 3);
    assert.deepEqual(p.cardMedals.children.map((c) => c.textContent), ['B✓ 6k', 'S✓ 13k', 'G32k']);
    assert.equal(p.cardJumps.hidden, false);
    assert.equal(p.cardJumps.textContent, JUMPS_NOTE);
    assert.equal(p.jumpsBtn.getAttribute('role'), 'switch');
    assert.equal(p.jumpsBtn.getAttribute('aria-checked'), 'true');
    assert.equal(p.dailyBtn.hidden, false); assert.equal(p.versusBtn.hidden, false); assert.equal(p.turnsBtn.hidden, true);
    assert.equal(p.goBtn.textContent, 'LET’S ROLL!');
    p.spotList.children[1].click(); p.goBtn.click(); p.jumpsBtn.click(); p.backBtn.click();
    assert.deepEqual(calls, [['spot', p.spotList.children[1].getAttribute('data-id')], ['go', undefined], ['jumps', undefined], ['back']]);
    // two players, host setting up: no Daily or 1v1; Take turns instead; the CTA says what comes next
    const mp = mapModel(ctxFor('awhitu', { mp: { sitesLabel: 'Next: pick tyres', turns: true } }));
    p.render(mp);
    assert.equal(p.dailyBtn.hidden, true); assert.equal(p.versusBtn.hidden, true); assert.equal(p.turnsBtn.hidden, false);
    assert.equal(p.turnsText.textContent, TURNS_TEXT.on);
    assert.equal(p.goBtn.textContent, 'Next: pick tyres');
    p.render(mapModel(ctxFor('awhitu', { mp: { sitesLabel: 'Next: pick tyres', turns: false } })));
    assert.equal(p.turnsText.textContent, 'Both throw together');
    p.render(mapModel(ctxFor('awhitu', { daily: null })));
    assert.equal(p.dailyBtn.hidden, true, 'no daily today: no Daily button');
  } finally { dom.uninstall(); }
});

test('a first tap on a spot previews it; a second tap on it, or LET’S ROLL!, goes there', () => {
  const ctx = ctxFor('awhitu', { view: { siteId: startPreviewId(sitesOf('awhitu'), 'nowhere') } });
  assert.equal(ctx.view.siteId, 'trig', 'a spot not on this hill: its first');
  let r = mapApply(ctx, 'spot', 'possumRun');
  assert.equal(r.preview, true); assert.equal(r.launch, null); assert.equal(ctx.view.siteId, 'possumRun');
  r = mapApply(ctx, 'spot', 'possumRun');
  assert.equal(r.launch, 'possumRun');
  assert.equal(mapApply(ctx, 'go').launch, 'possumRun');
  assert.equal(mapApply(ctx, 'spot', 'msSaddle'), null, 'a spot from another hill is refused');
  r = mapApply(ctx, 'jumps');
  assert.equal(ctx.picks.ramps, true); assert.equal(r.picks, true); assert.equal(r.preview, true);
  assert.equal(mapApply(ctx, 'area', 'awhitu'), null, 'the area already up');
  assert.equal(mapApply(ctx, 'area', 'atlantis'), null);
  assert.equal(mapApply(ctx, 'area', 'kumano').area, 'kumano');
  assert.equal(mapApply(ctx, 'turns'), null, 'one player: no Take turns');
  assert.equal(mapApply({ ...ctx, mp: { turns: true } }, 'turns').turns, false);
  assert.equal(mapApply(ctx, 'nonsense'), null);
});

/** A stand-in 3D world: what the sky, ramps and hoops show, and every call made. */
function fakeWorld(start) {
  const w = { night: start.night, rampsAt: start.siteId, rampsOn: start.ramps, targets: start.targets, calls: [] };
  w.setNight = (on) => { w.calls.push(`night:${on}`); w.night = on; };
  w.setRamps = (id, on) => { w.calls.push(`ramps:${id}:${on}`); w.rampsAt = id; w.rampsOn = on; };
  w.setTargets = (id) => { w.calls.push(`targets:${id}`); w.targets = id; };
  return w;
}

test('Back after previewing a night spot and a jump spot puts the pad’s own sky, ramps and hoops back', () => {
  const S = (id) => sitesOf('awhitu').find((s) => s.id === id);
  for (const [pad, padRamps] of [['trig', false], ['possumRun', false], ['woolshedRidge', true]]) {
    const active = previewWorld(S(pad), { ramps: padRamps });
    const world = fakeWorld(active);
    const have = { ...active };                                    // (main.js worldNow(): what is up when the map opens)
    const picks = { ramps: false };
    assert.equal(syncWorld(world, previewWorld(S(pad), picks), have) <= 1, true, 'opening on the pad’s own spot changes no more than its ramps');
    syncWorld(world, previewWorld(S('possumRun'), picks), have);
    assert.equal(world.night, true, 'Possum Run previews at night');
    assert.equal(world.targets, 'possumRun');
    picks.ramps = true;
    syncWorld(world, previewWorld(S('possumRun'), picks), have);
    assert.deepEqual([world.rampsAt, world.rampsOn], ['possumRun', true], 'Jumps on: the stage ramps show');
    syncWorld(world, previewWorld(S('bigAir'), { ramps: false }), have);
    assert.deepEqual([world.night, world.rampsAt, world.rampsOn], [false, 'bigAir', true], 'Big Air: day, and its jump always');
    // Back, without picking: the pad as it was
    syncWorld(world, previewWorld(S(pad), { ramps: padRamps }), have);
    assert.deepEqual({ night: world.night, siteId: world.rampsAt, ramps: world.rampsOn, targets: world.targets },
      { night: !!S(pad).night, siteId: pad, ramps: padRamps, targets: pad }, `pad ${pad}`);
    assert.deepEqual(have, active);
    assert.equal(syncWorld(world, previewWorld(S(pad), { ramps: padRamps }), have), 0, 'and nothing more to do');
  }
});

// project a world point through a camera at eye looking at look (world up +Y), as three.js would: screen 0..1, y down
function screenOf(eye, look, P, fov, aspect) {
  let fx = look.x - eye.x, fy = look.y - eye.y, fz = look.z - eye.z; const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz); rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const vx = P.x - eye.x, vy = P.y - eye.y, vz = P.z - eye.z;
  const z = vx * fx + vy * fy + vz * fz, t = Math.tan(fov * Math.PI / 360);
  return { x: ((vx * rx + vz * rz) / (z * t * aspect) + 1) / 2, y: (1 - (vx * ux + vy * uy + vz * uz) / (z * t)) / 2, z };
}

test('the preview camera: over every spot in all four areas, >= 3 m above the ground, the pad and run-out in the open window', () => {
  let n = 0;
  for (const a of AREAS) {
    const T = terrains.get(a.id) || (sitesOf(a.id), terrains.get(a.id));
    const heightAt = (x, z) => T.heightAt(x, z);
    for (const s of T.launchSites) {
      const looks = {};
      for (const aspect of [2.2, 0.46]) {
        const fov = viewFov(55, aspect), eye = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
        spotView(s, { aspect, fov, heightAt }, eye, look);
        for (const v of [eye.x, eye.y, eye.z, look.x, look.y, look.z]) assert.ok(Number.isFinite(v), s.id);
        assert.ok(eye.y - T.heightAt(eye.x, eye.z) >= VIEW.minClear - 1e-6, `${a.id}/${s.id} @${aspect}: ${(eye.y - T.heightAt(eye.x, eye.z)).toFixed(2)} m over the ground`);
        const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
        const pad = { x: s.position.x, y: T.heightAt(s.position.x, s.position.z), z: s.position.z };
        const ahead = { x: pad.x + fx * VIEW.ahead, z: pad.z + fz * VIEW.ahead }; ahead.y = T.heightAt(ahead.x, ahead.z);
        for (const [what, P] of [['pad', pad], ['run-out', ahead]]) {
          const q = screenOf(eye, look, P, fov, aspect);
          assert.ok(q.z > 0, `${s.id}: the ${what} is in front of the camera`);
          if (aspect > 1) {
            // landscape: the open window is the left half (the panel is on the right); the card is at its bottom
            assert.ok(q.x > 0.05 && q.x < 0.47, `${a.id}/${s.id} landscape: ${what} at x ${q.x.toFixed(2)}`);
            assert.ok(q.y > 0.12 && q.y < 0.64, `${a.id}/${s.id} landscape: ${what} at y ${q.y.toFixed(2)}`);
          } else {
            // portrait: the open window is the top 38 % (the panel fills the rest); the pad between the tyre badge at the
            // top and the Spot Detail Card at its bottom, the run-out on the screen above it
            assert.ok(q.x > 0.2 && q.x < 0.8, `${a.id}/${s.id} portrait: ${what} at x ${q.x.toFixed(2)}`);
            if (what === 'pad') assert.ok(q.y > 0.09 && q.y < 0.25, `${a.id}/${s.id} portrait: pad at y ${q.y.toFixed(2)}`);
            else assert.ok(q.y > 0.02 && q.y < 0.25, `${a.id}/${s.id} portrait: run-out at y ${q.y.toFixed(2)}`);
          }
        }
        looks[aspect] = { ...look };
      }
      // the view is turned for the panel: not the same point looked at on a tall screen as on a wide one
      assert.ok(Math.hypot(looks[2.2].x - looks[0.46].x, looks[2.2].y - looks[0.46].y, looks[2.2].z - looks[0.46].z) > 1, `${s.id}: shifted for the panel`);
      n++;
    }
  }
  assert.equal(n, AREAS.reduce((k, a) => k + a.siteIds.length, 0));
});

test('spotView reuses what it is given: the same objects, filled in place', () => {
  const s = sitesOf('awhitu')[0], eye = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
  const T = terrains.get('awhitu');
  spotView(s, { aspect: 2.2, fov: 55, heightAt: (x, z) => T.heightAt(x, z) }, eye, look);
  assert.deepEqual(Object.keys(eye).sort(), ['x', 'y', 'z']);
  assert.ok(eye.y > s.position.y, 'above the pad');
  assert.ok(Math.hypot(eye.x - s.position.x, eye.z - s.position.z) > VIEW.back - 1, 'behind it');
  // behind: the throw goes away from the eye
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  assert.ok((s.position.x - eye.x) * fx + (s.position.z - eye.z) * fz > 0);
});
