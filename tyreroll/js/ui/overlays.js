// The panels that sit over the game (the pause sheet, Settings, About) as one stack: only the top one shows, and
// closing it brings back the one beneath. No DOM here: a panel is anything with show() and hide(), whose hide() calls
// stack.closed(panel) (its onClose).
//   const s = new OverlayStack(); s.open(panel); s.closed(panel); s.clear(); s.top; s.size

export class OverlayStack {
  constructor() { this.items = []; this._quiet = 0; }
  get top() { return this.items.length ? this.items[this.items.length - 1] : null; }
  get size() { return this.items.length; }

  // put a panel on top (moving it there if it is already further down) and hide the one it covers
  open(p) {
    if (!p) return;
    const under = this.top;
    if (under === p) { this._call(p, 'show'); return; }
    const i = this.items.indexOf(p);
    if (i >= 0) this.items.splice(i, 1);
    this.items.push(p);
    if (under) this._hideQuietly(under);
    this._call(p, 'show');
  }

  // a panel has closed itself (Done, Back, Resume): take it off, and show what was beneath if it was on top
  closed(p) {
    if (this._quiet) return;                    // (one being hidden by open() or clear(): it stays in the stack)
    const i = this.items.indexOf(p);
    if (i < 0) return;
    const wasTop = i === this.items.length - 1;
    this.items.splice(i, 1);
    if (wasTop && this.top) this._call(this.top, 'show');
  }

  // close everything without bringing anything back (a run that ended or was quit)
  clear() {
    const all = this.items; this.items = [];
    for (const p of all) this._hideQuietly(p);
  }

  _hideQuietly(p) { this._quiet++; try { this._call(p, 'hide'); } finally { this._quiet--; } }
  _call(p, fn) { try { p[fn](); } catch (e) { console.error(e); } }
}
