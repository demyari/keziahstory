// Tyre Roll: Awhitu — scoring. Pure logic, no DOM; runs in Node for tests.
//
//   const s = new Scoring({ tyreSpec, site, onAward });
//   s.start();
//   body.onEvent = (type, data) => { const a = s.onBodyEvent(type, data); if (a) hud.hit(a.label, a.points); };
//   props event -> s.onPropEvent(type, data)  (same return value)
//   after the throw: s.setThrow(params, info)   (optional; enables carry + landing style lines)
//   each frame: const a = s.update(dt, body.stats)   (returns an award once, e.g. "Carry 7.4 m", else null)
//   end:        const result = s.finish(body.stats)  -> { total, lines, medals, headline, subline, stats }

import { placeWords } from '../data/placeWords.js';

export const POINTS = {
  wireTwang: 25,
  wireBreak: 100,
  postHit: 20,
  postSnap: 150,
  sheep: 150,
  cow: 250,
  letterbox: 300,
  woolshed: 200,
  ute: 250,
  tree: 40,
  trig: 500,
  bale: 60,
  trough: 80,
  gate: 120,
  pole: 60,
  rock: 30,
  water_tank: 120,
  other: 15,
  splash: 300,
  pondSplash: 150,
  roadCross: 75,
  frisbeeLanding: 50,
  cartwheel: 40,
  stuckLanding: 75,
};

// Kind table: label shown in the ticker + aggregated breakdown label.
const KINDS = {
  wireTwang: { pts: POINTS.wireTwang, hit: 'Twanged a fence wire!', line: 'Fence wires twanged', group: 'fence' },
  wireBreak: { pts: POINTS.wireBreak, hit: 'Snapped a No.8 wire!', line: 'Wires snapped', group: 'fence' },
  postHit: { pts: POINTS.postHit, hit: 'Clipped a fence post', line: 'Posts clipped', group: 'fence' },
  postSnap: { pts: POINTS.postSnap, hit: 'Snapped a strainer post!', line: 'Posts snapped', group: 'fence' },
  sheep: { pts: POINTS.sheep, hit: 'Bowled a sheep!', line: 'Sheep bowled', group: 'animal' },
  cow: { pts: POINTS.cow, hit: 'Bumped a cow! She is unimpressed', line: 'Cows bumped', group: 'animal' },
  letterbox: { pts: POINTS.letterbox, hit: 'Letterbox launched!', line: 'Letterboxes launched', group: 'farm' },
  woolshed: { pts: POINTS.woolshed, hit: 'CLANG! Hit the woolshed', line: 'Woolshed clangs', group: 'farm' },
  ute: { pts: POINTS.ute, hit: 'Dinged the ute! Sorry, Dave', line: 'Utes dinged', group: 'farm' },
  tree: { pts: POINTS.tree, hit: 'Bonked a tree', line: 'Trees bonked', group: 'nature' },
  trig: { pts: POINTS.trig, hit: 'Hit the trig station!!', line: 'Trig station hits', group: 'farm' },
  bale: { pts: POINTS.bale, hit: 'Bounced off a hay bale', line: 'Bales bounced', group: 'farm' },
  trough: { pts: POINTS.trough, hit: 'Rang the water trough', line: 'Troughs rung', group: 'farm' },
  gate: { pts: POINTS.gate, hit: 'Crashed the gate!', line: 'Gates crashed', group: 'fence' },
  pole: { pts: POINTS.pole, hit: 'Whacked a power pole', line: 'Power poles whacked', group: 'farm' },
  rock: { pts: POINTS.rock, hit: 'Glanced off a rock', line: 'Rocks glanced', group: 'nature' },
  water_tank: { pts: POINTS.water_tank, hit: 'Donged the water tank', line: 'Water tanks donged', group: 'farm' },
  bush: { pts: 15, hit: 'Ploughed through a bush', line: 'Bushes ploughed', group: 'nature' },
  other: { pts: POINTS.other, hit: 'Hit something', line: 'Other whacks', group: 'other' },
  target: { pts: 300, hit: 'Through the hoop!', line: 'Hoops threaded', group: 'target' },
  ramp: { pts: 100, hit: 'Off the ramp!', line: 'Ramps sent', group: 'ramp' },
};

// What it will cost to put right, in dollars, by kind (things that bring their own award bring their own price, or get
// a guess from how many points they are worth).
const COSTS = { wireTwang: 0, wireBreak: 85, postHit: 0, postSnap: 140, sheep: 180, cow: 320, letterbox: 95, woolshed: 650, ute: 2800, tree: 0, trig: 4200, bale: 0,
  trough: 380, gate: 460, pole: 3500, rock: 0, water_tank: 1200, bush: 0, other: 20, sheepPop: 260, cowPop: 2400, zap: 0, magpie: 0 };
function guessCost(a) {
  if (!a || !(a.pts > 0)) return 0;
  if (Number.isFinite(a.cost)) return a.cost;
  const k = a.destructive ? 9 : a.group === 'animal' ? (/Pop$/.test(a.key) ? 2.2 : 1) : a.group === 'fire' ? 3 : a.group === 'stuff' ? 1.2 : 0;
  return Math.round(a.pts * k / 10) * 10;
}

const DESTRUCTIVE = new Set(['wireBreak', 'postSnap', 'letterbox', 'woolshed', 'ute', 'gate', 'trig', 'water_tank', 'pole']);

export const COMBO_WINDOW = 3.0; // s (the HUD's combo ring shows it running down: game/combo.js)
export const COMBO_STEP = 0.25;
export const COMBO_MAX = 3;
// events that only score when they carry their own award (see props: stuff, fire, flora, animals)
const OWN_AWARD = new Set(['stuff', 'ignite', 'burn', 'treeDown', 'treeFelled', 'possum', 'roast', 'dogChase', 'animalHit',
  'animalFire', 'bullCharge', 'bullHit', 'swoop', 'magpie', 'possumStare', 'looRun', 'bat', 'planeDown', 'balloon', 'traffic']);
const DEDUPE_WINDOW = 0.6; // s, same collider counted once within this window
const PER_COLLIDER_LIMIT = 2; // a single object can only score twice per run

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const PLACE_FENCE = /(Boar fence|Deer net|Deer fence|Goat fence|Terrace fence|Bach fence)\s*$/i;

/** Map any event/collider kind name to a KINDS key (or 'other'). */
export function classifyKind(raw, data = {}) {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const broken = /break|broke|snap|cut/.test(s) || data.broken === true;
  if (/wire/.test(s)) return broken ? 'wireBreak' : 'wireTwang';
  if (/fence/.test(s)) return broken ? 'wireBreak' : 'wireTwang';
  if (/letterbox|mailbox|postbox/.test(s)) return 'letterbox';
  if (/strainer|post/.test(s)) return broken ? 'postSnap' : 'postHit';
  if (/sheep|ewe|lamb/.test(s)) return 'sheep';
  if (/cow|cattle|bull|steer|heifer/.test(s)) return 'cow';
  if (/woolshed|shed|barn|corrugated|iron/.test(s)) return 'woolshed';
  if (/ute|truck|car|vehicle|tractor/.test(s)) return 'ute';
  if (/trig/.test(s)) return 'trig';
  if (/gorse|bush|hebe|toetoe|flax/.test(s)) return 'bush';
  if (/tree|pine|macrocarpa|pohutukawa|cabbage|trunk/.test(s)) return 'tree';
  if (/bale|hay|silage/.test(s)) return 'bale';
  if (/trough/.test(s)) return 'trough';
  if (/gate/.test(s)) return 'gate';
  if (/pole/.test(s)) return 'pole';
  if (/rock|boulder|stone/.test(s)) return 'rock';
  if (/tank/.test(s)) return 'water_tank';
  return 'other';
}

const ROAD_RE = /road|gravel|seal|tarmac|asphalt|metal/i;
function groundId(g) {
  if (!g) return '';
  if (typeof g === 'string') return g;
  return String(g.id || g.name || '');
}

export const HEADLINES = {
  pond: ['Duck pond!'],
  absoluteUnit: ['Absolute unit', 'Built like a woolshed'],
  gully: ["She'll be right", 'Lost in the gully'],
  epic: ['Sweet as!', 'Mean as, bro!', 'Choice!'],
  sheep: ['Sorry, sheep', 'Bowled a ewe'],
  air: ['Frequent flyer!', 'Hang time!'],
  lob: ['What a lob!', 'Up and over!'],
  short: ['Never left the lawn', 'Bit of a fizzer'],
  ok: ['Good as gold', 'Not bad', 'Tidy roll'],
};

function pick(list, seed) {
  return list[Math.abs(Math.floor(seed)) % list.length];
}

export class Scoring {
  /**
   * @param {object} opts
   * @param {object} [opts.tyreSpec] spec from buildWheelSpec (reads mass, outerRadius)
   * @param {object} [opts.site] launch site (reads id, name, difficulty)
   * @param {(award:object)=>void} [opts.onAward] called whenever points are awarded live
   */
  constructor({ tyreSpec = {}, site = {}, onAward = null } = {}) {
    this.tyreSpec = tyreSpec || {};
    this.site = site || {};
    this.words = placeWords(this.site.id);
    this.onAward = onAward;
    this.throwParams = null;
    this.throwInfo = null;
    this.lofted = false;
    const mass = clamp(num(this.tyreSpec.mass, 20), 0.2, 100000);
    this.mass = mass;
    // Heft handicap: tiddlers get a distance bonus, giants get a destruction bonus.
    this.distanceMult = Math.round(clamp(1 + 0.5 * Math.log10(20 / mass), 1, 2) * 100) / 100;
    this.destructionMult = Math.round(clamp(1 + 0.5 * Math.log10(mass / 150), 1, 2.2) * 100) / 100;
    const diff = num(this.site.difficulty, 1);
    const d5 = diff > 0 && diff <= 1 && !Number.isInteger(diff) ? diff * 5 : diff;
    this.siteMult = Math.round(clamp(1 + (d5 - 1) * 0.05, 1, 1.25) * 100) / 100;
    this.start();
  }

  start() {
    this.time = 0;
    this.running = true;
    this.finished = false;
    this.hits = []; // { kind, base, combo, mult, points, time, label }
    this.comboCount = 0;
    this.lastHitTime = -Infinity;
    this.bestCombo = 0;
    this.bounceCount = 0;
    this.bouncePoints = 0;
    this.splash = null; // { harbour: bool, speed }
    this.roadCrossings = 0;
    this.onRoad = false;
    this.lastGround = '';
    this.toppled = false;
    this.stopped = false;
    this.max = { distance: 0, speed: 0, height: 0, air: 0, bounces: 0 };
    this._air = 0;
    this._colliderSeen = new Map(); // key -> { t, n }
    this.bill = 0;                  // dollars of damage so far
    this.dearest = { cost: 0, name: '' };
    this._dyn = new Map();          // awards that came with the thing that was hit: key -> { pts, hit, line, group, destructive }
    this.unknownEvents = 0;
    this.landed = false;
    this.carry = 0;
    this.landAt = null;
    this.toppledAt = null;
    this._lastDist = 0;
  }

  /**
   * Optional: the throw that started this run. params = FlickInput onThrow payload { loft, tilt, style, preset, ... },
   * info = applyThrow() result { speed, loft, releaseHeight }. Enables "Carry" and landing-style lines for lofted throws.
   */
  setThrow(params = {}, info = {}) {
    this.throwParams = { ...(params || {}) };
    this.throwInfo = { ...(info || {}) };
    const loft = num(this.throwInfo.loft, num(this.throwParams.loft));
    const kind = String(this.throwParams.preset || this.throwParams.style || '');
    this.lofted = loft > 0.15 || /lob|frisbee|tumble/.test(kind);
    this.frisbee = /frisbee/.test(kind) || Math.abs(num(this.throwParams.tilt)) > 1.05;
  }

  /** First touchdown after the throw. Returns a carry award for lofted throws. */
  _land(distance) {
    if (this.landed || !this.throwParams) return null;
    this.landed = true;
    this.carry = Math.max(0, num(distance));
    this.landAt = this.time;
    if (this.lofted && this.carry >= 1) {
      return this._award({ kind: 'carry', label: `Carry ${this.carry.toFixed(1)} m`, points: Math.round(this.carry * 5), time: this.time });
    }
    return null;
  }

  get carryPoints() {
    return this.lofted && this.carry >= 1 ? Math.round(this.carry * 5) : 0;
  }

  get comboMultiplier() {
    return clamp(1 + COMBO_STEP * (this.comboCount - 1), 1, COMBO_MAX);
  }

  /** Live running total (approximate; finish() is authoritative). */
  get liveScore() {
    const hitPts = this.hits.reduce((a, h) => a + h.points, 0);
    return Math.round(this.max.distance * this.distanceMult + this.max.height * 20 + this.max.air * 30 +
      this.bouncePoints + hitPts + (this.splash ? this.splash.points : 0) + this.roadCrossings * POINTS.roadCross + this.carryPoints);
  }

  _award(a) {
    if (a && this.onAward) {
      try { this.onAward(a); } catch (_) { /* ignore */ }
    }
    return a;
  }

  _colliderKey(kind, data) {
    const c = (data && (data.collider || data.prop || data.target)) || data || {};
    const id = c.id ?? data.id ?? c.name ?? data.name;
    return id == null ? null : kind + ':' + id;
  }

  /** Score a collision of a given KINDS key. Returns the award or null if deduped. */
  _hit(kind, data = {}) {
    if (!this.running) return null;
    // a thing can bring its own award (the catalogue of stuff, the new animals, fire ...)
    const own = data && data.award && typeof data.award === 'object' && data.award.key ? data.award : null;
    if (own) { kind = own.key; this._dyn.set(kind, own); }
    const info = own || KINDS[kind] || KINDS.other;
    // Dedupe: same collider within a short window, and at most N per collider.
    const key = this._colliderKey(kind, data) || kind + ':anon';
    const seen = this._colliderSeen.get(key);
    if (seen) {
      if (this.time - seen.t < DEDUPE_WINDOW) { seen.t = this.time; return null; }
      if (seen.n >= PER_COLLIDER_LIMIT && !key.endsWith(':anon')) return null;
    }
    this._colliderSeen.set(key, { t: this.time, n: (seen ? seen.n : 0) + 1 });
    // A snapped wire/post upgrades: if the same object twanged before, that's fine — both count.
    const base = info.pts;
    const cost = Number.isFinite(data.cost) ? data.cost : own ? guessCost(own) : (COSTS[kind] || 0);
    this.bill += cost;
    if (cost > this.dearest.cost) this.dearest = { cost, name: (data && (data.name || (data.collider && data.collider.name))) || info.line || kind };
    if (base < 0) {
      // points taken away (a magpie): no combo, no bonus, just the loss
      const lost = { kind, label: info.hit, base, combo: 1, heft: 1, points: base, time: this.time, own: !!own };
      this.hits.push(lost);
      return this._award(lost);
    }

    if (this.time - this.lastHitTime <= COMBO_WINDOW) this.comboCount += 1;
    else this.comboCount = 1;
    this.lastHitTime = this.time;
    this.bestCombo = Math.max(this.bestCombo, this.comboCount);

    const combo = this.comboCount > 1 ? this.comboMultiplier : 1;
    const heft = (own ? own.destructive : DESTRUCTIVE.has(kind)) ? this.destructionMult : 1;
    const points = Math.round(base * combo * heft);
    const name = data && (data.name || (data.collider && data.collider.name));
    let label = kind === 'other' && name ? `Hit ${aOrAn(name)}` : info.hit;
    // the other places' fences say which fence it was (a boar fence in Japan is not a No.8 wire)
    const fence = (kind === 'wireBreak' || kind === 'wireTwang') && name && PLACE_FENCE.exec(String(name));
    if (fence) label = `${kind === 'wireBreak' ? 'Snapped' : 'Twanged'} the ${fence[1].toLowerCase()}!`;
    if (kind === 'wireBreak' || kind === 'wireTwang') this.lastFence = fence ? fence[1].toLowerCase() : null;
    // (Japan's and Nepal's walls: stuffAreas.js, awards 'wall' and 'wallBump')
    if ((kind === 'wall' || kind === 'wallBump') && name) this.lastFence = String(name).toLowerCase();
    const award = { kind, label, base, combo, heft, points, time: this.time };
    if (cost) award.cost = cost;
    if (own) award.own = true;
    if (this.comboCount > 1) award.comboText = `Combo x${combo.toFixed(2).replace(/\.?0+$/, '')}`;
    this.hits.push(award);
    return this._award(award);
  }

  /** Flew off a ramp: ramp = { index, kind: 'ski' | 'kicker' }. Scores once per ramp. */
  onRamp(ramp = {}) {
    if (!this.running) return null;
    const key = 'ramp:' + (ramp.index ?? 'anon');
    if (this._colliderSeen.has(key)) return null;
    this._colliderSeen.set(key, { t: this.time, n: 1 });
    const ski = ramp.kind === 'ski';
    const points = ski ? 250 : 100;
    const award = { kind: 'ramp', label: ski ? 'Sent it off the ski jump!' : 'Off the kicker!', base: points, combo: 1, heft: 1, points, time: this.time };
    this.hits.push(award);
    this.rampsUsed = (this.rampsUsed || 0) + 1;
    return this._award(award);
  }

  /**
   * A scoring hoop was threaded: target = { id, name, points, air }. Hoops are not solid; this only scores.
   * Returns the award, or null if that hoop was already counted.
   */
  onTarget(target = {}) {
    if (!this.running) return null;
    const key = 'target:' + (target.id ?? target.name ?? 'anon');
    if (this._colliderSeen.has(key)) return null;
    this._colliderSeen.set(key, { t: this.time, n: 1 });
    const points = Math.round(num(target.points, KINDS.target.pts));
    const label = target.air ? `Sky hoop! ${target.name || ''}`.trim() : `Through the ${String(target.name || 'hoop').toLowerCase()}!`;
    const award = { kind: 'target', label, base: points, combo: 1, heft: 1, points, time: this.time };
    this.hits.push(award);
    this.targetsHit = (this.targetsHit || 0) + 1;
    return this._award(award);
  }

  /**
   * Body events from TyreBody.onEvent: 'bounce' {height,speed,ground}, 'impact' {collider,impulse,speed},
   * 'splash' {speed, harbour?, position?}, 'groundChange' {ground}, 'stopped', 'toppled'.
   * Returns an award { label, points, ... } or null.
   */
  onBodyEvent(type, data = {}) {
    data = data || {};
    switch (type) {
      case 'bounce': {
        const landing = this._land(this._lastDist);
        const h = num(data.height, 1);
        if (landing) {
          if (h >= 0.15) { this.bounceCount += 1; this.bouncePoints += Math.max(1, Math.round(5 * Math.pow(0.85, this.bounceCount - 1))); }
          return landing;
        }
        if (h < 0.15) return null;
        this.bounceCount += 1;
        const pts = Math.max(1, Math.round(5 * Math.pow(0.85, this.bounceCount - 1)));
        this.bouncePoints += pts;
        if (h >= 2) return this._award({ kind: 'bounce', label: h >= 6 ? 'Massive bounce!' : 'Boing!', points: pts, time: this.time });
        return null; // small bounces score silently
      }
      case 'impact': {
        const c = data.collider || {};
        if (c.kind === 'ground' || c.type === 'ground') return null;
        if (c.award === false) return null;             // scored through its own events instead
        if (c.award) return this._hit(c.award.key, { collider: c, id: c.id, name: c.name, award: c.award });
        const raw = c.kind || c.type || c.name || data.kind || 'other';
        let kind = classifyKind(raw, c);
        // A plain cylinder/box with no recognisable kind and a tiny impulse: ignore (grass tufts etc.)
        if (kind === 'other' && num(data.speed, 5) < 1) return null;
        return this._hit(kind, { collider: c, id: c.id, name: c.name });
      }
      case 'splash': {
        if (this.splash) return null;
        const harbour = this._isHarbour(data);
        const points = harbour ? POINTS.splash : POINTS.pondSplash;
        this.splash = { harbour, speed: num(data.speed), points };
        return this._award({ kind: 'splash', label: harbour ? this.words.splashLabel : 'Splash! Into the pond', points, time: this.time });
      }
      case 'groundChange': {
        const id = groundId(data.ground);
        const road = ROAD_RE.test(id);
        let award = null;
        if (this.onRoad && !road && id && !/water/i.test(id)) {
          if (this.roadCrossings < 3) {
            this.roadCrossings += 1;
            award = this._award({ kind: 'road', label: 'Crossed the road. Looked both ways?', points: POINTS.roadCross, time: this.time });
          }
        }
        this.onRoad = road;
        this.lastGround = id || this.lastGround;
        return award;
      }
      case 'stopped':
        this.stopped = true;
        return null;
      case 'toppled':
        this.toppled = true;
        if (this.toppledAt == null) this.toppledAt = this.time;
        return null;
      default:
        this.unknownEvents += 1;
        return null;
    }
  }

  _isHarbour(data) {
    if (data.harbour === true || data.sea === true) return true;
    if (data.harbour === false || data.pond === true) return false;
    const p = data.position || data.point;
    if (p && typeof p.z === 'number') return p.z < -450;
    const g = groundId(data.ground);
    if (/pond|dam|stream|creek/i.test(g)) return false;
    return true; // default: assume the big blue
  }

  /**
   * Prop events. Accepts many spellings: 'wireTwang','wire','wireBreak','postSnap','sheepHit','cowHit',
   * 'letterboxLaunched','woolshedHit','uteHit','treeHit','trigHit','baleHit'... Unknown types score a small 'other'.
   * data may carry { id, name, kind, collider, broken }.
   */
  onPropEvent(type, data = {}) {
    data = data || {};
    // (two-player: the other player's doing still playing out after the turn changed. Seen and heard, never scored,
    // whichever way the event would have been scored: its own award, or by what kind of thing it is)
    if (data.ns) return null;
    if (data.award) return this._hit(data.award.key, { ...data, id: data.id ?? (data.collider && data.collider.id), name: data.name || (data.collider && data.collider.name) });
    if (OWN_AWARD.has(type)) return null;
    const raw = String(type || '') + ' ' + (data.kind || '');
    let kind = classifyKind(raw, data);
    if (kind === 'other') this.unknownEvents += 1;
    const id = data.id ?? (data.collider && data.collider.id);
    return this._hit(kind, { ...data, id, name: data.name || (data.collider && data.collider.name) });
  }

  /** Per-frame: dt seconds, stats = body.stats (+ optional airborne/height/speed fields). */
  update(dt, stats = {}) {
    if (!this.running) return null;
    dt = clamp(num(dt), 0, 0.25);
    this.time += dt;
    this._absorb(stats);
    let award = null;
    if (stats && stats.airborne) {
      this._air += dt;
      this.max.air = Math.max(this.max.air, this._air);
    } else if (stats && stats.airborne === false) {
      this._air = 0;
      if (this.throwParams && !this.landed && this.time > 0.03) award = this._land(this._lastDist);
    }
    return award;
  }

  _absorb(stats) {
    if (!stats) return;
    if (typeof stats.distance === 'number' && Number.isFinite(stats.distance)) this._lastDist = stats.distance;
    const m = this.max;
    m.distance = Math.max(m.distance, num(stats.distance));
    m.speed = Math.max(m.speed, num(stats.maxSpeed), num(stats.speed));
    m.height = Math.max(m.height, num(stats.maxHeightAboveGround));
    m.air = Math.max(m.air, num(stats.longestAir));
    m.bounces = Math.max(m.bounces, num(stats.bounces));
  }

  /** Ends the run and returns { total, lines:[{label,value,points}], medals:[{id,name,desc}], headline, subline, stats }. */
  finish(stats = {}) {
    this._absorb(stats);
    this.running = false;
    this.finished = true;
    const m = this.max;
    const lines = [];
    const add = (label, value, points) => {
      points = Math.round(points);
      lines.push({ label, value, points });
      return points;
    };

    add('Distance', `${Math.round(m.distance)} m`, m.distance);
    if (this.distanceMult > 1 && m.distance > 0) {
      add('Tiddler bonus', `x${this.distanceMult.toFixed(2)} distance`, m.distance * (this.distanceMult - 1));
    }
    if (m.height > 0.05) add('Big air', `${m.height.toFixed(1)} m high`, m.height * 20);
    if (m.air > 0.05) add('Hang time', `${m.air.toFixed(1)} s`, m.air * 30);

    // Bounces: prefer our own count (diminishing); fall back to stats.bounces if we got no events.
    let bouncePts = this.bouncePoints;
    let bounces = this.bounceCount;
    if (bounces === 0 && m.bounces > 0) {
      bounces = m.bounces;
      for (let i = 0; i < bounces; i++) bouncePts += Math.max(1, Math.round(5 * Math.pow(0.85, i)));
    }
    if (bounces > 0) add('Bounces', `${bounces}`, bouncePts);

    const kmh = m.speed * 3.6;
    const speedBonus = Math.max(0, kmh - 20) * 2;
    if (speedBonus > 0) add('Top speed', `${Math.round(kmh)} km/h`, speedBonus);

    // Collisions, aggregated by kind (base points * count); combo and heft extras on their own lines.
    const byKind = new Map();
    let comboExtra = 0;
    let heftExtra = 0;
    for (const h of this.hits) {
      const e = byKind.get(h.kind) || { count: 0, base: 0 };
      e.count += 1;
      e.base += h.base;
      byKind.set(h.kind, e);
      const withCombo = h.base * h.combo;
      comboExtra += withCombo - h.base;
      heftExtra += h.points - withCombo;
    }
    for (const [kind, e] of byKind) {
      const info = KINDS[kind] || this._dyn.get(kind) || KINDS.other;
      add(info.line, `x${e.count}`, e.base);
    }
    if (comboExtra >= 1) add('Combo bonus', `best x${this.bestCombo} chain`, comboExtra);
    if (heftExtra >= 1) add('Heft bonus', `x${this.destructionMult.toFixed(2)} destruction`, heftExtra);

    // Throw style (only when setThrow() was called)
    if (this.throwParams && this.landed && this.lofted) {
      if (this.carry >= 1) add('Carry', `${this.carry.toFixed(1)} m`, this.carryPoints);
      if (this.frisbee) add('Frisbee landing', 'flat out', POINTS.frisbeeLanding);
      else if (this.toppledAt != null && this.toppledAt - this.landAt < 2.5) add('Cartwheeled', 'on landing', POINTS.cartwheel);
      else if (this.time - this.landAt >= 2) add('Stuck the landing', 'and kept rolling', POINTS.stuckLanding);
    }

    if (this.splash) add(this.splash.harbour ? this.words.waterLine[0] : 'Pond splash', this.splash.harbour ? this.words.waterLine[1] : 'pond', this.splash.points);
    if (this.roadCrossings) add('Road crossings', `x${this.roadCrossings}`, this.roadCrossings * POINTS.roadCross);

    let subtotal = lines.reduce((a, l) => a + l.points, 0);
    if (this.siteMult > 1 && subtotal > 0) add('Tricky launch spot', `x${this.siteMult.toFixed(2)}`, subtotal * (this.siteMult - 1));

    const total = lines.reduce((a, l) => a + l.points, 0);
    const medals = this._medals(total);
    const { headline, subline } = this._headline(total);
    const bill = Math.round(this.bill);
    if (bill >= 1000000) medals.push({ id: 'million', name: 'Million-dollar roll', desc: 'A damage bill of $1,000,000 or more' });
    else if (bill >= 100000) medals.push({ id: 'uninsurable', name: 'Uninsurable', desc: 'A damage bill of $100,000 or more' });
    return {
      total,
      bill,
      dearest: this.dearest.cost > 0 ? { ...this.dearest } : null,
      lines,
      medals,
      headline,
      subline,
      stats: {
        distance: m.distance,
        maxSpeed: m.speed,
        maxHeight: m.height,
        longestAir: m.air,
        bounces,
        hits: this.hits.length,
        bestCombo: this.bestCombo,
        carry: this.carry,
        style: this.throwParams ? this.throwParams.preset || this.throwParams.style || null : null,
        splash: !!this.splash,
        harbour: !!(this.splash && this.splash.harbour),
        water: this.words.waterLong,
        waterFeat: this.words.waterFeat,
        time: this.time,
      },
    };
  }

  _count(kind) {
    return this.hits.filter((h) => h.kind === kind).length;
  }

  _medals(total) {
    const m = this.max;
    const out = [];
    const medal = (id, name, desc) => out.push({ id, name, desc });
    if (this.splash && this.splash.harbour) medal('harbour', this.words.waterMedal, `Made it all the way to ${this.words.water}`);
    if (m.distance >= 500) medal('longhaul', 'Long Hauler', 'Rolled 500 m or more');
    if (m.air >= 2) medal('flyer', 'Frequent Flyer', '2+ seconds airborne');
    if (m.height >= 8) medal('skyhigh', 'Sky High', '8 m above the paddock');
    const fence = this._count('wireTwang') + this._count('wireBreak') + this._count('postSnap') + this._count('postHit') + this._count('gate') + this._count('wall') + this._count('wallBump');
    if (fence >= 3 || this._count('wireBreak') + this._count('postSnap') + this._count('wall') >= 2) medal('fencewrecker', 'Fence Wrecker', 'The farmer will be thrilled');
    if (this._count('sheep') >= 1) medal('shepherd', 'Sheep Botherer', 'Bowled a woolly one');
    if (this._count('cow') >= 1) medal('moo', 'Moo-ver', 'Moved a cow');
    if (this.bestCombo >= 3) medal('combo', 'Chain Reaction', `x${this.bestCombo} hit combo`);
    if (this.mass >= 500) medal('unit', 'Absolute Unit', 'Half a tonne of rubber, or more');
    if (this.mass <= 3 && m.distance >= 200) medal('tiddler', 'Mighty Tiddler', 'Tiny wheel, big trip');
    if (this.roadCrossings >= 1) medal('road', 'Road Warrior', 'Crossed the road');
    if (this.lofted && this.carry >= 10) medal('lobber', 'Lob Legend', 'Carried 10 m+ before touchdown');
    if (total >= 2000) medal('legend', this.words.legend, '2000+ points');
    return out;
  }

  _headline(total) {
    const m = this.max;
    const seed = Math.round(m.distance * 7 + total);
    const fenceHits = this._count('wireTwang') + this._count('wireBreak') + this._count('postHit') + this._count('postSnap') + this._count('wallBump');
    const destruction = this.hits.filter((h) => DESTRUCTIVE.has(h.kind) || (this._dyn.get(h.kind) || {}).destructive).length;
    const gullyGround = /mud|scrub|gorse|bush|swamp|longgrass|stream|creek|gully/i.test(this.lastGround);
    let headline;
    if (this.splash && this.splash.harbour) headline = pick(this.words.splash, seed);
    else if (this.splash) headline = pick(HEADLINES.pond, seed);
    else if (fenceHits > 0 && m.distance < 60 && this._count('wireBreak') + this._count('wall') === 0) headline = pick(this.lastFence ? [/wall/.test(this.lastFence) ? 'The wall won' : 'The fence won', `The ${this.lastFence} wins`] : this.words.fenceWon, seed);
    else if (this.mass >= 500 && destruction >= 2) headline = pick(HEADLINES.absoluteUnit, seed);
    else if (m.distance < 15) headline = pick(HEADLINES.short, seed);
    else if (gullyGround && m.distance < 600) headline = pick(HEADLINES.gully, seed);
    else if (this._count('sheep') >= 1) headline = pick(HEADLINES.sheep, seed);
    else if (this.lofted && this.carry >= 12) headline = pick(HEADLINES.lob, seed);
    else if (m.air >= 2.5) headline = pick(HEADLINES.air, seed);
    else if (m.distance >= 400 || total >= 1500) headline = pick(HEADLINES.epic, seed);
    else headline = pick(HEADLINES.ok, seed);

    let subline = `${Math.round(m.distance)} m from ${this.site.name || 'the hilltop'}`;
    if (this.hits.length) subline += `, ${this.hits.length} thing${this.hits.length === 1 ? '' : 's'} whacked`;
    return { headline, subline };
  }
}

function aOrAn(name) {
  const n = String(name);
  return (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n;
}

export default Scoring;
