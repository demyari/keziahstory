// The result card's fuss: records per line, rare feats, and when each thing appears (CLAUDE.md rules 15 and 16).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lineRecords, mergeBests, rareFeats, revealPlan, tierFor, BURST_GAP_MS, MAX_FEATS, RevealPacer, POP_GAP_MS } from '../js/game/highlights.js';
import { FEAT_TABLE } from '../js/data/featRarity.js';

const L = (label, points) => ({ label, value: '', points });

test('a line is a record only when it beats a best stored for that line', () => {
  const bests = { Distance: 300, 'Big air': 80 };
  assert.deepEqual(lineRecords([L('Distance', 301), L('Big air', 80), L('Hang time', 50), L('Distance', 0)], bests), [true, false, false, false],
    'beaten; equalled; never seen before (not a record: on the first run everything would be); nothing scored');
  assert.deepEqual(lineRecords([L('Distance', 900)], {}), [false]);
  assert.deepEqual(lineRecords([L('Distance', 900)], null), [false]);
  assert.deepEqual(lineRecords([L('Distance', 900)], { Distance: 'lots' }), [false], 'a stored best that is not a number is no best');
  assert.deepEqual(lineRecords([L('Distance', NaN), { label: 7, points: 5 }, null], { Distance: 1 }), [false, false, false]);
  assert.deepEqual(lineRecords(undefined, bests), []);
});

test('bests are kept from run to run, and stay small whatever is stored', () => {
  let b = mergeBests([L('Distance', 300), L('Big air', 80)], {});
  b = mergeBests([L('Distance', 200), L('Big air', 120), L('Fine', -5)], b);
  assert.deepEqual(b, { Distance: 300, 'Big air': 120 });
  const junk = { Infinity: Infinity, nan: NaN, neg: -4, str: 'x', ['k'.repeat(500)]: 5, ok: 3 };
  assert.deepEqual(mergeBests([], junk), { ok: 3 });
  assert.deepEqual(mergeBests([], [1, 2]), {});
  assert.deepEqual(mergeBests([L('x'.repeat(200), 5)], {}), { ['x'.repeat(60)]: 5 }, 'a long label is cut');
  const many = {}; for (let i = 0; i < 500; i++) many['line ' + i] = i + 1;
  const kept = mergeBests([L('new one', 9)], many);
  assert.ok(Object.keys(kept).length <= 300);
  assert.equal(kept['new one'], 9, 'the newest is kept');
});

const table = [
  { id: 'a', name: 'A', desc: '', needs: ['x'], pct: 3 },
  { id: 'ab', name: 'AB', desc: '', needs: ['x', 'y'], pct: 0.5 },
  { id: 'abc', name: 'ABC', desc: '', needs: ['x', 'y', 'z'], pct: 0.1 },
  { id: 'q', name: 'Q', desc: '', needs: ['q'], pct: 0.9 },
  { id: 'common', name: 'C', desc: '', needs: ['c'], pct: 20 },
];
const res = (...ids) => ({ medals: ids.map((id) => ({ id, name: id })) });

test('rare feats: what is in the result, rarest first, without repeating what a bigger one says', () => {
  assert.deepEqual(rareFeats(res('x'), table).map((f) => f.id), ['a']);
  assert.deepEqual(rareFeats(res('x', 'y'), table).map((f) => f.id), ['ab'], 'the pair says what the single says, and more');
  assert.deepEqual(rareFeats(res('x', 'y', 'z', 'q'), table).map((f) => f.id), ['abc', 'q']);
  assert.deepEqual(rareFeats(res('c'), table), [], 'common is not rare');
  assert.deepEqual(rareFeats(res(), table), []);
  assert.deepEqual(rareFeats(null, table), []);
  assert.ok(rareFeats(res('x', 'y', 'z', 'q', 'c'), table).length <= MAX_FEATS);
  const f = rareFeats(res('x', 'y', 'z'), table)[0];
  assert.deepEqual(f.tier, { id: 'legendary', name: 'Legendary' });
  assert.equal(f.needs, undefined, 'only what the card needs');
});

test('tiers by measured rarity', () => {
  assert.equal(tierFor(0).id, 'legendary'); assert.equal(tierFor(0.2).id, 'legendary');
  assert.equal(tierFor(0.5).id, 'veryrare'); assert.equal(tierFor(3.9).id, 'rare');
  assert.equal(tierFor(4), null); assert.equal(tierFor(NaN), null); assert.equal(tierFor(undefined), null);
});

test('the shipped table: every feat names known medals, has a name and a description, and is rare', async () => {
  const { Scoring } = await import('../js/game/scoring.js');
  const src = (await import('node:fs')).readFileSync(new URL('../js/game/scoring.js', import.meta.url), 'utf8');
  const known = new Set([...src.matchAll(/medal(?:s\.push\(\{ id)?\(?'?:? ?'([a-z]+)'/g)].map((m) => m[1]));
  for (const id of ['harbour', 'longhaul', 'flyer', 'skyhigh', 'fencewrecker', 'combo', 'legend', 'million', 'uninsurable']) assert.ok(known.has(id), `can read medal ${id} from scoring.js`);
  assert.ok(FEAT_TABLE.length >= 5, 'there are some');
  const ids = new Set();
  for (const f of FEAT_TABLE) {
    assert.ok(!ids.has(f.id), `one ${f.id}`); ids.add(f.id);
    assert.ok(f.name && f.name.length <= 28 && f.desc && f.desc.length <= 70, `${f.id}: name and description fit the banner`);
    assert.ok(f.needs.length >= 1 && f.needs.every((id) => known.has(id)), `${f.id} needs medals that exist: ${f.needs}`);
    assert.ok(tierFor(f.pct), `${f.id} (${f.pct}%) is rare`);
  }
  assert.ok(Scoring);
});

test('the reveal: lines in order, each with a sound; never more than three bursts a second', () => {
  const recs = [true, true, true, false, true, true];
  const feats = [{ id: 'f1' }, { id: 'f2' }];
  const p = revealPlan(6, recs, feats, { pb: true, pbAt: 900 });
  const lines = p.filter((s) => s.what === 'line');
  assert.deepEqual(lines.map((s) => s.index), [0, 1, 2, 3, 4, 5]);
  for (let i = 1; i < p.length; i++) assert.ok(p[i].at >= p[i - 1].at, 'in time order');
  assert.ok(p.every((s) => typeof s.sound === 'string' && s.sound), 'every step makes a sound (rule 15)');
  const bursts = p.filter((s) => s.what !== 'line');
  assert.deepEqual(bursts.filter((s) => s.what === 'record').map((s) => s.index), [0, 1, 2, 4, 5]);
  for (let i = 1; i < bursts.length; i++) assert.ok(bursts[i].at - bursts[i - 1].at >= BURST_GAP_MS, `bursts ${i - 1} and ${i} ${bursts[i].at - bursts[i - 1].at} ms apart`);
  for (let i = 0; i < bursts.length; i++) assert.ok(bursts.filter((b) => b.at >= bursts[i].at && b.at < bursts[i].at + 1000).length <= 3, 'at most three in any second (rule 16)');
  for (const r of bursts.filter((s) => s.what === 'record')) assert.ok(r.at >= lines[r.index].at, 'a record bursts once its line is there');
  const lastLine = Math.max(...lines.map((s) => s.at));
  assert.ok(p.filter((s) => s.what === 'feat').every((s) => s.at > lastLine), 'the rare feats come last, as the finale');
  assert.ok(p.some((s) => s.what === 'pb' && s.at >= 900), 'the personal best when the count-up ends');
  assert.ok(Math.max(...p.map((s) => s.at)) < 4500, 'all of it within a few seconds');
});

test('the reveal: nothing to show, and a lot to show', () => {
  assert.deepEqual(revealPlan(0, [], [], {}), []);
  const big = revealPlan(1000, new Array(1000).fill(true), [], {});
  assert.ok(big.filter((s) => s.what === 'line').length === 40, 'at most 40 lines animate');
});

test('reduced motion: everything at once, quietly, no bursts', () => {
  const p = revealPlan(6, [true, true], [{ id: 'f' }], { pb: true, calm: true });
  assert.deepEqual(p.map((s) => s.what), ['lines']);
  assert.equal(p[0].sound, 'pop');
});

test('every sound the reveal asks for is a sound, played through ui() and never placed in the world', async () => {
  const { RECIPES, Sfx } = await import('../js/audio/sfx.js');
  const { UI_SOUNDS } = await import('../js/audio/sfx.js');
  const asked = new Set(revealPlan(5, [true], [{ id: 'f' }], { pb: true }).concat(revealPlan(5, [], [], { calm: true })).map((s) => s.sound));
  for (const n of asked) assert.ok(UI_SOUNDS[n] && RECIPES[UI_SOUNDS[n]], `${n} is a sound`);
  assert.equal(RECIPES[UI_SOUNDS.record].prio, 3, 'a record sound is never cut for a rustle');
  assert.equal(RECIPES[UI_SOUNDS.rare].prio, 3);
  const played = [];
  const fake = Object.create(Sfx.prototype);
  fake._placed = true;
  fake._one = (name) => played.push([name, fake._placed]);
  for (const n of ['pop', 'record', 'rare', 'boom', 'nonsense', 'constructor']) fake.ui(n);
  assert.deepEqual(played, [[UI_SOUNDS.pop, false], [UI_SOUNDS.record, false], [UI_SOUNDS.rare, false]]);
  assert.equal(fake._placed, true, 'and the place is left as it was');
});

test('a busy page: timers that come late never bunch the bursts or stack the pops', () => {
  // (seen in Chromium: with the page busy drawing, eight line timers all ran within 17 ms, eight pops at once; bursts
  // due at different times would have come together too, more than three flashes a second)
  const plan = revealPlan(8, [true, false, true], [{ id: 'f' }, { id: 'g' }], { pb: true, pbAt: 600 });
  const pace = new RevealPacer(plan);
  const ran = [];
  let now = 1400, calls = 0;                       // the first chance to run is long after most steps were due
  for (;;) {
    const wait = pace.run(now, (step, loud) => ran.push({ at: now, what: step.what, sound: loud ? step.sound : null }));
    if (wait < 0) break;
    assert.ok(wait > 0, 'it says when to come back');
    now += wait + 30 * (calls % 2);                // and comes back on time, or a little late
    assert.ok(++calls < 100);
  }
  assert.equal(ran.length, plan.length, 'every step ran');
  assert.deepEqual(ran.map((r) => r.what).sort(), plan.map((s) => s.what).sort());
  const bursts = ran.filter((r) => r.what !== 'line');
  for (let i = 1; i < bursts.length; i++) assert.ok(bursts[i].at - bursts[i - 1].at >= BURST_GAP_MS, `bursts ${i - 1} and ${i} far enough apart`);
  const pops = ran.filter((r) => r.sound === 'pop');
  assert.ok(pops.length >= 1, 'the late lines still make a sound');
  for (let i = 1; i < pops.length; i++) assert.ok(pops[i].at - pops[i - 1].at >= POP_GAP_MS, 'pops are not stacked');
  for (const r of ran) if (r.what !== 'line') assert.ok(r.sound, 'every burst is heard');
  // on time, it is the plan itself
  const p2 = new RevealPacer(plan), at = [];
  let t = 0;
  let onTime = 0;
  for (;;) { onTime++; const w = p2.run(t, (s) => at.push([t, s.what])); if (w < 0) break; t += w; }
  assert.ok(calls <= new Set(plan.map((s) => s.at)).size + 1, `it comes back when the next step is due, not sooner (${onTime} calls)`);
  assert.deepEqual(at, plan.map((s) => [s.at, s.what]));
});

test('the card\'s sounds have names of their own: the hill\'s sounds by those names still play (the review found the card\'s pop had replaced the balloon\'s)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../js/audio/sfx.js', import.meta.url), 'utf8');
  const names = [...src.matchAll(/^def\('([A-Za-z0-9]+)'/gm)].map((m) => m[1]);
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(twice, [], 'every sound is defined once (a second def replaces the first without a word)');
  const { Sfx, RECIPES, UI_SOUNDS } = await import('../js/audio/sfx.js');
  for (const n of Object.values(UI_SOUNDS)) assert.ok(RECIPES[n], n);
  // every sound the stuff on the hill names plays as itself, not as the soft thud for unknown names
  const data = fs.readFileSync(new URL('../js/world/props/stuffData.js', import.meta.url), 'utf8');
  const snds = new Set([...data.matchAll(/snd: '([A-Za-z0-9]+)'/g)].map((m) => m[1]));
  assert.ok(snds.has('pop'), 'the balloon arch pops');
  for (const n of [...snds, 'pop']) {
    if (!RECIPES[n]) continue;                        // (a name with no recipe is meant to thud)
    const calls = [];
    const fake = { thud: (k) => calls.push(['thud', k]), _one: (name) => calls.push(['one', name]) };
    Sfx.prototype.play.call(fake, n, 1);
    assert.deepEqual(calls, [['one', n]], `${n} plays as itself`);
  }
  // and the card's sounds are not played by the hill by name
  for (const n of Object.values(UI_SOUNDS)) { const calls = []; Sfx.prototype.play.call({ thud: () => calls.push('thud'), _one: () => calls.push('one') }, n, 1); assert.deepEqual(calls, ['thud'], n); }
});

test('the three best moments go first: records, then the most points; a short list is shown whole', async () => {
  const { topMoments, TOP_MOMENTS } = await import('../js/game/highlights.js');
  assert.equal(TOP_MOMENTS, 3);
  const lines = [L('Distance', 120), L('Big air', 40), L('Hang time', 30), L('Bounces', 12), L('Sheep', 400), L('Combo', 250), L('Gate', 90), L('Top speed', 60)];
  const none = lines.map(() => false);
  assert.deepEqual(topMoments(lines, none), [4, 5, 0], 'most points first');
  const rec = none.slice(); rec[3] = true;
  assert.deepEqual(topMoments(lines, rec), [3, 4, 5], 'a record beats bigger lines that are not records');
  assert.deepEqual(topMoments([L('a', 50), L('b', 50), L('c', 50), L('d', 50), L('e', 50)], []), [0, 1, 2], 'ties keep the card order');
  assert.deepEqual(topMoments(lines.slice(0, 4), none), [0, 1, 2, 3], 'four lines or fewer: nothing to fold away, in card order');
  assert.deepEqual(topMoments([L('Distance', 0), L('Penalty', -20), L('Big air', 0), L('Hang', 5), L('x', 0)], []), [3, 0, 2],
    'nothing scored much: the card is still never empty; a line that lost points is never a best moment');
  for (const bad of [null, undefined, 'x', 5, {}]) assert.deepEqual(topMoments(bad, null), []);
  assert.deepEqual(topMoments([null, L('a', 9), 'junk', L('b', 3), { label: 'c', points: NaN }, L('d', 7), L('e', 1)], null), [1, 5, 3], 'junk lines are skipped');
});
