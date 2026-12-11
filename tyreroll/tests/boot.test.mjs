import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { safeConfig, rendererAttempts, createRenderer, nextFrameOrTimeout } from '../js/boot/bootConfig.js';

const watch = (() => {
  const ctx = { globalThis: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync(new URL('../js/boot/watchdog.js', import.meta.url), 'utf8'), ctx);
  return ctx.TyreBootWatch;
})();

test('watchdog: booted in time says nothing', () => {
  assert.equal(watch.verdict({ booted: true, error: null, elapsed: 9000 }), null);
  assert.equal(watch.verdict({ booted: false, error: null, elapsed: 4999 }), null);
});
test('watchdog: 5 s without booting shows the card', () => {
  assert.equal(watch.verdict({ booted: false, error: null, elapsed: 5000 }).reason, 'timeout');
});
test('watchdog: an error during boot shows the card at once', () => {
  const v = watch.verdict({ booted: false, error: 'boom', elapsed: 10 });
  assert.equal(v.reason, 'error'); assert.equal(v.text, 'boom');
});
test('watchdog: retry address adds safe=1 once, keeps the rest', () => {
  assert.equal(watch.safeUrl('https://x/a/index.html'), 'https://x/a/index.html?safe=1');
  assert.equal(watch.safeUrl('https://x/?go=aim#k'), 'https://x/?go=aim&safe=1#k');
  assert.equal(watch.safeUrl('https://x/?safe=1'), 'https://x/?safe=1');
});
test('safe mode turns off shadows, grass and high DPI', () => {
  assert.deepEqual(safeConfig(new URLSearchParams('safe=1')), { safe: true, shadows: false, grass: false, maxDpr: 1 });
  assert.equal(safeConfig(new URLSearchParams('')).safe, false);
});
test('renderer: first attempt is the full one, retry is plain mediump', () => {
  const a = rendererAttempts('c');
  assert.equal(a.length, 2);
  assert.equal(a[0].powerPreference, 'high-performance');
  assert.deepEqual(a[1], { canvas: 'c', antialias: false, precision: 'mediump', failIfMajorPerformanceCaveat: false });
  assert.equal(rendererAttempts('c', { safe: true }).length, 1);
});
test('renderer: falls back when the first throws', () => {
  let n = 0;
  class R { constructor(o) { n++; if (o.antialias) throw new Error('no AA'); this.o = o; } getContext() { return { isContextLost: () => false }; } }
  const r = createRenderer(R, 'c');
  assert.equal(r.attempt, 1); assert.equal(n, 2); assert.equal(r.renderer.o.precision, 'mediump'); assert.deepEqual(r.errors, ['no AA']);
});
test('renderer: a context lost at creation counts as a failure', () => {
  class R { constructor(o) { this.o = o; } getContext() { return { isContextLost: () => !!this.o.antialias } ; } }
  assert.equal(createRenderer(R, 'c').attempt, 1);
});
test('renderer: both failing throws with both reasons', () => {
  class R { constructor() { throw new Error('nope'); } }
  assert.throws(() => createRenderer(R, 'c'), /nope \/ nope/);
});
test('next frame never hangs when no frames come', async () => {
  const t = Date.now();
  await nextFrameOrTimeout(() => {}, setTimeout, 30);
  assert.ok(Date.now() - t < 1000);
});
test('watchdog: an empty query gets no stray &', () => {
  assert.equal(watch.safeUrl('https://x/index.html?'), 'https://x/index.html?safe=1');
});

test('watchdog: WebGL that will not start (hardware acceleration off) is said in plain English, no raw error (1.36)', () => {
  for (const raw of ['Uncaught Error: WebGL could not start: Error creating WebGL context. / Error creating WebGL context.',
    'THREE.WebGLRenderer: Error creating WebGL context.', 'Uncaught Error: THREE.WebGLRenderer: A WebGL context could not be created. Reason: Web page caused context loss and was blocked']) {
    const v = watch.verdict({ booted: false, error: raw, elapsed: 10 });
    assert.equal(v.reason, 'nowebgl', raw);
    assert.match(v.text, /3D hardware acceleration \/ WebGL is turned off in this browser/);
    assert.doesNotMatch(v.text, /Uncaught|THREE|Error creating/);
  }
  // any other error keeps its own words
  assert.equal(watch.verdict({ booted: false, error: 'boom', elapsed: 10 }).reason, 'error');
});
