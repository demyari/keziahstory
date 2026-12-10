// A very small stand-in for the browser's DOM, enough for the shell's overlay (ui/shell.js, ui/dom.js) to be built and
// clicked in Node: elements with classes, attributes, children, style, listeners and bubbling clicks; window keydown
// listeners. Test-only. install() puts document, window and innerWidth/innerHeight on globalThis; uninstall() removes them.

class FakeEvent {
  constructor(type, init = {}) { Object.assign(this, init); this.type = type; this.defaultPrevented = false; this._stop = false; this._stopNow = false; }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = true; this._stopNow = true; }
}

class Listeners {
  constructor() { this._l = new Map(); }
  addEventListener(type, fn, opts) { const cap = !!(opts === true || (opts && opts.capture)); if (!this._l.has(type)) this._l.set(type, []); this._l.get(type).push({ fn, cap }); }
  removeEventListener(type, fn) { const a = this._l.get(type); if (a) this._l.set(type, a.filter((x) => x.fn !== fn)); }
  _fire(e, phaseCapture) {
    const a = this._l.get(e.type);
    if (!a) return;
    for (const { fn, cap } of a.slice()) {
      if (phaseCapture != null && cap !== phaseCapture) continue;
      e.currentTarget = this;
      fn.call(this, e);
      if (e._stopNow) return;
    }
  }
}

class ClassList {
  constructor(node) { this.node = node; }
  _get() { return (this.node.className || '').split(/\s+/).filter(Boolean); }
  _set(a) { this.node.className = a.join(' '); }
  add(...c) { const a = this._get(); for (const x of c) if (!a.includes(x)) a.push(x); this._set(a); }
  remove(...c) { this._set(this._get().filter((x) => !c.includes(x))); }
  contains(c) { return this._get().includes(c); }
  toggle(c, on) { const has = this.contains(c); const want = on === undefined ? !has : !!on; if (want && !has) this.add(c); if (!want && has) this.remove(c); return want; }
}

class Style {
  constructor() { this._p = {}; }
  setProperty(k, v) { this._p[k] = String(v); }
  getPropertyValue(k) { return this._p[k] || ''; }
  removeProperty(k) { delete this._p[k]; }
}

export class FakeNode extends Listeners {
  constructor(tag, doc) {
    super();
    this.tagName = String(tag).toUpperCase(); this.ownerDocument = doc;
    this.children = []; this.parentElement = null; this.className = ''; this.attributes = {};
    this.style = new Style(); this.classList = new ClassList(this); this.dataset = {};
    this.hidden = false; this.inert = false; this.disabled = false; this._text = '';
    this.offsetWidth = 100; this.offsetHeight = 48;
  }
  get id() { return this.attributes.id || ''; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  set innerHTML(v) { this.children = []; this._text = ''; this._html = String(v); }
  get innerHTML() { return this._html || ''; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = String(v); }
  getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
  removeAttribute(k) { delete this.attributes[k]; }
  appendChild(c) { if (c.parentElement) c.remove(); c.parentElement = this; this.children.push(c); return c; }
  append(...cs) { for (const c of cs) if (c != null && c !== '') this.appendChild(typeof c === 'string' ? this.ownerDocument.createTextNode(c) : c); }
  prepend(c) { if (c.parentElement) c.remove(); c.parentElement = this; this.children.unshift(c); }
  replaceChildren(...cs) { for (const c of this.children) c.parentElement = null; this.children = []; this._text = ''; this.append(...cs); }
  remove() { const p = this.parentElement; if (p) { p.children = p.children.filter((x) => x !== this); this.parentElement = null; } }
  contains(n) { for (let x = n; x; x = x.parentElement) if (x === this) return true; return false; }
  _matches(sel) {
    // '.a.b', 'tag.a', 'tag'
    const m = /^([a-z0-9]*)((?:\.[\w-]+)*)$/i.exec(sel.trim());
    if (!m) return false;
    if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
    const cls = m[2].split('.').filter(Boolean);
    return cls.every((c) => this.classList.contains(c));
  }
  querySelectorAll(sel) {
    const parts = sel.trim().split(/\s+/), out = [];
    const walk = (n, anc) => { for (const c of n.children) { const ok = c._matches(parts[parts.length - 1]) && (parts.length === 1 || anc.some((a) => a._matches(parts[0]))); if (ok) out.push(c); walk(c, [...anc, c]); } };
    walk(this, [this]);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { for (let x = this; x; x = x.parentElement) if (x._matches(sel)) return x; return null; }
  focus() { this.ownerDocument.activeElement = this; }
  blur() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.offsetWidth, height: this.offsetHeight, right: this.offsetWidth, bottom: this.offsetHeight }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  setPointerCapture() {}
  scrollIntoView() {}
  dispatchEvent(e) {
    const path = []; for (let x = this; x; x = x.parentElement) path.push(x);
    e.target = this;
    for (const n of path.slice().reverse()) { n._fire(e, true); if (e._stop) return !e.defaultPrevented; }
    for (const n of path) { n._fire(e, false); if (e._stop || e.bubbles === false) break; }
    return !e.defaultPrevented;
  }
  /** A tap: what a finger on this element does (a click that bubbles), unless it is hidden or inert on the way up. */
  click() {
    for (let x = this; x; x = x.parentElement) if (x.hidden || x.inert || x.disabled) return false;
    this.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    return true;
  }
}

class FakeText { constructor(t) { this.textContent = String(t); this.parentElement = null; this.children = []; } remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); } _fire() {} _matches() { return false; } }

export function install() {
  const doc = new Listeners();
  doc.activeElement = null;
  doc.createElement = (tag) => new FakeNode(tag, doc);
  doc.createTextNode = (t) => new FakeText(t);
  doc.body = new FakeNode('body', doc);
  doc.head = new FakeNode('head', doc);
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.getElementById = (id) => doc.body.querySelectorAll('*').find?.((n) => n.id === id) || null;
  const win = new Listeners();
  win.dispatchEvent = (e) => { win._fire(e, true); if (!e._stopNow) win._fire(e, false); return !e.defaultPrevented; };
  const saved = { document: globalThis.document, window: globalThis.window, innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight, getComputedStyle: globalThis.getComputedStyle };
  globalThis.document = doc; globalThis.window = win; globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  globalThis.getComputedStyle = (n) => ({ pointerEvents: n.style.getPropertyValue('pointer-events') || 'auto' });
  return {
    document: doc, window: win, Event: FakeEvent,
    key: (key) => { const e = new FakeEvent('keydown', { key }); win.dispatchEvent(e); return e; },
    uninstall() { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } },
  };
}
