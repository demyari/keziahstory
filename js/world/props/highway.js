// The Kumano Expressway (1.26): what terrain/kumano.js cut into the hill, drawn and filled in. The tunnel tubes (walls,
// roof, walkways, lamps) over the cut, a lid of hillside over each tube, the portal faces, the lines on the open road,
// the sign gantry, the toll plaza (its roof, the islands, the booths, the man in the middle one, the cones), and the
// guard rail along the cliff edge with chevrons behind it. The cars are traffic.js's (the road's 'cars', 'lane' and
// 'hide'). Pure layout: the static parts go into the props' StaticBuilder, the lamps into a mesh of their own that is
// lit by nothing (they are the light).
//
//   layoutHighway(P, feature, K, sb) -> THREE.Mesh (the lamps) | null
import { THREE, GeoBuilder } from './util.js';
import { MATERIALS } from './scenery.js';

const { CONCRETE, IRON } = MATERIALS;
const WALL = 0x9c9a92, TILE = 0xd8d4c6, ROOF = 0x55534c, KERB = 0x7e7c76, LAMP = 0xffc070, LID = 0x4c5634, CAP = 0x0c0c0e;
const SIGN = 0x1e6a3a, WHITE = 0xf2f2ee, YELLOW = 0xf2c21a, BLACK = 0x1c1c1e, CANOPY = 0xe4e2da;

/** The yaw of a frame whose local +X runs along (dx, dz) (its local +Z is then the left: (-dz, dx)). */
const yawAlong = (dx, dz) => Math.atan2(-dz, dx);

/** Two triangles facing up (whichever way round the four points were given). */
function upQuad(gb, a, b, c, d, color) {
  const n = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);      // (the y of (b - a) x (c - a))
  if (n >= 0) gb.quad(a, b, c, d, color); else gb.quad(a, d, c, b, color);
}

export function layoutHighway(P, f, K, sb) {
  if (!f || !f.pts || f.pts.length < 4) return null;
  const T = P.terrain, pts = f.pts, HW = f.hw, TW = f.tubeHW, TH = f.tubeH;
  const lamps = new GeoBuilder();
  // (the tube is glazed tile, slippery: a tyre thrown off the middle slides along the wall and keeps going)
  const wallCol = (cx, cy, cz, hx, hy, hz, yaw, pitch, name) => P.addCollider({
    type: 'box', cx, cy, cz, hx, hy, hz, yaw, pitch, mass: Infinity, material: { ...CONCRETE, mu: 0.08 }, stiffness: CONCRETE.stiffness, damping: CONCRETE.damping,
    kind: 'tunnel', name, broken: false,
  });

  // ---------- the tubes, a stretch between each two points of the road inside a tunnel
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (!a.t || !b.t || (a.x > f.end2 && b.x > f.end2)) continue;
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (!(L > 0.5)) continue;
    const yaw = yawAlong(dx / L, dz / L), pitch = Math.atan2(b.y - a.y, L);
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2;
    const F = sb.frame(mx, my, mz, yaw), l = L + 0.06;
    for (const s of [-1, 1]) {
      sb.box(F, 0, TH / 2, s * (TW + 0.25), l, TH + 0.6, 0.5, WALL, 0, 0, pitch);
      sb.box(F, 0, 1.0, s * (TW - 0.02), l, 1.6, 0.06, TILE, 0, 0, pitch);                 // the pale band low on the wall
      sb.box(F, 0, 0.16, s * (TW - 0.55), l, 0.32, 1.1, KERB, 0, 0, pitch);                // the walkway
      const w = sb.toWorld(F, 0, TH / 2, s * (TW + 0.25));
      wallCol(w.x, w.y, w.z, L / 2 + 0.05, TH / 2 + 0.3, 0.25, yaw, pitch, 'Tunnel wall');
      // a lamp over each line of cars, every other stretch (4 m apart: every 8 m)
      if (i % 2 === 0) {
        const p = sb.toWorld(F, 0, TH - 0.1, s * f.lane);
        const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
        lamps.add(new THREE.BoxGeometry(1.8, 0.12, 0.4), m, LAMP);
      }
    }
    sb.box(F, 0, TH + 0.3, 0, l, 0.6, TW * 2 + 1, ROOF, 0, 0, pitch);
    const r = sb.toWorld(F, 0, TH + 0.3, 0);
    wallCol(r.x, r.y, r.z, L / 2 + 0.05, 0.3, TW, yaw, pitch, 'Tunnel roof');
    // the hill over it: a lid at the old ground's height across the cut (and a little past it each side)
    const e = TW + 3, nx = -dz / L, nz = dx / L;
    const pa = (p, k, s) => [p.x + nx * e * s, p.top[k] + 0.25, p.z + nz * e * s];
    const ac = [a.x, a.top[1] + 0.25, a.z], bc = [b.x, b.top[1] + 0.25, b.z];
    upQuad(sb.gb, pa(a, 0, 1), ac, bc, pa(b, 0, 1), LID);
    upQuad(sb.gb, ac, pa(a, 2, -1), pa(b, 2, -1), bc, LID);
    P.footprints.push({ x: mx, z: mz, r: e + 1.5 });
  }
  // the far ends of the tubes: dark (the top one runs on out of the map, the cars go into the second one and turn)
  const capAt = (i, j) => {
    const a = pts[i], b = pts[j], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    const F = sb.frame(a.x, a.y, a.z, yawAlong(dx / L, dz / L));
    sb.box(F, 0, TH / 2, 0, 0.4, TH + 0.6, TW * 2 + 0.4, CAP);
  };
  capAt(0, 1);
  const last = pts.findIndex((p) => p.x > f.end2);
  if (last > 1) capAt(last - 1, last - 2);

  // ---------- the portals: a concrete face over each mouth, up to the hill above it
  const portal = (pp, sign) => {
    let k = 0, best = Infinity;
    pts.forEach((p, i) => { const d = Math.hypot(p.x - pp.x, p.z - pp.z); if (d < best) { best = d; k = i; } });
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    const F = sb.frame(pp.x, pp.y, pp.z, yawAlong(dx / L, dz / L));
    const top = Math.max(...pts[k].top) - pp.y + 2, Wd = TW + 7;
    for (const s of [-1, 1]) sb.box(F, sign * 0.4, top / 2 - 1, s * (TW + 3.5), 1.4, top + 2, 7, WALL);
    sb.box(F, sign * 0.4, (TH + top) / 2, 0, 1.4, top - TH, Wd * 2, WALL);
    // the lighter frame round the opening and a name plate over it
    sb.box(F, sign * 1.15, TH + 0.4, 0, 0.12, 0.8, TW * 2 + 1.6, TILE);
    for (const s of [-1, 1]) sb.box(F, sign * 1.15, TH / 2, s * (TW + 0.4), 0.12, TH, 0.8, TILE);
    sb.box(F, sign * 1.2, TH + 1.6, 0, 0.1, 1.0, 5, SIGN);
    sb.box(F, sign * 1.26, TH + 1.6, 0, 0.04, 0.3, 3.6, WHITE);
  };
  portal(f.portal, 1);
  portal(f.portal2, -1);

  // ---------- the open road: lines (edge lines, the dashed line down the middle), the sign gantry
  let sBend = 0;
  for (const p of pts) if (p.z >= f.plaza.z - 30 && Math.abs(p.x - f.portal.x) < 2) sBend = p.s;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.t || b.t) continue;
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (!(L > 0.5)) continue;
    const yaw = yawAlong(dx / L, dz / L), pitch = Math.atan2(b.y - a.y, L);
    const F = sb.frame((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.07, (a.z + b.z) / 2, yaw);
    for (const s of [-1, 1]) sb.box(F, 0, 0, s * (HW - 0.4), L + 0.04, 0.04, 0.2, WHITE, 0, 0, pitch);
    if (i % 2 === 0 && a.s < sBend - 40) sb.box(F, 0, 0, 0, L * 0.55, 0.04, 0.18, WHITE, 0, 0, pitch);
  }
  const gantry = (z, text) => {
    const p = pts.find((q) => q.z <= z && !q.t);
    if (!p) return;
    const F = sb.frame(p.x, p.y, p.z, yawAlong(0, -1));
    for (const s of [-1, 1]) {
      sb.box(F, 0, 3.6, s * (HW + 2.2), 0.4, 7.2, 0.4, 0x8a8e92);
      const w = sb.toWorld(F, 0, 3.6, s * (HW + 2.2));
      P.addCollider({ type: 'box', cx: w.x, cy: w.y, cz: w.z, hx: 0.2, hy: 3.6, hz: 0.2, yaw: F.yaw, mass: Infinity, material: { ...IRON }, stiffness: IRON.stiffness, damping: IRON.damping, kind: 'gantry', name: 'Sign gantry', broken: false });
    }
    sb.box(F, 0, 7.0, 0, 0.3, 0.3, HW * 2 + 4.8, 0x8a8e92);
    for (const s of [-1, 1]) {
      sb.box(F, -0.2, 7.4, s * f.lane, 0.08, 2.0, 5.2, SIGN);
      sb.box(F, -0.25, 7.7, s * f.lane, 0.03, 0.34, 3.6 * text, WHITE);
      sb.box(F, -0.25, 7.1, s * f.lane, 0.03, 0.26, 2.4, WHITE);
    }
  };
  gantry(f.portal.z - 40, 1);
  gantry(f.plaza.z + 34, 0.8);

  // ---------- the toll plaza: a roof over the islands on posts outside the road, a booth on each island
  const pz = f.plaza, F = sb.frame(pz.x, pz.y, pz.z, yawAlong(0, -1));
  sb.box(F, 0, 7.3, 0, 10, 0.6, 28, CANOPY);
  for (const s of [-1, 1]) sb.box(F, s * 5.05, 6.9, 0, 0.1, 1.0, 28, SIGN);
  for (const s of [-1, 1]) sb.box(F, -5.12, 6.95, s * 5, 0.04, 0.3, 6, WHITE);
  for (const sx of [-1, 1]) for (const s of [-1, 1]) {
    sb.cyl(F, sx * 3.6, 3.5, s * 13, 0.35, 7, 10, CANOPY);
    const w = sb.toWorld(F, sx * 3.6, 0, s * 13);
    P.addCollider({ type: 'cylinder', x: w.x, z: w.z, y0: w.y - 0.5, y1: w.y + 7, r: 0.35, mass: Infinity, material: { ...CONCRETE }, stiffness: CONCRETE.stiffness, damping: CONCRETE.damping, kind: 'canopy', name: 'Toll plaza post', broken: false });
  }
  const yaw0 = F.yaw;
  for (const lz of [0, -(HW + 1.1), HW + 1.1]) {
    // the island (drawn only: a kerb this low is a bump the hill under it already gives), striped at its nose
    sb.box(F, 0, 0.09, lz, 11, 0.18, 2.6, 0xb8b4aa);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) sb.box(F, s * (5.6 + k * 0.01) - s * k * 0.5, 0.2, lz, 0.5, 0.06, 2.62, k % 2 ? BLACK : YELLOW);
    const p = K.local(pz.x, pz.z, yaw0, 0, lz);
    K.put('tollBooth', p.x, p.z, yaw0, { force: true, r: 1.6 });
  }
  // the toll collector, at the far end of the middle island; a funnel of cones in front of it, either side of the
  // middle line and narrowing to the booth (the middle line itself clear: cones on it knocked a straight throw aside,
  // between the booths)
  const man = K.local(pz.x, pz.z, yaw0, 2.4, 0.3);
  P.animals.add('person', man.x, man.z, yaw0 + Math.PI, { x: man.x, z: man.z, r: 3 }, null, { look: 'villager', name: 'Toll collector' });
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
    const p = K.local(pz.x, pz.z, yaw0, -8 - k * 4, s * (1.7 + k * 0.45));
    K.put('roadCone', p.x, p.z, 0, { force: true, r: 0.3 });
  }
  for (const lz of [0, -(HW + 1.1), HW + 1.1]) { const p = K.local(pz.x, pz.z, yaw0, 0, lz); P.footprints.push({ x: p.x, z: p.z, r: 6 }); }

  // ---------- the guard rail along the cliff edge, and the chevrons behind it
  const rail = f.rail || [];
  rail.forEach((q, i) => {
    K.put('guardRail', q.x, q.z, q.yaw, { force: true, r: 1.8 });
    if (i % 4 === 2) {
      // (behind the rail: the way out from the road is the rail's right, (-sin, -cos) of its yaw)
      const ox = -Math.sin(q.yaw) * 1.1, oz = -Math.cos(q.yaw) * 1.1;
      K.put('chevronSign', q.x + ox, q.z + oz, q.yaw, { force: true, r: 0.4 });
    }
  });

  if (!lamps.triangles) return null;
  const mesh = new THREE.Mesh(lamps.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.name = 'tunnelLamps';
  return mesh;
}
