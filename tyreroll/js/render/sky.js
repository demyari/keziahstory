// Sky dome (gradient shader), sun + sky light, and a handful of cheap billboard clouds.
//
// The sky light (docs/ART-BIBLE.md) is a LightProbe worked out from the dome's own colours (render/light.js skyProbe):
// a shaded side is blue from above, lighter toward the sun and the ground's colour from below. `hemi` is still here
// as the holder of the area's sky and ground colours (world/areas.js look.sky hemiSky, hemiGround, hemiI), but it is
// only added to the scene with opts.probe === false (?light=0, the old lighting, for comparing pictures).
import * as THREE from '../../vendor/three.module.min.js';
import { skyProbe, SUN_DIR } from './light.js';
import { heightFog, fogSun, fogSunColour, fogForTerrain } from './fog.js';
import { loadTexture, fallbackTexture } from './assets.js';

export function buildSky(scene, opts = {}) {
  const top = new THREE.Color(opts.top ?? 0x3f86c9);
  const horizon = new THREE.Color(opts.horizon ?? 0xcfe6f2);
  const sunDir = new THREE.Vector3(...(opts.sunDir ?? SUN_DIR)).normalize();   // (docs/ART-BIBLE.md: behind and to the side)

  const skyGeo = new THREE.SphereGeometry(5000, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: top }, horizon: { value: horizon }, sunDir: { value: sunDir }, night: { value: 0 },
      // the area's painted 360-degree sky (render/biomes.js), faded in once it has loaded; x turn, y horizon, z top
      pic: { value: fallbackTexture('albedo') }, picK: { value: 0 }, picLin: { value: 0 }, picMap: { value: new THREE.Vector3(0, 0.1, 1) } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float night; varying vec3 vDir;
      uniform sampler2D pic; uniform float picK; uniform float picLin; uniform vec3 picMap;
      void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, -0.1, 1.0); vec3 c = mix(horizon, top, pow(max(h,0.0), 0.55));
        float s = max(dot(d, sunDir), 0.0);
        float pk = picK * (1.0 - night);
        if (pk > 0.0) {
          vec2 uv = vec2(fract(atan(d.z, d.x) * 0.15915494 + 0.5 + picMap.x),
                         clamp(picMap.y + asin(clamp(d.y, -1.0, 1.0)) / picMap.z * (1.0 - picMap.y), 0.002, 0.998));
          vec3 p = texture2D(pic, uv).rgb;
          if (picLin > 0.5) p = pow(p, vec3(2.2));      // (drawn into the linear reflection map: envMap.js)
          c = mix(c, p, pk);
          s *= 1.0 - 0.6 * pk;          // (the picture has its own sun: only a soft glow from the game's)
        }
        // by day the sun and its glow; by night the same spot is the moon, and there are stars
        c += mix(vec3(1.0,0.92,0.75) * (pow(s, 900.0) * 1.2 + pow(s, 12.0) * 0.18), vec3(0.85,0.9,1.0) * (smoothstep(0.9992, 0.9995, s) * 0.9 + pow(s, 60.0) * 0.05), night);
        if (night > 0.0) { vec3 g = floor(d * 190.0); float r = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          c += night * step(0.9965, r) * smoothstep(0.02, 0.25, d.y) * (0.45 + 0.55 * fract(r * 71.0)); }
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xc9ddf5, 0x5e6a3a, 0.8);
  const useProbe = opts.probe !== false;
  const probe = new THREE.LightProbe();
  const shTmp = new Array(27).fill(0);
  if (useProbe) scene.add(probe); else scene.add(hemi);
  // (the probe follows the colours: called after every change of area or of night)
  function refreshProbe() {
    if (!useProbe) return;
    skyProbe({ top: top.getHex(), horizon: horizon.getHex(), hemiSky: hemi.color.getHex(), hemiGround: hemi.groundColor.getHex(),
      hemiI: hemi.intensity, sunDir: [sunDir.x, sunDir.y, sunDir.z] }, shTmp);
    probe.sh.fromArray(shTmp);
  }
  const sun = new THREE.DirectionalLight(0xffe4bc, 3.0);
  sun.position.copy(sunDir).multiplyScalar(300);
  scene.add(sun);
  scene.add(sun.target);

  scene.fog = new THREE.Fog(horizon.clone().lerp(new THREE.Color(0xb7d3e0), 0.4), 350, 2600);
  // the height fog (render/fog.js, opts.heightFog): on by day; the night keeps its short plain fog
  const lumOf = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  function refreshFog(night) {
    heightFog.w = opts.heightFog && !night ? 1 : 0;
    fogSun.x = sunDir.x; fogSun.y = sunDir.y; fogSun.z = sunDir.z;
    // (toward the sun the haze takes the sun's colour, a little lighter than the haze itself)
    const k = (1.15 * lumOf(scene.fog.color)) / Math.max(1e-4, lumOf(sun.color));
    fogSunColour.x = Math.min(1, sun.color.r * k); fogSunColour.y = Math.min(1, sun.color.g * k); fogSunColour.z = Math.min(1, sun.color.b * k);
  }

  // clouds: canvas-texture sprites
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const cx = cv.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const x = 20 + Math.random() * 88, y = 50 + Math.random() * 36, r = 18 + Math.random() * 22;
    const g = cx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  const cloudMat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, opacity: 0.9 });
  const clouds = new THREE.Group();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 18; i++) {
    const s = new THREE.Sprite(cloudMat);
    const a = rnd() * Math.PI * 2, d = 1400 + rnd() * 1600;
    s.position.set(Math.cos(a) * d, 320 + rnd() * 380, Math.sin(a) * d);
    const sc = 500 + rnd() * 700;
    s.scale.set(sc, sc * 0.45, 1);
    clouds.add(s);
  }
  scene.add(clouds);
  let cloudLift = 0;          // (an area's look.sky.cloudLift: higher hills want the clouds higher)
  // the painted sky: one picture per area kind, loaded once and kept (render/biomes.js)
  let picToken = 0, picOn = false;
  const fogPlain = new THREE.Color(0xffffff), tint = new THREE.Color();
  function picTurn(b) {
    const az = Math.atan2(sunDir.z, sunDir.x) / (2 * Math.PI) + 0.5;
    return b.skyU - az;
  }          // (an area's look.sky.cloudLift: higher hills want the clouds higher)

  const day = { top: top.clone(), horizon: horizon.clone(), sun: sun.color.clone(), sunI: sun.intensity, hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), hemiI: hemi.intensity,
    fog: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far };
  const base = { top: day.top.getHex(), horizon: day.horizon.getHex(), sun: day.sun.getHex(), sunI: day.sunI, hemiSky: day.hemiSky.getHex(),
    hemiGround: day.hemiGround.getHex(), hemiI: day.hemiI, fog: day.fog.getHex(), near: day.near, far: day.far, sunDir: sunDir.toArray() };
  refreshProbe();
  refreshFog(false);
  fogPlain.copy(day.fog);
  return {
    sun, hemi, probe, sky, clouds, sunDir, night: false,
    /** Night: a dark sky with a moon and stars, a little moonlight, and the dark closing in at a few hundred metres. */
    setNight(on) {
      on = !!on;
      this.night = on;
      skyMat.uniforms.night.value = on ? 1 : 0;
      if (on) {
        top.set(0x03050c); horizon.set(0x0b1220);
        sun.color.set(0x8ea6d8); sun.intensity = 0.2;
        hemi.color.set(0x25304a); hemi.groundColor.set(0x07090c); hemi.intensity = 0.3;
        scene.fog.color.set(0x05070d); scene.fog.near = 40; scene.fog.far = 700;
      } else {
        top.copy(day.top); horizon.copy(day.horizon);
        sun.color.copy(day.sun); sun.intensity = day.sunI;
        hemi.color.copy(day.hemiSky); hemi.groundColor.copy(day.hemiGround); hemi.intensity = day.hemiI;
        scene.fog.color.copy(day.fog); scene.fog.near = day.near; scene.fog.far = day.far;
      }
      clouds.visible = !on && !picOn;
      refreshProbe();
      refreshFog(on);
    },
    /** An area's own sky and light (world/areas.js look.sky); null = Awhitu's. Keeps the night on if it is on. */
    setLook(l) {
      const o = l || {};
      day.top.set(o.top ?? base.top); day.horizon.set(o.horizon ?? base.horizon);
      day.sun.set(o.sun ?? base.sun); day.sunI = o.sunI ?? base.sunI;
      day.hemiSky.set(o.hemiSky ?? base.hemiSky); day.hemiGround.set(o.hemiGround ?? base.hemiGround); day.hemiI = o.hemiI ?? base.hemiI;
      day.fog.set(o.fog ?? base.fog); day.near = o.near ?? base.near; day.far = o.far ?? base.far;
      cloudLift = Number.isFinite(o.cloudLift) ? o.cloudLift : 0;
      sunDir.set(...(o.sunDir ?? base.sunDir)).normalize();
      sun.position.copy(sunDir).multiplyScalar(300);
      fogPlain.copy(day.fog);
      this.setNight(this.night);
    },
    /** The area's painted sky (a biome from render/biomes.js; null = the plain gradient). Resolves when it is on the
     *  dome (refresh the reflection map then). A later call wins over a slower earlier one. */
    setPicture(b) {
      const token = ++picToken;
      skyMat.uniforms.picK.value = 0; picOn = false; clouds.visible = !this.night;
      day.fog.copy(fogPlain); if (!this.night) scene.fog.color.copy(day.fog);
      if (!b || !b.sky) return Promise.resolve(false);
      return loadTexture(b.sky, 'albedo').then((tex) => {
        if (token !== picToken || !tex || (tex.userData && tex.userData.fallback)) return false;
        // (no mip levels: the strip is only ever magnified, and mips would draw a seam where the strip wraps round)
        // (and read as it is stored: the dome writes its colour straight to the screen, with no conversion to sRGB)
        if (tex.generateMipmaps || tex.minFilter !== THREE.LinearFilter || tex.colorSpace !== THREE.NoColorSpace) {
          tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
        }
        skyMat.uniforms.pic.value = tex;
        skyMat.uniforms.picMap.value.set(picTurn(b), b.skyV0, b.skyTop);
        skyMat.uniforms.picK.value = 1;
        picOn = true; clouds.visible = false;
        // the haze leans a little towards the picture's warm horizon, so the far hills sit in the same air
        day.fog.copy(fogPlain).lerp(tint.set(b.horizon), 0.3);
        this.setNight(this.night);
        return true;
      });
    },
    get picture() { return picOn; },
    /** The height fog's reference height and falloff, from the hill's own heights (after a hill is built). */
    setFogGround(terrain) {
      const o = fogForTerrain(terrain._h, Number.isFinite(terrain.waterLevel) ? terrain.waterLevel : 0);
      heightFog.x = o.ref; heightFog.y = o.fall;
      return o;
    },
    update(dt, focus) {
      clouds.rotation.y += dt * 0.002;
      sky.position.copy(focus); clouds.position.set(focus.x, cloudLift, focus.z);
    },
  };
}
