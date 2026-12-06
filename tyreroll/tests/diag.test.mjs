// The diagnostics panel's wording, from the game's own snapshot. Run: node --test tests/diag.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { diagRows, diagLine, diagText } from '../js/ui/diag.js';

const base = () => ({
  v: 1, three: '170', state: 'run', gfx: 1, site: 'trig', seed: 7,
  run: { speed: 10, distance: 123.4, ground: 'pasture' },
  render: { calls: 150, triangles: 400000, dpr: 1.5, canvas: [1200, 540], gl: 'Some GPU' },
  perf: { fps: 58, worstMs: 21, frameMs: 17, updateMs: 3.2, renderMs: 4.1 },
  audio: { ok: true, state: 'running', muted: false, sampleRate: 48000, outputLatencyMs: 40, played: 12, late: 1, dropped: 0, errors: 0, resumes: 2, resumeFails: 0, lastError: '' },
  mp: null,
});
const find = (rows, title, label) => rows.find((s) => s.title === title).rows.find((r) => r[0] === label);

test('a healthy single-player snapshot has no warnings and says the plain facts', () => {
  const rows = diagRows(base());
  assert.deepEqual(rows.map((s) => s.title), ['Picture', 'Sound', 'Game']);
  assert.ok(rows.every((s) => s.rows.every((r) => !r[2])), 'nothing flagged');
  assert.match(find(rows, 'Picture', 'Frames a second')[1], /^58 /);
  assert.equal(find(rows, 'Picture', '3D library')[1], 'three.js r170');
  assert.match(find(rows, 'Game', 'Tyre')[1], /36 km\/h, 123 m, on pasture/);
});

test('what is wrong is flagged: slow frames, a stopped sound engine, lost sounds, a relayed link, a failed direct link', () => {
  const s = base();
  s.perf.fps = 24; s.audio.state = 'suspended'; s.audio.dropped = 3; s.audio.resumeFails = 1;
  s.mp = { active: true, mode: 'relay', playout: { delayMs: 520, received: 100, late: 4, duplicate: 0, jitterMs: 80, peakLateMs: 420, starvedFrames: 90, frames: 600 }, events: { received: 5, played: 4, dropped: 1 },
    link: { net: { brokers: 2, brokersTotal: 3, rtc: { state: 'failed', reason: 'the other phone did not answer the offer', attempt: 3 } } } };
  const rows = diagRows(s);
  assert.equal(find(rows, 'Picture', 'Frames a second')[2], true);
  assert.equal(find(rows, 'Sound', 'Sound engine')[2], true);
  assert.equal(find(rows, 'Sound', 'Sounds played / late / lost')[2], true);
  assert.equal(find(rows, 'Sound', 'Restarts / failed restarts')[2], true);
  assert.equal(find(rows, 'Two players', 'Link')[2], true);
  assert.equal(find(rows, 'Two players', 'Their picture is behind by')[2], true);
  assert.equal(find(rows, 'Two players', 'Frames spent waiting for an update')[2], true);
  assert.match(find(rows, 'Two players', 'Direct link')[1], /failed: the other phone did not answer the offer \(try 3\)/);
  assert.match(diagText(s), /Sound engine: suspended {2}<-- look at this/);
});

test('a muted game with a suspended engine is not a fault; missing numbers never print NaN or undefined', () => {
  const s = base(); s.audio.muted = true; s.audio.state = 'suspended';
  assert.ok(!find(diagRows(s), 'Sound', 'Sound engine')[2]);
  const bare = { state: 'title', three: '170', gfx: 0, perf: {}, render: {}, audio: { ok: false }, mp: { active: true, mode: '' } };
  const text = diagText(bare) + diagLine(bare);
  assert.ok(!/NaN|undefined|null/.test(text), text);
  assert.equal(diagRows(null).length, 0); assert.equal(diagLine(null), '');
});

test('the one-line readout names frame rate, draws, sound and, in a two-player game, the link', () => {
  const s = base();
  assert.equal(diagLine(s), '58 fps · worst 21 ms · 150 draws · sound running');
  s.audio.dropped = 2; s.mp = { active: true, mode: 'direct', playout: { delayMs: 140, starvedFrames: 3 } };
  assert.equal(diagLine(s), '58 fps · worst 21 ms · 150 draws · sound running (2 lost) · direct 140 ms behind, waited 3');
});

test('updates that were thrown away as unusable are shown and flagged (a build that sends nonsense shows up here)', () => {
  const s = base();
  s.mp = { active: true, mode: 'lan', playout: { delayMs: 120, received: 0, late: 0, duplicate: 0, refused: 218, jitterMs: 4, peakLateMs: 30, starvedFrames: 0, frames: 0 }, events: { received: 8, played: 0, dropped: 0, refused: 0 }, link: null, wrongVersion: 3 };
  const rows = diagRows(s);
  const r = find(rows, 'Two players', 'Updates received / late / repeated / unusable');
  assert.equal(r[1], '0 / 0 / 0 / 218');
  assert.equal(r[2], true);
  const v = find(rows, 'Two players', 'Messages in another version of the game / from another round');
  assert.equal(v[1], '3 / 0'); assert.equal(v[2], true);
  // an event that had to happen and could not be kept is flagged; a thud turned away from a full queue is only counted
  assert.deepEqual(find(rows, 'Two players', 'Their events turned away / lost').slice(1), ['0 / 0', false]);
  s.mp.events.refused = 12;
  assert.deepEqual(find(diagRows(s), 'Two players', 'Their events turned away / lost').slice(1), ['12 / 0', false]);
  s.mp.events.lost = 2;
  assert.deepEqual(find(diagRows(s), 'Two players', 'Their events turned away / lost').slice(1), ['12 / 2', true]);
  assert.match(diagText(s), /unusable: 0 \/ 0 \/ 0 \/ 218 +<-- look at this/);
  // a healthy link flags neither
  s.mp.playout.refused = 0; s.mp.playout.received = 300; s.mp.wrongVersion = 0;
  const ok = diagRows(s);
  assert.ok(!find(ok, 'Two players', 'Updates received / late / repeated / unusable')[2]);
  assert.ok(!find(ok, 'Two players', 'Messages in another version of the game / from another round')[2]);
});

test('a shader patch that did not apply (after a three.js upgrade) is shown and flagged', () => {
  const s = base();
  s.shaders = { patched: 31, failed: [] };
  let r = find(diagRows(s), 'Picture', 'Shader changes');
  assert.equal(r[1], '31 applied'); assert.ok(!r[2]);
  s.shaders.failed = ['grass vertex: "#include <begin_vertex>"'];
  r = find(diagRows(s), 'Picture', 'Shader changes');
  assert.match(r[1], /1 FAILED: grass vertex/); assert.equal(r[2], true);
});

test('taking turns: what their tyre did to the hill is shown, and anything refused is flagged', () => {
  const s = base();
  s.mp = { active: true, mode: 'direct', playout: { delayMs: 120, received: 300 }, events: { received: 40, played: 40, dropped: 0 }, link: null, wrongVersion: 0,
    props: { sent: 0, contacts: 44, refused: 0, skipped: 0, moved: 1, told: 13 } };
  const label = 'Their hits on the hill felt / things broken / refused';
  const r = find(diagRows(s), 'Two players', label);
  assert.equal(r[1], '44 / 13 / 0'); assert.ok(!r[2]);
  s.mp.props.refused = 2;
  assert.equal(find(diagRows(s), 'Two players', label)[2], true);
  // not taking turns (or nothing has happened yet): the row is not there
  s.mp.props = { sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 };
  assert.equal(find(diagRows(s), 'Two players', label), undefined);
  delete s.mp.props;
  assert.equal(find(diagRows(s), 'Two players', label), undefined);
});

test('sound: what is kept in memory is shown, and a phone that cannot, or a sound that failed to render, is flagged', () => {
  const s = base();
  assert.equal(diagRows(s).find((x) => x.title === 'Sound').rows.some((r) => /memory/.test(r[0])), false, 'an older sound report has no such rows');
  s.audio.bank = { can: true, ready: 30, failed: 0, buffers: 51, mb: 5.8, ms: 190, busy: false };
  Object.assign(s.audio, { live: 2, merged: 7, culled: 1, stolen: 0, voices: 3, maxVoices: 16 });
  let rows = diagRows(s);
  assert.equal(find(rows, 'Sound', 'Sounds kept in memory')[1], '30 (5.8 MB, 190 ms to make)');
  assert.ok(!find(rows, 'Sound', 'Sounds kept in memory')[2]);
  assert.equal(find(rows, 'Sound', 'Played the slow way / folded together / too far / cut short')[1], '2 / 7 / 1 / 0');
  assert.equal(find(rows, 'Sound', 'Sounds at once')[1], '3 of 16');
  s.audio.bank.failed = 2; s.audio.bank.busy = true;
  rows = diagRows(s);
  assert.equal(find(rows, 'Sound', 'Sounds kept in memory')[1], '30 (5.8 MB, still making), 2 FAILED');
  assert.equal(find(rows, 'Sound', 'Sounds kept in memory')[2], true);
  s.audio.bank = { can: false, ready: 0, failed: 0, mb: 0, ms: 0 };
  rows = diagRows(s);
  assert.match(find(rows, 'Sound', 'Sounds kept in memory')[1], /cannot/);
  assert.equal(find(rows, 'Sound', 'Sounds kept in memory')[2], true);
});

test('the panel says which build this is, and it is the build the Android app says it is', async () => {
  const { VERSION, BUILD } = await import('../js/version.js');
  const fs = await import('node:fs');
  const gradle = fs.readFileSync(new URL('../../tyreroll-android/build.gradle.kts', import.meta.url), 'utf8');
  assert.equal(/versionName = "([^"]+)"/.exec(gradle)[1], VERSION);
  assert.equal(+/versionCode = (\d+)/.exec(gradle)[1], BUILD);
  const rows = diagRows({ perf: {}, render: {} }).flatMap((s) => s.rows);
  const row = rows.find((r) => r[0] === 'Game version');
  assert.ok(row && row[1].includes(VERSION) && row[1].includes(String(BUILD)), 'shown in the panel (and so in what Copy gives)');
  assert.ok(diagText({ perf: {}, render: {} }).includes('Game version'));
});
