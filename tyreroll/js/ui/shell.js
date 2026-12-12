// Tyre Roll: Awhitu — the navigation shell's overlay (Clean-Slate M1). One live 3D scene underneath; this draws the
// few floating controls and the cards of whichever shell state is up (ui/shellState.js says which). It owns no game
// state: main.js hands it plain data (models) and is called back.
//
//   const shell = new Shell({ root, art, on: { ...callbacks } })
//   shell.setView(state, flags)            which controls show (hudFor), with their slide in/out
//   shell.setWallet({ coins, affordable })   the top-left Lug-Nut pill (a tap opens the Shed's looks) and the Shed dot
//   shell.setStance(id)                    Roll / Lob / Frisbee
//   shell.runInput -> { steer, brake }     the run controls held now (ui/runControls.js)
//   shell.toast(text, ms) / hideToast()    one line, TOAST_MAX characters at most (clampToast)
//   shell.runReset() / runUpdate(distance, speed m/s, score) / pop(label, points, opts)
//   shell.showEnd(model) / setEndButtons(list, note) / hideEnd()
//   shell.openGear(mode) / closeGear()     mode: 'home' | 'pause'
//   shell.exitSettings(reason) / forceCloseSettings()   the ways out: ✕, backdrop, Escape, Back (ui/settingsModal.js)
//   shell.showShed(model)                  the Tyre Shed's workshop (ui/shedPanel.js; model: game/shedBench.js shedModel)
//   shell.setOverlook(model)              Worlds & Spots (ui/mapPanel.js; model: game/mapPicker.js mapModel): the live
//                                          spot full-screen, a glass top bar and a glass spot stepper (no map pins)
//   shell.setRampButton(pos | null, model) / setFinger(pos | null)
//   shell.banner(text, sub)                a 1.5 s banner
//   shell.handleBack() -> bool
//   (1.35) the Main Menu over the live hill: setView(state, { menu: true }); buttons call onMenuPlay, onMenuShed,
//   onMenuMaps, onMenuDaily, onMenu1v1, onMenuSettings; the HUD's Home button (house icon) calls onMenu
//   (Phase 7) the Main Menu is the Floating Glass Home: setMenuSummary({ tyre, spot, area, areaId }) fills the sky
//   wordmark's place, the dock's world button and Roll Now's label; setWallet fills the Lug-Nut pill and its amber dot
// Every control is at least 48 x 48 CSS px, touch-action: manipulation, inside the safe-area insets. No tables, no
// range inputs. Only transform and opacity animate.

import { el, artIcon } from './dom.js';
import { SHELL, hudFor } from './shellState.js';
import { PushPress } from './pushButton.js';
import { RunControls } from './runControls.js';
import { TAB_ART, BADGE_ART, AREA_ART } from './art.js';
import { ShedPanel } from './shedPanel.js';
import { MapPanel } from './mapPanel.js';

/** (1.41) A toast is one short line: at most this many characters, counted in code points (a plain emoji is one;
 *  a joined one such as 🧑‍🌾 is three, and a variation selector is one more). */
export const TOAST_MAX = 28;
// (a cut never leaves a dangling joiner or variation selector before the ellipsis)
const LOOSE_TAIL = /[\u200d\ufe0e\ufe0f\s]+$/u;
/** The text a toast shows: spaces closed up, and anything past TOAST_MAX cut with an ellipsis. Pure. */
export function clampToast(text, max = TOAST_MAX) {
  const chars = [...String(text ?? '').replace(/\s+/g, ' ').trim()];
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, max - 1).join('').replace(LOOSE_TAIL, '') + '…';
}
/** (1.41) What a toast says when a two-player match closes: short, but a version mismatch still says who must update. */
export function matchEndToast(reason) {
  const r = String(reason ?? '');
  if (/other phone has an older version/i.test(r)) return 'Update the other phone';
  if (/this phone has an older version/i.test(r)) return 'Update this phone';
  return 'Match ended';
}

const NUM = new Intl.NumberFormat('en-NZ');
const fmt = (n) => NUM.format(Math.round(n || 0));
/** 0..999 km/h as text, made once: the speed changes nearly every frame and must not build a string each time (rule 10). */
const KMH_TEXT = Array.from({ length: 1000 }, (_, i) => String(i));

const GEAR_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.7 7.7 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';
const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" fill="currentColor"/></svg>';
// (1.42) the run controls: a chevron each way, and a brake disc gripped by its calliper
const STEER_L_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M14.5 5.5 8 12l6.5 6.5"/></svg>';
const STEER_R_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M9.5 5.5 16 12l-6.5 6.5"/></svg>';
const BRAKE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="11" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="11" cy="13" r="2.4" fill="currentColor"/><path fill="currentColor" d="M15.2 2.6h3.4a2.4 2.4 0 0 1 2.4 2.4v5.6a2 2 0 0 1-2 2h-1.2z"/></svg>';
const MAP_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M18 16a3 3 0 0 0-2.4 1.2L8.9 13.5a3 3 0 0 0 0-3l6.7-3.7A3 3 0 1 0 15 5a3 3 0 0 0 .1.8L8.4 9.5a3 3 0 1 0 0 5l6.7 3.7A3 3 0 1 0 18 16z"/></svg>';
const REPLAY_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>';
/** The Home button's house: a roof and a door (Release Phase 3: "Menu" and its three bars read as a list, not home). */
export const HOME_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 2.6 1.8 11.4a1.1 1.1 0 0 0 1.44 1.66L4.5 12v8.2c0 .72.58 1.3 1.3 1.3h4.1v-6.1h4.2v6.1h4.1c.72 0 1.3-.58 1.3-1.3V12l1.26 1.06a1.1 1.1 0 0 0 1.44-1.66z"/></svg>';
const FINGER_SVG = '<svg viewBox="0 0 120 170" width="120" height="170" aria-hidden="true"><path class="sh-finger-arc" d="M60 150 C 60 110, 62 70, 60 20" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 12"/><path d="M52 26 L60 10 L68 26" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><g class="sh-finger-hand"><path d="M54 120 v-34 a6 6 0 0 1 12 0 v22 l14 3 a9 9 0 0 1 7 10 l-3 20 a14 14 0 0 1-14 12 h-10 a14 14 0 0 1-11-6 l-12-17 a6 6 0 0 1 9-8 z" fill="#FFF8EA" stroke="#2A2118" stroke-width="3.5" stroke-linejoin="round"/></g></svg>';

const press = (cls, label, onClick, attrs = {}) => el(`button.${cls}`, { type: 'button', 'aria-label': attrs.aria || null, ...attrs, aria: undefined, onclick: (e) => { e.stopPropagation(); onClick(e); } }, ...[].concat(label).filter((x) => x != null));
const svg = (s) => { const span = document.createElement('span'); span.className = 'sh-ico'; span.innerHTML = s; return span; };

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
    // (Release Phase 2: no ranks. The pill is the Lug-Nut count; a tap opens the Shed on its looks, what they buy)
    this.coinNum = el('b.sh-coin-num', { text: '0' });
    this.rankPill = press('sh-pill.sh-rank.sh-lugpill', [
      el('span.sh-coin', {}, el('img.sh-coin-img', { src: art.lugnut || '', alt: '', draggable: 'false' }), this.coinNum)], call('onLugNuts'), { aria: 'Lug-Nuts — open Shed cosmetics' });
    this.gearBtn = press('sh-round.sh-gear', [svg(GEAR_SVG)], call('onGear'), { aria: 'Settings' });
    this.shedDot = el('span.sh-dot', { hidden: true, 'aria-hidden': 'true' });
    this.shedBtn = press('sh-pill.sh-btnpill.sh-shed', [el('img.sh-pill-img', { src: art.tyre || '', alt: '', draggable: 'false' }), el('span', { text: 'Tyre Shed' }), this.shedDot], call('onShed'), { aria: 'Tyre Shed: tyres, rims, air and weights' });
    this.stanceBtns = ['roll', 'lob', 'frisbee'].map((id) => press('sh-stance-opt', el('span', { text: id === 'roll' ? 'Roll' : id === 'lob' ? 'Lob' : 'Frisbee' }), () => { this.setStance(id); call('onStance', id)(); }, { 'aria-pressed': 'false', 'data-id': id }));
    this.stance = el('div.sh-stance', { role: 'group', 'aria-label': 'How to throw it' }, ...this.stanceBtns);
    this.mapBtn = press('sh-pill.sh-btnpill.sh-map', [svg(MAP_SVG), el('span', { text: 'Worlds' })], call('onMap'), { aria: 'Worlds: maps and launch spots' });
    // (1.39) PUSH: a tap throws, a hold charges (the fill), the release throws; ui/pushButton.js
    this.pushFill = el('span.sh-push-fill', { 'aria-hidden': 'true' });
    this.pushBtn = el('button.sh-pushbtn.sh-glass', { type: 'button', 'aria-label': 'Push: tap to throw, hold to charge' }, this.pushFill, el('b.sh-push-label', { text: 'PUSH' }));
    this.push = new PushPress(this.pushBtn, this.pushFill, {
      onCharge: (p) => { const f = this.on.onPushCharge; if (f) f(p); },
      onPush: (shot) => { const f = this.on.onPush; if (f) { try { f(shot); } catch (e) { console.error(e); } } },
      onAbort: () => { const f = this.on.onPushAbort; if (f) f(); },
    });
    this.bottom = el('div.sh-bottom', {}, this.shedBtn, this.stance, this.pushBtn, this.mapBtn);
    // (1.42) while my own tyre rolls: steer left / right at the sides, BRAKE at the bottom in the middle
    this.steerL = el('button.sh-steer.sh-steer-l', { type: 'button', 'aria-label': 'Steer left', html: STEER_L_SVG });
    this.steerR = el('button.sh-steer.sh-steer-r', { type: 'button', 'aria-label': 'Steer right', html: STEER_R_SVG });
    this.brakeBtn = el('button.sh-glass.sh-brake', { type: 'button', 'aria-label': 'Brake' },
      el('span.sh-brake-glow', { 'aria-hidden': 'true' }), el('span.sh-brake-icon', { html: BRAKE_SVG }), el('b.sh-brake-label', { text: 'BRAKE' }));
    this.runBox = el('div.sh-run', {}, this.steerL, this.steerR, this.brakeBtn);
    this.run = new RunControls(this.steerL, this.steerR, this.brakeBtn);
    if (typeof window !== 'undefined' && window.addEventListener) {
      // (no finger can stay down on a hidden page or a window that lost focus)
      window.addEventListener('blur', () => this.run.releaseAll());
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => this.run.releaseAll());
    }
    // (1.35) the way back to the Main Menu, beside the gear
    this.menuBtn = press('sh-pill.sh-btnpill.sh-menubtn', [svg(HOME_SVG), el('span', { text: 'Home' })], call('onMenu'), { aria: 'Home — Main menu' });

    // ---- the Main Menu (Phase 7: Floating Glass Home): the live hill fills the screen, the camera circling it; over it
    // only a few frosted-glass clusters: the Lug-Nut pill (top left) with the wordmark under it in the sky, Daily / 1v1 /
    // Settings (top right), and the dock at the bottom: Shed, the world the next throw is in, and the amber Roll Now →
    this.menuCoins = el('b.sh-coin-num', { text: '0' });
    this.menuShedDot = el('span.sh-dot.sh-menu-dot', { hidden: true, 'aria-hidden': 'true' });
    this.menuLug = press('sh-glass.sh-home-lug', [el('span.sh-coin', {}, el('img.sh-coin-img', { src: art.lugnut || BADGE_ART.lugnut, alt: '', draggable: 'false' }), this.menuCoins), this.menuShedDot],
      call('onMenuShed'), { aria: 'Lug-Nuts — open the Tyre Shed' });
    this.menuAreaName = el('span.sh-home-eyebrow', { text: 'Awhitu' });
    this.menuWord = el('div.sh-home-word', { 'aria-hidden': 'true' }, this.menuAreaName, el('b.sh-home-title', { text: 'Tyre Roll' }));
    const mode = (id, icon, label, aria) => press('sh-home-mode', [icon, label ? el('span', { text: label }) : null], call(id), { 'data-menu': id, aria });
    this.menuDaily = mode('onMenuDaily', artIcon(BADGE_ART.daily, '.sh-home-ico'), 'Daily', 'Daily challenge');
    this.menu1v1 = mode('onMenu1v1', artIcon(BADGE_ART.versus, '.sh-home-ico'), '1v1', '1v1: play a mate');
    this.menuSettings = mode('onMenuSettings', svg(GEAR_SVG), null, 'Settings');
    this.menuSettings.classList.add('sh-home-gear');
    this.menuModes = el('div.sh-glass.sh-home-modes', { role: 'group', 'aria-label': 'Modes and settings' }, this.menuDaily, this.menu1v1, this.menuSettings);
    this.menuShed = press('sh-dock-btn.sh-dock-shed', [artIcon(TAB_ART.tyre, '.sh-dock-ico'), el('span', { text: 'Shed' })], call('onMenuShed'), { 'data-menu': 'onMenuShed', aria: 'Tyre Shed' });
    this.menuAreaImg = el('img.sh-dock-thumb', { src: AREA_ART.awhitu, alt: '', draggable: 'false', decoding: 'async' });
    this.menuWorldName = el('span', { text: 'Awhitu' });
    this.menuMaps = press('sh-dock-btn.sh-dock-world', [this.menuAreaImg, this.menuWorldName], call('onMenuMaps'), { 'data-menu': 'onMenuMaps', aria: 'Worlds and spots: Awhitu' });
    this.menuPlay = press('sh-dock-go', [el('b', { text: 'Roll Now' }), el('span', { text: '→', 'aria-hidden': 'true' })], call('onMenuPlay'), { 'data-menu': 'onMenuPlay', aria: 'Roll now' });
    this.menuDock = el('div.sh-glass.sh-home-dock', {}, this.menuShed, this.menuMaps, this.menuPlay);
    this.mainMenu = el('section.sh-mainmenu', { role: 'dialog', 'aria-label': 'Main menu', hidden: true },
      el('div.sh-home-tl', {}, this.menuLug, this.menuWord), this.menuModes, this.menuDock);

    // ---- one-state things ----
    this.wordmark = el('div.sh-wordmark', { 'aria-hidden': 'true' }, el('span.sh-word-1', { text: 'TYRE ROLL' }), el('span.sh-word-2', { text: 'Awhitu' }));
    this.finger = el('div.sh-finger', { hidden: true }, el('div.sh-finger-art', { html: FINGER_SVG }), el('div.sh-finger-text', { text: 'Flick Tyre to Roll' }));
    this.distNum = el('b.sh-dist-num', { text: '0' });
    // (1.40) speed on the left of the distance, score on the right; the score grows to the right, the distance stays put
    this.speedNum = el('b.sh-side-num', { text: '0' });
    this.scoreNum = el('b.sh-side-num', { text: '0' });
    this.speedPill = el('span.sh-side.sh-speed', { 'aria-label': 'Speed' }, this.speedNum, el('span.sh-side-unit', { text: 'km/h' }));
    this.scorePill = el('span.sh-side.sh-score', { 'aria-label': 'Score' }, this.scoreNum, el('span.sh-side-unit', { text: 'pts' }));
    this.distMain = el('span.sh-dist-main', {}, this.distNum, el('span.sh-dist-unit', { text: 'm' }));
    this.dist = el('div.sh-dist', { role: 'status', 'aria-live': 'off' }, this.speedPill, this.distMain, this.scorePill);
    this.pops = el('div.sh-pops', { 'aria-live': 'polite' });
    this.toastEl = el('div.sh-toast', { role: 'status', hidden: true });
    this.bannerEl = el('div.sh-banner', { role: 'status', hidden: true });
    // (1.34) the handle on the 3D launch ramp: drawn only, the touch goes through to the touch layer, which drags the ramp
    this.rampBtn = press('sh-pill.sh-btnpill.sh-ramp', [el('span.sh-ramp-l', { text: 'Ramp' }), el('b.sh-ramp-v', { text: 'Normal' })], call('onRampTier'), { aria: 'Launch ramp height', hidden: true });
    this.rampsToggle = press('sh-pill.sh-btnpill.sh-ramps', [el('span.sh-ramp-l', { text: 'Jumps' }), el('b.sh-ramp-v', { text: 'Off' })], call('onRampsToggle'), { aria: 'Ramps and kickers on the hill', hidden: true });

    // ---- the gear card (slides down from the top) ----
    this.gearTitle = el('h2.sh-card-title', { text: 'Settings' });
    this.gearRun = el('div.sh-gear-run', { hidden: true },
      press('sh-btn.sh-btn-go', 'Resume', call('onResume')),
      el('div.sh-row2', {}, press('sh-btn.sh-btn-quiet', 'Restart', call('onRestart')), press('sh-btn.sh-btn-quiet', 'Back to the pad', call('onQuit'))));
    this.quick = el('div.sh-quick');
    this.moreRows = el('div.sh-more', { hidden: true });
    this.moreBtn = press('sh-btn.sh-btn-quiet.sh-fold', 'More settings', () => { this.moreRows.hidden = !this.moreRows.hidden; this.moreBtn.setAttribute('aria-expanded', String(!this.moreRows.hidden)); call('onSound')(); }, { 'aria-expanded': 'false' });
    this.aboutBox = el('div.sh-aboutbox', { hidden: true });
    this.aboutBtn = press('sh-btn.sh-btn-quiet.sh-fold', 'About, credits & your progress', () => { this.aboutBox.hidden = !this.aboutBox.hidden; this.aboutBtn.setAttribute('aria-expanded', String(!this.aboutBox.hidden)); call('onSound')(); }, { 'aria-expanded': 'false' });
    this.gearCard = el('section.sh-card.sh-gearcard', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings', hidden: true },
      el('div.sh-card-head', {}, this.gearTitle, press('sh-round.sh-close', '✕', () => this.exitSettings('x'), { aria: 'Close' })),
      el('div.sh-card-body', {},
        this.gearRun,
        el('h3.sh-h', { text: 'Quick settings' }), this.quick,
        this.moreBtn, this.moreRows, this.aboutBtn, this.aboutBox));
    // (the backdrop: a tap anywhere outside the card closes it)
    this.gearScrim = el('div.sh-scrim', { hidden: true, onclick: (e) => { if (e.target === this.gearScrim) this.exitSettings('backdrop'); } });
    this.gearScrim.style.pointerEvents = 'none';
    // Escape closes the card before the game sees the key (capture: nothing under the card can keep it open)
    this._onKey = (e) => {
      if (e.key !== 'Escape' || !this.gearMode) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.exitSettings('escape');
    };
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', this._onKey, true);

    // ---- the Tyre Shed: the workshop (ui/shedPanel.js), the 3D wheel showing through its preview window ----
    this.shedPanel = new ShedPanel({ on: { onShedPick: (k, v) => call('onShedPick', k, v)(), onShedClose: call('onShedClose') } });
    this.garage = this.shedPanel.el;
    this.shedCard = this.shedPanel.panel;

    // ---- Maps & Spots (Release Phase 4): the live 3D spot preview and the workshop map panel (ui/mapPanel.js) ----
    // (no floating pins over the map any more: every spot is a card in the panel, called by its whole name)
    this.mapPanel = new MapPanel({ on: { onMapPick: (k, v) => call('onMapPick', k, v)(), onMapBack: call('onOverlookBack') } });   // (Phase 7: Daily and 1v1 are on the Home screen)
    this.mapScreen = this.mapPanel.el;

    // ---- the run-end card ----
    this.endDist = el('b.sh-end-num');
    this.endMedal = el('img.sh-end-medal', { alt: '', hidden: true, draggable: 'false' });
    this.endHead = el('div.sh-end-head');
    this.endScore = el('div.sh-end-score');
    this.endCoins = el('div.sh-end-coins');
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
      this.endNote, this.endButtons);

    this.root.append(this.wordmark, this.finger, this.rankPill, this.gearBtn, this.menuBtn, this.dist, this.pops, this.bottom, this.runBox, this.rampBtn, this.rampsToggle,
      this.mapScreen, this.garage, this.endCard, this.mainMenu, this.toastEl, this.bannerEl, this.gearScrim, this.gearCard);
    this.setView(SHELL.READY_HILLTOP, {});
  }

  // ------------------------------------------------------------------ views
  setView(state, flags = {}) {
    this.state = state; this.flags = flags;
    const h = this.h = hudFor(state, flags);
    const show = (node, on) => { node.classList.toggle('is-off', !on); node.inert = !on; node.setAttribute('aria-hidden', String(!on)); };
    show(this.rankPill, h.rank);
    show(this.gearBtn, h.gear);
    show(this.menuBtn, !!h.menu);
    this.mainMenu.hidden = !h.mainMenu;
    if (this.root.classList) this.root.classList.toggle('has-menu', !!h.mainMenu);
    this.shedBtn.hidden = !h.shed; this.stance.hidden = !h.stance; this.mapBtn.hidden = !h.map;
    this.pushBtn.hidden = !h.push;
    if (!h.push) this.push.abort();          // (a menu, a modal, the other player's go: a held PUSH lets go, no throw)
    show(this.bottom, h.shed || h.stance || h.push || h.map);
    show(this.runBox, h.runControls);
    if (!h.runControls) this.run.releaseAll();
    this.wordmark.classList.toggle('is-off', !h.wordmark);
    this.finger.hidden = !h.finger;
    show(this.dist, h.distance);
    this.pops.hidden = !h.distance;
    const shedUp = h.shedCard && this.garage.hidden;
    this.garage.hidden = !h.shedCard;
    if (shedUp) this.shedPanel.shown();      // (drawn while hidden: bring what is on into view now)
    if (h.mapPanel && this.mapScreen.hidden) { this.mapPanel._siteId = null; this.mapPanel.closeList(); }   // (shown again: the spot list closed, the hill in sight)
    this.mapScreen.hidden = !h.mapPanel;
    if (!h.endCard) this.endCard.hidden = true;
    if (!h.rampButton) { this.rampBtn.hidden = true; this.rampsToggle.hidden = true; }
    // the gear: a pause button while rolling
    const run = state === SHELL.ROLLING_CHASE;
    this.gearBtn.replaceChildren(svg(run ? PAUSE_SVG : GEAR_SVG));
    this.gearBtn.setAttribute('aria-label', run ? 'Pause' : 'Settings');
    this.root.dataset.shell = state;
  }

  /** The Lug-Nut pill and the Shed's amber dot (a look for sale that the player can afford). */
  setWallet({ coins = 0, affordable = false } = {}) {
    this.coinNum.textContent = fmt(coins);
    this.rankPill.setAttribute('aria-label', 'Lug-Nuts — open Shed cosmetics');
    this.rankPill.title = `${fmt(coins)} Lug-Nuts`;
    this.shedDot.hidden = !affordable;
    this.shedBtn.classList.toggle('is-afford', !!affordable);
    this.menuCoins.textContent = fmt(coins);
    this.menuShedDot.hidden = !affordable;
    this.menuLug.setAttribute('aria-label', `${fmt(coins)} Lug-Nuts — open the Tyre Shed${affordable ? ': a look you can afford' : ''}`);
    this.menuShed.setAttribute('aria-label', `Tyre Shed: ${fmt(coins)} Lug-Nuts${affordable ? ', a look you can afford' : ''}`);
  }

  /** The Home screen's world button and Roll Now: { tyre, spot, area, areaId } (main.js: what is equipped, and where). */
  setMenuSummary({ tyre = '', spot = '', area = '', areaId = '' } = {}) {
    this.menuAreaName.textContent = area || '';
    this.menuWorldName.textContent = area || '';
    if (AREA_ART[areaId] && this.menuAreaImg.getAttribute('src') !== AREA_ART[areaId]) this.menuAreaImg.src = AREA_ART[areaId];
    this.menuPlay.setAttribute('aria-label', `Roll now${tyre ? `: ${tyre}` : ''}${spot ? ` at ${spot}` : ''}`);
    this.menuPlay.title = [tyre, spot].filter(Boolean).join(' · ');
    this.menuMaps.setAttribute('aria-label', `Worlds and spots${area ? `: ${area}` : ''}`);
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

  /** (1.42) What the run controls hold now: { steer: -1 | 0 | 1, brake: 0 | 1 } (the same object every frame). */
  get runInput() { return this.run.input; }

  // ------------------------------------------------------------------ messages
  toast(text, ms = 1600) {
    const t = clampToast(text);
    if (!t) return;
    clearTimeout(this._toastT);
    this.toastEl.textContent = t;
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
  runReset() {
    this._dist = -1; this._kmh = -1; this._score = -1;
    this.distNum.textContent = '0'; this.speedNum.textContent = '0'; this.scoreNum.textContent = '0';
    this.pops.replaceChildren();
  }
  /** distance m, speed m/s (shown as km/h), score points. Text changes only when the whole number does. */
  runUpdate(distance, speed = 0, score = 0) {
    const d = Math.max(0, Math.floor(distance || 0));
    if (d !== this._dist) { this._dist = d; this.distNum.textContent = fmt(d); }
    const k = Number.isFinite(speed) ? Math.max(0, Math.round(speed * 3.6)) : 0;
    if (k !== this._kmh) { this._kmh = k; this.speedNum.textContent = k < KMH_TEXT.length ? KMH_TEXT[k] : fmt(k); }
    const sc = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
    if (sc !== this._score) { this._score = sc; this.scoreNum.textContent = fmt(sc); }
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
   * model: { distance, total, headline, medal: { id, name } | null, medalArt, coins (Lug-Nuts earned this throw), note, versus }
   */
  showEnd(m) {
    this.endDist.textContent = fmt(m.distance);
    this.endHead.textContent = m.headline || 'Sweet as';
    this.endScore.textContent = `${fmt(m.total)} pts${m.personalBest ? ' · Personal best!' : ''}`;
    this.endCoins.replaceChildren(el('img.sh-coin-img', { src: this.art.lugnut || '', alt: '' }), el('span', { text: m.coins > 0 ? `+${fmt(m.coins)} Lug-Nuts` : 'No Lug-Nuts this time' }));
    this.endMedal.hidden = !m.medal;
    if (m.medal) { this.endMedal.src = m.medalArt || ''; this.endMedal.alt = `${m.medal.name} medal`; this.endMedal.classList.remove('is-stamp'); void this.endMedal.offsetWidth; this.endMedal.classList.add('is-stamp'); }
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

  // ------------------------------------------------------------------ the gear card
  /** mode 'home' | 'pause'; model: { quick: [{ key, label, options: [[label, value]], value, note }], more: [...same], about: element } */
  openGear(mode, model) {
    mode = mode === 'pause' ? 'pause' : 'home';     // (no mode is the home card: a card with none could not be closed)
    this.gearMode = mode;
    if (this.run) this.run.releaseAll();          // (1.42: a paused run lets go of steer and brake)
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
  /** The Main Menu's daily row: today's spot and tyre (or best today), from main's dailyButton(); null hides it. */
  setMenuDaily(d) {
    this.menuDaily.hidden = !d;
    const say = d ? d.sub || d.label || '' : '';
    this.menuDaily.title = say;
    this.menuDaily.setAttribute('aria-label', say ? `Daily challenge: ${say}` : 'Daily challenge');
  }
  /** The Tyre Shed's workshop: a game/shedBench.js shedModel(). */
  showShed(m) { this.shedPanel.render(m); }
  // ------------------------------------------------------------------ Maps & Spots
  /** Maps & Spots: a game/mapPicker.js mapModel(). */
  setOverlook(m) { this.mapPanel.render(m); }

  /** Android's Back: close what is open, innermost first. Returns true when it did something. */
  handleBack() {
    if (this.gearMode) return this.exitSettings('back');
    if (!this.mapScreen.hidden && this.mapPanel.closeList()) return true;     // (the spot list first, then the map itself)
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
