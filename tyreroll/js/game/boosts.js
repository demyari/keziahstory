// Boosts: one-shot helpers bought with credits and fired during a run. No DOM and no rendering in here.
//
//   wallet = new Wallet()                     credits and the boosts in hand, kept in localStorage
//   wallet.earn(n) / buy(id) / take(id) / count(id)
//   creditsFor(total, { personalBest, won })  what a finished run pays
//   runner = new BoostRunner(body, { terrain, targets, scoring, onFx })
//   runner.use(id) -> bool                    fire one (at most MAX_PER_RUN a run)
//   runner.update(dt)                         every frame while the tyre is running
//   runner.onBodyEvent(type, data)            pass TyreBody events through (the springs need the landings)
//
// A boost only ever touches the player's own tyre, so in a two-player game each phone runs its own and the other
// one simply sees the result in the tyre's stream.

export const MAX_PER_RUN = 3;
export const START_CREDITS = 6;

export const BOOSTS = [
  { id: 'shove', name: 'Shove', icon: '💨', price: 2, blurb: 'A push forward' },
  { id: 'hop', name: 'Hop', icon: '🦘', price: 2, blurb: 'Jump, even mid-air' },
  { id: 'standup', name: 'Get up', icon: '🙃', price: 2, blurb: 'Back on its tread' },
  { id: 'spring', name: 'Springs', icon: '🌀', price: 3, blurb: '3 huge bounces', count: 3 },
  { id: 'feather', name: 'Feather', icon: '🪶', price: 3, blurb: 'Float for 5 s', time: 5 },
  { id: 'magnet', name: 'Hoop magnet', icon: '🧲', price: 3, blurb: 'Pulls to the next hoop', time: 6 },
  { id: 'gold', name: 'Gold rush', icon: '🪙', price: 3, blurb: 'Hits pay double, 10 s', time: 10 },
  { id: 'rocket', name: 'Rocket', icon: '🚀', price: 4, blurb: '3 s of thrust', time: 3 },
];
export const boostById = (id) => BOOSTS.find((b) => b.id === id) || null;

/** Credits for a finished run: one per 300 points (20 at most), two more for a personal best, two for beating the other player. */
export function creditsFor(total, { personalBest = false, won = false } = {}) {
  const t = Number.isFinite(total) ? Math.max(0, total) : 0;
  return Math.min(20, Math.floor(t / 300)) + (personalBest && t > 0 ? 2 : 0) + (won ? 2 : 0);
}

const KEY = 'tyreroll.wallet.v1';
const defaultStore = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: keep it in memory */ } },
};

export class Wallet {
  constructor(store = defaultStore) {
    this.store = store;
    this.onChange = null;
    let d = null;
    try { d = store.get(KEY); } catch (e) { /* unreadable storage: start afresh */ }
    const ok = d && typeof d === 'object';
    this.credits = ok && Number.isFinite(d.credits) ? Math.max(0, Math.floor(d.credits)) : START_CREDITS;
    this.inv = {};
    for (const b of BOOSTS) {
      const n = ok && d.inv ? d.inv[b.id] : 0;
      this.inv[b.id] = Number.isFinite(n) ? Math.max(0, Math.min(99, Math.floor(n))) : 0;
    }
  }

  _changed() {
    try { this.store.set(KEY, { credits: this.credits, inv: this.inv }); } catch (e) { /* keep it in memory */ }
    if (this.onChange) try { this.onChange(this); } catch (e) { console.error(e); }
  }

  count(id) { return this.inv[id] || 0; }
  get held() { return BOOSTS.reduce((a, b) => a + this.count(b.id), 0); }
  canBuy(id) { const b = boostById(id); return !!b && this.credits >= b.price && this.count(id) < 99; }

  earn(n) {
    n = Math.max(0, Math.floor(n) || 0);
    if (!n) return 0;
    this.credits += n;
    this._changed();
    return n;
  }

  buy(id) {
    if (!this.canBuy(id)) return false;
    this.credits -= boostById(id).price;
    this.inv[id] += 1;
    this._changed();
    return true;
  }

  /** Use one up. */
  take(id) {
    if (!(this.count(id) > 0)) return false;
    this.inv[id] -= 1;
    this._changed();
    return true;
  }
}

const G = 9.81;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class BoostRunner {
  /**
   * @param body TyreBody
   * @param o { terrain (heightAt), targets ({ list:[{x,y,z,air,taken,takenBy}] }), scoring ({ boostMult }),
   *            onFx(kind, data) for sparks and sounds: 'use' {id}, 'thrust' {dx,dz}, 'spring' {left}, 'end' {id} }
   */
  constructor(body, o = {}) {
    this.body = body;
    this.terrain = o.terrain || null;
    this.targets = o.targets || null;
    this.scoring = o.scoring || null;
    this.onFx = o.onFx || null;
    this.used = 0;
    this.cool = 0;
    this.t = { rocket: 0, feather: 0, magnet: 0, gold: 0 };
    this.springs = 0;
    this.dir = { x: 0, z: -1 };            // last direction of travel along the ground
    const v = body.velocity;
    if (v && Math.hypot(v.x, v.z) > 0.3) this._track();
  }

  get left() { return MAX_PER_RUN - this.used; }

  _fx(kind, data) { if (this.onFx) try { this.onFx(kind, data || {}); } catch (e) { console.error(e); } }

  _track() {
    const b = this.body, s = Math.hypot(b.vx, b.vz);
    if (s > 1) { this.dir.x = b.vx / s; this.dir.z = b.vz / s; }
  }

  canUse(id) {
    const b = this.body;
    if (!boostById(id) || this.used >= MAX_PER_RUN || this.cool > 0) return false;
    if (b.waterState === 'sunk') return false;
    if (this.t[id] > 0 || (id === 'spring' && this.springs > 0)) return false;       // already running
    return true;
  }

  /** Fire a boost. Returns false (and changes nothing) if it cannot be used right now. */
  use(id) {
    if (!this.canUse(id)) return false;
    const b = this.body, d = this.dir;
    this._track();
    const hs = Math.hypot(b.vx, b.vz);
    switch (id) {
      case 'shove':
        b.kick(d.x * 7, 0.6, d.z * 7);
        break;
      case 'hop':
        b.kick(0, 6.5 - Math.min(0, b.vy), 0);           // a falling tyre gets its fall cancelled as well
        break;
      case 'standup':
        b.standUp(d.x, d.z, Math.max(hs, 5), this.terrain ? this.terrain.heightAt(b.px, b.pz) : NaN);
        break;
      case 'spring':
        this.springs = boostById(id).count;
        if (b.groundContact) b.kick(0, 5.5 - Math.min(0, b.vy), 0);    // pop off the ground to get the first one going
        break;
      case 'feather': case 'magnet': case 'gold': case 'rocket':
        this.t[id] = boostById(id).time;
        break;
      default: return false;
    }
    this.used += 1;
    this.cool = 0.4;
    this._apply();
    this._fx('use', { id });
    return true;
  }

  /** TyreBody events: a landing while the springs are on throws the tyre back up at least as high as it fell. */
  onBodyEvent(type, data) {
    if (type !== 'bounce' || this.springs <= 0) return;
    const b = this.body;
    const up = clamp(Math.sqrt(2 * G * Math.max(0.5, (data && data.height) || 0)) * 1.1, 6, 13);
    b.kick(0, up - b.vy, 0);
    this.springs -= 1;
    this._fx('spring', { left: this.springs });
    if (this.springs === 0) this._fx('end', { id: 'spring' });
  }

  /** Every frame of the run. */
  update(dt) {
    this.cool = Math.max(0, this.cool - dt);
    this._track();
    for (const id of Object.keys(this.t)) {
      if (this.t[id] > 0) {
        this.t[id] -= dt;
        if (this.t[id] <= 0) { this.t[id] = 0; this._fx('end', { id }); }
      }
    }
    this._apply();
    if (this.t.rocket > 0) this._fx('thrust', { dx: this.dir.x, dz: this.dir.z });
  }

  /** Set the body's extra acceleration, gravity scale and the score multiplier from whatever is running. */
  _apply() {
    const b = this.body, d = this.dir;
    let ax = 0, ay = 0, az = 0;
    if (this.t.rocket > 0) { ax += d.x * 13; az += d.z * 13; ay += 2.5; }
    if (this.t.magnet > 0) {
      const tg = this._nearestHoop();
      if (tg) {
        // steer: accelerate toward the velocity that points at the hoop
        const ex = tg.x - b.px, ey = tg.air ? tg.y - b.py : 0, ez = tg.z - b.pz;
        const dist = Math.hypot(ex, ey, ez) || 1;
        const want = Math.max(8, Math.hypot(b.vx, b.vz));
        let mx = (ex / dist * want - b.vx) * 2.5, my = tg.air ? (ey / dist * want - b.vy) * 2.5 + G * 0.6 : 0, mz = (ez / dist * want - b.vz) * 2.5;
        const ml = Math.hypot(mx, my, mz);
        if (ml > 18) { mx *= 18 / ml; my *= 18 / ml; mz *= 18 / ml; }
        ax += mx; ay += Math.max(0, my); az += mz;
      }
    }
    b.boostAx = ax; b.boostAy = ay; b.boostAz = az;
    b.gScale = this.t.feather > 0 ? 0.25 : 1;
    if (this.scoring) this.scoring.boostMult = this.t.gold > 0 ? 2 : 1;
  }

  _nearestHoop() {
    const list = this.targets && this.targets.list;
    if (!list || !list.length) return null;
    const b = this.body, d = this.dir;
    let best = null, bd = 220;
    for (const t of list) {
      if (t.taken && t.takenBy !== 'other') continue;          // one the other player took still scores for me
      const ex = t.x - b.px, ez = t.z - b.pz, dist = Math.hypot(ex, ez);
      if (dist < 1.5) continue;
      const ahead = (ex * d.x + ez * d.z) / dist;
      if (ahead < -0.2) continue;                               // behind me
      const cost = dist * (1.6 - ahead * 0.6);
      if (cost < bd) { bd = cost; best = t; }
    }
    return best;
  }

  /** Stop everything (end of the run). */
  stop() {
    for (const id of Object.keys(this.t)) this.t[id] = 0;
    this.springs = 0;
    this._apply();
  }

  /** What is running, for the HUD: [{ id, left (s or bounces) }]. */
  active() {
    const out = [];
    for (const id of Object.keys(this.t)) if (this.t[id] > 0) out.push({ id, left: this.t[id] });
    if (this.springs > 0) out.push({ id: 'spring', left: this.springs });
    return out;
  }
}
