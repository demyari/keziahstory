// Sky dome (gradient shader), sun + hemisphere light, and a handful of cheap billboard clouds.
import * as THREE from '../../vendor/three.module.min.js';

export function buildSky(scene, opts = {}) {
  const top = new THREE.Color(opts.top ?? 0x3f86c9);
  const horizon = new THREE.Color(opts.horizon ?? 0xcfe6f2);
  const sunDir = new THREE.Vector3(...(opts.sunDir ?? [-0.45, 0.62, -0.64])).normalize();

  const skyGeo = new THREE.SphereGeometry(4000, 24, 12);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: top }, horizon: { value: horizon }, sunDir: { value: sunDir } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y, -0.1, 1.0); vec3 c = mix(horizon, top, pow(max(h,0.0), 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0); c += vec3(1.0,0.92,0.75) * (pow(s, 900.0) * 1.2 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xdcefff, 0x5d6b3a, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
  sun.position.copy(sunDir).multiplyScalar(300);
  scene.add(sun);
  scene.add(sun.target);

  scene.fog = new THREE.Fog(horizon.clone().lerp(new THREE.Color(0xb7d3e0), 0.4), 350, 2600);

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

  return {
    sun, hemi, sky, clouds, sunDir,
    update(dt, focus) {
      clouds.rotation.y += dt * 0.002;
      sky.position.copy(focus); clouds.position.set(focus.x, 0, focus.z);
    },
  };
}
