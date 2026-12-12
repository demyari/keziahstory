// The shade under the trees and bushes. The real shadows only reach a couple of dozen metres from the tyre (one shadow
// map, main.js), so everything further off than that would stand on the grass like a cardboard cut-out. This is the
// cheap answer: under every tree a soft dark patch lying on the ground, pulled out a little to the side away from the
// sun. One instanced quad each, one draw call for the lot; nothing is worked out per frame.
//
//   const shade = buildShade(props, sunDir)      -> { mesh, sync() }       sync(): hide the patches of trees that are gone
import { SUN_DIR } from '../../render/light.js';
import * as THREE from '../../../vendor/three.module.min.js';
import { patching } from '../../render/shaderPatch.js';

// how wide the crown is, as a fraction of the tree's height
const CROWN = { pine: 0.2, macrocarpa: 0.4, pohutukawa: 0.62, totara: 0.34, cabbage: 0.2, poplar: 0.13, willow: 0.5, nikau: 0.26, kowhai: 0.4, apple: 0.5,
  manuka: 0.3, ponga: 0.36, deadTree: 0.14, sugi: 0.17, bamboo: 0.12, momiji: 0.45, kaki: 0.45, blackPine: 0.4, rhododendron: 0.4, deodar: 0.22,
  alder: 0.3, beech: 0.36, kanuka: 0.3 };

export function buildShade(P, sunDir = SUN_DIR) {
  const T = P.terrain, trees = P.trees.trees;
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x0a1206, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = patching(sh.vertexShader, 'tree shade vertex').put('void main() {', 'varying vec2 vShade;\nvoid main() {\n  vShade = uv * 2.0 - 1.0;').src;
    sh.fragmentShader = patching(sh.fragmentShader, 'tree shade fragment').before('void main() {', 'varying vec2 vShade;')
      .after('#include <color_fragment>', '  diffuseColor.a *= smoothstep(1.0, 0.3, length(vShade));').src;
  };
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, trees.length));
  mesh.name = 'treeShade';
  mesh.count = trees.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.userData.shadow = false;
  // the way the shade is pulled: along the ground, away from the sun
  const sl = Math.hypot(sunDir[0], sunDir[2]) || 1, dx = -sunDir[0] / sl, dz = -sunDir[2] / sl;
  const m = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const write = (i, t) => {
    if (t.off || t.never) { mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); return; }
    const R = t.S.bush ? Math.max(0.9, (t.r || t.H * 0.55) * 1.25) : Math.max(1.1, t.H * (CROWN[t.species] ?? 0.35));
    const cx = t.x + dx * R * 0.5, cz = t.z + dz * R * 0.5;
    const e = 2.5;
    Y.set(T.heightAt(cx - e, cz) - T.heightAt(cx + e, cz), 2 * e, T.heightAt(cx, cz - e) - T.heightAt(cx, cz + e)).normalize();   // the slope it lies on
    X.set(dx, 0, dz).addScaledVector(Y, -(dx * Y.x + dz * Y.z)).normalize();     // (the pull, laid on the slope)
    Z.crossVectors(X, Y);
    const a = R * 1.6, b = R * 1.12;
    m.makeBasis(X.multiplyScalar(a), Y, Z.multiplyScalar(b));
    m.setPosition(cx, Math.max(T.heightAt(cx, cz), T.heightAt(t.x, t.z)) + 0.07, cz);
    mesh.setMatrixAt(i, m);
  };
  const sync = () => { for (let i = 0; i < trees.length; i++) write(i, trees[i]); mesh.instanceMatrix.needsUpdate = true; };
  sync();
  return { mesh, sync, dir: [dx, dz] };
}
