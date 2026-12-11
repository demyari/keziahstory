// Worlds & Spots (Release Phase 4, made the Floating Glass Dock in Phase 7). The model (game/mapPicker.js) and its view
// (ui/mapPanel.js, in the fake DOM): every spot by its whole name and never a 2-letter pin, the four region tabs, the
// stepper dock's medals, ‹ / › and the spot list, the preview's sky / ramps / hoops put back on Back, and the preview
// camera's framing, centred on the open screen, on every spot of every area.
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

async function panelRig(ctx = null) {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  const { MapPanel } = await import('../js/ui/mapPanel.js?' + Math.random());
  const calls = [];
  // (with a ctx, every tap goes through mapApply and the panel is drawn again, as main.js does)
  const p = new MapPanel({ on: { onMapPick: (k, v) => { calls.push([k, v]); if (ctx) { mapApply(ctx, k, v); p.render(mapModel(ctx)); } }, onMapBack: () => calls.push(['back']) } });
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

test('the region tabs: all four areas in order, each with its picture and name, and the medals won there', async () => {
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
      assert.equal(b.querySelector('.sh-mp-area-img').getAttribute('src'), AREA_ART[cards[i].id], 'its picture');
      assert.equal(b.querySelector('.sh-mp-area-name').textContent, cards[i].name, 'and its name');
      assert.equal(b.getAttribute('role'), 'radio'); assert.equal(b.getAttribute('data-id'), cards[i].id);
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

test('Phase 7: the stepper dock draws the whole name, three medals, where it is and its tags; the top bar the switches, for one and two players', async () => {
  const { p, dom, calls } = await panelRig();
  try {
    const sites = sitesOf('awhitu');
    const ctx = ctxFor('awhitu', { view: { siteId: 'trig' }, picks: { ramps: true }, byCombo: { 'car|trig': 13500 } });
    p.render(mapModel(ctx));
    const trig = sites.find((x) => x.id === 'trig');
    assert.equal(p.cardName.textContent, trig.name, 'the whole name');
    assert.equal(p.cardMedals.children.length, 3);
    assert.deepEqual(p.cardMedals.children.map((c) => c.classList.contains('is-won')), [true, true, false], 'bronze and silver won, gold dim');
    assert.deepEqual(p.cardMedals.children.map((c) => c.textContent), ['B', 'S', 'G'], 'each with its letter, never the colour alone');
    assert.match(p.cardMedals.children[1].getAttribute('aria-label'), /Silver: 13,000 points, won/);
    assert.equal(p.counter.textContent, `${sites.indexOf(trig) + 1} / ${sites.length}`);
    assert.deepEqual(p.tags.children.map((t) => t.textContent), ['Jumps on'], 'Jumps on at an ordinary spot: the badge');
    assert.match(p.card.getAttribute('aria-label'), /Best 13,500/);
    assert.match(p.card.title, new RegExp(JUMPS_NOTE));
    assert.equal(p.jumpsBtn.getAttribute('role'), 'switch');
    assert.equal(p.jumpsBtn.getAttribute('aria-checked'), 'true');
    assert.equal(p.jumpsText.textContent, 'On');
    assert.equal(p.turnsBtn.hidden, true, 'one player: no Turns');
    assert.equal(p.goBtn.textContent, 'Roll →');
    assert.match(p.goBtn.getAttribute('aria-label'), new RegExp(`Roll from ${trig.name} with Tractor Tyre`));
    for (const gone of ['dailyBtn', 'versusBtn', 'badge', 'panel', 'preview']) assert.equal(p[gone], undefined, `${gone}: not on the glass map`);
    // Possum Run: the Night tag; Big Air: Ski jump, and Jumps locked on (its switch says so)
    p.render(mapModel(ctxFor('awhitu', { view: { siteId: 'possumRun' } })));
    assert.deepEqual(p.tags.children.map((t) => t.textContent), ['Night']);
    assert.equal(p.jumpsText.textContent, 'Off');
    p.render(mapModel(ctxFor('awhitu', { view: { siteId: 'bigAir' } })));
    assert.deepEqual(p.tags.children.map((t) => t.textContent), ['Ski jump']);
    assert.equal(p.jumpsBtn.getAttribute('aria-disabled'), 'true'); assert.ok(p.jumpsBtn.classList.contains('is-locked'));
    assert.match(p.jumpsBtn.getAttribute('aria-label'), /always on/);
    p.goBtn.click(); p.jumpsBtn.click(); p.backBtn.click();
    assert.deepEqual(calls, [['go', undefined], ['jumps', undefined], ['back']]);
    // two players, host setting up: Turns shows (On / Off, its meaning for a screen reader); the CTA says what comes next
    p.render(mapModel(ctxFor('awhitu', { mp: { sitesLabel: 'Next: pick tyres', turns: true } })));
    assert.equal(p.turnsBtn.hidden, false);
    assert.equal(p.turnsBtn.getAttribute('role'), 'switch');
    assert.equal(p.turnsText.textContent, 'On');
    assert.equal(p.turnsBtn.getAttribute('aria-label'), `Take turns: ${TURNS_TEXT.on}`);
    assert.equal(p.goBtn.textContent, 'Next: pick tyres');
    p.render(mapModel(ctxFor('awhitu', { mp: { sitesLabel: 'Next: pick tyres', turns: false } })));
    assert.equal(p.turnsText.textContent, 'Off');
    assert.equal(p.turnsBtn.getAttribute('aria-label'), 'Take turns: Both throw together');
    p.turnsBtn.click();
    assert.deepEqual(calls.at(-1), ['turns', undefined]);
    p.render(mapModel(ctxFor('awhitu', { mp: { sitesLabel: '', turns: false } })));
    assert.equal(p.goBtn.textContent, 'Next: pick tyres', 'no label from the session: the default');
  } finally { dom.uninstall(); }
});

test('Phase 7: ‹ and › step through every spot and wrap round; a swipe over the open hill steps too; neither ever launches', async () => {
  for (const a of AREAS) {
    const ctx = ctxFor(a.id);
    const { p, dom, calls } = await panelRig(ctx);
    try {
      const ids = sitesOf(a.id).map((s) => s.id);
      p.render(mapModel(ctx));
      assert.equal(mapModel(ctx).siteId, ids[0]);
      const seen = [];
      for (let i = 0; i < ids.length; i++) { p.nextBtn.click(); seen.push(ctx.view.siteId); }
      assert.deepEqual(seen, [...ids.slice(1), ids[0]], `${a.id}: › visits every spot and wraps to the first`);
      p.prevBtn.click();
      assert.equal(ctx.view.siteId, ids.at(-1), `${a.id}: ‹ from the first wraps to the last`);
      assert.equal(p.counter.textContent, `${ids.length} / ${ids.length}`);
      assert.equal(p.cardName.textContent, sitesOf(a.id).at(-1).name);
      assert.ok(calls.every(([k]) => k === 'spot'), 'only previews');
      assert.equal(p.nextBtn.getAttribute('aria-label'), `Next spot: ${sitesOf(a.id)[0].name}`);
      // a swipe: left = next, right = previous; short or up-and-down = nothing
      const swipe = (x0, x1, y0 = 400, y1 = 400) => { p.swipe.dispatchEvent(new dom.Event('pointerdown', { clientX: x0, clientY: y0 })); p.swipe.dispatchEvent(new dom.Event('pointerup', { clientX: x1, clientY: y1 })); };
      swipe(300, 120);
      assert.equal(ctx.view.siteId, ids[0], `${a.id}: a swipe left steps on`);
      swipe(100, 280);
      assert.equal(ctx.view.siteId, ids.at(-1), 'a swipe right steps back');
      const n = calls.length;
      swipe(200, 220); swipe(200, 260, 100, 500);
      assert.equal(calls.length, n, 'a short slide or an up-and-down drag steps nothing');
    } finally { dom.uninstall(); }
  }
  // one spot only: the arrows do nothing (a "step" to the spot showing would have launched it)
  const one = ctxFor('awhitu');
  one.sites = one.sites.slice(0, 1);
  const { p, dom, calls } = await panelRig(one);
  try {
    p.render(mapModel(one));
    assert.equal(p.nextBtn.disabled, true);
    assert.equal(p.step(1), null);
    assert.deepEqual(calls, []);
  } finally { dom.uninstall(); }
});

test('Phase 7: the spot list is closed by default, opens from the spot\'s name, lists every spot by its whole name, and any spot is one tap away', async () => {
  const ctx = ctxFor('kumano');
  const { p, dom, calls } = await panelRig(ctx);
  try {
    p.render(mapModel(ctx));
    assert.equal(p.pop.hidden, true, 'closed by default: the hill in sight');
    assert.equal(p.card.getAttribute('aria-expanded'), 'false');
    p.card.click();
    assert.equal(p.pop.hidden, false);
    assert.equal(p.card.getAttribute('aria-expanded'), 'true');
    const sites = sitesOf('kumano');
    assert.deepEqual(p.spotList.children.map((b) => b.querySelector('.sh-mp-spot-name').textContent), sites.map((x) => x.name));
    const last = p.spotList.children.at(-1);
    last.click();
    assert.equal(ctx.view.siteId, sites.at(-1).id, 'one tap: that spot');
    assert.equal(p.pop.hidden, true, 'and the list closes');
    assert.equal(p.spotList.children.at(-1).getAttribute('aria-checked'), 'true');
    p.openList(true); p.spotList.children.at(-1).click();
    assert.deepEqual(calls.at(-1), ['spot', sites.at(-1).id], 'a second tap on the spot showing: roll from it (mapApply launches)');
    // Back (Android) closes the list before the map
    p.openList(true);
    assert.equal(p.closeList(), true); assert.equal(p.closeList(), false);
    // a touch on the open hill closes it too
    p.openList(true);
    p.swipe.dispatchEvent(new dom.Event('pointerdown', { clientX: 10, clientY: 10 }));
    assert.equal(p.pop.hidden, true);
  } finally { dom.uninstall(); }
});

test('Phase 7: the shell closes the spot list when the map is shown again, and Back closes it first', async () => {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  try {
    const { Shell } = await import('../js/ui/shell.js?' + Math.random());
    const root = document.createElement('div');
    document.body.appendChild(root);
    const s = new Shell({ root, art: {}, on: {} });
    s.setOverlook(mapModel(ctxFor('awhitu')));
    s.setView('RIDGE_OVERLOOK', {});
    s.mapPanel.openList(true);
    assert.equal(s.handleBack(), true, 'Back: the list');
    assert.equal(s.mapPanel.pop.hidden, true);
    assert.equal(s.handleBack(), false, 'then Back is the game\'s (leave the map)');
    s.mapPanel.openList(true);
    s.setView('READY_HILLTOP', {}); s.setView('RIDGE_OVERLOOK', {});
    assert.equal(s.mapPanel.pop.hidden, true, 'shown again: closed');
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

test('the preview camera: over every spot in all four areas, >= 3 m above the ground, the pad and run-out centred in the open screen', () => {
  let n = 0;
  for (const a of AREAS) {
    const T = terrains.get(a.id) || (sitesOf(a.id), terrains.get(a.id));
    const heightAt = (x, z) => T.heightAt(x, z);
    for (const s of T.launchSites) {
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
          // (Phase 7) nothing covers half the screen: the pad and run-out sit in the middle across, between the glass top
          // bar and the stepper dock, on a wide screen and a tall one alike
          const shape = aspect > 1 ? 'landscape' : 'portrait';
          assert.ok(q.x > 0.25 && q.x < 0.75, `${a.id}/${s.id} ${shape}: ${what} at x ${q.x.toFixed(2)}`);
          assert.ok(q.y > 0.18 && q.y < 0.76, `${a.id}/${s.id} ${shape}: ${what} at y ${q.y.toFixed(2)}`);
        }
        if (aspect > 1) {
          const q = screenOf(eye, look, ahead, fov, aspect);
          assert.ok(Math.abs(q.x - 0.5) < 0.05, `${s.id}: the run-out is centred across (${q.x.toFixed(3)})`);
        }
      }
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

test('Phase 7 review: the panels never call array methods on .children (a real browser\'s HTMLCollection has none; the fake DOM\'s arrays hid it)', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['mapPanel.js', 'shell.js', 'shedPanel.js']) {
    const src = readFileSync(new URL(`../js/ui/${f}`, import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(src, /(?<!Array\.from\()[\w.]+\.children\.(entries|map|forEach|filter|find|some|every|reduce|at)\(/, f);
  }
});
