// Tyre Roll: Awhitu — Google Play Games Services, from the page's side: an optional extra that does nothing at all
// unless the Android app has it built in and set up (window.TyreGames.available(); see tyreroll-android
// GameServices.kt). In a browser, in Node and in the ordinary APK every call here is a no-op.
//
//   const g = new GameServices(window, localStorage)
//   g.start()                       silent sign-in; once signed in, the cloud save is read (see onEvent)
//   g.runDone({ siteId, total, medal, counts })   a spot's leaderboard and its medal achievements
//   g.saved()                       the progress changed: the cloud save is written (at most once a minute; one asked
//                                   for inside the minute is written when it is up, by tick(), or by flush())
//   g.tick()                        every frame (cheap): a save that is due, a cloud save waiting to be put back
//   g.flush()                       the app is going away: write what is waiting now
//   window.tyreGamesEvent = (type, data) => g.onEvent(type, data)
//
// Leaderboards and achievements are named by key ('spot_trig', 'medal_gold', 'medal_gold_trig'); the app looks each
// key up as a string resource (leaderboard_<key>, achievement_<key>) and skips one it has no id for.
import { makeCode, readCode, applyCode, PROGRESS_KEYS } from './progressCode.js';

export const SAVE_EVERY_MS = 60000;
const KEY = /^[a-z0-9_]{1,64}$/;

/** A key the app will look up, or '' (anything but letters, digits and _ is dropped; lower case). */
export function gamesKey(...parts) {
  const k = parts.map((p) => String(p == null ? '' : p).toLowerCase().replace(/[^a-z0-9_]/g, '')).filter(Boolean).join('_');
  return KEY.test(k) ? k : '';
}

/** Has this phone any progress of its own? (A fresh install takes the cloud save; one with progress keeps its own.) */
export function hasProgress(store) {
  for (const k of PROGRESS_KEYS) { try { if (store.getItem(k) != null) return true; } catch (_) { /* (unreadable: say yes, write nothing) */ return true; } }
  return false;
}

export class GameServices {
  /**
   * @param {object} win     window (or a stand-in): its TyreGames bridge, if any
   * @param {object} store   localStorage (or a stand-in)
   * @param {object} [o]
   * @param {function} [o.now]      ms clock
   * @param {function} [o.restored] called after a cloud save was put on this phone (the game reloads)
   * @param {function} [o.canRestore] whether a cloud save may be put back now (not mid-throw); asked again each tick
   */
  constructor(win, store, { now = () => Date.now(), restored = null, canRestore = () => true } = {}) {
    let b = null;
    try { b = win && win.TyreGames && typeof win.TyreGames.available === 'function' && win.TyreGames.available() ? win.TyreGames : null; } catch (_) { b = null; }
    this.b = b;
    this.store = store;
    this.now = now;
    this.restored = restored;
    this.canRestore = canRestore;
    this.due = false;             // a save was asked for inside the minute
    this.waiting = null;          // a cloud save read, to be put back when the game allows
    this.signedIn = false;
    this.lastSave = -Infinity;
    this.stats = { scores: 0, medals: 0, saves: 0, loads: 0, restored: 0, errors: 0 };
  }

  get on() { return !!this.b; }

  _call(f) { if (!this.b) return; try { f(this.b); } catch (e) { this.stats.errors++; } }

  start() { this._call((b) => b.signIn()); }

  /** What the app says back. Everything read from it is checked: it is text from outside the page. */
  onEvent(type, data) {
    if (!this.b || typeof type !== 'string') return;
    const d = typeof data === 'string' ? data : '';
    if (type === 'signedIn') {
      this.signedIn = d === '1';
      if (this.signedIn) { this.stats.loads++; this._call((b) => b.loadSnapshot()); }
    } else if (type === 'snapshot') {
      if (!d || hasProgress(this.store)) return;          // (nothing saved, or this phone has its own: keep it)
      const r = readCode(d);
      if (!r.ok) return;
      this.waiting = r.data;
      this.tick();
    }
  }

  tick() {
    if (!this.b) return;
    if (this.waiting) {
      let ok = false;
      try { ok = !!this.canRestore(); } catch (_) { ok = false; }
      if (ok) {
        const data = this.waiting;
        this.waiting = null;
        if (hasProgress(this.store)) return;        // (progress made meanwhile: this phone's own wins)
        try { applyCode(this.store, data); } catch (_) { this.stats.errors++; return; }
        this.stats.restored++;
        if (this.restored) this.restored();
        return;
      }
    }
    if (this.due && this.now() - this.lastSave >= SAVE_EVERY_MS) this.saved(true);
  }

  flush() { if (this.due) this.saved(true); }

  /** A run has ended. counts: it is one that gives records (no ramps for fun); medal: 'bronze' | 'silver' | 'gold' | null. */
  runDone({ siteId, total, medal = null, counts = true } = {}) {
    if (!this.b || !this.signedIn || !counts) return;
    const board = gamesKey('spot', siteId), score = Math.round(+total);
    if (board && Number.isFinite(score) && score > 0 && score <= 1e9) { this.stats.scores++; this._call((b) => b.submitScore(board, score)); }
    if (medal === 'bronze' || medal === 'silver' || medal === 'gold') {
      for (const k of [gamesKey('medal', medal), gamesKey('medal', medal, siteId)]) if (k) { this.stats.medals++; this._call((b) => b.unlock(k)); }
    }
  }

  /** The progress changed: written to the cloud save, at most once a minute (force: now). */
  saved(force = false) {
    if (!this.b || !this.signedIn) return;
    const t = this.now();
    if (!force && t - this.lastSave < SAVE_EVERY_MS) { this.due = true; return; }
    this.due = false;
    let code;
    try { code = makeCode(this.store); } catch (_) { this.stats.errors++; return; }
    this.lastSave = t;
    this.stats.saves++;
    this._call((b) => b.saveSnapshot(code));
  }

  report() { return { on: this.on, signedIn: this.signedIn, ...this.stats }; }
}
