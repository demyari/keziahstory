// Tyre Roll: Awhitu — glue: renderer, game states, physics stepping, camera, UI, scoring, audio.
import * as THREE from '../vendor/three.module.min.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec } from './data/tyres.js';
import { TyreBody } from './physics/tyreBody.js';
import { Terrain } from './world/terrain.js';
import { Props } from './world/props.js';
import { buildWheelMesh, disposeWheel } from './render/wheelMesh.js';
import { buildSky } from './render/sky.js';
import { Particles } from './render/particles.js';
import { CameraRig, CAMERA_LABELS } from './render/cameraRig.js';
import { Menu } from './ui/menu.js';
import { Hud } from './ui/hud.js';
import { FlickInput } from './ui/flick.js';
import { ensureUiRoot } from './ui/dom.js';
import { Scoring } from './game/scoring.js';
import { Sfx } from './audio/sfx.js';

const bootText = document.getElementById('bootText');
const params = new URLSearchParams(location.search);
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------- renderer ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
const maxDpr = params.has('lowres') ? 1 : 1.75;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 5000);
const sky = buildSky(scene);
// one small shadow box that follows the tyre: cheap, but it anchors the tyre to the ground
sky.sun.castShadow = true;
sky.sun.shadow.mapSize.set(512, 512);
Object.assign(sky.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 700 });
sky.sun.shadow.bias = -0.0015;

// garage preview scene (rendered into the menu's preview window with a scissor)
const pvScene = new THREE.Scene();
const pvCam = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
pvScene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 1.6));
const pvSun = new THREE.DirectionalLight(0xffffff, 2.2); pvSun.position.set(2, 3, 4); pvScene.add(pvSun);
let pvWheel = null, pvRect = null, pvSpin = 0;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (state === 'garage' && menu) setPreviewRect(menu.getPreviewRect && menu.getPreviewRect());
}

// ---------- world ----------
let terrain, props, particles, rig;
let state = 'boot';
let menu, hud, flick, sfx;

async function boot() {
  bootText.textContent = 'Shaping the hills…';
  await nextFrame();
  terrain = new Terrain();
  scene.add(terrain.mesh);
  terrain.mesh.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  bootText.textContent = 'Strainin\' the fences…';
  await nextFrame();
  props = new Props(terrain);
  scene.add(props.mesh);
  particles = new Particles(scene);
  rig = new CameraRig(camera, terrain);
  sfx = new Sfx();
  setupUi();
  resize();
  window.addEventListener('resize', resize);
  document.getElementById('boot').classList.add('gone');
  last = performance.now();
  requestAnimationFrame(frame);
}

// ---------- game state ----------
let selection = null;        // { tyreId, sizeIndex, rimId, siteId }
let spec = null, body = null, wheel = null, site = null, scoring = null;
let aimYaw = 0, runTime = 0, endTimer = -1, lastGroundId = '', finished = false;
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), qUpright = new THREE.Quaternion();
const qAxleX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
const yAxis = new THREE.Vector3(0, 1, 0);
let aimArrow = null;

function siteById(id) { return terrain.launchSites.find(s => s.id === id) || terrain.launchSites[0]; }

function setupUi() {
  const root = ensureUiRoot();
  let muted = false;
  try { muted = localStorage.getItem('tyreroll.muted') === '1'; } catch (e) {}
  sfx.setMuted(muted);
  window.addEventListener('pointerdown', () => sfx.unlock(), { once: false, passive: true });

  menu = new Menu({
    root, tyres: TYRES, rims: RIMS, rimsFor, sites: terrain.launchSites, buildWheelSpec,
    muted,
    onSound: (m) => { sfx.setMuted(m); try { localStorage.setItem('tyreroll.muted', m ? '1' : '0'); } catch (e) {} },
    onPreview: (p) => {
      if (!pvWheel || pvWheel.userData.key !== `${p.tyreId}/${p.sizeIndex}/${p.rimId}`) {
        if (pvWheel) { pvScene.remove(pvWheel); disposeWheel(pvWheel); }
        const s = p.spec || buildWheelSpec(p.tyreId, p.rimId, p.sizeIndex);
        pvWheel = buildWheelMesh(s);
        pvWheel.userData.key = `${p.tyreId}/${p.sizeIndex}/${p.rimId}`;
        pvWheel.userData.R = s.outerRadius;
        pvScene.add(pvWheel);
      }
      setPreviewRect(p.rect);
    },
    onScreenChange: (s) => {
      if (s === 'garage') { state = 'garage'; setPreviewRect(menu.getPreviewRect && menu.getPreviewRect()); }
      else if (s === 'title' || s === 'sites') { state = s; pvRect = null; }
      if (s === 'sites') previewSite = null;
    },
    onSitePreview: (s) => { previewSite = s; },
    onStart: (sel) => startAim(sel),
  });

  const cameras = ['hilltop', 'chase', 'drone'].map(id => ({ id, label: CAMERA_LABELS[id] }));
  hud = new Hud({
    root, cameras, camera: 'hilltop',
    onReplay: () => startAim(selection),
    onChangeTyre: () => { cleanupRun(); hud.hide(); hud.hideResult(); menu.show('garage'); },
    onChangeSite: () => { cleanupRun(); hud.hide(); hud.hideResult(); menu.show('sites'); },
    onCameraToggle: (id) => { rig.mode = id; },
    onSkip: () => finishRun(),
  });

  flick = new FlickInput(root, {
    onAim: (y) => { aimYaw = y; placeAimWheel(); },
    onFlick: (f) => launch(f),
  });
  flick.disable();

  window.tyreBack = () => {
    if (state === 'aim') { flick.disable(); hud.hide(); cleanupRun(); menu.show('sites'); return true; }
    return hud.handleBack() || menu.handleBack();
  };
  window.tyrePause = () => sfx.silence && sfx.silence();
  menu.show('title');
  state = 'title';
}
let previewSite = null;

function setPreviewRect(r) {
  pvRect = r && r.width > 10 && r.height > 10 ? r : null;
}

function cleanupRun() {
  if (wheel) { scene.remove(wheel); disposeWheel(wheel); wheel = null; }
  if (aimArrow) aimArrow.visible = false;
  body = null; scoring = null;
  sfx.rolling(0, '', true); sfx.wind(0);
  particles.clear();
}

function startAim(sel) {
  cleanupRun();
  selection = sel;
  props.reset();
  hud.hideResult();
  menu.hide();
  spec = buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex);
  site = siteById(sel.siteId);
  wheel = buildWheelMesh(spec);
  scene.add(wheel);
  aimYaw = 0;
  flick.setAim(0);
  rig.mode = rig.mode || 'hilltop';
  rig.setAim(site, site.heading, spec.outerRadius);
  placeAimWheel();
  state = 'aim';
  hud.hide();
  flick.enable();
  hud.toast && hud.toast(`${spec.name} — ${Math.round(spec.mass)} kg. Swipe up to send it!`, 2200);
}

function placeAimWheel() {
  if (!wheel || !site) return;
  const heading = site.heading + aimYaw;
  const p = site.position;
  const g = terrain.heightAt(p.x, p.z);
  wheel.position.set(p.x, g + spec.outerRadius, p.z);
  qUpright.setFromAxisAngle(yAxis, heading).multiply(qAxleX);
  wheel.quaternion.copy(qUpright);
  if (!aimArrow) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.25, 0); shape.lineTo(0.25, 0); shape.lineTo(0.25, 4); shape.lineTo(0.7, 4); shape.lineTo(0, 5.4); shape.lineTo(-0.7, 4); shape.lineTo(-0.25, 4); shape.closePath();
    aimArrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.75, depthWrite: false }));
    aimArrow.renderOrder = 2;
    scene.add(aimArrow);
  }
  aimArrow.visible = true;
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const ax = p.x + fx * (spec.outerRadius + 0.6), az = p.z + fz * (spec.outerRadius + 0.6);
  aimArrow.position.set(ax, terrain.heightAt(ax, az) + 0.06, az);
  aimArrow.rotation.set(-Math.PI / 2, 0, heading + Math.PI, 'YXZ');
  aimArrow.rotation.set(0, 0, 0);
  aimArrow.quaternion.setFromAxisAngle(yAxis, heading).multiply(tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  const s = Math.max(0.6, spec.outerRadius * 1.6);
  aimArrow.scale.set(s, s, 1);
  // tell the flick layer where the tyre is on screen
  tmpV.copy(wheel.position).project(camera);
  flick.setTarget((tmpV.x + 1) / 2, (1 - tmpV.y) / 2);
}

function launch(f) {
  if (state !== 'aim') return;
  flick.disable();
  if (aimArrow) aimArrow.visible = false;
  body = new TyreBody(spec);
  const info = body.applyLaunch({ power: f.power, aimYaw: f.aimYaw ?? aimYaw, spin: f.spin || 0, lean: f.lean || 0, position: site.position, heading: site.heading, terrain });
  scoring = new Scoring({ tyreSpec: spec, site, onAward: null });
  scoring.start();
  body.onEvent = onBodyEvent;
  props.onEvent = onPropEvent;
  runTime = 0; endTimer = -1; finished = false; lastGroundId = '';
  state = 'run';
  hud.reset && hud.reset();
  hud.show();
  hud.setCamera(rig.mode);
  sfx.whoosh(f.power);
  rig.hilltopEye = camera.position.clone();
  if (info && info.speed < 1.6 && spec.mass > 60) hud.toast(`Oof — ${Math.round(spec.mass)} kg doesn't flick far. Gravity will help!`, 2200);
}

function award(a) {
  if (!a) return;
  hud.award(a);
  sfx.forAward(a.kind);
}

function onBodyEvent(type, data) {
  if (!scoring) return;
  if (type === 'bounce') {
    const h = data.height || 0;
    sfx.thud(Math.min(1, 0.2 + h / 3) * Math.min(1.5, Math.sqrt(spec.mass / 15)));
    if (h > 0.5) rig.addShake(Math.min(0.6, h * 0.05 * Math.sqrt(spec.mass / 20)));
    dustBurst(Math.min(40, 6 + h * 8), data.ground);
  } else if (type === 'impact') {
    rig.addShake(Math.min(0.8, (data.speed || 1) * 0.06));
  } else if (type === 'splash') {
    sfx.splash(Math.min(1, (data.speed || 3) / 10));
    const p = body.position;
    particles.emit(80, p.x, terrain.waterLevel + 0.1, p.z, body.velocity.x * 0.2, 3 + (data.speed || 3) * 0.5, body.velocity.z * 0.2, 4, 0xe6f4ff, 1.4, 1, 0.8);
    hud.toast('Splash!', 1200);
  } else if (type === 'toppled') {
    hud.toast('Down she goes…', 1200);
  }
  award(scoring.onBodyEvent(type, data));
}

function onPropEvent(type, data) {
  if (!scoring) return;
  award(scoring.onPropEvent(type, data));
  if (/sheep/i.test(type)) sfx.baa(); else if (/cow/i.test(type)) sfx.moo();
  else if (/wire/i.test(type)) sfx.twang(/break/i.test(type) ? 1 : 0.6);
  else if (/post|snap/i.test(type)) sfx.crack(0.8);
}

function dustBurst(n, ground) {
  if (!body) return;
  const g = ground || body.ground || {};
  const p = body.position;
  const y = terrain.heightAt(p.x, p.z) + 0.05;
  const col = g.id === 'mud' ? 0x5a4630 : g.id === 'sand' ? 0x2e2b2a : g.id === 'gravelRoad' ? 0xb8ab90 : g.id === 'sealedRoad' ? 0x9a9a9a : g.id === 'water' ? 0xe6f4ff : 0x6f9a3c;
  particles.emit(Math.round(n), p.x, y, p.z, body.velocity.x * 0.25, 1.2, body.velocity.z * 0.25, 1.6 + spec.outerRadius, col, 1.0, 0.6, 2);
}

function finishRun() {
  if (state !== 'run' || finished) return;
  finished = true;
  state = 'result';
  sfx.rolling(0, '', true); sfx.wind(0);
  const result = scoring.finish(body.stats);
  const tyre = TYRES.find(t => t.id === selection.tyreId);
  const res = hud.showResult(result, { tyreId: selection.tyreId, siteId: selection.siteId, tyreName: spec.name || tyre?.name, siteName: site.name });
  if (res && (res.personalBest || res.overallBest)) sfx.cheer(); else sfx.ding();
}

// ---------- frame loop ----------
let last = 0, elapsed = 0, dustAcc = 0;
const shadowTarget = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.05);
  elapsed += dt;

  if (state === 'run' && body) {
    body.step(dt, terrain, props);
    runTime += dt;
    wheel.position.copy(body.position);
    wheel.quaternion.copy(body.quaternion);
    const st = body.stats;
    hud.update({ speed: st.speed, distance: st.distance, height: st.heightAboveGround, airTime: st.airborne ? st.airTime : 0, airborne: st.airborne, ground: body.ground, score: scoring.liveScore });
    scoring.update(dt, st);
    const gid = body.ground && body.ground.id || '';
    if (gid !== lastGroundId) { lastGroundId = gid; }
    sfx.rolling(st.speed, gid, st.airborne || body.waterState === 'floating', spec.outerRadius);
    sfx.wind(st.airborne ? st.speed : 0);
    // a little dust/grass while rolling fast on the ground
    if (!st.airborne && st.speed > 4 && !body.submerged) {
      dustAcc += dt * st.speed * 0.6;
      if (dustAcc > 1) { dustBurst(Math.floor(dustAcc), body.ground); dustAcc %= 1; }
    }
    rig.follow(dt, body, spec.outerRadius);
    const stopped = body.state === 'stopped' || body.state === 'sunk';
    if ((stopped || runTime > 120 || (body.waterState === 'floating' && runTime > 8 && st.speed < 0.4)) && endTimer < 0) endTimer = 1.6;
    if (body.position.y < -50 || Math.abs(body.position.x) > 1100 || Math.abs(body.position.z) > 1100) if (endTimer < 0) endTimer = 0.5;
    if (endTimer >= 0) { endTimer -= dt; if (endTimer < 0) finishRun(); }
    shadowTarget.copy(body.position);
  } else if (state === 'result' && body) {
    // keep simulating so it settles naturally behind the result card
    body.step(dt, terrain, props);
    wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion);
    rig.follow(dt, body, spec.outerRadius);
    shadowTarget.copy(body.position);
  } else if (state === 'aim') {
    rig.apply(dt);
    if (wheel) shadowTarget.copy(wheel.position);
  } else {
    // menus: slow orbit over the chosen (or first) site
    const s = previewSite || (selection && siteById(selection.siteId)) || terrain.launchSites[0];
    rig.idle(dt, elapsed, s.position);
    shadowTarget.copy(s.position);
  }

  props.update(dt);
  particles.update(dt);
  if (terrain.update) terrain.update(elapsed);
  sky.update(dt, camera.position);
  sky.sun.position.copy(shadowTarget).addScaledVector(sky.sunDir, 300);
  sky.sun.target.position.copy(shadowTarget);

  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  renderer.render(scene, camera);

  if (state === 'garage' && pvRect && pvWheel) {
    const r = pvRect, H = window.innerHeight;
    const size = Math.min(r.width, r.height);
    pvSpin += dt * 1.2;
    const R = pvWheel.userData.R || 0.4;
    pvWheel.rotation.set(0, 0, 0);
    pvWheel.quaternion.setFromAxisAngle(yAxis, 0.6 + Math.sin(elapsed * 0.4) * 0.5).multiply(qAxleX);
    pvWheel.rotateY(pvSpin);
    pvCam.aspect = r.width / r.height; pvCam.updateProjectionMatrix();
    const dist = (R * 2.6) / Math.tan(THREE.MathUtils.degToRad(pvCam.fov / 2)) / Math.min(1, pvCam.aspect) * 0.5;
    pvCam.position.set(0, R * 0.35, dist); pvCam.lookAt(0, 0, 0);
    renderer.setScissorTest(true);
    renderer.setScissor(r.left, H - r.top - r.height, r.width, r.height);
    renderer.setViewport(r.left, H - r.top - r.height, r.width, r.height);
    renderer.clearDepth();
    renderer.render(pvScene, pvCam);
    renderer.setScissorTest(false);
  }
}

window.__tyre = { get state() { return state; }, get body() { return body; }, get terrain() { return terrain; }, get props() { return props; }, startAim, launch, finishRun };

boot().catch(err => {
  console.error(err);
  bootText.innerHTML = '';
  const d = document.createElement('div'); d.className = 'err';
  d.textContent = 'Could not start: ' + (err && err.message || err);
  bootText.appendChild(d);
});
