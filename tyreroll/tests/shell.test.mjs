import test from 'node:test';
import assert from 'node:assert/strict';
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
test('never more than six HUD elements, in any state (1.35: rank, gear, menu, shed, stance, map)', () => {
  const all = { shed: true, stance: true, overlook: true, coldBoot: true, rampButton: true };
  for (const s of SHELL_STATES) assert.ok(hudCount(hudFor(s, all)) <= HUD_CEILING, s);
  assert.equal(HUD_CEILING, 6);
  assert.equal(hudCount(hudFor(SHELL.READY_HILLTOP, all)), 6);
});
test('first-time player (1.35): every button is there from run 0, and the finger prompt with them', () => {
  const h = hudFor(SHELL.READY_HILLTOP, { ftue: true, shed: true, stance: true, coldBoot: true });
  assert.equal(hudCount(h), 6);
  for (const k of ['rank', 'gear', 'menu', 'shed', 'stance', 'map', 'rampButton', 'finger']) assert.equal(h[k], true, k);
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
test('rolling: only distance and the pause button', () => {
  const h = hudFor(SHELL.ROLLING_CHASE, { shed: true, stance: true });
  assert.deepEqual(Object.keys(h).filter((k) => h[k]).sort(), ['distance', 'gear']);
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

// ---- Release Phase 3: the Home button, the Workshop Main Menu, and the five-bench Tyre Shed ----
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
    assert.equal(s.menuDaily.click(), false, 'hidden: not tappable');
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
    assert.match(s.mapBtn.getAttribute('aria-label'), /^Worlds: maps, launch spots and two players$/);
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

test('Phase 3: five benches with their pictures; the Shed panel is shown in SHED_WORKBENCH only', async () => {
  const { s, dom, P, ctx } = await shedRig();
  try {
    assert.equal(s.garage.hidden, false);
    assert.deepEqual(Object.keys(P.tabBtns), ['tyre', 'rim', 'air', 'lead', 'shop']);
    for (const [id, word] of [['tyre', 'Tyre'], ['rim', 'Rim'], ['air', 'Air'], ['lead', 'Lead'], ['shop', 'Shop']]) {
      assert.match(P.tabBtns[id].textContent, new RegExp(word));
      assert.ok(P.tabBtns[id].querySelector('.sh-gw-tab-ico').getAttribute('src').endsWith('.webp'), `${id}: its picture`);
      P.tabBtns[id].click();
      assert.equal(ctx.view.tab, id);
      assert.equal(P.boxes[id].hidden, false);
      assert.equal(Object.entries(P.boxes).filter(([, b]) => !b.hidden).length, 1, 'one bench at a time');
    }
    assert.match(P.tabVals.tyre.textContent, /Ute Radial/);
    assert.equal(ctx.model.telemetry.length, 7);
    assert.deepEqual(ctx.model.telemetry.map((r) => r.label), ['Bounce', 'Size', 'Roll', 'Width', 'Heft', 'Weight', 'Air']);
    assert.match(P.specs.air.v.textContent, /psi/);
    assert.match(P.specs.size.fill.style.transform, /^scaleX\(0\.\d+\)$/);
    assert.match(P.backBtn.textContent, /Back to Hill/);
    s.setView('READY_HILLTOP', {});
    assert.equal(s.garage.hidden, true);
  } finally { dom.uninstall(); }
});

test('Phase 3: every Shed tyre (19) and every size of every family is reachable through the kind chips, cards and size chips, and is what is thrown', async () => {
  const { dom, P, ctx, sel, kids } = await shedRig();
  const { SHED_TYRES } = await import('../js/game/progression.js');
  const { TYRES } = await import('../js/data/tyres.js');
  try {
    const seenTyres = new Set(), seenSizes = new Set();
    const cats = kids(P.catRow).map((b) => b.textContent);
    assert.deepEqual(cats, ['Bike', 'Motorbike', 'Car/4x4', 'Truck', 'Tractor', 'Earthmover', 'Aircraft', 'Other']);
    for (let ci = 0; ci < cats.length; ci++) {
      kids(P.catRow)[ci].click();
      const names = kids(P.cardGrid).map((b) => b.textContent);
      if (cats[ci] === 'Car/4x4') for (const n of ['Ute Radial', 'Whitewall Cruiser']) assert.ok(names.includes(n), `${n} under Car/4x4`);
      for (let ti = 0; ti < names.length; ti++) {
        kids(P.cardGrid)[ti].click();
        const t = SHED_TYRES.find((x) => x.name === names[ti]);
        assert.equal(ctx.prog.equipped, t.id, `${names[ti]} equipped on one tap`);
        assert.equal(sel().tyreId, t.tyreId);
        seenTyres.add(t.id);
        const fam = TYRES.find((f) => f.id === t.tyreId);
        assert.equal(kids(P.sizeRow).length, fam.sizes.length, `${t.name}: a chip per size`);
        for (let si = 0; si < fam.sizes.length; si++) {
          kids(P.sizeRow)[si].click();
          assert.equal(sel().sizeIndex, si, `${t.name} thrown at ${fam.sizes[si].label}`);
          assert.equal(ctx.picks.sizes[t.id], si);
          assert.equal(P.sizeEl.textContent, fam.sizes[si].label, 'the size chip over the wheel');
          assert.equal(kids(P.sizeRow)[si].getAttribute('aria-checked'), 'true');
          seenSizes.add(`${fam.id}:${si}`);
        }
      }
    }
    assert.equal(seenTyres.size, SHED_TYRES.length);
    assert.equal(SHED_TYRES.length, 19);
    const total = TYRES.reduce((n, f) => n + f.sizes.length, 0);
    assert.equal(seenSizes.size, total, `all ${total} sizes of the ${TYRES.length} families`);
    assert.equal(new Set([...seenSizes].map((k) => k.split(':')[0])).size, TYRES.length);
  } finally { dom.uninstall(); }
});

test('Phase 3: Rim offers No rim (never on a solid tyre) and the rims that fit; Air is a slider; Lead has four kinds and three amounts', async () => {
  const { dom, P, ctx, sel, kids, s } = await shedRig();
  const { rimsFor } = await import('../js/data/tyres.js');
  try {
    P.tabBtns.rim.click();
    const rims = kids(P.rimRow).map((b) => b.textContent);
    assert.equal(rims[0], 'No rim');
    assert.equal(rims.length, 1 + rimsFor('car').length);
    kids(P.rimRow)[0].click();
    assert.equal(sel().rimId, 'none');
    P.tabBtns.air.click();
    assert.equal(P.psiSlider.getAttribute('aria-disabled'), 'true', 'no rim: no air');
    assert.match(P.psiRead.textContent, /No rim: no air/);
    P.tabBtns.rim.click(); kids(P.rimRow)[1].click();
    assert.equal(sel().rimId, rimsFor('car')[0].id);
    // a solid tyre: no "No rim", and no air
    s.on.onShedPick('tyre', 'forklift');
    P.tabBtns.rim.click();
    assert.ok(!kids(P.rimRow).some((b) => b.textContent === 'No rim'));
    P.tabBtns.air.click();
    assert.match(P.psiRead.textContent, /Solid: no air/);
    s.on.onShedPick('tyre', 'roadRadial');
    // Air: the slider's value is the throw's psi; near the usual it snaps to it; Usual puts it back
    assert.equal(P.psiSlider.getAttribute('role'), 'slider');
    assert.equal(P.psiSlider.getAttribute('aria-disabled'), 'false');
    for (const [v, want] of [[0.33, 0.33], [0.8, 0.8], [0.97, 1], [1.6, 1.6], [5, 1.6], [-1, 0.33]]) {
      s.on.onShedPick('psi', v);
      assert.equal(sel().psi, want, `slider at ${v}`);
      assert.equal(P.psiSlider.getAttribute('aria-valuenow'), String(Math.round(want * 100)));
    }
    assert.match(P.psiRead.textContent, /^\d+ psi$/);
    assert.match(P.psiUsual.textContent, /^Usual: \d+$/);
    P.psiUsual.click();
    assert.equal(sel().psi, 1);
    assert.equal(P.psiUsual.getAttribute('aria-pressed'), 'true');
    // Lead
    P.tabBtns.lead.click();
    assert.deepEqual(kids(P.weightRow).map((b) => b.textContent), ['None', 'Balanced', 'Lopsided', 'Wobbly']);
    assert.deepEqual(kids(P.amountRow).map((b) => b.textContent), ['A bit', 'Heaps', 'Ridiculous']);
    assert.ok(kids(P.amountRow).every((b) => b.disabled), 'no amount without lead');
    assert.equal(sel().weights, undefined);
    kids(P.weightRow)[2].click(); kids(P.amountRow)[2].click();
    assert.deepEqual(sel().weights, { kind: 'lopsided', amount: 0.5 });
    assert.ok(kids(P.amountRow).every((b) => !b.disabled));
    kids(P.weightRow)[3].click(); kids(P.amountRow)[0].click();
    assert.deepEqual(sel().weights, { kind: 'wobble', amount: 0.05 });
    assert.equal(ctx.picks.weightKind, 'wobble');
    assert.match(P.tabVals.lead.textContent, /Wobbly · A bit/);
  } finally { dom.uninstall(); }
});

test('Phase 3: the Shop tries a look on the Shed wheel only; it reaches the throw once bought and never before', async () => {
  const { dom, P, ctx, sel, kids, wallet, s } = await shedRig({ credits: 100 });
  const { SLOTS, cosmeticById } = await import('../js/data/cosmetics.js');
  try {
    P.tabBtns.shop.click();
    assert.deepEqual(kids(P.slotRow).map((b) => b.textContent), SLOTS.map((x) => x.name));
    assert.equal(kids(P.slotRow).length, 9);
    assert.match(P.coinRead.textContent, /100 Lug-Nuts/);
    assert.match(P.ownRead.textContent, /^0 of \d+ owned$/);
    const cards = kids(P.itemGrid);
    const i = ctx.model.shop.items.findIndex((c) => c.id === 'tread.hotpink');
    cards[i].click();
    assert.equal(ctx.view.trying, 'tread.hotpink');
    assert.equal(ctx.model.selection.look.tread, 'tread.hotpink', 'on the Shed wheel');
    assert.equal(ctx.model.spec.look.tread, 'tread.hotpink');
    assert.notEqual(sel().look.tread, 'tread.hotpink', 'not on the throw');
    assert.equal(P.buyBar.hidden, false);
    assert.equal(P.buyBtn.disabled, true, 'not enough Lug-Nuts');
    s.on.onShedPick('buy');
    assert.equal(wallet.owns('tread.hotpink'), false);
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
    // another slot: the slot chips change what the grid sells
    kids(P.slotRow)[5].click();
    assert.equal(ctx.view.slot, SLOTS[5].id);
    assert.ok(ctx.model.shop.items.every((c) => c.slot === SLOTS[5].id));
  } finally { dom.uninstall(); }
});

test('Phase 3: openShed / shedCategory names: lead and weights, shop and look all open a bench', async () => {
  const { shedTabId } = await import('../js/game/shedBench.js');
  assert.deepEqual(['tyre', 'rim', 'air', 'lead', 'weights', 'shop', 'look', 'nope'].map(shedTabId), ['tyre', 'rim', 'air', 'lead', 'lead', 'shop', 'shop', 'tyre']);
});
