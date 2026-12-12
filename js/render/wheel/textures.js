// Procedural canvas textures for the wheel: tread tiles (cached per pattern), a sidewall lettering ring (per wheel),
// a tiny sky/ground reflection cube for the metal, and a radial streak for the far-away spoke shimmer.
// Everything is generated offline; in Node (no document) every function returns null and the wheel builds untextured.
import * as THREE from '../../../vendor/three.module.min.js';

const HAS_DOM = typeof document !== 'undefined' && !!document.createElement;
const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296); }
const hexCss = (hex, a = 1) => `rgba(${hex >> 16 & 255},${hex >> 8 & 255},${hex & 255},${a})`;
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

function finish(cv, repeatS = true) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Tread tile, a greyscale multiplier on the tread colour. u (canvas x) runs round the tyre and repeats; v (canvas y)
 * runs across the tread zone, shoulder to shoulder. kind: 'road' | 'roadRound' | 'slick' | 'ribs' | 'ribRound' |
 * 'runner' | 'truckRib'.
 */
export function treadTexture(kind) {
  if (!HAS_DOM || !kind) return null;
  const key = 'tread:' + kind;
  if (cache.has(key)) return cache.get(key);
  const S = 256, cv = canvas(S, S), g = cv.getContext('2d');
  const rnd = rng(kind.length * 977 + 13);
  // base: worn centre a little lighter than the shoulders
  const grad = g.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, grey(178)); grad.addColorStop(0.3, grey(214)); grad.addColorStop(0.5, grey(226)); grad.addColorStop(0.7, grey(214)); grad.addColorStop(1, grey(178));
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { g.fillStyle = grey(rnd() < 0.5 ? 120 : 255, 0.05 + rnd() * 0.06); g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2); }
  const dark = grey(34), mid = grey(70);
  if (kind === 'road') {
    // shoulder blocks: lateral slots
    const slots = 6;
    for (let i = 0; i < slots; i++) {
      const x = (i + 0.5) * S / slots;
      g.fillStyle = dark;
      g.fillRect(x - 4, 0, 8, S * 0.2); g.fillRect(x - 4 + S / slots / 2, S * 0.8, 8, S * 0.2);
      g.fillStyle = mid;
      g.fillRect(x + 4, 0, 2, S * 0.2); g.fillRect(x + 4 + S / slots / 2, S * 0.8, 2, S * 0.2);
    }
    // sipes on the ribs
    g.strokeStyle = grey(60, 0.9); g.lineWidth = 1.6;
    for (let i = -2; i < 14; i++) {
      const x = i * S / 12;
      g.beginPath(); g.moveTo(x, S * 0.29); g.lineTo(x + 12, S * 0.40); g.stroke();
      g.beginPath(); g.moveTo(x + 10, S * 0.45); g.lineTo(x - 2, S * 0.55); g.stroke();
      g.beginPath(); g.moveTo(x, S * 0.60); g.lineTo(x + 12, S * 0.71); g.stroke();
    }
    // circumferential grooves
    for (const v of [0.235, 0.425, 0.575, 0.765]) {
      g.fillStyle = dark; g.fillRect(0, v * S - 6, S, 12);
      g.fillStyle = grey(12); g.fillRect(0, v * S - 2.5, S, 5);
      g.fillStyle = grey(250, 0.35); g.fillRect(0, v * S - 7.5, S, 1.5); g.fillRect(0, v * S + 6, S, 1.5);
    }
  } else if (kind === 'roadRound') {
    // swept grooves either side of a plain centre band, staggered
    g.lineCap = 'round';
    const sweep = (x0, up, w) => {
      for (const dx of [-S, 0, S]) {
        g.beginPath();
        const y0 = S / 2 + (up ? -1 : 1) * S * 0.07, y1 = S / 2 + (up ? -1 : 1) * S * 0.47;
        g.moveTo(x0 + dx, y0);
        g.bezierCurveTo(x0 + dx + S * 0.2, y0 + (y1 - y0) * 0.15, x0 + dx + S * 0.34, y0 + (y1 - y0) * 0.6, x0 + dx + S * 0.4, y1);
        g.lineWidth = w; g.stroke();
      }
    };
    g.strokeStyle = dark;
    sweep(S * 0.05, true, 9); sweep(S * 0.55, true, 9); sweep(S * 0.3, false, 9); sweep(S * 0.8, false, 9);
    g.strokeStyle = grey(52);
    sweep(S * 0.3, true, 4); sweep(S * 0.8, true, 4); sweep(S * 0.05, false, 4); sweep(S * 0.55, false, 4);
  } else if (kind === 'ribs' || kind === 'ribRound' || kind === 'runner') {
    // plain grooves right round and nothing else: aircraft, wheelbarrow, drag front runner
    const at = kind === 'ribs' ? [0.2, 0.4, 0.6, 0.8] : kind === 'ribRound' ? [0.14, 0.32, 0.5, 0.68, 0.86] : [0.36, 0.64];
    const w = kind === 'ribs' ? 9 : kind === 'ribRound' ? 13 : 7;
    for (const v of at) {
      g.fillStyle = dark; g.fillRect(0, v * S - w / 2, S, w);
      g.fillStyle = grey(10); g.fillRect(0, v * S - w / 4, S, w / 2);
      g.fillStyle = grey(250, 0.3); g.fillRect(0, v * S - w / 2 - 1.5, S, 1.5); g.fillRect(0, v * S + w / 2, S, 1.5);
    }
    if (kind === 'ribs') {            // wear-depth dimples in the ribs and a mould line
      g.fillStyle = grey(50, 0.8);
      g.beginPath(); g.arc(S * 0.3, S * 0.5, 3, 0, 7); g.fill();
      g.beginPath(); g.arc(S * 0.8, S * 0.3, 3, 0, 7); g.fill();
      g.beginPath(); g.arc(S * 0.8, S * 0.7, 3, 0, 7); g.fill();
    }
  } else if (kind === 'truckRib') {
    // steer / trailer rib: four zigzag grooves, solid shoulders with shallow notches, short sipes off the groove edges
    const zig = (v, amp, n, lw, col) => {
      g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'miter'; g.beginPath();
      for (let i = 0; i <= n * 2; i++) { const x = i * S / (n * 2), y = v * S + (i % 2 ? amp : -amp); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    };
    g.strokeStyle = grey(70, 0.85); g.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) {
      const x = (i + 0.5) * S / 16;
      for (const v of [0.2, 0.4, 0.6, 0.8]) { g.beginPath(); g.moveTo(x, v * S - 14); g.lineTo(x + 3, v * S + 14); g.stroke(); }
    }
    for (const v of [0.2, 0.4, 0.6, 0.8]) { zig(v, 4, 8, 13, dark); zig(v, 4, 8, 5, grey(10)); }
    g.fillStyle = grey(60, 0.9);
    for (let i = 0; i < 8; i++) { const x = (i + 0.25) * S / 8; g.fillRect(x, 0, 5, S * 0.06); g.fillRect(x + S / 16, S * 0.94, 5, S * 0.06); }
  } else {   // slick: file tread on the shoulders, mould line, wear dimples
    g.strokeStyle = grey(90, 0.5); g.lineWidth = 1;
    for (let i = 0; i < 64; i++) {
      const x = i * 4;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 5, S * 0.2); g.stroke();
      g.beginPath(); g.moveTo(x, S); g.lineTo(x + 5, S * 0.8); g.stroke();
    }
    g.fillStyle = grey(110, 0.5); g.fillRect(0, S / 2 - 1, S, 2);
    g.fillStyle = grey(40, 0.8);
    g.beginPath(); g.arc(S * 0.25, S * 0.36, 4, 0, 7); g.arc(S * 0.75, S * 0.64, 4, 0, 7); g.fill();
  }
  const t = finish(cv);
  cache.set(key, t);
  return t;
}

/**
 * Sidewall ring: absolute colours. Canvas x = once round the tyre; canvas y: bottom = bead, top = tread edge.
 * The bottom rows (v < v0) are plain rubber for the bead / liner.
 * o: { text, brand, style:'plain'|'whiteLetter'|'skinwall'|'whitewall', baseHex, accentHex, circ, height (m), v0, ridge, seed }
 */
export function sidewallTexture(o) {
  if (!HAS_DOM) return null;
  const CW = 1024, CH = 64, cv = canvas(CW, CH), g = cv.getContext('2d');
  const rnd = rng(o.seed || 7);
  const v0 = o.v0 ?? 0.08;
  const Y = (sv) => (1 - (v0 + (1 - v0) * sv)) * CH;
  const band = (a, b, style) => { g.fillStyle = style; g.fillRect(0, Y(b), CW, Y(a) - Y(b)); };
  g.fillStyle = hexCss(o.baseHex); g.fillRect(0, 0, CW, CH);
  const pxPerM_x = CW / Math.max(0.05, o.circ), pxPerM_y = ((1 - v0) * CH) / Math.max(0.002, o.height);
  const sx = pxPerM_x / pxPerM_y;                 // horizontal squeeze so marks look undistorted on the tyre
  const light = 'rgba(232,230,220,';
  if (o.style === 'skinwall') {
    band(0.07, 0.92, hexCss(o.accentHex));
    band(0.07, 0.11, 'rgba(0,0,0,0.25)'); band(0.88, 0.92, 'rgba(0,0,0,0.2)');
  } else if (o.style === 'whitewall') {
    band(0.3, 0.66, hexCss(o.accentHex));
  }
  // subtle moulded rings
  band(0.955, 1, 'rgba(0,0,0,0.28)');
  band(0.80, 0.815, light + '0.10)'); band(0.27, 0.285, light + '0.10)');
  if (o.ridge) { band(0.17, 0.215, light + '0.16)'); band(0.125, 0.17, 'rgba(0,0,0,0.3)'); }
  // shoulder serrations
  g.fillStyle = 'rgba(0,0,0,0.22)';
  const tick = Math.max(3, Math.round(0.012 * pxPerM_x));
  for (let x = 0; x < CW; x += tick * 2) g.fillRect(x, Y(0.955), tick, Y(0.83) - Y(0.955));

  // lettering
  const yMid = (Y(0.3) + Y(0.78)) / 2, bandPx = Y(0.3) - Y(0.78);
  const letterCol = o.style === 'whiteLetter' ? hexCss(o.accentHex) : o.style === 'skinwall' ? 'rgba(24,24,24,0.9)'
    : o.style === 'whitewall' ? 'rgba(30,30,30,0.9)' : light + '0.86)';
  const text = (str, xc, size, alpha = 1, bold = true, maxFrac = 0.2) => {
    g.save();
    g.translate(xc * CW, yMid); g.scale(sx, 1);
    g.font = `${bold ? '900' : '600'} ${Math.round(bandPx * size)}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.globalAlpha = alpha; g.fillStyle = letterCol;
    g.fillText(str, 0, bandPx * 0.04, maxFrac * CW / sx);
    g.restore();
  };
  if (sx >= 0.3) {
    text(o.brand || 'AWHITU', 0.14, 0.95);
    text(String(o.text || '').toUpperCase(), 0.63, 0.8);
    text('TUBELESS', 0.385, 0.42, 0.75, false);
    text('MADE IN NZ', 0.87, 0.42, 0.75, false);
  } else {
    // bike tyres: lettering is far too small to read; a printed label patch instead
    const label = (xc, lenM, fill, stripes) => {
      const w = lenM * pxPerM_x, x = xc * CW - w / 2, y = Y(0.82), h = Y(0.2) - Y(0.82);
      g.fillStyle = fill; g.fillRect(x, y, w, h);
      g.fillStyle = stripes;
      for (let i = 0; i < 5; i++) g.fillRect(x + w * (0.08 + i * 0.18), y + h * 0.25, w * 0.1, h * 0.5);
    };
    const patch = o.style === 'skinwall' ? 'rgba(20,20,20,0.92)' : light + '0.92)';
    const ink = o.style === 'skinwall' ? light + '0.9)' : 'rgba(20,20,20,0.85)';
    label(0.14, 0.16, patch, ink);
    label(0.63, 0.09, o.style === 'skinwall' ? patch : hexCss(0xd8b020, 0.95), ink);
    label(0.39, 0.03, patch, patch);
  }
  // balance / uniformity paint dots near the bead
  const dot = (xc, sv, hex) => {
    const rx = Math.max(1.5, 0.006 * pxPerM_x), ry = Math.min(CH * 0.14, Math.max(2, 0.006 * pxPerM_y));
    g.fillStyle = hexCss(hex, 0.95);
    g.beginPath(); g.ellipse(xc * CW, Y(sv), rx, ry, 0, 0, 7); g.fill();
  };
  dot(0.27, 0.2, 0xf2d21a); dot(0.76, 0.2, 0xd8322a);
  // tyre-shop crayon scrawl
  if (sx >= 0.3) {
    g.save();
    g.translate(0.49 * CW, yMid); g.scale(sx, 1);
    g.strokeStyle = 'rgba(245,225,90,0.85)'; g.lineWidth = Math.max(2, bandPx * 0.09); g.lineCap = 'round'; g.lineJoin = 'round';
    const h = bandPx * 0.42;
    g.beginPath(); g.moveTo(-h * 1.3, -h * 0.8); g.lineTo(-h * 0.3, h * 0.8); g.moveTo(-h * 0.3, -h * 0.8); g.lineTo(-h * 1.3, h * 0.8);   // X
    g.moveTo(h * 0.3, h * 0.1); g.lineTo(h * 0.7, h * 0.8); g.lineTo(h * 1.5, -h * 0.9);                                                 // tick
    g.stroke();
    g.restore();
  }
  // scuffs and dried mud near the tread edge, heavier on one side of the wheel
  for (let i = 0; i < 70; i++) {
    const heavy = rnd() < 0.6;
    const xc = heavy ? 0.18 + (rnd() - 0.5) * 0.22 : rnd();
    const sv = 0.55 + rnd() * 0.45;
    const w = (5 + rnd() * 18) * Math.max(0.4, Math.min(1.5, sx)), h = 1.5 + rnd() * 5;
    g.fillStyle = `rgba(${126 + rnd() * 24 | 0},${112 + rnd() * 22 | 0},${88 + rnd() * 20 | 0},${0.06 + rnd() * 0.12})`;
    g.beginPath(); g.ellipse(((xc % 1) + 1) % 1 * CW, Y(sv), w, h, 0, 0, 7); g.fill();
  }
  for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.045)'; g.fillRect(rnd() * CW, rnd() * Y(0), 2 + rnd() * 6, 1); }
  // keep the plain rows plain
  g.fillStyle = hexCss(o.baseHex); g.fillRect(0, Y(0) + 0.5, CW, CH - Y(0));
  return finish(cv);
}

/** Small sky / horizon / paddock cube map so metal has something to reflect. Shared. */
export function envCube() {
  if (!HAS_DOM) return null;
  if (cache.has('env')) return cache.get('env');
  const S = 64;
  const sun = [-0.7, 0.45, -0.5]; { const l = Math.hypot(...sun); sun[0] /= l; sun[1] /= l; sun[2] /= l; }
  const shade = (x, y, z, out) => {
    const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
    let r, g, b;
    if (y >= 0) {
      const t = Math.pow(y, 0.5);
      r = 232 + (70 - 232) * t; g = 242 + (140 - 242) * t; b = 250 + (214 - 250) * t;
      const s = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
      const glow = Math.pow(s, 40) * 255 + Math.pow(s, 6) * 50;
      r += glow; g += glow * 0.95; b += glow * 0.8;
    } else {
      const t = Math.min(1, -y * 2.2);
      r = 46 + (112 - 46) * t; g = 58 + (128 - 58) * t; b = 34 + (70 - 34) * t;       // dark hedge line, lighter paddock below
      if (y < -0.75) { const k = (-y - 0.75) / 0.25; r *= 1 - 0.45 * k; g *= 1 - 0.45 * k; b *= 1 - 0.45 * k; }
    }
    out[0] = Math.min(255, r); out[1] = Math.min(255, g); out[2] = Math.min(255, b);
  };
  const dirs = [
    (u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v], (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1],
  ];
  const faces = [], px = [0, 0, 0];
  for (const f of dirs) {
    const cv = canvas(S, S), g = cv.getContext('2d'), img = g.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const d = f((i + 0.5) / S * 2 - 1, (j + 0.5) / S * 2 - 1);
      shade(d[0], d[1], d[2], px);
      const k = (j * S + i) * 4;
      img.data[k] = px[0]; img.data[k + 1] = px[1]; img.data[k + 2] = px[2]; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    faces.push(cv);
  }
  const t = new THREE.CubeTexture(faces);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  cache.set('env', t);
  return t;
}

/** One soft radial streak (tile repeated once per spoke) for the far-away spoke shimmer disc. */
export function spokeStreakTexture() {
  if (!HAS_DOM) return null;
  if (cache.has('streak')) return cache.get('streak');
  const cv = canvas(32, 4), g = cv.getContext('2d');
  g.clearRect(0, 0, 32, 4);
  const grad = g.createLinearGradient(0, 0, 32, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.25)'); grad.addColorStop(0.42, 'rgba(255,255,255,0.4)');
  grad.addColorStop(0.5, 'rgba(255,255,255,1)'); grad.addColorStop(0.58, 'rgba(255,255,255,0.4)'); grad.addColorStop(1, 'rgba(255,255,255,0.25)');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 4);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  cache.set('streak', t);
  return t;
}
