// Tyre Roll: Awhitu — glue: renderer, game states, physics stepping, camera, UI, scoring, audio.
import * as THREE from '../vendor/three.module.min.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec } from './data/tyres.js';
import { TyreBody } from './physics/tyreBody.js';
import { throwLimits, throwPose } from './physics/throw.js';
import { Terrain } from './world/terrain.js';
import { Props } from './world/props.js';
import { buildWheelMesh, disposeWheel, updateWheelDeform } from './render/wheelMesh.js';
import { Grass } from './render/grass.js';
import { Tracks } from './render/tracks.js';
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
const lowSpec = params.has('lowres');
const maxDpr = lowSpec ? 1 : 1.75;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6500);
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
let terrain, props, particles, rig, grass, tracks;
let state = 'boot';
let menu, hud, flick, sfx;

async function boot() {
  bootText.textContent = 'Shaping the hills…';
  await nextFrame();
  // the exact-detail patch carries the close-up ground, so the far land can be coarser (keeps the scene near 250k triangles)
  terrain = new Terrain(undefined, { triangleBudget: lowSpec ? 70000 : 88000 });
  scene.add(terrain.mesh);
  terrain.mesh.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  bootText.textContent = 'Strainin\' the fences…';
  await nextFrame();
  props = new Props(terrain);
  scene.add(props.mesh);
  bootText.textContent = 'Growing the grass…';
  await nextFrame();
  grass = new Grass(terrain, lowSpec ? { density: 0.55 } : {});
  scene.add(grass.mesh);
  tracks = new Tracks(terrain);
  scene.add(tracks.mesh);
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
const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
let aimArrow = null;
// throwing: the pose the UI is asking for, where the finger has dragged the held tyre, and the pop-free hand-off at release
let throwParams = { power: 0.7, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0.8, style: 'roll' };
let limits = null;
const basePos = new THREE.Vector3(), heldOff = new THREE.Vector3(), heldTarget = new THREE.Vector3(), releaseOff = new THREE.Vector3();
const camDir = new THREE.Vector3(), rayDir = new THREE.Vector3(), xAxis = new THREE.Vector3(1, 0, 0);
const deform = { active: false, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, bulge: 1, oval: 0, ovalAxis: null };
const tSample = { h: 0, nx: 0, ny: 1, nz: 0, ground: null };
const focus = new THREE.Vector3();
const tyreInfo = { position: null, radius: 0.3, width: 0.2, speed: 0, onGround: false };
let wasOnGround = false;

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
    onAim: (y) => { aimYaw = y; throwParams.aimYaw = y; placeAimWheel(); },
    onPose: (p) => { throwParams = p; aimYaw = p.aimYaw || 0; placeAimWheel(); },
    onThrow: (f) => launch(f),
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
  tracks.clear();
  grass.clearTrail();
  heldOff.set(0, 0, 0); heldTarget.set(0, 0, 0); releaseOff.set(0, 0, 0);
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
  limits = throwLimits(spec);
  if (terrain.setAnchor) terrain.setAnchor(site.position.x, site.position.z);
  rig.mode = rig.mode || 'hilltop';
  rig.setAim(site, site.heading, spec.outerRadius, limits.releaseHeight);
  state = 'aim';
  hud.hide();
  flick.setLimits(limits, spec);
  flick.setAim(0);
  flick.enable();          // fires onPose once, which places the held wheel
  placeAimWheel();
}

function placeAimWheel() {
  if (!wheel || !site || state === 'run' || state === 'result') return;
  const heading = site.heading + aimYaw;
  const p = site.position;
  // the held pose is exactly what the physics will start from
  throwPose(spec, throwParams, site, terrain, wheel);
  basePos.copy(wheel.position);
  // the tyre follows the finger while it is held (wind-up): finger position -> a point on the camera-facing plane through the pose
  const held = throwParams.held;
  if (held && limits && limits.canLift) {
    camera.updateMatrixWorld();
    camera.getWorldDirection(camDir);
    rayDir.set(held.fx * 2 - 1, 1 - held.fy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const denom = rayDir.dot(camDir);
    if (denom > 1e-3) {
      const t = tmpV.copy(basePos).sub(camera.position).dot(camDir) / denom;
      heldTarget.copy(camera.position).addScaledVector(rayDir, t).sub(basePos);
      const reach = 0.25 + 0.5 * limits.liftFactor;
      if (heldTarget.length() > reach) heldTarget.setLength(reach);
      // pulling back for a wind-up draws it toward the thrower
      const pull = held.pull || 0;
      heldTarget.x += Math.sin(heading) * pull * 0.35; heldTarget.z += Math.cos(heading) * pull * 0.35;
    }
  } else heldTarget.set(0, 0, 0);
  wheel.position.copy(basePos).add(heldOff);
  if (!aimArrow) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.25, 0); shape.lineTo(0.25, 0); shape.lineTo(0.25, 4); shape.lineTo(0.7, 4); shape.lineTo(0, 5.4); shape.lineTo(-0.7, 4); shape.lineTo(-0.25, 4); shape.closePath();
    aimArrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.6, depthWrite: false }));
    aimArrow.renderOrder = 2;
    scene.add(aimArrow);
  }
  aimArrow.visible = true;
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const ahead = spec.outerRadius + 1.6;
  const ax = p.x + fx * ahead, az = p.z + fz * ahead;
  aimArrow.position.set(ax, terrain.heightAt(ax, az) + 0.12, az);
  terrain.sample(ax, az, tSample);
  // lie the arrow on the slope, pointing along the throw
  tmpV.set(tSample.nx, tSample.ny, tSample.nz);
  aimArrow.quaternion.setFromUnitVectors(yAxis, tmpV)
    .multiply(tmpQ.setFromAxisAngle(yAxis, heading)).multiply(qFlat);
  const s = Math.max(0.6, spec.outerRadius * 1.6);
  aimArrow.scale.set(s, s, 1);
  // tell the flick layer where the tyre is on screen (its rest pose, not the dragged one) and how big
  camera.updateMatrixWorld();
  tmpV.copy(basePos).project(camera);
  const sx = (tmpV.x + 1) / 2, sy = (1 - tmpV.y) / 2;
  tmpV.copy(basePos).addScaledVector(camera.up, spec.outerRadius).project(camera);
  const r = Math.abs((1 - tmpV.y) / 2 - sy);
  flick.setTarget(sx, sy, Math.max(0.03, r));
}

function launch(f) {
  if (state !== 'aim') return;
  flick.disable();
  if (aimArrow) aimArrow.visible = false;
  body = new TyreBody(spec);
  const params = { ...throwParams, ...f, held: null };
  const info = body.applyThrow({ ...params, position: site.position, heading: site.heading, terrain });
  // hand over from where the finger had it to where the physics starts, without a visible pop
  releaseOff.copy(wheel.position).sub(body.position);
  scoring = new Scoring({ tyreSpec: spec, site, onAward: null });
  scoring.start();
  if (scoring.setThrow) scoring.setThrow(params, info);
  body.onEvent = onBodyEvent;
  props.onEvent = onPropEvent;
  runTime = 0; endTimer = -1; finished = false; lastGroundId = ''; wasOnGround = false;
  state = 'run';
  hud.reset && hud.reset();
  hud.show();
  hud.setCamera(rig.mode);
  sfx.whoosh(params.power);
  rig.hilltopEye = camera.position.clone();
  const kmh = (info.speed * 3.6).toFixed(0), deg = Math.round(info.loft * 180 / Math.PI);
  const verb = !limits.canLift ? 'Shoved' : deg >= 20 ? 'Lobbed' : Math.abs(params.tilt || 0) > 1 ? 'Spun' : 'Bowled';
  hud.toast(`${verb} at ${kmh} km/h${deg >= 5 ? `, ${deg}° up` : ''}${limits.canLift ? '' : ` — ${Math.round(spec.mass)} kg, gravity will help`}`, 1800);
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
  } else if (type === 'rimStrike') {
    // the tyre bottomed out on its rim: a hard metallic hit
    sfx.clang(Math.min(1, 0.4 + (data.speed || 3) / 12));
    rig.addShake(0.5);
    hud.toast('Rim strike!', 900);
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

// Tyre squash against the ground, the trail it leaves, and what the grass needs to know. Called while a body exists.
function trackAndDeform(dt) {
  focus.copy(body.position);
  const c = body.contact;
  const onGround = !!(c && c.active) && !body.submerged;
  if (c && c.active) {
    // flatten against the ground the physics is pressing on; soft ground has yielded by c.sink, so the tyre sits in it
    deform.active = true;
    deform.px = c.px; deform.py = c.py - (c.sink || 0) * c.ny; deform.pz = c.pz;
    deform.nx = c.nx; deform.ny = c.ny; deform.nz = c.nz;
  } else {
    // not pressing on anything: still never draw the tyre through the ground under it
    terrain.sample(body.position.x, body.position.z, tSample);
    deform.active = true; deform.px = body.position.x; deform.py = tSample.h; deform.pz = body.position.z;
    deform.nx = tSample.nx; deform.ny = tSample.ny; deform.nz = tSample.nz;
  }
  deform.oval = body.oval || 0; deform.ovalAxis = body.ovalAxis || null;
  updateWheelDeform(wheel, deform);

  if (onGround) {
    const load = c.force / (spec.mass * 9.81);
    const landed = !wasOnGround;
    const strength = Math.min(1, landed ? 0.5 + load * 0.08 : 0.25 + load * 0.15);
    // a tyre lying flat leaves a wide smear, an upright one a tread-width line
    const flat = Math.abs(body.axis.y);
    const width = spec.width * (1 - flat) + spec.outerRadius * 2 * flat;
    tracks.addPoint(c.px, c.pz, width, body.ground, strength, elapsed);
    if (landed && load > 3) grass.stamp(c.px, c.pz, spec.outerRadius * 0.9, Math.min(1, load / 12));
  } else if (wasOnGround) tracks.breakLine();
  wasOnGround = onGround;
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

  if (freezeCam && body) {
    // test hook: hold the simulation and look at the tyre from close by
    const a0 = freezeCam.angle, d0 = freezeCam.dist;
    camera.position.set(body.position.x + Math.sin(a0) * d0, body.position.y + freezeCam.height, body.position.z + Math.cos(a0) * d0);
    camera.position.y = Math.max(camera.position.y, terrain.heightAt(camera.position.x, camera.position.z) + 0.35);
    camera.lookAt(body.position);
    if (camera.fov !== 45) { camera.fov = 45; camera.updateProjectionMatrix(); }
    shadowTarget.copy(body.position); focus.copy(body.position);
  } else if (state === 'run' && body) {
    body.step(dt, terrain, props);
    runTime += dt;
    releaseOff.multiplyScalar(Math.exp(-dt * 14));
    wheel.position.copy(body.position).add(releaseOff);
    wheel.quaternion.copy(body.quaternion);
    const st = body.stats;
    hud.update({ speed: st.speed, distance: st.distance, height: st.heightAboveGround, airTime: st.airborne ? st.airTime : 0, airborne: st.airborne, ground: body.ground, score: scoring.liveScore });
    award(scoring.update(dt, st));
    trackAndDeform(dt);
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
    trackAndDeform(dt);
    rig.follow(dt, body, spec.outerRadius);
    shadowTarget.copy(body.position);
  } else if (state === 'aim') {
    rig.apply(dt);
    if (wheel) {
      // ease the held tyre toward the finger; flatten it on the ground if it is standing there
      heldOff.lerp(heldTarget, Math.min(1, dt * 18));
      wheel.position.copy(basePos).add(heldOff);
      terrain.sample(wheel.position.x, wheel.position.z, tSample);
      deform.active = true; deform.px = wheel.position.x; deform.py = tSample.h; deform.pz = wheel.position.z;
      deform.nx = tSample.nx; deform.ny = tSample.ny; deform.nz = tSample.nz; deform.oval = 0; deform.ovalAxis = null;
      updateWheelDeform(wheel, deform);
      shadowTarget.copy(wheel.position);
      focus.copy(wheel.position);
    }
  } else {
    // menus: slow orbit over the chosen (or first) site
    const s = previewSite || (selection && siteById(selection.siteId)) || terrain.launchSites[0];
    rig.idle(dt, elapsed, s.position);
    shadowTarget.copy(s.position);
    focus.copy(s.position);
  }

  // exact ground, grass and tracks follow the tyre (or the launch spot)
  if (terrain.setFocus) terrain.setFocus(focus.x, focus.z);
  const live = (state === 'run' || state === 'result') && body;
  if (live) {
    tyreInfo.position = body.position; tyreInfo.radius = spec.outerRadius; tyreInfo.width = spec.width;
    tyreInfo.speed = body.stats.speed; tyreInfo.onGround = body.contact ? body.contact.active : !body.stats.airborne;
  }
  else if (state === 'aim' && wheel) {
    // the grass parts around the held tyre when it is low enough to touch
    tyreInfo.position = wheel.position; tyreInfo.radius = spec.outerRadius; tyreInfo.width = spec.width; tyreInfo.speed = 0;
    tyreInfo.onGround = wheel.position.y - spec.outerRadius < terrain.heightAt(wheel.position.x, wheel.position.z) + 0.15;
  }
  grass.update(dt, elapsed, focus, live || (state === 'aim' && wheel) ? tyreInfo : null, camera);
  tracks.update(dt, focus);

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
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(pvScene, pvCam);
    renderer.autoClear = true;
    renderer.setScissorTest(false);
  }
}

let freezeCam = null;
// test hook: advance the run without rendering (software GL in CI is far slower than real time)
function fastForward(seconds) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n && state === 'run' && body; i++) {
    body.step(1 / 60, terrain, props); props.update(1 / 60); runTime += 1 / 60;
    award(scoring.update(1 / 60, body.stats));
    trackAndDeform(1 / 60); tracks.update(1 / 60);
    wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion);
    rig.follow(1 / 60, body, spec.outerRadius);
  }
}

window.__tyre = { renderer, fastForward, freeze(dist = 2.2, height = 0.5, angle = 0.6) { freezeCam = dist ? { dist, height, angle } : null; }, get rig() { return rig; }, get state() { return state; }, get body() { return body; }, get terrain() { return terrain; }, get props() { return props; }, get grass() { return grass; }, get tracks() { return tracks; }, get flick() { return flick; }, get limits() { return limits; }, startAim, launch, finishRun };

boot().catch(err => {
  console.error(err);
  bootText.innerHTML = '';
  const d = document.createElement('div'); d.className = 'err';
  d.textContent = 'Could not start: ' + (err && err.message || err);
  bootText.appendChild(d);
});
