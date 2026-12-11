// Small DOM + storage helpers shared by the UI modules.
import { MEDAL_ART } from './art.js';

/** Returns div#ui (creates it and appends to body if missing). Also ensures css/game.css is loaded. */
export function ensureUiRoot() {
  ensureStyles();
  let root = document.getElementById('ui');
  if (!root) {
    root = document.createElement('div');
    root.id = 'ui';
    document.body.appendChild(root);
  }
  return root;
}

let stylesChecked = false;
export function ensureStyles() {
  if (stylesChecked || typeof document === 'undefined') return;
  stylesChecked = true;
  const has = [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => /game\.css/.test(l.href));
  if (has) return;
  try {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('../../css/game.css', import.meta.url).href;
    document.head.appendChild(link);
  } catch (_) { /* ignore */ }
}

/** el('div.a.b', { attrs/props/on*: handlers }, ...children) */
export function el(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const node = document.createElement(name || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'class') node.className += (node.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

export function storeGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

export function storeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) { /* private mode etc. */ }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Tiny inline SVG of a tyre (optionally with rim) for cards. */
export function tyreIcon({ outer = 1, ratio = 0.6, rim = true, spokes = 0, tread = 'road' } = {}) {
  const R = 22;
  const r = R * clamp(ratio, 0.3, 0.85);
  let treadMarks = '';
  const n = tread === 'knobby' || tread === 'lug' ? 14 : 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x1 = 24 + Math.cos(a) * (R - 0.5), y1 = 24 + Math.sin(a) * (R - 0.5);
    const x2 = 24 + Math.cos(a) * (R - (tread === 'lug' ? 5 : 3)), y2 = 24 + Math.sin(a) * (R - (tread === 'lug' ? 5 : 3));
    treadMarks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
  }
  let spokeMarks = '';
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    spokeMarks += `<line x1="24" y1="24" x2="${(24 + Math.cos(a) * r).toFixed(1)}" y2="${(24 + Math.sin(a) * r).toFixed(1)}"/>`;
  }
  return `<svg viewBox="0 0 48 48" aria-hidden="true" class="tr-tyreicon">
    <circle cx="24" cy="24" r="${R}" fill="#1c1d1f"/>
    <g stroke="#3a3c40" stroke-width="1.6">${treadMarks}</g>
    <circle cx="24" cy="24" r="${r.toFixed(1)}" fill="${rim ? '#c9ced6' : 'rgba(0,0,0,0)'}" stroke="#2a2b2e" stroke-width="1"/>
    ${rim ? `<g stroke="#8a919b" stroke-width="${spokes > 10 ? 0.6 : 2}">${spokeMarks}</g><circle cx="24" cy="24" r="${(r * 0.25).toFixed(1)}" fill="#7a818a"/>` : ''}
  </svg>`;
}

/**
 * Wraps a vertically scrolling element so it shows when there is more above or below: the wrapper carries the classes
 * `can-up` / `can-down` (CSS fades that edge and shows a small arrow). Returns the wrapper; scroller._cue() re-checks.
 */
export function scrollBox(scroller) {
  const more = el('span.tr-more', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  const box = el('div.tr-scrollbox', {}, scroller, more);
  const update = () => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    box.classList.toggle('can-up', scroller.scrollTop > 4);
    box.classList.toggle('can-down', max - scroller.scrollTop > 4);
  };
  scroller.addEventListener('scroll', update, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(update);
    ro.observe(scroller);
    for (const c of scroller.children) ro.observe(c);
  }
  scroller._cue = update;
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(update);
  return box;
}

/**
 * A spot medal: its picture with its letter on a tag (B, S, G: never the picture or colour alone). Unwon medals are
 * shown faded. m is a spotMedals.js MEDALS entry. The node keeps the class tr-coin-medal (is-bronze.., is-won).
 */
export function medalCoin(m, won = true, attrs = {}) {
  return el('span.tr-coin-medal', { class: `is-${m.id}${won ? ' is-won' : ''}`, ...attrs },
    el('img.tr-medal-art', { src: MEDAL_ART[m.id], alt: '', draggable: false, decoding: 'async' }),
    el('span.tr-medal-letter', { text: m.letter }));
}

/** An art icon (decorative: the button it sits in carries the words). */
export function artIcon(src, cls = '') {
  return el(`img.tr-art${cls}`, { src, alt: '', draggable: false, decoding: 'async', 'aria-hidden': 'true' });
}

/**
 * Press feedback for every chunky button under root: a press-down class while held (CSS moves it 2 px, rule 21:
 * transform only) and a light tick on the phone (onPress, given by main.js from js/game/haptics.js).
 */
const PRESSABLE = '.tr-btn, .sh-btn, .sh-pill, .sh-round, .sh-seg-opt, .sh-stance-opt, .tr-chat-q, .sh-mp-back, .sh-mp-switch, .sh-mp-area, .sh-mp-spot, .sh-mp-go, .sh-home-lug, .sh-home-mode, .sh-dock-btn, .sh-dock-go, .sh-mp-step, .sh-mp-sum, .sh-shd-back, .sh-shd-size, .sh-shd-lug, .sh-shd-tab, .sh-shd-sz, .sh-shd-done, .sh-shd-item, .sh-shd-stop, .sh-shd-swatch, .sh-shd-buy';
export function bindPressFeedback(root, onPress = null) {
  let held = null;
  const up = () => { if (held) { held.classList.remove('is-pressed'); held = null; } };
  root.addEventListener('pointerdown', (e) => {
    const b = e.target && e.target.closest ? e.target.closest(PRESSABLE) : null;
    if (!b || b.disabled || !root.contains(b)) return;
    up();
    held = b;
    b.classList.add('is-pressed');
    if (onPress) try { onPress(b); } catch (err) { console.error(err); }
  }, true);
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(t, up, true);
  return up;
}
