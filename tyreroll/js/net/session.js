// Two-player game session: who is host, what each player picked, and the hand-shakes that keep both
// games in step. Pure logic over a transport (see transport.js); no DOM, no rendering.
//
// Flow (as the players see it):
//   host: host() -> waits -> other player joins -> host picks the launch spot, then a tyre -> Ready
//   joiner: join(ip) -> picks a tyre -> Ready
//   both ready -> both go to the hilltop and set up their throw
//   each throws when they like; the tyre is held until BOTH have thrown, then both are released together
//   each game simulates its own tyre and streams it to the other, which shows it as a ghost
//   both tyres stopped -> both see both scores -> the host chooses what's next
//     (each phone says when the scores are on its screen ('seen'). The host's choice waits for the other phone's: taking
//      turns, that phone may still be watching its recording of the last go. And a new round that reaches a phone before
//      it has shown the scores is kept, with everything after it, until it has: see _dispatch)
//
// Taking turns (the host's switch): one player throws while the other watches, then they swap.
//   start says who goes first (it alternates each round). A throw goes straight away; when that tyre stops ('done')
//   the turn passes; when the second tyre stops both see the scores.
//
// Messages (JSON objects, field t = type):
//   hello {v,name}  site {siteId}  ready {sel}  unready  start {siteId, sels:{host,join}, round}
//   throw  go {delay}  s {r,k,p,v,q,w,fl,...} (state: see playout.js; r: the round)  ev {k,e,...,r} (something happened)  hit {id} (a target was hit)
//   sb {r, b:[state, ...], e:[event, ...]} (taking turns: states travel a few at a time, with what happened in that time,
//      and must all arrive, in order: the watcher plays a recording)
//   done {result, k} (k: when my tyre stopped, on my clock)  seen {r} (the scores of round r are on my screen)
//   next {action}  chat {text}  bye  p (keep-alive)

import { lookDiff } from '../data/cosmetics.js';
import { SHED_TYRES } from '../game/progression.js';

export const PROTOCOL = 23;     // 23: the magpies are gone (they swooped and took points), and Japan's and Nepal's crows are a kind of their own, so the hill is laid out differently (1.41). 22: Fuji filled from edge to edge: the railway drawn, a station, 209 kickers and ski jumps in the ground, festival, onsen, petrol station, fun park and more (1.29). 21: Kumano remade as Mount Fuji (the Toll Road kept), with the bullet train (1.28). 20: Kumano and Ghandruk rebuilt without terraces, so their ground and what stands on it changed (1.26). 19: the hills planned again, a weaker slope steer, runs called over when out of puff and the tyre settled at the end (1.25). 18: full power is slower, fences give way to every tyre (which breaks differently), the hit assist no longer turns toward things, and the hills were planned again (1.24). 17: the launch and the hit assist changed, and the hills' ramps, hoops and loose stuff were planned again, so the hill is laid out differently (1.23). 16: the launch ramp can be made steeper or shallower ('rl' rides on updates), stone walls and buildings that fall down, the new hills reshaped (1.22). 15: more places (world/areas.js): a spot id may be in another area, and both phones build that hill (1.21). 14: the caves are gone and the farm is filled in, so the hill is laid out differently (1.18, 1.19). 13: traffic, boats and beachgoers; the traffic clock rides on updates ('v') and a wreck is told (1.17). 12: the boosts are gone; a tyre choice carries its look (cosmetics). 11: taking turns, states and events travel in bundles that must arrive ('sb') and 'done' says when; the watcher plays a recording. States say their round; 'seen'. 10: events carry the round they belong to; fire, the plane and the balloon are told too. 9: taking turns, the thrower's phone tells the watcher's what its tyre touched and what broke. 8: updates carry the sender's clock, velocity and spin; events (bounces, awards) travel too. 7: loose stuff dealt out again each roll (the seed comes with the round), more fences and trees. 6: the night stage, bulls, turbines and the rest (the world changed). 5: fire, caves, five more stages. 4: taking turns, chat. 3: boosts (gone in 12). 2: launch ramps, the Big Air stage, pressure and wheel weights
const okNum = (v, max) => (typeof v === 'number' && v >= 0 ? Math.min(max, v) : 0);              // a count or a measure from the network: 0..max
const okText = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const okName = (v) => typeof v === 'string' && v.length > 0 && v.length <= 40;                   // the id of a spot
const okScore = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e7, v)) : 0);   // a score: it can be below zero
// an id from the network: a word, and not the name of something every object has ('constructor' found a "tyre")
const okId = (v) => typeof v === 'string' && /^[\w-]+$/.test(v) && !(v in Object.prototype);
const okSel = (sel) => !!sel && typeof sel === 'object' && okId(sel.tyreId) && (sel.rimId === undefined || okId(sel.rimId));   // a tyre choice (cleanSel makes it safe)
const okTime = (k) => (typeof k === 'number' && Number.isFinite(k) && k >= 0 && k <= 4e9 ? [k] : []);   // a clock reading from the network, if it is one
export const PACK_MAX = 16;     // the most states one bundle may carry
export const EV_MAX = 24;       // the most events one bundle may carry
const EV_NUMBERS = 600;         // ...and about how many numbers (a contact event is up to 192 of them): a message stays under about 8 kB
/**
 * How long the host's choice waits for the other phone to show the scores. (A phone still watching a long go, a long
 * way behind, can take longer: the next round is then kept for it until it has shown them.)
 */
export const NEXT_WAIT_MS = 35000;
/** How long the scores are on a phone's screen (counted in frames drawn) before it says it has shown them. */
export const CARD_MS = 2500;
/** How many messages a phone keeps while it finishes watching, before it lets them through as they are. */
export const HELD_MAX = 4096;
const PING_MS = 2000, DEAD_MS = 20000, GO_DELAY_MS = 1200;   // 20 s of silence before giving up (a glance at another app is fine)

export const CHAT_MAX = 120;
/** A chat message as it travels: one line of plain text, or '' if there is nothing to say. */
export function cleanChat(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
}

/** A tyre choice as it travels between phones: only known fields, with sane values. */
export function cleanSel(sel) {
  const out = { tyreId: String(sel.tyreId).slice(0, 32), sizeIndex: Math.min(31, Math.max(0, sel.sizeIndex | 0)), rimId: String(sel.rimId || 'none').slice(0, 32) };
  if (Number.isFinite(sel.psi)) out.psi = Math.min(1.6, Math.max(0.33, +sel.psi));           // pressure, as a fraction of the usual
  const w = sel.weights;
  if (w && ['balanced', 'lopsided', 'wobble'].includes(w.kind) && Number.isFinite(w.amount)) out.weights = { kind: w.kind, amount: Math.min(0.6, Math.max(0, +w.amount)) };
  const look = sel.look && typeof sel.look === 'object' && !Array.isArray(sel.look) ? lookDiff(sel.look) : null;   // only real items (js/data/cosmetics.js)
  if (look && Object.keys(look).length) out.look = look;
  // which shed tyre (a shed tyre's wheel can be a glTF model: render/wheelMesh.js), only one that exists
  if (typeof sel.shedId === 'string' && SHED_TYRES.some((t) => t.id === sel.shedId)) out.shedId = sel.shedId;
  return out;
}

export class Session {
  /**
   * @param transport from createTransport()
   * @param cb callbacks: onPeer(joined:boolean), onPhase(phase), onSite(siteId), onStartAim({siteId, mine, theirs, round}),
   *   (onStartAim also gets turns and myTurn; onTurn(mine:boolean, theirResult|null) when the turn passes; onChat(text))
   *   onPeerReady(sel|null), onPeerThrown(), onGo(delayMs), onPeerState(s), onPeerHit(id), onPeerDone(result),
   *   onBothDone({mine, theirs}), onNext(action), onClosed(reason)
   */
  constructor(transport, cb = {}, opts = {}) {
    this.t = transport;
    this.cb = cb;
    this.name = opts.name || '';
    this.now = opts.now || (() => Date.now());
    this.setTimer = opts.setTimeout || ((f, ms) => setTimeout(f, ms));
    this.setIntervalFn = opts.setInterval || ((f, ms) => setInterval(f, ms));
    this.clearIntervalFn = opts.clearInterval || ((h) => clearInterval(h));
    this.role = null;            // 'host' | 'join'
    this.connected = false;
    this.phase = 'idle';         // idle | waiting | setup | aim | run | results
    this.siteId = null;
    this.ramps = false;          // the host's "Ramps" switch for this spot
    this.turns = false;          // the host's "Take turns" switch (the game's own switch starts switched on)
    this.turn = null;            // taking turns: 'mine' | 'theirs' (null when both throw together)
    this.round = 0;
    this.mine = { sel: null, thrown: false, done: null, seen: false };       // seen: the scores are on my screen
    this.theirs = { sel: null, thrown: false, done: null, seen: false, name: '' };
    this._lastRx = 0;
    this._ping = null;
    this._goSent = false;
    this._pack = [];             // taking turns: states waiting to travel together
    this._evs = [];              // ...and what happened in that time
    this._evSize = 0;
    this._flushK = NaN;          // the stamp of the last state that went / of the last one given
    this._lastK = NaN;
    this._resultsAt = 0;         // when the scores came up
    this._wantNext = null;       // host: what was chosen, waiting for the other phone to have shown the scores
    this._held = null;           // a new round that came before I had shown the scores, and everything after it
    this._noHold = false;        // ...unless that grew too long this round
    this._cardLeft = 0;          // how much longer the scores must be on my screen before I say they have been shown
    this.stats = { wrongVersion: 0, stale: 0 };   // messages not acted on: they spoke another version / they were events from another round
    transport.onOpen = (addr) => this._onOpen(addr);
    transport.onMessage = (m) => this._onMessage(m);
    transport.onClose = (reason) => this._onClose(reason);
  }

  get isHost() { return this.role === 'host'; }
  get active() { return this.connected; }

  async host(port) {
    this.role = 'host';
    this._setPhase('waiting');
    return this.t.host(port);
  }

  async join(ip, port) {
    this.role = 'join';
    this._setPhase('waiting');
    await this.t.join(ip, port);
  }

  /** Host only: the launch spot for this round. */
  setSite(siteId, ramps = false, turns = this.turns) {
    if (!this.isHost) return;
    this.siteId = siteId;
    this.ramps = !!ramps;
    this.turns = !!turns;
    this._send({ t: 'site', siteId, ramps: this.ramps, turns: this.turns });
    this._maybeStart();
  }

  /** I have picked my tyre: sel = { tyreId, sizeIndex, rimId }. */
  setReady(sel) {
    this.mine.sel = cleanSel(sel);
    this._send({ t: 'ready', sel: this.mine.sel });
    this._maybeStart();
  }

  /** I went back to change my tyre. */
  setUnready() {
    this.mine.sel = null;
    this._send({ t: 'unready' });
  }

  /** I have thrown: my tyre is held until the other player throws too. */
  throwNow() {
    if (this.mine.thrown) return;
    if (this.turns) {
      // taking turns: it goes straight away, if it is my turn
      if (this.turn !== 'mine' || (this.phase !== 'aim' && this.phase !== 'run')) return;
      this.mine.thrown = true;
      this._send({ t: 'throw' });
      this._go(0);
      return;
    }
    if (this.phase !== 'aim') return;
    this.mine.thrown = true;
    this._send({ t: 'throw' });
    this._maybeGo();
  }

  /** Say something to the other player (any time while connected). Returns what was sent ('' if nothing). */
  sendChat(text) {
    const clean = cleanChat(text);
    if (!clean || !this.connected) return '';
    this._send({ t: 'chat', text: clean });
    return clean;
  }

  /**
   * Where my tyre is. Both at once, it goes straight away on the path that may lose it (the next one replaces it).
   * Taking turns, the watcher plays a recording and needs every one: `pack` of them travel together on the path that
   * must arrive (1: this one goes now, with any that were waiting). sendMs: how often they are meant to be made. A
   * phone whose frames are long makes them less often, so a bundle is also closed when waiting for one more would
   * make it late (the time is read from the states' own stamps).
   */
  sendState(s, pack = 1, sendMs = 0) {
    if (!(this.phase === 'aim' || this.phase === 'run' || this.phase === 'results')) return;
    if (!this.turns) { this._send({ t: 's', r: this.round, ...s }); return; }
    const n = Math.min(PACK_MAX, Math.max(1, pack | 0)), k = s.k;
    this._pack.push(s);
    // (late: by the time the next one is made, at the rate they are coming, this bundle would span half as much again as it is meant to)
    const late = sendMs > 0 && (k - this._flushK) + Math.min(1000, k - this._lastK) > n * sendMs * 1.5;
    this._lastK = k;
    if (this._pack.length >= n || late) this.flushState();
  }
  flushState() {
    if (!this._pack.length && !this._evs.length) return;
    const b = this._pack, e = this._evs;
    this._pack = []; this._evs = []; this._evSize = 0;
    if (b.length) this._flushK = b[b.length - 1].k;
    const m = { t: 'sb', r: this.round, b };
    if (e.length) m.e = e;
    this._send(m);
  }
  /**
   * Something happened to my tyre (a bounce, an award...): must arrive, and carries my clock. Taking turns it travels
   * with the states of that moment, in one message (a relayed game pays the public brokers by the message).
   */
  sendEvent(ev) {
    if (!(this.phase === 'run' || this.phase === 'results')) return;
    if (!this.turns) { this._send({ t: 'ev', ...ev, r: this.round }); return; }
    this._evs.push(ev);
    this._evSize += Array.isArray(ev.c) ? ev.c.length : Array.isArray(ev.a) ? ev.a.length + 4 : 8;
    if (this._evs.length >= EV_MAX || this._evSize >= EV_NUMBERS) this.flushState();
  }
  // (k: when it happened on my clock, so the other phone can act on it when its picture of my tyre gets there)
  sendHit(id, k) { const m = { t: 'hit', id }; if (Number.isFinite(k)) m.k = k; this._send(m); }

  /** My tyre has stopped. result = { total, headline, distance, ... } (small, plain data). k: when, on my clock. */
  finish(result, k) {
    if (this.mine.done) return;
    this.mine.done = result || { total: 0 };
    this.flushState();          // (the recording of my go is complete before the news that it is over)
    const m = { t: 'done', result: this.mine.done };
    if (Number.isFinite(k)) m.k = k;
    this._send(m);
    if (this.turns && this.turn === 'mine' && !this.theirs.thrown) { this.turn = 'theirs'; this._call('onTurn', false, null); }
    this._maybeResults();
  }

  /** The scores of this round are on my screen (the game says so: taking turns, that is after the recording has played out). */
  /**
   * The game: the scores have just gone up on my screen. The other phone is told once they have been up for CARD_MS
   * of frames drawn (frame(), below), so a host that was quicker does not whisk them away; time in which the page
   * drew nothing is not time anybody had to read them.
   */
  scoresShown() { if (this.phase === 'results' && !this.mine.seen) this._cardLeft = CARD_MS; }
  /** The game, every frame it draws: dtMs since the last one. */
  frame(dtMs) {
    if (!(this._cardLeft > 0)) return;
    this._cardLeft -= Math.max(0, Math.min(100, dtMs));
    if (!(this._cardLeft > 0)) { this._cardLeft = 0; this.seen(); }
  }
  /** The scores of this round have been on my screen long enough (see scoresShown): said once. */
  seen() {
    if (this.phase !== 'results' || this.mine.seen) return;
    this.mine.seen = true;
    this._send({ t: 'seen', r: this.round });
    this._release();
  }

  /**
   * Host only: what happens after the results: 'again' (same spot and tyres), 'garage' (change tyres), 'sites' (new spot).
   * Returns false if it is waiting for the other phone to show the scores (onNextWaiting(true); it goes by itself when
   * that phone says so, or after NEXT_WAIT_MS, and a later choice replaces this one).
   */
  next(action) {
    if (!this.isHost || !this.connected) return false;
    if (this.phase === 'results' && !this.theirs.seen && this.now() - this._resultsAt < NEXT_WAIT_MS) {
      const was = this._wantNext;
      this._wantNext = action;
      if (was === null) this._call('onNextWaiting', true);
      return false;
    }
    this._doNext(action);
    return true;
  }
  _doNext(action) {
    if (this._wantNext !== null) { this._wantNext = null; this._call('onNextWaiting', false); }
    this._send({ t: 'next', action });
    this._applyNext(action);
  }

  leave() {
    this._send({ t: 'bye' });
    this._stop();
    try { this.t.close(); } catch (e) { /* ignore */ }
    this.connected = false;
    this._setPhase('idle');
  }

  // ---- internals -------------------------------------------------------------------------------
  // Every message carries the version as `pv`, so one from another build is never half-understood. (Not `v`: that is
  // the velocity in a tyre update. `hello` also says it as `v`, which is where builds before 1.16 look.)
  _send(m) {
    if (!this.connected) return;
    // (taking turns: whatever was waiting to travel together goes first, so nothing overtakes it. Not for a keep-alive)
    if ((this._pack.length || this._evs.length) && m.t !== 'sb' && m.t !== 'p') this.flushState();
    m.pv = PROTOCOL; this.t.send(m);
  }
  _call(name, ...args) { const f = this.cb[name]; if (f) try { return f(...args); } catch (e) { console.error(e); } return undefined; }
  _setPhase(p) { if (this.phase !== p) { this.phase = p; this._call('onPhase', p); } }

  _onOpen() {
    this.connected = true;
    this._lastRx = this.now();
    this._send({ t: 'hello', v: PROTOCOL, name: this.name });
    this._ping = this.setIntervalFn(() => {
      if (!this.connected) return;
      this._send({ t: 'p' });
      if (this.now() - this._lastRx > DEAD_MS) { this._onClose('the other player stopped responding'); return; }
      if (this._wantNext !== null && this.now() - this._resultsAt >= NEXT_WAIT_MS) this._doNext(this._wantNext);
    }, PING_MS);
    this._resetRound(true);
    this._setPhase('setup');
    this._call('onPeer', true);
    if (this.isHost && this.siteId) this._send({ t: 'site', siteId: this.siteId, ramps: this.ramps });
  }

  _stop() { if (this._ping) { this.clearIntervalFn(this._ping); this._ping = null; } }

  _onClose(reason) {
    if (!this.connected) return;
    this.connected = false;
    this._stop();
    this._wantNext = null; this._held = null;
    try { this.t.close(); } catch (e) { /* ignore */ }
    this._setPhase('idle');
    this._call('onClosed', reason || 'connection lost');
  }

  _resetRound(all) {
    this.mine.thrown = false; this.mine.done = null;
    this.theirs.thrown = false; this.theirs.done = null;
    this.mine.seen = false; this.theirs.seen = false;
    this._goSent = false;
    this._pack.length = 0; this._evs.length = 0; this._evSize = 0; this._flushK = NaN; this._lastK = NaN;
    this._wantNext = null; this._noHold = false; this._cardLeft = 0;
    this.turn = null;
    if (all) { this.mine.sel = null; this.theirs.sel = null; }
  }

  _maybeStart() {
    if (!this.isHost || !this.connected || this.phase !== 'setup') return;
    if (!this.siteId || !this.mine.sel || !this.theirs.sel) return;
    this.round += 1;
    // taking turns: the host goes first in the first round, then they alternate
    const msg = { t: 'start', siteId: this.siteId, ramps: this.ramps, sels: { host: this.mine.sel, join: this.theirs.sel }, round: this.round,
      turns: this.turns, first: this.round % 2 ? 'host' : 'join', seed: 1 + Math.floor(Math.random() * 0x7ffffffe) };
    this._send(msg);
    this._startAim(msg);
  }

  _startAim(msg) {
    this.siteId = msg.siteId;
    this.ramps = !!msg.ramps;
    this.round = msg.round | 0;
    this._resetRound(false);
    this.turns = !!msg.turns;
    this.turn = this.turns ? ((msg.first === 'join' ? 'join' : 'host') === this.role ? 'mine' : 'theirs') : null;
    const mine = this.isHost ? msg.sels.host : msg.sels.join;
    const theirs = this.isHost ? msg.sels.join : msg.sels.host;
    this.mine.sel = mine; this.theirs.sel = theirs;
    this._setPhase('aim');
    this._call('onStartAim', { siteId: msg.siteId, ramps: this.ramps, mine, theirs, round: this.round, turns: this.turns, myTurn: this.turn === 'mine', seed: (msg.seed >>> 0) || 1 });
  }

  _maybeGo() {
    if (!this.isHost || this._goSent || this.phase !== 'aim') return;
    if (!this.mine.thrown || !this.theirs.thrown) return;
    this._goSent = true;
    this._send({ t: 'go', delay: GO_DELAY_MS });
    this._go(GO_DELAY_MS);
  }

  _go(delay) {
    this._setPhase('run');
    this._call('onGo', typeof delay === 'number' && delay > 0 ? Math.min(5000, delay) : 0);
  }

  _maybeResults() {
    if (this.phase !== 'run' || !this.mine.done || !this.theirs.done) return;
    this._resultsAt = this.now();
    this._setPhase('results');
    this._call('onBothDone', { mine: this.mine.done, theirs: this.theirs.done });
  }

  _applyNext(action) {
    if (action === 'again') {
      if (!this.mine.sel || !this.theirs.sel || !this.siteId) return;
      if (this.isHost) {
        this._setPhase('setup');
        this._maybeStart();
      }
      return;                       // the joiner waits for the host's 'start'
    }
    this._resetRound(true);
    if (action === 'sites' && this.isHost) this.siteId = null;
    this._setPhase('setup');
    this._call('onNext', action);
  }

  _onMessage(m) {
    this._lastRx = this.now();
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      this.theirs.name = typeof m.name === 'string' ? m.name.slice(0, 24) : '';
      if (m.v !== PROTOCOL) {
        // Two versions cannot play each other: say which phone needs the update and stop here, rather than start a
        // game in which one side's messages mean nothing to the other.
        const theirs = Number.isInteger(m.v) && m.v > 0 && m.v < 1e6 ? m.v : 0;
        const theirsIsOlder = theirs < PROTOCOL;
        this._call('onVersionMismatch', { theirs, mine: PROTOCOL, theirsIsOlder });
        this._send({ t: 'bye' });
        this._onClose(theirsIsOlder ? 'the other phone has an older version of the game. Update the game on that phone' : 'this phone has an older version of the game. Update the game on this phone');
      }
      return;
    }
    if (m.pv !== PROTOCOL) { this.stats.wrongVersion++; return; }
    this._dispatch(m);
  }

  // The host starts the next round when the other phone has said the scores are up, or after waiting long enough. In
  // that second case the new round can reach a phone that is still watching its recording of the last go. Acted on
  // there and then, the new round's updates would go into the old recording and be thrown away with it. So from that
  // 'start' (or 'next') on, everything is kept, in order, until the game has shown the scores (seen()).
  _dispatch(m) {
    if (this._held) {
      if (m.t === 'p') return;
      if (m.t !== 'chat' && m.t !== 'bye') {
        this._held.push(m);
        if (this._held.length > HELD_MAX) { this._noHold = true; this._release(); }      // (something is wrong at one end: let it through as it is)
        return;
      }
    } else if (!this.isHost && this.phase === 'results' && !this.mine.seen && !this._noHold && (m.t === 'start' || m.t === 'next')) { this._held = [m]; return; }
    this._handle(m);
  }
  _release() {
    const h = this._held;
    if (!h) return;
    this._held = null;
    for (let i = 0; i < h.length; i++) { if (this._held) this._held.push(h[i]); else this._dispatch(h[i]); }
  }

  _handle(m) {
    switch (m.t) {
      case 'site':
        if (!this.isHost && okName(m.siteId)) { this.siteId = m.siteId; this.ramps = !!m.ramps; this.turns = !!m.turns; this._call('onSite', m.siteId, this.ramps); }
        break;
      case 'ready':
        if (okSel(m.sel)) {
          this.theirs.sel = cleanSel(m.sel);
          this._call('onPeerReady', this.theirs.sel);
          this._maybeStart();
        }
        break;
      case 'unready':
        // (only where a tyre is being chosen. At the scores it would leave "Again!" with nothing to start)
        if (this.phase !== 'setup') { this.stats.stale++; break; }
        this.theirs.sel = null;
        this._call('onPeerReady', null);
        break;
      case 'start':
        // (only the round after this one, from the tyre shed or the scores; both choices are cleaned as 'ready' cleans one)
        if (!this.isHost && (this.phase === 'setup' || this.phase === 'results') && Number.isInteger(m.round) && m.round > this.round && m.round < 1e6
          && okName(m.siteId) && okSel(m.sels && m.sels.host) && okSel(m.sels && m.sels.join)) {
          m.sels = { host: cleanSel(m.sels.host), join: cleanSel(m.sels.join) };
          this._startAim(m);
        }
        break;
      case 'throw':
        if (this.turns) {
          if (this.turn === 'theirs' && !this.theirs.thrown && (this.phase === 'aim' || this.phase === 'run')) {
            this.theirs.thrown = true;
            this._setPhase('run');
            this._call('onPeerThrown');
          }
        } else if (this.phase === 'aim' && !this.theirs.thrown) { this.theirs.thrown = true; this._call('onPeerThrown'); this._maybeGo(); }
        break;
      case 'go':
        if (!this.isHost && this.phase === 'aim') this._go(m.delay);
        break;
      case 's':
        // (r: the round it was made in. Their tyre lying where it stopped last round is not where it is in this one)
        if (m.r !== this.round) { this.stats.stale++; break; }
        this._call('onPeerState', m);
        break;
      case 'sb': {
        // (taking turns only; oldest first. Each state is checked where it is used: playout.js cleanSample, and each
        // event in playout.js cleanEvent. The events go first: they are waiting when the picture gets to their moment)
        const b = m.b === undefined ? [] : m.b, e = m.e === undefined ? [] : m.e;
        if (!this.turns || m.r !== this.round || !Array.isArray(b) || !Array.isArray(e) || b.length > PACK_MAX || e.length > EV_MAX || b.length + e.length < 1) { this.stats.stale++; break; }
        if (this.phase === 'run' || this.phase === 'results' || this.phase === 'aim') for (let i = 0; i < e.length; i++) { const ev = e[i]; if (ev && typeof ev === 'object') { ev.r = m.r; this._call('onPeerEvent', ev); } }
        if (b.length) this._call('onPeerStates', b);
        break;
      }
      case 'ev':
        // (r: the round it happened in. One left over from the last round would be acted on in this one: on the hill
        // as it is now, and at the wrong moment, because each round's clock starts again)
        if (m.r !== this.round) { this.stats.stale++; break; }
        if (this.phase === 'run' || this.phase === 'results' || this.phase === 'aim') this._call('onPeerEvent', m);
        break;
      case 'hit':
        if (typeof m.id === 'string' && /^[\w-]{1,24}$/.test(m.id)) this._call('onPeerHit', m.id, ...okTime(m.k));
        break;
      case 'chat': {
        const text = cleanChat(m.text);
        if (text) this._call('onChat', text);
        break;
      }
      case 'done':
        if (!this.theirs.done && !(this.turns && !this.theirs.thrown)) {
          const r = m.result && typeof m.result === 'object' ? m.result : {};
          this.theirs.done = { total: Math.round(okScore(r.total)), headline: okText(r.headline, 80), distance: okNum(r.distance, 1e6),
            topSpeed: okNum(r.topSpeed, 1e4), targets: Math.round(okNum(r.targets, 1e4)), tyreName: okText(r.tyreName, 60) };
          this._call('onPeerDone', this.theirs.done, ...okTime(m.k));
          if (this.turns && this.turn === 'theirs' && !this.mine.thrown) { this.turn = 'mine'; this._call('onTurn', true, this.theirs.done); }
          this._maybeResults();
        }
        break;
      case 'seen':
        if (m.r !== this.round || this.phase !== 'results') { this.stats.stale++; break; }
        this.theirs.seen = true;
        if (this._wantNext !== null) this._doNext(this._wantNext);
        break;
      case 'next':
        if (!this.isHost && ['again', 'garage', 'sites'].includes(m.action)) this._applyNext(m.action);
        break;
      case 'bye':
        this._onClose('the other player left');
        break;
      default: break;
    }
  }
}
