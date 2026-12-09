// Contact shade (docs/ART-BIBLE.md, Shadows): a soft dark patch on the ground under each thing that moves (animals,
// cars, quads), so they sit on the hill instead of floating. What stands still has its real shadow baked
// (render/bakedShadow.js); near the tyre the live shadow map draws the movers, so they get no patch there.
//
//   const shade = new ContactShade(scene, blobTexture, max)
//   shade.begin(); shade.add(x, y, z, nx, ny, nz, halfLength, halfWidth, yaw, air); ...; shade.end()
//   patchSize(air, half) -> { k, alpha }      how big and how dark, for a thing `air` metres above the ground
//
// One draw for all of them. Nothing is allocated per frame.
import * as THREE from '../../vendor/three.module.min.js';
import { patching } from './shaderPatch.js';

/** A thing up in the air throws a bigger, fainter patch; gone when it is 6 m up. */
export function patchSize(air, out = {}) {
  const a = Math.max(0, air);
  out.k = 1 + a * 0.25;
  out.alpha = a >= 6 ? 0 : 1 / (1 + a * 0.8) * (1 - a / 6);
  return out;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color(), _ps = {};

export class ContactShade {
  constructor(scene, tex, max = 256) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    // (each patch's darkness rides in its instance colour's red, as the patch's opacity; the patch itself is black)
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (sh) => {
      // depth bias: slide each patch toward the eye (same pixel, nearer depth), more with distance, so the coarser far
      // land mesh, which can stand a little above the physics' heights, does not swallow it (as render/tracks.js)
      sh.vertexShader = patching(sh.vertexShader, 'contact shade vertex')
        .after('#include <project_vertex>', `
          mvPosition.xyz -= normalize( mvPosition.xyz ) * min( 2.0, 0.15 + 0.008 * length( mvPosition.xyz ) );
          gl_Position = projectionMatrix * mvPosition;`).src;
      sh.fragmentShader = patching(sh.fragmentShader, 'contact shade fragment')
        .after('#include <color_fragment>', '#ifdef USE_INSTANCING_COLOR\n\tdiffuseColor.a *= vColor.r;\n#endif\n\tdiffuseColor.rgb = vec3( 0.0 );').src;
    };
    mat.customProgramCacheKey = () => 'contactShade';
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.name = 'contactShade';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, _c.setScalar(0));
    this.n = 0;
    this.strength = 0.55;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  /** A patch at (x, y, z) on ground of normal n, half size hl x hw (hl along yaw), air metres up. */
  add(x, y, z, nx, ny, nz, hl, hw, yaw, air) {
    if (this.n >= this.max) return false;
    const ps = patchSize(air, _ps);
    if (!(ps.alpha > 0.01)) return false;
    _q.setFromUnitVectors(_up, _n.set(nx, ny, nz).normalize());
    _q2.setFromAxisAngle(_up, yaw);
    _q.multiply(_q2);
    _m.compose(_p.set(x, y + 0.03, z), _q, _s.set(hl * ps.k, 1, hw * ps.k));
    this.mesh.setMatrixAt(this.n, _m);
    this.mesh.setColorAt(this.n, _c.setScalar(this.strength * ps.alpha));
    this.n++;
    return true;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}
