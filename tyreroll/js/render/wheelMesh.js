// Builds a low-poly but convincing wheel (tyre + optional rim) from a wheel spec.
// The mesh's axle is local +Y (LatheGeometry revolves around Y), centred at the origin.
import * as THREE from '../../vendor/three.module.min.js';

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(key);
}
function phong(color, shininess = 60) {
  const key = 'p' + color + ':' + shininess;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshPhongMaterial({ color, shininess, specular: 0x666666 }));
  return matCache.get(key);
}

function num(v, d) { return Number.isFinite(v) ? v : d; }

/** Tyre cross-section as a lathe profile (x = radius, y = axial). */
function tyreProfile(R, rIn, W, pattern) {
  const pts = [];
  const sh = Math.min((R - rIn) * 0.45, W * 0.35);  // shoulder radius
  const half = W / 2;
  const bead = half * 0.82;
  // inner bead (rim side) at -y up to outer tread and back down at +y
  pts.push(new THREE.Vector2(rIn, -bead));
  // sidewall bulge
  const sideBulge = half * 1.0;
  const midR = (rIn + R - sh) / 2;
  pts.push(new THREE.Vector2(rIn + (midR - rIn) * 0.35, -bead * 1.06));
  pts.push(new THREE.Vector2(midR, -sideBulge));
  pts.push(new THREE.Vector2(R - sh, -half * 0.97));
  // shoulder arc
  for (let i = 1; i <= 4; i++) {
    const a = (i / 4) * Math.PI / 2;
    pts.push(new THREE.Vector2(R - sh + Math.sin(a) * sh, -(half - sh) - Math.cos(a) * sh * 0.97));
  }
  // tread (with grooves for road tyres)
  const grooves = pattern === 'road' || pattern === 'block' ? 3 : 0;
  const tw = (half - sh) * 2;
  if (grooves) {
    for (let g = 1; g <= grooves; g++) {
      const y = -(half - sh) + (tw * g) / (grooves + 1);
      const gw = tw * 0.04;
      pts.push(new THREE.Vector2(R, y - gw), new THREE.Vector2(R - 0.012 * R, y - gw * 0.6),
        new THREE.Vector2(R - 0.012 * R, y + gw * 0.6), new THREE.Vector2(R, y + gw));
    }
  }
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * Math.PI / 2;
    pts.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, (half - sh) + Math.sin(a) * sh * 0.97));
  }
  pts.push(new THREE.Vector2(R - sh, half * 0.97));
  pts.push(new THREE.Vector2(midR, sideBulge));
  pts.push(new THREE.Vector2(rIn + (midR - rIn) * 0.35, bead * 1.06));
  pts.push(new THREE.Vector2(rIn, bead));
  // close the inside so an unmounted tyre doesn't look hollow-paper-thin
  pts.push(new THREE.Vector2(rIn * 0.995, 0));
  pts.push(new THREE.Vector2(rIn, -bead));
  return pts;
}

/** Tread lugs/knobs as one merged geometry. */
function lugGeometry(R, W, pattern, sizeScale) {
  const geos = [];
  let count, lw, lh, ld, rows;
  if (pattern === 'knobby') { count = Math.round(36 * Math.min(1.4, Math.max(0.7, R / 0.35))); rows = 3; lw = W * 0.22; lh = R * 0.035; ld = (2 * Math.PI * R) / count * 0.45; }
  else if (pattern === 'lug') { count = Math.max(16, Math.round(24 * Math.min(1.5, R / 0.8))); rows = 2; lw = W * 0.46; lh = R * 0.06; ld = (2 * Math.PI * R) / count * 0.35; }
  else if (pattern === 'block' || pattern === 'mud') { count = Math.round(40 * Math.min(1.3, Math.max(0.8, R / 0.38))); rows = 2; lw = W * 0.38; lh = R * 0.022; ld = (2 * Math.PI * R) / count * 0.5; }
  else return null;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    for (let r = 0; r < rows; r++) {
      const stagger = (i % 2) * 0.5;
      let y;
      if (pattern === 'lug') {
        // chevron: two angled bars per pitch
        y = (r === 0 ? -1 : 1) * W * 0.22;
      } else {
        y = ((r + 0.5 + (rows > 2 ? stagger - 0.25 : 0)) / rows - 0.5) * W * 0.9;
      }
      const g = new THREE.BoxGeometry(ld, lw / (rows > 2 ? 1.2 : 1), lh * 2);
      const m = new THREE.Matrix4();
      const rot = new THREE.Matrix4().makeRotationY(-a);
      const tilt = new THREE.Matrix4().makeRotationZ(pattern === 'lug' ? (r === 0 ? 0.5 : -0.5) : 0);
      m.makeTranslation(R, y, 0);
      // build lug in a frame where x is radial: we want box depth (z) radial => rotate
      const toRadial = new THREE.Matrix4().makeRotationY(Math.PI / 2);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(tilt, toRadial));
      g.applyMatrix4(m);
      g.applyMatrix4(rot);
      geos.push(g);
    }
  }
  return mergeGeometries(geos);
}

function mergeGeometries(geos) {
  let n = 0, idx = 0;
  for (const g of geos) { n += g.attributes.position.count; idx += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const index = new (n > 65535 ? Uint32Array : Uint16Array)(idx);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    if (g.index) { for (let i = 0; i < g.index.count; i++) index[io++] = g.index.array[i] + vo; }
    else { for (let i = 0; i < g.attributes.position.count; i++) index[io++] = i + vo; }
    vo += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

function rimGroup(rIn, W, style, spokes, color) {
  const g = new THREE.Group();
  const barrelW = W * 0.78;
  const metal = style === 'chrome' ? phong(color ?? 0xe8eef2, 120)
    : style === 'alloy5' || style === 'alloy' || style === 'cast' ? phong(color ?? 0xc0c6cc, 70)
    : style === 'wood' ? mat(color ?? 0x8a5a2b)
    : mat(color ?? 0x55585c);
  // barrel
  const barrel = new THREE.CylinderGeometry(rIn * 0.985, rIn * 0.985, barrelW, 28, 1, true);
  g.add(new THREE.Mesh(barrel, new THREE.MeshLambertMaterial({ color: metal.color, side: THREE.DoubleSide })));
  // flanges
  for (const s of [-1, 1]) {
    const fl = new THREE.Mesh(new THREE.TorusGeometry(rIn * 1.0, Math.max(0.004, rIn * 0.03), 6, 28), metal);
    fl.rotation.x = Math.PI / 2; fl.position.y = s * barrelW / 2;
    g.add(fl);
  }
  const hubR = Math.max(0.02, rIn * (style === 'spoked' || style === 'wire' ? 0.12 : 0.28));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR, barrelW * (style === 'spoked' || style === 'wire' ? 1.1 : 0.5), 16), metal);
  g.add(hub);
  if (style === 'spoked' || style === 'wire') {
    const n = spokes || (style === 'wire' ? 36 : 32);
    const geos = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const side = i % 2 ? 1 : -1;
      const from = new THREE.Vector3(Math.cos(a + 0.25 * side) * hubR, side * barrelW * 0.45, Math.sin(a + 0.25 * side) * hubR);
      const to = new THREE.Vector3(Math.cos(a) * rIn * 0.97, 0, Math.sin(a) * rIn * 0.97);
      const len = from.distanceTo(to);
      const c = new THREE.CylinderGeometry(rIn * 0.006 + 0.0008, rIn * 0.006 + 0.0008, len, 3);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      c.applyMatrix4(new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      geos.push(c);
    }
    g.add(new THREE.Mesh(mergeGeometries(geos), mat(0xb8bcc0)));
  } else {
    // face disc + spokes/holes
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rIn * 0.97, rIn * 0.97, barrelW * 0.08, 28), metal);
    disc.position.y = barrelW * 0.12;
    if (style === 'alloy5' || style === 'alloy' || style === 'cast' || style === 'chrome') {
      // five (or n) chunky spokes with dark gaps: dark disc behind, spokes in front
      disc.material = mat(0x1d1f22);
      g.add(disc);
      const n = spokes || 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(rIn * 0.95, barrelW * 0.1, rIn * 0.22), metal);
        sp.position.set(Math.cos(a) * rIn * 0.5, barrelW * 0.2, Math.sin(a) * rIn * 0.5);
        sp.rotation.y = -a;
        g.add(sp);
      }
    } else {
      g.add(disc);
      // steel / truck / tractor: ring of holes painted dark + nuts
      const holes = style === 'truck' ? 10 : style === 'tractor' ? 8 : 6;
      for (let i = 0; i < holes; i++) {
        const a = (i / holes) * Math.PI * 2;
        const h = new THREE.Mesh(new THREE.CylinderGeometry(rIn * 0.1, rIn * 0.1, barrelW * 0.1, 10), mat(0x18191b));
        h.position.set(Math.cos(a) * rIn * 0.62, barrelW * 0.13, Math.sin(a) * rIn * 0.62);
        g.add(h);
      }
      if (style === 'wood') {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.BoxGeometry(rIn * 0.95, barrelW * 0.35, rIn * 0.08), mat(0x7a4a22));
          sp.position.set(Math.cos(a) * rIn * 0.5, 0, Math.sin(a) * rIn * 0.5);
          sp.rotation.y = -a;
          g.add(sp);
        }
      }
    }
  }
  return g;
}

/** Sidewall marking stripe so you can see it spin. */
function sidewallMark(R, rIn, W, color) {
  const g = new THREE.Group();
  const m = mat(color);
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn + (R - rIn) * 0.42, rIn + (R - rIn) * 0.5, 24, 1, 0, Math.PI * 0.7), m);
    ring.rotation.x = s * Math.PI / 2;
    ring.position.y = s * W * 0.505;
    g.add(ring);
  }
  return g;
}

export function buildWheelMesh(spec) {
  const v = spec.visual || {};
  const R = num(spec.outerRadius, 0.3);
  const W = num(spec.width, 0.2);
  const rIn = Math.min(R * 0.95, num(spec.innerRadius, R * 0.6));
  const pattern = v.treadPattern || 'road';
  const group = new THREE.Group();
  group.name = 'wheel';

  const tyreColor = v.tyreColor ?? (spec.solid ? 0x2a2a2a : 0x1c1c1e);
  const prof = tyreProfile(R, rIn, W, pattern);
  const segs = R > 0.6 ? 48 : 36;
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, segs), mat(tyreColor));
  group.add(tyre);

  const lugs = lugGeometry(R * 0.985, W, pattern);
  if (lugs) group.add(new THREE.Mesh(lugs, mat(tyreColor)));

  group.add(sidewallMark(R, rIn, W, v.sidewallColor ?? 0xd8d2c0));

  if (spec.hasRim && v.rimStyle !== 'none') {
    group.add(rimGroup(rIn, W, v.rimStyle || 'steel', v.spokeCount, v.rimColor));
  }
  group.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return group;
}

export function disposeWheel(group) {
  group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
}
