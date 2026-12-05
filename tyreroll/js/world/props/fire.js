// Fire. Three kinds of thing:
//   sources     fires that are always alight (campfire, bonfire, a burning drum): a tyre that goes through one catches;
//   flammables  things that can catch (gorse, flax, hay, tents, scarecrows ...): a burning tyre that touches one sets it
//               alight, it burns for a few seconds, lights its neighbours, and is left charred;
//   the tyre    main.js keeps the tyre's own fire; this system only says when it should catch ('ignite' event).
//
//   fire.addSource(x, y, z, r, h, name)                         -> source
//   fire.addFlammable({ x, y, z, r, h, secs, name, onLit, onBurnt })  -> item (item.lit, item.burnt)
//   fire.ignite(item, byTyre)     fire.update(dt, tyre)     fire.reset()
//   tyre = props.tyre: { x, y, z, r, onFire } or null
//
// Events (through props): 'ignite' { name } when the tyre should catch; 'burn' { name, byTyre, award, n } when something is lit.
//
// Two-player, taking turns:
//   - watching (props.puppet), nothing here catches by itself: the other phone says what its fire has reached
//     (forceIgnite(n), from net/propSync.js). A lit thing burning down is left to the clock on both phones.
//   - whose fire it is: a fire this phone was told about, or one still burning when the turn passed to this phone
//     (disown()), is not this player's, and neither is anything it spreads to (item.ns). Those score nothing.
const CELL = 8, MAX_BURNING = 36;
const key = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);

export const AWARD_TORCH = { key: 'torched', pts: 60, hit: 'Set it alight!', line: 'Things set alight', group: 'fire', destructive: true };
const MAX_SPREAD_AWARDS = 12;
export const AWARD_SPREAD = { key: 'spread', pts: 25, hit: 'The fire is spreading!', line: 'Fires spread', group: 'fire' };

export class FireSystem {
  constructor(props) {
    this.props = props;
    this.sources = [];
    this.items = [];
    this.grid = new Map();
    this.burning = [];
    this._acc = 0; this._id = 1;
  }

  addSource(x, y, z, r, h = 1.2, name = 'Fire') {
    const s = { x, y, z, r, h, name, on: true, id: 'src' + this._id++ };
    this.sources.push(s);
    return s;
  }

  addFlammable(o) {
    const it = { h: 1.5, secs: 7, name: 'Bush', onLit: null, onBurnt: null, ...o, lit: false, burnt: false, t: 0, spread: false, ns: false, id: 'f' + this._id++ };
    this.items.push(it);
    it.n = this.items.length;          // (its number on the wire: the same thing has the same number on both phones)
    const k = key(it.x, it.z);
    let a = this.grid.get(k); if (!a) this.grid.set(k, a = []);
    a.push(it);
    return it;
  }

  /** Something that can burn has been moved (the loose stuff that is dealt out again each roll). */
  move(it, x, y, z) {
    const a = this.grid.get(key(it.x, it.z));
    if (a) { const i = a.indexOf(it); if (i >= 0) a.splice(i, 1); }
    it.x = x; it.y = y; it.z = z;
    const k = key(x, z);
    let b = this.grid.get(k); if (!b) this.grid.set(k, b = []);
    b.push(it);
  }

  /**
   * Light it (if it can still burn). byTyre: the tyre itself did it (scores more than a fire that spread).
   * from: what it caught from (a burning thing or animal), so that a fire that is not this player's stays not theirs.
   */
  ignite(it, byTyre = false, from = null) {
    const P = this.props, told = !!P._told;
    if (!it || it.lit || it.burnt || it.gone) return false;
    if (P.puppet && !told) return false;                           // (watching: the other phone says when)
    if (!told && this.burning.length >= MAX_BURNING) return false;
    it.lit = true; it.t = 0; it.spread = false;
    it.ns = told || !!(from && from.ns);
    this.burning.push(it);
    if (it.onLit) it.onLit(it);
    // (a fire that runs through a hay shed by itself scores for the first few things it reaches, not all afternoon)
    const scores = !it.ns && (byTyre || (this.spreads = (this.spreads || 0) + 1) <= MAX_SPREAD_AWARDS);
    P._event('burn', { kind: 'fire', id: it.id, n: it.n, name: it.name, byTyre, x: it.x, y: it.y + it.h * 0.5, z: it.z,
      award: scores ? { ...(byTyre ? AWARD_TORCH : AWARD_SPREAD), hit: byTyre ? `Torched ${aOrAn(it.name)}!` : AWARD_SPREAD.hit } : undefined });
    return true;
  }

  /** Two-player, watching: thing number n has caught on the other phone. Returns true if it changed anything here. */
  forceIgnite(n) {
    const it = this.items[n - 1];
    if (!it) return null;
    return this.ignite(it, false);
  }

  /** The turn has passed to this phone: what is burning now was the other player's doing, and so is what it spreads to. */
  disown() { for (const it of this.burning) it.ns = true; }

  _near(x, z, r, fn) {
    const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL);
    for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) {
      const a = this.grid.get(i * 100003 + j);
      if (a) for (const it of a) fn(it);
    }
  }

  update(dt, tyre) {
    const P = this.props;
    // the tyre against everything that is alight, and (once it is alight) against everything that could be
    if (tyre && Number.isFinite(tyre.x)) {
      const foot = tyre.y - tyre.r;
      if (!tyre.onFire) {
        let hit = null;
        for (const s of this.sources) {
          if (!s.on) continue;
          const d = Math.hypot(tyre.x - s.x, tyre.z - s.z);
          if (d < s.r + tyre.r * 0.5 && foot < s.y + s.h && tyre.y + tyre.r > s.y - 0.5) { hit = s; break; }
        }
        if (!hit) for (const it of this.burning) {
          const d = Math.hypot(tyre.x - it.x, tyre.z - it.z);
          if (d < it.r + tyre.r * 0.4 && foot < it.y + it.h) { hit = it; break; }
        }
        if (hit) P._event('ignite', { kind: 'fire', id: hit.id, name: hit.name, x: tyre.x, y: tyre.y, z: tyre.z });
      } else {
        this._near(tyre.x, tyre.z, tyre.r + 3, (it) => {
          if (it.lit || it.burnt || it.gone) return;
          const d = Math.hypot(tyre.x - it.x, tyre.z - it.z);
          if (d < it.r + tyre.r * 0.45 && foot < it.y + it.h && tyre.y + tyre.r > it.y - 0.3) this.ignite(it, true);
        });
      }
    }
    // burning things: burn down, light the neighbours once, go out charred
    let w = 0;
    for (const it of this.burning) {
      it.t += dt;
      if (!it.spread && it.t > 1.4) {
        it.spread = true;
        this._near(it.x, it.z, it.r + 2.6, (o) => {
          if (o !== it && !o.lit && !o.burnt && Math.hypot(o.x - it.x, o.z - it.z) < it.r + o.r + 1.6) this.ignite(o, false, it);
        });
      }
      if (it.t >= it.secs) { it.lit = false; it.burnt = true; if (it.onBurnt) it.onBurnt(it); continue; }
      this.burning[w++] = it;
    }
    this.burning.length = w;
    // flames and smoke (drawn by whoever listens to props.onFx), near the tyre only
    this._acc += dt;
    if (this._acc >= 0.07 && P.onFx) {
      this._acc = 0;
      const fx = Number.isFinite(P._tx) ? P._tx : (tyre ? tyre.x : NaN), fz = Number.isFinite(P._tz) ? P._tz : (tyre ? tyre.z : NaN);
      for (const it of this.burning) {
        const a = Math.random() * 6.283, d = Math.random() * it.r * 0.8;
        P.fx('flame', it.x + Math.cos(a) * d, it.y + Math.random() * it.h * 0.8, it.z + Math.sin(a) * d, 2, 0, it.r);
        if (Math.random() < 0.3) P.fx('smoke', it.x, it.y + it.h, it.z, 1, 0, it.r);
      }
      for (const s of this.sources) {
        if (!s.on) continue;
        if (Number.isFinite(fx) && Math.hypot(s.x - fx, s.z - fz) > 260) continue;
        const a = Math.random() * 6.283, d = Math.random() * s.r * 0.6;
        P.fx('flame', s.x + Math.cos(a) * d, s.y + 0.15 + Math.random() * s.h * 0.5, s.z + Math.sin(a) * d, 1, 0, s.r);
        if (Math.random() < 0.15) P.fx('smoke', s.x, s.y + s.h, s.z, 1, 0, s.r);
      }
    }
  }

  reset() {
    for (const it of this.items) { it.lit = false; it.burnt = false; it.gone = false; it.t = 0; it.ns = false; }
    for (const s of this.sources) s.on = true;
    this.burning.length = 0;
    this.spreads = 0;
  }
}

export function aOrAn(name) {
  const s = String(name || 'thing');
  return (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s.charAt(0).toLowerCase() + s.slice(1);
}
