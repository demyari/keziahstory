// Tyre Roll boot watchdog (Clean-Slate M0). A classic script, not a module: it runs even when a module fails to
// load or parse, which is exactly the "Mowing the paddocks..." hang it is here to catch.
//
// If window.__tyrerollBooted is not true within 5 s, or an uncaught error or rejection happens before it is, the
// loading screen is replaced by a recovery card with a "Retry Low-Spec Mode" button that reloads with ?safe=1.
// Everything it needs is in this file and the inline style in index.html: no image, font or module.
(function (root) {
  'use strict';
  var BOOT_LIMIT_MS = 5000;
  // (1.36) the renderer could not get a WebGL context at all: almost always hardware acceleration switched off in the
  // browser (or the GPU blocked). Said in plain words; the raw error goes to the console only.
  var NO_WEBGL = /WebGL could not start|Error creating WebGL context|WebGL context could not be created|WebGL(Renderer)?[^a-z]*(is )?not supported|webglcontextcreationerror/i;
  var NO_WEBGL_TEXT = '3D hardware acceleration / WebGL is turned off in this browser.';

  /** What the card should say, or null for "leave it": pure, so Node can test it. */
  function verdict(s) {
    if (s.booted) return null;
    if (s.error && NO_WEBGL.test(String(s.error))) return { reason: 'nowebgl', text: NO_WEBGL_TEXT };
    if (s.error) return { reason: 'error', text: String(s.error).slice(0, 160) };
    if (s.elapsed >= BOOT_LIMIT_MS) return { reason: 'timeout', text: 'The game took too long to start.' };
    return null;
  }

  /** The address to retry at: the same page with safe=1 (kept once, other parameters kept). */
  function safeUrl(href) {
    var u = String(href || '');
    var hash = '', i = u.indexOf('#');
    if (i >= 0) { hash = u.slice(i); u = u.slice(0, i); }
    if (/[?&]safe=1(&|$)/.test(u)) return u + hash;
    return u + (u.indexOf('?') < 0 ? '?' : /[?&]$/.test(u) ? '' : '&') + 'safe=1' + hash;
  }

  root.TyreBootWatch = { verdict: verdict, safeUrl: safeUrl, BOOT_LIMIT_MS: BOOT_LIMIT_MS };
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var t0 = Date.now(), firstError = null, shown = false;
  window.__tyrerollBooted = window.__tyrerollBooted === true;

  function show(v, force) {
    if (shown || (!force && window.__tyrerollBooted === true)) return;
    shown = true;
    var boot = document.getElementById('boot');
    if (!boot) { boot = document.createElement('div'); boot.id = 'boot'; document.body.appendChild(boot); }
    boot.className = 'recover';
    boot.innerHTML = '';
    var card = document.createElement('div'); card.className = 'rc-card'; card.setAttribute('role', 'alertdialog');
    var safe = /[?&]safe=1(&|$)/.test(location.search), noGL = v.reason === 'nowebgl';
    var h = document.createElement('h1'); h.textContent = noGL ? '3D is turned off' : 'Tyre Roll could not start';
    var p = document.createElement('p'); p.textContent = noGL
      ? v.text + ' Tyre Roll needs it to draw the hill. Turn on "Use graphics acceleration when available" (or "hardware acceleration") in the browser\'s settings, restart the browser, then try again.'
      : v.reason === 'timeout'
        ? 'This phone took too long to set up the 3D hill. Low-spec mode turns off shadows, grass and sharp pixels.'
        : 'Something went wrong while setting up the 3D hill. Low-spec mode turns off shadows, grass and sharp pixels.';
    var small = document.createElement('p'); small.className = 'rc-why'; small.textContent = noGL ? (safe ? 'Low-spec mode could not start it either.' : 'Low-spec mode may still work on some phones.') : v.text;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'rc-btn'; b.id = 'rcRetry';
    b.textContent = safe ? 'Try Again' : 'Retry Low-Spec Mode';
    b.addEventListener('click', function () { location.href = safeUrl(location.href); if (safe) location.reload(); });
    card.appendChild(h); card.appendChild(p); card.appendChild(small); card.appendChild(b);
    boot.appendChild(card);
    window.__tyrerollRecovery = v;
  }
  function check() {
    var v = verdict({ booted: window.__tyrerollBooted === true, error: firstError, elapsed: Date.now() - t0 });
    if (v) show(v);
  }
  window.addEventListener('error', function (e) {
    if (window.__tyrerollBooted === true) return;
    // (a failed <img> or <link> fires a non-bubbling error too: only script errors count)
    if (e && e.target && e.target !== window && e.target.tagName && e.target.tagName !== 'SCRIPT') return;
    if (!firstError) firstError = (e && (e.message || (e.error && e.error.message))) || 'A script failed to load';
    check();
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    if (window.__tyrerollBooted === true) return;
    var r = e && e.reason;
    if (!firstError) firstError = (r && r.message) || String(r || 'A promise failed');
    check();
  });
  // (a timer, not requestAnimationFrame: a hidden page gets no frames, and this must still fire)
  setTimeout(check, BOOT_LIMIT_MS);
  /** The game says it failed (main.js's own catch): show the card at once. */
  // (the first frame may already be up, the rest of the hill not: the game saying it failed always shows the card)
  window.__tyrerollBootFailed = function (err) {
    if (!firstError) firstError = (err && err.message) || String(err);
    show(verdict({ booted: false, error: firstError, elapsed: 0 }), true);
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
