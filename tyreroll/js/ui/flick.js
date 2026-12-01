// Tyre Roll: Awhitu — flick / aim input.
//
// const flick = new FlickInput(element, { onAim, onFlick, onModeChange, target, maxAim })
//   element: container to overlay (usually div#ui). A full-size layer div.tr-flick is appended to it.
//   onAim(aimYaw)                          live while aiming
//   onFlick({ power, aimYaw, spin, lean, manual, speed })
//
// Conventions (all radians):
//   aimYaw  rotation about +Y, THREE.js sense: positive = LEFT (counter-clockwise seen from above).
//           So world heading = site.heading + aimYaw. Range ±35° (±0.611).
//   lean    positive = top of the tyre tilted to the player's RIGHT (it will curve right). Range ±0.25.
//   spin    -1..1, +1 = rolled forward off the fingers (topspin), negative = a snappy flick (a bit of backspin).
//   power   0..1.
//
// Gesture: drag sideways anywhere above the tyre to aim; swipe UP starting on the tyre ring (bottom of
// the screen) to launch. Manual mode: aim + power sliders and a big "Send it!" button.

import { el, storeGet, storeSet, clamp } from './dom.js';

const DEG = Math.PI / 180;
const WINDOW_MS = 120;
const MODE_KEY = 'tyreroll.flickMode';

export class FlickInput {
  constructor(element, { onAim = () => {}, onFlick = () => {}, onModeChange = null, target = null, maxAim = 35 * DEG } = {}) {
    this.host = element || document.body;
    this.onAim = onAim;
    this.onFlick = onFlick;
    this.onModeChange = onModeChange;
    this.maxAim = maxAim;
    this.aimYaw = 0;
    this.enabled = false;
    this.mode = storeGet(MODE_KEY, 'swipe') === 'manual' ? 'manual' : 'swipe';
    this.target = target || { x: 0.5, y: 0.8 }; // fraction of the layer, where the tyre sits on screen
    this.gesture = null;
    this._livePower = 0;
    this._build();
    this.disable();
  }

  // ---------------- DOM ----------------
  _build() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'tr-flick-svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `
      <defs>
        <linearGradient id="trAimGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#ffd23f" stop-opacity="0.95"/>
          <stop offset="1" stop-color="#ff8a00" stop-opacity="0.15"/>
        </linearGradient>
      </defs>
      <g class="tr-aim">
        <path class="tr-aim-shaft" d=""/>
        <g class="tr-aim-chevrons"></g>
      </g>
      <path class="tr-trail" d=""/>
      <g class="tr-ring">
        <circle class="tr-ring-bg"/>
        <circle class="tr-ring-power"/>
        <circle class="tr-ring-core"/>
      </g>`;
    this.svg = svg;
    this.shaft = svg.querySelector('.tr-aim-shaft');
    this.chevrons = svg.querySelector('.tr-aim-chevrons');
    this.trail = svg.querySelector('.tr-trail');
    this.ringBg = svg.querySelector('.tr-ring-bg');
    this.ringPower = svg.querySelector('.tr-ring-power');
    this.ringCore = svg.querySelector('.tr-ring-core');

    this.hint = el('div.tr-flick-hint', {}, el('span.tr-flick-hint-a', { text: 'Drag sideways to aim' }), el('span.tr-flick-hint-b', { text: 'Swipe UP on the tyre to send it' }));
    this.powerLabel = el('div.tr-flick-power', { text: '' });
    this.aimLabel = el('div.tr-flick-aim', { text: 'Aim 0°' });

    this.modeBtn = el('button.tr-btn.tr-btn-ghost.tr-btn-sm.tr-flick-mode', { type: 'button', onclick: () => this.setMode(this.mode === 'swipe' ? 'manual' : 'swipe') });

    this.aimSlider = el('input.tr-range', { type: 'range', min: '-35', max: '35', step: '1', value: '0', 'aria-label': 'Aim (degrees, right is positive)' });
    this.aimSlider.addEventListener('input', () => this.setAim(-Number(this.aimSlider.value) * DEG, true));
    this.powerSlider = el('input.tr-range.tr-range-power', { type: 'range', min: '0', max: '100', step: '1', value: '60', 'aria-label': 'Power' });
    this.powerOut = el('output.tr-range-out', { text: '60%' });
    this.powerSlider.addEventListener('input', () => this._syncManual());
    this.aimOut = el('output.tr-range-out', { text: '0°' });
    this.sendBtn = el('button.tr-btn.tr-btn-primary.tr-btn-xl.tr-send', { type: 'button', onclick: () => this._manualSend() }, 'Send it!');
    this.manual = el('div.tr-flick-manual.tr-panel', {},
      el('label.tr-range-row', {}, el('span.tr-range-k', { text: 'Aim' }), this.aimSlider, this.aimOut),
      el('label.tr-range-row', {}, el('span.tr-range-k', { text: 'Power' }), this.powerSlider, this.powerOut),
      this.sendBtn);

    this.layer = el('div.tr-flick', {}, svg, this.hint, this.aimLabel, this.powerLabel, this.modeBtn, this.manual);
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
    // Belt and braces against scroll / zoom / long-press menus on the game area.
    const stop = (e) => { if (this.enabled && e.cancelable) e.preventDefault(); };
    this.layer.addEventListener('touchstart', stop, { passive: false });
    this.layer.addEventListener('touchmove', stop, { passive: false });
    this.layer.addEventListener('contextmenu', (e) => e.preventDefault());
    this.layer.addEventListener('gesturestart', stop);
    this._onResize = () => this._draw();
    window.addEventListener('resize', this._onResize);
    this.setMode(this.mode, true);
  }

  // ---------------- public API ----------------
  enable() {
    this.enabled = true;
    this.layer.hidden = false;
    this.layer.classList.add('is-on');
    this._livePower = 0;
    this.powerLabel.textContent = '';
    this.layer.classList.remove('is-launched');
    window.addEventListener('keydown', this._key);
    requestAnimationFrame(() => this._draw());
  }

  disable() {
    this.enabled = false;
    this.gesture = null;
    this.layer.hidden = true;
    this.layer.classList.remove('is-on');
    window.removeEventListener('keydown', this._key);
  }

  /** Where the tyre appears on screen, as fractions of the layer (0..1) — main can update from the 3D projection. */
  setTarget(fx, fy) {
    this.target = { x: clamp(fx, 0.05, 0.95), y: clamp(fy, 0.3, 0.95) };
    this._draw();
  }

  setAim(yaw, emit = false) {
    this.aimYaw = clamp(yaw, -this.maxAim, this.maxAim);
    const deg = Math.round(-this.aimYaw / DEG);
    this.aimLabel.textContent = deg === 0 ? 'Aim: dead ahead' : `Aim ${Math.abs(deg)}° ${deg > 0 ? 'right' : 'left'}`;
    this.aimOut.textContent = `${deg > 0 ? '+' : ''}${deg}°`;
    if (Number(this.aimSlider.value) !== deg) this.aimSlider.value = String(deg);
    this._draw();
    if (emit) try { this.onAim(this.aimYaw); } catch (e) { console.error(e); }
  }

  getAim() {
    return this.aimYaw;
  }

  setMode(mode, silent = false) {
    this.mode = mode === 'manual' ? 'manual' : 'swipe';
    storeSet(MODE_KEY, this.mode);
    this.layer.classList.toggle('is-manual', this.mode === 'manual');
    this.manual.hidden = this.mode !== 'manual';
    this.hint.hidden = this.mode === 'manual';
    this.modeBtn.textContent = this.mode === 'manual' ? 'Swipe mode' : 'Slider mode';
    if (this.mode === 'manual') this.manual.prepend(this.modeBtn);
    else this.layer.appendChild(this.modeBtn);
    this._syncManual();
    this._draw();
    if (!silent && this.onModeChange) try { this.onModeChange(this.mode); } catch (e) { console.error(e); }
  }

  destroy() {
    this.disable();
    window.removeEventListener('resize', this._onResize);
    this.layer.remove();
  }

  // ---------------- geometry / drawing ----------------
  _rect() {
    return this.layer.getBoundingClientRect();
  }

  _targetPx(r = this._rect()) {
    const R = clamp(Math.min(r.width, r.height) * 0.11, 34, 70);
    let y = r.height * this.target.y;
    if (this.mode === 'manual' && !this.manual.hidden) {
      const m = this.manual.getBoundingClientRect();
      const overlapX = m.left - r.left < r.width * this.target.x + 12 && m.right - r.left > r.width * this.target.x - 12;
      if (m.height && overlapX) y = Math.min(y, m.top - r.top - 24);
    }
    return { x: r.width * this.target.x, y, R };
  }

  _draw() {
    if (!this.enabled) return;
    const r = this._rect();
    if (!r.width) return;
    this.svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    const t = this._targetPx(r);
    // aim arrow: from just above the ring, angled by -aimYaw (screen right = negative yaw)
    const ang = -this.aimYaw * 1.15; // slight exaggeration so small aims are visible
    const len = Math.min(r.height * 0.42, t.y - 40);
    const sx = t.x + Math.sin(ang) * (t.R + 8), sy = t.y - Math.cos(ang) * (t.R + 8);
    const ex = t.x + Math.sin(ang) * (t.R + len), ey = t.y - Math.cos(ang) * (t.R + len);
    this.shaft.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    let chev = '';
    const n = 4;
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / (n + 0.5);
      const cx = sx + (ex - sx) * f, cy = sy + (ey - sy) * f;
      const w = 16 - i * 2;
      // chevron pointing along the arrow direction
      const dx = Math.sin(ang), dy = -Math.cos(ang);
      const px = -dy, py = dx;
      const ax = cx - dx * 8 + px * w, ay = cy - dy * 8 + py * w;
      const bx = cx - dx * 8 - px * w, by = cy - dy * 8 - py * w;
      chev += `<path style="animation-delay:${(i * 0.15).toFixed(2)}s" d="M${ax.toFixed(1)} ${ay.toFixed(1)} L${cx.toFixed(1)} ${cy.toFixed(1)} L${bx.toFixed(1)} ${by.toFixed(1)}"/>`;
    }
    this.chevrons.innerHTML = chev;
    // ring + power arc
    for (const c of [this.ringBg, this.ringPower, this.ringCore]) {
      c.setAttribute('cx', t.x.toFixed(1));
      c.setAttribute('cy', t.y.toFixed(1));
    }
    this.ringBg.setAttribute('r', (t.R + 10).toFixed(1));
    this.ringPower.setAttribute('r', (t.R + 10).toFixed(1));
    this.ringCore.setAttribute('r', t.R.toFixed(1));
    const C = 2 * Math.PI * (t.R + 10);
    const p = this.mode === 'manual' ? Number(this.powerSlider.value) / 100 : this._livePower;
    this.ringPower.setAttribute('stroke-dasharray', `${(C * p).toFixed(1)} ${C.toFixed(1)}`);
    this.ringPower.setAttribute('transform', `rotate(-90 ${t.x.toFixed(1)} ${t.y.toFixed(1)})`);
    this.ringPower.classList.toggle('is-hot', p > 0.85);
    this.ringPower.style.opacity = p > 0.01 ? '1' : '0';
    // labels positioned near the ring
    this.powerLabel.style.left = `${t.x}px`;
    this.powerLabel.style.top = `${t.y - t.R - 44}px`;
    this.hint.style.top = `${Math.max(56, t.y - t.R - len - 70)}px`;
  }

  // ---------------- pointer handling ----------------
  _local(e) {
    const r = this._rect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp || performance.now(), r };
  }

  _onDown(e) {
    if (!this.enabled || this.gesture) return;
    if (e.target.closest && e.target.closest('button, input, label, .tr-flick-manual')) return;
    if (e.button != null && e.button > 0) return;
    const p = this._local(e);
    const t = this._targetPx(p.r);
    const onTyre = Math.hypot(p.x - t.x, p.y - t.y) < t.R * 1.7 || (p.y > t.y - t.R * 1.2 && Math.abs(p.x - t.x) < p.r.width * 0.3);
    const kind = onTyre && this.mode === 'swipe' ? 'flick' : 'aim';
    this.gesture = { id: e.pointerId, kind, pts: [{ x: p.x, y: p.y, t: p.t }], startAim: this.aimYaw, H: p.r.height, W: p.r.width };
    try { this.layer.setPointerCapture(e.pointerId); } catch (_) {}
    this.layer.classList.toggle('is-flicking', kind === 'flick');
    this.layer.classList.toggle('is-aiming', kind === 'aim');
    if (e.cancelable) e.preventDefault();
  }

  _onMove(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = events && events.length ? events : [e];
    for (const ev of list) {
      const p = this._local(ev);
      g.pts.push({ x: p.x, y: p.y, t: p.t });
    }
    if (g.pts.length > 400) g.pts.splice(0, g.pts.length - 400);
    const last = g.pts[g.pts.length - 1];
    if (g.kind === 'aim') {
      const dx = last.x - g.pts[0].x;
      // half-width drag ≈ the full aim range
      this.setAim(g.startAim - (dx / Math.max(200, g.W)) * this.maxAim * 2.0, true);
    } else {
      const m = measure(g.pts, g.H);
      const live = m.up > 0 ? powerCurve(m.speed) : 0;
      this._livePower = Math.max(this._livePower * 0.9, live);
      this.powerLabel.textContent = this._livePower > 0.02 ? `${Math.round(this._livePower * 100)}%` : '';
      this.trail.setAttribute('d', 'M' + g.pts.map((q) => `${q.x.toFixed(0)} ${q.y.toFixed(0)}`).join(' L'));
      this._draw();
    }
    if (e.cancelable) e.preventDefault();
  }

  _onUp(e) {
    const g = this.gesture;
    if (!g || e.pointerId !== g.id) return;
    const p = this._local(e);
    g.pts.push({ x: p.x, y: p.y, t: p.t });
    this.gesture = null;
    this.layer.classList.remove('is-flicking', 'is-aiming');
    this.trail.setAttribute('d', '');
    if (g.kind !== 'flick') return;
    const res = analyseSwipe(g.pts, g.H, this.aimYaw, this.maxAim);
    if (!res) {
      this._livePower = 0;
      this.powerLabel.textContent = '';
      this._nudge('Swipe UP, and give it some welly!');
      this._draw();
      return;
    }
    this._livePower = res.power;
    this._draw();
    this._fire({ ...res, manual: false });
  }

  _onCancel(e) {
    if (this.gesture && e.pointerId === this.gesture.id) {
      this.gesture = null;
      this._livePower = 0;
      this.trail.setAttribute('d', '');
      this.layer.classList.remove('is-flicking', 'is-aiming');
      this._draw();
    }
  }

  _onKey(e) {
    if (!this.enabled) return;
    if (e.target && /input|textarea/i.test(e.target.tagName) && e.key !== 'Enter') return;
    if (e.key === 'ArrowLeft') { this.setAim(this.aimYaw + 2 * DEG, true); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { this.setAim(this.aimYaw - 2 * DEG, true); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && this.mode === 'manual') { this.powerSlider.value = String(Math.min(100, Number(this.powerSlider.value) + 5)); this._syncManual(); }
    else if (e.key === 'ArrowDown' && this.mode === 'manual') { this.powerSlider.value = String(Math.max(0, Number(this.powerSlider.value) - 5)); this._syncManual(); }
    else if ((e.key === 'Enter' || e.key === ' ') && this.mode === 'manual') { e.preventDefault(); this._manualSend(); }
  }

  _syncManual() {
    this.powerOut.textContent = `${this.powerSlider.value}%`;
    this.powerSlider.style.setProperty('--fill', `${this.powerSlider.value}%`);
    this._draw();
  }

  _manualSend() {
    if (!this.enabled) return;
    const power = clamp(Number(this.powerSlider.value) / 100, 0.02, 1);
    this._fire({ power, aimYaw: this.aimYaw, spin: 0.5, lean: 0, speed: 0, manual: true });
  }

  _fire(payload) {
    this.layer.classList.add('is-launched');
    this.powerLabel.textContent = `${Math.round(payload.power * 100)}%`;
    try { this.onFlick(payload); } catch (err) { console.error(err); }
  }

  _nudge(text) {
    const b = this.hint.querySelector('.tr-flick-hint-b');
    const old = 'Swipe UP on the tyre to send it';
    b.textContent = text;
    this.hint.classList.remove('is-nudge');
    void this.hint.offsetWidth;
    this.hint.classList.add('is-nudge');
    clearTimeout(this._nudgeT);
    this._nudgeT = setTimeout(() => { b.textContent = old; this.hint.classList.remove('is-nudge'); }, 1800);
  }
}

// ---------------- pure gesture maths (exported for tests / tuning) ----------------

/** Velocity over the last WINDOW_MS, in screen-heights per second. */
export function measure(pts, H) {
  const n = pts.length;
  if (n < 2) return { speed: 0, vx: 0, vy: 0, up: 0 };
  const last = pts[n - 1];
  let i = n - 2;
  while (i > 0 && last.t - pts[i].t < WINDOW_MS) i--;
  const first = pts[i];
  const dt = Math.max(8, last.t - first.t); // ms
  const vx = ((last.x - first.x) / dt) * 1000 / H;
  const vy = ((last.y - first.y) / dt) * 1000 / H;
  return { speed: Math.hypot(vx, vy), vx, vy, up: -vy };
}

/** Swipe speed (screen-heights/s) -> power 0..1. Gentle phone swipe ≈ 1 h/s, hard flick ≈ 4–6 h/s. */
export function powerCurve(speed) {
  return clamp(Math.pow(clamp((speed - 0.35) / 4.6, 0, 1), 0.8), 0, 1);
}

/** Full analysis of a finished swipe. Returns null if it wasn't an upward flick. */
export function analyseSwipe(pts, H, baseAim = 0, maxAim = 35 * DEG) {
  if (!pts || pts.length < 2) return null;
  const s = pts[0], e = pts[pts.length - 1];
  const totalUp = (s.y - e.y) / H;
  const m = measure(pts, H);
  // must travel upward a bit and be moving mostly upward at release
  if (totalUp < 0.05 || m.up <= 0.15 || m.up < Math.abs(m.vx) * 0.45) return null;
  const power = Math.max(0.03, powerCurve(m.speed));

  // direction of the release vs straight up -> aim nudge (screen-right = negative yaw)
  const dirAng = Math.atan2(m.vx, m.up); // + = toward screen right
  const aimYaw = clamp(baseAim - clamp(dirAng * 0.6, -0.35, 0.35), -maxAim, maxAim);

  // curvature: max signed perpendicular offset of the path from the start->end chord
  const cx = e.x - s.x, cy = e.y - s.y;
  const chord = Math.hypot(cx, cy) || 1;
  let dev = 0;
  for (const p of pts) {
    const d = (cx * (p.y - s.y) - cy * (p.x - s.x)) / chord; // >0 = path bows to screen right
    if (Math.abs(d) > Math.abs(dev)) dev = d;
  }
  const curve = dev / chord;
  // a path bowing right ")" ends curling left -> lean left (negative)
  const lean = Math.abs(curve) < 0.04 ? 0 : clamp(-curve * 0.9, -0.25, 0.25);

  // roll vs flick: release speed vs average speed over the whole swipe
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const dur = Math.max(16, e.t - s.t);
  const avg = (len / dur) * 1000 / H;
  const ratio = avg > 0 ? m.speed / avg : 1;
  const spin = clamp((1.9 - ratio) / 1.1, -0.6, 1);

  return {
    power: Math.round(power * 1000) / 1000,
    aimYaw,
    spin: Math.round(spin * 100) / 100,
    lean: Math.round(lean * 1000) / 1000,
    speed: m.speed,
  };
}

export default FlickInput;
