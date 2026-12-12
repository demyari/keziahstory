// Reflections only where things should shine (docs/research/graphics-fidelity.md, L3): one small pre-filtered
// environment map made from the sky dome alone, when an area is built and when night falls, given to the few
// materials that ask for it (car paint and glass, debris glass, iron). Everything else stays Lambert and pays nothing.
//
//   const env = new SkyEnv(renderer, sky.sky)   env.refresh()   (after a change of sky)
//   shine(material)                             this material reflects the sky (now and after every refresh)
import * as THREE from '../../vendor/three.module.min.js';
import { patch, patching } from './shaderPatch.js';

const shiny = new Set();
let current = null;

// The map gives these materials their reflections only. three.js would also light them with it from every side
// (iblIrradiance), on top of the sky probe that already lights everything: a car's shaded side came out twice as bright
// as the same car's middle model one step further away.
function reflectOnly(shader) {
  const maps = patching(THREE.ShaderChunk.lights_fragment_maps, 'envMap reflect only')
    .put('iblIrradiance += getIBLIrradiance( geometryNormal );', '// (the sky probe lights it; the map only reflects)').src;
  shader.fragmentShader = patch(shader.fragmentShader, '#include <lights_fragment_maps>', maps, 'envMap reflect only');
}

/** This material reflects the sky. The same texture size every time, so its shader is never compiled again. */
export function shine(material) {
  shiny.add(material);
  if (current) material.envMap = current;
  material.onBeforeCompile = reflectOnly;
  material.customProgramCacheKey = () => 'tyReflectOnly';
  return material;
}

export class SkyEnv {
  constructor(renderer, skyMesh) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    // (the dome's own geometry and shader, in a scene of its own: no hills, no props in the reflection)
    this.dome = new THREE.Mesh(skyMesh.geometry, skyMesh.material);
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.rt = null;
  }

  refresh() {
    const old = this.rt;
    // (near 1, far past the dome: the dome's shader puts it on the far plane)
    // (the painted sky is sRGB numbers, which the dome writes to the screen as they are; the map is linear, so the
    // picture is turned linear for this one drawing)
    const lin = this.dome.material.uniforms && this.dome.material.uniforms.picLin;
    if (lin) lin.value = 1;
    try { this.rt = this.pmrem.fromScene(this.scene, 0, 1, 6000, { size: 128 }); } finally { if (lin) lin.value = 0; }
    current = this.rt.texture;
    for (const m of shiny) m.envMap = current;
    if (old) old.dispose();
    return current;
  }

  /** After a lost WebGL context came back: the old map's GPU objects died with it (deleting them now only warns). */
  restore() {
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.rt = null;
    return this.refresh();
  }

  get texture() { return current; }
}
