// Small custom controls for the throw UI: a vertical slider and a two-axis orientation pad.
// Both are keyboard accessible (role=slider / arrow keys) and work with mouse + touch (Pointer Events).

import { el, clamp } from './dom.js';

const DEG = Math.PI / 180;

/**
 * Vertical slider. new VSlider({ label, min, max, step, value, format(v), onInput(v), top, bottom, glyph(v)->svg })
 * .el, .value, .set(v, emit), .setRange(min, max), .setDisabled(bool)
 */
export class VSlider {
  constructor({ label = '', min = 0, max = 1, step = 0.01, value = 0, format = (v) => String(v), onInput = () => {}, top = '', bottom = '', glyph = null, className = '' } = {}) {
    this.min = min; this.max = max; this.step = step;
    this.format = format; this.onInput = onInput; this.glyph = glyph;
    this.disabled = false;
    this.fill = el('span.tr-vs-fill');
    this.thumb = el('span.tr-vs-thumb');
    this.track = el('span.tr-vs-track', {}, this.fill, this.thumb);
    this.valueEl = el('span.tr-vs-value');
    this.glyphEl = glyph ? el('span.tr-vs-glyph') : null;
    this.el = el('div.tr-vs.tr-ctl', { role: 'slider', tabindex: '0', 'aria-label': label, 'aria-orientation': 'vertical', class: className },
      el('span.tr-vs-label', { text: label }),
      top ? el('span.tr-vs-end', { text: top }) : null,
      this.track,
      bottom ? el('span.tr-vs-end', { text: bottom }) : null,
      this.glyphEl,
      this.valueEl);
    this.value = value;
    this._render();
    this._bind();
  }

  _bind() {
    let dragging = null;
    const fromY = (clientY) => {
      const r = this.track.getBoundingClientRect();
      const f = 1 - clamp((clientY - r.top) / Math.max(1, r.height), 0, 1);
      return this.min + f * (this.max - this.min);
    };
    this.el.addEventListener('pointerdown', (e) => {
      if (this.disabled) return;
      e.stopPropagation();
      dragging = e.pointerId;
      try { this.el.setPointerCapture(e.pointerId); } catch (_) {}
      this.el.classList.add('is-drag');
      this.set(fromY(e.clientY), true);
      if (e.cancelable) e.preventDefault();
    });
    this.el.addEventListener('pointermove', (e) => {
      if (dragging !== e.pointerId) return;
      this.set(fromY(e.clientY), true);
      if (e.cancelable) e.preventDefault();
    });
    const end = (e) => { if (dragging === e.pointerId) { dragging = null; this.el.classList.remove('is-drag'); } };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
    this.el.addEventListener('keydown', (e) => {
      if (this.disabled) return;
      const big = (this.max - this.min) / 10;
      let v = null;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') v = this.value + this.step;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') v = this.value - this.step;
      else if (e.key === 'PageUp') v = this.value + big;
      else if (e.key === 'PageDown') v = this.value - big;
      else if (e.key === 'Home') v = this.min;
      else if (e.key === 'End') v = this.max;
      if (v != null) { e.preventDefault(); e.stopPropagation(); this.set(v, true); }
    });
  }

  set(v, emit = false) {
    let q = clamp(Number(v) || 0, Math.min(this.min, this.max), Math.max(this.min, this.max));
    if (this.step > 0) q = Math.round(q / this.step) * this.step;
    q = clamp(q, this.min, this.max);
    const changed = Math.abs(q - this.value) > 1e-9;
    this.value = q;
    this._render();
    if (emit && changed) this.onInput(q);
  }

  setRange(min, max) {
    this.min = min; this.max = Math.max(min, max);
    this.set(this.value);
  }

  setDisabled(d) {
    this.disabled = !!d;
    this.el.classList.toggle('is-disabled', this.disabled);
    this.el.setAttribute('aria-disabled', String(this.disabled));
    this.el.tabIndex = this.disabled ? -1 : 0;
  }

  _render() {
    const span = this.max - this.min;
    const f = span > 0 ? (this.value - this.min) / span : 0;
    this.thumb.style.bottom = `${(f * 100).toFixed(2)}%`;
    if (this.min < 0 && this.max > 0) {
      const z = -this.min / span; // zero-centred fill
      this.fill.style.bottom = `${(Math.min(z, f) * 100).toFixed(2)}%`;
      this.fill.style.height = `${(Math.abs(f - z) * 100).toFixed(2)}%`;
    } else {
      this.fill.style.bottom = '0%';
      this.fill.style.height = `${(f * 100).toFixed(2)}%`;
    }
    const txt = this.format(this.value);
    this.valueEl.textContent = txt;
    this.el.setAttribute('aria-valuemin', String(this.min));
    this.el.setAttribute('aria-valuemax', String(this.max));
    this.el.setAttribute('aria-valuenow', String(Math.round(this.value * 1000) / 1000));
    this.el.setAttribute('aria-valuetext', txt);
    if (this.glyphEl) this.glyphEl.innerHTML = this.glyph(this.value);
  }
}

/** Little "angle" glyph: ground line + ray at `rad` above horizontal. */
export function loftGlyph(rad) {
  const a = clamp(rad, 0, Math.PI / 2);
  const x = 4 + Math.cos(a) * 22, y = 24 - Math.sin(a) * 22;
  return `<svg viewBox="0 0 30 28" width="30" height="28" aria-hidden="true"><path d="M3 24 H28" stroke="rgba(255,255,255,.5)" stroke-width="2"/><path d="M4 24 L${x.toFixed(1)} ${y.toFixed(1)}" stroke="#ffc21a" stroke-width="3" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#ffc21a"/></svg>`;
}

/** Power glyph: four rising bars, lit up to the value. */
export function powerGlyph(v) {
  let bars = '';
  for (let i = 0; i < 4; i++) {
    const h = 6 + i * 5, on = v >= (i + 0.5) / 4.2;
    bars += `<rect x="${3 + i * 6.5}" y="${25 - h}" width="5" height="${h}" rx="1.5" fill="${on ? '#ffc21a' : 'rgba(255,255,255,.3)'}"/>`;
  }
  return `<svg viewBox="0 0 30 28" width="30" height="28" aria-hidden="true">${bars}</svg>`;
}

/** Spin glyph: a small wheel with a curved arrow showing direction. */
export function spinGlyph(s) {
  if (Math.abs(s) < 0.1) return '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="9" fill="none" stroke="#fff" stroke-width="3"/></svg>';
  const top = s > 0; // topspin: arrow over the top going forward (up the screen = away)
  return `<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="8" fill="none" stroke="#fff" stroke-width="3"/><path d="M5 ${top ? 9 : 19} A11 11 0 0 ${top ? 1 : 0} 23 ${top ? 9 : 19}" fill="none" stroke="#ffc21a" stroke-width="3" stroke-linecap="round"/><path d="M23 ${top ? 9 : 19} l-5 ${top ? -1 : 1} M23 ${top ? 9 : 19} l0 ${top ? -5 : 5}" stroke="#ffc21a" stroke-width="3" stroke-linecap="round"/></svg>`;
}

/**
 * Two-axis orientation pad: drag sideways = tilt, drag up/down = turn (yawOffset). Double-tap = reset.
 * new OrientationPad({ onInput({tilt, yawOffset}), onReset(), tiltRange, yawRange })
 * .el, .set(tilt, yawOffset), .setRanges(tiltMax, yawMax)
 */
export class OrientationPad {
  constructor({ onInput = () => {}, onReset = () => {}, tiltRange = Math.PI / 2, yawRange = Math.PI / 2 } = {}) {
    this.onInput = onInput; this.onReset = onReset;
    this.tiltRange = tiltRange; this.yawRange = yawRange;
    this.tilt = 0; this.yawOffset = 0;
    this.svg = el('span.tr-pad-svg');
    this.el = el('div.tr-pad.tr-ctl', {
      role: 'group', tabindex: '0',
      'aria-label': 'Tyre orientation. Drag sideways to tilt, up or down to turn. Arrow keys work too. Double-tap to reset.',
    }, this.svg, el('span.tr-pad-cap', { text: '↔ tilt · ↕ turn' }));
    this._render();
    this._bind();
  }

  _bind() {
    let g = null;
    let lastTap = 0;
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      if (now - lastTap < 320) { lastTap = 0; this.onReset(); return; }
      lastTap = now;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: this.tilt, w: this.yawOffset };
      try { this.el.setPointerCapture(e.pointerId); } catch (_) {}
      this.el.classList.add('is-drag');
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!g || g.id !== e.pointerId) return;
      const k = (Math.PI / 2) / 80; // 80 px = 90°
      const tilt = clamp(g.t + (e.clientX - g.x) * k, -this.tiltRange, this.tiltRange);
      const yaw = clamp(g.w - (e.clientY - g.y) * k, -this.yawRange, this.yawRange);
      if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 3) lastTap = 0;
      this._emit(tilt, yaw);
    });
    const end = (e) => { if (g && g.id === e.pointerId) { g = null; this.el.classList.remove('is-drag'); } };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
    this.el.addEventListener('dblclick', (e) => { e.preventDefault(); this.onReset(); });
    this.el.addEventListener('keydown', (e) => {
      const s = 5 * DEG;
      let t = this.tilt, w = this.yawOffset;
      if (e.key === 'ArrowLeft') t -= s; else if (e.key === 'ArrowRight') t += s;
      else if (e.key === 'ArrowUp') w += s; else if (e.key === 'ArrowDown') w -= s;
      else if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.onReset(); return; }
      else return;
      e.preventDefault(); e.stopPropagation();
      this._emit(clamp(t, -this.tiltRange, this.tiltRange), clamp(w, -this.yawRange, this.yawRange));
    });
  }

  _emit(tilt, yaw) {
    // gentle snap to 0 and ±90°
    const snap = (v) => {
      for (const s of [0, Math.PI / 2, -Math.PI / 2]) if (Math.abs(v - s) < 3 * DEG) return s;
      return v;
    };
    tilt = snap(tilt); yaw = snap(yaw);
    if (tilt === this.tilt && yaw === this.yawOffset) return;
    this.set(tilt, yaw);
    this.onInput({ tilt, yawOffset: yaw });
  }

  setRanges(tiltMax, yawMax) {
    this.tiltRange = tiltMax; this.yawRange = yawMax;
  }

  set(tilt, yawOffset) {
    this.tilt = tilt; this.yawOffset = yawOffset;
    this._render();
  }

  _render() {
    this.svg.innerHTML = tyreBackView(this.tilt, this.yawOffset, 84);
  }
}

/**
 * SVG of the held tyre as seen from behind the thrower (looking down the throw line).
 * Upright & in line = a tall thin tread; broadside = a full circle; frisbee = a flat bar.
 */
export function tyreBackView(tilt, yawOffset, size = 84, { ground = true } = {}) {
  const c = size / 2, R = size * 0.34;
  const s = Math.abs(Math.sin(yawOffset));
  const rx = R * Math.max(s, 0.2);
  const deg = (tilt / DEG).toFixed(1);
  const hub = s > 0.35 ? `<ellipse cx="${c}" cy="${c}" rx="${(rx * 0.42).toFixed(1)}" ry="${(R * 0.42).toFixed(1)}" fill="#c9ced6" stroke="#6b737d" stroke-width="1.5"/>` : '';
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    ${ground ? `<path d="M6 ${size - 8} H${size - 6}" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-dasharray="4 4"/>` : ''}
    <path d="M${c} 6 V${size - 6} M6 ${c} H${size - 6}" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>
    <g transform="rotate(${deg} ${c} ${c})">
      <ellipse cx="${c}" cy="${c}" rx="${rx.toFixed(1)}" ry="${R.toFixed(1)}" fill="#1d1e21" stroke="#0c0c0d" stroke-width="2"/>
      <ellipse cx="${c}" cy="${c}" rx="${Math.max(2, rx - 5).toFixed(1)}" ry="${(R - 5).toFixed(1)}" fill="none" stroke="#3b3e44" stroke-width="2" stroke-dasharray="3 3"/>
      ${hub}
      <path d="M${c} ${(c - R - 2).toFixed(1)} v-6" stroke="#ffc21a" stroke-width="3" stroke-linecap="round"/>
    </g>
  </svg>`;
}
