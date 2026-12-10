// Tyre Roll: Awhitu — throw input (pass 2): grip presets, orientation pad, loft + spin sliders, aim, and the fling.
//
// const flick = new FlickInput(element, { onAim, onPose, onThrow, onFlick, onModeChange, target, maxAim, limits, spec })
//   element   container to overlay (usually div#ui); a full-size layer div.tr-flick is appended to it.
//   onAim(aimYaw)          while dragging the background sideways (or arrow keys)
//   onPose(params)         whenever any parameter changes, throttled to animation frames, and once on enable()
//   onThrow(params)        once per enable(), at release (or "Send it!" / Enter)
//   onFlick                legacy alias of onThrow
//
// params (ARCHITECTURE.md, pass 2):
//   { power 0..1, aimYaw rad (+ = left, THREE yaw), loft rad (0..limits.maxLoft), tilt rad (-PI/2..PI/2, + = top tilted right),
//     yawOffset rad (-PI/2..PI/2, 0 = wheel plane along the throw), spin -1..1 (+ = topspin), style ('roll'|'lob'|'frisbee'|'tumble'|'custom'),
//     preset (preset id), held (null | { fx, fy, pull })  — onPose only; on onThrow also manual, swipeSpeed, windup, lean (legacy) }
//
// held: while the finger is down on the tyre, { fx, fy } is the finger in layer fractions (same space as setTarget), clamped to
//       a box around the target so the tyre can't leave its spot, and pull 0..1 is how far it has been dragged back (wind-up).
//
// Aim, two ways (aimMode): 'free' (the default again since 1.25, as in 1.20): drag the upper background sideways = aim.
// 'spot' (chosen in Settings): touch or drag the hill above to put a marker where you want the tyre to go;
// onTarget(fx, fy, done) is told where the finger is (layer fractions) and the game works out the aim (the power stays
// the player's, 1.24). The launch ramp's steepness is chosen in Settings too; the aim screen only notes it when it is
// not Normal (setRamp).
// Gesture (free aim): drag the upper background sideways = aim. Touch the tyre (or the lower part of the screen), optionally pull back,
// and fling upward = throw. Release speed over the last ~120 ms -> power, release direction -> small aim nudge.

import { el, storeGet, storeSet, clamp, artIcon } from './dom.js';
import { GRIP_ART, COACH_ART } from './art.js';
import { VSlider, OrientationPad, loftGlyph, spinGlyph, powerGlyph } from './controls.js';
import { LEARN_THROWS, aimStage, unlocksNow } from '../game/learning.js';
import { RAMP_LEVELS, RAMP_NORMAL } from '../world/ramps.js';

const DEG = Math.PI / 180;
const WINDOW_MS = 120;
const MODE_KEY = 'tyreroll.flickMode';
const AIM_KEY = 'tyreroll.aim';               // 'free' (drag the path round) or 'spot' (pick a spot, chosen in Settings). A new
                                               // key in 1.25: 1.23-1.24 started everyone on 'spot' and the player asked for 1.20's aim back
const PARAMS_KEY = 'tyreroll.throw.v1';
const THROWN_KEY = 'tyreroll.thrownOnce';      // (older builds: '1' after the first throw)
const THROWS_KEY = 'tyreroll.throws';          // how many throws so far: the how-to hints show for the first HINT_THROWS
const LEARN_KEY = 'tyreroll.learn';           // '1': this player's count started in a build with the first-run screen
const HINT_THROWS = 2;

let throwsOverride = null;                     // ?throws=N (checks): the count for this page only, never saved

/** How many throws this player has made. A player from a build older than the count, or one whose count was started
 *  by a build without the first-run screen (1.10-1.15 saved it too), has thrown before: they count as past the
 *  first-run screen and the how-to hints. */
export function throwCount() {
  if (throwsOverride != null) return throwsOverride;
  try {
    const n = Number(localStorage.getItem(THROWS_KEY));
    if (Number.isFinite(n) && n > 0) return localStorage.getItem(LEARN_KEY) === '1' ? n : Math.max(n, HINT_THROWS, LEARN_THROWS);
    return localStorage.getItem(THROWN_KEY) === '1' ? Math.max(HINT_THROWS, LEARN_THROWS) : 0;
  } catch (_) { return 0; }
}

/** Set (n >= 0) or clear (null) the page-only count. */
export function overrideThrows(n) {
  throwsOverride = typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function countThrow() {
  if (throwsOverride != null) { throwsOverride++; return throwsOverride; }
  const was = throwCount(), n = was + 1;
  try {
    if (was === 0) localStorage.setItem(LEARN_KEY, '1');      // (a new player: their count starts here)
    localStorage.setItem(THROWS_KEY, String(n)); localStorage.setItem(THROWN_KEY, '1');
  } catch (_) {}
  return n;
}

/** Grip presets. `lift` presets need limits.canLift; `heavy` presets are offered only when it can't be lifted. */
export const PRESETS = [
  { id: 'roll', label: 'Bowl it', style: 'roll', lift: true, tilt: 0, yawOffset: 0, loft: 3 * DEG, spin: 0.8, blurb: 'Upright, along the ground, topspin. The classic.' },
  { id: 'lob', label: 'Lob', style: 'lob', lift: true, tilt: 0, yawOffset: 0, loft: 37 * DEG, spin: -0.25, blurb: 'Upright and high, a touch of backspin.' },
  { id: 'frisbee', label: 'Frisbee', style: 'frisbee', lift: true, tilt: 90 * DEG, yawOffset: 0, loft: 12 * DEG, spin: 0.7, blurb: 'Flat like a discus, spinning.' },
  { id: 'tumble', label: 'Tumble', style: 'tumble', lift: true, tilt: 0, yawOffset: 90 * DEG, loft: 22 * DEG, spin: 0.6, blurb: 'Broadside, end over end.' },
  { id: 'wobbler', label: 'Wobbler', style: 'roll', lift: true, tilt: 25 * DEG, yawOffset: 0, loft: 3 * DEG, spin: 0.8, blurb: 'Leaning 25°, so it carves.' },
  { id: 'shove', label: 'Shove it', style: 'roll', heavy: true, tilt: 0, yawOffset: 0, loft: 0, spin: 0.4, blurb: 'Lean in and push.' },
  { id: 'tip', label: 'Tip and shove', style: 'roll', heavy: true, tilt: 15 * DEG, yawOffset: 0, loft: 0, spin: 0.2, blurb: 'Tip it off the stand and give it a shove.' },
];

const DEFAULT_LIMITS = { maxSpeed: 8, maxLoft: 0.8, releaseHeight: 1, canLift: true, maxSpin: 20, note: '' };
const HEAVY_TILT = 30 * DEG;
const HEAVY_YAW = 45 * DEG;

function storageGetSession(key) {
  try { const v = sessionStorage.getItem(key); return v == null ? null : JSON.parse(v); } catch (_) { return null; }
}
function storageSetSession(key, v) {
  try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (_) {}
}

export class FlickInput {
  constructor(element, {
    onAim = () => {}, onPose = () => {}, onThrow = null, onFlick = null, onModeChange = null, onUnlock = null,
    onTarget = () => {}, onAimMode = null,
    target = null, maxAim = 35 * DEG, limits = null, spec = null,
  } = {}) {
    this.host = element || document.body;
    this.onAim = onAim;
    this.onPose = onPose;
    this.onThrow = onThrow || onFlick || (() => {});
    this.onFlick = onFlick;
    this.onModeChange = onModeChange;
    this.rampLevel = RAMP_NORMAL; this.rampLocked = false;
    this.onUnlock = onUnlock;            // the full controls have just appeared (after the first few throws)
    this._unlockDue = false;
    this.maxAim = maxAim;
    this.enabled = false;
    this.mode = storeGet(MODE_KEY, 'swipe') === 'manual' ? 'manual' : 'swipe';
    this.aimMode = storeGet(AIM_KEY, 'free') === 'spot' ? 'spot' : 'free';
    this.onTarget = onTarget; this.onAimMode = onAimMode;
    this.target = target || { x: 0.5, y: 0.8, r: 0 };
    this.gesture = null;
    this.held = null;
    this._livePower = 0;
    this._thrown = false;
    this._poseRaf = 0;
    this._saved = storageGetSession(PARAMS_KEY) || storeGet(PARAMS_KEY, {}) || {};
    this.params = { power: 0.6, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0, style: 'roll', preset: 'roll' };
    this.custom = false;
    this.limits = { ...DEFAULT_LIMITS };
    this._build();
    this.setLimits(limits || DEFAULT_LIMITS, spec);
    this.disable();
  }

  // ======================= DOM =======================
  _build() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'tr-flick-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `
      <defs><linearGradient id="trAimGrad" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stop-color="#ffd23f" stop-opacity="0.9"/><stop offset="1" stop-color="#ff8a00" stop-opacity="0.1"/>
      </linearGradient></defs>
      <g class="tr-aim"><path class="tr-aim-shaft" d=""/><g class="tr-aim-chevrons"></g></g>
      <path class="tr-trail" d=""/>
      <g class="tr-ring"><circle class="tr-ring-bg"/><circle class="tr-ring-power"/></g>`;
    this.svg = svg;
    this.shaft = svg.querySelector('.tr-aim-shaft');
    this.chevrons = svg.querySelector('.tr-aim-chevrons');
    this.trail = svg.querySelector('.tr-trail');
    this.ringBg = svg.querySelector('.tr-ring-bg');
    this.ringPower = svg.querySelector('.tr-ring-power');

    // top: one small aim readout, and two how-to hints that go away after the first couple of throws
    this.aimLabel = el('div.tr-flick-aim', { text: 'Aim: straight' });
    this.hint = el('div.tr-flick-hint', {},
      el('span.tr-flick-hint-a', { text: 'Drag sideways: aim the yellow path' }),
      el('span.tr-flick-hint-b', { text: 'Flick up: throw' }));
    // the launch ramp's steepness, when it is not Normal (chosen in Settings): its name, a wedge (not colour alone) and why no medal
    this.rampGlyph = document.createElementNS(NS, 'svg');
    this.rampGlyph.setAttribute('class', 'tr-ramp-glyph'); this.rampGlyph.setAttribute('viewBox', '0 0 28 18'); this.rampGlyph.setAttribute('aria-hidden', 'true');
    this.rampGlyph.innerHTML = '<path d=""/>';
    this.rampText = el('span.tr-ramp-v');
    this.rampRow = el('div.tr-ramp', { hidden: true }, this.rampGlyph, this.rampText);
    this.top = el('div.tr-throw-top', {}, this.aimLabel, this.rampRow, this.hint);
    this.powerLabel = el('div.tr-flick-power');

    this.modeBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-flick-mode.tr-ctl', { type: 'button', onclick: () => this.setMode(this.mode === 'swipe' ? 'manual' : 'swipe') });

    // controls
    this.loftSlider = new VSlider({
      label: 'Loft', min: 0, max: 60 * DEG, step: 1 * DEG, value: 0, className: 'tr-vs-loft',
      format: (v) => `${Math.round(v / DEG)}°`, glyph: loftGlyph,
      onInput: (v) => this._tune({ loft: v }),
    });
    this.spinSlider = new VSlider({
      label: 'Spin', min: -1, max: 1, step: 0.05, value: 0, top: 'top', bottom: 'back', className: 'tr-vs-spin',
      format: (v) => (Math.abs(v) < 0.1 ? 'none' : `${Math.round(Math.abs(v) * 100)}%`), glyph: spinGlyph,
      onInput: (v) => this._tune({ spin: v }),
    });
    this.powerSlider = new VSlider({
      label: 'Power', min: 0, max: 1, step: 0.01, value: 0.6, top: 'hard', bottom: 'soft', className: 'tr-vs-power',
      format: (v) => `${Math.round(v * 100)}%`, glyph: powerGlyph,
      onInput: (v) => { this.params.power = v; this._draw(); this._schedulePose(); this._saveParams(); },
    });
    this.pad = new OrientationPad({
      onInput: ({ tilt, yawOffset }) => this._tune({ tilt, yawOffset }),
      onReset: () => this.applyPreset(this.params.preset),
    });
    this.sendBtn = el('button.tr-btn.tr-btn-primary.tr-send.tr-ctl', { type: 'button', onclick: () => this._manualSend() }, 'Send it!');
    this.left = el('div.tr-throw-left', {}, this.loftSlider.el);
    this.right = el('div.tr-throw-right', {},
      el('div.tr-throw-sliders', {}, this.spinSlider.el, this.powerSlider.el),
      el('div.tr-throw-padcol', {}, this.pad.el, this.sendBtn));
    this.presetRow = el('div.tr-throw-presets.tr-chips.tr-ctl', { role: 'radiogroup', 'aria-label': 'How you hold it' });

    // the first throws: three picture cards (aim the path, or pick a spot, then flick up); the next step is lit
    const coach = (key, step, text) => el(`div.tr-coach-card.is-${key}`, {},
      el('img', { src: COACH_ART[key], alt: '', draggable: 'false' }), el('span.tr-coach-step', { text: step }), el('span.tr-coach-text', { text }));
    this.coach = el('div.tr-coach', { 'aria-hidden': 'true' },
      coach('skyAim', 'Step 1', 'Drag sideways to aim'), coach('spotTarget', 'Or', 'Touch the hill: pick a spot'), coach('flick', 'Then', 'Flick up to throw'));
    this.top.append(this.coach);
    this.layer = el('div.tr-flick.tr-throw', {}, svg, this.top, this.powerLabel, this.modeBtn, this.left, this.right, this.presetRow);
    this.host.appendChild(this.layer);

    this._down = (e) => this._onDown(e);
    this._move = (e) => this._onMove(e);
    this._up = (e) => this._onUp(e);
    this._cancel = (e) => this._onCancel(e);
    this._key = (e) => this._onKey(e);
    this.layer.addEventListener('pointerdown', this._down);
    this.layer.addEventListener('pointermove', this._move);
    this.layer.addEventListener('pointerup', this._up);
    this.layer.addEventListener('pointercancel', this._cancel);
    const stop = (e) => {
      if (!this.enabled || !e.cancelable) return;
      // never block taps on controls (it would swallow their click events); touch-action handles scrolling
      if (e.target.closest && e.target.closest('.tr-ctl, button')) return;
      e.preventDefault();
    };
    this.layer.addEventListener('touchstart', stop, { passive: false });
    this.layer.addEventListener('touchmove', stop, { passive: false });
    this.layer.addEventListener('contextmenu', (e) => e.preventDefault());
    this.layer.addEventListener('gesturestart', stop);
    this._onResize = () => this._draw();
    window.addEventListener('resize', this._onResize);
    this.setMode(this.mode, true);
    this.setAimMode(this.aimMode, true, false);
  }

  // ======================= public API =======================
  enable() {
    this.enabled = true;
    this.layer.classList.remove('is-waiting');
    this._thrown = false;
    this.held = null;
    this.layer.hidden = false;
    this.layer.classList.add('is-on');
    this.layer.classList.remove('is-launched');
    this._livePower = 0;
    this.powerLabel.textContent = '';
    const throws = throwCount();
    const learnt = throws >= HINT_THROWS;
    // the first few throws: aim and flick only (loft, spin, the holds and the button way of throwing come later)
    this.learning = aimStage(throws) === 'first';
    this.layer.classList.toggle('is-learning', this.learning);
    if (this.learning && this.mode === 'manual') this.setMode('swipe', true, false);
    this.hint.classList.toggle('is-faded', learnt);
    this.coach.hidden = !this.learning;
    this.coach.classList.remove('is-faded');
    this._coachStep(this.aimMode === 'spot' ? 'spotTarget' : 'skyAim');
    const fresh = this._unlockDue && !this.learning;
    this._unlockDue = false;
    this.layer.classList.toggle('is-new', fresh);
    if (fresh) {
      this._note('New: loft, spin and ways to hold it', 4000);
      if (this.onUnlock) try { this.onUnlock(); } catch (e) { console.error(e); }
    }
    this.hint.classList.toggle('is-retired', learnt);       // from then on only a nudge ("Flick up, harder!") shows here
    window.addEventListener('keydown', this._key);
    this._renderAll();
    requestAnimationFrame(() => this._draw());
    this._emitPose(); // initial pose, synchronously
  }

  /** The throw is locked in and waiting a moment (aiming at a spot whose answer is not in yet): still shown, with its
   *  messages, but nothing on it can be touched. enable() or disable() ends it. */
  wait() {
    this.enabled = false;
    this.gesture = null;
    this.held = null;
    this.layer.classList.add('is-waiting');
    this.layer.classList.remove('is-flicking', 'is-aiming');
    window.removeEventListener('keydown', this._key);
  }

  disable() {
    this.layer.classList.remove('is-waiting');
    this.enabled = false;
    this.gesture = null;
    this.held = null;
    this.layer.hidden = true;
    this.layer.classList.remove('is-on', 'is-flicking', 'is-aiming');
    window.removeEventListener('keydown', this._key);
    cancelAnimationFrame(this._poseRaf);
    this._poseRaf = 0;
  }

  /**
   * limits from throwLimits(spec): { maxSpeed, maxLoft, releaseHeight, canLift, maxSpin, note }.
   * When the wheel changes (spec differs) the grip resets to the remembered preset's defaults for this weight class.
   */
  setLimits(limits, spec = null) {
    const L = { ...DEFAULT_LIMITS, ...(limits || {}) };
    L.maxLoft = Math.max(0, Number(L.maxLoft) || 0);
    if (!L.canLift) L.maxLoft = Math.min(L.maxLoft, 0);
    this.limits = L;
    this.spec = spec || this.spec || null;
    const key = spec ? [spec.tyreId, spec.rimId, spec.sizeIndex, spec.mass, spec.name].join('|') : `L${L.maxSpeed}|${L.maxLoft}|${L.canLift}`;
    const cls = L.canLift ? 'light' : 'heavy';
    this.loftSlider.setRange(0, L.maxLoft > 0 ? L.maxLoft : 1 * DEG);
    this.loftSlider.setDisabled(L.maxLoft <= 0);
    this.pad.setRanges(L.canLift ? Math.PI / 2 : HEAVY_TILT, L.canLift ? Math.PI / 2 : HEAVY_YAW);
    if (key !== this._wheelKey || cls !== this._cls) {
      this._wheelKey = key;
      this._cls = cls;
      const saved = this._saved[cls] || {};
      const pid = this._presetAvailable(saved.preset) ? saved.preset : this._available()[0].id;
      if (typeof saved.power === 'number') this.params.power = clamp(saved.power, 0, 1);
      this.applyPreset(pid, { silent: true });
      if (saved.custom && saved.wheelKey === key && saved.preset === pid) {
        // same wheel as last time this session/device: restore the player's own tweaks
        this._tune({ tilt: saved.tilt, yawOffset: saved.yawOffset, loft: saved.loft, spin: saved.spin });
      }
    } else {
      this._clampParams();
    }
    this._renderAll();
    this._schedulePose();
  }

  /** Apply a grip preset by id (tapping the active chip also resets it). */
  applyPreset(id, { silent = false } = {}) {
    const p = PRESETS.find((x) => x.id === id && this._presetAvailable(x.id)) || this._available()[0];
    Object.assign(this.params, { tilt: p.tilt, yawOffset: p.yawOffset, loft: p.loft, spin: p.spin, style: p.style, preset: p.id });
    this.custom = false;
    this._clampParams();
    this._saveParams();
    this._renderAll();
    if (!silent) this._schedulePose();
  }

  getParams() {
    return this._payload();
  }

  setParams(partial = {}) {
    Object.assign(this.params, partial);
    this._clampParams();
    this._renderAll();
    this._schedulePose();
  }

  /** Where the tyre is on screen, as layer fractions; r (optional) = its on-screen radius as a fraction of layer height. */
  setTarget(fx, fy, r = null) {
    this.target = { x: clamp(fx, 0.05, 0.95), y: clamp(fy, 0.2, 0.97), r: r == null ? this.target.r || 0 : r };
    this._draw();
  }

  setAimLabel() {
    const deg = Math.round(-this.params.aimYaw / DEG); // + = right on screen
    const text = deg === 0 ? 'Aim: straight' : `Aim: ${Math.abs(deg)}° ${deg > 0 ? 'right' : 'left'}`;
    const heavy = !!(this.limits && this.limits.canLift === false);
    if (this._aimShown === text + heavy) return;
    this._aimShown = text + heavy;
    this.aimLabel.replaceChildren(text, heavy ? el('small', { text: 'too heavy to lift' }) : '');
  }

  setAim(yaw, emit = false) {
    this.params.aimYaw = clamp(yaw, -this.maxAim, this.maxAim);
    this.setAimLabel();
    this._draw();
    this._schedulePose();
    if (emit) try { this.onAim(this.params.aimYaw); } catch (e) { console.error(e); }
  }

  /** Note the launch ramp's steepness (0..4, world/ramps.js RAMP_LEVELS) on the aim screen, only when it is not Normal;
   *  locked: the daily, where it is always Normal. Chosen in Settings (1.25; on the aim screen in 1.23-1.24). */
  setRamp(level, locked = false) {
    const n = RAMP_LEVELS.length;
    this.rampLevel = Math.max(0, Math.min(n - 1, level | 0));
    this.rampLocked = !!locked;
    const L = RAMP_LEVELS[this.rampLevel];
    const off = !locked && this.rampLevel !== RAMP_NORMAL;
    this.rampRow.hidden = !off;
    this.rampText.textContent = !off ? '' : this.rampLevel > RAMP_NORMAL ? `${L.name} ramp: for fun, no medals` : `${L.name} ramp`;
    this.rampRow.classList.toggle('is-steep', this.rampLevel > RAMP_NORMAL);
    const h = 3 + this.rampLevel * 3.2;      // the wedge: higher for steeper
    this.rampGlyph.firstChild.setAttribute('d', `M2 16 L26 16 L26 ${16 - h} Z`);
  }

  getAim() {
    return this.params.aimYaw;
  }

  get aimYaw() {
    return this.params.aimYaw;
  }

  setMode(mode, silent = false, save = true) {
    this.mode = mode === 'manual' ? 'manual' : 'swipe';
    if (save) storeSet(MODE_KEY, this.mode);
    this.layer.classList.toggle('is-manual', this.mode === 'manual');
    this.powerSlider.el.hidden = this.mode !== 'manual';                  // (shown when aiming at a spot too: the power is the player's)
    this.sendBtn.hidden = this.mode !== 'manual';
    this.modeBtn.textContent = this.mode === 'manual' ? '⇄ Button' : '⇄ Swipe';     // shows how you throw now; tap to swap
    this.modeBtn.setAttribute('aria-label', this.mode === 'manual' ? 'Switch to swipe throwing' : 'Switch to power slider and Send it button');
    this._renderHint();
    this._draw();
    if (!silent && this.onModeChange) try { this.onModeChange(this.mode); } catch (e) { console.error(e); }
  }

  /** 'free': drag the path round yourself; 'spot': pick a spot on the hill and the game aims for it (the power is still the player's). */
  setAimMode(mode, silent = false, save = true) {
    this.aimMode = mode === 'spot' ? 'spot' : 'free';
    if (save) storeSet(AIM_KEY, this.aimMode);
    const spot = this.aimMode === 'spot';
    this.layer.classList.toggle('is-spot', spot);
    this.powerSlider.el.hidden = this.mode !== 'manual';                  // (1.24: the power is the player's, spot or not)
    const a = this.hint.querySelector('.tr-flick-hint-a');
    if (a) a.textContent = spot ? 'Touch the hill: pick a spot to hit' : 'Drag sideways: aim the yellow path';
    if (this.coach) this._coachStep(spot ? 'spotTarget' : 'skyAim');
    this._draw();
    if (!silent && this.onAimMode) try { this.onAimMode(this.aimMode); } catch (e) { console.error(e); }
  }

  destroy() {
    this.disable();
    window.removeEventListener('resize', this._onResize);
    this.layer.remove();
  }

  // ======================= params =======================
  _available() {
    return PRESETS.filter((p) => this._presetAvailable(p.id));
  }

  _presetAvailable(id) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return false;
    return this.limits.canLift ? !p.heavy : !p.lift;
  }

  _clampParams() {
    const P = this.params, L = this.limits;
    const tMax = L.canLift ? Math.PI / 2 : HEAVY_TILT;
    const wMax = L.canLift ? Math.PI / 2 : HEAVY_YAW;
    P.tilt = clamp(P.tilt, -tMax, tMax);
    P.yawOffset = clamp(P.yawOffset, -wMax, wMax);
    P.loft = clamp(P.loft, 0, L.maxLoft);
    P.spin = clamp(P.spin, -1, 1);
    P.power = clamp(P.power, 0, 1);
    P.aimYaw = clamp(P.aimYaw, -this.maxAim, this.maxAim);
  }

  _tune(partial) {
    Object.assign(this.params, partial);
    this._clampParams();
    const pre = PRESETS.find((x) => x.id === this.params.preset);
    const near = (a, b) => Math.abs(a - b) < 0.5 * DEG;
    this.custom = !(pre && near(this.params.tilt, pre.tilt) && near(this.params.yawOffset, pre.yawOffset) &&
      near(this.params.loft, Math.min(pre.loft, this.limits.maxLoft)) && Math.abs(this.params.spin - pre.spin) < 0.03);
    this.params.style = this.custom ? 'custom' : pre ? pre.style : 'custom';
    this._saveParams();
    this._renderAll();
    this._schedulePose();
  }

  _saveParams() {
    const { preset, tilt, yawOffset, loft, spin, power } = this.params;
    this._saved[this._cls || 'light'] = { preset, tilt, yawOffset, loft, spin, power, custom: this.custom, wheelKey: this._wheelKey };
    storageSetSession(PARAMS_KEY, this._saved);
    storeSet(PARAMS_KEY, this._saved);
  }

  _payload() {
    const P = this.params;
    return {
      power: P.power, aimYaw: P.aimYaw, loft: P.loft, tilt: P.tilt, yawOffset: P.yawOffset, spin: P.spin,
      style: P.style, preset: P.preset, held: this.held ? { ...this.held } : null,
    };
  }

  _schedulePose() {
    if (!this.enabled || this._poseRaf) return;
    this._poseRaf = requestAnimationFrame(() => { this._poseRaf = 0; this._emitPose(); });
  }

  _emitPose() {
    if (!this.enabled) return;
    try { this.onPose(this._payload()); } catch (e) { console.error(e); }
  }

  // ======================= rendering =======================
  _renderAll() {
    const P = this.params;
    this.loftSlider.set(P.loft);
    this.spinSlider.set(P.spin);
    this.powerSlider.set(P.power);
    this.pad.set(P.tilt, P.yawOffset);
    // chips
    const ids = this._available().map((p) => p.id);       // only the holds this tyre's weight allows
    if (this._chipKey !== ids.join() + P.preset + this.custom) {
      this._chipKey = ids.join() + P.preset + this.custom;
      this.presetRow.replaceChildren(...ids.map((id) => {
        const p = PRESETS.find((x) => x.id === id);
        const on = id === P.preset;
        return el('button.tr-chip.tr-preset', {
          type: 'button', role: 'radio', 'aria-checked': String(on),
          class: (on ? 'is-on' : '') + (on && this.custom ? ' is-custom' : ''),
          title: p.blurb,
          onclick: () => this.applyPreset(id),
        }, GRIP_ART[id] ? artIcon(GRIP_ART[id], '.tr-grip-ico') : null,
        el('span.tr-preset-label', { text: p.label + (on && this.custom ? '*' : '') }));
      }));
    }
    this.setAimLabel();
    this._draw();
  }

  _spot(fx, fy, done) {
    try { this.onTarget(clamp(fx, 0, 1), clamp(fy, 0, 1), done); } catch (e) { console.error(e); }
  }

  /** Lights the coach card for what to do next (only shown in the first throws). */
  _coachStep(key) {
    for (const c of this.coach.children) c.classList.toggle('is-now', c.classList.contains(`is-${key}`));
  }

  _renderHint() {
    const b = this.hint.querySelector('.tr-flick-hint-b');
    if (b) b.textContent = this.mode === 'manual' ? 'Set power, tap Send it!' : 'Flick up: throw';
  }

  _rect() {
    return this.layer.getBoundingClientRect();
  }

  _targetPx(r = this._rect()) {
    const tyreR = this.target.r ? this.target.r * r.height : clamp(Math.min(r.width, r.height) * 0.08, 28, 56);
    return { x: r.width * this.target.x, y: r.height * this.target.y, R: tyreR + 14 };
  }

  _draw() {
    if (!this.enabled) return;
    const r = this._rect();
    if (!r.width) return;
    this.svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    const t = this._targetPx(r);
    const ang = -this.params.aimYaw * 1.15;
    const len = Math.max(40, Math.min(r.height * 0.38, t.y - t.R - 90));
    const dx = Math.sin(ang), dy = -Math.cos(ang);
    const sx = t.x + dx * (t.R + 6), sy = t.y + dy * (t.R + 6);
    const ex = t.x + dx * (t.R + len), ey = t.y + dy * (t.R + len);
    this.shaft.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    let chev = '';
    for (let i = 0; i < 3; i++) {
      const f = (i + 1) / 3.5;
      const cx = sx + (ex - sx) * f, cy = sy + (ey - sy) * f;
      const w = 12 - i * 2, px = -dy, py = dx;
      chev += `<path style="animation-delay:${(i * 0.15).toFixed(2)}s" d="M${(cx - dx * 7 + px * w).toFixed(1)} ${(cy - dy * 7 + py * w).toFixed(1)} L${cx.toFixed(1)} ${cy.toFixed(1)} L${(cx - dx * 7 - px * w).toFixed(1)} ${(cy - dy * 7 - py * w).toFixed(1)}"/>`;
    }
    this.chevrons.innerHTML = chev;
    for (const c of [this.ringBg, this.ringPower]) {
      c.setAttribute('cx', t.x.toFixed(1));
      c.setAttribute('cy', t.y.toFixed(1));
      c.setAttribute('r', t.R.toFixed(1));
    }
    const C = 2 * Math.PI * t.R;
    const p = this.gesture && this.gesture.kind === 'throw' ? this._livePower : this.layer.classList.contains('is-launched') ? this._livePower : 0;
    this.ringPower.setAttribute('stroke-dasharray', `${(C * p).toFixed(1)} ${C.toFixed(1)}`);
    this.ringPower.setAttribute('transform', `rotate(-90 ${t.x.toFixed(1)} ${t.y.toFixed(1)})`);
    this.ringPower.classList.toggle('is-hot', p > 0.85);
    this.ringPower.style.opacity = p > 0.01 ? '1' : '0';
    // the power number sits beside the ring (never over the tyre)
    const left = t.x + t.R + 10 + 60 > r.width ? t.x - t.R - 10 - 60 : t.x + t.R + 10;
    this.powerLabel.style.left = `${left}px`;
    this.powerLabel.style.top = `${t.y - 16}px`;
  }

  _flashArrow() {
    this.layer.classList.add('show-arrow');
    clearTimeout(this._arrowT);
    this._arrowT = setTimeout(() => this.layer.classList.remove('show-arrow'), 1200);
  }

  // ======================= pointer handling =======================
  _local(e) {
    const r = this._rect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp || performance.now(), r };
  }

  _onDown(e) {
    if (!this.enabled || this.gesture || this._thrown) return;
    if (e.target.closest && e.target.closest('.tr-ctl, button, input, label')) return;
    if (e.button != null && e.button > 0) return;
    const p = this._local(e);
    const t = this._targetPx(p.r);
    const nearTyre = Math.hypot(p.x - t.x, p.y - t.y) < Math.max(t.R * 1.5, 64);
    // (aiming at a spot, the hill above the tyre is for picking the spot: a flick starts on the tyre or below it)
    const lower = this.aimMode === 'spot' ? p.y > t.y : p.y > Math.min(p.r.height * 0.62, t.y - t.R * 1.2);
    const kind = this.mode === 'swipe' && (nearTyre || lower) ? 'throw' : 'aim';
    this.gesture = { id: e.pointerId, kind, pts: [{ x: p.x, y: p.y, t: p.t }], startAim: this.params.aimYaw, H: p.r.height, W: p.r.width };
    try { this.layer.setPointerCapture(e.pointerId); } catch (_) {}
    this.layer.classList.toggle('is-flicking', kind === 'throw');
    this.layer.classList.toggle('is-aiming', kind === 'aim');
    if (kind === 'aim') this._coachStep('flick');
    if (kind === 'throw') { this._livePower = 0; this._setHeld(p, t); }
    else if (this.aimMode === 'spot') this._spot(p.x / p.r.width, p.y / p.r.height, false);
    if (e.cancelable) e.preventDefault();
  }

  _setHeld(p, t) {
    const g = this.gesture;
    const W = p.r.width, H = p.r.height;
    const fx = clamp(p.x / W, this.target.x - 0.22, this.target.x + 0.22);
    const fy = clamp(p.y / H, this.target.y - 0.12, Math.min(0.99, this.target.y + 0.22));
    const startY = g ? g.pts[0].y : p.y;
    const pull = clamp((p.y - startY) / (0.15 * H), 0, 1);
    this.held = { fx, fy, pull };
    this._schedulePose();
  }

  _onMove(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    const list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    for (const ev of (list.length ? list : [e])) {
      const p = this._local(ev);
      g.pts.push({ x: p.x, y: p.y, t: p.t });
    }
    if (g.pts.length > 400) g.pts.splice(1, g.pts.length - 400); // keep the start point
    const last = g.pts[g.pts.length - 1];
    if (g.kind === 'aim' && this.aimMode === 'spot') this._spot(last.x / g.W, last.y / g.H, false);
    else if (g.kind === 'aim') {
      const dx = last.x - g.pts[0].x;
      this.setAim(g.startAim - (dx / Math.max(200, g.W)) * this.maxAim * 2.0, true);
      this._flashArrow();
    } else {
      const m = measure(g.pts, g.H);
      const live = m.up > 0 ? powerCurve(m.speed) : 0;
      this._livePower = Math.max(this._livePower * 0.85, live);
      this.powerLabel.textContent = this._livePower > 0.02 ? `${Math.round(this._livePower * 100)}%` : '';
      this.trail.setAttribute('d', 'M' + g.pts.slice(-60).map((q) => `${q.x.toFixed(0)} ${q.y.toFixed(0)}`).join(' L'));
      this._setHeld(this._local(e), this._targetPx());
      this._draw();
    }
    if (e.cancelable) e.preventDefault();
  }

  _onUp(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    const p = this._local(e);
    if (p.t > g.pts[g.pts.length - 1].t) g.pts.push({ x: p.x, y: p.y, t: p.t });
    this.gesture = null;
    this.layer.classList.remove('is-flicking', 'is-aiming');
    this.trail.setAttribute('d', '');
    if (g.kind === 'aim' && this.aimMode === 'spot') this._spot(p.x / g.W, p.y / g.H, true);
    if (g.kind !== 'throw') return;
    const res = analyseThrow(g.pts, g.H, this.params.aimYaw, this.maxAim);
    this.held = null;
    if (!res) {
      this._livePower = 0;
      this.powerLabel.textContent = '';
      this._nudge('Flick up, harder!');
      this._draw();
      this._schedulePose();
      return;
    }
    this.params.power = res.power;
    this.params.aimYaw = res.aimYaw;
    this._livePower = res.power;
    this._fire({ manual: false, swipeSpeed: res.speed, windup: res.windup });
  }

  _onCancel(e) {
    if (this.gesture && e.pointerId === this.gesture.id) {
      const spotAim = this.gesture.kind === 'aim' && this.aimMode === 'spot';
      this.gesture = null;
      if (spotAim) try { this.onTarget(null, null, true); } catch (err) { console.error(err); }     // (the marker is never left half-placed)
      this.held = null;
      this._livePower = 0;
      this.trail.setAttribute('d', '');
      this.layer.classList.remove('is-flicking', 'is-aiming');
      this._draw();
      this._schedulePose();
    }
  }

  _onKey(e) {
    if (!this.enabled || this._thrown || e.defaultPrevented) return;
    if (this.keysBlocked && this.keysBlocked()) return;      // (a panel is open over the hill: the keys are its)
    const tag = e.target && e.target.tagName;
    if (/input|textarea|select/i.test(tag || '')) return;
    // (the arrow keys turn the aim by hand: aiming at a spot gives way to aiming freely, said and heard)
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && this.aimMode === 'spot') this.setAimMode('free', false, false);
    if (e.key === 'ArrowLeft') { this.setAim(this.params.aimYaw + 2 * DEG, true); this._flashArrow(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { this.setAim(this.params.aimYaw - 2 * DEG, true); this._flashArrow(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { this.powerSlider.set(this.params.power + 0.05, true); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { this.powerSlider.set(this.params.power - 0.05, true); e.preventDefault(); }
    else if ((e.key === 'Enter' || e.key === ' ') && !/button/i.test(tag || '')) { e.preventDefault(); this._manualSend(); }
  }

  _manualSend() {
    if (!this.enabled || this._thrown) return;
    this.params.power = clamp(this.powerSlider.value, 0.02, 1);
    this._livePower = this.params.power;
    this._fire({ manual: true, swipeSpeed: 0, windup: 0 });
  }

  _fire(extra) {
    if (this._thrown) return;
    this._thrown = true;
    this.held = null;
    this._saveParams();
    this.throws = countThrow();
    if (unlocksNow(this.throws)) this._unlockDue = true;     // (shown when the aim screen next opens)
    this.hint.classList.add('is-faded');
    this.coach.classList.add('is-faded');
    this.layer.classList.add('is-launched');
    this.powerLabel.textContent = `${Math.round(this.params.power * 100)}%`;
    this._draw();
    const payload = { ...this._payload(), held: null, ...extra, lean: clamp(this.params.tilt, -0.25, 0.25) };
    try { this.onThrow(payload); } catch (err) { console.error(err); }
  }

  _nudge(text) { this._note(text, 1800, true); }
  /** A line in the hint box for a moment (the aim screen's own messages: the HUD is hidden while aiming). */
  say(text, ms = 2000) { this._note(text, ms, false); }

  /** A line in the hint's place for a while: a nudge ("Flick up, harder!") gives a shake. */
  _note(text, ms, shake = false) {
    const b = this.hint.querySelector('.tr-flick-hint-b');
    this.hint.classList.remove('is-faded');
    b.textContent = text;
    this.hint.classList.remove('is-nudge');
    if (shake) { void this.hint.offsetWidth; this.hint.classList.add('is-nudge'); }
    clearTimeout(this._nudgeT);
    this._nudgeT = setTimeout(() => {
      this._renderHint();
      this.hint.classList.remove('is-nudge');
      if (this.hint.classList.contains('is-retired')) this.hint.classList.add('is-faded');
    }, ms);
  }
}

// ======================= pure gesture maths (exported for tests / tuning) =======================

/** Velocity over the last WINDOW_MS, in screen-heights per second (+up = toward the top of the screen). */
export function measure(pts, H) {
  const n = pts.length;
  if (n < 2) return { speed: 0, vx: 0, vy: 0, up: 0 };
  const last = pts[n - 1];
  let i = n - 2;
  while (i > 0 && last.t - pts[i].t < WINDOW_MS) i--;
  const first = pts[i];
  const dt = Math.max(8, last.t - first.t);
  const vx = ((last.x - first.x) / dt) * 1000 / H;
  const vy = ((last.y - first.y) / dt) * 1000 / H;
  return { speed: Math.hypot(vx, vy), vx, vy, up: -vy };
}

/** Fling speed (screen-heights/s) -> power 0..1. 0.3 h/s ≈ 16 %, 1 h/s ≈ 48 %, 1.5 ≈ 66 %, 2 ≈ 82 %, ≥ 2.6 = 100 %. */
export function powerCurve(speed) {
  return clamp(Math.pow(clamp((speed - 0.12) / 2.5, 0, 1), 0.7), 0, 1);
}

/** Analyse a finished throw gesture. Returns null if it wasn't an upward fling. */
export function analyseThrow(pts, H, baseAim = 0, maxAim = 35 * DEG) {
  if (!pts || pts.length < 2) return null;
  const s = pts[0], e = pts[pts.length - 1];
  let lowY = s.y;
  for (const p of pts) if (p.y > lowY) lowY = p.y;
  const risen = (lowY - e.y) / H; // upward travel from the lowest (wound-up) point
  const windup = clamp((lowY - s.y) / (0.15 * H), 0, 1);
  const m = measure(pts, H);
  if (risen < 0.04 || m.up < 0.12 || m.up < Math.abs(m.vx) * 0.45) return null;
  const power = clamp(powerCurve(m.speed) * (1 + 0.1 * windup), 0.02, 1);
  const dirAng = Math.atan2(m.vx, m.up); // + = toward screen right
  const aimYaw = clamp(baseAim - clamp(dirAng * 0.5, -0.3, 0.3), -maxAim, maxAim);
  return { power: Math.round(power * 1000) / 1000, aimYaw, speed: m.speed, windup };
}

/** Backwards-compatible name from pass 1. */
export const analyseSwipe = analyseThrow;

export default FlickInput;
