// A tiny reader for the game's own GLB files, for tests only (the game itself loads them with three's GLTFLoader:
// js/render/models.js). It reads what assets/models/*.glb use: one scene of meshes, triangles, POSITION and NORMAL as
// floats, indices as unsigned shorts or ints, node translation / rotation / scale, and each material's
// baseColorFactor. It hands back the same plain parts list models.js makes from a loaded glTF.
import { readFileSync } from 'node:fs';

const COMP = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function quatApply(q, x, y, z) {
  const [qx, qy, qz, qw] = q;
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
}

/** parts: [{ name (material name), color [r,g,b] linear, metal, pos Float32Array, nrm Float32Array, idx Uint32Array }] */
export function readGlb(file) {
  const b = readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const binStart = 20 + jl + 8;
  const acc = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView];
    const T = COMP[a.componentType], n = a.count * SIZE[a.type];
    const off = binStart + (v.byteOffset || 0) + (a.byteOffset || 0);
    const out = new T(n);
    const src = new T(b.buffer.slice(b.byteOffset + off, b.byteOffset + off + n * T.BYTES_PER_ELEMENT));
    out.set(src);
    return out;
  };
  const parts = [];
  const visit = (ni, parent) => {
    const n = j.nodes[ni];
    const t = n.translation || [0, 0, 0], r = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
    if (n.matrix) throw new Error('node matrices are not read here');
    const xf = (x, y, z, isNormal) => {
      let p = isNormal ? [x / s[0], y / s[1], z / s[2]] : [x * s[0], y * s[1], z * s[2]];
      p = quatApply(r, p[0], p[1], p[2]);
      if (!isNormal) p = [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
      return parent ? parent(p[0], p[1], p[2], isNormal) : p;
    };
    if (n.mesh != null) for (const pr of j.meshes[n.mesh].primitives) {
      if ((pr.mode ?? 4) !== 4) continue;
      const P = acc(pr.attributes.POSITION), N = pr.attributes.NORMAL != null ? acc(pr.attributes.NORMAL) : null;
      const pos = new Float32Array(P.length), nrm = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) {
        const p = xf(P[i], P[i + 1], P[i + 2], false); pos.set(p, i);
        if (N) { const q = xf(N[i], N[i + 1], N[i + 2], true); const l = Math.hypot(...q) || 1; nrm.set([q[0] / l, q[1] / l, q[2] / l], i); }
      }
      const idx = pr.indices != null ? Uint32Array.from(acc(pr.indices)) : Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
      const m = pr.material != null ? j.materials[pr.material] : {};
      const pbr = m.pbrMetallicRoughness || {};
      parts.push({ name: m.name || '', color: (pbr.baseColorFactor || [1, 1, 1, 1]).slice(0, 3), metal: pbr.metallicFactor ?? 1, pos, nrm, idx });
    }
    for (const c of n.children || []) visit(c, xf);
  };
  for (const ni of j.scenes[j.scene || 0].nodes) visit(ni, null);
  return parts;
}
