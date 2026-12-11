// Tyre Roll: Awhitu — the navigation shell's overlay (Clean-Slate M1). One live 3D scene underneath; this draws the
// few floating controls and the cards of whichever shell state is up (ui/shellState.js says which). It owns no game
// state: main.js hands it plain data (models) and is called back.
//
//   const shell = new Shell({ root, art, on: { ...callbacks } })
//   shell.setView(state, flags)            which controls show (hudFor), with their slide in/out
//   shell.setWallet({ rank, coins, affordable })   the top-left pill (a tap opens the Rank Road) and the Shed dot
//   shell.setNext({ header, done, missions })       the next-unlock card under it (1.33)
//   shell.openRoad(rankRoad) / closeRoad(reason)    the Shed Rank Road, ranks 1..12 (✕, backdrop, Escape, Back)
//   shell.setStance(id)                    Roll / Lob / Frisbee
//   shell.toast(text, ms) / hideToast()
//   shell.runReset() / runUpdate(distance) / pop(label, points, opts)
//   shell.showEnd(model) / setEndButtons(list, note) / hideEnd()
//   shell.openGear(mode) / closeGear()     mode: 'home' | 'pause'
//   shell.exitSettings(reason) / forceCloseSettings()   the ways out: ✕, backdrop, Escape, Back (ui/settingsModal.js)
//   shell.showShed(model)                  the bottom card at the workbench
//   shell.setOverlook(model) / placePins(list)
//   shell.setRampButton(pos | null, model) / setFinger(pos | null)
//   shell.banner(text, sub)                the 1.5 s rank-up banner
//   shell.handleBack() -> bool
//   (1.35) the Main Menu over the live hill: setView(state, { menu: true }); buttons call onMenuPlay, onMenuShed,
//   onMenuMaps, onMenuDaily, onMenu1v1, onMenuSettings; the HUD's Menu button calls onMenu
// Every control is at least 48 x 48 CSS px, touch-action: manipulation, inside the safe-area insets. No tables, no
// range inputs. Only transform and opacity animate.

import { el } from './dom.js';
import { SHELL, hudFor } from './shellState.js';

const NUM = new Intl.NumberFormat('en-NZ');
const fmt = (n) => NUM.format(Math.round(n || 0));

const GEAR_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.7 7.7 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/></svg>';
const MAP_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M18 16a3 3 0 0 0-2.4 1.2L8.9 13.5a3 3 0 0 0 0-3l6.7-3.7A3 3 0 1 0 15 5a3 3 0 0 0 .1.8L8.4 9.5a3 3 0 1 0 0 5l6.7 3.7A3 3 0 1 0 18 16z"/></svg>';
const REPLAY_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>';
const WRENCH_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M21 6.5a5 5 0 0 1-6.6 4.7l-8 8a2 2 0 0 1-2.8-2.8l8-8A5 5 0 0 1 17.5 3l-3 3 .5 3 3 .5z"/></svg>';
const MENU_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="4" y="5" width="16" height="2.6" rx="1.3" fill="currentColor"/><rect x="4" y="10.7" width="16" height="2.6" rx="1.3" fill="currentColor"/><rect x="4" y="16.4" width="16" height="2.6" rx="1.3" fill="currentColor"/></svg>';
const FINGER_SVG = '<svg viewBox="0 0 120 170" width="120" height="170" aria-hidden="true"><path class="sh-finger-arc" d="M60 150 C 60 110, 62 70, 60 20" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 12"/><path d="M52 26 L60 10 L68 26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><g class="sh-finger-hand"><path d="M54 120 v-34 a6 6 0 0 1 12 0 v22 l14 3 a9 9 0 0 1 7 10 l-3 20 a14 14 0 0 1-14 12 h-10 a14 14 0 0 1-11-6 l-12-17 a6 6 0 0 1 9-8 z" fill="#FFF8EA" stroke="#2A2118" stroke-width="3.5" stroke-linejoin="round"/></g></svg>';

const press = (cls, label, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', 'aria-label': attrs.aria || null, ...attrs, aria: undefined, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(label).filter((x) => x != null));
const svg = (s) => { const span = document.createElement('span'); span.className = 'sh-ico'; span.innerHTML = s; return span; };

/** A rotary dial (Pro Tune): role=slider, stops = names; drag sideways, tap a side, or arrow keys. No <input>. */
function dial({ label, stops, value = 0, onChange }) {
  const knob = el('span.sh-dial-knob', {}, el('span.sh-dial-tick'));
  const name = el('span.sh-dial-name');
  const ring = el('span.sh-dial-ring', {}, ...stops.map((_, i) => el('span.sh-dial-stop', { style: `transform: rotate(${-120 + (240 * i) / Math.max(1, stops.length - 1)}deg) translateY(-31px)` })), knob);
  const box = el('div.sh-dial', { role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(stops.length - 1) },
    el('span.sh-dial-label', { text: label }), ring, name,
    el('span.sh-dial-ends', {}, el('span', { text: stops[0] }), el('span', { text: stops[stops.length - 1] })));
  let v = value;
  const show = () => {
    knob.style.transform = `rotate(${-120 + (240 * v) / Math.max(1, stops.length - 1)}deg)`;
    name.textContent = stops[v];
    box.setAttribute('aria-valuenow', String(v)); box.setAttribute('aria-valuetext', stops[v]);
  };
  const set = (n) => { n = Math.max(0, Math.min(stops.length - 1, n)); if (n === v) return; v = n; show(); onChange(v); };
  let x0 = null, v0 = 0, moved = false;
  box.addEventListener('pointerdown', (e) => { x0 = e.clientX; v0 = v; moved = false; try { box.setPointerCapture(e.pointerId); } catch (_) {} });
  box.addEventListener('pointermove', (e) => { if (x0 == null) return; const d = Math.round((e.clientX - x0) / 28); if (d) moved = true; set(v0 + d); });
  box.addEventListener('pointerup', (e) => {
    if (x0 != null && !moved) { const r = box.getBoundingClientRect(); set(v + (e.clientX < r.left + r.width / 2 ? -1 : 1)); }
    x0 = null;
  });
  box.addEventListener('pointercancel', () => { x0 = null; });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); set(v - 1); } if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); set(v + 1); } });
  show();
  return { el: box, set: (n) => { v = Math.max(0, Math.min(stops.length - 1, n)); show(); } };
}

export class Shell {
  constructor({ root, art = {}, on = {} }) {
    this.root = root;
    this.art = art;
    this.on = on;
    this.state = SHELL.READY_HILLTOP;
    this.flags = {};
    this._toastT = 0; this._bannerT = 0;
    this.gearMode = null;
    const call = (k, ...a) => () => { const f = this.on[k]; if (f) { try { f(...a); } catch (e) { console.error(e); } } };
    this._call = call;

    // ---- the five HUD slots ----
    this.rankBadge = el('span.sh-rank-badge', { text: 'Rank 1' });
    this.coinNum = el('b.sh-coin-num', { text: '0' });
    this.rankPill = press('sh-pill.sh-rank', [this.rankBadge,
      el('span.sh-coin', {}, el('img.sh-coin-img', { src: art.lugnut || '', alt: '', draggable: 'false' }), this.coinNum)], call('onRankRoad'), { aria: 'Rank 1: open the Rank Road' });
    // the next-unlock card under it (1.33): what the next rank brings, the goals done, the three missions with counters
    this.nextHead = el('b.sh-next-head', { text: 'RANK 1' });
    this.nextBar = el('span.sh-next-bar', { 'aria-hidden': 'true' }, el('i'), el('i'), el('i'));
    this.nextList = el('ul.sh-next-list');
    this.nextCard = press('sh-next', [this.nextHead, this.nextBar, this.nextList], call('onRankRoad'), { aria: 'Next unlock and missions: open the Rank Road' });
    this.gearBtn = press('sh-round.sh-gear', [svg(GEAR_SVG)], call('onGear'), { aria: 'Settings and missions' });
    this.shedDot = el('span.sh-dot', { hidden: true, 'aria-hidden': 'true' });
    this.shedBtn = press('sh-pill.sh-btnpill.sh-shed', [el('img.sh-pill-img', { src: art.tyre || '', alt: '', draggable: 'false' }), el('span', { text: 'Tyre Shed' }), this.shedDot], call('onShed'), { aria: 'Tyre Shed: tyres, rims, air and weights' });
    this.stanceBtns = ['roll', 'lob', 'frisbee'].map((id) => press('sh-stance-opt', el('span', { text: id === 'roll' ? 'Roll' : id === 'lob' ? 'Lob' : 'Frisbee' }), () => { this.setStance(id); call('onStance', id)(); }, { 'aria-pressed': 'false', 'data-id': id }));
    this.stance = el('div.sh-stance', { role: 'group', 'aria-label': 'How to throw it' }, ...this.stanceBtns);
    this.mapBtn = press('sh-pill.sh-btnpill.sh-map', [svg(MAP_SVG), el('span', { text: 'Map · 1v1' })], call('onMap'), { aria: 'Map and two players' });
    this.bottom = el('div.sh-bottom', {}, this.shedBtn, this.stance, this.mapBtn);
    // (1.35) the way back to the Main Menu, beside the gear
    this.menuBtn = press('sh-pill.sh-btnpill.sh-menubtn', [svg(MENU_SVG), el('span', { text: 'Menu' })], call('onMenu'), { aria: 'Main menu' });

    // ---- the Main Menu (1.35): over the live hill, the camera circling it ----
    const item = (id, label, sub, cls = '') => press(`sh-menu-item${cls}`, [el('b', { text: label }), sub ? el('small', { text: sub }) : null], call(id), { 'data-menu': id });
    this.menuDaily = item('onMenuDaily', 'DAILY CHALLENGE', 'One spot, one tyre, a new one every day');
    this.mainMenu = el('section.sh-mainmenu', { role: 'dialog', 'aria-label': 'Main menu', hidden: true },
      el('div.sh-menu-word', { 'aria-hidden': 'true' }, el('span.sh-word-1', { text: 'TYRE ROLL' }), el('span.sh-word-2', { text: 'Awhitu' })),
      el('div.sh-menu-list', {},
        item('onMenuPlay', 'PLAY', 'To the launch pad: aim, drag the ramp, flick', '.is-play'),
        item('onMenuShed', 'TYRE SHED', 'Tyres, rims, air and weights'),
        item('onMenuMaps', 'MAPS & SPOTS', 'Awhitu, Kenepuru, Kumano, Ghandruk'),
        this.menuDaily,
        item('onMenu1v1', '1v1 MULTIPLAYER', 'Room code or quick match with a mate'),
        item('onMenuSettings', 'SETTINGS', 'Sound, voice, haptics, graphics, career')));

    // ---- one-state things ----
    this.wordmark = el('div.sh-wordmark', { 'aria-hidden': 'true' }, el('span.sh-word-1', { text: 'TYRE ROLL' }), el('span.sh-word-2', { text: 'Awhitu' }));
    this.finger = el('div.sh-finger', { hidden: true }, el('div.sh-finger-art', { html: FINGER_SVG }), el('div.sh-finger-text', { text: 'Flick Tyre to Roll' }));
    this.distNum = el('b.sh-dist-num', { text: '0' });
    this.dist = el('div.sh-dist', { role: 'status', 'aria-live': 'off' }, this.distNum, el('span.sh-dist-unit', { text: 'm' }));
    this.pops = el('div.sh-pops', { 'aria-live': 'polite' });
    this.toastEl = el('div.sh-toast', { role: 'status', hidden: true });
    this.bannerEl = el('div.sh-banner', { role: 'status', hidden: true });
    // (1.34) the handle on the 3D launch ramp: drawn only, the touch goes through to the touch layer, which drags the ramp
    this.rampChip = el('div.sh-rampchip', { 'aria-hidden': 'true', hidden: true }, el('span.sh-rampchip-i', { text: '✥' }), el('span', { text: 'Drag ramp' }));
    this.rampBtn = press('sh-pill.sh-btnpill.sh-ramp', [el('span.sh-ramp-l', { text: 'Ramp' }), el('b.sh-ramp-v', { text: 'Normal' })], call('onRampTier'), { aria: 'Launch ramp height', hidden: true });
    this.rampsToggle = press('sh-pill.sh-btnpill.sh-ramps', [el('span.sh-ramp-l', { text: 'Jumps' }), el('b.sh-ramp-v', { text: 'Off' })], call('onRampsToggle'), { aria: 'Ramps and kickers on the hill', hidden: true });

    // ---- the gear card (slides down from the top) ----
    this.gearTitle = el('h2.sh-card-title', { text: 'Settings' });
    this.gearRun = el('div.sh-gear-run', { hidden: true },
      press('sh-btn.sh-btn-go', 'Resume', call('onResume')),
      el('div.sh-row2', {}, press('sh-btn.sh-btn-quiet', 'Restart', call('onRestart')), press('sh-btn.sh-btn-quiet', 'Back to the pad', call('onQuit'))));
    this.missionList = el('ol.sh-missions');
    this.quick = el('div.sh-quick');
    this.moreRows = el('div.sh-more', { hidden: true });
    this.moreBtn = press('sh-btn.sh-btn-quiet.sh-fold', 'More settings', () => { this.moreRows.hidden = !this.moreRows.hidden; this.moreBtn.setAttribute('aria-expanded', String(!this.moreRows.hidden)); call('onSound')(); }, { 'aria-expanded': 'false' });
    this.aboutBox = el('div.sh-aboutbox', { hidden: true });
    this.aboutBtn = press('sh-btn.sh-btn-quiet.sh-fold', 'About, credits & your progress', () => { this.aboutBox.hidden = !this.aboutBox.hidden; this.aboutBtn.setAttribute('aria-expanded', String(!this.aboutBox.hidden)); call('onSound')(); }, { 'aria-expanded': 'false' });
    this.gearCard = el('section.sh-card.sh-gearcard', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings', hidden: true },
      el('div.sh-card-head', {}, this.gearTitle, press('sh-round.sh-close', '✕', () => this.exitSettings('x'), { aria: 'Close' })),
      el('div.sh-card-body', {},
        this.gearRun,
        el('h3.sh-h', { text: 'Active missions' }), this.missionList,
        el('h3.sh-h', { text: 'Quick settings' }), this.quick,
        this.moreBtn, this.moreRows, this.aboutBtn, this.aboutBox));
    // (the backdrop: a tap anywhere outside the card closes it)
    this.gearScrim = el('div.sh-scrim', { hidden: true, onclick: (e) => { if (e.target === this.gearScrim) this.exitSettings('backdrop'); } });
    this.gearScrim.style.pointerEvents = 'none';
    // Escape closes the card before the game sees the key (capture: nothing under the card can keep it open)
    this._onKey = (e) => {
      if (e.key !== 'Escape' || !(this.gearMode || this.roadOpen)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (this.gearMode) this.exitSettings('escape'); else this.closeRoad('escape');
    };
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', this._onKey, true);

    // ---- the shed card (bottom, at most 28% of the screen) ----
    this.shedCats = el('div.sh-seg.sh-shed-cats', { role: 'tablist', 'aria-label': 'What to change' });
    this.shedTitle = el('h2.sh-shed-title');
    this.shedPerk = el('p.sh-shed-perk');
    this.shedStats = el('div.sh-stats');
    this.shedCta = press('sh-btn.sh-btn-go.sh-shed-cta', 'EQUIP', call('onShedAction'));
    this.shedTuneBtn = press('sh-round.sh-tune', [svg(WRENCH_SVG)], () => { this.tuneBox.hidden = !this.tuneBox.hidden; this.shedTuneBtn.setAttribute('aria-expanded', String(!this.tuneBox.hidden)); this.shedCard.classList.toggle('is-tuning', !this.tuneBox.hidden); call('onSound')(); }, { aria: 'Pro Tune', 'aria-expanded': 'false', hidden: true });
    this.tuneBox = el('div.sh-tunebox', { hidden: true });
    this.dials = {
      pressure: dial({ label: 'Air pressure', stops: ['Soft grip', 'Softish', 'Stock', 'Firm', 'Hard bounce'], value: 2, onChange: (v) => call('onTune', 'pressure', v)() }),
      balance: dial({ label: 'Wheel balance', stops: ['True', 'Slight', 'Lumpy', 'Lopsided', 'Wild wobble'], value: 0, onChange: (v) => call('onTune', 'balance', v)() }),
    };
    this.tuneBox.append(this.dials.pressure.el, this.dials.balance.el);
    this.shedCount = el('span.sh-shed-count');
    this.shedCard = el('section.sh-card.sh-shedcard', { hidden: true, 'aria-label': 'Shed' },
      el('div.sh-shed-top', {}, this.shedCats, this.shedTuneBtn),
      el('div.sh-shed-main', {},
        press('sh-round.sh-arrow', '‹', call('onShedCycle', -1), { aria: 'Previous' }),
        el('div.sh-shed-info', {}, el('div.sh-shed-name', {}, this.shedTitle, this.shedCount), this.shedPerk, this.shedStats),
        press('sh-round.sh-arrow', '›', call('onShedCycle', 1), { aria: 'Next' })),
      this.tuneBox,
      // (1.35: the way out, beside the main button, always: the tabs get the top row to themselves)
      el('div.sh-shed-foot', {}, press('sh-pill.sh-btnpill.sh-shed-back', [el('span', { text: '← Back to Hill' })], call('onShedClose'), { aria: 'Back to the hill' }), this.shedCta));

    // ---- the ridge overlook: a top bar, and the labels of the signposts ----
    this.biomes = el('div.sh-seg.sh-biomes', { role: 'tablist', 'aria-label': 'Places' });
    this.mateBtn = press('sh-btn.sh-btn-mate', '1v1 MATE', call('onMate'));
    this.overBar = el('div.sh-overbar', { hidden: true }, press('sh-round.sh-back', '←', call('onOverlookBack'), { aria: 'Back to the pad' }), this.biomes, this.mateBtn);
    this.dailyBtn = press('sh-pill.sh-btnpill.sh-daily', [el('b', { text: 'Daily challenge' }), el('small')], call('onDaily'), { hidden: true });
    this.overHint = el('div.sh-overhint', { hidden: true }, el('span', { text: 'Tap a signpost to go there' }), this.dailyBtn);
    this.pinLayer = el('div.sh-pins', { hidden: true });
    this.pinEls = new Map();

    // ---- the run-end card ----
    this.endDist = el('b.sh-end-num');
    this.endMedal = el('img.sh-end-medal', { alt: '', hidden: true, draggable: 'false' });
    this.endHead = el('div.sh-end-head');
    this.endScore = el('div.sh-end-score');
    this.endCoins = el('div.sh-end-coins');
    this.endMissions = el('ol.sh-missions.sh-end-missions');
    this.endNote = el('p.sh-end-note', { hidden: true });
    this.againBtn = press('sh-btn.sh-btn-go.sh-again', 'ROLL AGAIN', call('onAgain'));
    this.endIcons = el('div.sh-end-icons', {},
      press('sh-round', [svg(SHARE_SVG)], call('onShare'), { aria: 'Share a postcard' }),
      press('sh-round', [svg(REPLAY_SVG)], call('onReplay'), { aria: 'Watch the best bit again' }),
      press('sh-pill.sh-btnpill.sh-end-shed', [el('img.sh-pill-img', { src: art.tyre || '', alt: '', draggable: 'false' }), el('span', { text: 'Tyre Shed' })], call('onEndShed'), { aria: 'Tyre Shed' }));
    this.endShedBtn = this.endIcons.lastChild;
    this.endButtons = el('div.sh-end-buttons', {}, this.endIcons, this.againBtn);
    this.endCard = el('section.sh-card.sh-endcard', { hidden: true, 'aria-label': 'Run over' },
      el('div.sh-end-top', {}, el('div.sh-end-dist', {}, this.endDist, el('span', { text: ' m' })), this.endMedal, el('div.sh-end-side', {}, this.endHead, this.endScore, this.endCoins)),
      this.endMissions, this.endNote, this.endButtons);

    // ---- the Rank Road (1.33): ranks 1..12 and what each one gives ----
    this.roadList = el('ol.sh-road');
    this.roadCard = el('section.sh-card.sh-gearcard.sh-roadcard', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Shed Rank Road', hidden: true },
      el('div.sh-card-head', {}, el('h2.sh-card-title', { text: 'Shed Rank Road' }), press('sh-round.sh-close', '✕', () => this.closeRoad('x'), { aria: 'Close' })),
      el('div.sh-card-body', {}, el('p.sh-road-sub', { text: 'Finish 3 goals to go up a rank. Each rank gives its tyre free.' }), this.roadList));
    this.roadScrim = el('div.sh-scrim', { hidden: true, onclick: (e) => { if (e.target === this.roadScrim) this.closeRoad('backdrop'); } });
    this.roadScrim.style.pointerEvents = 'none';
    this.roadOpen = false;

    this.root.append(this.rampChip, this.wordmark, this.finger, this.rankPill, this.nextCard, this.gearBtn, this.menuBtn, this.dist, this.pops, this.bottom, this.rampBtn, this.rampsToggle,
      this.overBar, this.overHint, this.pinLayer, this.shedCard, this.endCard, this.mainMenu, this.toastEl, this.bannerEl, this.roadScrim, this.roadCard, this.gearScrim, this.gearCard);
    this.setView(SHELL.READY_HILLTOP, {});
  }

  // ------------------------------------------------------------------ views
  setView(state, flags = {}) {
    this.state = state; this.flags = flags;
    const h = this.h = hudFor(state, flags);
    const show = (node, on) => { node.classList.toggle('is-off', !on); node.inert = !on; node.setAttribute('aria-hidden', String(!on)); };
    show(this.rankPill, h.rank);
    show(this.nextCard, !!h.nextCard);
    this.nextCard.classList.toggle('is-solo', !!h.nextCard && !h.rank);
    if (this.root.classList) this.root.classList.toggle('has-next', !!h.nextCard);
    if (!h.nextCard && !h.shedCard && !h.overBar && this.roadOpen) this.closeRoad('state');
    show(this.gearBtn, h.gear);
    show(this.menuBtn, !!h.menu);
    this.mainMenu.hidden = !h.mainMenu;
    if (this.root.classList) this.root.classList.toggle('has-menu', !!h.mainMenu);
    this.shedBtn.hidden = !h.shed; this.stance.hidden = !h.stance; this.mapBtn.hidden = !h.map;
    show(this.bottom, h.shed || h.stance || h.map);
    this.wordmark.classList.toggle('is-off', !h.wordmark);
    this.finger.hidden = !h.finger;
    show(this.dist, h.distance);
    this.pops.hidden = !h.distance;
    this.shedCard.hidden = !h.shedCard;
    this.overBar.hidden = !h.overBar; this.overHint.hidden = !h.overBar; this.pinLayer.hidden = !h.pins;
    if (!h.endCard) this.endCard.hidden = true;
    if (!h.rampButton) { this.rampBtn.hidden = true; this.rampsToggle.hidden = true; }
    // the gear: a pause button while rolling
    const run = state === SHELL.ROLLING_CHASE;
    this.gearBtn.replaceChildren(svg(run ? PAUSE_SVG : GEAR_SVG));
    this.gearBtn.setAttribute('aria-label', run ? 'Pause' : 'Settings and missions');
    this.root.dataset.shell = state;
  }

  setWallet({ rank = 1, coins = 0, affordable = false, max = 20 } = {}) {
    this.rankBadge.textContent = rank >= max ? `Rank ${rank} ★` : `Rank ${rank}`;
    this.coinNum.textContent = fmt(coins);
    this.rankPill.setAttribute('aria-label', `Shed rank ${rank}, ${fmt(coins)} lug nuts: open the Rank Road`);
    this.shedDot.hidden = !affordable;
    this.shedBtn.classList.toggle('is-afford', !!affordable);
  }

  /** model: { header, done, of, missions: [{ text, progress, done }] } (progression.js nextHeader, missionCard) */
  setNext(m) {
    if (!m) return;
    this.nextHead.textContent = m.header;
    [...this.nextBar.children].forEach((b, i) => b.classList.toggle('is-on', i < (m.done || 0)));
    this.nextList.replaceChildren(...(m.missions || []).map((x) => el('li', { class: x.done ? 'is-done' : '' },
      el('span', { 'aria-hidden': 'true', text: x.done ? '✓' : '•' }), el('span', { text: `${x.text}${x.progress && !x.done ? ` (${x.progress})` : ''}` }),
      el('span.tr-sr', { text: x.done ? ' (done)' : '' }))));
  }

  // ------------------------------------------------------------------ the Rank Road
  /** model: rankRoad(p) — [{ rank, tyre: { name }, features: [{ icon, name }], state: done|now|next|later, goals }] */
  openRoad(model) {
    const ICON = { tyre: '◎', shed: '⌂', stance: '↻', ramp: '◢', spot: '✚', map: '⚑', mate: '⇄', psi: '◉', gold: '★' };
    const item = (icon, name) => el('li.sh-road-item', {}, el('span.sh-road-ico', { 'aria-hidden': 'true', text: ICON[icon] || '•' }), el('span', { text: name }));
    this.roadList.replaceChildren(...(model || []).map((s) => el('li.sh-road-stop', { class: `is-${s.state}` },
      el('span.sh-road-mark', { 'aria-hidden': 'true', text: s.state === 'done' ? '✓' : String(s.rank) }),
      el('div.sh-road-body', {},
        el('b.sh-road-rank', { text: s.state === 'now' ? `Rank ${s.rank} · YOU ARE HERE` : `Rank ${s.rank}` + (s.state === 'done' ? ' · unlocked' : s.goals ? ` · ${s.goals} more goal${s.goals === 1 ? '' : 's'}` : '') }),
        el('ul.sh-road-items', {}, ...(s.tyre ? [item('tyre', `${s.tyre.name}${s.rank > 1 ? ' (free)' : ''}`)] : []), ...s.features.map((f) => item(f.icon, f.name)))))));
    this.roadOpen = true;
    this.roadCard.hidden = false; this.roadScrim.hidden = false;
    this.roadCard.inert = false; this.roadScrim.style.pointerEvents = 'auto';
    this.roadCard.classList.remove('is-in'); void this.roadCard.offsetWidth; this.roadCard.classList.add('is-in');
    const now = this.roadList.querySelector('.is-now');
    setTimeout(() => { try { if (now && now.scrollIntoView) now.scrollIntoView({ block: 'center' }); this.roadCard.querySelector('.sh-close').focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  /** Close the Rank Road (reason 'x', 'backdrop', 'escape', 'back', 'state'). Returns whether it was open. */
  closeRoad(reason = 'code') {
    const was = this.roadOpen;
    this.roadOpen = false;
    this.roadCard.hidden = true; this.roadScrim.hidden = true;
    this.roadCard.classList.remove('is-in');
    this.roadScrim.style.pointerEvents = 'none';
    if (was) { try { const f = this.on.onRoadClose; if (f) f(reason); } catch (e) { console.error(e); } }
    return was;
  }

  setStance(id) {
    for (const b of this.stanceBtns) { const on = b.dataset.id === id; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('is-on', on); }
  }

  /** The cold-boot wordmark goes for good on the first touch. */
  dropWordmark() { this.wordmark.classList.add('is-gone'); }

  /** The finger prompt over the tyre: pos { x, y } in CSS px, or null. */
  setFinger(pos) {
    if (!pos || this.finger.hidden) return;
    this.finger.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px)`;
  }

  /** The launch ramp's drag handle on the 3D ramp: pos in CSS px (or null); dragging: it is being dragged now. */
  setRampChip(pos, dragging = false) {
    const on = !!pos;
    if (this.rampChip.hidden === on) this.rampChip.hidden = !on;
    if (!on) return;
    this.rampChip.classList.toggle('is-dragging', !!dragging);
    const at = this.rampChipAt(pos.x, pos.y);
    place(this.rampChip, at.x, at.y);
  }
  /** Where the ramp's drag handle is drawn for a ramp at (x, y) on screen (kept off the edges): main.js's rampHit. */
  rampChipAt(x, y) {
    const o = this._chipAt || (this._chipAt = { x: 0, y: 0 });
    o.x = Math.round(Math.max(60, Math.min(innerWidth - 60, x))); o.y = Math.round(Math.max(80, Math.min(innerHeight - 140, y)));
    return o;
  }

  /** The diegetic ramp buttons beside the 3D ramp: pos in CSS px (or null), { tier, jumps } labels. */
  setRampButton(pos, model) {
    const on = !!pos && this.h && this.h.rampButton;
    this.rampBtn.hidden = !on; this.rampsToggle.hidden = !on || !model || model.jumps == null;
    if (!on) return;
    const x = Math.round(Math.max(56, Math.min(innerWidth - 150, pos.x))), y = Math.round(Math.max(90, Math.min(innerHeight - 200, pos.y)));
    place(this.rampBtn, x, y);
    place(this.rampsToggle, x, y + 56);
    if (model) {
      this.rampBtn.querySelector('.sh-ramp-v').textContent = model.tier;
      if (model.jumps != null) this.rampsToggle.querySelector('.sh-ramp-v').textContent = model.jumps ? 'On' : 'Off';
    }
  }

  // ------------------------------------------------------------------ messages
  toast(text, ms = 1600) {
    clearTimeout(this._toastT);
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    this.toastEl.classList.remove('is-in'); void this.toastEl.offsetWidth; this.toastEl.classList.add('is-in');
    this._toastT = setTimeout(() => { this.toastEl.hidden = true; }, ms);
  }
  hideToast() { clearTimeout(this._toastT); this.toastEl.hidden = true; }

  banner(text, sub = '', ms = 1500) {
    clearTimeout(this._bannerT);
    this.bannerEl.replaceChildren(el('b', { text }), sub ? el('span', { text: sub }) : '');
    this.bannerEl.hidden = false;
    this.bannerEl.classList.remove('is-in'); void this.bannerEl.offsetWidth; this.bannerEl.classList.add('is-in');
    this._bannerT = setTimeout(() => { this.bannerEl.hidden = true; }, ms);
  }

  // ------------------------------------------------------------------ the run
  runReset() { this._dist = -1; this.distNum.textContent = '0'; this.pops.replaceChildren(); }
  runUpdate(distance) {
    const d = Math.max(0, Math.floor(distance || 0));
    if (d !== this._dist) { this._dist = d; this.distNum.textContent = fmt(d); }
  }
  /** A smash popup: "+150 FENCE SMASH!". Three at most on screen. */
  pop(label, points = 0, opts = {}) {
    if (this.pops.hidden) return;
    const p = el('div.sh-pop', { class: points >= 300 ? 'is-big' : '' },
      points ? el('b', { text: `${points > 0 ? '+' : ''}${fmt(points)}` }) : null, el('span', { text: String(label || '').toUpperCase() }),
      opts.combo > 1 ? el('i', { text: ` x${opts.combo}` }) : null);
    this.pops.prepend(p);
    while (this.pops.children.length > 3) this.pops.lastChild.remove();
    setTimeout(() => p.remove(), 1500);
  }

  // ------------------------------------------------------------------ run end
  /**
   * model: { distance, total, headline, medal: { id, name } | null, medalArt, coins, missions: [{ text, done, fresh, progress }],
   *          note, versus }
   */
  showEnd(m) {
    this.endDist.textContent = fmt(m.distance);
    this.endHead.textContent = m.headline || 'Sweet as';
    this.endScore.textContent = `${fmt(m.total)} pts${m.personalBest ? ' · Personal best!' : ''}`;
    this.endCoins.replaceChildren(el('img.sh-coin-img', { src: this.art.lugnut || '', alt: '' }), el('span', { text: m.coins > 0 ? `+${fmt(m.coins)} lug nuts` : 'No lug nuts this time' }));
    this.endMedal.hidden = !m.medal;
    if (m.medal) { this.endMedal.src = m.medalArt || ''; this.endMedal.alt = `${m.medal.name} medal`; this.endMedal.classList.remove('is-stamp'); void this.endMedal.offsetWidth; this.endMedal.classList.add('is-stamp'); }
    this._missions(this.endMissions, m.missions || [], true);
    this.endNote.hidden = !m.note; this.endNote.textContent = m.note || '';
    this.setEndButtons(null);
    // (the Shed icon only once the Shed is open: tapping a locked one used to leave the run over with no card, 1.31 review)
    this.endShedBtn.hidden = m.shed === false;
    this.endCard.hidden = false;
    this.endCard.classList.remove('is-in'); void this.endCard.offsetWidth; this.endCard.classList.add('is-in');
    setTimeout(() => { try { this.againBtn.focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  /** Two-player: other buttons ([{ label, primary, onClick }]) and a line; null puts ROLL AGAIN and the icons back. */
  setEndButtons(list, note = '') {
    if (!list) { this.endButtons.replaceChildren(this.endIcons, this.againBtn); }
    else this.endButtons.replaceChildren(...list.map((b) => press(`sh-btn.${b.primary ? 'sh-btn-go' : 'sh-btn-quiet'}${b.full ? '.sh-wide' : ''}`, b.label, () => b.onClick())));
    if (note) { this.endNote.hidden = false; this.endNote.textContent = note; }
  }
  hideEnd() { this.endCard.hidden = true; }

  _missions(list, ms, animate = false) {
    list.replaceChildren(...ms.map((m, i) => el('li.sh-mission', { class: (m.done ? 'is-done' : '') + (m.fresh && animate ? ' is-fresh' : ''), style: animate && m.fresh ? `animation-delay:${0.25 + i * 0.18}s` : null },
      el('span.sh-check', { 'aria-hidden': 'true', text: m.done ? '✓' : '' }),
      el('span.sh-mission-text', {}, el('span', { text: m.text }), m.progress ? el('small', { text: m.progress }) : null),
      m.reward ? el('span.sh-mission-pay', { text: `+${m.reward}` }) : null,
      el('span.tr-sr', { text: m.done ? ' (done)' : '' }))));
  }

  // ------------------------------------------------------------------ the gear card
  /** mode 'home' | 'pause'; model: { missions, quick: [{ key, label, options: [[label, value]], value, note }], more: [...same], about: element } */
  openGear(mode, model) {
    mode = mode === 'pause' ? 'pause' : 'home';     // (no mode is the home card: a card with none could not be closed)
    this.gearMode = mode;
    this.gearTitle.textContent = mode === 'pause' ? 'Paused' : 'Settings';
    this.gearRun.hidden = mode !== 'pause';
    try { this.refreshGear(model); } catch (e) { console.error('[Settings]', e); }
    if (model && model.about && !this.aboutBox.contains(model.about)) this.aboutBox.replaceChildren(model.about);
    this.gearCard.hidden = false; this.gearScrim.hidden = false;
    this.gearCard.inert = false; this.gearScrim.style.pointerEvents = 'auto';
    this.gearCard.classList.remove('is-in'); void this.gearCard.offsetWidth; this.gearCard.classList.add('is-in');
    setTimeout(() => { try { this.gearCard.querySelector('.sh-close').focus({ preventScroll: true }); } catch (_) {} }, 60);
  }
  refreshGear(model) {
    if (!model) return;
    this._missions(this.missionList, model.missions || []);
    const rows = (list) => list.map((r) => el('div.sh-setrow', { class: r.wide ? 'is-wide' : '' },
      el('span.sh-set-l', {}, el('span', { text: r.label }), r.note ? el('small', { text: r.note }) : null),
      el('div.sh-seg', { role: 'radiogroup', 'aria-label': r.label },
        ...r.options.map(([lab, val]) => press(`sh-seg-opt${sameVal(val, r.value) ? '.is-on' : ''}`, lab, () => this._call('onSetting', r.key, val)(), { role: 'radio', 'aria-checked': String(sameVal(val, r.value)) })))));
    this.quick.replaceChildren(...rows(model.quick || []));
    this.moreRows.replaceChildren(...rows(model.more || []));
  }
  closeGear() { return this.forceCloseSettings(); }
  /**
   * Close the card, unconditionally: no mode, no classes, hidden, and a backdrop that no longer takes touches (so the
   * canvas under it has them back). Returns whether it was open. Nothing here can throw before the card is gone.
   */
  forceCloseSettings() {
    const was = !!this.gearMode;
    this.gearMode = null;
    this.gearCard.hidden = true; this.gearScrim.hidden = true;
    this.gearCard.classList.remove('is-in'); this.gearScrim.classList.remove('is-in');
    this.gearScrim.style.pointerEvents = 'none';
    return was;
  }
  /**
   * One of the four ways out (reason: 'x', 'backdrop', 'escape', 'back'). The game is told (it resumes a paused run and
   * gives the touches back: main.js), and whatever it does or fails to do, the card is closed afterwards.
   */
  exitSettings(reason) {
    const mode = this.gearMode;
    if (!mode) return false;
    try { const f = this.on.onSettingsExit; if (f) f(mode, reason); } catch (e) { console.error('[Settings]', e); }
    if (this.gearMode) this.forceCloseSettings();
    return true;
  }

  // ------------------------------------------------------------------ the shed
  /**
   * model: { cats: [{ id, label }], cat, title, perk, index, count, stats: [{ label, value 1..10 }], cta: { label, kind: 'equip'|'buy'|'locked'|'on', price },
   *          tune: { show, pressure, balance } }
   */
  /** The Main Menu's daily row: today's spot and tyre (or best today), from main's dailyButton(); null hides it. */
  setMenuDaily(d) {
    this.menuDaily.hidden = !d;
    const small = this.menuDaily.querySelector && this.menuDaily.querySelector('small');
    if (d && small) small.textContent = d.sub || d.label || '';
  }
  showShed(m) {
    this.shedCats.replaceChildren(...m.cats.map((c) => press(`sh-seg-opt${c.id === m.cat ? '.is-on' : ''}`, c.label, this._call('onShedCategory', c.id), { role: 'tab', 'aria-selected': String(c.id === m.cat) })));
    this.shedTitle.textContent = m.title;
    this.shedCount.textContent = m.count > 1 ? `${m.index + 1}/${m.count}` : '';
    this.shedPerk.textContent = m.perk || '';
    this.shedStats.replaceChildren(...(m.stats || []).map((s) => el('div.sh-stat', { role: 'img', 'aria-label': `${s.label} ${s.value} out of 10` },
      el('span.sh-stat-l', { text: s.label }),
      el('span.sh-stat-bar', {}, ...Array.from({ length: 10 }, (_, i) => el('i', { class: i < s.value ? 'is-on' : '' }))),
      el('b.sh-stat-v', { text: String(s.value) }))));
    const c = m.cta || { label: 'EQUIP', kind: 'equip' };
    this.shedCta.textContent = c.label;
    // (a locked one is still a button: it opens the Rank Road, so the player sees how to get there)
    this.shedCta.disabled = c.kind === 'poor' || c.kind === 'award';
    this.shedCta.className = `sh-btn sh-shed-cta ${c.kind === 'buy' ? 'sh-btn-buy' : c.kind === 'locked' ? 'sh-btn-quiet is-locked' : c.kind === 'poor' || c.kind === 'award' ? 'sh-btn-quiet' : 'sh-btn-go'}`;
    const tune = m.tune || {};
    // (1.35: Air and Weights are tabs of their own; the card shows that one dial)
    this.shedTuneBtn.hidden = true;
    const dialOn = m.dial === 'pressure' || m.dial === 'balance';
    this.tuneBox.hidden = !dialOn;
    this.dials.pressure.el.hidden = m.dial !== 'pressure'; this.dials.balance.el.hidden = m.dial !== 'balance';
    this.shedCard.classList.toggle('is-tuning', dialOn);
    this.shedCard.dataset.cat = m.cat || '';
    if (Number.isFinite(tune.pressure)) this.dials.pressure.set(tune.pressure);
    if (Number.isFinite(tune.balance)) this.dials.balance.set(tune.balance);
  }

  // ------------------------------------------------------------------ the overlook
  /** model: { biomes: [{ id, label, locked, lockText, on }], mate: { show, locked, text }, daily: { label, sub } | null } */
  setOverlook(m) {
    this.biomes.replaceChildren(...m.biomes.map((b) => press(`sh-seg-opt.sh-biome${b.on ? '.is-on' : ''}${b.locked ? '.is-locked' : ''}`,
      [el('span', { text: b.label }), b.locked ? el('small', { text: b.lockText }) : null], this._call('onBiome', b.id), { role: 'tab', 'aria-selected': String(!!b.on), 'aria-disabled': String(!!b.locked) })));
    this.mateBtn.hidden = !(m.mate && m.mate.show);
    this.mateBtn.classList.toggle('is-locked', !!(m.mate && m.mate.locked));
    this.mateBtn.textContent = m.mate && m.mate.locked ? m.mate.text : '1v1 MATE';
    this.dailyBtn.hidden = !m.daily;
    if (m.daily) { this.dailyBtn.firstChild.textContent = m.daily.label; this.dailyBtn.lastChild.textContent = m.daily.sub || ''; }
  }
  /**
   * list: [{ id, name, medal, medalArt, x, y, visible }] in CSS px; pins kept clear of the screen edges and the top bar.
   * Where labels would overlap, the lower ones shrink to a 48 px marker (still a button, still named for a screen reader).
   */
  placePins(list) {
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    const W = innerWidth, H = innerHeight;
    const placed = this._placed || (this._placed = []);
    placed.length = 0;
    const order = this._order || (this._order = []);
    order.length = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      seen.add(p.id);
      let node = this.pinEls.get(p.id);
      if (!node) {
        node = press('sh-pin', [el('img.sh-pin-medal', { alt: '', hidden: true }), el('span.sh-pin-short', { 'aria-hidden': 'true' }), el('span.sh-pin-name')], this._call('onPin', p.id));
        this.pinEls.set(p.id, node); this.pinLayer.appendChild(node);
      }
      const img = node.firstChild, name = node.lastChild;
      if (name.textContent !== p.name) { name.textContent = p.name; node._w = 0; node.children[1].textContent = p.name.split(/[\s(]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); node.setAttribute('aria-label', `${p.name}${p.medal ? `, ${p.medal} medal` : ''}: go there`); }
      img.hidden = !p.medal; if (p.medal && img.getAttribute('src') !== p.medalArt) { img.src = p.medalArt; img.alt = `${p.medal} medal`; node._w = 0; }
      node.hidden = !p.visible;
      if (p.visible) order.push(i);
    }
    // nearest the top first (the far ones); each later one that would overlap goes compact
    order.sort((a, b) => list[a].y - list[b].y);
    for (const i of order) {
      const p = list[i], node = this.pinEls.get(p.id);
      if (!node._w) { node.classList.remove('is-compact'); node._w = node.offsetWidth || 120; }
      let w = node._w, h = 48;
      let x = Math.max(12, Math.min(W - w - 12, p.x - w / 2)), y = Math.max(84, Math.min(H - 64, p.y - 56));
      const hit = (ax, aw) => placed.some((r) => ax < r.x + r.w + 4 && ax + aw + 4 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y);
      let compact = hit(x, w);
      if (compact) { w = 48; x = Math.max(12, Math.min(W - 60, p.x - 24)); }
      node.classList.toggle('is-compact', compact);
      placed.push({ x, y, w, h });
      place(node, x, y);
    }
    for (const [id, node] of this.pinEls) if (!seen.has(id)) { node.remove(); this.pinEls.delete(id); }
  }

  /** Android's Back: close what is open, innermost first. Returns true when it did something. */
  handleBack() {
    if (this.gearMode) return this.exitSettings('back');
    if (this.roadOpen) return this.closeRoad('back');
    return false;
  }
}

/** Put a floating control at x, y (CSS px) through custom properties, so its press (scale) keeps its place. */
function place(node, x, y) {
  node.style.setProperty('--x', `${Math.round(x)}px`);
  node.style.setProperty('--y', `${Math.round(y)}px`);
}

function sameVal(a, b) { return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b; }

export default Shell;
