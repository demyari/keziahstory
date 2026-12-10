// The announcer (audio/callouts.js, audio/voice.js) and the recorded music beds (audio/music.js), against the stand-in
// Web Audio in tests/lib/fakeAudio.mjs. Whether they sound right on a phone speaker is for the player to say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeAudioContext, FakeOfflineAudioContext } from './lib/fakeAudio.mjs';
import { Sfx } from '../js/audio/sfx.js';
import { Music, BED_GAIN } from '../js/audio/music.js';
import { Callouts, COOLDOWN, LINES, calloutForEvent, sheepNear, HARD_LAUNCH } from '../js/audio/callouts.js';
import { Voice } from '../js/audio/voice.js';
import { FIELDS, SETTING_ROWS, defaultSettings } from '../js/game/settings.js';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));

// ------------------------------------------------------------------------------------------------ which line, when

test('callouts: every line named is in the manifest', () => {
  const have = manifest.audio.kiwi_callouts;
  for (const ids of Object.values(LINES)) for (const id of ids) assert.ok(have[id], id);
  assert.equal(new Set(Object.values(LINES).flat()).size, Object.keys(have).length, 'every clip is used');
});

test('callouts: nothing more is said for 6 seconds after any line', () => {
  const c = new Callouts();
  assert.equal(COOLDOWN, 6);
  assert.equal(c.pick('fence', 10), 'callout_through_the_fence');
  assert.equal(c.pick('letterbox', 11), null);
  assert.equal(c.pick('fence', 15.99), null);
  assert.equal(c.pick('letterbox', 16), 'callout_munted_letterbox');
  assert.equal(c.said, 2);
});

test('callouts: the setting off says nothing at all', () => {
  const c = new Callouts({ on: false });
  for (const k of Object.keys(LINES)) assert.equal(c.pick(k, 100), null);
  assert.equal(c.launched(1, 0), null);
});

test('callouts: a hard throw is "sent it", a soft one is not, and only once a throw', () => {
  const c = new Callouts();
  assert.equal(c.launched(HARD_LAUNCH - 0.05, 0), null);
  assert.equal(c.launched(0.95, 0), 'callout_sent_it');
  assert.equal(c.launched(0.95, 100), null, 'once a throw');
  c.newThrow();
  assert.equal(c.launched(0.95, 200), 'callout_sent_it');
});

test('callouts: big air by height or by time, once a throw', () => {
  const c = new Callouts();
  assert.equal(c.air(3, 0.5, 0), null);
  assert.equal(c.air(10, 0.5, 0), 'callout_massive_air');
  assert.equal(c.air(20, 3, 50), null);
  c.newThrow();
  assert.equal(c.air(1, 2, 100), 'callout_massive_air');
});

test('callouts: the end of a run says gold over a high score, and the two high-score lines take turns', () => {
  const c = new Callouts();
  assert.equal(c.result(true, true, 0), 'callout_gold_medal');
  assert.equal(c.result(false, true, 10), 'callout_choice_roll');
  assert.equal(c.result(false, true, 20), 'callout_absolute_ripper');
  assert.equal(c.result(false, false, 30), null);
});

test('callouts: the hill\'s events that are called out', () => {
  assert.equal(calloutForEvent('postSnap', {}), 'fence');
  assert.equal(calloutForEvent('gateBurst', {}), 'fence');
  assert.equal(calloutForEvent('wireBreak', {}), 'fence');
  assert.equal(calloutForEvent('letterboxLaunched', {}), 'letterbox');
  assert.equal(calloutForEvent('sheepHit', {}), 'sheep');
  assert.equal(calloutForEvent('cowHit', {}), '');
  assert.equal(calloutForEvent('wireHit', {}), '');
});

test('callouts: a sheep close to a fast tyre is a near miss; a slow tyre, a far sheep, a dead or hidden one is not', () => {
  const list = [{ kind: 'cow', x: 0, z: 1 }, { kind: 'sheep', x: 5, z: 0 }];
  assert.equal(sheepNear(list, 0, 0, 20), false);
  assert.equal(sheepNear(list, 4, 0, 20), true);
  assert.equal(sheepNear(list, 4, 0, 3), false);
  assert.equal(sheepNear([{ kind: 'sheep', x: 0, z: 0, dead: true }], 0, 0, 20), false);
  assert.equal(sheepNear([{ kind: 'sheep', x: 0, z: 0, hidden: true }], 0, 0, 20), false);
});

test('settings: "Voice callouts" is a setting, on unless chosen off, with a row on the settings screen', () => {
  assert.ok(FIELDS.voice);
  assert.equal(defaultSettings().voice, 1);
  assert.equal(defaultSettings({ reducedMotion: true }).voice, 1);
  const row = SETTING_ROWS.find((r) => r.field === 'voice');
  assert.ok(row);
  assert.deepEqual(row.choices.map((c) => c[1]), [0, 1]);
});

// ------------------------------------------------------------------------------------------------ playing a line

function engine() {
  FakeAudioContext.startState = 'running'; FakeAudioContext.failNext = 0;
  const sfx = new Sfx({ AudioContextClass: FakeAudioContext });
  sfx.ensureRunning('test');
  sfx.ctx.takeStarted();
  return sfx;
}

test('voice: a decoded line plays through the master and dips the music; an undecoded one is counted as missed', () => {
  const sfx = engine();
  let ducked = 0, t = 50;
  const v = new Voice(sfx, { on: true, lines: {}, music: { duck: (s) => { ducked = s; } }, now: () => t });
  v._attach();
  v.buf.callout_sent_it = sfx.ctx.createBuffer(1, 4800, 48000);
  assert.equal(v.launched(1), 'callout_sent_it');
  const s = sfx.ctx.takeStarted().filter((x) => x.buffer === v.buf.callout_sent_it);
  assert.equal(s.length, 1);
  assert.ok(ducked > 0, 'the music dips');
  assert.equal(v.say('fence'), null, 'inside the cooldown');
  t += 7;
  assert.equal(v.say('fence'), 'callout_through_the_fence');
  assert.equal(v.report().missed, 1);
});

test('voice: turned off, the line playing stops and nothing more is said', () => {
  const sfx = engine();
  const v = new Voice(sfx, { on: true, lines: {} });
  v._attach();
  v.buf.callout_through_the_fence = sfx.ctx.createBuffer(1, 48000, 48000);
  v.say('fence');
  const src = v.playing;
  assert.ok(src);
  v.setOn(false);
  assert.ok(Number.isFinite(src.stoppedAt));
  sfx.ctx.currentTime += 20;
  assert.equal(v.say('fence'), null);
});

test('voice: with no sound engine (Node, a phone with no audio) it never throws', () => {
  const v = new Voice(null, { on: true, lines: { callout_sent_it: 'x.mp3' } });
  assert.doesNotThrow(() => { v.load(); v.launched(1); v.result(true, true); v.stop(); });
});

// ------------------------------------------------------------------------------------------------ the recorded beds

async function musicRig(load) {
  const sfx = engine();
  FakeOfflineAudioContext.mode = 'ok';
  sfx._OAC = FakeOfflineAudioContext;       // (the band makes its tunes on the stand-in, as in music-play.test.mjs)
  const music = new Music(sfx, { volume: 1, sync: true, beds: { menu: 'menu.mp3', roll: 'roll.mp3' }, loadBed: load });
  const sig = { scene: 'title', speed: 0, air: false, fire: false, water: false };
  const step = (secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) { sfx.ctx.currentTime += dt; music.update(dt, sig); } };
  return { sfx, music, sig, step, ctx: sfx.ctx };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('beds: once decoded, the title plays the recorded bed (one loop, at its own gain), and the band does not make that tune', async () => {
  const beds = {};
  const { music, step, ctx } = await musicRig((url, c) => Promise.resolve(beds[url] = c.createBuffer(2, 44100 * 44, 44100)));
  await music.whenReady(); await tick();
  ctx.takeStarted();
  step(0.2);
  const loops = ctx.takeStarted().filter((s) => s.loop);
  assert.equal(loops.length, 1);
  assert.equal(loops[0].buffer, beds['menu.mp3']);
  assert.equal(music.report().bed, true);
  assert.equal(music.buf.menu.length, 0, 'the band\'s waiting tune is let go');
  assert.equal(music.state['menu/rhythm'], 4);
  const g = loops[0].out[0];
  assert.equal(g.gain.peak(), BED_GAIN.menu, 'its own gain');
});

test('beds: a bed that cannot be had leaves the band\'s tune playing, and says why', async () => {
  const { music, step, ctx } = await musicRig(() => Promise.reject(new Error('offline')));
  await music.whenReady(); await tick();
  ctx.takeStarted();
  step(0.2);
  const loops = ctx.takeStarted().filter((s) => s.loop && s.buffer && s.buffer.sampleRate === 24000);
  assert.equal(loops.length, 3, 'the three layers of the waiting tune');
  assert.match(music.report().beds, /menu:failed/);
  assert.match(music.stats.lastError, /offline/);
});

test('beds: a bed that arrives while the band\'s tune is playing takes over from it', async () => {
  let give;
  const late = new Promise((r) => { give = r; });
  const { music, step, ctx } = await musicRig((url, c) => (url === 'menu.mp3' ? late.then(() => c.createBuffer(2, 44100 * 44, 44100)) : new Promise(() => {})));
  await music.whenReady();
  step(0.2);
  const band = music.deck;
  assert.ok(band && !band.bed);
  give(); await tick(); await tick();
  assert.ok(music.deck.bed, 'the bed plays now');
  assert.ok(band.src.every((s) => !s || Number.isFinite(s.stoppedAt)), 'the band\'s layers are stopped');
});

test('beds: music off fetches nothing', async () => {
  let asked = 0;
  const sfx = engine();
  const m = new Music(sfx, { volume: 0, beds: { menu: 'm.mp3' }, loadBed: () => { asked++; return new Promise(() => {}); } });
  assert.equal(asked, 0);
  m.setVolume(1);
  assert.equal(asked, 1, 'turned on: fetched then');
});

// (review, 2026-12-10: the cooldown read the audio clock while it ran and the page clock while it did not; they start
// at different zeros, so one line picked while suspended could silence the announcer for minutes)
test('voice: the cooldown runs on one clock, whatever the audio was doing when the last line was picked', () => {
  const sfx = engine();
  let t = 900;
  const v = new Voice(sfx, { on: true, lines: {}, now: () => t });
  v._attach();
  v.buf.callout_through_the_fence = sfx.ctx.createBuffer(1, 4800, 48000);
  v.buf.callout_munted_letterbox = sfx.ctx.createBuffer(1, 4800, 48000);
  sfx.ctx.state = 'suspended';
  assert.equal(v.say('fence'), 'callout_through_the_fence');
  sfx.ctx.state = 'running'; sfx.ctx.currentTime = 3;
  t = 907;
  assert.equal(v.say('letterbox'), 'callout_munted_letterbox', '7 s on the page clock: said');
});

// (review, 2026-12-10: a line asked for while the audio was suspended was dropped, with its cooldown spent)
test('voice: a line asked for while the sound is suspended plays when it comes back soon after, and is let go if not', () => {
  const sfx = engine();
  let t = 100;
  const v = new Voice(sfx, { on: true, lines: {}, now: () => t });
  v._attach();
  v.buf.callout_gold_medal = sfx.ctx.createBuffer(1, 4800, 48000);
  sfx.ctx.state = 'suspended';
  v.result(true, false);
  v.update();
  assert.equal(v.report().said, 0);
  sfx.ctx.state = 'running'; t += 0.8;
  v.update();
  assert.equal(v.report().said, 1, 'played once the sound is back');
  sfx.ctx.state = 'suspended'; t += 10;
  v.buf.callout_through_the_fence = sfx.ctx.createBuffer(1, 4800, 48000);
  v.say('fence');
  t += 3; sfx.ctx.state = 'running';
  v.update();
  assert.equal(v.report().said, 1, 'too late: let go');
  assert.equal(v.report().missed, 1);
});
