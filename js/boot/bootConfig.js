// Boot settings and the WebGL renderer with its low-spec retry (Clean-Slate M0). No three.js import: the renderer
// class is passed in, so Node tests can hand it a fake.

/** ?safe=1: what low-spec mode turns off. */
export function safeConfig(params) {
  const on = !!params && typeof params.get === 'function' && params.get('safe') === '1';
  return { safe: on, shadows: !on, grass: !on, maxDpr: on ? 1 : null };
}

/** The options tried in turn: the full renderer, then the plain one the spec asks for. */
export function rendererAttempts(canvas, { safe = false, antialias = true } = {}) {
  const full = { canvas, antialias, powerPreference: 'high-performance' };
  const plain = { canvas, antialias: false, precision: 'mediump', failIfMajorPerformanceCaveat: false };
  return safe ? [plain] : [full, plain];
}

/**
 * Make the renderer, trying each set of options once. Returns { renderer, attempt, errors }; throws (with every
 * reason) if none worked, so the boot watchdog shows its card.
 */
export function createRenderer(Renderer, canvas, opts = {}) {
  const errors = [];
  const list = rendererAttempts(canvas, opts);
  for (let i = 0; i < list.length; i++) {
    try {
      const r = new Renderer(list[i]);
      // (a renderer can be made over a context that is already lost: that is a failure too)
      const gl = r.getContext && r.getContext();
      if (gl && gl.isContextLost && gl.isContextLost()) throw new Error('WebGL context lost at creation');
      return { renderer: r, attempt: i, options: list[i], errors };
    } catch (e) {
      errors.push((e && e.message) || String(e));
    }
  }
  throw new Error('WebGL could not start: ' + errors.join(' / '));
}

/**
 * Wait for the next frame, but never longer than `ms`: a hidden page (a Play pre-launch device, a phone with the screen
 * off) gets no animation frames, and the boot must not hang on one.
 */
export function nextFrameOrTimeout(raf, setT, ms = 60) {
  return new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    try { raf(() => setT(go, 0)); } catch (_) { /* no frames at all */ }
    setT(go, ms);
  });
}
