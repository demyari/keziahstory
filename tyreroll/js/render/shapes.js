// Shared bevelled shapes (Clean-Slate M1/M3): nothing in the world is a raw, sharp-edged BoxGeometry any more.
// Each returns a BufferGeometry centred on the origin; callers translate or rotate it. Geometries made with the same
// arguments are shared (userData.shared), so a hill swap does not free them from under another mesh.
import * as THREE from '../../vendor/three.module.min.js';

const cache = new Map();
function shared(key, make) {
  let g = cache.get(key);
  if (!g) { g = make(); g.userData.shared = true; cache.set(key, g); }
  return g;
}

/** A box w x h x d with its edges rounded by r (bevelSegments 2): extruded rounded rectangle. */
export function roundedBox(w, h, d, r = Math.min(w, h, d) * 0.12, segs = 2) {
  r = Math.max(0.001, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  const key = `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}:${segs}`;
  return shared(key, () => {
    const s = new THREE.Shape();
    const x0 = -w / 2 + r, x1 = w / 2 - r, y0 = -h / 2 + r, y1 = h / 2 - r;
    s.moveTo(x0, -h / 2); s.lineTo(x1, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, y0);
    s.lineTo(w / 2, y1); s.quadraticCurveTo(w / 2, h / 2, x1, h / 2);
    s.lineTo(x0, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, y1);
    s.lineTo(-w / 2, y0); s.quadraticCurveTo(-w / 2, -h / 2, x0, -h / 2);
    const depth = Math.max(0.001, d - 2 * r);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.6, bevelSegments: segs, curveSegments: 3 });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}

/** A side profile (points [x, y] in the XY plane) extruded to `depth` along Z with bevelled edges: car cabs, roofs. */
export function extrudedProfile(key, pts, depth, bevel = 0.05) {
  return shared(`ep:${key}:${depth}:${bevel}`, () => {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const d = Math.max(0.001, depth - 2 * bevel);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -d / 2);
    g.computeVertexNormals();
    return g;
  });
}

/** A corrugated iron sheet w (across the ridges) x h, `ridges` waves of depth a, facing +Z. */
export function corrugated(w, h, ridges = 14, a = 0.025) {
  return shared(`cg:${w}:${h}:${ridges}:${a}`, () => {
    const g = new THREE.PlaneGeometry(w, h, ridges * 4, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w + 0.5) * ridges * Math.PI * 2) * a);
    g.computeVertexNormals();
    return g;
  });
}

/** A cylinder (shared), axis Y. */
export function cyl(rt, rb, h, seg = 8) {
  return shared(`cy:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}

/** A low-poly ball (shared). */
export function ball(r, detail = 1) {
  return shared(`ic:${r}:${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
}
