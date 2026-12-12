import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SHELL, SHELL_STATES, ShellMachine, hudFor, hudCount, HUD_CEILING, shellOf, TRANSITIONS } from '../js/ui/shellState.js';
import { critStep, SHELL_OMEGA, SHELL_MOVE_S, readyOffsets } from '../js/render/cameraRig.js';

test('five shell states, each with somewhere to go', () => {
  assert.deepEqual(SHELL_STATES, ['READY_HILLTOP', 'SHED_WORKBENCH', 'RIDGE_OVERLOOK', 'ROLLING_CHASE', 'RUN_END_ORBIT']);
  for (const s of SHELL_STATES) assert.ok(TRANSITIONS[s].length > 0, s);
});
test('the machine refuses moves that are not allowed', () => {
  const m = new ShellMachine();
  const seen = [];
  m.onChange = (n, p) => seen.push(`${p}>${n}`);
  assert.equal(m.go(SHELL.RUN_END_ORBIT), false);
  assert.equal(m.state, SHELL.READY_HILLTOP);
  assert.equal(m.go(SHELL.SHED_WORKBENCH), true);
  assert.equal(m.go(SHELL.RIDGE_OVERLOOK), false);       // shed -> map must go via the pad
  assert.equal(m.go(SHELL.READY_HILLTOP), true);
  assert.equal(m.go(SHELL.ROLLING_CHASE), true);
  assert.equal(m.go(SHELL.RUN_END_ORBIT), true);
  assert.equal(m.go(SHELL.READY_HILLTOP), true);          // ROLL AGAIN
  assert.deepEqual(seen, ['READY_HILLTOP>SHED_WORKBENCH', 'SHED_WORKBENCH>READY_HILLTOP', 'READY_HILLTOP>ROLLING_CHASE', 'ROLLING_CHASE>RUN_END_ORBIT', 'RUN_END_ORBIT>READY_HILLTOP']);
});
test('never more than seven HUD elements, in any state (1.39: rank, gear, menu, shed, stance, push, map)', () => {
  const all = { shed: true, stance: true, overlook: true, coldBoot: true, rampButton: true };
  for (const s of SHELL_STATES) assert.ok(hudCount(hudFor(s, all)) <= HUD_CEILING, s);
  assert.equal(HUD_CEILING, 7);
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, all)), 7);
});
test('first-time player (1.35): every button is there from run 0, and the finger prompt with them', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.equal(hudCount(h), 7);
  for (const k of ['rank', 'gear', 'menu', 'shed', 'stance', 'push', 'map', 'rampButton', 'finger']) assert.equal(h[k], true, k);
});
test('Release Phase 2: no mission card on the pad, in any state, first run or not', () => {
  for (const s of SHELL_STATES) for (const f of [{}, { ftue: true, coldBoot: true }, { watching: true }]) assert.equal(hudFor(s, f).nextCard, false, s);
});
test('the Main Menu (1.35): its own buttons over the hill, nothing of the HUD under it; a sheet over it hides it', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { menu: true, coldBoot: true, ftue: true });
  assert.equal(h.mainMenu, true);
  assert.equal(hudCount(h), 0);
  assert.equal(h.rampButton, false); assert.equal(h.finger, false); assert.equal(h.wordmark, false);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { menu: true, modal: true }).mainMenu, false);
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).mainMenu, false);
  // the Menu button: on the pad and on a result card, never in two-player
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).menu, true);
  assert.equal(hudFor(SHELL.RUN_END_ORBIT, {}).menu, true);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { twoPlayer: true }).menu, false);
});
test('rolling: only distance, the pause button and (1.42) steer and BRAKE', () => {
  const h = hudFor(SHELL.ROLLING_CHASE, { shed: true, stance: true });
  assert.deepEqual(Object.keys(h).filter((k) => h[k]).sort(), ['distance', 'gear', 'runControls']);
});
test('stance chip always on the pad (1.35); shed and map hidden in two-player', () => {
  assert.equal(hudFor(SHELL.READY_HILLTOP, { stance: false }).stance, true);
  const mp = hudFor(SHELL.READY_HILLTOP, { shed: true, twoPlayer: true });
  assert.equal(mp.shed, false); assert.equal(mp.map, false);
});
test('game states map onto shell states', () => {
  assert.equal(shellOf('aim'), SHELL.READY_HILLTOP);
  assert.equal(shellOf('run'), SHELL.ROLLING_CHASE);
  assert.equal(shellOf('result'), SHELL.RUN_END_ORBIT);
  assert.equal(shellOf('shed'), SHELL.SHED_WORKBENCH);
  assert.equal(shellOf('overlook'), SHELL.RIDGE_OVERLOOK);
});
test('critically damped camera spring: 0.55 s gets most of the way, never overshoots, frame-rate independent', () => {
  const run = (n) => { const v = [0], dt = 0.6 / n; let x = 0, max = 0; for (let i = 0; i < n; i++) { x = critStep(x, 10, v, 0, SHELL_OMEGA, dt); max = Math.max(max, x); } return { x, max }; };
  const a = run(36), b = run(18), c = run(12);       // 60, 30 and 20 frames a second over 0.6 s
  const at = (() => { const v = [0]; let x = 0; for (let i = 0; i < 33; i++) x = critStep(x, 10, v, 0, SHELL_OMEGA, SHELL_MOVE_S / 33); return x; })();
  assert.ok(at > 9.5, at);
  assert.ok(a.x > 9.5 && a.x < 10, a.x);
  assert.ok(a.max <= 10 + 1e-9);
  assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.x - c.x) < 1e-6);
});
test('ready view (1.34): 4.8 m behind and 3.6 m above the pad for a car tyre', () => {
  assert.deepEqual(readyOffsets(0.35), { back: 4.8, up: 3.6 });
  const big = readyOffsets(1.6);
  assert.ok(big.back > 4.8 && big.up > 3.6);
});
test('under a sheet of its own (the 1v1 lobby) the shell shows nothing to tap (review 1.31)', () => {
  const all = { shed: true, stance: true, overlook: true, rampButton: true };
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, { ...all, modal: true })), 0);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { ...all, modal: true }).rampButton, false);
  assert.ok(hudCount(hudFor(SHELL.READY_HILLTOP, all)) > 0);
});

test('the gear card opened without a mode still closes (capture 1.31: it stayed up through the run)', async () => {
  const { Shell } = await import('../js/ui/shell.js');
  const node = () => ({ hidden: true, inert: false, style: {}, textContent: '', classList: { add() {}, remove() {} }, offsetWidth: 0, querySelector: () => null, contains: () => true, replaceChildren() {} });
  const s = { gearTitle: node(), gearRun: node(), aboutBox: node(), gearCard: node(), gearScrim: node(), refreshGear() {}, forceCloseSettings: Shell.prototype.forceCloseSettings };
  Shell.prototype.openGear.call(s, undefined, {});
  assert.equal(s.gearCard.hidden, false);
  assert.equal(Shell.prototype.closeGear.call(s), true);
  assert.equal(s.gearCard.hidden, true);
});

// ---- Release Phase 2: the real overlay in a fake DOM: the Lug-Nut pill, no mission card, no Rank Road ----
async function shellRig(on = {}) {
  const { install } = await import('./lib/fakeDom.mjs');
  const dom = install();
  const { Shell } = await import('../js/ui/shell.js?' + Math.random());
  const root = document.createElement('div');
  document.body.appendChild(root);
  return { s: new Shell({ root, art: {}, on }), dom, root };
}
const all = (n, out = []) => { out.push(n); for (const c of n.children || []) all(c, out); return out; };

test('the top-left pill shows only the Lug-Nut count and opens the Shed on its looks', async () => {
  const calls = [];
  const { s, dom, root } = await shellRig({ onLugNuts: () => calls.push('lug'), onRankRoad: () => calls.push('road') });
  try {
    s.setWallet({ coins: 1234, affordable: true });
    assert.equal(s.rankPill.textContent.trim(), '1,234');
    assert.doesNotMatch(s.rankPill.textContent, /rank/i);
    assert.equal(s.rankPill.getAttribute('aria-label'), 'Lug-Nuts — open Shed cosmetics');
    assert.equal(s.shedDot.hidden, false);
    s.rankPill.click();
    assert.deepEqual(calls, ['lug']);
    for (const gone of ['nextCard', 'roadCard', 'roadScrim', 'openRoad', 'closeRoad', 'setNext', 'endMissions', 'missionList', 'rankBadge']) assert.equal(s[gone], undefined, `${gone} is gone`);
    assert.equal(all(root).filter((n) => /sh-next|sh-road|sh-missions/.test(n.className || '')).length, 0, 'nothing of the missions or the Rank Road in the DOM');
    assert.equal(s.handleBack(), false);
  } finally { dom.uninstall(); }
});

test('the run-end card says the Lug-Nuts earned, with no mission rows', async () => {
  const { s, dom } = await shellRig();
  try {
    s.showEnd({ distance: 180, total: 1250, headline: 'Sweet as', medal: { id: 'gold', name: 'Gold' }, medalArt: '', coins: 21, missions: [{ text: 'old', done: true }] });
    assert.match(s.endCoins.textContent, /\+21 Lug-Nuts/);
    assert.match(s.endScore.textContent, /1,250 pts/);
    assert.equal(all(s.endCard).filter((n) => /sh-mission/.test(n.className || '')).length, 0);
    s.showEnd({ distance: 3, total: 0, coins: 0 });
    assert.match(s.endCoins.textContent, /No Lug-Nuts this time/);
  } finally { dom.uninstall(); }
});

test('Settings has no Active missions heading', async () => {
  const { s, dom } = await shellRig();
  try {
    s.openGear('home', { quick: [], more: [] });
    assert.doesNotMatch(s.gearCard.textContent, /mission/i);
    assert.doesNotMatch(s.gearBtn.getAttribute('aria-label'), /mission/i);
  } finally { dom.uninstall(); }
});

test('review (Phase 2): the About text names no ranks or missions; the Lug-Nut pill is not on a two-player pad', async () => {
  const { readFileSync } = await import('node:fs');
  const about = readFileSync(new URL('../js/ui/aboutSection.js', import.meta.url), 'utf8');
  const texts = [...about.matchAll(/text: '([^']*)'/g)].map((m) => m[1]).join(' | ');
  assert.doesNotMatch(texts, /\brank|mission/i);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { twoPlayer: true }).rank, false, 'nothing to spend in two-player: no pill to tap');
  assert.equal(hudFor(SHELL.READY_HILLTOP, {}).rank, true);
});

// ---- Release Phase 3: the Home button and the Main Menu; (Phase 8) the four-bench glass Tyre Shed ----
test('Phase 3: the HUD button back to the Main Menu says Home, with a house, not Menu and three bars', async () => {
  const calls = [];
  const { s, dom } = await shellRig({ onMenu: () => calls.push('home') });
  try {
    const { HOME_SVG } = await import('../js/ui/shell.js');
    assert.ok(s.menuBtn.classList.contains('sh-menubtn'));
    assert.equal(s.menuBtn.textContent.trim(), 'Home');
    assert.equal(s.menuBtn.getAttribute('aria-label'), 'Home — Main menu');
    const ico = s.menuBtn.querySelector('.sh-ico');
    assert.equal(ico.innerHTML, HOME_SVG);
    assert.match(HOME_SVG, /<path/); assert.doesNotMatch(HOME_SVG, /<rect/, 'no hamburger bars');
    assert.doesNotMatch(s.menuBtn.textContent, /menu/i);
    s.setView('READY_HILLTOP', {}); assert.equal(s.menuBtn.classList.contains('is-off'), false);
    s.setView('RUN_END_ORBIT', {}); assert.equal(s.menuBtn.classList.contains('is-off'), false);
    s.setView('ROLLING_CHASE', {}); assert.equal(s.menuBtn.classList.contains('is-off'), true, 'hidden while rolling');
    s.setView('READY_HILLTOP', { twoPlayer: true }); assert.equal(s.menuBtn.classList.contains('is-off'), true, 'hidden in two-player');
    s.setView('READY_HILLTOP', {});
    s.menuBtn.click();
    assert.deepEqual(calls, ['home']);
  } finally { dom.uninstall(); }
});

test('Phase 7: Floating Glass Home keeps every data-menu hook: the Lug-Nut pill, the sky wordmark, Daily / 1v1 / Settings and the Shed / World / Roll Now dock', async () => {
  const calls = [];
  const ids = ['onMenuPlay', 'onMenuShed', 'onMenuMaps', 'onMenuDaily', 'onMenu1v1', 'onMenuSettings'];
  const { s, dom } = await shellRig(Object.fromEntries(ids.map((id) => [id, () => calls.push(id)])));
  try {
    const { HOME_SVG } = await import('../js/ui/shell.js');
    const { TAB_ART, BADGE_ART, AREA_ART } = await import('../js/ui/art.js');
    s.setView('READY_HILLTOP', { menu: true });
    assert.equal(s.mainMenu.hidden, false);
    assert.equal(all(s.mainMenu).filter((n) => /sh-board|sh-menu-card|sh-hazard|tr-btn-icon/.test(n.className || '')).length, 0, 'no timber board, cards, hazard plate or iron plates');
    // every hook, each on exactly one button, each calling its own callback
    const buttons = all(s.mainMenu).filter((n) => n.tagName === 'BUTTON');
    for (const id of ids) {
      const hits = buttons.filter((n) => n.getAttribute('data-menu') === id);
      assert.equal(hits.length, 1, `${id}: one button`);
      hits[0].click();
    }
    assert.deepEqual(calls, ids);
    // the dock: Shed, the world, Roll Now (in that order), in one glass capsule
    assert.ok(s.menuDock.classList.contains('sh-glass') && s.menuDock.classList.contains('sh-home-dock'));
    assert.deepEqual(s.menuDock.children.map((b) => b.getAttribute('data-menu')), ['onMenuShed', 'onMenuMaps', 'onMenuPlay']);
    assert.equal(s.menuShed.textContent, 'Shed');
    assert.equal(s.menuShed.querySelector('img').getAttribute('src'), TAB_ART.tyre);
    assert.match(s.menuPlay.textContent, /^Roll Now→$/);
    assert.ok(s.menuPlay.classList.contains('sh-dock-go'));
    // top right: Daily, 1v1 and the gear, words only (no sentences)
    assert.ok(s.menuModes.classList.contains('sh-glass'));
    assert.deepEqual(s.menuModes.children.map((b) => b.getAttribute('data-menu')), ['onMenuDaily', 'onMenu1v1', 'onMenuSettings']);
    assert.equal(s.menuDaily.textContent, 'Daily'); assert.equal(s.menuDaily.querySelector('img').getAttribute('src'), BADGE_ART.daily);
    assert.equal(s.menu1v1.textContent, '1v1'); assert.equal(s.menu1v1.querySelector('img').getAttribute('src'), BADGE_ART.versus);
    assert.equal(s.menuSettings.textContent, '', 'the gear is an icon');
    assert.equal(s.menuSettings.getAttribute('aria-label'), 'Settings');
    assert.ok(s.menuSettings.querySelector('.sh-ico'));
    assert.equal(all(s.mainMenu).filter((n) => n.tagName === 'SMALL' || n.tagName === 'P').length, 0, 'no subtitles anywhere');
    // the sky wordmark: the place as an amber eyebrow and Tyre Roll, drawn only (no box, no touches: CSS)
    assert.equal(s.menuWord.getAttribute('aria-hidden'), 'true');
    assert.equal(s.menuWord.querySelector('.sh-home-title').textContent, 'Tyre Roll');
    assert.equal(s.menuAreaName.textContent, 'Awhitu');
    // what is equipped and where: the eyebrow, the world button and Roll Now's label
    s.setMenuSummary({ tyre: 'Dump Truck', spot: 'Trig Station', area: 'Fuji', areaId: 'kumano' });
    assert.equal(s.menuAreaName.textContent, 'Fuji');
    assert.equal(s.menuMaps.textContent, 'Fuji');
    assert.equal(s.menuAreaImg.src, AREA_ART.kumano, 'the world button shows the place\'s postcard');
    assert.equal(s.menuMaps.getAttribute('aria-label'), 'Worlds and spots: Fuji');
    assert.equal(s.menuPlay.getAttribute('aria-label'), 'Roll now: Dump Truck at Trig Station');
    // the Lug-Nut pill (top left) and its amber dot
    s.setWallet({ coins: 2500, affordable: true });
    assert.equal(s.menuLug.textContent, '2,500');
    assert.equal(s.menuShedDot.hidden, false);
    assert.match(s.menuLug.getAttribute('aria-label'), /2,500 Lug-Nuts .*afford/);
    s.setWallet({ coins: 3, affordable: false });
    assert.equal(s.menuShedDot.hidden, true);
    const before = calls.length;
    s.menuLug.click();
    assert.deepEqual(calls.slice(before), ['onMenuShed'], 'a tap on the pill opens the Shed');
    // Daily: its line in the label and the tooltip, not on the screen; none today: no button
    s.setMenuDaily({ label: 'Daily challenge · Fri 11 Dec', sub: 'Car tyre at Trig Station' });
    assert.equal(s.menuDaily.hidden, false);
    assert.equal(s.menuDaily.title, 'Car tyre at Trig Station');
    assert.equal(s.menuDaily.getAttribute('aria-label'), 'Daily challenge: Car tyre at Trig Station');
    assert.equal(s.menuDaily.textContent, 'Daily');
    s.setMenuDaily({ label: 'Daily challenge · Fri 11 Dec', sub: '' });
    assert.equal(s.menuDaily.title, 'Daily challenge · Fri 11 Dec');
    s.setMenuDaily(null);
    assert.equal(s.menuDaily.hidden, true);
    // the house Home button is still on the pad
    assert.equal(s.menuBtn.querySelector('.sh-ico').innerHTML, HOME_SVG);
    s.setView('READY_HILLTOP', {});
    assert.equal(s.mainMenu.hidden, true);
  } finally { dom.uninstall(); }
});

test('Phase 7: the pad\'s bottom bar says Tyre Shed, Roll · Lob · Frisbee and Worlds', async () => {
  const calls = [];
  const { s, dom } = await shellRig({ onMap: () => calls.push('map'), onShed: () => calls.push('shed') });
  try {
    s.setView('READY_HILLTOP', {});
    assert.equal(s.mapBtn.textContent, 'Worlds');
    assert.doesNotMatch(s.mapBtn.textContent, /Map · 1v1/);
    assert.match(s.mapBtn.getAttribute('aria-label'), /^Worlds: maps and launch spots$/);
    assert.equal(s.shedBtn.textContent, 'Tyre Shed');
    assert.deepEqual(s.stanceBtns.map((b) => b.textContent), ['Roll', 'Lob', 'Frisbee']);
    s.mapBtn.click(); s.shedBtn.click();
    assert.deepEqual(calls, ['map', 'shed']);
  } finally { dom.uninstall(); }
});

/** The Shed as the game drives it: the real panel in the fake DOM, every tap through shedApply, then drawn again. */
async function shedRig({ credits = 0 } = {}) {
  const { s, dom } = await shellRig();
  const { shedModel, shedApply, freshShedView } = await import('../js/game/shedBench.js');
  const { freshProgress } = await import('../js/game/progression.js');
  const { cleanPicks, throwSelection } = await import('../js/game/selection.js');
  const { buildWheelSpec } = await import('../js/data/tyres.js');
  const { Wallet } = await import('../js/game/wallet.js');
  const { applyLook } = await import('../js/data/cosmetics.js');
  const mem = new Map();
  const wallet = new Wallet({ get: (k) => (mem.has(k) ? JSON.parse(mem.get(k)) : null), set: (k, v) => mem.set(k, JSON.stringify(v)) });
  wallet.credits = credits;
  const specFor = (sel) => {
    const fam = buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex, {});
    const sp = buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex, { pressureKPa: fam.ratedPressureKPa ? fam.ratedPressureKPa * sel.psi : undefined, weights: sel.weights });
    sp.visual = applyLook(sp.visual, sel.look);
    sp.look = sel.look;
    return sp;
  };
  const ctx = { prog: freshProgress(), picks: cleanPicks({}), view: null, wallet, specFor, mp: null };
  ctx.view = freshShedView(ctx.prog, 'tyre');
  const draw = () => { ctx.model = shedModel(ctx); s.showShed(ctx.model); };
  s.on.onShedPick = (k, v) => { shedApply(ctx, k, v); draw(); };
  s.setView('SHED_WORKBENCH', {});
  draw();
  const sel = () => throwSelection(ctx.prog, ctx.picks, 'trig', wallet.look);
  const P = s.shedPanel;
  const kids = (box) => box.children.filter((n) => n.tagName === 'BUTTON');
  return { s, dom, ctx, sel, P, kids, wallet, draw };
}

test('1.39: five benches (Tyre, Rim, Air, Weights, Paint) in a glass dock; the name, three bars and the size tier up top; no spec sheet', async () => {
  const { s, dom, P, ctx } = await shedRig();
  try {
    assert.equal(s.garage.hidden, false);
    assert.equal(s.garage, P.el);
    assert.deepEqual(Object.keys(P.tabBtns), ['tyre', 'rim', 'air', 'lead', 'shop']);
    assert.deepEqual(Object.values(P.tabBtns).map((b) => b.textContent), ['Tyre', 'Rim', 'Air', 'Weights', 'Paint']);
    for (const id of ['tyre', 'rim', 'air', 'lead', 'shop']) {
      P.tabBtns[id].click();
      assert.equal(ctx.view.tab, id);
      assert.equal(P.tabBtns[id].getAttribute('aria-selected'), 'true');
      assert.equal(P.strips[id].hidden, false);
      assert.equal(Object.values(P.strips).filter((b) => !b.hidden).length, 1, 'one bench at a time');
      // 1.39 playtest: the S / M / L / XL pills belong to the Tyre bench only
      assert.equal(P.sizeRow.hidden, id !== 'tyre', `${id}: size pills ${id === 'tyre' ? 'shown' : 'hidden'}`);
    }
    assert.match(P.sizeBtn.getAttribute('aria-label'), /^Tyre size M\b/);
    // the glass: the title pill, the Lug-Nut pill, the dock and the Buy bar are all frosted capsules
    for (const g of [P.titlePill, P.lugBtn, P.dock, P.buyBar]) assert.ok(g.classList.contains('sh-glass'), g.className);
    assert.equal(P.nameEl.textContent, 'Ute Radial');
    assert.deepEqual(ctx.model.meters.map((x) => x.label), ['Speed', 'Bounce', 'Smash']);
    for (const id of ['speed', 'bounce', 'smash']) {
      assert.match(P.meters[id].fill.style.transform, /^scaleX\((0|1|0\.\d+)\)$/);
      assert.ok(!/\d/.test(P.meters[id].row.textContent), `${id}: a bar, no number`);
    }
    assert.equal(P.el.querySelector('.sh-specsheet'), null, 'no spec sheet');
    assert.equal(P.el.querySelector('.sh-spec'), null);
    assert.equal(P.el.querySelector('.sh-slider'), null, 'no PSI slider');
    assert.equal(P.backBtn.getAttribute('aria-label'), 'Back');
    assert.equal(P.doneBtn.textContent, 'Done →');
    assert.equal(P.lugBtn.hidden, false);
    // the Lug-Nut pill opens Paint
    P.tabBtns.tyre.click(); P.lugBtn.click();
    assert.equal(ctx.view.tab, 'shop');
    // the whole screen is the preview: the wheel spins under the open middle
    assert.equal(typeof P.previewRect(), 'object');
    s.setView('READY_HILLTOP', {});
    assert.equal(s.garage.hidden, true);
  } finally { dom.uninstall(); }
});

test('Phase 8: every Shed tyre (19) in one strip and every size of every family through the S / M / L / XL pills; no tyre code is ever button text', async () => {
  const { dom, P, ctx, sel, kids } = await shedRig();
  const { SHED_TYRES } = await import('../js/game/progression.js');
  const { SHED_CATEGORIES } = await import('../js/game/shedBench.js');
  const { TYRES } = await import('../js/data/tyres.js');
  const CODE = /\d{2,3}\/\d{2}|R\d{2}|\d+(\.\d+)?\s*(x|×)\s*\d+|"|mm|in\b/;
  try {
    P.tabBtns.tyre.click();
    const seenTyres = new Set(), seenSizes = new Set();
    assert.equal(kids(P.tyreStrip).length, 19);
    // in kind order (bikes first, ...)
    const catOrder = SHED_CATEGORIES.map((c) => c.id);
    const cats = kids(P.tyreStrip).map((b) => catOrder.indexOf(b.getAttribute('data-cat')));
    assert.deepEqual(cats, [...cats].sort((x, y) => x - y), 'the strip runs in kind order');
    for (let ti = 0; ti < 19; ti++) {
      const card = kids(P.tyreStrip)[ti];
      card.click();
      const t = SHED_TYRES.find((x) => x.id === card.getAttribute('data-id'));
      assert.equal(ctx.prog.equipped, t.id, `${t.name} equipped on one tap`);
      assert.equal(card.textContent, t.name);
      assert.equal(kids(P.tyreStrip)[ti].getAttribute('aria-checked'), 'true');
      assert.equal(sel().tyreId, t.tyreId);
      seenTyres.add(t.id);
      const fam = TYRES.find((f) => f.id === t.tyreId);
      if (fam.sizes.length < 2) assert.equal(P.sizeRow.hidden, true, `${t.name}: one size, no pills`);
      else assert.equal(kids(P.sizeRow).length, fam.sizes.length, `${t.name}: a pill per size`);
      for (let si = 0; si < fam.sizes.length; si++) {
        if (fam.sizes.length > 1) kids(P.sizeRow)[si].click();
        assert.equal(sel().sizeIndex, si, `${t.name} thrown at ${fam.sizes[si].label}`);
        const pill = kids(P.sizeRow)[si];
        if (pill) {
          assert.ok(!CODE.test(pill.textContent), `${t.name}: the pill says ${pill.textContent}, not a code`);
          assert.match(pill.getAttribute('aria-label'), new RegExp(fam.sizes[si].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the code is for a screen reader');
          assert.equal(pill.getAttribute('title'), fam.sizes[si].label);
          assert.equal(pill.getAttribute('aria-checked'), 'true');
        }
        assert.ok(!CODE.test(P.sizeBtn.textContent), `the tier up top: ${P.sizeBtn.textContent}`);
        assert.equal(P.sizeBtn.textContent, ctx.model.sizeShort);
        seenSizes.add(`${fam.id}:${si}`);
      }
      // the tier up top steps to the next size (and round)
      if (fam.sizes.length > 1) {
        const was = sel().sizeIndex;
        P.sizeBtn.click();
        assert.equal(sel().sizeIndex, (was + 1) % fam.sizes.length);
      }
      for (const b of P.el.querySelectorAll('button')) assert.ok(!/\d{3}\/\d{2}R\d{2}/.test(b.textContent), `no tyre code on a button: ${b.textContent}`);
    }
    assert.equal(seenTyres.size, SHED_TYRES.length);
    assert.equal(SHED_TYRES.length, 19);
    const total = TYRES.reduce((n, f) => n + f.sizes.length, 0);
    assert.equal(seenSizes.size, total, `all ${total} sizes of the ${TYRES.length} families`);
  } finally { dom.uninstall(); }
});

test('1.39: Rim offers No rim (never on a solid tyre); Air is Soft / Stock / Hard (locked, with its reason, on No rim or a solid tyre); Weights is None / Balanced / Lopsided / Wobbly and Light / Heavy / Max, each what is thrown', async () => {
  const { dom, P, ctx, sel, kids, s } = await shedRig();
  const { rimsFor } = await import('../js/data/tyres.js');
  try {
    P.tabBtns.rim.click();
    const rims = kids(P.rimStrip).map((b) => b.textContent);
    assert.equal(rims[0], 'No rim');
    assert.equal(rims.length, 1 + rimsFor('car').length);
    kids(P.rimStrip)[0].click();
    assert.equal(sel().rimId, 'none');
    P.tabBtns.air.click();
    assert.deepEqual(kids(P.airSeg).map((b) => b.textContent), ['Soft', 'Stock', 'Hard']);
    assert.ok(kids(P.airSeg).every((b) => b.getAttribute('aria-disabled') === 'true'), 'no rim: no air');
    assert.equal(P.airTag.hidden, false);
    assert.equal(P.airTag.textContent, 'No rim');
    const before = sel().psi;
    kids(P.airSeg)[2].click();
    assert.equal(sel().psi, before, 'a locked Air does nothing');
    P.tabBtns.rim.click(); kids(P.rimStrip)[1].click();
    assert.equal(sel().rimId, rimsFor('car')[0].id);
    // a solid tyre: no "No rim", and no air
    s.on.onShedPick('tyre', 'forklift');
    P.tabBtns.rim.click();
    assert.ok(!kids(P.rimStrip).some((b) => b.textContent === 'No rim'));
    P.tabBtns.air.click();
    assert.equal(P.airTag.textContent, 'Solid');
    assert.ok(kids(P.airSeg).every((b) => b.getAttribute('aria-disabled') === 'true'));
    s.on.onShedPick('tyre', 'roadRadial');
    assert.equal(P.airTag.hidden, true);
    assert.ok(kids(P.airSeg).every((b) => b.getAttribute('aria-disabled') === 'false'));
    // Air: three stops, each the throw's psi
    for (const [i, want] of [[0, 0.6], [2, 1.4], [1, 1]]) {
      kids(P.airSeg)[i].click();
      assert.equal(sel().psi, want);
      assert.equal(kids(P.airSeg)[i].getAttribute('aria-checked'), 'true');
      assert.equal(kids(P.airSeg).filter((b) => b.getAttribute('aria-checked') === 'true').length, 1);
    }
    // the old names still work: psi, usual
    s.on.onShedPick('psi', 1.3); assert.equal(sel().psi, 1.3);
    assert.equal(kids(P.airSeg)[2].getAttribute('aria-checked'), 'true', '1.3 shows as Hard');
    s.on.onShedPick('usual'); assert.equal(sel().psi, 1);
    assert.match(P.tabBtns.air.getAttribute('aria-label'), /^Air: /);
    // Weights: the kind, then how much (off until there is some lead)
    P.tabBtns.lead.click();
    assert.equal(P.strips.lead.hidden, false);
    assert.deepEqual(kids(P.kindSeg).map((b) => b.textContent), ['None', 'Balanced', 'Lopsided', 'Wobbly']);
    assert.deepEqual(kids(P.amtSeg).map((b) => b.textContent), ['Light', 'Heavy', 'Max']);
    assert.equal(sel().weights, undefined);
    assert.equal(kids(P.kindSeg)[0].getAttribute('aria-checked'), 'true');
    assert.ok(kids(P.amtSeg).every((b) => b.getAttribute('aria-disabled') === 'true'), 'no lead: no amount');
    assert.ok(P.amtSeg.classList.contains('is-off'));
    kids(P.amtSeg)[2].click();
    assert.equal(sel().weights, undefined, 'an amount with no lead does nothing');
    for (const [k, kind] of [[1, 'balanced'], [2, 'lopsided'], [3, 'wobble']]) {
      kids(P.kindSeg)[k].click();
      assert.equal(sel().weights.kind, kind);
      assert.equal(kids(P.kindSeg)[k].getAttribute('aria-checked'), 'true');
      assert.equal(kids(P.kindSeg).filter((b) => b.getAttribute('aria-checked') === 'true').length, 1);
      assert.ok(kids(P.amtSeg).every((b) => b.getAttribute('aria-disabled') === 'false'));
      for (const [a, amount] of [[0, 0.05], [1, 0.2], [2, 0.5]]) {
        kids(P.amtSeg)[a].click();
        assert.deepEqual(sel().weights, { kind, amount });
        assert.equal(kids(P.amtSeg)[a].getAttribute('aria-checked'), 'true');
      }
    }
    assert.match(P.tabBtns.lead.getAttribute('aria-label'), /^Weights: Wobbly · Max/);
    kids(P.kindSeg)[0].click();
    assert.equal(sel().weights, undefined);
    assert.match(P.tabBtns.lead.getAttribute('aria-label'), /^Weights: None/);
    // the old names still work: Balance Wild is two lumps at Max
    s.on.onShedPick('balanceStop', 'wild');
    assert.deepEqual(sel().weights, { kind: 'wobble', amount: 0.5 });
    assert.equal(kids(P.kindSeg)[3].getAttribute('aria-checked'), 'true');
  } finally { dom.uninstall(); }
});

test('Phase 8: Paint tries a look on the Shed wheel only; it reaches the throw once bought and never before', async () => {
  const { dom, P, ctx, sel, kids, wallet, s } = await shedRig({ credits: 100 });
  const { SLOTS, cosmeticById } = await import('../js/data/cosmetics.js');
  try {
    P.tabBtns.shop.click();
    assert.equal(P.slotStrip.hidden, false);
    assert.equal(P.sizeRow.hidden, true, 'the slots take the sizes\' place in the head');
    assert.deepEqual(kids(P.slotStrip).map((b) => b.textContent), SLOTS.map((x) => x.name));
    assert.equal(kids(P.slotStrip).length, 8, 'eight slots: no Tread pattern slot (1.39)');
    assert.ok(!kids(P.slotStrip).some((b) => /tread pattern|^tread$/i.test(b.textContent)));
    assert.equal(P.coinNum.textContent, '100');
    const cards = kids(P.swatchStrip);
    assert.ok(cards.every((b) => b.classList.contains('sh-shd-swatch')));
    const i = ctx.model.shop.items.findIndex((c) => c.id === 'tread.hotpink');
    assert.match(cards[i].querySelector('.sh-shd-price').textContent, /^\d[\d,]*$/, 'its price tag');
    cards[i].click();
    assert.equal(ctx.view.trying, 'tread.hotpink');
    assert.equal(ctx.model.selection.look.tread, 'tread.hotpink', 'on the Shed wheel');
    assert.notEqual(sel().look.tread, 'tread.hotpink', 'not on the throw');
    assert.equal(P.buyBar.hidden, false);
    assert.match(P.buyBtn.textContent, /^Buy \d/);
    assert.equal(P.buyBtn.disabled, true, 'not enough Lug-Nuts');
    s.on.onShedPick('buy');
    assert.equal(wallet.owns('tread.hotpink'), false);
    assert.notEqual(sel().look.tread, 'tread.hotpink');
    // another bench hides the Buy bar, and the try-on still never reaches the throw
    P.tabBtns.tyre.click();
    assert.equal(P.buyBar.hidden, true);
    assert.notEqual(sel().look.tread, 'tread.hotpink');
    // (closing the Shed clears the try-on: main.js closeShed)
    ctx.view.trying = null; s.on.onShedPick('tab', 'shop');
    assert.notEqual(ctx.model.selection.look.tread, 'tread.hotpink', 'gone from the Shed wheel once the try-on is cleared');
    // with the Lug-Nuts: bought, on, and on the throw
    wallet.credits = 5000;
    s.on.onShedPick('item', 'tread.hotpink');
    assert.equal(P.buyBtn.disabled, false);
    P.buyBtn.click();
    assert.equal(wallet.owns('tread.hotpink'), true);
    assert.equal(ctx.view.trying, null);
    assert.equal(sel().look.tread, 'tread.hotpink');
    assert.equal(wallet.credits, 5000 - cosmeticById('tread.hotpink').price);
    const worn = kids(P.swatchStrip)[ctx.model.shop.items.findIndex((c) => c.id === 'tread.hotpink')];
    assert.equal(worn.querySelector('.sh-shd-price').textContent, '✓', 'the worn one has a check');
    // another slot: the slot pills change what the swatches sell
    kids(P.slotStrip)[5].click();
    assert.equal(ctx.view.slot, SLOTS[5].id);
    assert.ok(ctx.model.shop.items.every((c) => c.slot === SLOTS[5].id));
  } finally { dom.uninstall(); }
});

test('1.39: openShed / shedCategory names: air and feel open Air; lead and weights open Weights; shop, look and paint open Paint', async () => {
  const { shedTabId, SHED_TABS } = await import('../js/game/shedBench.js');
  assert.deepEqual(SHED_TABS.map((t) => [t.id, t.label]), [['tyre', 'Tyre'], ['rim', 'Rim'], ['air', 'Air'], ['lead', 'Weights'], ['shop', 'Paint']]);
  assert.deepEqual(['tyre', 'rim', 'air', 'lead', 'weights', 'feel', 'shop', 'look', 'looks', 'paint', 'nope'].map(shedTabId),
    ['tyre', 'rim', 'air', 'lead', 'lead', 'air', 'shop', 'shop', 'shop', 'shop', 'tyre']);
});

test('Phase 8: the size tier is S / M / L / XL, never a code; Done says the two-player next step; the Lug-Nut pill is hidden in two-player', async () => {
  const { sizeTierLabel, shedModel } = await import('../js/game/shedBench.js');
  assert.equal(sizeTierLabel(0, 1), 'M');
  assert.deepEqual([0, 1].map((i) => sizeTierLabel(i, 2)), ['S', 'L']);
  assert.deepEqual([0, 1, 2].map((i) => sizeTierLabel(i, 3)), ['S', 'M', 'L']);
  assert.deepEqual([0, 1, 2, 3].map((i) => sizeTierLabel(i, 4)), ['S', 'M', 'L', 'XL']);
  const { dom, P, ctx, s } = await shedRig();
  try {
    assert.equal(ctx.model.done, 'Done →');
    ctx.mp = { garageLabel: 'Ready →' };
    ctx.model = shedModel(ctx); s.showShed(ctx.model);
    assert.equal(P.doneBtn.textContent, 'Ready →');
    assert.equal(P.lugBtn.hidden, true);
    ctx.mp = {};
    ctx.model = shedModel(ctx); s.showShed(ctx.model);
    assert.equal(P.doneBtn.textContent, 'Pick a launch spot');
  } finally { dom.uninstall(); }
});

// ---- Phase 8 review fixes ----
test('Phase 8 review: opening the Shed brings the tyre that is on into view (the strip is drawn while still hidden)', async () => {
  const { s, dom } = await shellRig();
  const { shedModel, freshShedView } = await import('../js/game/shedBench.js');
  const { freshProgress } = await import('../js/game/progression.js');
  const { cleanPicks } = await import('../js/game/selection.js');
  try {
    const ctx = { prog: { ...freshProgress(), equipped: 'tractorLug' }, picks: cleanPicks({}), view: null, wallet: null, mp: null };
    ctx.view = freshShedView(ctx.prog, 'tyre');
    const P = s.shedPanel;
    s.setView('READY_HILLTOP', {});
    s.showShed(shedModel(ctx));                  // (main.js openShed: drawn first, the garage still hidden)
    const on = P.tyreStrip.children.find((b) => b.getAttribute('data-id') === 'tractorLug');
    let seen = 0; on.scrollIntoView = () => { seen++; };
    s.setView('SHED_WORKBENCH', {});            // (then syncShell shows it)
    assert.equal(s.garage.hidden, false);
    assert.ok(seen >= 1, 'the worn tyre was scrolled into view when the Shed came up');
  } finally { dom.uninstall(); }
});

test('Phase 8 review: in two-player there is no Back arrow that goes forward; the Lug-Nut count is short enough for the top bar; a locked Air stop says why', async () => {
  const { shedModel } = await import('../js/game/shedBench.js');
  const { dom, P, ctx, s, kids, wallet } = await shedRig();
  try {
    assert.equal(P.backBtn.hidden, false);
    ctx.mp = { garageLabel: 'Pick a launch spot' };
    ctx.model = shedModel(ctx); s.showShed(ctx.model);
    assert.equal(P.backBtn.hidden, true, 'two players: Done is the only way on');
    ctx.mp = null;
    wallet.credits = 123456;
    ctx.model = shedModel(ctx); s.showShed(ctx.model);
    assert.equal(P.backBtn.hidden, false);
    assert.equal(P.coinNum.textContent, '123k');
    assert.match(P.lugBtn.getAttribute('aria-label'), /123,456 Lug-Nuts/);
    wallet.credits = 9999; ctx.model = shedModel(ctx); s.showShed(ctx.model);
    assert.equal(P.coinNum.textContent, '9,999');
    s.on.onShedPick('rim', 'none'); P.tabBtns.air.click();
    assert.ok(kids(P.airSeg).every((b) => /No rim/.test(b.getAttribute('aria-label'))), kids(P.airSeg).map((b) => b.getAttribute('aria-label')).join());
  } finally { dom.uninstall(); }
});

test('Phase 8 review: the Buy bar follows the dock\'s height when it changes (a turn of the phone), not only when the Shed is drawn', async () => {
  const seen = [];
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; seen.push(this); } observe(el) { this.el = el; } disconnect() {} };
  try {
    const { dom, P } = await shedRig();
    try {
      const ro = seen.find((o) => o.el === P.dock);
      assert.ok(ro, 'the dock is watched');
      Object.defineProperty(P.dock, 'offsetHeight', { value: 164, configurable: true });
      ro.cb([{ target: P.dock }]);
      assert.equal(P.el.style.getPropertyValue ? P.el.style.getPropertyValue('--dock-h') : P.el.style['--dock-h'], '164px');
    } finally { dom.uninstall(); }
  } finally { delete globalThis.ResizeObserver; }
});

// ---- 1.39 playtest: PUSH, a throw without a flick ----
test('1.39: PUSH is on the pad (boot, back from the Shed, Worlds, Settings, ROLL AGAIN, my go in 1v1) and nowhere else', async () => {
  const R = SHELL.READY_HILLTOP;
  assert.equal(hudFor(R, {}).push, true, 'boot');
  assert.equal(hudFor(R, { ftue: true, coldBoot: true }).push, true, 'first run');
  assert.equal(hudFor(R, { twoPlayer: true }).push, true, '1v1, my go');
  assert.equal(hudFor(R, { twoPlayer: true, watching: true }).push, false, '1v1, their go');
  assert.equal(hudFor(R, { menu: true }).push, false, 'the Main Menu');
  assert.equal(hudFor(R, { modal: true }).push, false, 'the lobby');
  for (const st of [SHELL.SHED_WORKBENCH, SHELL.RIDGE_OVERLOOK, SHELL.ROLLING_CHASE, SHELL.RUN_END_ORBIT]) assert.equal(hudFor(st, {}).push, false, st);
  const { s, dom } = await shellRig({});
  try {
    assert.equal(s.pushBtn.hidden, false, 'on at boot');
    assert.ok(s.pushBtn.classList.contains('sh-glass') && s.pushBtn.classList.contains('sh-pushbtn'));
    assert.equal(s.pushBtn.textContent, 'PUSH');
    for (const st of [SHELL.SHED_WORKBENCH, SHELL.RIDGE_OVERLOOK, SHELL.ROLLING_CHASE, SHELL.RUN_END_ORBIT]) {
      s.setView(st, {}); assert.equal(s.pushBtn.hidden, true, st);
      s.setView(R, {}); assert.equal(s.pushBtn.hidden, false, `back from ${st}`);
    }
    s.setView(R, { menu: true }); assert.equal(s.pushBtn.hidden, true, 'under the menu');
  } finally { dom.uninstall(); }
});

test('1.39: PUSH power: a tap is 0.88; a hold ramps 0.25 -> 1 over 0.85 s and a full one is a snap', async () => {
  const { pushPower, TAP_MS, CHARGE_MS } = await import('../js/ui/pushButton.js');
  assert.equal(TAP_MS, 180); assert.equal(CHARGE_MS, 850);
  assert.deepEqual(pushPower(0), { power: 0.88, snap: false, tap: true });
  assert.deepEqual(pushPower(179), { power: 0.88, snap: false, tap: true });
  const h = pushPower(180); assert.equal(h.tap, false); assert.ok(h.power > 0.25 && h.power < 0.45, String(h.power));
  assert.ok(Math.abs(pushPower(425).power - 0.625) < 1e-9);
  assert.equal(pushPower(425).snap, false);
  assert.deepEqual(pushPower(850), { power: 1, snap: true, tap: false });
  assert.deepEqual(pushPower(5000), { power: 1, snap: true, tap: false });
  assert.equal(pushPower(800).snap, true, '0.956: a snap');
});

test('1.39: PUSH by finger: a tap throws, a hold charges (scaleX bar, the wind-up) and its release throws; a cancel or a menu throws nothing', async () => {
  const { PushPress } = await import('../js/ui/pushButton.js');
  let now = 1000;
  const raf = globalThis.requestAnimationFrame; delete globalThis.requestAnimationFrame;
  const got = [], charges = []; let aborts = 0;
  const { s, dom } = await shellRig({ onPush: (x) => got.push(x), onPushCharge: (p) => charges.push(p), onPushAbort: () => aborts++ });
  try {
    s.push._now = () => now;
    const B = s.pushBtn, ev = (type, extra = {}) => B.dispatchEvent(new dom.Event(type, { bubbles: true, pointerId: 7, button: 0, ...extra }));
    // a tap
    ev('pointerdown'); now += 90; ev('pointerup'); B.click();
    assert.deepEqual(got, [{ power: 0.88, snap: false, tap: true }], 'one throw: the click after the pointerup is the same press');
    assert.equal(charges.length, 0, 'a tap does not wind up');
    // a hold
    got.length = 0;
    ev('pointerdown');
    assert.ok(B.classList.contains('is-held'));
    now += 400; s.push.tick(now);
    assert.match(s.pushFill.style.transform, /^scaleX\(0\.\d+\)$/);
    const mid = parseFloat(s.pushFill.style.transform.slice(7));
    now += 300; s.push.tick(now);
    assert.ok(parseFloat(s.pushFill.style.transform.slice(7)) > mid, 'the bar grows');
    assert.ok(charges.length >= 2 && charges.at(-1) > charges[0], 'the camera winds up as it charges');
    now += 200; ev('pointerup'); B.click();
    assert.equal(got.length, 1);
    assert.equal(got[0].power, 1); assert.equal(got[0].snap, true);
    assert.equal(s.pushFill.style.transform, 'scaleX(0)');
    assert.ok(!B.classList.contains('is-held'));
    // a cancelled press
    got.length = 0;
    ev('pointerdown'); now += 300; ev('pointercancel'); now += 10; ev('pointerup');
    assert.equal(got.length, 0); assert.equal(aborts, 1);
    // a menu opening over a held PUSH
    ev('pointerdown'); now += 300;
    s.setView(SHELL.READY_HILLTOP, { menu: true });
    ev('pointerup');
    assert.equal(got.length, 0, 'no throw'); assert.equal(aborts, 2);
    // the keyboard: Enter on the focused button is a click with no pointer: a tap
    s.setView(SHELL.READY_HILLTOP, {});
    B.click();
    assert.deepEqual(got, [{ power: 0.88, snap: false, tap: true }]);
    assert.ok(PushPress);
  } finally { dom.uninstall(); if (raf) globalThis.requestAnimationFrame = raf; }
});

test('1.39: PUSH throws along the pose the touch rig holds (aim, lean, stance) and only while aiming', async () => {
  const { TouchRig } = await import('../js/ui/touchRig.js');
  const dom = (await import('./lib/fakeDom.mjs')).install();
  try {
    const layer = document.createElement('div');
    const thrown = [];
    const rig = new TouchRig(layer, { getTyreScreenBounds: () => null, fov: () => ({ vFov: 50, aspect: 1 }), on: { onThrow: (p) => thrown.push(p) } });
    rig.setStance('lob'); rig.setMode('aim'); rig.setAim(0.2);
    assert.equal(rig.push(0.88, false), true);
    assert.equal(thrown.length, 1);
    assert.equal(thrown[0].power, 0.88); assert.ok(Math.abs(thrown[0].aimYaw - 0.2) < 1e-9); assert.equal(thrown[0].style, rig.params.style);
    assert.equal(rig.push(1, true), true); assert.equal(thrown[1].snap, true);
    rig.setMode('off');
    assert.equal(rig.push(0.88), false); assert.equal(thrown.length, 2, 'not while the pad is off');
  } finally { dom.uninstall(); }
});

test('review 1.39: a long press with no click after it (Android) does not eat the next keyboard or TalkBack press of PUSH', async () => {
  let now = 1000;
  const raf = globalThis.requestAnimationFrame; delete globalThis.requestAnimationFrame;
  const got = [];
  const { s, dom } = await shellRig({ onPush: (x) => got.push(x) });
  try {
    s.push._now = () => now;
    const ev = (type) => s.pushBtn.dispatchEvent(new dom.Event(type, { bubbles: true, pointerId: 3, button: 0 }));
    ev('pointerdown'); now += 900; ev('pointerup');           // (a full charge: no click follows on Android)
    assert.equal(got.length, 1);
    now += 5000;
    s.pushBtn.dispatchEvent(new dom.Event('click', { bubbles: true, detail: 0 }));     // (Enter, later)
    assert.equal(got.length, 2, 'the keyboard press throws');
    assert.equal(got[1].tap, true);
  } finally { dom.uninstall(); if (raf) globalThis.requestAnimationFrame = raf; }
});

test('review 1.39: a press of PUSH reaches the page (the sound wakes up on it) and gets the press tick like every button', async () => {
  const raf = globalThis.requestAnimationFrame; delete globalThis.requestAnimationFrame;
  const { s, dom } = await shellRig({ onPush: () => {} });
  try {
    const seen = [];
    for (const t of ['pointerdown', 'pointerup', 'click']) document.body.addEventListener(t, () => seen.push(t));
    for (const t of ['pointerdown', 'pointerup']) s.pushBtn.dispatchEvent(new dom.Event(t, { bubbles: true, pointerId: 1, button: 0 }));
    assert.deepEqual(seen, ['pointerdown', 'pointerup'], 'not stopped on the way up');
    const src = (await import('node:fs')).readFileSync(new URL('../js/ui/dom.js', import.meta.url), 'utf8');
    assert.match(src.match(/const PRESSABLE = '([^']+)'/)[1], /\.sh-pushbtn\b/, 'the press tick and haptic');
  } finally { dom.uninstall(); if (raf) globalThis.requestAnimationFrame = raf; }
});

test('review 1.39: PUSH is not shown while it cannot throw (my 1v1 throw is in, a spot throw is lining up)', () => {
  assert.equal(hudFor(SHELL.READY_HILLTOP, { pushBusy: true }).push, false);
  assert.equal(hudFor(SHELL.READY_HILLTOP, { pushBusy: false }).push, true);
});

test('1.40: while rolling, speed in km/h on the left of the distance and the score on the right', async () => {
  const { s, dom } = await shellRig({});
  try {
    s.setView(SHELL.ROLLING_CHASE, {});
    s.runReset();
    s.runUpdate(123.7, 25, 8540.4);
    assert.equal(s.distNum.textContent, '123');
    assert.equal(s.speedNum.textContent, '90', '25 m/s is 90 km/h');
    assert.equal(s.scoreNum.textContent, '8,540');
    const kids = s.dist.children;
    assert.equal(kids[0], s.speedPill, 'speed first (left)');
    assert.equal(kids[kids.length - 1], s.scorePill, 'score last (right)');
    assert.match(s.speedPill.textContent, /km\/h$/);
    s.runUpdate(124, NaN, -5);
    assert.equal(s.speedNum.textContent, '0'); assert.equal(s.scoreNum.textContent, '0');
    s.runReset();
    assert.equal(s.speedNum.textContent, '0'); assert.equal(s.scoreNum.textContent, '0'); assert.equal(s.distNum.textContent, '0');
  } finally { dom.uninstall(); }
});

// ---- 1.41: a toast is one short line, TOAST_MAX characters at most ----
test('1.41: clampToast keeps short text, closes up spaces, cuts long text with an ellipsis, counts an emoji as one', async () => {
  const { TOAST_MAX, clampToast } = await import('../js/ui/shell.js');
  assert.equal(TOAST_MAX, 28);
  assert.equal(clampToast('Splash!'), 'Splash!');
  assert.equal(clampToast('  Fire \n  out  '), 'Fire out');
  assert.equal(clampToast(''), ''); assert.equal(clampToast(null), ''); assert.equal(clampToast(undefined), '');
  assert.equal(clampToast(42), '42');
  const exact = 'x'.repeat(28);
  assert.equal(clampToast(exact), exact, 'exactly 28 is left alone');
  const long = clampToast('The edge of the map: no way through');
  assert.equal([...long].length, 28); assert.ok(long.endsWith('…'));
  assert.equal(clampToast('abcd efgh', 6), 'abcd…', 'no space left before the ellipsis');
  // 🔥 is two UTF-16 units but one character: 27 of them plus one letter fits, and is not cut
  const fire = '🔥'.repeat(27) + 'a';
  assert.equal(fire.length, 55); assert.equal(clampToast(fire), fire);
  const cut = clampToast('🔥'.repeat(40));
  assert.equal([...cut].length, 28); assert.equal(cut, '🔥'.repeat(27) + '…', 'never splits an emoji in half');
});

test('1.41: Shell.toast shows the clamped text on one line, and nothing for an empty one', async () => {
  const { s, dom } = await shellRig({});
  try {
    s.toast('Splash!', 1000);
    assert.equal(s.toastEl.textContent, 'Splash!'); assert.equal(s.toastEl.hidden, false);
    s.toast('That place would not load. Still at Awhitu.', 1000);
    assert.ok([...s.toastEl.textContent].length <= 28 && s.toastEl.textContent.endsWith('…'), s.toastEl.textContent);
    s.hideToast();
    s.toast('   ', 1000);
    assert.equal(s.toastEl.hidden, true, 'an empty toast is not shown');
    s.hideToast();
  } finally { dom.uninstall(); }
  const css = readFileSync(new URL('../css/game.css', import.meta.url), 'utf8');
  const rule = css.match(/\.sh-toast \{([^}]*)\}/)[1];
  for (const want of ['white-space: nowrap', 'overflow: hidden', 'text-overflow: ellipsis', 'max-width: min(320px, calc(100vw - var(--sh-sal) - var(--sh-sar) - 24px))'])
    assert.ok(rule.includes(want), want);
});

// Every toast the code writes fits without being cut. The first argument of each .toast( call is read from the
// source; each quoted string in it is measured as it is, each template with every ${...} counted as 4 characters (a
// speed, a percentage, a short score); a toast: '...' field (stuffAreas.js) is measured too.
function toastArgs(src) {
  const out = [];
  let i = 0;
  while ((i = src.indexOf('.toast(', i)) >= 0) {
    i += 7;
    let depth = 0, j = i, q = null;
    for (; j < src.length; j++) {
      const c = src[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') { if (depth === 0) break; depth--; }
      else if (c === ',' && depth === 0) break;
    }
    out.push(src.slice(i, j));
  }
  return out;
}
function literalsIn(expr) {
  const out = [];
  const re = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g;
  let m;
  while ((m = re.exec(expr))) {
    if (m[3] !== undefined) out.push(m[3].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, 'XXXX'));
    else out.push(m[1] ?? m[2]);
  }
  return out;
}
test('1.41: every toast written in main.js, mayhem.js and stuffAreas.js fits in TOAST_MAX without being cut', async () => {
  const { TOAST_MAX } = await import('../js/ui/shell.js');
  const { END_SAY } = await import('../js/game/runEnd.js');
  const { CAMERA_LABELS } = await import('../js/render/cameraRig.js');
  const long = [];
  let n = 0;
  for (const f of ['../js/main.js', '../js/game/mayhem.js', '../js/world/props/stuffAreas.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    const lits = toastArgs(src).flatMap(literalsIn);
    for (const m of src.matchAll(/\btoast: '((?:\\.|[^'\\])*)'/g)) lits.push(m[1]);
    for (const s of lits) { n++; if ([...s].length > TOAST_MAX) long.push(`${f}: ${s} (${[...s].length})`); }
  }
  for (const s of [...END_SAY, ...Object.values(CAMERA_LABELS)]) { n++; if ([...s].length > TOAST_MAX) long.push(s); }
  assert.ok(n >= 60, `found only ${n} toasts: is the scan still reading the calls?`);
  assert.deepEqual(long, []);
});

test('1.41 review: a cut never leaves half a joined emoji, a lone joiner or a variation selector before the ellipsis', async () => {
  const { clampToast } = await import('../js/ui/shell.js');
  // 'x' * 24 then 🧑‍🌾 (3 code points) then more: the cut at 27 lands after the joiner
  const s = clampToast('x'.repeat(25) + '🧑‍🌾 and more');
  assert.ok(!/[‍︎️]…$/u.test(s), JSON.stringify(s));
  assert.ok([...s].length <= 28 && s.endsWith('…'));
  const t = clampToast('y'.repeat(26) + '🌬️ more');           // the cut lands after the variation selector
  assert.ok(!/️…$/u.test(t), JSON.stringify(t));
  assert.equal(clampToast(0), '0', 'a zero is shown, not dropped');
});

test('1.41 review: a two-player match that ends on a version mismatch still says which phone to update', async () => {
  const { matchEndToast, TOAST_MAX } = await import('../js/ui/shell.js');
  assert.equal(matchEndToast('the other phone has an older version of the game. Update the game on that phone'), 'Update the other phone');
  assert.equal(matchEndToast('this phone has an older version of the game. Update the game on this phone'), 'Update this phone');
  assert.equal(matchEndToast('connection lost'), 'Match ended');
  assert.equal(matchEndToast(undefined), 'Match ended');
  for (const s of ['Update the other phone', 'Update this phone', 'Match ended']) assert.ok([...s].length <= TOAST_MAX);
  // and the words main.js matches are the words the session says
  const src = readFileSync(new URL('../js/net/session.js', import.meta.url), 'utf8');
  assert.match(src, /'the other phone has an older version of the game/); assert.match(src, /'this phone has an older version of the game/);
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.equal((main.match(/matchEndToast\(reason\)/g) || []).length, 3, 'every way a match ends uses it');
});
