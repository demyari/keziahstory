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
//
// Taking turns (the host's switch): one player throws while the other watches, then they swap.
//   start says who goes first (it alternates each round). A throw goes straight away; when that tyre stops ('done')
//   the turn passes; when the second tyre stops both see the scores.
//
// Messages (JSON objects, field t = type):
//   hello {v,name}  site {siteId}  ready {sel}  unready  start {siteId, sels:{host,join}, round}
//   throw  go {delay}  s {k,p,v,q,w,fl,...} (state: see playout.js)  ev {k,e,...} (something happened)  hit {id} (a target was hit)  boost {id} (a boost was fired)
//   sb {b:[state, ...]} (taking turns: states travel a few at a time and must all arrive, in order: the watcher plays a recording)
//   done {result, k} (k: when my tyre stopped, on my clock)
//   next {action}  chat {text}  bye  p (keep-alive)

export const PROTOCOL = 11;     // 11: taking turns, states travel in bundles that must arrive ('sb') and 'done' says when; the watcher plays a recording. 10: events carry the round they belong to; fire, the plane and the balloon are told too. 9: taking turns, the thrower's phone tells the watcher's what its tyre touched and what broke. 8: updates carry the sender's clock, velocity and spin; events (bounces, awards) travel too. 7: loose stuff dealt out again each roll (the seed comes with the round), more fences and trees. 6: the night stage, bulls, turbines and the rest (the world changed). 5: fire, caves, five more stages. 4: taking turns, chat. 3: boosts. 2: launch ramps, the Big Air stage, pressure and wheel weights
const okTime = (k) => (typeof k === 'number' && Number.isFinite(k) && k >= 0 && k <= 4e9 ? [k] : []);   // a clock reading from the network, if it is one
export const PACK_MAX = 16;     // the most states one bundle may carry
const PING_MS = 2000, DEAD_MS = 20000, GO_DELAY_MS = 1200;   // 20 s of silence before giving up (a glance at another app is fine)

export const CHAT_MAX = 120;
/** A chat message as it travels: one line of plain text, or '' if there is nothing to say. */
export function cleanChat(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
}

/** A tyre choice as it travels between phones: only known fields, with sane values. */
export function cleanSel(sel) {
  const out = { tyreId: String(sel.tyreId), sizeIndex: sel.sizeIndex | 0, rimId: String(sel.rimId || 'none') };
  if (Number.isFinite(sel.psi)) out.psi = Math.min(1.6, Math.max(0.33, +sel.psi));           // pressure, as a fraction of the usual
  const w = sel.weights;
  if (w && ['balanced', 'lopsided', 'wobble'].includes(w.kind) && Number.isFinite(w.amount)) out.weights = { kind: w.kind, amount: Math.min(0.6, Math.max(0, +w.amount)) };
  return out;
}

export class Session {
  /**
   * @param transport from createTransport()
   * @param cb callbacks: onPeer(joined:boolean), onPhase(phase), onSite(siteId), onStartAim({siteId, mine, theirs, round}),
   *   (onStartAim also gets turns and myTurn; onTurn(mine:boolean, theirResult|null) when the turn passes; onChat(text))
   *   onPeerReady(sel|null), onPeerThrown(), onGo(delayMs), onPeerState(s), onPeerHit(id), onPeerBoost(id), onPeerDone(result),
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
    this.mine = { sel: null, thrown: false, done: null };
    this.theirs = { sel: null, thrown: false, done: null, name: '' };
    this._lastRx = 0;
    this._ping = null;
    this._goSent = false;
    this._pack = [];             // taking turns: states waiting to travel together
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
   * must arrive (1: this one goes now, with any that were waiting).
   */
  sendState(s, pack = 1) {
    if (!(this.phase === 'aim' || this.phase === 'run' || this.phase === 'results')) return;
    if (!this.turns) { this._send({ t: 's', ...s }); return; }
    this._pack.push(s);
    if (this._pack.length >= Math.min(PACK_MAX, Math.max(1, pack | 0))) this.flushState();
  }
  flushState() { if (this._pack.length) { const b = this._pack; this._pack = []; this._send({ t: 'sb', b }); } }
  /** Something happened to my tyre (a bounce, an award...): must arrive, and carries my clock. */
  sendEvent(ev) { if (this.phase === 'run' || this.phase === 'results') this._send({ t: 'ev', ...ev, r: this.round }); }
  // (k: when it happened on my clock, so the other phone can act on it when its picture of my tyre gets there)
  sendHit(id, k) { const m = { t: 'hit', id }; if (Number.isFinite(k)) m.k = k; this._send(m); }
  /** I fired a boost (the other phone shows it on my tyre; the effect itself is already in my tyre's stream). */
  sendBoost(id, k) { if (this.phase !== 'run') return; const m = { t: 'boost', id: String(id) }; if (Number.isFinite(k)) m.k = k; this._send(m); }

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

  /** Host only: what happens after the results: 'again' (same spot and tyres), 'garage' (change tyres), 'sites' (new spot). */
  next(action) {
    if (!this.isHost || !this.connected) return;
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
  _send(m) { if (this.connected) { m.pv = PROTOCOL; this.t.send(m); } }
  _call(name, ...args) { const f = this.cb[name]; if (f) try { return f(...args); } catch (e) { console.error(e); } return undefined; }
  _setPhase(p) { if (this.phase !== p) { this.phase = p; this._call('onPhase', p); } }

  _onOpen() {
    this.connected = true;
    this._lastRx = this.now();
    this._send({ t: 'hello', v: PROTOCOL, name: this.name });
    this._ping = this.setIntervalFn(() => {
      if (!this.connected) return;
      this._send({ t: 'p' });
      if (this.now() - this._lastRx > DEAD_MS) this._onClose('the other player stopped responding');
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
    try { this.t.close(); } catch (e) { /* ignore */ }
    this._setPhase('idle');
    this._call('onClosed', reason || 'connection lost');
  }

  _resetRound(all) {
    this.mine.thrown = false; this.mine.done = null;
    this.theirs.thrown = false; this.theirs.done = null;
    this._goSent = false;
    this._pack.length = 0;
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
    this._call('onGo', Math.max(0, Math.min(5000, +delay || 0)));
  }

  _maybeResults() {
    if (this.phase !== 'run' || !this.mine.done || !this.theirs.done) return;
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
    switch (m.t) {
      case 'site':
        if (!this.isHost && typeof m.siteId === 'string') { this.siteId = m.siteId; this.ramps = !!m.ramps; this.turns = !!m.turns; this._call('onSite', m.siteId, this.ramps); }
        break;
      case 'ready':
        if (m.sel && typeof m.sel.tyreId === 'string') {
          this.theirs.sel = cleanSel(m.sel);
          this._call('onPeerReady', this.theirs.sel);
          this._maybeStart();
        }
        break;
      case 'unready':
        this.theirs.sel = null;
        this._call('onPeerReady', null);
        break;
      case 'start':
        if (!this.isHost && m.sels && m.sels.host && m.sels.join && typeof m.siteId === 'string') this._startAim(m);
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
        this._call('onPeerState', m);
        break;
      case 'sb':
        // (taking turns only; oldest first. Each state is checked where it is used: playout.js cleanSample)
        if (this.turns && Array.isArray(m.b) && m.b.length >= 1 && m.b.length <= PACK_MAX) this._call('onPeerStates', m.b);
        else this.stats.stale++;
        break;
      case 'ev':
        // (r: the round it happened in. One left over from the last round would be acted on in this one: on the hill
        // as it is now, and at the wrong moment, because each round's clock starts again)
        if (m.r !== this.round) { this.stats.stale++; break; }
        if (this.phase === 'run' || this.phase === 'results' || this.phase === 'aim') this._call('onPeerEvent', m);
        break;
      case 'hit':
        if (typeof m.id === 'string' && /^[\w-]{1,24}$/.test(m.id)) this._call('onPeerHit', m.id, ...okTime(m.k));
        break;
      case 'boost':
        if (typeof m.id === 'string' && m.id.length <= 16 && (this.phase === 'run' || this.phase === 'results')) this._call('onPeerBoost', m.id, ...okTime(m.k));
        break;
      case 'chat': {
        const text = cleanChat(m.text);
        if (text) this._call('onChat', text);
        break;
      }
      case 'done':
        if (!this.theirs.done && !(this.turns && !this.theirs.thrown)) {
          const r = m.result && typeof m.result === 'object' ? m.result : {};
          this.theirs.done = { total: Math.round(+r.total || 0), headline: String(r.headline || '').slice(0, 80), distance: +r.distance || 0,
            topSpeed: +r.topSpeed || 0, targets: r.targets | 0, tyreName: String(r.tyreName || '').slice(0, 60) };
          this._call('onPeerDone', this.theirs.done, ...okTime(m.k));
          if (this.turns && this.turn === 'theirs' && !this.mine.thrown) { this.turn = 'mine'; this._call('onTurn', true, this.theirs.done); }
          this._maybeResults();
        }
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
