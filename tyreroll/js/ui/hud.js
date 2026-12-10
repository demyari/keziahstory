// Tyre Roll: Awhitu — in-run HUD, hit ticker, toasts and the end-of-run result card.
//
// const hud = new Hud({ root, onReplay, onChangeTyre, onChangeSite, onCameraToggle, onSkip, cameras })
//   onCameraToggle(modeId)   modeId from cameras (default 'hilltop' | 'chase' | 'drone')
//   onSkip()                 player tapped Skip during a run
// hud.show() / hud.hide()                    in-run HUD visibility
// hud.update(stats)                          every frame; DOM touched at most ~10 Hz and only on change
//    stats: { speed (m/s), distance (m), height (m above ground), airTime (s, current hop), airborne,
//             ground (GROUNDS entry or string), score }
// hud.hit(label, points, opts?)              push a ticker line ("Twanged a fence wire! +25")
// hud.toast(text, ms?)                       brief centred message ("Getting ready…")
// hud.setCamera(modeId)
// hud.showResult(result, { tyreId, siteId, tyreName, siteName }) -> { personalBest, overallBest, best }
// hud.hideResult(); hud.handleBack() -> bool
// onPause()                  the pause button (hud.pauseBtn; hidden when not given)

import { RING_SEGMENTS, litSegments } from '../game/combo.js';
import { AirHold, ComboHold } from './hudHold.js';
import { el, ensureUiRoot, storeGet, storeSet, scrollBox, medalCoin, artIcon } from './dom.js';
import { RARITY_ART, rarityFor } from './art.js';
import { spotMedals, bestAtSpot, medalWon, billOnCard } from '../data/spotMedals.js';
import { shareData } from './sharePic.js';
import { lineRecords, mergeBests, rareFeats, revealPlan, RevealPacer, LINE_BESTS_KEY, topMoments } from '../game/highlights.js';

const BEST_KEY = 'tyreroll.best.v1';
const DEFAULT_CAMERAS = [
  { id: 'hilltop', label: 'Hilltop' },
  { id: 'chase', label: 'Chase' },
  { id: 'drone', label: 'Drone' },
];

const GROUND_NAMES = {
  pasture: 'Pasture', longgrass: 'Long grass', mud: 'Mud', gravelroad: 'Gravel road', sealedroad: 'Sealed road',
  sand: 'Sand', rock: 'Rock', scrub: 'Gorse & scrub', water: 'Harbour', air: 'Airborne!',
};

export function groundLabel(g) {
  if (!g) return '';
  if (typeof g === 'object') return g.name || groundLabel(g.id);
  const k = String(g).toLowerCase().replace(/[^a-z]/g, '');
  return GROUND_NAMES[k] || String(g).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

export class Hud {
  constructor({
    root = null, onReplay = () => {}, onChangeTyre = () => {}, onChangeSite = () => {},
    onCameraToggle = () => {}, onSkip = () => {}, onPause = null, cameras = DEFAULT_CAMERAS, camera = null,
  } = {}) {
    this.root = root || ensureUiRoot();
    this.onReplay = onReplay;
    this.onChangeTyre = onChangeTyre;
    this.onChangeSite = onChangeSite;
    this.onCameraToggle = onCameraToggle;
    this.onSkip = onSkip;
    this.onPause = onPause;
    this.cameras = cameras && cameras.length ? cameras : DEFAULT_CAMERAS;
    this.camIndex = Math.max(0, this.cameras.findIndex((c) => c.id === camera));
    this._shown = {};
    this._pending = null;
    this._lastFlush = 0;
    this._build();
    this.hide();
    this.hideResult();
  }

  _build() {
    const stat = (key, unit) => {
      const v = el('span.tr-hud-v', { text: '0' });
      const node = el('div.tr-hud-stat', { 'data-k': key }, v, el('span.tr-hud-u', { text: unit }));
      this[`_${key}`] = v;
      return node;
    };
    this.camBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-cam', { type: 'button', onclick: () => this._cycleCamera() });
    this.skipBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-skip', { type: 'button', onclick: () => { try { this.onSkip(); } catch (e) { console.error(e); } } }, 'Skip');
    // (shown only where a run can be paused: single-player; main.js sets .hidden at each throw)
    this.pauseBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-pause-open', { type: 'button', 'aria-label': 'Pause', hidden: !this.onPause, onclick: () => { try { this.onPause && this.onPause(); } catch (e) { console.error(e); } } }, el('span.tr-pause-ico', { 'aria-hidden': 'true' }));
    this.scoreV = el('span.tr-hud-score-v', { text: '0' });
    this.groundPill = el('div.tr-hud-ground');
    this.airPill = el('div.tr-hud-air.is-gone', { text: 'Air 0.0 s', 'aria-hidden': 'true' });
    this.bar = el('div.tr-hud-bar', {},
      el('div.tr-hud-stats', {},
        stat('speed', 'km/h'),
        stat('distance', 'm'),
        stat('height', 'm up'),
        el('div.tr-hud-score', {}, this.scoreV, el('span.tr-hud-u', { text: 'pts' }))),
      el('div.tr-hud-btns', {}, this.camBtn, this.skipBtn, this.pauseBtn));
    // the combo: a ring of segments that go out as the chain's window runs down, the multiplier inside (game/combo.js)
    this.comboSegs = Array.from({ length: RING_SEGMENTS }, (_, i) => el('span.tr-combo-seg', { style: `transform: rotate(${(i * 360 / RING_SEGMENTS).toFixed(1)}deg) translateY(-27px)` }));
    this.comboMult = el('span.tr-combo-x', { text: '' });
    this.comboLabel = el('span.tr-combo-l', { text: '' });
    // (the air and chain badges keep their places in the row and fade in and out, so nothing beside them jumps)
    this.comboEl = el('div.tr-combo.is-gone', { 'aria-hidden': 'true' }, el('div.tr-combo-ring', { 'aria-hidden': 'true' }, ...this.comboSegs, this.comboMult), this.comboLabel);
    this._combo = { count: -1, lit: -1, show: false, ending: false };
    this._airHold = new AirHold(); this._comboHold = new ComboHold();
    this.sub = el('div.tr-hud-sub', {}, this.groundPill, this.airPill, this.comboEl);
    this.tickerEl = el('div.tr-ticker', { 'aria-live': 'polite' });
    this.hudEl = el('div.tr-hud', {}, this.bar, this.sub, this.tickerEl);

    this.toastEl = el('div.tr-toast', { role: 'status' });

    // result card
    this.resHeadline = el('div.tr-res-headline');
    this.resSub = el('div.tr-res-sub');
    this.resTotal = el('div.tr-res-total');
    this.resPB = el('div.tr-res-pb', { text: 'Personal best!' });
    this.resCredits = el('div.tr-res-credits', { hidden: true });
    this.resLines = el('div.tr-res-lines');
    // the best moments first; every line, in order, one tap away
    this.resAll = el('div.tr-res-lines.tr-res-all', { hidden: true });
    this.resToggle = el('button.tr-btn.tr-btn-ghost.tr-res-toggle', { type: 'button', hidden: true, 'aria-expanded': 'false', onclick: () => this._toggleBreakdown() });
    // a picture of the throw for the share sheet (main.js draws and sends it: hud.onShare(data))
    this.resShare = el('button.tr-btn.tr-btn-ghost.tr-res-share', { type: 'button', hidden: true, onclick: () => this._share() }, 'Share picture');
    // the run's best moment, played again (main.js: hud.onBestBit; hud.setBestBit says whether there is one)
    this.resBestBit = el('button.tr-btn.tr-btn-ghost.tr-res-bestbit', { type: 'button', hidden: true, onclick: () => this._bestBit() }, '▶ Best bit');
    // Settings (1.25: how you aim and the ramp's steepness live there; two-player "Again!" goes straight to aiming, past
    // the garage and the spot picker, and two-player has no pause, so this card is the way there between rounds)
    this.resSettings = el('button.tr-btn.tr-btn-ghost.tr-menu-settings.tr-res-settings', { type: 'button', hidden: true, 'aria-label': 'Settings', title: 'Settings', onclick: () => { if (typeof this.onSettings === 'function') try { this.onSettings(); } catch (e) { console.error(e); } } }, '⚙');
    this.resTools = el('div.tr-res-tools', {}, this.resBestBit, this.resToggle, this.resShare, this.resSettings);
    this.resMedals = el('div.tr-res-medals');
    this.resFeats = el('div.tr-res-feats');
    this.resBest = el('div.tr-res-best');
    this.resBill = el('div.tr-res-bill');
    this.resVersus = el('div.tr-res-versus', { hidden: true });
    this.resBtns = el('div.tr-res-btns');
    this.resultEl = el('div.tr-result', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Run result' },
      el('div.tr-res-card.tr-panel', {},
        el('div.tr-res-top', {}, this.resHeadline, this.resSub, this.resVersus),
        el('div.tr-res-score', {}, this.resTotal, el('div.tr-res-pts', { text: 'points' }), this.resPB, this.resCredits),
        scrollBox(this.resScroll = el('div.tr-res-scroll', {}, this.resFeats, this.resBill, this.resMedals, this.resLines, this.resAll, this.resTools, this.resBest)),
        this.resBtns));
    this._setResultButtons(null);

    // while the best bit plays: the card fades away, a tag says it is a replay, and a button brings the card back
    this.replayLabel = el('div.tr-replay-label');
    this.replayEl = el('div.tr-replay', { hidden: true, role: 'status' },
      el('div.tr-replay-tag', {}, el('span.tr-replay-dot', { 'aria-hidden': 'true' }), 'Replay'), this.replayLabel,
      el('button.tr-btn.tr-btn-primary.tr-replay-back', { type: 'button', onclick: () => this._bestBitDone() }, 'Back to score'));
    // the hilltop camera's binocular zoom: the eyepiece over the picture, under every read-out
    this.binoEl = el('div.tr-binocular', { 'aria-hidden': 'true' });
    this._bino = false;
    this.root.append(this.binoEl, this.hudEl, this.toastEl, this.resultEl, this.replayEl);
    this.setCamera(this.cameras[this.camIndex].id);
  }

  _act(fn) {
    this.hideResult();
    try { fn(); } catch (e) { console.error(e); }
  }

  // ---------------- run HUD ----------------
  show() {
    this.hudEl.hidden = false;
    this.reset();
  }

  hide() {
    this.hudEl.hidden = true;
  }

  get visible() {
    return !this.hudEl.hidden;
  }

  /** The run is over (or handed on): the air and chain badges go now, not after their hold. */
  settle() {
    this._airHold.reset(); this._comboHold.reset();
    this.setCombo(null);
    this.airPill.classList.add('is-gone'); this.airPill.classList.remove('is-on'); this.airPill.setAttribute('aria-hidden', 'true');
    this.groundPill.classList.remove('is-dim');            // (it dims while the air badge is up)
    this._shown.airCls = '0';
  }

  reset() {
    this._shown = {};
    this._pending = null;
    this.settle();
    this.tickerEl.replaceChildren();
    this.update({ speed: 0, distance: 0, height: 0, airTime: 0, ground: '', score: 0 }, true);
  }

  /** stats: as above; dt: the game time this frame (s), which the air badge's timing goes by. */
  update(stats, force = false, dt = 0) {
    this._pending = stats;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._airHold.step(!!stats.airborne, stats.airTime || 0, dt);     // (every frame; the page is only touched every 100 ms)
    if (!force && now - this._lastFlush < 100) return;
    this._lastFlush = now;
    this._flush();
  }

  _set(key, node, text) {
    if (this._shown[key] === text) return;
    this._shown[key] = text;
    node.textContent = text;
  }

  _flush() {
    const s = this._pending;
    if (!s) return;
    const kmh = Math.max(0, (s.speed || 0) * 3.6);
    this._set('speed', this._speed, String(Math.round(kmh)));
    this._set('distance', this._distance, String(Math.round(s.distance || 0)));
    const h = Math.max(0, s.height || 0);
    this._set('height', this._height, h < 10 ? h.toFixed(1) : String(Math.round(h)));
    this._set('score', this.scoreV, String(Math.round(s.score || 0)));
    const g = groundLabel(s.ground);
    if (g) this._set('ground', this.groundPill, g);      // (no ground under it: the pill fades but keeps its place)
    const ah = this._airHold.out, air = ah.show;
    if (air) this._set('airOn', this.airPill, `Air ${ah.value.toFixed(1)} s`);
    const on = air ? '1' : '0';
    if (this._shown.airCls !== on) {
      this._shown.airCls = on;
      this.airPill.classList.toggle('is-gone', !air);
      this.airPill.setAttribute('aria-hidden', air ? 'false' : 'true');
      if (air) this.airPill.classList.add('is-on');        // (kept while it fades out, so it does not change colour)
      this.groundPill.classList.toggle('is-dim', air);
    }
    if (this._shown.gHidden !== !g) {
      this._shown.gHidden = !g;
      this.groundPill.classList.toggle('is-gone', !g);
    }
  }

  /**
   * The combo ring (v from game/combo.js comboView). Touches the page only when something it shows changes: the chain
   * grows (the multiplier punches in), a segment goes out, or the chain ends.
   */
  setCombo(raw, dt = 0) {
    const v = this._comboHold.step(raw, dt), c = this._combo, show = v.show;
    this._sincePunch = Math.min(1, (this._sincePunch ?? 1) + (Number.isFinite(dt) && dt > 0 ? dt : 0));
    if (show !== c.show) { c.show = show; this.comboEl.classList.toggle('is-gone', !show); this.comboEl.setAttribute('aria-hidden', show ? 'false' : 'true'); if (!show) { c.count = -1; c.lit = -1; } }
    if (v.ending !== c.ending) { c.ending = v.ending; this.comboEl.classList.toggle('is-ending', v.ending); }
    if (!show) return;
    if (v.count !== c.count) {
      c.count = v.count;
      this.comboMult.textContent = `x${(+v.mult.toFixed(2)).toString()}`;
      this.comboLabel.textContent = `${v.count} hit chain`;
      // (the ring pops when the chain grows, but at most about three times a second: a fence line adds hits faster)
      if (this._sincePunch >= 0.3) { this._sincePunch = 0; this.comboEl.classList.remove('is-punch'); void this.comboEl.offsetWidth; this.comboEl.classList.add('is-punch'); }
    }
    const lit = litSegments(v.frac);
    if (lit !== c.lit) {
      c.lit = lit;
      for (let i = 0; i < this.comboSegs.length; i++) this.comboSegs[i].classList.toggle('is-off', i >= lit);
    }
  }

  /** Ticker line. opts: { combo: 'Combo x1.5', big: bool } */
  hit(label, points = 0, opts = {}) {
    const pts = points ? el('span.tr-tick-pts', { class: points < 0 ? 'is-neg' : '', text: `${points > 0 ? '+' : '\u2212'}${Math.abs(Math.round(points))}` }) : null;
    const combo = opts.combo ? el('span.tr-tick-combo', { text: opts.combo }) : null;
    const node = el('div.tr-tick', { class: (opts.big || points >= 200) ? 'is-big' : '' }, el('span.tr-tick-t', { text: label }), pts, combo);
    this.tickerEl.prepend(node);
    while (this.tickerEl.children.length > 4) this.tickerEl.lastChild.remove();
    setTimeout(() => node.classList.add('is-out'), 2600);
    setTimeout(() => node.remove(), 3200);
    return node;
  }

  /** Accepts a scoring award object directly. */
  award(a) {
    if (a) this.hit(a.label, a.points, { combo: a.comboText });
  }

  ticker(label, points, opts) {
    return this.hit(label, points, opts);
  }

  toast(text, ms = 1600) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('is-on');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('is-on');
    clearTimeout(this._toastT);
    if (ms > 0) this._toastT = setTimeout(() => this.toastEl.classList.remove('is-on'), ms);
  }

  hideToast() {
    clearTimeout(this._toastT);
    this.toastEl.classList.remove('is-on');
  }

  _cycleCamera() {
    this.camIndex = (this.camIndex + 1) % this.cameras.length;
    const cam = this.cameras[this.camIndex];
    this.setCamera(cam.id);
    try { this.onCameraToggle(cam.id); } catch (e) { console.error(e); }
  }

  setCamera(id) {
    const i = this.cameras.findIndex((c) => c.id === id);
    if (i >= 0) this.camIndex = i;
    const cam = this.cameras[this.camIndex];
    this.camBtn.innerHTML = '';
    this.camBtn.append(
      el('span.tr-cam-ico', { html: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8h3l2-2h6l2 2h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>' }),
      el('span', { text: cam.label }));
    this.camBtn.setAttribute('aria-label', `Camera: ${cam.label}. Tap to change.`);
  }

  /** The binocular view on or off (the eyepiece fades; the camera button shows the binoculars while it is on). */
  setBinocular(on) {
    on = !!on;
    if (on === this._bino) return;
    this._bino = on;
    this.binoEl.classList.toggle('is-on', on);
    this.camBtn.classList.toggle('is-binocular', on);
  }

  /** Watching the other player's tyre (two players, taking turns): the same read-outs, no Skip. */
  setWatching(on) { this.hudEl.classList.toggle('is-watching', !!on); }

  /** Credits on the result card: earned this run, and what is in the wallet now. */
  setCredits(earned, total) {
    this.resCredits.hidden = false;
    this.resCredits.replaceChildren(
      el('span.tr-coin', { 'aria-hidden': 'true' }),
      el('b', { text: `+${earned}` }),
      el('span', { text: `${total} credits` }));
  }

  // ---------------- result card ----------------
  static loadBest() {
    const b = storeGet(BEST_KEY, null);
    return b && typeof b === 'object' ? { overall: b.overall || null, byCombo: b.byCombo || {}, byTyre: b.byTyre || {}, bill: b.bill || 0 } : { overall: null, byCombo: {}, byTyre: {}, bill: 0 };
  }

  showResult(result, ctx = {}) {
    const r = result || { total: 0, lines: [], medals: [], headline: '' };
    const total = Math.round(r.total || 0);
    const best = Hud.loadBest();
    const comboKey = `${ctx.tyreId || '?'}|${ctx.siteId || '?'}`;
    const prevCombo = best.byCombo[comboKey] || 0;
    const prevTyre = best.byTyre[ctx.tyreId || '?'] || 0;
    const prevOverall = best.overall ? best.overall.score : 0;
    // (ramps switched on: a throw just for fun, with no medals and no records, and nothing stored that would give one)
    const counts = !ctx.noMedals;
    const personalBest = counts && total > 0 && total > prevCombo;
    const medal = counts && ctx.siteId ? medalWon(bestAtSpot(best.byCombo, ctx.siteId), total, spotMedals(ctx.siteId)) : null;     // (before this throw is saved)
    const overallBest = counts && total > 0 && total > prevOverall;
    if (personalBest) best.byCombo[comboKey] = total;
    if (counts && total > prevTyre) best.byTyre[ctx.tyreId || '?'] = total;
    if (overallBest) best.overall = { score: total, tyreName: ctx.tyreName || '', siteName: ctx.siteName || '' };
    if (counts) storeSet(BEST_KEY, best);

    // two-player result: both scores side by side, and the buttons the caller wants
    const vs = ctx.versus || null;
    this.resVersus.hidden = !vs;
    this.resultEl.classList.toggle('is-versus', !!vs);
    if (vs) {
      const mine = total, theirs = Math.round(vs.total || 0);
      const col = (who, name, score, won) => el('div.tr-vs-col', { class: won ? 'is-win' : '' },
        el('span.tr-vs-who', { text: who }), el('span.tr-vs-score', { text: String(score) }), el('span.tr-vs-name', { text: name || '' }));
      this.resVersus.replaceChildren(
        col('You', ctx.tyreName, mine, mine > theirs),
        el('div.tr-vs-mid', { text: mine === theirs ? 'Dead heat' : mine > theirs ? 'You win!' : 'They win' }),
        col(vs.who || 'Them', vs.tyreName, theirs, theirs > mine));
    }
    this._setResultButtons(ctx.buttons || null, ctx.note || '');

    this.resHeadline.textContent = r.headline || 'Good as gold';
    // (two-player hides the score column and its stamp, so a medal won here goes under the headline instead)
    const dl = !vs && ctx.daily ? ctx.daily : null;      // (the daily challenge: today's best and the streak, under the headline)
    this.resSub.replaceChildren(...(vs && medal ? [el('span.tr-res-medal', {}, medalCoin(medal, true, { 'aria-hidden': 'true' }), `${medal.name} medal here`)]
      : dl ? [el('span.tr-res-daily', { text: `Daily · ${dl.label}` }), ' ', el('span', { text: dl.newBest && dl.tries > 1 ? `New best today: ${dl.best}` : `Best today: ${dl.best}` }),
        dl.streak > 1 ? el('span', { text: ` · ${dl.streak} days in a row` }) : null, !counts ? el('span', { text: ' · Ramps on: no medals' }) : null].filter(Boolean)
      : !counts ? [el('span.tr-res-ramps', { text: `${ctx.steepRamp ? 'Steep launch ramp' : 'Ramps on'}: just for fun, no medals or records` })] : []));
    // a new medal at this spot goes on the stamp too (a medal is always a personal best: it beats the spot's best)
    this.resPB.replaceChildren(...[
      el('span', { text: overallBest && prevOverall > 0 ? 'New all-time record!' : 'Personal best!' }),       // (the share picture says the same)
      medal ? el('span.tr-res-medal', {}, medalCoin(medal, true, { 'aria-hidden': 'true' }), `${medal.name} medal here`) : null,
    ].filter(Boolean));
    this.resPB.hidden = !personalBest;
    this.resPB.classList.remove('is-stamp', 'is-wait', 'is-on');      // (a card taken down mid-reveal left it see-through)
    this.resCredits.hidden = true;
    this.resultEl.classList.toggle('is-pb', personalBest);

    // the lines, each marked if it beat the best this phone has seen for it (see highlights.js); the rare feats
    const lines = r.lines || [];
    const bests = storeGet(LINE_BESTS_KEY, {});
    const records = counts ? lineRecords(lines, bests) : lines.map(() => false);
    if (counts) storeSet(LINE_BESTS_KEY, mergeBests(lines, bests));
    const feats = rareFeats(r);
    const lineEl = (l, rec, kept) => el('div.tr-res-line', { class: (l.points >= 300 ? 'is-big' : '') + (rec ? ' is-record' : '') + (rec && kept ? ' is-kept' : '') },
      rec ? el('span.tr-res-glow', { 'aria-hidden': 'true' }, el('span.tr-res-shine')) : null,
      el('span.tr-res-l', {}, el('span', { text: l.label }), rec ? el('span.tr-res-rec', { text: 'Record' }) : null),
      el('span.tr-res-val', { text: l.value || '' }),
      el('span.tr-res-p', { text: `${l.points >= 0 ? '+' : ''}${l.points}` }));
    // the card leads with the best moments (they get the reveal); the full breakdown, every line in order, is one tap
    // away, already shown (its records keep their tag and wash, without bursting again)
    const top = topMoments(lines, records);
    const topRecords = top.map((i) => !!records[i]);
    this.resLines.replaceChildren(...top.map((i) => lineEl(lines[i], records[i], false)));
    const folded = top.length < lines.length;
    this.resAll.replaceChildren(...(folded ? lines.map((l, i) => l && typeof l.label === 'string' ? lineEl(l, records[i], true) : null).filter(Boolean) : []));
    this._resSound = ctx.sound || null;
    this._resLineCount = lines.length;
    this._showBreakdown(false);
    this.resToggle.hidden = !folded;
    const stampText = overallBest && prevOverall > 0 ? 'New all-time record!' : 'Personal best!';
    this._shareInfo = shareData(r, ctx, top, records, { stamp: personalBest ? stampText : '', medal });
    this.resShare.hidden = typeof this.onShare !== 'function';
    this.resSettings.hidden = typeof this.onSettings !== 'function';
    this.resBestBit.hidden = true;                 // (main.js offers it, setBestBit, once it knows there is one)
    this.resShare.disabled = false;
    this.resShare.textContent = 'Share picture';
    this.resFeats.replaceChildren(...feats.map((f) => el(`div.tr-feat.is-${f.tier.id}`, { role: 'status' },
      artIcon(RARITY_ART[rarityFor(f.tier.id, f.pct)], '.tr-rarity'),
      el('div.tr-feat-tier', { text: `${f.tier.name} ${f.combo ? 'combo' : 'feat'}` }),
      el('div.tr-feat-name', {}, el('span.tr-sr', { text: f.name }), ...[...f.name].map((ch, j) => el('span.tr-feat-ch', { 'aria-hidden': 'true', text: ch === ' ' ? '\u00a0' : ch, style: scatter(j) }))),
      el('div.tr-feat-desc', { text: f.desc }))));
    this.resFeats.hidden = !feats.length;
    this.resMedals.replaceChildren(...(r.medals || []).map((m) => el('span.tr-medal', { title: m.desc || '' }, el('span.tr-medal-dot'), m.name || String(m))));
    this.resMedals.hidden = !(r.medals && r.medals.length);

    // the damage bill: what all that will cost somebody, and the dearest run there has been
    const bill = Math.round(r.bill || 0), prevBill = best.bill || 0;
    const dearestRun = counts && bill > 0 && bill > prevBill;
    if (dearestRun) { best.bill = bill; storeSet(BEST_KEY, best); }
    const money = (n) => '$' + Math.round(n).toLocaleString('en-NZ');
    this.resBill.hidden = !(bill > 0);
    if (bill > 0) {
      this.resBill.replaceChildren(...[
        el('div.tr-bill-row', {}, el('span', { text: 'Damage bill' }), el('b', { text: money(bill) })),
        r.dearest ? el('div.tr-bill-note', { text: `Dearest: ${r.dearest.name} (${money(r.dearest.cost)})` }) : null,
        el('div.tr-bill-note', { class: dearestRun ? 'is-new' : '', text: dearestRun ? (prevBill > 0 ? 'Your most expensive run yet!' : 'Somebody is going to have to pay for that') : `Most expensive run: ${money(billOnCard(prevBill, bill, counts))}` }),
      ].filter(Boolean));
    }

    const here = counts ? Math.max(prevCombo, total) : prevCombo;      // (ramps on: this throw is not a record anywhere)
    const ever = best.overall ? best.overall.score : counts ? total : 0;
    this.resBest.replaceChildren(
      el('div.tr-best', {}, el('span', { text: 'Best here' }), el('b', { text: String(here) })),
      el('div.tr-best', {}, el('span', { text: 'Best ever' }), el('b', { text: String(ever) })));

    this.hide();
    this.resultEl.hidden = false;
    this.resScroll.scrollTop = 0;
    if (this.resScroll._cue) requestAnimationFrame(() => this.resScroll._cue());
    this.resultEl.classList.remove('is-in');
    void this.resultEl.offsetWidth;
    this.resultEl.classList.add('is-in');
    const countMs = this._countUp(total);
    this._reveal(topRecords, feats, { calm: !!ctx.calm, sound: ctx.sound, pb: personalBest && !vs, pbAt: countMs });
    setTimeout(() => { try { const b = this.resultEl.querySelector('.tr-res-again'); if (b) b.focus({ preventScroll: true }); } catch (_) {} }, 50);
    return { personalBest, overallBest, best, medal: medal ? medal.id : null };
  }

  /** Result-card buttons: null = the single-player set, or [{ label, primary, onClick }] plus an optional note line. */
  /** Change the result card's buttons and the line above them while it is up (two-player: "waiting for the other phone"). */
  setResultButtons(list, note = '') { this._setResultButtons(list, note); }

  /** Offer the best bit on the result card: label, the moment's line ('' = there is none, and no button). */
  setBestBit(label) {
    const on = typeof label === 'string' && label !== '' && typeof this.onBestBit === 'function';
    this.resBestBit.hidden = !on;
    if (on) this.resBestBit.setAttribute('aria-label', `Watch the best bit again: ${label.slice(0, 60)}`);
  }

  /** The best bit is playing (on) or over: the card steps aside for it and comes back after. */
  replayMode(on, label = '') {
    this._replaying = !!on;
    this.resultEl.classList.toggle('is-replay', !!on);
    this.resultEl.setAttribute('aria-hidden', on ? 'true' : 'false');
    this.replayEl.hidden = !on;
    this.replayLabel.textContent = on ? String(label || '').slice(0, 60) : '';
  }

  _bestBit() {
    if (this._replaying || typeof this.onBestBit !== 'function') return;
    try { this.onBestBit(); } catch (e) { console.error(e); }
  }

  _bestBitDone() {
    if (this._resSound) try { this._resSound('pop'); } catch (e) { console.error(e); }      // (rule 15)
    if (typeof this.onBestBitDone === 'function') try { this.onBestBitDone(); } catch (e) { console.error(e); }
    else this.replayMode(false);
  }

  _setResultButtons(list, note = '') {
    const kids = [];
    if (!list) {
      kids.push(
        el('button.tr-btn.tr-btn-primary.tr-res-again', { type: 'button', onclick: () => this._act(this.onReplay) }, 'Again!'),
        el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this._act(this.onChangeTyre) }, 'Change tyre'),
        el('button.tr-btn.tr-btn-ghost', { type: 'button', onclick: () => this._act(this.onChangeSite) }, 'Change spot'));
    } else {
      if (note) kids.push(el('div.tr-res-note', { text: note }));
      list.forEach((b, i) => kids.push(el(`button.tr-btn.${b.primary ? 'tr-btn-primary.tr-res-again' : 'tr-btn-ghost'}${b.full || b.primary || list.length === 1 ? '.tr-res-full' : ''}`,
        { type: 'button', onclick: () => { if (b.keep) { try { b.onClick(); } catch (e) { console.error(e); } } else this._act(b.onClick); } }, b.label)));      // (keep: the card stays up; the caller takes it down)
    }
    this._customButtons = !!list;
    this.resBtns.replaceChildren(...kids);
  }

  /**
   * Bring the card's contents in, in the order and at the times highlights.js revealPlan gives, each with its sound.
   * Only transform and opacity move (rule 21); what is waiting is see-through, so nothing shifts when it arrives.
   */
  _reveal(records, feats, o) {
    this._stopReveal();
    const card = this.resultEl, lines = [...this.resLines.children], banners = [...this.resFeats.children];
    card.classList.toggle('is-calm', !!o.calm);
    const plan = revealPlan(lines.length, records, feats, o);
    const play = (name) => { if (o.sound) try { o.sound(name); } catch (e) { console.error(e); } };
    for (const n of lines) n.classList.add('is-wait');
    for (const n of banners) n.classList.add('is-wait');
    if (o.pb) this.resPB.classList.add('is-wait');
    const show = (n) => { n.classList.remove('is-wait'); n.classList.add('is-on'); };
    const pace = new RevealPacer(plan), t0 = performance.now();
    const doStep = (step, loud) => {
      if (step.what === 'lines') { for (const n of lines) show(n); for (const n of banners) show(n); if (o.pb) show(this.resPB); }
      else if (step.what === 'line') show(lines[step.index]);
      else if (step.what === 'record') { const n = lines[step.index]; n.classList.add('is-burst'); burst(n.querySelector('.tr-res-rec'), 10); }
      else if (step.what === 'feat') { const n = banners[step.index]; show(n); burst(n, 18); }
      else if (step.what === 'pb') { show(this.resPB); this.resPB.classList.add('is-stamp'); burst(this.resPB, 12); }
      if (loud) play(step.sound);
    };
    const tick = () => {
      if (this.resultEl.hidden) return;
      const wait = pace.run(performance.now() - t0, doStep);
      if (wait >= 0) this._revealTimers.push(setTimeout(tick, Math.max(1, wait)));
    };
    this._revealTimers.push(setTimeout(tick, plan.length ? plan[0].at : 0));
    // (calm: the banners and the personal best come with the lines; lines past the ones that animate just appear)
    if (lines.length > 40) for (const n of lines.slice(40)) this._revealTimers.push(setTimeout(() => show(n), 250));
  }

  _stopReveal() {
    for (const t of this._revealTimers || []) clearTimeout(t);
    this._revealTimers = [];
  }

  /** Best moments, or every line: the button says what a tap will show. */
  _showBreakdown(all) {
    this._breakdown = !!all;
    this.resLines.hidden = this._breakdown;
    this.resAll.hidden = !this._breakdown;
    this.resToggle.setAttribute('aria-expanded', String(this._breakdown));
    this.resToggle.textContent = this._breakdown ? `Best ${this.resLines.children.length} only` : `All ${this._resLineCount || 0} lines`;
  }

  _share() {
    if (typeof this.onShare !== 'function' || !this._shareInfo || this.resShare.disabled) return;
    if (this._resSound) try { this._resSound('pop'); } catch (e) { console.error(e); }      // (rule 15; the share sheet follows)
    this.resShare.disabled = true;                                                         // (one picture per tap)
    const btn = this.resShare;
    Promise.resolve().then(() => this.onShare(this._shareInfo)).catch((e) => { console.error(e); return 'none'; })
      .then((how) => {
        // the share sheet answers for itself; a download or a failure is said on the button, then it is back
        const say = how === 'download' ? 'Picture saved' : how === 'none' ? 'Could not share' : '';
        if (say) btn.textContent = say;
        setTimeout(() => { btn.disabled = false; btn.textContent = 'Share picture'; }, say ? 1800 : 800);
      });
  }

  _toggleBreakdown() {
    this._showBreakdown(!this._breakdown);
    if (this._resSound) try { this._resSound('pop'); } catch (e) { console.error(e); }      // (rule 15: a tap is answered)
    if (this._breakdown) for (const n of this.resLines.children) { n.classList.remove('is-wait'); n.classList.add('is-on'); }   // (tapped mid-reveal: nothing left waiting)
    if (this.resScroll._cue) requestAnimationFrame(() => this.resScroll._cue());
  }

  /** Count the total up; returns how long that takes (ms). */
  _countUp(total) {
    cancelAnimationFrame(this._countRaf);
    const t0 = performance.now();
    const dur = Math.min(1200, 300 + total / 4);
    const step = (now) => {
      const f = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - f, 3);
      this.resTotal.textContent = String(Math.round(total * e));
      if (f < 1) this._countRaf = requestAnimationFrame(step);
    };
    this.resTotal.textContent = '0';
    this._countRaf = requestAnimationFrame(step);
    return dur;
  }

  hideResult() {
    if (this._replaying) this.replayMode(false);
    cancelAnimationFrame(this._countRaf);
    this._stopReveal();
    this.resultEl.hidden = true;
    this.resultEl.classList.remove('is-in');
  }

  get resultVisible() {
    return !this.resultEl.hidden;
  }

  /** Android back: result card -> change tyre (garage); during a run -> skip. Returns true if handled. */
  handleBack() {
    if (this._replaying) { this._bestBitDone(); return true; }
    if (this.resultVisible) { if (this._customButtons) return false; this._act(this.onChangeTyre); return true; }
    if (this.visible) { try { this.onSkip(); } catch (e) { console.error(e); } return true; }
    return false;
  }

  destroy() {
    this.hudEl.remove();
    this.toastEl.remove();
    this.resultEl.remove();
  }
}

/** Where a feat's letter flies in from: spread out around it, the same every time (no randomness on the card). */
function scatter(j) {
  const a = j * 2.399963, d = 60 + (j * 37) % 70;           // (the golden angle: neighbours go different ways)
  return `--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d * 0.7)}px;--r:${((j * 53) % 90) - 45}deg;--d:${j * 22}ms`;
}

/**
 * Bits that fly out of n and fade: the "explosion" on a record, a rare feat and a personal best. Made once per burst
 * (a few a run), not per frame; each goes when its animation ends.
 */
function burst(n, count) {
  if (!n) return;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.3, d = 34 + (i * 29) % 40;
    const s = el('span.tr-shard', { 'aria-hidden': 'true', style: `--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d)}px;--r:${(i * 67) % 360}deg` });
    s.addEventListener('animationend', () => s.remove(), { once: true });
    setTimeout(() => s.remove(), 1200);
    n.appendChild(s);
  }
}

export default Hud;
