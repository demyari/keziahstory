// Tyre Roll: Awhitu — glue: renderer, game states, physics stepping, camera, UI, scoring, audio.
import { EDGE_WALL } from './world/props/edgeWall.js';
import * as THREE from '../vendor/three.module.min.js';
import { TYRES, RIMS, rimsFor, buildWheelSpec, wheelModelFor } from './data/tyres.js';
import { TyreBody } from './physics/tyreBody.js';
import { throwLimits, throwPose } from './physics/throw.js';
import { Terrain } from './world/terrain.js';
import { AREAS, areaById, areaOfSite, ALL_SITE_IDS, siteName } from './world/areas.js';
// (the daily challenge picks from every spot in every area, so every phone gets the same one whichever hill it is on)
const DAILY_SITES = ALL_SITE_IDS.map((id) => ({ id }));
import { Props } from './world/props.js';
import { buildWheelMesh, disposeWheel, updateWheelDeform } from './render/wheelMesh.js';
import { Grass } from './render/grass.js';
import { Tracks } from './render/tracks.js';
import { buildSky } from './render/sky.js';
import { installGrade } from './render/light.js';
import { installHeightFog } from './render/fog.js';
import { installStylized, bounceFor } from './render/stylizedShader.js';
import { preloadModels, modelsReady, modelIds } from './render/models.js';
let modelsUsed = { loaded: [] };
// ?models=0: every prop and wheel built in code (the glTF models are not loaded: render/models.js)
const MODELS_ON = new URLSearchParams(location.search).get('models') !== '0';
import { installFlashLights, FlashLights } from './render/flashLights.js';
import { SkyEnv } from './render/envMap.js';
import { biomeFor } from './render/biomes.js';
import { loadTrim } from './render/trim.js';
import { buildScenery } from './render/scenery3d.js';
import { carMaterials, nearCarGeo } from './world/props/carModels.js';
import { Particles, FX } from './render/particles.js';
import { CameraRig, CAMERA_LABELS, spotterPoint } from './render/cameraRig.js';
import { drawSharePicture, sharePicture, SHARE_W, SHARE_H } from './ui/sharePic.js';
import { throwCount, overrideThrows, countThrow } from './game/throws.js';
import { Shell } from './ui/shell.js';
import { SHELL, SHELL_STATES, ShellMachine, shellOf } from './ui/shellState.js';
import { TouchRig } from './ui/touchRig.js';
import { Workbench, SpotPins, studioHide, studioShow } from './render/shellProps.js';
import { SettingsModal, returnStateOf, inputModeFor, guard } from './ui/settingsModal.js';
import { clampMove, rampClear, pickGround } from './game/rampMove.js';
import { recordRun, spotMedal } from './game/records.js';
import { loadProgress, saveProgress, checkParams, recordRun as progressRun, missionCard, unlocked, ftue, affordable, rankFor, shedTyre, ownsItem, buyItem, SHED_TYRES, RIM_PRICES, UNLOCKS, MAX_RANK, RANK_BANNER_MS, ACTIVE, nextUnlock, nextHeader, rankRoad, lockLabel, resetCareer, isSignature, missionDoneText } from './game/progression.js';
import { loadPicks, savePicks, throwSelection, shedStats } from './game/selection.js';
import { AboutSection } from './ui/aboutSection.js';
import { throwsFromText, LEARN_THROWS } from './game/learning.js';
import { rampsTakeMedals, cheersFor } from './data/spotMedals.js';
import { ensureUiRoot, bindPressFeedback } from './ui/dom.js';
import { Scoring, COMBO_WINDOW } from './game/scoring.js';
import { Wallet, creditsFor } from './game/wallet.js';
import { applyLook, lookItems, trailOf, trailColour, puffColours, cosmeticById, COSMETICS, SLOTS, TIERS } from './data/cosmetics.js';
import { Sfx } from './audio/sfx.js';
import { seaNear, SheepCalls } from './audio/ambience.js';
import { Targets } from './game/targets.js';
import { RampSet, launchRampDef, areaRampDefs, theirRampChanged, rampLevel, RAMP_LEVELS, RAMP_NORMAL, clearAreaRamps } from './world/ramps.js';
import { RAMP_DATA } from './world/rampData.js';
import { Lobby } from './ui/lobby.js';
import { Chat } from './ui/chat.js';
import { PathPredictor } from './game/predict.js';
import { ChevronRibbon } from './render/chevronRibbon.js';
import { aimSolver } from './game/aimSolve.js';
import { TargetMarker } from './render/targetMarker.js';
import { Mayhem } from './game/mayhem.js';
import { makeLink, hasNativeLink, isLanAddress, DEFAULT_PORT } from './net/transport.js';
import { Session } from './net/session.js';
import { Playout, EventQueue, LINK, FL, nextStamp } from './net/playout.js';
import { TurnGate } from './net/turnGate.js';
import { brokenOn } from './net/propState.js';
import { ContactTap, Trail, outcomeOf, applyOutcome, hillEvent, nearbyAnimals, planeFrac, trafficClock, REC, MAX_RECS } from './net/propSync.js';
import { patchLog } from './render/shaderPatch.js';
import { loadSettings, setSetting, settingFromText, FIELDS, SETTING_ROWS, textZoom } from './game/settings.js';
import { Haptics, nativeHaptics } from './game/haptics.js';
import { GameServices } from './game/gameServices.js';
import { TimeFx, impactFeel, impactBuzz } from './game/timeFx.js';
import { SpeedLines, speedLineTarget } from './ui/speedLines.js';
import { LINE_BESTS_KEY } from './game/highlights.js';
import { Tape, bestMoment, replaySpeed, replayCamera, cameraAt, CAM_SIDE, CAM_UP, CAM_CLEAR, CALM_BACK } from './game/replay.js';
import { FEAT_TABLE } from './data/featRarity.js';
import { canPause, PauseControl } from './game/pause.js';
import { PadReader, keyAction, nearestInDirection } from './game/gamepad.js';
import { dayKey, dayLabel, dailyPlan, loadDaily, recordDaily } from './game/daily.js';
import { GFX_ROW, firstGfx, MENU_FPS, drawDue, AutoRes, resolutionWatched } from './game/graphics.js';
import { VERSION, BUILD } from './version.js';
import { RunEnd, END_SAY } from './game/runEnd.js';
import { CREDITS, OWN_WORK } from './data/credits.js';
import { Music } from './audio/music.js';
import { Voice } from './audio/voice.js';
import { calloutForEvent, sheepNear } from './audio/callouts.js';
import { BakedShadow, receiveHillShadows } from './render/bakedShadow.js';
import { BAKE_CAST, LIVE_CAST } from './render/shadowSets.js';
import { ContactShade } from './render/contactShade.js';
import { musicScene as sceneFor, musicBump, finishHow, isWallHit } from './audio/musicScene.js';
import { disposeTree } from './render/dispose.js';
import { configureAssets, loadManifest, getManifest, assetUrl } from './render/assets.js';
import { MEDAL_ART, BADGE_ART, TAB_ART } from './ui/art.js';
import { createRenderer, safeConfig, nextFrameOrTimeout } from './boot/bootConfig.js';

const bootText = document.getElementById('bootText');
const params = new URLSearchParams(location.search);
// ?throws=N: play as if N throws had been made (0 = a brand-new player); never saved. The ?go= shortcuts are for
// checks of the full aim screen, so without ?throws they count as a player past the first few throws.
{ const n = throwsFromText(params.get('throws')); if (n != null) overrideThrows(n); else if (params.has('go')) overrideThrows(LEARN_THROWS); }
// (never waits on a frame that does not come: a hidden page gets none, and the boot used to hang there)
const nextFrame = () => nextFrameOrTimeout(requestAnimationFrame, setTimeout, 60);
// ?safe=1 (the boot watchdog's Retry Low-Spec Mode): no shadows, no grass, one pixel per CSS pixel
const SAFE = safeConfig(params);

// ---------- renderer ----------
const canvas = document.getElementById('game');
// the full renderer, and if that throws, once more without antialiasing at mediump (boot/bootConfig.js)
const made = createRenderer(THREE.WebGLRenderer, canvas, { safe: SAFE.safe, antialias: window.devicePixelRatio < 2 });
const renderer = made.renderer;
if (made.errors.length) console.warn('WebGL: fell back to the plain renderer:', made.errors.join(' / '));
configureAssets(renderer);                    // texture anisotropy: min(4, this GPU's max)
loadManifest();                               // assets/manifest.json, read once, early
loadTrim();                                   // the rural trim sheet (buildings, fences, ramps): render/trim.js
const lowSpec = params.has('lowres') || SAFE.safe;
const noDraw = params.has('nodraw');          // tests only: everything runs but the picture is not drawn (headless drawing is slow)
const maxDpr = lowSpec ? 1 : 1.75;
// How much is drawn: 0 = everything (shadows from the whole world round the tyre), 1 = only the tyre throws a shadow,
// 2 = that and a coarser picture. It starts at 0 and steps down by itself if the phone cannot keep up (watchFrameRate),
// and remembers where it got to. ?lowres is the bottom of it, with a thinner world besides; ?gfx=0..2 pins it.
let gfx = lowSpec ? 2 : 0;
// The player can pick it in Settings (Graphics); once they have, it no longer steps down by itself. A phone the game
// has not seen before starts from a guess at what it can do (game/graphics.js).
let gfxChosen = false;
try { gfxChosen = localStorage.getItem('tyreroll.gfxChosen') === '1'; } catch (e) {}
const gfxPinned = () => lowSpec || params.has('gfx') || !!navigator.webdriver || gfxChosen;
try {
  const stored = localStorage.getItem('tyreroll.gfx');
  if (params.has('gfx')) gfx = Math.max(0, Math.min(2, params.get('gfx') | 0));
  else if (!lowSpec && stored !== null) gfx = Math.max(0, Math.min(2, stored | 0));
  else if (!lowSpec && !navigator.webdriver) {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    gfx = firstGfx({ cores: navigator.hardwareConcurrency || 0, memoryGB: navigator.deviceMemory || 0, pixels: (screen.width || 0) * (screen.height || 0) * dpr * dpr });
  }
} catch (e) {}
const dprFor = (level) => Math.min(window.devicePixelRatio || 1, lowSpec ? 1 : level >= 2 ? 1.3 : maxDpr);
renderer.setPixelRatio(dprFor(gfx));
// automatic resolution (game/graphics.js AutoRes): while playing, the pixel ratio follows the frame time, from 0.85 up
// to what the Graphics level allows (at most 2). ?autores=0 turns it off (pictures for checks stay sharp).
const autoRes = params.get('autores') === '0' ? null : new AutoRes({ lo: 0.85, hi: dprFor(gfx) });
renderer.outputColorSpace = THREE.SRGBColorSpace;
// (a stronger sun against a softer sky, so that the shadows have something to do: the neutral curve leaves the colours as
// they were painted and only rolls off what would otherwise burn out)
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = SAFE.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(false);

const scene = new THREE.Scene();
const CAMERA_NEAR = 0.1;
const camera = new THREE.PerspectiveCamera(60, 1, CAMERA_NEAR, 6500);
// The light story (docs/ART-BIBLE.md): the colour grade goes into three.js's tone mapping before anything is compiled,
// and the sky lights the hill through a probe. ?light=0 keeps the old light (hemisphere, no grade) to compare pictures.
const newLight = params.get('light') !== '0';
if (newLight) installGrade(THREE.ShaderChunk);
// (Clean-Slate M3: the 2-band sun/shadow ramp and the rim on the tyre, animals and debris; ?toon=0 to compare)
const toonOn = newLight && params.get('toon') !== '0' && installStylized(THREE.ShaderChunk);
// (the height fog: render/fog.js; ?fog=0 keeps the old flat fog)
const heightFogOn = newLight && params.get('fog') !== '0' && installHeightFog(THREE.ShaderChunk, THREE.ShaderLib);
const sky = buildSky(scene, { probe: newLight, heightFog: heightFogOn });
// (explosions and sparks light what is around them through four shared slots, not PointLights, so nothing recompiles
// mid-run: render/flashLights.js; ?flash=0 leaves them out)
const flashLights = params.get('flash') !== '0' && installFlashLights(THREE.ShaderChunk, THREE.ShaderLib) ? new FlashLights() : null;
// (the sky as a small reflection map, for car paint and glass: render/envMap.js; made again when the sky changes)
const skyEnv = new SkyEnv(renderer, sky.sky);
// The shadows: one box of them that follows the tyre. On a phone that can take it, the box is 46 m across and everything
// in it throws a shadow (trees, animals, junk, sheds); on a slow one (?lowres) it is the old 12 m box and only the tyre does.
// Either way the box moves a whole texel at a time (aimShadow), so the edges do not crawl as the tyre rolls, and the
// depth range is kept short: the old 700 m range made the bias worth a metre, which ate most of the tyre's own shadow.
const SHADOW = { size: 2048, half: 23, world: true, dist: 120, tex: 46 / 2048 };
sky.sun.castShadow = SAFE.shadows;
sky.sun.shadow.bias = -0.00035;                // (6 cm of the 180 m)
sky.sun.shadow.normalBias = 0.035;
sky.sun.shadow.radius = 2.2;                   // a soft edge, a couple of texels wide
function sizeShadows() {
  const world = gfx === 0, sh = sky.sun.shadow;
  Object.assign(SHADOW, world ? { size: 2048, half: 23, world } : { size: lowSpec ? 512 : 1024, half: 7, world });
  SHADOW.tex = (2 * SHADOW.half) / SHADOW.size;
  sh.mapSize.set(SHADOW.size, SHADOW.size);
  Object.assign(sh.camera, { left: -SHADOW.half, right: SHADOW.half, top: SHADOW.half, bottom: -SHADOW.half, near: 30, far: 210 });
  sh.camera.updateProjectionMatrix();
  if (sh.map) { sh.map.dispose(); sh.map = null; }
}
sizeShadows();
const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _st = new THREE.Vector3();
/** Point the shadow box at t, snapped to the shadow map's own grid. */
function aimShadow(t) {
  const d = sky.sunDir;
  _sx.set(0, 1, 0).cross(d).normalize();       // the shadow camera's right, and its up
  _sy.copy(d).cross(_sx);
  const a = Math.round(t.dot(_sx) / SHADOW.tex) * SHADOW.tex, b = Math.round(t.dot(_sy) / SHADOW.tex) * SHADOW.tex;
  _st.set(0, 0, 0).addScaledVector(_sx, a).addScaledVector(_sy, b).addScaledVector(d, t.dot(d));
  sky.sun.position.copy(_st).addScaledVector(d, SHADOW.dist);
  sky.sun.target.position.copy(_st);
}
// A soft dark patch on the ground under each tyre. Close up it sits inside the real shadow and reads as the contact;
// from the hilltop, with the tyre 300 m off and its shadow a pixel wide, it is what shows where the tyre is and how high.
const blobTex = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d'), g = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.45, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  cx.fillStyle = g; cx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
const _bn = { x: 0, y: 1, z: 0 }, _bv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function makeBlob() {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.renderOrder = 1; m.visible = false; m.name = 'tyreBlob';
  scene.add(m);
  return m;
}
const wheelBlob = makeBlob(), ghostBlob = makeBlob();
// the animals' and the road traffic's contact patches (render/contactShade.js); ?bake=0 keeps the old look (none)
const contact = new ContactShade(scene, blobTex, 256);
const CONTACT_FAR2 = 320 * 320;
const _cn = { x: 0, y: 1, z: 0 };
function contactPatch(x, y, z, hl, hw, yaw, air, live) {
  // (the live shadow map draws the movers inside its box at the top level: no patch there)
  if (live && Math.abs(x - shadowTarget.x) < SHADOW.half * 0.92 && Math.abs(z - shadowTarget.z) < SHADOW.half * 0.92) return;
  const dx = x - camera.position.x, dz = z - camera.position.z;
  if (dx * dx + dz * dz > CONTACT_FAR2) return;
  // (on the ground as it is drawn there, which far off is a coarser mesh than the physics' heights)
  const rh = terrain.renderHeightAt ? terrain.renderHeightAt(x, z) : y;
  if (Number.isFinite(rh) && rh > y) { air -= rh - y; y = rh; }
  terrain.normalAt(x, z, _cn, 0.8);
  contact.add(x, y + 0.05, z, _cn.x, _cn.y, _cn.z, hl, hw, yaw, air);
}
function contactFrame() {
  contact.begin();
  if (bakeOn && terrain && props && !night) {
    const live = gfx === 0;
    const A = props.animals;
    if (A) for (const a of A.list) {
      if (a.dead || !a.mesh || A._away(a) || a.S.fly) continue;
      const g = terrain.heightAt(a.x, a.z);
      if (!(g > terrain.waterLevel - 0.05)) continue;
      contactPatch(a.x, g, a.z, a.S.r * 1.5, a.S.r * 1.05, a.yaw, a.cy - a.S.standH - g, live);
    }
    const T = props.traffic;
    if (T) for (const v of T.list) {
      if (v.S.boat || !v.mesh || !v.mesh.visible) continue;
      const g = terrain.heightAt(v.x, v.z);
      contactPatch(v.x, g, v.z, v.S.hx * 1.15, v.S.hz * 1.25, v.mesh.rotation.y, v.y - g - (v.S.y || 0), live);
    }
  }
  contact.end();
}
/** Put a blob under a tyre at p (null = no tyre), radius R. */
function placeBlob(b, p, R) {
  if (!p || !terrain) { b.visible = false; return; }
  let g = terrain.heightAt(p.x, p.z);
  const rh = terrain.renderHeightAt ? terrain.renderHeightAt(p.x, p.z) : g;
  if (Number.isFinite(rh) && rh > g && rh - g < 0.5) g = rh;
  const h = p.y - R - g;                               // clear air under the tyre
  if (!(h < 30) || h < -1.2 || g < terrain.waterLevel - 0.05) { b.visible = false; return; }
  const air = Math.max(0, h);
  terrain.normalAt(p.x, p.z, _bn, 0.8);
  b.visible = true;
  b.position.set(p.x, g + 0.025, p.z);
  b.quaternion.setFromUnitVectors(UP, _bv.set(_bn.x, _bn.y, _bn.z).normalize());
  const k = R * (1.3 + air * 0.16);
  b.scale.set(k, 1, k);
  b.material.opacity = (night ? 0.35 : 0.62) / (1 + air * 0.5);
}

/** What throws a shadow, and what one can fall on (called once the world is built, and when the detail level changes). */
function setupShadows() {
  if (!props) return;
  const world = SHADOW.world;
  for (const g of props.mesh.children) {
    const on = LIVE_CAST.has(g.name);
    g.traverse((o) => {
      if (!o.isMesh) return;
      // (see-through things, and things drawn flat on the ground, neither throw a shadow nor take one)
      const m = o.material, flat = !m || m.transparent || m.depthWrite === false || !m.isMeshLambertMaterial && !m.isMeshStandardMaterial && !m.isMeshPhongMaterial;
      o.castShadow = world && on && !flat && o.userData.shadow !== false;
      o.receiveShadow = world && !flat;
    });
  }
  if (rampSet) rampSet.setCastShadow(world);
}

function resize() {
  if (settings) applySetting('textSize');
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

// ---------- world ----------
let terrain, props, particles, rig, grass, tracks, targets, mayhem, cutouts;
let settings = null;
let reducedMotion = false;      // the phone asks for less motion (the result card's bursts, and the shake's default)
// (reading localStorage can itself throw in a locked-down WebView: the settings code expects that)
const safeStore = { getItem(k) { return localStorage.getItem(k); }, setItem(k, v) { localStorage.setItem(k, v); }, removeItem(k) { localStorage.removeItem(k); } };
let haptics = null;
let audioFocus = true;          // false while another Android app has the sound (window.tyreAudioFocus)
// a run stopped in its tracks (the pause sheet, Back, or the app going to the background); single-player only
const pauser = new PauseControl({
  allowed: () => canPause({ state, twoPlayer: mpOn() }),
  onPause: () => { sfx.silence(); if (shell) openGear('pause'); },
  onResume: () => { if (shell) closeGear(); },
});
/** The run is gone (restart, quit, finished): no longer paused, sheet away. */
function unpause() { const was = pauser.paused; pauser.clear(); if (was && shell) closeGear(); }
const timeFx = new TimeFx();     // hit-stop and slow motion (game/timeFx.js): they scale the time the physics is handed
let bigAirSlow = false;          // (one slow motion for big air a throw)
let speedLines = null;           // streaks at the screen's edges when my tyre is really going (ui/speedLines.js)
const SFX_FULL = 0.9;           // the sound effects' volume at "Full" (the sound engine's own default)
/** Put one setting in force everywhere it acts (from storage at start, or when it changes). */
/** The recorded music beds and the announcer's lines, as the asset manifest lists them (its own paths if it is missing). */
function musicBeds() {
  const m = (getManifest() || {}).audio || {}, mu = m.music || {};
  // (1.33: NZ's chase is the cruise and overdrive pair, crossfaded; the run-finish stinger for a medal or a best)
  return { menu: assetUrl(mu.garage_menu || 'assets/audio/music_garage_menu.mp3'), roll: assetUrl(mu.nz_cruise || 'assets/audio/music_nz_cruise.mp3'),
    rollOd: assetUrl(mu.nz_overdrive || 'assets/audio/music_nz_overdrive.mp3'), finish: assetUrl(mu.run_finish || 'assets/audio/stinger_run_finish.mp3'),
    // (1.34: Japan's and Nepal's pairs, fetched only when the game goes there)
    rollJp: assetUrl(mu.japan_cruise || 'assets/audio/music_japan_cruise.mp3'), rollJpOd: assetUrl(mu.japan_overdrive || 'assets/audio/music_japan_overdrive.mp3'),
    rollNp: assetUrl(mu.nepal_cruise || 'assets/audio/music_nepal_cruise.mp3'), rollNpOd: assetUrl(mu.nepal_overdrive || 'assets/audio/music_nepal_overdrive.mp3') };
}
function voiceLines() {
  const k = ((getManifest() || {}).audio || {}).kiwi_callouts || {}, out = {};
  for (const id of ['callout_sent_it', 'callout_choice_roll', 'callout_through_the_fence', 'callout_massive_air', 'callout_munted_letterbox', 'callout_watch_the_sheep', 'callout_gold_medal', 'callout_absolute_ripper']) {
    out[id] = assetUrl((k[id] && k[id].path) || `assets/audio/${id}.mp3`);
  }
  return out;
}
function applySetting(name) {
  const v = settings[name];
  if (name === 'shake') rig.shakeScale = v;
  else if (name === 'music') music.setVolume(v);
  else if (name === 'voice') voice.setOn(v > 0);
  else if (name === 'effects') sfx.setVolume(SFX_FULL * v);
  else if (name === 'ambience') sfx.setAmbience(v);
  else if (name === 'flashes') mayhem.flashSetting = v;
  else if (name === 'vibration') haptics.strength = v;
  else if (name === 'motion') {
    rig.motionScale = v >= 0.5 ? 1 : 0;      // (the camera's dip and kick; hit-stop reads it each frame)
    document.documentElement.classList.toggle('tr-calm', v < 0.5);       // (the page's own movement: the combo punch and the like)
  }
  else if (name === 'textSize') {
    // (the whole interface, buttons and all, drawn bigger: the 3D picture is not, so it is a smaller screen's worth of UI)
    // (capped at what this screen can hold; resize() asks again when the phone turns)
    const ui = document.getElementById('ui'), z = textZoom(v, innerWidth, innerHeight);
    if (ui) ui.style.zoom = z > 1.01 ? z.toFixed(3) : '';
  }
}
/** The player changed a setting: store it, put it in force, and let them see, hear or feel what they chose (rule 15). */
function changeSetting(name, value) {
  const v = setSetting(safeStore, settings, name, Number(value));
  if (v === undefined) return undefined;
  applySetting(name);
  if (name === 'shake') { rig.addTrauma(0.6); sfx.thud(0.5); }
  else if (name === 'music') sfx.ding();        // (heard at once, whichever way it went: the tune itself can take a moment)
  else if (name === 'flashes') { mayhem.flash(0.5); sfx.ui('pop'); }      // (a sample of what was chosen; none if off)
  else if (name === 'vibration') { haptics.play('ui', 1); sfx.ui('pop'); }
  else sfx.ui('pop');
  if (shell && shell.gearMode) shell.refreshGear(gearModel());
  return v;
}
function setShake(v) { return changeSetting('shake', v); }
// ---------- music ----------
let music = null;
let games = null;                 // Google Play Games (game/gameServices.js): does nothing unless the app has it
let voice = null;                 // the announcer's callouts (audio/voice.js), under the "Voice callouts" setting
let sheepLook = 0;                // (a sheep near the tyre is looked for four times a second)
const musicSig = { scene: 'off', speed: 0, air: false, fire: false, water: false, combo: 0, area: 'awhitu' };   // what the music is told every frame
let wallHitAt = -1e9;             // (the run clock at the last hard hit on a wall or a building: a dead stop after it is a dud)
function setMusic(v) { return changeSetting('music', v); }
const musicFacts = { state: 'boot', turns: false, watch: null, away: false, theirsThrown: false };   // (one object, filled in again each time)
/** Which music the moment calls for: the rules are in audio/musicScene.js, this gathers the facts. */
function musicScene() {
  const f = musicFacts;
  f.state = state; f.turns = mpTurns; f.watch = watch;
  // (taking turns: their tyre is "away" when the picture shows it leave, which is a moment after the news of the throw)
  f.away = ghost.has && !ghost.whooshDue;
  // (both at once: their tyre has left their hand, as the picture shows it; it counts until the results are in)
  f.theirsThrown = ghost.has && ghost.thrown;
  return sceneFor(f);
}
/** Things on the hill the music answers to, whoever's tyre did them (a watcher's music reacts as the thrower's does). */
function musicFor(type, data) {
  const kind = musicBump(type, data);
  if (kind) music.bump(kind);
}
const tyreState = { x: 0, y: 0, z: 0, r: 0.4, vx: 0, vz: 0, speed: 0, onFire: false };   // what the hill knows about the tyre (props.tyre)
let state = 'boot';
let hud, sfx, lobby, chat;

// ---------- the places (world/areas.js) ----------
// One hill at a time. Picking a spot in another area swaps the whole world in place (the page, the settings, the sound and
// a two-player game all carry on): the old hill is taken out of the scene and freed, and the new one built where it was.
let areaId = 'awhitu', worldBusy = false;
/** Which area to open on: ?area= for checks, else the area of ?site= or of the spot the player last picked. */
function startArea() {
  if (params.has('area')) return areaById(params.get('area')).id;
  if (params.has('site') && areaOfSite(params.get('site'))) return areaOfSite(params.get('site'));
  try {
    const o = JSON.parse(localStorage.getItem('tyreroll.selection.v1'));
    if (o && typeof o.siteId === 'string' && areaOfSite(o.siteId)) return areaOfSite(o.siteId);
  } catch (e) {}
  return 'awhitu';
}

/** Build the hill and everything on it for area id; say(text) tells the player what it is doing. */
const bootMarks = [];          // (when each boot step began, ms since the page started: __tyre.bootMarks)
let failNextBuild = false;
let firstLookDue = true;        // (cold boot only: the bare hill is drawn as soon as it exists, M0)
/**
 * The first frame, as soon as the ground and sky exist (Clean-Slate M0): the camera behind the first launch pad, one
 * picture drawn, the loading card shrunk to a small chip, and the watchdog told the game is alive. The props, grass
 * and shadows then arrive over the next frames.
 */
function firstLook() {
  firstLookDue = false;
  try {
    const s = terrain.launchSites[0], p = s.position, h = s.heading || 0;
    const fx = -Math.sin(h), fz = -Math.cos(h);
    camera.position.set(p.x - fx * 3.4, p.y + 1.55 + 0.4, p.z - fz * 3.4);
    camera.lookAt(p.x + fx * 40, Math.min(p.y, terrain.heightAt(p.x + fx * 40, p.z + fz * 40)) + 1.5, p.z + fz * 40);
    resize();
    if (!noDraw) renderer.render(scene, camera);
  } catch (e) { console.warn('first look:', e); return; }
  const el = document.getElementById('boot');
  if (el) el.classList.add('mini');
  if (!window.__tyrerollBooted) { window.__tyrerollBooted = true; perf.bootMs = Math.round(performance.now()); perf.firstLook = true; }
}          // (a test hook: __tyre.failNextBuild() makes the next hill throw while it is built)
async function buildWorld(id, say) {
  const _say = say; say = (t) => { bootMarks.push([t, Math.round(performance.now())]); _say(t); };
  say('Shaping the hills\u2026');
  // (the glTF models load while the hill is made; waited for before the props. If they come after the wait, the shed's
  // wheel is built again; the world's props already built stay as they are until the next hill)
  if (MODELS_ON) preloadModels().then(() => { if (state === 'shed') shedShow(false); });
  if (failNextBuild) { failNextBuild = false; throw new Error('test: the hill failed to build'); }
  await nextFrame();
  // the exact-detail patch carries the close-up ground, so the far land can be coarser (keeps the scene near 250k triangles)
  terrain = new Terrain(undefined, { triangleBudget: Math.round((lowSpec ? 70000 : 88000) * (areaById(id).meshScale || 1)), area: id });
  areaId = terrain.area.id;
  say(terrain.area.kit === 'nz' ? 'Strainin\' the fences\u2026' : 'Putting things on the hill\u2026');
  await nextFrame();
  // (the props come before the land is drawn: they grade level benches into it under the buildings and parked
  // vehicles (terrain.gradePad), and the drawn ground must show those. They draw the glTF models that have arrived by
  // now; whatever has not is built in code)
  if (MODELS_ON) modelsUsed = await modelsReady();
  props = new Props(terrain);
  props.eye = camera.position;          // (traffic picks its near, middle or far models by the distance from it)
  // (the light from below is the colour of the place's ground: render/stylizedShader.js BOUNCE)
  sky.setLook(toonOn ? { ...(terrain.look && terrain.look.sky), hemiGround: bounceFor(areaId) } : terrain.look && terrain.look.sky);
  skyEnv.refresh();
  // (the area's painted sky arrives a moment later: the reflections are made again once it is on the dome)
  sky.setPicture(biomeFor(areaId)).then((on) => { if (on) skyEnv.refresh(); }).catch((e) => console.error(e));
  scene.add(terrain.mesh);
  terrain.mesh.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  terrain.setSunDirection(sky.sunDir);
  sky.setFogGround(terrain);
  if (firstLookDue) firstLook();
  scene.add(props.mesh);
  setupShadows();
  say('Growing the grass\u2026');
  await nextFrame();
  grass = SAFE.grass ? new Grass(terrain, lowSpec ? { density: 0.55 } : {}) : noGrass();
  scene.add(grass.mesh);
  cutouts = buildScenery(terrain, areaId);       // (the area's plants and roadside things, in 3D: render/scenery3d.js)
  scene.add(cutouts);
  tracks = new Tracks(terrain);
  scene.add(tracks.mesh);
  targets = new Targets(terrain);
  scene.add(targets.mesh);
  say('Casting the shadows\u2026');
  await nextFrame();
  bakeWorld();
}

/** Safe mode's grass: nothing drawn, every call a grass field takes is answered. */
function noGrass() {
  const mesh = new THREE.Group(); mesh.name = 'noGrass';
  return { mesh, none: true, rebuild() {}, stamp() {}, update() {}, clearTrail() {}, dispose() {} };
}

// ---------- baked shadows (render/bakedShadow.js, docs/ART-BIBLE.md) ----------
// The hills', trees', buildings' and fences' shadows over the whole map, worked out on the GPU when a hill is built.
// The live shadow map then only has to draw what moves (and, at the top detail level, everything near the tyre, crisp).
// A tile is baked again where something broke (after the run, or a tile now and then mid-run when the live box is not
// drawing the standing things) and where the ramps change. ?bake=0: the old shadows, to compare.
const bakeOn = params.get('bake') !== '0' && SAFE.shadows;
let baked = null, bakeWait = 0, rampMarks = [];
function bakeCasters() {
  if (!baked || !props) return;
  baked.setCasters([...props.mesh.children.filter((g) => BAKE_CAST.has(g.name)), rampSet && rampSet.mesh]);
}
function bakeWorld() {
  if (!bakeOn || !terrain || !props) return;
  try {
    if (!baked) baked = new BakedShadow(renderer, lowSpec ? { objSize: 2048, depthSize: 1024 } : {});
    bakeCasters();
    baked.bakeHills(terrain, sky.sunDir);
    baked.dirty.clear(); baked.touched.clear();
    baked.bakeObjects(scene, terrain, sky.sunDir);
    baked.uniforms.uBakeOn.value.y = gfx === 0 ? 1 : 0;
    props.setShadeOff(true);
    receiveHillShadows(props.mesh);
    props.onReset = () => { if (baked) baked.afterReset(); };
  } catch (e) {
    console.error('baked shadows:', e);
    if (baked) baked.off();
    if (props) props.setShadeOff(false);
  }
}
/**
 * Android drops the WebGL context when the app goes to the background. three.js restores it, but what was drawn into
 * a texture on the GPU comes back empty: the baked shadows (empty reads as all in shade: a dark hill) and the sky's
 * reflection map. Draw them again, as the world now stands (what broke stays broken; the hill's reset still puts the
 * tiles baked since back).
 */
let restoreBakes = false;
// The context can go at any moment (Android, a driver reset). preventDefault lets the browser give it back; until it
// does, the frame loop keeps running (the UI stays alive) and only skips drawing.
let contextLost = false;
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); contextLost = true; console.warn('WebGL context lost: waiting for it to come back'); }, false);
renderer.domElement.addEventListener('webglcontextrestored', () => { contextLost = false; restoreBakes = true; });
function afterContextRestored() {
  restoreBakes = false;
  try { skyEnv.restore(); } catch (e) { console.error('reflections after the context came back:', e); }
  if (!baked || !terrain || !props) return;
  try {
    baked._cleared = false;
    baked.bakeHills(terrain, sky.sunDir);
    baked.bakeObjects(scene, terrain, sky.sunDir);
  } catch (e) {
    console.error('baked shadows after the context came back:', e);
    baked.off();
    props.setShadeOff(false);
  }
}
/** Bake what is waiting: a little at a time. */
function bakeTick(dt) {
  if (!baked || !baked.pending || !terrain || worldBusy) return;
  bakeWait -= dt;
  if (bakeWait > 0) return;
  // mid-run with the live box drawing the standing things (top detail level), the near ones are right already: wait
  if (state === 'run' && gfx === 0) return;
  baked.step(scene, terrain, sky.sunDir, state === 'run' ? 1 : 4);
  bakeWait = state === 'run' ? 0.6 : 0;
}
/** The ramps moved: the ground under the old ones and the new ones is baked again. */
function bakeRamps(defs) {
  if (!baked) return;
  for (const [x, z] of rampMarks) baked.markAt(x, z);
  rampMarks = defs.map((d) => [d.x, d.z]).filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z));
  for (const [x, z] of rampMarks) baked.markAt(x, z);
  bakeCasters();
}

/** Free a mesh tree's geometry, materials and their textures (shared ones are simply uploaded again when next drawn). */

/**
 * Swap to another area, in place. Resolves true once the new hill is up (false: already there).
 * Everything that held the old hill is pointed at the new one. A swap asked for while one is under way waits for it and
 * then goes (two players: the round must start on this phone too), and a hill that fails to build puts the one before
 * back, so the screen never freezes on no hill at all (review 12).
 */
let swapping = null;
async function loadArea(id) {
  id = areaById(id).id;
  while (swapping) { try { await swapping; } catch (_) { /* (that one's own caller hears of it) */ } }
  if (id === areaId || !terrain) return false;
  swapping = swapArea(id);
  try { return await swapping; } finally { swapping = null; }
}

async function swapArea(id) {
  worldBusy = true;
  const el = document.getElementById('boot');
  el.style.transition = 'none'; el.classList.add('swap'); el.classList.remove('gone', 'mini');
  void el.offsetWidth;
  el.style.transition = '';
  const before = areaId;
  try {
    cleanupRun();
    setNight(false);
    if (mayhem) mayhem.end();
    if (aimPath) aimPath.hide();
    if (rampSet) { scene.remove(rampSet.mesh); rampSet.dispose(); rampSet = null; }
    rampKey = ''; stands.length = 0; previewSite = null;
    dropWorld();
    try {
      await buildWorld(id, (t) => { bootText.textContent = t; });
    } catch (e) {
      // that place would not build: back to the one before, and say so
      console.warn('area ' + id + ' failed to build:', e);
      dropWorld();
      await buildWorld(before, (t) => { bootText.textContent = t; });
      pointAtWorld();
      if (hud) hud.toast('That place would not load. Still at ' + areaById(before).name + '.', 2600);
      sfx.ui('pop');
      return false;
    }
    pointAtWorld();
  } finally {
    worldBusy = false;
    el.classList.add('gone'); el.classList.remove('swap');
  }
  return true;
}

/** Take the hill out of the scene and free it (whatever of it was built). */
function dropWorld() {
  if (baked) { baked.off(); baked.dirty.clear(); baked.touched.clear(); }
  rampMarks = []; areaRampKey = '';
  clearAreaRamps();                 // (the place's kept ramps hold its terrain and their tiles: let them go; review 2, 1.29)
  for (const o of [terrain && terrain.mesh, props && props.mesh, grass && grass.mesh, cutouts, tracks && tracks.mesh, targets && targets.mesh]) if (o) { scene.remove(o); disposeTree(o); }
  if (grass) grass.dispose();
  terrain = props = grass = tracks = targets = cutouts = null;
}

/** Everything that holds the hill, pointed at the one just built. */
function pointAtWorld() {
  rig.terrain = terrain;
  if (aimPath) aimPath.terrain = terrain;
  if (ribbon) ribbon.terrain = terrain;
  if (mayhem) mayhem.setWorld(terrain, props);
  snapAmbience();
}

async function boot() {
  await buildWorld(startArea(), (t) => { bootText.textContent = t; });
  particles = new Particles(scene);
  rig = new CameraRig(camera, terrain);
  rig.ceilingAt = ceilingAt;             // (1.34: the ready view ducks under a tunnel's roof)
  // The player's settings. A phone that asks for reduced motion starts with the shake off; ?shake=0..1 is for checks
  // (it is not stored).
  try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  if (params.has('calm')) reducedMotion = params.get('calm') !== '0';      // (for checks: ?calm=1 as if the phone asked)
  settings = loadSettings(safeStore, { reducedMotion });
  // (?shake=0..1, ?music=, ?effects=, ?flashes=, ?vibration=, ?motion=: for checks, not stored)
  for (const k of Object.keys(FIELDS)) if (params.has(k)) { const v = settingFromText(k, params.get(k)); if (v !== undefined) settings[k] = v; }
  rig.shakeScale = settings.shake;
  sfx = new Sfx();
  music = new Music(sfx, { volume: settings.music, beds: musicBeds() });
  voice = new Voice(sfx, { on: settings.voice > 0, lines: voiceLines(), music });
  haptics = new Haptics({ backend: nativeHaptics(window) });
  // Google Play Games, where the Android app has it set up (a no-op everywhere else): js/game/gameServices.js
  games = new GameServices(window, safeStore, { restored: () => { try { location.reload(); } catch (_) {} }, canRestore: () => !PLAY_STATES.has(state) && !mpOn() });
  window.tyreGamesEvent = (type, data) => games.onEvent(type, data);
  games.start();
  bootMarks.push(['ui', Math.round(performance.now())]);
  setupUi();
  bootMarks.push(['ui done', Math.round(performance.now())]);
  // fire, explosions, blood: everything the hill does back (the score for it goes through the same ticker)
  aimPath = new PathPredictor(scene, terrain);
  // (Clean-Slate M3: the path is drawn as 3D chevrons, render/chevronRibbon.js; the predictor's flat band and arrow
  // head are no longer drawn, but it keeps working them out, and its end marker stays)
  aimPath.band.material.visible = false; aimPath.head.material.visible = false;
  ribbon = new ChevronRibbon(scene, terrain);
  spotMarker = new TargetMarker(scene);
  mayhem = new Mayhem({ scene, terrain, props, particles, sfx, hud, rig, lights: flashLights,
    score: (aw, id) => { if (scoring && !puppetOn) award(scoring.onPropEvent('mayhem', { award: aw, id })); } });
  mayhem.haptics = haptics; mayhem.timeFx = timeFx;
  // (the particle shader is compiled now, behind the loading screen, not on the first bang: hidden meshes are skipped by
  // compile(), so they are shown for the call)
  // (and the close car's paint, glass and lamps: a car only takes them on when it comes near)
  const warmCar = new THREE.Mesh(nearCarGeo(0xffffff), carMaterials());
  warmCar.position.set(camera.position.x, camera.position.y - 1e4, camera.position.z);
  scene.add(warmCar);
  for (const m of [particles.mesh, mayhem.puffs.mesh]) m.visible = true;
  bootMarks.push(['compile', Math.round(performance.now())]);
  try { renderer.compile(scene, camera); } finally {
    for (const m of [particles.mesh, mayhem.puffs.mesh]) m.visible = m.geometry.instanceCount > 0;
    scene.remove(warmCar); warmCar.geometry.dispose();
  }
  { const sl = document.createElement('div'); sl.className = 'tr-speedlines'; sl.setAttribute('aria-hidden', 'true'); document.body.appendChild(sl); speedLines = new SpeedLines(sl); }
  for (const k of Object.keys(FIELDS)) applySetting(k);
  resize();
  window.addEventListener('resize', resize);
  goShortcut();            // (after everything a throw needs exists: it used to run inside setupUi and ?go=run threw)
  document.getElementById('boot').classList.add('gone');
  last = performance.now();
  requestAnimationFrame(frame);
}

// ---------- game state ----------
let selection = null;        // { tyreId, sizeIndex, rimId, siteId }
let spec = null, body = null, wheel = null, site = null, scoring = null;
let aimYaw = 0, runTime = 0, endTimer = -1, lastGroundId = '', finished = false;
const runEnd = new RunEnd();     // calls a run over that is still trundling along, out of puff (1.25: shorter runs)
let edgeToldThisRun = false;   // (the edge wall said so once this run)
// credits, and the looks bought with them (the Shop tab); the look of this throw's tyre, and its trail
const wallet = new Wallet();
let paid = false, myLook = lookItems(null), trailN = 0;
const trailAcc = { mine: 0, ghost: 0 };
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), qUpright = new THREE.Quaternion();
const qAxleX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
const yAxis = new THREE.Vector3(0, 1, 0);
const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
let ribbon = null;              // the 3D chevrons along it (render/chevronRibbon.js)
let aimPath = null;            // the band on the ground that shows where the tyre is likely to go
// Aim at a spot (1.23): the marker the player put on the hill, the solver working out the aim for it (a generator run a
// little each frame) and its answer { aimYaw, power, miss, reached }; spotKey is the grip it was worked out for
let spotMarker = null, spot = null, spotJob = null, spotAnswer = null, spotKey = '', spotToldFar = false;
let spotLaunch = null;       // a throw sent before the answer was ready: it goes the moment the answer comes
let spotSwipe = null;        // a swipe's strength, once it is let go: the aim is worked out again for it if it differs (1.24)
let spotPending = 0;         // when the grip last changed (a slider dragged): worked out again once it settles
// the best bit, again (game/replay.js): my run's poses on tape, and the clip of its best moment the result card can play
const tape = new Tape();
const bestBit = { on: false, m: null, t: 0, fired: false, calm: false, cam: { hit: { x: 0, y: 0, z: 0 }, sx: 0, sz: 0, hitT: 0 },
  pos: { x: 0, y: 0, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, want: { x: 0, y: 0, z: 0 }, eye: new THREE.Vector3(), look: new THREE.Vector3() };
// throwing: the pose the UI is asking for, where the finger has dragged the held tyre, and the pop-free hand-off at release
let lastThrow = { style: 'roll', snap: false, wobble: false };     // (what the last throw was, for the missions)
let throwParams = { power: 0.7, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0.8, style: 'roll' };
let limits = null;
const basePos = new THREE.Vector3(), heldOff = new THREE.Vector3(), heldTarget = new THREE.Vector3(), releaseOff = new THREE.Vector3();
const camDir = new THREE.Vector3(), rayDir = new THREE.Vector3(), xAxis = new THREE.Vector3(1, 0, 0);
const deform = { active: false, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, bulge: 1, oval: 0, ovalAxis: null };
const tSample = { h: 0, nx: 0, ny: 1, nz: 0, ground: null };
const focus = new THREE.Vector3();
const tyreInfo = { position: null, radius: 0.3, width: 0.2, speed: 0, onGround: false };
let wasOnGround = false;

// ---------- ramps ----------
// Every throw starts on top of a launch ramp that swivels with the aim (so even a tyre too heavy to lift gets going).
// Every launch spot also has a second version with a giant ski jump and kickers (the "Ramps" switch on the spot picker).
// In the ramp set the launch ramps come first: mine, then the other player's in a two-player game.
let rampSet = null, rampKey = '', lastRampIndex = -1, grassStale = 0;
const stands = [];             // [{ site, aim, level }] for each launch ramp in the set
// how steep I like my launch ramp (RAMP_LEVELS, chosen in Settings and kept); ?ramp=0..4 or a level's id sets it
const RAMP_KEY = 'tyreroll.rampLevel';
let rampChoice = rampLevel(params.has('ramp') ? params.get('ramp') : (() => { try { return safeStore.getItem(RAMP_KEY); } catch (_) { return null; } })());
let runRampLevel = RAMP_NORMAL;     // the steepness this throw left from (medals and records go by it)
/** The steepness of my launch ramp this round: the daily challenge is the same for everyone, on the normal ramp. */
const myRampLevel = () => (daily ? RAMP_NORMAL : rampChoice);

/**
 * Build the ramps for a launch spot: the launch ramp(s), plus the stage's own ramps when they are switched on.
 * who = where each launch ramp stands, [{ site, aim }] (default: one, at the spot itself, pointing straight down the hill).
 * Cheap to call again with the same arguments.
 */
let areaRampKey = '';
function setRamps(siteId, on, who) {
  const base = siteById(siteId);
  who = who || [{ site: base, aim: 0, level: myRampLevel() }];      // (a preview shows the ramp as it will be thrown from)
  const stage = (on || base.alwaysRamps) && RAMP_DATA[siteId] ? RAMP_DATA[siteId] : [];
  const key = `${siteId}/${stage.length}/` + who.map((w) => `${w.site.position.x.toFixed(2)},${w.site.position.z.toFixed(2)}`).join('/');
  if (key === rampKey) { who.forEach((w, i) => { if (stands[i]) stands[i].site = w.site; swivelRamp(i, w.aim, w.level); }); return; }
  rampKey = key;
  if (rampSet) { scene.remove(rampSet.mesh); rampSet.dispose(); rampSet = null; }
  stands.length = 0;
  for (const w of who) stands.push({ site: w.site, aim: w.aim || 0, level: rampLevel(w.level) });
  // (the place's own jumps, built into its hill, last: areaRampDefs leaves out any where a stage ramp stands)
  const own = areaRampDefs(terrain, stage);
  const rampDefs = [...stands.map((w) => launchRampDef(w.site, w.aim, w.site.launch, w.level)), ...stage, ...own];
  rampSet = new RampSet(terrain, rampDefs);
  rampSet.setCastShadow(SHADOW.world);
  scene.add(rampSet.mesh);
  // (the place's own ramps are baked once, when the place changes; only the launch and stage ramps move between spots)
  if (rampSet.areaKey !== areaRampKey && baked) { for (const d of own) baked.markAt(d.x, d.z); areaRampKey = rampSet.areaKey; }
  bakeRamps(rampDefs.filter((d) => !d.area));
  terrain.setRamps(rampSet);
  props.keepOff(own.length ? [...stage, ...own] : stage);   // whatever stood where a ramp now stands is put away
  // the grass and tracks were planted on the old surface
  grass.rebuild(focus);
  grassStale = 0;
  tracks.clear();
}

/**
 * Turn launch ramp i (0 = mine) to a new aim, and (level given) make it steeper or shallower.
 * Returns true when its height changed: whoever stands on it must be put back on its platform (standOnRamp).
 */
function swivelRamp(i, aim, level) {
  const w = stands[i];
  if (!w || !rampSet) return false;
  level = level === undefined ? w.level : rampLevel(level);
  if (Math.abs(w.aim - aim) < 1e-4 && level === w.level) return false;
  const lift = level !== w.level;
  w.aim = aim; w.level = level;
  rampSet.update(i, launchRampDef(w.site, aim, w.site.launch, level));
  grassStale = 0.25;           // replant the grass around it once it has stopped turning
  return lift;
}

/** The thrower stands on the platform of the launch ramp, however high it is now. */
/** The other phone made a launch ramp higher or lower: heard from where it stands (rule 15: nothing changes silently). */
function rampHeard(st) {
  const p = st && st.site && st.site.position;
  if (p) sfx.at(p.x, p.y, p.z);
  try { sfx.ui('pop'); sfx.thud(0.3); } finally { sfx.here(); }
}

function standOnRamp() {
  if (site) site.position.y = terrain.heightAt(site.position.x, site.position.z);
}

/** Settings rows for how you aim and the launch ramp (stored apart from the settings record: see chooseAim, chooseRamp). */
/** Settings: the launch ramp's steepness. Heard at once (a clunk if the ramp is up and moves, a pop if not). */
function chooseRamp(v) {
  const was = state === 'aim' && !mpThrow && site && stands[0] ? stands[0].level : null;
  const lv = setRampLevel(v);
  if (was === null || (stands[0] && stands[0].level === was)) sfx.ui('pop');
  return lv;
}
/** Make my launch ramp steeper or shallower (Settings, __tyre.setRampLevel). Returns the level it is at. */
function setRampLevel(v, save = true) {
  const lv = rampLevel(v);
  if (daily) {             // (the daily is on the normal ramp for everyone; the choice is kept for afterwards)
    rampChoice = lv;
    if (save) { try { safeStore.setItem(RAMP_KEY, String(lv)); } catch (_) {} }
    return RAMP_NORMAL;
  }
  const was = rampChoice;
  rampChoice = lv;
  if (save) { try { safeStore.setItem(RAMP_KEY, String(lv)); } catch (_) {} }
  if (state === 'aim' && !mpThrow && site && swivelRamp(0, aimYaw, lv)) {
    standOnRamp();
    rig.turnAim(site, site.heading + aimYaw, spec.outerRadius, limits.releaseHeight, sideBySide() ? 4 : 0);
    placeAimWheel();
    // seen and heard at once: the ramp rises or sinks under the tyre, with a clunk up or down
    sfx.ui('pop'); sfx.thud(lv > was ? 0.45 : 0.25);
    haptics.play('ui', 0.6);
    if (mpOn()) { mpSendAcc = 1e9; mpStream(0); }      // (the other phone's copy of my ramp changes with it)
    if (spot) solveSpot();   // (the spot's answer was for the old steepness)
  }
  return lv;
}

// ---------- two players ----------
// Each phone simulates its own tyre and streams it to the other, which draws it as a ghost. Nothing the other
// tyre does affects yours (no tyre-to-tyre collisions; your fences and sheep only react to your tyre).
let mp = null;                 // Session while a two-player game is on
let mpThrow = null;            // my throw, held until both players have thrown
let mpResult = null;           // my finished result, waiting for theirs
let mpGoTimer = 0, mpSendAcc = 0, mpPillAcc = 0, backArmedAt = 0;
let ghostMoved = false;          // their tyre has already been moved this frame (it is moved before the camera that watches it)
// What is stamped on everything sent. mpClock is REAL time (ms): the other phone lines its clock up with it, so it must
// not lose time when a frame runs long. mpGame is how much game time has passed: on a long frame the game advances
// 50 ms at most, and the watcher needs to know the tyre moved for 50 ms, not for the 300 ms the clock says.
let mpClock = 0, mpGame = 0, mpFlag = 0;     // (mpFlag: flags for the next update: an impact, a jump)
let mpLastK = NaN;             // the stamp on the last update sent (no two share one: net/playout.js nextStamp)
let mpGone = '';               // the other player left while my recording of their go was still playing: why (it plays out first)
let watchSay = 'Their turn';   // what the pill says while I watch
let mpMode = '';               // 'lan' (same Wi-Fi) | 'direct' (internet, phone to phone) | 'relay' (internet, passed along)
const MODE_LABEL = { lan: 'same Wi-Fi', direct: 'direct link', relay: 'relayed' };
const mpTag = () => (mpMode && MODE_LABEL[mpMode] ? `2P ${MODE_LABEL[mpMode]}` : '2P');
const ghost = {
  wheel: null, spec: null, po: new Playout(LINK.lan), events: new EventQueue(), has: false, moving: false, air: false, distance: 0, score: 0, marker: null, aim: 0, rl: RAMP_NORMAL,
  position: new THREE.Vector3(), velocity: new THREE.Vector3(), quaternion: new THREE.Quaternion(),
};
const ghostDeform = { active: true, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, bulge: 1, oval: 0, ovalAxis: null };
const mpOn = () => !!(mp && mp.active);
// Taking turns, the watcher plays a recording of the other player's go that runs a little behind and skips nothing
// (net/playout.js). What their phone says next (my turn, the scores, a new round) waits at this gate until the
// recording has got to the moment their tyre stopped.
const gate = new TurnGate();
const gated = (fn) => (...a) => { if (!gate.defer(() => fn(...a))) fn(...a); };
/** Set up the picture of their tyre for this link and this way of playing. */
function mpLink() {
  ghost.po.configure(LINK[mpMode] || LINK.lan, mpTurns);
  ghost.events.limit(mpTurns ? 4096 : 192);
}
// Taking turns: one player throws from the launch ramp while the other watches that tyre, then they swap.
let mpTurns = false;           // this round is being played in turns
let mpSel = null;              // my tyre and the spot for this round
let watch = null;              // watching the other player: 'aim' (they are setting up) | 'run' (their tyre is away) | null
let watchLimits = null;
let puppetOn = false;          // the hill is reacting to their tyre, not mine: what happens is seen and heard, not scored
// Taking turns, the thrower's phone tells the watcher's what its tyre touched and what broke (net/propSync.js)
const mpTap = new ContactTap();
const mpTapFn = (c, info) => mpTap.add(c, info);
let mpAnimalsAt = 0;
const propSync = { sent: 0, contacts: 0, refused: 0, skipped: 0, moved: 0, told: 0 };
function propSyncReset() { mpTap.reset(); for (const k in propSync) propSync[k] = 0; }
function setWatch(v) { watch = v; if (props) props.puppet = v === 'run'; }      // (while their tyre is away, nothing here breaks unless their phone says so)
// where my picture has their tyre, and where it has had it over the last few seconds (k: the picture's own time),
// for checking what their phone says it touched (net/propSync.js)
const ghostAt = { x: 0, z: 0, vx: 0, vz: 0, k: NaN, trail: new Trail() };
const sideBySide = () => mpOn() && !mpTurns;

// ---------- keyboard and game controller ----------
// A controller's buttons become keys (A = Enter, B = Escape, Start = P, d-pad = arrows); then one handler for both.
const pads = new PadReader();
let padsOn = false;
function pollPads(now) {
  let list = null;
  try { list = navigator.getGamepads ? navigator.getGamepads() : null; } catch (_) { list = null; }
  const keys = pads.poll(list, now);
  for (let i = 0; i < keys.length; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: keys[i] }));
}
const FOCUSABLE = 'button, [tabindex]:not([tabindex="-1"])';
function focusables() {
  const box = shell && shell.gearMode ? shell.gearCard : document.getElementById('ui');
  if (!box) return [];
  return [...box.querySelectorAll(FOCUSABLE)].filter((b) => !b.disabled && !b.hidden && b.offsetParent && b.getClientRects().length);
}
function onGameKey(e) {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  const tag = e.target && e.target.tagName;
  const overlay = !!(shell && shell.gearMode);
  const act = keyAction(e.key, { state, paused: pauser.paused, overlay, typing: /input|textarea|select/i.test(tag || '') });
  if (!act || act === 'throw') return;            // (throwing: the aiming controls take Enter and Space themselves)
  if (act === 'back') { e.preventDefault(); window.tyreBack(); return; }
  if (act === 'pause') { e.preventDefault(); pauser.request('key'); return; }
  if (act === 'resume') { e.preventDefault(); pauser.resume(); return; }
  const list = focusables();
  if (!list.length) return;
  const cur = list.indexOf(document.activeElement);
  if (act === 'press') {
    if (cur < 0) { e.preventDefault(); list[0].focus(); sfx.ui('pop'); return; }      // nothing chosen yet: choose the first
    if (!e.isTrusted) { e.preventDefault(); list[cur].click(); }                      // (a controller's A: the browser does a key's)
    return;
  }
  // act === 'focus': the nearest button in the arrow's direction
  const rects = list.map((b) => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const next = nearestInDirection(rects, cur, e.key);
  if (next >= 0) { e.preventDefault(); list[next].focus(); try { list[next].scrollIntoView({ block: 'nearest' }); } catch (_) {} sfx.ui('pop'); }
}
window.addEventListener('keydown', onGameKey);
window.addEventListener('gamepadconnected', () => { padsOn = true; });

function siteById(id) { return terrain.launchSites.find(s => s.id === id) || terrain.launchSites[0]; }

// ---------- the shell (Clean-Slate M1): one live 3D scene, five states, a few floating controls ----------
// READY_HILLTOP (state 'aim'), SHED_WORKBENCH ('shed'), RIDGE_OVERLOOK ('overlook'), ROLLING_CHASE ('run', 'mpwatch'),
// RUN_END_ORBIT ('result', 'mpwait'). The game's own state says which; ui/shellState.js says what shows in each.
let shell = null, shellM = null, touch = null, touchLayer = null, bench = null, pins = null, aboutSec = null;
let prog = null, picks = null;
let stance = 'roll', coldBoot = true, firstTouched = false;
const tyreScreen = { x: 0, y: 0, r: 40, ok: false };      // the held tyre on screen, CSS px (touchRig.getTyreScreenBounds)
let mpFlow = null;                 // two players: what the overlook and the shed lead to next (mpToSetup)
const shedView = { cat: 'tyre', i: 0, items: [], key: '' };
const shellEye = new THREE.Vector3(), shellLook = new THREE.Vector3(), _pinV = new THREE.Vector3();
let endSpin = 0, shellKey = -1, pinModels = [];
// The Main Menu (1.35): over the live hill on launch, and from the HUD's Menu button. It is a view over the pad, not a
// game state: the pad stays ready underneath, the touches are off while it is up, and the camera circles the spot.
let menuOpen = false;
function openMenu() {
  if (!shell || mpOn() || menuOpen) return false;
  if (state === 'shed') leaveStudio();
  if (state === 'overlook' || state === 'shed') {
    pins.mesh.visible = false;
    const r = goReady(false);
    if (r && r.then) { r.then(() => openMenu()); return true; }     // (another place loading first: the menu once it is in)
  }
  else if (state === 'result') { stopBestBit(); shell.hideEnd(); cleanupRun(); goReady(false); }
  else if (state !== 'aim') return false;
  menuOpen = true;
  if (coldBoot) { coldBoot = false; shell.dropWordmark(); }      // (the menu carries the wordmark: the pad need not repeat it)
  if (touch) touch.setMode('off');
  if (aimPath) aimPath.hide();
  clearSpot();
  shell.setMenuDaily(dailyButton());
  guard('sound', () => { sfx.whoosh(0.3); haptics.play('ui', 0.3); });
  syncShell();
  return true;
}
function closeMenu(sound = true) {
  if (!menuOpen) return false;
  menuOpen = false;
  if (touch) touch.setMode(inputModeFor(returnStateOf({ state }), { aimReady: state === 'aim' && !mpThrow && !spotLaunch }));
  if (state === 'aim' && aimPath) turnAim();
  if (sound) guard('sound', () => { sfx.ui('pop'); haptics.play('ui', 0.3); });
  syncShell();
  return true;
}
/** A Main Menu button: the menu goes, then the screen it names opens (each with its own sound). */
function menuGo(what) {
  if (what === 'settings') { openGear('home'); return; }      // (Settings opens over the menu, which stays)
  closeMenu(what === 'play');
  if (what === 'shed') openShed();
  else if (what === 'maps') openOverlook();
  else if (what === 'daily') { if (!startDaily()) { shell.toast('No daily challenge today', 1600); sfx.thud(0.25); } }
  else if (what === '1v1') { pins.mesh.visible = false; state = 'lobby'; syncShell(); lobby.show('choose'); sfx.ui('pop'); }
}
let endInfo = null;                // the finished run's card (records.recordRun + progression)
let shareInfo = null;              // what Share Postcard draws
const TURNS_KEY = 'tyreroll.mp.turns';
const mpTurnsPref = () => { try { return safeStore.getItem(TURNS_KEY) !== 'false'; } catch (_) { return true; } };

let progSave = true;
function saveProg() { if (progSave) saveProgress(safeStore, prog); }
function walletModel() { return { rank: prog.rank, coins: wallet.credits, affordable: affordable(prog, wallet.credits), max: MAX_RANK }; }
function refreshWallet() {
  if (!shell || !prog) return;
  shell.setWallet(walletModel());
  const nx = nextUnlock(prog);
  shell.setNext({ header: nextHeader(prog), done: nx ? nx.done : ACTIVE, missions: missionCard(prog) });
}
/** The Shed Rank Road (1.33): from the rank pill, the next-unlock card, and every locked button. */
function openRankRoad() {
  if (!shell || shell.roadOpen) return;
  guard('rankRoad', () => shell.openRoad(rankRoad(prog)));
  guard('sound', () => { sfx.ui('pop'); haptics.play('ui', 0.3); });
}
// Reset Career to Rank 1 (Settings): the first tap arms it, a second within 4 s does it.
let careerArmed = 0;
/** The shell's state from the game's, and what is unlocked: set the view when either changes. */
function syncShell() {
  if (!shell) return;
  const s = state === 'shed' ? SHELL.SHED_WORKBENCH : state === 'overlook' ? SHELL.RIDGE_OVERLOOK : shellOf(state);
  const watching = state === 'mpwatch' || (state === 'mpwait' && !!watch);
  // (1.35: the Shed, the stance chips and the ramp are there from Rank 1, run 0: rank never hides a button)
  if (menuOpen && (state !== 'aim' || mpOn())) menuOpen = false;
  const f = (ftue(prog) ? 1 : 0) | 2 | 4 | (coldBoot && !firstTouched ? 8 : 0)
    | (mpOn() ? 16 : 0) | (watching ? 32 : 0) | (!mpOn() && !daily ? 64 : 0) | (state === 'lobby' ? 128 : 0) | (menuOpen ? 256 : 0);
  // (a number, not a string: this runs every frame and must not allocate, rule 10)
  const key = SHELL_STATES.indexOf(s) * 1024 + f;
  if (key === shellKey) return;
  shellKey = key;
  // the strict machine first; a move it does not allow (a hill swap, a two-player round, a reload) is forced and
  // shows as '>>' in __tyre.shellLog, so a check can see that the ordinary flow never needs one
  if (shellM.state !== s && !shellM.go(s)) shellM.force(s);
  shell.setView(s, { ftue: !!(f & 1), shed: !!(f & 2), stance: !!(f & 4), coldBoot: !!(f & 8), twoPlayer: !!(f & 16), watching: !!(f & 32), rampButton: !!(f & 64), modal: !!(f & 128), menu: !!(f & 256), overlook: true });
  if (state === 'aim' && touch) touch.setTapSpot(unlocked(prog, 'tapSpot'));
}

/** The pad, with what the shed has on the axle: the saved spot (or this hill's first), ready to flick. */
function goReady(spring = true) {
  if (!terrain) return;
  const sel = throwSelection(prog, picks, terrain.launchSites[0].id, wallet.look);
  if (!terrain.launchSites.some((s) => s.id === sel.siteId) && !areaOfSite(sel.siteId)) sel.siteId = terrain.launchSites[0].id;
  daily = null;
  return startAim(sel, false, spring);
}

/** Things the gear card offers as one-tap rows. */
const QUICK_ROWS = [
  { key: 'music', label: 'Music', options: [['Off', 0], ['On', 1]] },
  { key: 'voice', label: 'Voice', options: [['Off', 0], ['On', 1]] },
  { key: 'vibration', label: 'Haptics', options: [['Off', 0], ['On', 1]] },
  { key: 'slingshot', label: 'Slingshot mode', options: [['Off', 0], ['On', 1]] },
  { key: 'graphics', label: 'Graphics', options: [['Best', 0], ['Balanced', 1], ['Fast', 2]] },
];
function gearModel() {
  const val = (k) => (k === 'graphics' ? gfx : k === 'slingshot' ? (settings.slingshot ? 1 : 0) : k === 'ramp' ? rampChoice : k === 'sandbox' ? (prog.sandbox ? 1 : 0) : k === 'turns' ? (mpTurnsPref() ? 1 : 0) : settings[k]);
  const near = (k, opts) => { const v = val(k); let best = opts[0][1], d = Infinity; for (const [, o] of opts) { const e = Math.abs(o - v); if (e <= d) { d = e; best = o; } } return best; };
  const quick = QUICK_ROWS.map((r) => ({ ...r, value: near(r.key, r.options), note: r.key === 'vibration' && !haptics.supported ? 'Not on this phone' : '' }));
  const more = SETTING_ROWS.filter((r) => r.field !== 'voice').map((r) => ({ key: r.field, label: r.label, options: r.choices, value: near(r.field, r.choices), wide: r.wide }));
  if (unlocked(prog, 'ramps')) more.push({ key: 'ramp', label: 'Launch ramp', options: RAMP_LEVELS.map((L, i) => [L.name, i]), value: rampChoice, wide: true, note: rampChoice > RAMP_NORMAL ? 'Steeper than Normal is for fun: no medals.' : '' });
  more.push({ key: 'turns', label: '1v1: take turns', options: [['Together', 0], ['Turns', 1]], value: mpTurnsPref() ? 1 : 0 });
  // (1.33: the career pair, side by side and up front)
  const armed = careerArmed > performance.now();
  quick.push({ key: 'careerReset', label: armed ? 'Tap again to confirm reset' : 'Reset Career to Rank 1', options: [[armed ? 'Yes, reset' : 'Reset', 1]], value: armed ? 1 : -1,
    note: armed ? 'Rank, missions, and the tyres and rims you bought, go back to the start. Lug nuts and looks stay.' : `You are Rank ${prog.rank}.` });
  quick.push({ key: 'sandbox', label: 'Sandbox: Unlock Everything', options: [['Off', 0], ['On', 1]], value: prog.sandbox ? 1 : 0, note: 'Everything open, for messing about. Missions still count.' });
  return { missions: missionCard(prog), quick, more, about: aboutSec ? aboutSec.el : null };
}
// Settings (and the pause card) can never trap the player: ui/settingsModal.js. Four ways out (✕, backdrop, Escape,
// Back), each ending in a close that hides the card, resumes a paused run and gives the touches back, whatever throws.
const settingsModal = new SettingsModal({
  show: (mode) => shell.openGear(mode, gearModel()),
  hide: () => { if (shell) shell.forceCloseSettings(); if (aboutSec) aboutSec.disarm(); },
  input: { off: () => { if (touch) touch.setMode('off'); }, restore: (rs) => { if (touch) touch.setMode(menuOpen ? 'off' : inputModeFor(rs, { aimReady: state === 'aim' && !mpThrow && !spotLaunch })); } },
  resume: () => { if (pauser.paused) pauser.resume(); },
  now: () => returnStateOf({ state }),
  sound: () => { sfx.ui('pop'); haptics.play('ui', 0.2); },
});
function openGear(mode) {
  if (!shell) return;
  settingsModal.open(mode, returnStateOf({ state }));
  if (settingsModal.isOpen) guard('sound', () => { sfx.ui('pop'); haptics.play('ui', 0.3); });   // (no card, no sound)
}
function closeGear(reason = 'code') {
  if (!shell) return false;
  const was = settingsModal.isOpen || !!shell.gearMode;
  if (settingsModal.isOpen) settingsModal.forceClose(reason);          // (the modal makes the closing sound)
  else { shell.forceCloseSettings(); if (was) guard('sound', () => sfx.ui('pop')); }
  return was;
}
function onGearSetting(k, v) {
  settingsModal.run(k, () => {
    if (k === 'graphics') chooseGfx(v);
    else if (k === 'slingshot') { settings.slingshot = v > 0; try { safeStore.setItem('tyreroll.slingshot', v > 0 ? '1' : '0'); } catch (_) {} touch.setSlingshot(v > 0); sfx.ui('pop'); haptics.play('ui', 0.5); }
    else if (k === 'ramp') chooseRamp(v);
    else if (k === 'turns') { try { safeStore.setItem(TURNS_KEY, v > 0 ? 'true' : 'false'); } catch (_) {} sfx.ui('pop'); }
    else if (k === 'sandbox') { prog.sandbox = v > 0; saveProg(); refreshWallet(); shellKey = -1; sfx.ui(v > 0 ? 'record' : 'pop'); }
    else if (k === 'careerReset') resetCareerTap();
    else changeSetting(k, v);
  });
  if (shell.gearMode) settingsModal.run('refresh', () => shell.refreshGear(gearModel()));
}

function resetCareerTap() {
  const now = performance.now();
  if (!(careerArmed > now)) {
    careerArmed = now + 4000;
    sfx.ui('pop'); haptics.play('ui', 0.4);
    setTimeout(() => { if (careerArmed && careerArmed <= performance.now() + 5) { careerArmed = 0; if (shell && shell.gearMode) settingsModal.run('refresh', () => shell.refreshGear(gearModel())); } }, 4050);
    return;
  }
  careerArmed = 0;
  prog = resetCareer(prog);
  saveProg();
  refreshWallet(); shellKey = -1; syncShell();
  if (state === 'aim' && !mpOn()) goReady(false);
  if (state === 'shed') { shedView.items = shedItems(shedView.cat); shedView.i = Math.max(0, shedView.items.findIndex((x) => shedEquipped(x))); shedShow(false); }   // (not the old career's labels)
  shell.toast('Career reset: Rank 1 · Ute Radial', 2000);
  sfx.ui('record'); haptics.play('ui', 0.6);
}

// ---- the shed: a woolshed workbench beside the pad ----
function shedItems(cat) {
  const t = shedTyre(prog.equipped);
  // (1.35: Air and Weights tune the tyre on the axle: one item, the equipped tyre, with its dial under it)
  if (cat === 'air' || cat === 'weights') return [{ ...t, kind: 'tyre' }];
  if (cat === 'rim') {
    return rimsFor(t.tyreId).map((r) => ({ kind: 'rim', id: r.id, name: r.name, perk: r.description || '', price: r.id === t.rimId ? 0 : (RIM_PRICES[r.id] ?? 30), rank: 2 }));
  }
  if (cat === 'look') {
    return COSMETICS.filter((c) => c.price > 0).map((c) => ({ kind: 'look', id: c.id, slot: c.slot, name: c.name, perk: `${(SLOTS.find((s) => s.id === c.slot) || {}).name || c.slot} · ${(TIERS[c.tier] || {}).name || ''}`, price: c.price, rank: c.tier === 'legendary' ? UNLOCKS.legendary : 2 }));
  }
  return SHED_TYRES.map((x) => ({ ...x, kind: 'tyre' }));
}
function shedOwns(it) { return it.kind === 'look' ? wallet.owns(it.id) : ownsItem(prog, it); }
function shedEquipped(it) {
  const t = shedTyre(prog.equipped);
  if (it.kind === 'tyre') return it.id === prog.equipped;
  if (it.kind === 'rim') return (prog.rims[t.id] || t.rimId) === it.id;
  return wallet.wearing(it.slot) === it.id;
}
/** The wheel the shed shows for an item: that tyre; the equipped tyre on that rim; or wearing that look. */
function shedSpecFor(it) {
  const t = shedTyre(prog.equipped);
  if (it.kind === 'tyre') return specFor({ shedId: it.id, tyreId: it.tyreId, rimId: it.rimId, sizeIndex: 0, look: it.look ? { ...wallet.look, ...it.look } : wallet.look, ...tuneOf() });
  if (it.kind === 'rim') return specFor({ shedId: t.id, tyreId: t.tyreId, rimId: it.id, sizeIndex: 0, look: { ...wallet.look, ...(t.look || {}) }, ...tuneOf() });
  return specFor({ shedId: t.id, tyreId: t.tyreId, rimId: prog.rims[t.id] || t.rimId, sizeIndex: 0, look: { ...wallet.look, ...(t.look || {}), [it.slot]: it.id }, ...tuneOf() });
}
function tuneOf() { const s = throwSelection(prog, picks, '', undefined); return { psi: s.psi, weights: s.weights }; }
function shedModel() {
  const items = shedView.items, it = items[shedView.i];
  const spec = shedSpecFor(it);
  const locked = !prog.sandbox && prog.rank < (it.rank || 1);
  const owns = shedOwns(it), on = shedEquipped(it);
  // (1.33: a locked item says how far off it is, and its button opens the Rank Road; a rank's own tyre is never sold)
  const tuning = shedView.cat === 'air' || shedView.cat === 'weights';
  const cta = tuning || on ? { label: 'EQUIPPED ✓ · BACK TO HILL', kind: 'on' } : locked ? { label: lockLabel(prog, it.rank), kind: 'locked' } : owns ? { label: 'EQUIP', kind: 'equip' }
    : isSignature(it) ? { label: `FREE AT RANK ${it.rank}`, kind: 'award' }
    : wallet.credits >= it.price ? { label: `BUY — ${it.price} LUG-NUTS`, kind: 'buy', price: it.price } : { label: `BUY — ${it.price} LUG-NUTS (need ${it.price - wallet.credits} more)`, kind: 'poor', price: it.price };
  const cats = [{ id: 'tyre', label: 'Tyre' }, { id: 'rim', label: 'Rim' }, { id: 'air', label: 'Air' }, { id: 'weights', label: 'Weights' }, { id: 'look', label: 'Looks' }];
  const dial = shedView.cat === 'air' ? 'pressure' : shedView.cat === 'weights' ? 'balance' : '';
  const perk = shedView.cat === 'air' ? 'Air pressure: soft grips and bounces less, hard rolls further' : shedView.cat === 'weights' ? 'Weights: lead on the rim, for a wobble or a wheelie' : it.perk || '';
  return { cats, cat: shedView.cat, dial, title: it.name, perk, index: shedView.i, count: items.length, stats: shedStats(spec), cta,
    tune: { show: unlocked(prog, 'proTune'), pressure: picks.pressure, balance: picks.balance }, spec };
}
function shedShow(sound = true) {
  const m = shedModel();
  shell.showShed(m);
  // the wheel on the axle: built again only when it is another wheel
  const key = `${m.spec.name}|${m.spec.rimId}|${JSON.stringify(m.spec.visual && [m.spec.visual.tyreColor, m.spec.visual.sidewallColor, m.spec.visual.brand, m.spec.visual.rimPaint, m.spec.visual.treadArt])}|${m.spec.mass.toFixed(2)}|${JSON.stringify(m.spec.model)}|${modelIds().length}`;   // (and again once late models arrive)
  if (key !== shedView.key) {
    shedView.key = key;
    const old = bench.mount(buildWheelMesh(m.spec), m.spec.outerRadius);
    if (old) disposeWheel(old);
  }
  if (sound) { sfx.thud(0.3); haptics.play('ui', 0.4); }
}
function openShed() {
  const from = state;
  menuOpen = false;
  touch.setMode('shed');
  if (aimPath) aimPath.hide();
  if (wheel) wheel.visible = false;
  clearSpot();
  shedView.cat = 'tyre'; shedView.items = shedItems('tyre');
  shedView.i = Math.max(0, shedView.items.findIndex((x) => x.id === prog.equipped));
  enterStudio();
  shedView.key = '';
  state = 'shed';
  shedShow(false);
  // (the camera cuts to the studio: a spring from the pad would fly it 600 m up through whatever is in the way)
  bench.view(shellEye, shellLook, camera.aspect);
  rig.shellSnap(shellEye, shellLook);
  void from;
  sfx.whoosh(0.3); haptics.play('ui', 0.3);
  syncShell();
}
function shedCycle(d) {
  const n = shedView.items.length;
  shedView.i = (shedView.i + d + n) % n;
  bench.flick(d * 6);
  shedShow(true);
}
function shedCategory(id) {
  shedView.cat = id; shedView.items = shedItems(id);
  shedView.i = Math.max(0, shedView.items.findIndex((x) => shedEquipped(x)));
  shedShow(true);
}
function shedAction() {
  const it = shedView.items[shedView.i];
  if (!it) return;
  if (shedEquipped(it)) { closeShed(); return; }
  if (!prog.sandbox && prog.rank < (it.rank || 1)) { openRankRoad(); return; }
  if (!shedOwns(it)) {
    if (it.kind === 'look') { if (!wallet.buy(it.id)) { sfx.thud(0.25); return; } }
    else {
      const r = buyItem(prog, it, wallet.credits);
      if (!r) { sfx.thud(0.25); return; }
      prog = r.p; wallet.credits = r.coins; wallet._changed();
    }
    sfx.ding(2); sfx.ui('rare'); haptics.play('best', 0.6);
    shell.toast(`Bought: ${it.name}`, 1400);
  }
  // equip
  if (it.kind === 'tyre') prog.equipped = it.id;
  else if (it.kind === 'rim') prog.rims[shedTyre(prog.equipped).id] = it.id;
  else wallet.wear(it.id);
  saveProg(); refreshWallet();
  sfx.ui('pop'); haptics.play('ui', 0.6);
  bench.flick(10);
  shedShow(false);
}
// The Shed is a studio of its own high in the sky (render/shellProps.js STUDIO): the world below is hidden while it is
// open, and the camera's near plane is the studio's, so no hill, cutting or prop can ever come between it and the wheel.
let studioHidden = null;
function enterStudio() {
  bench.placeStudio();
  bench.mesh.visible = true;
  if (!studioHidden) studioHidden = studioHide(scene, [bench.mesh, sky.sky, sky.clouds].filter(Boolean));
  if (camera.near !== bench.near) { camera.near = bench.near; camera.updateProjectionMatrix(); }
  shadowTarget.copy(bench.mesh.position); focus.copy(bench.mesh.position);
}
function leaveStudio() {
  if (bench) bench.mesh.visible = false;
  if (studioHidden) { studioShow(studioHidden); studioHidden = null; }
  if (camera.near !== CAMERA_NEAR) { camera.near = CAMERA_NEAR; camera.updateProjectionMatrix(); }
}
function closeShed() {
  if (state !== 'shed') return;
  leaveStudio();
  if (mpFlow) { const f = mpFlow; f.onGarageNext(throwSelection(prog, picks, (site || terrain.launchSites[0]).id, wallet.look)); return; }
  goReady(false);       // (a cut back to the pad, as the way in was a cut: no flight down from the studio)
}
function onTune(k, v) {
  if (k === 'pressure') picks.pressure = v; else picks.balance = v;
  savePicks(safeStore, picks);
  sfx.ui('pop'); haptics.play('ui', 0.35);
  shedShow(false);
}

// ---- the ridge overlook: a diorama of the place, a signpost at each spot ----
const AREA_ORDER = ['awhitu', 'kenepuru', 'kumano', 'ghandruk'];
function overlookModel() {
  const biomes = AREA_ORDER.map((id) => { const a = areaById(id); const lock = !unlocked(prog, `area:${id}`); return { id, label: a.name, locked: lock, lockText: lockLabel(prog, rankFor(`area:${id}`)), on: id === areaId }; });
  const mateLocked = !unlocked(prog, '1v1');
  return { biomes, mate: { show: !mpFlow, locked: mateLocked, text: `1v1 · Rank ${rankFor('1v1')}` }, daily: mpFlow ? null : dailyButton() };
}
function openOverlook() {
  const from = state;
  touch.setMode('off');
  if (aimPath) aimPath.hide();
  clearSpot();
  if (wheel && from !== 'result') wheel.visible = false;
  state = 'overlook';
  if (from !== 'aim') rig.shellFromHere();
  setPins();
  pins.mesh.visible = true;
  shell.setOverlook(overlookModel());
  sfx.whoosh(0.35); haptics.play('ui', 0.3);
  syncShell();
}
function setPins() {
  pins.set(terrain.launchSites.map((s) => ({ id: s.id, name: s.name, position: s.position, medal: spotMedal(safeStore, s.id) })), terrain);
  pinModels = pins.pins.map((p) => ({ id: p.id, name: p.name, medal: p.medal, medalArt: p.medal ? MEDAL_ART[p.medal] : '', x: 0, y: 0, visible: false }));
}
/** Where the overlook camera stands: high above the middle of the place's spots, back from them. */
function overlookView(eye, look) {
  const L = terrain.launchSites;
  let x = 0, z = 0, y = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, hx = 0, hz = 0;
  for (const s of L) { x += s.position.x; z += s.position.z; y += s.position.y; minX = Math.min(minX, s.position.x); maxX = Math.max(maxX, s.position.x); minZ = Math.min(minZ, s.position.z); maxZ = Math.max(maxZ, s.position.z); hx -= Math.sin(s.heading); hz -= Math.cos(s.heading); }
  x /= L.length; z /= L.length; y /= L.length;
  const span = Math.max(120, Math.hypot(maxX - minX, maxZ - minZ));
  const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;     // (the way the spots throw, on average: look along it)
  look.set(x + hx * span * 0.15, y - span * 0.05, z + hz * span * 0.15);
  const back = span * 0.45 + 50, up = span * 0.75 + 70;
  eye.set(x - hx * back, 0, z - hz * back);
  eye.y = Math.max(terrain.heightAt(eye.x, eye.z) + 20, y + up);
}
function overlookPick(id) {
  const s = terrain.launchSites.find((x) => x.id === id);
  if (!s) return;
  pins.mesh.visible = false;
  sfx.ui('pop'); haptics.play('ui', 0.5);
  if (mpFlow) { mpFlow.onSitesNext(id); return; }
  picks.siteId = id; savePicks(safeStore, picks);
  goReady(true);
}
function overlookBiome(id) {
  if (!unlocked(prog, `area:${id}`)) { shell.toast(`${areaById(id).name}: ${lockLabel(prog, rankFor(`area:${id}`))}`, 1800); sfx.thud(0.25); haptics.play('ui', 0.3); openRankRoad(); return; }
  if (id === areaId) return;
  sfx.ui('pop');
  pins.mesh.visible = false;
  loadArea(id).then(() => { if (state === 'overlook') { rig.shellFromHere(); setPins(); pins.mesh.visible = true; shell.setOverlook(overlookModel()); } });
}
function closeOverlook() {
  if (state !== 'overlook') return;
  pins.mesh.visible = false;
  if (mpFlow) { mpFlow.onSitesBack(); return; }
  goReady(true);
}

// ---- the run-end card ----
/**
 * Show the card for a finished run. Records first (records.js), then the run counts toward the missions and the rank
 * (progression.js), then the card. opts: { versus, noMissions, daily, coinsExtra }.
 */
function showRunEnd(result, opts = {}) {
  const tyre = TYRES.find((t) => t.id === selection.tyreId);
  const noMedals = rampsTakeMedals(selection && selection.ramps, site, runRampLevel);
  const ctx = { tyreId: selection.tyreId, siteId: selection.siteId, tyreName: spec.name || (tyre && tyre.name), siteName: site.name, noMedals };
  const res = recordRun(safeStore, result, ctx);
  endInfo = res; shareInfo = res.share;
  const st = body && body.stats;
  let fresh = [], rankUp = null, extra = 0;
  const before = missionCard(prog);
  if (!opts.noMissions) {
    const hitsBy = {};
    if (scoring && scoring.hits) for (const h of scoring.hits) hitsBy[h.kind] = (hitsBy[h.kind] || 0) + 1;
    const run = { total: result.total, distance: st ? st.distance : 0, air: st ? st.longestAir : 0, height: st ? st.maxHeightAboveGround : 0, kmh: st ? st.maxSpeed * 3.6 : 0,
      bill: result.bill || 0, combo: scoring ? scoring.bestCombo || 0 : 0, siteId: selection.siteId, areaId, tyreId: selection.shedId || selection.tyreId,
      style: lastThrow.style, snap: !!lastThrow.snap, wobble: !!lastThrow.wobble, medal: res.medal ? res.medal.id : null, hits: hitsBy, ramps: !!selection.ramps, daily: !!daily };
    const r = progressRun(prog, run);
    prog = r.p; saveProg();
    fresh = r.done.map((d) => d.id); rankUp = r.rankUp; extra = r.coins;
  }
  const coins = payout(result.total, { personalBest: !!res.personalBest, won: !!opts.won }, extra);
  // (a rank-up: the three just finished, all ticked; the new three are on the gear card)
  const missions = rankUp ? before.map((m) => ({ ...m, done: true, progress: missionDoneText(m.id), fresh: fresh.includes(m.id) })) : missionCard(prog, fresh);
  shell.showEnd({ distance: st ? st.distance : opts.distance || 0, total: result.total, headline: result.headline, personalBest: res.personalBest,
    medal: res.medal, medalArt: res.medal ? MEDAL_ART[res.medal.id] : '', coins, missions, shed: unlocked(prog, 'shed') && !mpOn(), note: opts.note || (noMedals && runRampLevel > RAMP_NORMAL ? 'Steep ramp: just for fun, no medals' : '') });
  if (opts.versus) shell.endHead.textContent = `${result.total >= opts.versus.total ? 'You win!' : 'They win'} · them ${Math.round(opts.versus.total)}`;
  if (fresh.length) setTimeout(() => { sfx.ui('record'); haptics.play('ui', 0.6); }, 450);
  if (rankUp) setTimeout(() => { shell.banner(`RANK ${rankUp.to}!`, [rankUp.award ? `Free tyre: ${rankUp.award.name}` : '', rankUp.news].filter(Boolean).join(' · '), RANK_BANNER_MS); sfx.cheer(); haptics.play('best', 1); refreshWallet(); shellKey = -1; }, 900);
  refreshWallet();
  endSpin = Math.atan2(camera.position.x - (body ? body.position.x : 0), camera.position.z - (body ? body.position.z : 0));
  return res;
}

/** Make the run-end card's buttons do what they say. */
function rollAgain() {
  if (state !== 'result' || mpOn()) return;
  const t0 = performance.now();
  stopBestBit();
  shell.hideEnd();
  if (daily && startDaily(daily.day)) return;
  startAim({ ...selection, seed: 0 }, false, true);
  perf.againMs = Math.round(performance.now() - t0);
}

function setupUi() {
  const root = ensureUiRoot();
  // chunky buttons press down 2 px and tick on the phone
  bindPressFeedback(root, () => haptics.play('press', 0.3));
  let muted = false;
  try { muted = localStorage.getItem('tyreroll.muted') === '1'; } catch (e) {}
  sfx.setMuted(muted);
  // Every sign that the player is here asks for the audio back: Android pauses it without telling the game.
  // (Android: tell the app whether the game wants the sound at all, and on a tap ask for it again if another app took it)
  const nativeAudio = () => { try { if (window.TyreAudio) window.TyreAudio.want(!sfx.muted); } catch (_) {} };
  nativeAudio();
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(ev, () => { sfx.unlock(); if (voice) voice.load(); if (!audioFocus && ev !== 'pointerup') nativeAudio(); }, { passive: true });
  // (Android: another app can take the sound while the game is still on screen, a call say; MainActivity tells us)
  const seen = () => { const shown = document.visibilityState !== 'hidden', v = shown && audioFocus; sfx.setVisible(v); music.setVisible(v); if (!v) { voice.stop(); games.flush(); pauser.request('background'); } };
  window.tyreAudioFocus = (has) => { audioFocus = has !== false; if (!audioFocus) sfx.silence(); sfx.setHeld(!audioFocus); seen(); };
  document.addEventListener('visibilitychange', seen);
  window.addEventListener('pageshow', seen);
  window.addEventListener('focus', seen);

  // (a phone that played before missions is not a new player: its throws carry over, game/progression.js)
  prog = loadProgress(safeStore, { throws: throwCount() });
  picks = loadPicks(safeStore);
  try { settings.slingshot = safeStore.getItem('tyreroll.slingshot') === '1'; } catch (_) { settings.slingshot = false; }
  // (checks: ?rank=N, ?runs=N, ?sandbox=1 change this session only; with any of them nothing is saved)
  ({ p: prog, save: progSave } = checkParams(prog, params));

  // the touch layer under the floating controls: the hill and the tyre are touched here
  touchLayer = document.createElement('div');
  touchLayer.className = 'sh-touch';
  touchLayer.setAttribute('aria-hidden', 'true');
  root.appendChild(touchLayer);
  touch = new TouchRig(touchLayer, {
    getTyreScreenBounds: () => (tyreScreen.ok ? tyreScreen : null),
    rampHit,
    fov: () => ({ vFov: camera.fov, aspect: camera.aspect }),
    on: {
      onRampDrag: (phase, fx, fy) => onRampDrag(phase, fx, fy),
      onFirstTouch: () => { if (!firstTouched) { firstTouched = true; coldBoot = false; shell.dropWordmark(); syncShell(); } },
      onPose: (p) => {
        throwParams = { ...throwParams, ...p, power: p.power };
        aimYaw = p.aimYaw || 0;
        if (spot && gripKey(throwParams) !== spotKey) spotChanged();
        turnAim();
      },
      onLeanTick: () => { haptics.play('ui', 0.25); sfx.ui('pop'); },
      onSling: (s) => { rig.windUp(s ? s.power : 0); },
      onThrow: (p) => launch(p),        // (a snap is power 1: release() punches the view and the announcer says "Sent it!")
      onTap: (fx, fy) => pickSpot(fx, fy, true),
      onRunTap: () => { if (state === 'run' && !lookCam) { const m = rig.cycle(); shell.toast(CAMERA_LABELS[m] || m, 900); sfx.ui('pop'); } },
      keysBlocked: () => !!(shell && shell.gearMode),
    },
  });
  touch.setSlingshot(!!settings.slingshot);
  touch.setStance(stance);
  // the shed: a vertical swipe spins the wheel on its axle, a sideways one changes it
  { let sx = 0, sy = 0, st = 0, ly = 0, id = -1;
    touchLayer.addEventListener('pointerdown', (e) => { if (state !== 'shed') return; id = e.pointerId; sx = e.clientX; sy = ly = e.clientY; st = e.timeStamp; });
    touchLayer.addEventListener('pointermove', (e) => { if (state !== 'shed' || e.pointerId !== id) return; bench.flick((e.clientY - ly) * 0.08); ly = e.clientY; });
    touchLayer.addEventListener('pointerup', (e) => {
      if (state !== 'shed' || e.pointerId !== id) return;
      id = -1;
      const dx = e.clientX - sx, dy = e.clientY - sy, dt = Math.max(1, e.timeStamp - st);
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && Math.abs(dx) / dt > 0.25) shedCycle(dx < 0 ? 1 : -1);
    });
  }

  aboutSec = new AboutSection({ version: VERSION, build: BUILD, credits: CREDITS, ownWork: OWN_WORK, store: safeStore,
    onReload: () => setTimeout(() => location.reload(), 600), onSound: () => sfx.ui('pop') });

  shell = new Shell({ root, art: { lugnut: BADGE_ART.lugnut, tyre: TAB_ART.tyre }, on: {
    onGear: () => { if (state === 'run' && !mpOn()) pauser.request('button'); else openGear('home'); },
    onGearClose: () => closeGear('x'),
    onRankRoad: () => openRankRoad(),
    onRoadClose: () => guard('sound', () => sfx.ui('pop')),
    onSettingsExit: (mode, why) => settingsModal.exit(why),
    onSound: () => sfx.ui('pop'),
    onSetting: (k, v) => onGearSetting(k, v),
    onResume: () => pauser.resume(),
    onRestart: () => { unpause(); closeGear(); touch.setMode('off'); cleanupRun(); if (!(daily && startDaily(daily.day))) startAim({ ...selection, seed: 0 }); },   // (closing the card makes the one sound)
    onQuit: () => { daily = null; unpause(); closeGear(); cleanupRun(); goReady(true); },
    onShed: () => openShed(),
    onMenu: () => openMenu(),
    onMenuPlay: () => menuGo('play'),
    onMenuShed: () => menuGo('shed'),
    onMenuMaps: () => menuGo('maps'),
    onMenuDaily: () => menuGo('daily'),
    onMenu1v1: () => menuGo('1v1'),
    onMenuSettings: () => menuGo('settings'),
    onMap: () => openOverlook(),
    onStance: (id) => {
      stance = id; touch.setStance(id); sfx.ui('pop'); haptics.play('ui', 0.4);
    },
    onRampTier: () => { const n = RAMP_LEVELS.length; chooseRamp((rampChoice + 1) % n); refreshRampButton(true); },
    onRampsToggle: () => {
      if (!selection || state !== 'aim') return;
      picks.ramps = !picks.ramps; savePicks(safeStore, picks);
      setRamps(selection.siteId, picks.ramps, null); selection.ramps = picks.ramps;
      sfx.thud(0.4); haptics.play('ui', 0.5); refreshRampButton(true);
    },
    onShedAction: () => shedAction(),
    onShedClose: () => closeShed(),
    onShedCycle: (d) => shedCycle(d),
    onShedCategory: (id) => shedCategory(id),
    onTune: (k, v) => onTune(k, v),
    onOverlookBack: () => closeOverlook(),
    onBiome: (id) => overlookBiome(id),
    onPin: (id) => overlookPick(id),
    onDaily: () => { pins.mesh.visible = false; startDaily(); },
    onMate: () => {
      pins.mesh.visible = false; state = 'lobby'; syncShell(); lobby.show('choose'); sfx.ui('pop');
    },
    onAgain: () => rollAgain(),
    onShare: () => { if (shareInfo) shareThrow(shareInfo).then((how) => shell.toast(how === 'download' ? 'Postcard saved' : how === 'none' ? 'Could not share' : 'Shared!', 1600)); sfx.ui('pop'); },
    onReplay: () => { if (!startBestBit()) { shell.toast('Nothing worth a replay this time', 1400); sfx.thud(0.2); } },
    onEndShed: () => {
      stopBestBit(); shell.hideEnd(); cleanupRun(); openShed();
    },
  } });
  shellM = new ShellMachine(SHELL.READY_HILLTOP);
  refreshWallet();
  shell.setStance(stance);

  bench = new Workbench();
  scene.add(bench.mesh);
  pins = new SpotPins();
  scene.add(pins.mesh);

  lobby = new Lobby({
    root, native: hasNativeLink(), tab: params.get('mp') === 'tab',
    onHost: () => mpHost(),
    onJoin: (ip) => mpJoin(ip),
    onLeave: () => mpLeave(''),
  });
  chat = new Chat({ root, onSend: (text) => (mpOn() ? mp.sendChat(text) : '') });

  // the old HUD's calls, as the shell's
  hud = {
    toast: (t, ms) => shell.toast(t, ms), hideToast: () => shell.hideToast(),
    award: (a) => shell.pop(a.label, a.points, { combo: a.combo }), hit: (label, pts, o) => shell.pop(label, pts, o || {}),
    update: (o) => shell.runUpdate(o.distance), reset: () => shell.runReset(),
    hideResult: () => shell.hideEnd(), replayMode: (on) => { shell.endCard.hidden = !!on || state !== 'result'; },
    setResultButtons: (list, note) => shell.setEndButtons(list, note),
    setCredits: () => refreshWallet(),
    show() {}, hide() {}, settle() {}, setCombo() {}, setBinocular() {}, setCamera() {}, setWatching() {}, setBestBit() {},
  };

  window.tyreBack = () => {
    if (shell.handleBack()) return true;
    if (menuOpen) return false;                        // (Back on the Main Menu: Android leaves, as from any app's home screen)
    if (chat.handleBack()) return true;
    if (lobby.handleBack()) return true;
    if (state === 'lobby') { lobby.hide(); goReady(true); return true; }
    if (state === 'shed') { closeShed(); return true; }
    if (state === 'overlook') { closeOverlook(); return true; }
    if (mpOn()) {
      const now = performance.now();
      if (now - backArmedAt < 2500) { mpLeave('You left the game'); return true; }
      backArmedAt = now;
      shell.toast('Back again to leave', 2200);
      return true;
    }
    if (pauser.request('back')) return true;          // (Back during my own run: pause, not skip)
    if (state === 'result') { if (bestBit.on) { stopBestBit(); return true; } rollAgain(); return true; }
    if (state === 'aim') return openMenu();            // (Back on the pad: the Main Menu; Back again there leaves)
    return false;
  };
  window.tyrePause = () => { pauser.request('background'); sfx.silence(); sfx.setVisible(false); music.setVisible(false); if (voice) voice.stop(); if (games) games.flush(); };
  state = 'title';
}

/** The ramp buttons beside the launch ramp (from Rank 3): where the ramp is on screen. */
const _rampV = new THREE.Vector3();

// ---------- dragging the launch ramp (1.34) ----------
// A touch on the launch ramp (or its handle) drags it, and the tyre on it, anywhere within 12 m of the spot's own pad
// that is clear of buildings, walls and fences (game/rampMove.js). While the finger moves only the ramp's mesh is moved
// (cheap, every frame) and the yellow path is worked out again; when it is let go the ramp is set down properly
// (shadows, loose stuff put away, grass). Not in two-player or the daily challenge (the same for everyone).
const rampOffsets = new Map();     // spot id -> { dx, dz } from its own pad, for this session
let rampDrag = null;               // { g0, x0, z0, blocked }
const rampScreen = { ok: false, q: new Float32Array(8), cx: 0, cy: 0 };
const _ceilQ = [], _rampQ = [];
/** The underside of whatever roof is over (x, z) (a tunnel, a bridge), or Infinity: for the ready view. */
function ceilingAt(x, z) {
  if (!props || !terrain) return Infinity;
  const n = props.queryColliders(x, z, 0.5, _ceilQ), g = terrain.groundHeightAt(x, z);
  let c = Infinity;
  for (let i = 0; i < n; i++) {
    const k = _ceilQ[i];
    if (k.type !== 'box' || !(k.hx > 0)) continue;
    const bottom = k.cy - k.hy;
    if (!(bottom > g + 2.5) || bottom >= c) continue;
    const cs = Math.cos(k.yaw || 0), sn = Math.sin(k.yaw || 0);
    const lx = (x - k.cx) * cs - (z - k.cz) * sn, lz = (x - k.cx) * sn + (z - k.cz) * cs;
    if (Math.abs(lx) <= k.hx && Math.abs(lz) <= k.hz) c = bottom;
  }
  return c;
}
const _chipXY = { x: 0, y: 0 };
function rampBlockers(x, z, r) { const n = props.queryColliders(x, z, r, _rampQ); _rampQ.length = n; return _rampQ; }
const groundOnly = (x, z) => terrain.groundHeightAt(x, z);
function rampMovable() { return state === 'aim' && !!site && !!stands[0] && !!rampSet && !mpOn() && !daily && !mpThrow && !spotLaunch && !worldBusy; }
/** Is this touch on my launch ramp or its handle (and not on the tyre, which keeps its flick)? */
function rampHit(x, y) {
  // (only while its handle is shown: in the first-time lessons, and below the rank that shows the ramp buttons, a touch
  // on the ramp is an ordinary aim)
  if (!rampMovable() || !rampScreen.ok || !(shell && shell.h && shell.h.rampButton)) return false;
  if (tyreScreen.ok && Math.hypot(x - tyreScreen.x, y - tyreScreen.y) < tyreScreen.r * 1.8 + 12) return false;
  const chip = shell.rampChipAt ? shell.rampChipAt(rampScreen.cx, rampScreen.cy) : rampScreen;           // (where it is drawn)
  if (Math.abs(x - chip.x) < 44 && Math.abs(y - chip.y) < 30) return true;           // the handle
  const q = rampScreen.q;
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = q[i * 2], yi = q[i * 2 + 1], xj = q[j * 2], yj = q[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The ramp's slope and handle on screen (for rampHit and the handle), each aim frame. */
function placeRampScreen() {
  rampScreen.ok = false;
  const st = stands[0];
  if (!rampMovable() || !st) return;
  const d = launchRampDef(site, aimYaw, site.launch, st.level);
  const sx = -d.dz, sz = d.dx, q = rampScreen.q;
  for (let i = 0; i < 4; i++) {
    const a = i < 2 ? 0 : d.L, s0 = (i === 1 || i === 2 ? 1 : -1) * d.W / 2, x = d.x + d.dx * a + sx * s0, z = d.z + d.dz * a + sz * s0;
    _rampV.set(x, terrain.heightAt(x, z), z).project(camera);
    if (_rampV.z > 1) return;
    q[i * 2] = (_rampV.x + 1) / 2 * innerWidth; q[i * 2 + 1] = (1 - _rampV.y) / 2 * innerHeight;
  }
  const a = d.L * 0.55, hx = d.x + d.dx * a, hz = d.z + d.dz * a;
  _rampV.set(hx, terrain.heightAt(hx, hz) + 0.3, hz).project(camera);
  if (_rampV.z > 1) return;
  rampScreen.cx = (_rampV.x + 1) / 2 * innerWidth; rampScreen.cy = (1 - _rampV.y) / 2 * innerHeight;
  rampScreen.ok = true;
}
/** Where a finger at (fx, fy) (0..1) meets the hill itself (not the ramps), as seen by `cam` (the camera as it was
 *  when the drag began: the real one follows the ramp, and a finger held still must not keep moving it). */
let dragCam = null;
function fingerOnGround(fx, fy, cam = camera) {
  cam.updateMatrixWorld();
  rayDir.set(fx * 2 - 1, 1 - fy * 2, 0.5).unproject(cam).sub(cam.position);
  return pickGround(cam.position, rayDir, groundOnly);
}
/** Stand my launch ramp (and the tyre on it) at (x, z): the mesh and the surface only, cheap enough for every move. */
function moveStandTo(x, z) {
  site.position.x = x; site.position.z = z;
  stands[0].site = site;
  rampSet.update(0, launchRampDef(site, aimYaw, site.launch, stands[0].level));
  standOnRamp();
  turnAim();
}
function onRampDrag(phase, fx, fy) {
  if (phase === 'start') {
    if (!rampMovable()) return;
    camera.updateMatrixWorld();
    if (!dragCam) dragCam = camera.clone(); else dragCam.copy(camera);
    const g0 = fingerOnGround(fx, fy, dragCam);
    if (!g0) return;
    rampDrag = { g0, x0: site.position.x, z0: site.position.z, blocked: false };
    rig.peek = true; turnAim();
    shell && shell.setRampChip && shell.setRampChip({ x: rampScreen.cx, y: rampScreen.cy }, true);
    sfx.ui('pop'); haptics.play('ui', 0.4);
    return;
  }
  if (!rampDrag) return;
  if (phase === 'move') {
    if (!rampMovable()) return;
    const g = fingerOnGround(fx, fy, dragCam);
    if (!g) return;
    const home = siteById(selection.siteId).position;
    const to = clampMove(home, rampDrag.x0 + g.x - rampDrag.g0.x, rampDrag.z0 + g.z - rampDrag.g0.z);
    const trial = { ...site, position: { x: to.x, y: site.position.y, z: to.z } };
    if (!rampClear(launchRampDef(trial, aimYaw, site.launch, stands[0].level), rampBlockers, groundOnly)) {
      if (!rampDrag.blocked) { rampDrag.blocked = true; sfx.thud(0.2); haptics.play('ui', 0.3); }     // (it will not go there: felt and heard)
      return;
    }
    rampDrag.blocked = false;
    moveStandTo(to.x, to.z);
    return;
  }
  // let go (or cancelled: back where it was)
  const d = rampDrag;
  rampDrag = null;
  rig.peek = false;
  if (!rampMovable()) {
    // (cut short: the game moved on mid-drag. The ramp goes back to where it was, and the next set-up builds it afresh)
    if (Math.hypot(site ? site.position.x - d.x0 : 0, site ? site.position.z - d.z0 : 0) > 0.05) {
      rampKey = '';
      if (state === 'aim' && site && stands[0] && rampSet) moveStandTo(d.x0, d.z0);
    }
    return;
  }
  if (phase === 'cancel') moveStandTo(d.x0, d.z0);
  const moved = Math.hypot(site.position.x - d.x0, site.position.z - d.z0) > 0.05;
  if (moved) {
    const home = siteById(selection.siteId).position;
    rampOffsets.set(selection.siteId, { dx: site.position.x - home.x, dz: site.position.z - home.z });
    setRamps(selection.siteId, !!selection.ramps, [{ site, aim: aimYaw, level: stands[0].level }]);
    standOnRamp();
    if (terrain.setAnchor) terrain.setAnchor(site.position.x, site.position.z);
    if (spot) solveSpot();
    sfx.thud(0.35); haptics.play('ui', 0.5);
  }
  turnAim();
}
/**
 * A moved launch ramp turned to a new aim must still stand clear (it was only checked at the aim it was dragged at):
 * swung into a building, a fence or a tree, it goes back to the spot's own pad (always clear), with a thud.
 */
let rampSwungAim = NaN, rampGoingHome = false;
function rampSwungClear() {
  if (rampDrag || rampGoingHome || !rampMovable() || aimYaw === rampSwungAim) return;
  rampSwungAim = aimYaw;
  if (!rampOffsets.has(selection.siteId)) return;
  if (rampClear(launchRampDef(site, aimYaw, site.launch, stands[0].level), rampBlockers, groundOnly)) return;
  const home = siteById(selection.siteId).position;
  rampOffsets.delete(selection.siteId);
  rampGoingHome = true;
  try {
    moveStandTo(home.x, home.z);
    setRamps(selection.siteId, !!selection.ramps, [{ site, aim: aimYaw, level: stands[0].level }]);
    standOnRamp();
    if (terrain.setAnchor) terrain.setAnchor(site.position.x, site.position.z);
    if (spot) solveSpot();
  } finally { rampGoingHome = false; }
  sfx.thud(0.3); haptics.play('ui', 0.4);
}
/** For checks: drag my launch ramp by (dx, dz) metres in the world, as a finger would (returns where it ended up). */
function dragRampBy(dx, dz) {
  if (!rampMovable()) return null;
  rampDrag = { g0: { x: 0, z: 0 }, x0: site.position.x, z0: site.position.z, blocked: false };
  const home = siteById(selection.siteId).position;
  const to = clampMove(home, site.position.x + dx, site.position.z + dz);
  const trial = { ...site, position: { x: to.x, y: site.position.y, z: to.z } };
  const ok = rampClear(launchRampDef(trial, aimYaw, site.launch, stands[0].level), rampBlockers, groundOnly);
  if (ok) moveStandTo(to.x, to.z);
  onRampDrag('end', 0, 0);
  return { ok, x: site.position.x, z: site.position.z };
}
function refreshRampButton(force = false) {
  if (!shell) return;
  if (state !== 'aim' || !site || !shell.h || !shell.h.rampButton) { if (force || !shell.rampBtn.hidden) shell.setRampButton(null); return; }
  const h = site.heading + aimYaw;
  _rampV.set(site.position.x + Math.cos(h) * 2.6, site.position.y + 0.6, site.position.z - Math.sin(h) * 2.6).project(camera);
  if (_rampV.z > 1) { shell.setRampButton(null); return; }
  const lv = stands[0] ? stands[0].level : rampChoice;
  shell.setRampButton({ x: (_rampV.x + 1) / 2 * innerWidth, y: (1 - _rampV.y) / 2 * innerHeight }, { tier: (RAMP_LEVELS[lv] || RAMP_LEVELS[0]).name, jumps: !!(selection && selection.ramps) });
}

/** ?go=aim or ?go=run: straight to a spot with a tyre and a deal of the loose stuff, without touching a menu. ?shell=... opens a shell state. */
function goShortcut() {
  // ?go=aim (or run) &site=trig &tyre=car &size=0 &rim=alloy &seed=7 &ramps &look=fire.rainbow,trail.comet
  // (?daily opens today's daily challenge; ?daily=2026-12-08 that day's)
  if (params.has('daily')) { const k = params.get('daily'); if (startDaily(/^\d{4}-\d{2}-\d{2}$/.test(k) ? k : dayKey())) return; }
  const go = params.get('go');
  if (go === 'aim' || go === 'run') {
    const look = {};
    for (const id of (params.get('look') || '').split(',')) { const c = cosmeticById(id); if (c) look[c.slot] = c.id; }
    const t = TYRES.find((x) => x.id === params.get('tyre')) || TYRES.find((x) => x.id === 'car');
    const sizeIndex = Math.max(0, Math.min(t.sizes.length - 1, params.get('size') | 0));
    const rimId = RIMS.some((r) => r.id === params.get('rim')) ? params.get('rim') : t.preferredRim;
    startAim({ tyreId: t.id, sizeIndex, rimId, siteId: params.get('site') || terrain.launchSites[0].id, seed: (params.get('seed') | 0) || 20251, ramps: params.has('ramps'), look });
    if (go === 'run') launch({ power: 0.8, aimYaw: 0, loft: 0.1, tilt: 0, yawOffset: 0, spin: 0.3 });
  } else {
    goReady(false);
    // (1.35: a plain launch opens on the Main Menu over the hill; ?menu=0 goes straight to the pad, for checks)
    if (!params.has('shell') && params.get('menu') !== '0') openMenu();
  }
  if (params.get('menu') === '1' && state === 'aim') openMenu();
  const sh = params.get('shell') || (go === 'garage' || go === 'shop' ? 'shed' : go === 'sites' ? 'overlook' : '');
  if (sh === 'shed') openShed();
  else if (sh === 'overlook') openOverlook();
  else if (sh === 'end') { launch({ power: 0.85, aimYaw: 0, loft: 0.05, tilt: 0, yawOffset: 0, spin: 0.6, style: 'roll' }); playOut(); }
  else if (sh === 'gear') openGear('home');
}
let previewSite = null;

/** Day or night: the night stage has its own sky, its own light (the tyre) and its own wildlife. */
let night = false;
function setNight(on) {
  on = !!on;
  if (on === night) return;
  night = on;
  sky.setNight(on);
  skyEnv.refresh();
  // (the ranges across the harbour are painted, not lit: dim them by hand)
  const far = scene.getObjectByName('distantSkyline');
  if (far && far.material && far.material.color) far.material.color.set(on ? 0x0b111c : 0xffffff);
  props.setNight(on);
  if (mayhem) mayhem.setNight(on);
}

function cleanupRun() {
  unpause();
  clearSpot();
  stopBestBit();
  bestBit.m = null;
  if (wheel) { scene.remove(wheel); disposeWheel(wheel); wheel = null; }
  if (aimPath) aimPath.hide();
  body = null; scoring = null;
  if (props) props.puppet = false;
  stopWatch();
  sfx.rolling(0, '', true); sfx.wind(0);
  particles.clear();
  if (mayhem) mayhem.end();
  tracks.clear();
  grass.clearTrail();
  heldOff.set(0, 0, 0); heldTarget.set(0, 0, 0); releaseOff.set(0, 0, 0);
  targets.reset();
  mpThrow = null; mpResult = null;
  clearTimeout(mpGoTimer);
  ghost.po.reset(); ghostAt.trail.clear(); ghostAt.k = NaN; ghost.events.flush(ghostLeftOver); ghost.events.reset(); ghost.whooshDue = false; ghost.jumped = false; ghost.has = false; ghost.moving = false; ghost.fire = false; ghost.wet = false; ghost.thrown = false; ghost.heldFor = 0; ghost.waiting = false;
  propSyncReset();
}

/** Get the hill ready for a throw from sel's spot. keep = the round is already under way (the second turn): leave the hill as it is. */
function prepareRound(sel, keep = false) {
  // every new roll, the loose stuff (drums, gas bottles, pumpkins...) is dealt out somewhere new; two players get the
  // same deal (the host's seed comes with the round), and the second turn of a round finds the hill as the first left it
  // (the second turn: what their turn left going, a fire spreading, a fuse, is still theirs until my own tyre leaves:
  // this phone goes on being told, and decides nothing for itself, while I aim)
  if (keep) { stopWatch(); mpThrow = null; if (mpTurns && mpOn()) props.puppet = true; } else { cleanupRun(); props.shuffle(Number.isFinite(sel.seed) && sel.seed ? sel.seed : newSeed(), sel.siteId); }
  selection = sel;
  hud.hideResult();
  if (shell) closeGear();
  leaveStudio();
  if (pins) pins.mesh.visible = false;
  spec = specFor(sel);
  myLook = lookItems(sel.look);
  const baseSite = siteById(sel.siteId);
  setNight(!!baseSite.night);
  // two players throwing together stand side by side, each on their own launch ramp: host on the left, joiner on the right
  // (taking turns, they share the one ramp)
  const mine = sideBySide() ? sideStep(baseSite, mp.isHost ? -1 : 1) : { ...baseSite, position: { ...baseSite.position } };
  // (1.34: where the player dragged the launch ramp to at this spot, kept for the session; not in two-player or the daily)
  const moved = !mpOn() && !daily ? rampOffsets.get(baseSite.id) : null;
  if (moved) { mine.position.x += moved.dx; mine.position.z += moved.dz; }
  const who = [{ site: mine, aim: 0, level: myRampLevel() }];
  if (sideBySide()) who.push({ site: sideStep(baseSite, mp.isHost ? 1 : -1), aim: 0, level: ghost.rl });
  setRamps(baseSite.id, !!sel.ramps, who);
  lastRampIndex = -1;
  if (!keep) {
    if (targets.site !== baseSite) targets.setSite(baseSite);
    targets.reset();
  }
  // the thrower stands on the platform of the launch ramp
  site = mine;
  site.position.y = terrain.heightAt(site.position.x, site.position.z);
  if (terrain.setAnchor) terrain.setAnchor(site.position.x, site.position.z);
}

const newSeed = () => 1 + Math.floor(Math.random() * 0x7ffffffe);

// ---------- the daily challenge ----------
// one throw a day, the same for everyone: the spot, tyre, size, ramps and the hill's deal all come from the date
let daily = null;           // today's plan while playing it (Again plays it again; changing tyre or spot leaves it)
function startDaily(key = dayKey()) {
  const plan = dailyPlan(key, DAILY_SITES, TYRES);
  const t = plan && TYRES.find((x) => x.id === plan.tyreId);
  if (!plan || !t || mpOn()) return false;
  daily = plan;
  startAim({ tyreId: plan.tyreId, sizeIndex: plan.sizeIndex, rimId: t.preferredRim, siteId: plan.siteId, seed: plan.seed, ramps: plan.ramps,
    look: wallet ? { ...wallet.look } : undefined });
  hud.toast(`Daily challenge · ${dayLabel(key)}`, 2200);
  sfx.ui('pop');
  return true;
}
function dailyButton() {
  if (mpOn()) return null;      // (1.35: from Rank 1, run 0)
  const key = dayKey(), plan = dailyPlan(key, DAILY_SITES, TYRES);
  if (!plan) return null;
  const d = loadDaily(safeStore, key), sName = siteName(plan.siteId), t = TYRES.find((x) => x.id === plan.tyreId);
  const sub = d.tries ? `Best today ${d.best}${d.streak > 1 ? ` · ${d.streak} days in a row` : ''}` : `${t ? t.name : ''} at ${sName}`;
  return { label: `Daily challenge · ${dayLabel(key)}`, sub };
}

/** Two players: the round starts (Session onStartAim), on this phone's hill. */
function mpStartAim({ siteId, ramps, mine, theirs, turns, myTurn, seed }) {
  daily = null;
  lobby.hide(); hud.hideToast && hud.hideToast();
  mpFlow = null;
  mpTurns = !!turns;
  mpLink();
  mpSel = { ...mine, siteId, ramps, seed };
  if (!mpTurns || myTurn) startAim(mpSel);
  else { prepareRound(mpSel); state = 'mpwatch'; }
  setGhost(theirs, siteId);
  lobby.status(null);
  if (mpTurns) { if (myTurn) hud.toast('You go first', 1800); else startWatch('They go first'); }
}

function startAim(sel, keep = false, spring = false) {
  // a spot in another area: build that hill first (the throw starts once it is up; a promise for __tyre)
  const want = sel && areaOfSite(sel.siteId);
  if (want && want !== areaId) return loadArea(want).then(() => { if (areaId === want) startAim(sel, false, false); });
  if (worldBusy) return;
  prepareRound(sel, keep);
  snapAmbience();
  veil();
  wheel = buildWheelMesh(spec);
  scene.add(wheel);
  aimYaw = 0;
  limits = throwLimits(spec);
  rig.mode = rig.mode || 'hilltop';
  // two players side by side: stand further back so the tyre next to yours is in view
  // (from the shed, the overlook or a finished run: the camera springs back from where it is, 0.55 s)
  rig.setAim(site, site.heading, spec.outerRadius, limits.releaseHeight, sideBySide() ? 4 : 0, !!spring && state !== 'boot' && state !== 'title');
  state = 'aim';
  clearSpot();
  if (shell) { shell.hideEnd(); syncShell(); }
  touch.setAimLimit(limits.maxAim || 35 * Math.PI / 180);
  touch.resetLean();
  touch.setAim(0);           // (fires onPose once, which places the held wheel)
  touch.setMode('aim');
  placeAimWheel();
}

/** The wheel spec for a selection: tyre, size, rim, and the pressure and wheel weights chosen in the garage. */
function specFor(sel) {
  const size = (TYRES.find((t) => t.id === sel.tyreId) || {}).sizes?.[sel.sizeIndex | 0];
  const psi = Number.isFinite(sel.psi) ? sel.psi : 1;
  const s = buildWheelSpec(sel.tyreId, sel.rimId, sel.sizeIndex, {
    pressureKPa: size && Number.isFinite(size.pressureKPa) ? size.pressureKPa * psi : undefined,
    weights: sel.weights || undefined,
  });
  s.visual = applyLook(s.visual, sel.look);      // the look bought in the shop: the picture only, never the physics
  // (the five shed wheels with a glTF model: drawn from it when it has loaded, render/wheelMesh.js; data/tyres.js says when)
  const st = sel.shedId ? shedTyre(sel.shedId) : null;
  s.model = st && st.id === sel.shedId && st.tyreId === sel.tyreId ? wheelModelFor(st.id, sel.rimId, lookItems(sel.look), st.look) : null;
  return s;
}

/** The aim changed: the launch ramp and the camera turn with it. */
function turnAim() {
  if (state === 'aim' && site) {
    swivelRamp(0, aimYaw);
    rampSwungClear();
    rig.turnAim(site, site.heading + aimYaw, spec.outerRadius, limits.releaseHeight, sideBySide() ? 4 : 0);
  }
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
  // where it is likely to go from here, held like this (a swipe's strength is not known yet: a good firm one)
  if (aimPath && state === 'aim' && !mpThrow) aimPath.request(spec, { ...throwParams, power: spotPower(), goal: spotAnswer && spot ? spot : null }, site);
  // tell the flick layer where the tyre is on screen (its rest pose, not the dragged one) and how big
  camera.updateMatrixWorld();
  tmpV.copy(basePos).project(camera);
  const sx = (tmpV.x + 1) / 2, sy = (1 - tmpV.y) / 2;
  tmpV.copy(basePos).addScaledVector(camera.up, spec.outerRadius).project(camera);
  const r = Math.abs((1 - tmpV.y) / 2 - sy);
  tyreScreen.x = sx * innerWidth; tyreScreen.y = sy * innerHeight; tyreScreen.r = Math.max(0.03, r) * innerHeight; tyreScreen.ok = true;
  if (shell && !shell.finger.hidden) shell.setFinger(tyreScreen);
}

/** The power a spot is aimed for: the player's own (1.24: picking a spot no longer picks the power). The slider's, or for a
 *  swipe a firm one (its strength is only known when it is let go; then that, see launch()). Also the yellow path's. */
function spotPower() { return spotSwipe != null ? spotSwipe : 0.85; }

/** What the spot's answer depends on besides the spot: the grip, the tyre, the power, the launch ramp's steepness and where
 *  it stands (not the aim it sets). */
function gripKey(p) {
  const r = (v, k = 200) => Math.round((v || 0) * k);
  const st = stands[0];
  return [spec && spec.name, spec && r(spec.mass, 10), r(p.loft), r(p.tilt), r(p.yawOffset), r(p.spin, 100), p.style || '', r(spotPower(), 100),
    st ? st.level : '', site ? `${r(site.position.x, 10)},${r(site.position.z, 10)},${r(site.heading, 1000)}` : ''].join('|');
}

/** The point on the hill under a screen point (layer fractions), or null (sky, or too far). */
function groundAt(fx, fy, out) {
  camera.updateMatrixWorld();
  rayDir.set(fx * 2 - 1, 1 - fy * 2, 0.5).unproject(camera).sub(camera.position).normalize();
  const o = camera.position, T = terrain;
  const below = (t) => o.y + rayDir.y * t < T.heightAt(o.x + rayDir.x * t, o.z + rayDir.z * t);
  let a = 0, t = 1;
  for (; t < 900; t += 0.5 + t * 0.03) { if (below(t)) break; a = t; }
  if (t >= 900) return null;
  let b = t;
  for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
  out.x = o.x + rayDir.x * b; out.z = o.z + rayDir.z * b; out.y = T.heightAt(out.x, out.z);
  return out;
}

/** The finger is on the hill (spot aiming): put the marker there and start working out the aim for it. */
function pickSpot(fx, fy, done) {
  if (state !== 'aim' || mpThrow || !site) return;
  // (a lift that is no use, or a gesture taken away: the marker where it last was gets its answer, never left pulsing)
  const settle = () => { if (done && spot && !spotJob && !spotAnswer) solveSpot(); };
  if (fx == null || fy == null) { settle(); return; }
  const p = groundAt(fx, fy, { x: 0, y: 0, z: 0 });
  if (!p) { if (done) { hud.toast('Touch the hill, not the sky', 1600); settle(); } return; }
  // (not on top of yourself: a spot behind or at your feet is no use)
  const dx = p.x - site.position.x, dz = p.z - site.position.z;
  if (Math.hypot(dx, dz) < 6) { if (done) { hud.toast('Further down the hill', 1600); settle(); } return; }
  // (worked out once the finger lifts: the camera turns with the aim, and would pull the hill out from under it)
  setSpot(p, done);
  if (done) sfx.ui('pop');
}

function setSpot(p, solve = true) {
  spot = { x: p.x, y: p.y, z: p.z };
  spotMarker.place(p.x, p.y, p.z);
  spotToldFar = false;
  spotPending = 0;
  if (solve) solveSpot();
  else { spotJob = null; spotAnswer = null; spotKey = ''; spotMarker.setState('solving'); }
}

/** The grip changed: the marker says so at once, and the aim is worked out again once it has settled (a slider being
 *  dragged would start it over every frame, review 1.24). A throw sent before then waits for it as usual. */
function spotChanged() {
  spotPending = performance.now() || 1;
  spotJob = null;                          // (its answer would be for the old grip: no pop, turn or message for it)
  if (spotMarker) spotMarker.setState('solving');
}

function solveSpot() {
  spotPending = 0;
  if (!spot || !site || !spec) return;
  spotToldFar = false;
  spotKey = gripKey(throwParams);
  spotAnswer = null;
  spotMarker.setState('solving');
  spotJob = aimSolver(spec, { ...throwParams, held: null }, site, terrain, spot, { maxAim: touch.aimLimit, ramp: spotRamp(), power: spotPower() });
}

/**
 * The launch ramp as the solver's copies see it: turned to each try's aim at the steepness it is now (what is drawn does
 * not move: the shape is swapped in only while a copy rolls, and put back before every pause). One shape per aim tried.
 */
function spotRamp() {
  const st = stands[0];
  if (!st || !rampSet) return null;
  const set = rampSet, level = st.level, from = st.site, shapes = new Map();
  let was = null;
  return {
    on(a) {
      if (set !== rampSet) return;
      let s = shapes.get(a);
      if (!s) { s = set.shapeFor(0, launchRampDef(from, a, from.launch, level)); if (shapes.size > 24) shapes.clear(); shapes.set(a, s); }
      const old = set.putShape(0, s);
      if (was === null) was = old;
    },
    off() { if (was !== null && set === rampSet) set.putShape(0, was); was = null; },
  };
}

function clearSpot() {
  spot = null; spotJob = null; spotAnswer = null; spotKey = ''; spotLaunch = null; spotSwipe = null; spotPending = 0;
  if (spotMarker) spotMarker.hide();
}

/** A few milliseconds of the solver each frame; when it has an answer, aim there. */
function spotWork(dt) {
  if (state !== 'aim' || mpThrow) return;  // (thrown, or locked in waiting for the other player: nothing to work out)
  if (spotPending && performance.now() - spotPending > 150) solveSpot();
  if (spotLaunch && !spotJob) solveSpot();  // (a throw is waiting: never leave it without a job)
  if (!spotJob) return;
  const t0 = performance.now(), budget = Math.max(5, Math.min(12, dt * 250));
  while (performance.now() - t0 < budget) {
    let r;
    try { r = spotJob.next(); } catch (e) { spotFailed(e); return; }
    if (r.done) { spotDone(r.value); return; }
  }
}

/** The solver broke (it never should): no answer, the marker says so, and a throw that was waiting goes as aimed. */
function spotFailed(e) {
  console.error(e);
  spotJob = null; spotAnswer = null; spotKey = gripKey(throwParams);
  if (spotMarker) spotMarker.setState('far');
  if (spotLaunch) { const f = spotLaunch; spotLaunch = null; spot = null; if (spotMarker) spotMarker.hide(); launch(f); }
}

function spotDone(ans) {
  spotJob = null; spotAnswer = ans;
  const good = ans.reached && ans.miss < 6;
  spotMarker.setState(good ? 'found' : 'far');
  touch.setAim(ans.aimYaw);
  if (good) { sfx.ui('pop'); hud.toast(`Locked on · flick about ${Math.round(spotPower() * 100)}%`, 1600); }
  else if (!spotToldFar) { spotToldFar = true; sfx.thud(0.3); hud.toast(ans.edge ? 'Too far round to aim at: as near as it gets' : ans.reached ? 'The hill pulls it away: as near as it gets' : ans.power < 0.99 ? 'Out of reach at this power: throw harder' : 'Out of reach: aiming as near as it gets', 2600); }
  if (spotLaunch) { const f = spotLaunch; spotLaunch = null; launch(f); }      // (the throw that was waiting for it)
}

/** The answer for the spot, finishing the work now if it is not done (the throw cannot wait for it). */
function spotFinish() {
  if (!spot) return null;
  if (!spotJob && !spotAnswer) solveSpot();
  if (spotJob) { for (;;) { let r; try { r = spotJob.next(); } catch (e) { spotFailed(e); break; } if (r.done) { spotDone(r.value); break; } } }
  return spotAnswer;
}

function launch(f) {
  if (state !== 'aim' || mpThrow || spotLaunch) return;
  // a swipe aimed at a spot: its strength is known now; much softer or harder than the aim was worked out for, the aim
  // is worked out again for it (below: the throw waits a few frames for it). (review 1.24)
  if (spot && f && Number.isFinite(f.power) && Math.abs(f.power - spotPower()) > 0.1) spotSwipe = f.power;
  // aiming at a spot whose answer is still being worked out: the throw is locked in and goes when it comes (a few frames;
  // working it all out now would freeze the screen)
  if (spot && (spotJob || !spotAnswer || spotKey !== gripKey(throwParams))) {
    if (!spotJob || spotKey !== gripKey(throwParams)) solveSpot();     // (a job still working for an old grip is started over)
    spotLaunch = f || {};
    touch.setMode('off'); rig.windUp(0);
    sfx.ui('pop'); haptics.play('ui', 0.5);
    hud.toast('Lining it up…', 1500);
    return;
  }
  touch.setMode('off');
  rig.windUp(0);
  spotPending = 0;
  if (aimPath) aimPath.hide();
  const params = { ...throwParams, ...f, held: null };
  // aiming at a spot: the aim worked out for it; the power is the player's own (1.24)
  const ans = spotFinish();
  if (ans) { params.aimYaw = ans.aimYaw; params.goal = { x: spot.x, z: spot.z }; }
  runRampLevel = stands[0] ? stands[0].level : RAMP_NORMAL;
  if (mpOn()) {
    // two players: hold the tyre until the other player has thrown too, then both go together
    mpThrow = params;
    mp.throwNow();                 // (taking turns, this releases it straight away)
    if (mpTurns) {
      if (state === 'aim') { mpThrow = null; touch.setMode('aim'); }      // not my turn after all
      return;
    }
    if (state === 'aim' && mpThrow) {
      hud.toast('Locked in!', 1500);
      lobby.status('Waiting for their throw', true);
    }
    return;
  }
  release(params);
}

function release(params) {
  if (state !== 'aim') return;
  mpThrow = null;
  // the other phone is told where the tyre is at the moment it leaves the hand (held updates are 250 ms apart: without
  // this the watcher would see it start to move before it was thrown), and again on the first frame of the run
  if (mpOn()) { mpSendAcc = 1e9; mpStream(0); mpSendAcc = 1e9; }
  body = new TyreBody(spec);
  // (my tyre is away: from here my phone decides what happens on the hill. What is still burning from their turn
  // goes on burning, and I score nothing for it)
  if (props.puppet) { props.puppet = false; props.disownFires(); }
  if (mpOn() && mpTurns) { mpTap.reset(); mpAnimalsAt = 0; body.onPropContact = mpTapFn; }      // (the watcher's hill is told what this tyre touches)
  if (spotMarker) spotMarker.hide();
  const info = body.applyThrow({ ...params, position: site.position, heading: site.heading, terrain });
  body.goal = params.goal && Number.isFinite(params.goal.x) && Number.isFinite(params.goal.z) ? { x: params.goal.x, z: params.goal.z } : null;
  // hand over from where the finger had it to where the physics starts, without a visible pop
  releaseOff.copy(wheel.position).sub(body.position);
  scoring = new Scoring({ tyreSpec: spec, site, onAward: null });
  wallHitAt = -1e9;
  tape.clear(); bestBit.m = null;
  scoring.start();
  if (scoring.setThrow) scoring.setThrow(params, info);
  body.onEvent = onBodyEvent;
  props.onEvent = onPropEvent;
  runTime = 0; endTimer = -1; finished = false; runEnd.reset(); edgeToldThisRun = false; lastGroundId = ''; wasOnGround = false;
  trailAcc.mine = 0;
  mayhem.begin(body, spec, myLook);
  if (site.night) mayhem.ignite('night', true);          // (somebody has put a match to it: it is the only light there is)
  paid = false;
  state = 'run';
  lastThrow = { style: params.style || stance, snap: !!params.snap, wobble: !!params.wobble };
  countThrow();
  hud.reset();
  touch.setMode('run');
  if (wheel) wheel.visible = true;
  syncShell();
  sfx.whoosh(params.power);
  haptics.play('throw', params.power);
  voice.load(); voice.newThrow(); sheepLook = 0;
  voice.launched(params.power);           // a hard throw: "Sent it!"
  rig.launchKick(0.4 + 0.6 * (params.power || 0));        // the view widens for a moment as the tyre goes
  timeFx.reset(); bigAirSlow = false; if (speedLines) speedLines.reset();
  rig.hilltopEye = spotterEye(site.heading + (params.aimYaw || 0));
  const kmh = (info.speed * 3.6).toFixed(0), deg = Math.round(info.loft * 180 / Math.PI);
  const verb = deg >= 20 ? 'Lobbed' : Math.abs(params.tilt || 0) > 1 ? 'Spun' : 'Bowled';
  hud.toast(`${verb}: ${kmh} km/h`, 1400);
  if (mpOn()) lobby.status(null);
}

/** Where the spotter stands once a tyre is away: the front edge of the launch platform, where the whole run can be seen. */
function spotterEye(h) {
  const r0 = rampSet && rampSet.ramps[0];
  return spotterPoint(site, h, r0 && r0.launch ? r0.P : 0, (x, z) => terrain.heightAt(x, z), new THREE.Vector3());
}

function award(a) {
  if (!a) return;
  hud.award(a);
  if (!a.own) sfx.forAward(a.kind);      // (things that bring their own award make their own noise: see mayhem.js)
  if (a.combo > 1 && scoring) sfx.comboNote(scoring.comboCount);      // a chain: a chime a semitone higher each hit
  music.bump(a.points >= 500 ? 'big' : 'small');
  mpEvent({ e: 'a', kind: String(a.kind || '').slice(0, 24), label: String(a.label || '').slice(0, 60), pts: Math.round(+a.points || 0), combo: a.comboText ? String(a.comboText).slice(0, 24) : '', cc: a.combo > 1 && scoring ? Math.min(60, scoring.comboCount | 0) : 0, own: a.own ? 1 : 0 });
}

/** Tell the other phone something happened to my tyre, stamped with my clock so it plays at the right moment there. */
function mpEvent(ev) {
  if (!mpOn() || state !== 'run') return;
  ev.k = Math.round(mpClock);
  mp.sendEvent(ev);
}

/** Taking turns: what my tyre has touched since the last time, for the watcher's hill to feel too. */
function mpContacts() {
  const c = mpTap.take();
  if (!c || !mpOn()) return;
  const per = REC * MAX_RECS;
  for (let i = 0; i < c.length; i += per) { propSync.sent++; mp.sendEvent({ e: 'c', k: Math.round(mpClock), c: i === 0 && c.length <= per ? c : c.slice(i, i + per) }); }
}

/** Taking turns: something on my hill broke (my tyre did it, or what my tyre set off): the watcher's hill is told. */
function mpOutcome(type, data) {
  if (!mpTurns || !mpOn() || !(state === 'run' || state === 'mpwait' || state === 'result')) return;
  const o = outcomeOf(type, data);
  if (!o) return;
  mpContacts();                      // (the push that broke it goes first)
  o.e = 'o'; o.k = Math.round(mpClock);
  mp.sendEvent(o);
}

/** Something that changes the game (a hoop taken): act on it when my picture of their tyre gets to that
 *  moment, or at once if it does not say when it was. */
function ghostWhen(ev) {
  if (!ghost.wheel || !ghost.events.push(ev)) ghostPlayEvent(ev);
}

/** The round moved on with something still waiting for the picture: a hoop they took stays taken; the rest is dropped. */
function ghostLeftOver(ev) { if (ev.e === 'h') targets.markTaken(ev.id, true); else if (ev.e === 'o') applyOutcome(props, ev, propSync); }

/** Play their events that the picture has now reached. Watching (their turn), they are seen and heard in full. */
function ghostPlayEvent(ev, lateMs = 0) {
  if (ev.e === 'h') { targets.markTaken(ev.id, true); return; }
  // what their tyre did to the hill (taking turns): felt here by the same things, and what broke there breaks here
  // (contacts, the animals and the plane belong to the moment their tyre is away and I have a picture of it; what
  // broke is acted on whenever it arrives)
  ghostAt.x = ghost.position.x; ghostAt.z = ghost.position.z; ghostAt.vx = ghost.velocity.x; ghostAt.vz = ghost.velocity.z;
  if (hillEvent(props, ev, watch === 'run' && ghost.has, ghostAt, propSync, lateMs)) return;
  if (!watch) return;                                // side by side, their noises would be mistaken for mine
  sfx.at(ghost.position.x, ghost.position.y, ghost.position.z);      // (heard from where their tyre is)
  try {       // (whatever goes wrong in here, the place is given back: a sound left "placed" would be heard from far away)
  if (ev.e === 'b') {
    sfx.thud(ev.i);
    if (ev.h > 0.5) rig.addShake(Math.min(0.5, ev.h * 0.04));
    if (ev.h > 0.8) rig.land(Math.min(1, ev.h / 8));       // (the view dips with a hard landing; turning only, so fine to watch)
    const p = ghost.position, g = ev.g;
    const col = g === 'mud' ? 0x5a4630 : g === 'paddy' ? 0xb8c4b0 : g === 'sand' ? 0x2e2b2a : g === 'ash' ? 0x4a3e3a : g === 'gravelRoad' ? 0xb8ab90 : g === 'sealedRoad' ? 0x9a9a9a : g === 'water' ? 0xe6f4ff : 0x6f9a3c;
    particles.emit(Math.round(Math.min(40, 6 + ev.h * 8)), p.x, terrain.heightAt(p.x, p.z) + 0.05, p.z, ghost.velocity.x * 0.25, 1.2, ghost.velocity.z * 0.25, 1.6 + ghost.spec.outerRadius, col, 1.0, 0.6, 2);
    lookPuff(ghost.look, p.x, terrain.heightAt(p.x, p.z), p.z, ghost.velocity.x, ghost.velocity.z, ev.h);
  } else if (ev.e === 's') {
    sfx.splash(Math.min(1, Math.max(0, +ev.i || 0)));
    if (!ev.q) hud.toast('Splash!', 1200);
    else { const p = ghost.position; particles.emit(30, p.x, terrain.heightAt(p.x, p.z) + 0.1, p.z, ghost.velocity.x * 0.25, 2.5, ghost.velocity.z * 0.25, 2.5, 0xc8d4c0, 1.1, 1, 0.9); }
  }
  else if (ev.e === 'r') { sfx.clang(ev.i); rig.addShake(0.4); }
  else if (ev.e === 'd') endSay(ev.w);
  else if (ev.e === 'a') { hud.hit(ev.label, ev.pts, { combo: ev.combo }); if (!ev.own) sfx.forAward(ev.kind); if (ev.cc > 1) sfx.comboNote(ev.cc); music.bump(ev.pts >= 500 ? 'big' : 'small'); }
  } finally { sfx.here(); }
}

function onBodyEvent(type, data) {
  if (!scoring) return;
  if (type === 'bounce' || type === 'impact') mpFlag |= FL.IMPACT;      // the next update says so, and goes at once
  if (body) sfx.at(body.position.x, body.position.y, body.position.z);
  try {
  if (type === 'bounce') {
    const h = data.height || 0;
    const thud = Math.min(1, 0.2 + h / 3) * Math.min(1.5, Math.sqrt(spec.mass / 15));
    sfx.thud(thud);
    haptics.play('land', thud);
    mpEvent({ e: 'b', i: +thud.toFixed(2), h: +Math.min(50, h).toFixed(1), g: data.ground && data.ground.id || '' });
    if (h > 0.5) rig.addShake(Math.min(0.6, h * 0.05 * Math.sqrt(spec.mass / 20)));
    if (h > 0.8) rig.land(Math.min(1, h / 8));             // the view dips and springs back (render/punch.js)
    dustBurst(Math.min(40, 6 + h * 8), data.ground);
    lookPuff(myLook, body.position.x, terrain.heightAt(body.position.x, body.position.z), body.position.z, body.velocity.x, body.velocity.z, h);
  } else if (type === 'impact') {
    rig.addShake(Math.min(0.8, (data.speed || 1) * 0.06));
    if (scoring && isWallHit(data.kind, data.speed || 0)) wallHitAt = scoring.time;
    if (data.kind === 'edgeWall' && (data.speed || 0) > 1.5) {
      // the wall round the edge of the map: a heavy thud (heard by the other phone as a hard landing), once a note
      const i = Math.min(1, 0.35 + (data.speed || 0) / 14);
      sfx.thud(i); haptics.play('land', i);
      mpEvent({ e: 'b', i: +i.toFixed(2), h: 0, g: 'rock' });
      if (state === 'run' && !edgeToldThisRun) { edgeToldThisRun = true; hud.toast('The edge of the map: no way through', 1600); }
    }
  } else if (type === 'splash') {
    sfx.splash(Math.min(1, (data.speed || 3) / 10));
    mpEvent({ e: 's', i: +Math.min(1, (data.speed || 3) / 10).toFixed(2) });
    const p = body.position;
    particles.emit(80, p.x, terrain.waterLevel + 0.1, p.z, body.velocity.x * 0.2, 3 + (data.speed || 3) * 0.5, body.velocity.z * 0.2, 4, 0xe6f4ff, 1.4, 1, 0.8);
    particles.emit(6, p.x, terrain.waterLevel + 0.05, p.z, body.velocity.x * 0.1, 2, body.velocity.z * 0.1, 1.2, 0xe6f4ff, 0.9, 0.6, 1, FX.splash, 1.5 + spec.outerRadius);
    hud.toast('Splash!', 1200);
  } else if (type === 'rimStrike') {
    // the tyre bottomed out on its rim: a hard metallic hit
    sfx.clang(Math.min(1, 0.4 + (data.speed || 3) / 12));
    haptics.play('clang', 1);
    mpEvent({ e: 'r', i: +Math.min(1, 0.4 + (data.speed || 3) / 12).toFixed(2) });
    rig.addShake(0.5);
    hud.toast('Rim strike!', 900);
  } else if (type === 'toppled') {
    if (state === 'run') hud.toast('Down she goes…', 1200);      // (not over the result card or its replay: the tyre can fall over after the run ends)
  }
  award(scoring.onBodyEvent(type, data));
  } finally { sfx.here(); }
}

// Where sounds are heard from: on the line from what is being looked at to the camera, never more than EAR metres
// from it. The hilltop camera can be half a kilometre from the tyre; the tyre's own sounds must not fade with it.
const EAR = 8;
function placeEar() {
  camera.updateMatrixWorld();
  const c = camera.position, e = camera.matrixWorld.elements;
  const dx = c.x - focus.x, dy = c.y - focus.y, dz = c.z - focus.z;
  const d = Math.hypot(dx, dy, dz), k = d > EAR ? EAR / d : 1;
  let rx = e[0], rz = e[2];
  const rl = Math.hypot(rx, rz);
  if (rl > 1e-4) { rx /= rl; rz /= rl; } else { rx = 1; rz = 0; }
  sfx.listener(focus.x + dx * k, focus.y + dy * k, focus.z + dz * k, rx, rz);
}

// The sound of the place (audio/ambience.js): the breeze always, the sea as loud as the coast is near the camera
// (looked for twice a second), and a sheep nearby calling out now and then. Quiet while paused.
const sheepCalls = new SheepCalls();
let seaK = 0, seaWant = 0, seaProbe = 0, seaSnap = true;
function ambienceFrame(dt) {
  const on = !pauser.paused && !document.hidden;
  const c = camera.position;
  if ((seaProbe -= dt) <= 0 && terrain) { seaProbe = 0.5; seaWant = seaNear(heightAtFn, c.x, c.z, terrain.waterLevel); }
  if (seaSnap) { seaK = seaWant; seaSnap = false; } else seaK += (seaWant - seaK) * (1 - Math.exp(-1.5 * dt));
  sfx.ambience(dt, seaK, on);
  const a = props && props.animals ? sheepCalls.update(on ? dt : 0, props.animals.list, c.x, c.z, settings.ambience) : null;
  if (a) { sfx.at(a.x, (a.cy || terrain.heightAt(a.x, a.z)) + 0.5, a.z); try { sfx.ambientBaa(settings.ambience); } finally { sfx.here(); } }
}
/** A new place (another spot, or the camera jumped): the sea is heard as it is there at once, not faded across. */
function snapAmbience() { seaProbe = 0; seaSnap = true; }

// A camera cut (a new spot, Again, the replay starting or ending) comes up out of a dark veil instead of jumping
// (rule 21: only its opacity moves). It goes on at once and starts to lift two frames later, so a slow first frame
// at a new place is hidden behind it rather than half-faded.
// It counts as a change of light (rule 16): never more than one dark cut in VEIL_GAP ms (taps in a row get the plain
// cut), and with screen flashes off or motion reduced it is half as dark.
const VEIL_GAP = 400;
let veilEl = null, veilFrames = 0, veilAt = -1e9;
function veil() {
  const now = performance.now();
  if (now - veilAt < VEIL_GAP) return;
  veilAt = now;
  if (!veilEl) { veilEl = document.createElement('div'); veilEl.className = 'tr-veil'; document.body.appendChild(veilEl); }
  const soft = !(settings.flashes > 0) || settings.motion < 0.5 || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  veilEl.classList.toggle('is-soft', soft);
  veilEl.classList.remove('is-going'); veilEl.classList.add('is-on'); veilFrames = 2;
}
function veilFrame() {
  if (veilFrames > 0 && --veilFrames === 0 && veilEl) { veilEl.classList.remove('is-on'); veilEl.classList.add('is-going'); }
}

function onPropEvent(type, data) {
  if (baked && data && Number.isFinite(data.x) && Number.isFinite(data.z)) {
    baked.markAt(data.x, data.z);
    // (wait until what was knocked flying has come down, or its shadow is baked where it was in the air)
    bakeWait = Math.max(bakeWait, 1.5);
  }
  sfx.at(data.x, data.y, data.z);            // (heard from where it happened; no place given: heard in the middle)
  try { propEvent(type, data); } finally { sfx.here(); }
}

function propEvent(type, data) {
  // (hits by the stand-in for the other player's tyre are heard, not scored)
  const mine = !puppetOn && !props.puppet && !data.told;      // (told: the other phone said it happened; it is theirs)
  musicFor(type, data);
  if (mine) {
    mpOutcome(type, data);
    const co = calloutForEvent(type, data);
    if (co && state === 'run') voice.say(co);       // through the fence, the letterbox, a sheep
    if (!scoring) return;
    award(scoring.onPropEvent(type, data));
  }
  if (mine) {
    // a hard hit is felt in the hand, and for a moment the game nearly stops (the biggest hits the longest). Before
    // the mayhem code, which keeps most events to itself.
    const feel = impactFeel(type, data);
    if (feel) { if (feel.stop) timeFx.hitStop(feel.stop); haptics.play(type === 'stuff' && data.what === 'clang' ? 'clang' : 'hit', impactBuzz(feel, data)); }
  }
  // wood that breaks throws splinters (the painted ones, in the timber's colour), whoever broke it
  if ((type === 'postSnap' || type === 'gateBurst' || type === 'treeFelled') && Number.isFinite(data.x) && Number.isFinite(data.z)) {
    const y = Number.isFinite(data.y) ? data.y : terrain.heightAt(data.x, data.z) + 0.6;
    particles.emit(type === 'treeFelled' ? 10 : 6, data.x, y, data.z, 0, 3.2, 0, 4, 0x9c8461, 1.1, 1, 0.9, FX.splinters, type === 'treeFelled' ? 1.4 : 0.8);
  }
  if (mayhem.onEvent(type, data, mine)) return;
  if (/sheep/i.test(type)) sfx.baa(); else if (/cow/i.test(type)) sfx.moo();
  else if (/wire/i.test(type)) sfx.twang(/break/i.test(type) ? 1 : 0.6);
  else if (/post|snap/i.test(type)) sfx.crack(0.8);
}

// dust and grass kicked up behind the tyre while it rolls fast on the ground (also in fastForward, so a check sees it)
function rollDust(dt) {
  const st = body.stats;
  if (st.airborne || st.speed <= 4 || body.submerged) return;
  dustAcc += dt * st.speed * 0.9;
  if (dustAcc > 1) { dustBurst(Math.floor(dustAcc), body.ground); dustAcc %= 1; }
}

const NO_GROUND = {}, GRASSY = /pasture|grass|long|scrub/;
/** The ground as this place calls it (Kumano's pasture is rice stubble): the area's look.groundNames, else its own. */
function placeGround(g) {
  const names = terrain && terrain.look && terrain.look.groundNames, n = g && names && names[g.id];
  return n || g;
}
function dustBurst(n, ground) {
  if (!body) return;
  // kicked up behind the tyre: from just behind the contact patch, thrown back and up by the tread, more the faster
  // it goes; on grass, torn grass with the dirt (the particles are a picture only: nothing here touches the run)
  const g = ground || body.ground || NO_GROUND, p = body.position, v = body.velocity, R = spec.outerRadius;
  const sp = Math.hypot(v.x, v.z) || 1, bx = -v.x / sp, bz = -v.z / sp;
  const x = p.x + bx * R * 0.85, z = p.z + bz * R * 0.85, y = terrain.heightAt(x, z) + 0.05;
  const kick = Math.min(sp, 25), up = 1.0 + kick * 0.07, back = kick * 0.12;
  const id = g.id || '';
  const grassy = !id || GRASSY.test(id);
  const col = id === 'mud' ? 0x5a4630 : id === 'paddy' ? 0xb8c4b0 : id === 'sand' ? 0x2e2b2a : id === 'ash' ? 0x4a3e3a : id === 'gravelRoad' ? 0xb8ab90 : id === 'sealedRoad' ? 0x9a9a9a : id === 'water' ? 0xe6f4ff : grassy ? 0xb89a6a : 0x6f9a3c;
  const k = Math.max(1, Math.round(n));
  particles.emit(k, x, y, z, v.x * 0.1 + bx * back, up, v.z * 0.1 + bz * back, 0.8 + R, col, 0.9, 0.8, 2);
  // (the painted puff, in the ground's own colour; clods of it when it is soft or the kick is hard)
  particles.emit(Math.ceil(k / 3), x, y, z, v.x * 0.06 + bx * back * 0.5, up * 0.7, v.z * 0.06 + bz * back * 0.5, 0.6 + R, col, 1.0, 0.25, 2.2, FX.dust, 0.45 + R * 0.4);
  if (id === 'mud' || kick > 12) particles.emit(Math.ceil(k / 4), x, y, z, v.x * 0.1 + bx * back, up * 1.4, v.z * 0.1 + bz * back, 0.6 + R, col, 0.8, 1, 0.8, FX.clods, 0.35 + R * 0.3);
  if (grassy) particles.emit(k + 1, x, y + 0.05, z, bx * back * 0.7, up * 1.15, bz * back * 0.7, 1 + R, 0xb4e05a, 1.2, 0.45, 1.6);
}

// ---------- the look's effects (data/cosmetics.js): a trail behind a fast tyre, a burst of colour on a big landing ----------
/** The trail a bought look leaves behind a fast tyre (a stock look has none). which: 'mine' | 'ghost'. */
function lookTrail(items, pos, vel, speed, R, dt, which) {
  const c = trailOf(items);
  if (!c || !(speed > 5)) { trailAcc[which] = 0; return; }
  trailAcc[which] += dt * Math.min(40, speed * 2.2) * (c.big ? 1.6 : 1);
  const back = (R * 0.9) / Math.max(1, speed);
  while (trailAcc[which] >= 1) {
    trailAcc[which] -= 1;
    particles.emit(1, pos.x - vel.x * back, pos.y - R * 0.4, pos.z - vel.z * back, vel.x * 0.08, c.float ? 0.9 : 0.3, vel.z * 0.08,
      c.big ? 0.9 : 0.5, trailColour(items, elapsed, trailN++), c.big ? 1.3 : 0.9, c.float ? -0.15 : c.sparks ? 1 : 0.15, 1.4);
  }
}

/** A big landing, in the look's colours (on top of the dirt). */
function lookPuff(items, x, y, z, vx, vz, h) {
  const cols = puffColours(items);
  if (!cols || !(h > 1)) return;
  const n = Math.ceil(Math.min(48, 8 + h * 5) / cols.length);
  for (let i = 0; i < cols.length; i++) particles.emit(n, x, y + 0.1, z, vx * 0.2, 2.6, vz * 0.2, 3.2, cols[i], 1.2, 0.5, 1.6);
}

/** Credits for the run that just finished (once), shown on the result card. */
function payout(total, opts, extra = 0) {
  if (paid) return 0;
  paid = true;
  const n = creditsFor(total, opts) + Math.max(0, Math.round(extra) || 0);
  wallet.earn(n);
  refreshWallet();
  return n;
}

// ---------- the best bit, again ----------
/** Play the run's best moment back (from the result card, or __tyre.bestBit()). Returns false if there is none. */
function startBestBit() {
  const m = bestBit.m;
  if (state !== 'result' || !m || !body || !wheel || bestBit.on) return false;
  bestBit.on = true; bestBit.t = m.t0; bestBit.fired = false;
  replayCamera(m, tape, heightAtFn, bestBit.cam);
  tape.sample(bestBit.t, bestBit.pos, null);
  // (rule 9: the smoothing starts where it should be, not where the result card's camera was)
  bestBit.look.set(bestBit.pos.x, bestBit.pos.y, bestBit.pos.z);
  // motion set to reduced (or the phone asks for less): the camera stands still beside the hit and only turns to
  // follow the tyre (rule 16); otherwise it travels alongside the tyre
  bestBit.calm = !(settings.motion >= 0.5);
  if (bestBit.calm) {
    // (well back, CALM_BACK times as far and higher, so the tyre crosses a small part of the view)
    const c = bestBit.cam, h = c.hit, w = bestBit.want, d = CAM_SIDE * CALM_BACK;
    w.x = h.x + c.sx * d; w.z = h.z + c.sz * d;
    w.y = Math.max(h.y, terrain.heightAt(h.x, h.z)) + CAM_UP * CALM_BACK;
    w.y = Math.max(w.y, terrain.heightAt(w.x, w.z) + CAM_CLEAR);
  } else cameraAt(bestBit.cam, bestBit.pos, bestBit.t, heightAtFn, bestBit.want);
  bestBit.eye.set(bestBit.want.x, bestBit.want.y, bestBit.want.z);
  hud.replayMode(true, m.label);
  veil(); snapAmbience();
  sfx.whoosh(0.5);                                                      // (rule 15: the tap is answered at once)
  return true;
}

/** Back to the result card (the clip ended, Skip, Android back, or the run was thrown away). */
function stopBestBit() {
  if (!bestBit.on) return;
  bestBit.on = false;
  if (body && wheel) { wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion); }
  hud.replayMode(false);
  veil(); snapAmbience();
}

const heightAtFn = (x, z) => terrain.heightAt(x, z);      // (made once: no closure per frame, rule 10)
/** One frame of the clip: the tyre's mesh (not its body) where it was then, and the camera beside its path. */
function bestBitFrame(rdt) {
  const m = bestBit.m, B = bestBit;
  B.t += rdt * replaySpeed(B.t, m.t);
  tape.sample(B.t, B.pos, B.q);
  wheel.position.set(B.pos.x, B.pos.y, B.pos.z);
  wheel.quaternion.set(B.q.x, B.q.y, B.q.z, B.q.w);
  deform.active = false; updateWheelDeform(wheel, deform);
  if (!B.calm) cameraAt(B.cam, B.pos, B.t, heightAtFn, B.want);
  const ke = 1 - Math.exp(-8 * rdt), kl = 1 - Math.exp(-(B.calm ? 3 : 16) * rdt);   // (rule 9; calm: the view turns slowly)
  B.eye.x += (B.want.x - B.eye.x) * ke; B.eye.y += (B.want.y - B.eye.y) * ke; B.eye.z += (B.want.z - B.eye.z) * ke;
  const g = terrain.heightAt(B.eye.x, B.eye.z) + 0.6;
  if (B.eye.y < g) B.eye.y = g;                                          // (eased, it can cut a corner into a bank)
  camera.position.copy(B.eye);
  if (camera.fov !== 45) { camera.fov = 45; camera.updateProjectionMatrix(); }   // (the rig sets its own every frame: a hilltop zoom is a few degrees)
  B.look.x += (B.pos.x - B.look.x) * kl; B.look.y += (B.pos.y - B.look.y) * kl; B.look.z += (B.pos.z - B.look.z) * kl;
  camera.lookAt(B.look);
  focus.copy(wheel.position); shadowTarget.copy(wheel.position);
  if (!B.fired && B.t >= m.t) { B.fired = true; bestBitHit(m, B.pos); }
  if (B.t >= m.t1) { sfx.ui('pop'); stopBestBit(); }                    // (rule 15: the card coming back is heard too)
}

/** The moment itself, again: what it broke stays broken, so its burst and its sound are played once more. */
function bestBitHit(m, p) {
  const bang = /boom|bang|blew|went off|explo|firework|kaboom/i.test(m.label + ' ' + m.kind);
  sfx.at(p.x, p.y, p.z);
  try { if (bang) sfx.play('boom', 1); else sfx.forAward(m.kind, 1); } finally { sfx.here(); }
  const y = terrain.heightAt(p.x, p.z) + 0.3;
  if (bang) {
    particles.emit(28, p.x, y + 0.5, p.z, 0, 5, 0, 6, 0xff9a2e, 1.6, 0.2, 1.2);
    particles.emit(18, p.x, y + 0.5, p.z, 0, 3, 0, 4, 0x4a4440, 2.2, -0.1, 2.2);
  } else particles.emit(16, p.x, y, p.z, 0, 3, 0, 4, 0x8a6f4a, 1.1, 0.6, 1.4);
  haptics.play('hit', 0.6);
}

function finishRun() {
  if (state !== 'run' || finished) return;
  unpause();
  finished = true;
  state = 'result';
  // (however it ended: Skip and Android's Back come straight here; see runEnds)
  if (body && !body.waterState) body.settle();
  sfx.rolling(0, '', true); sfx.wind(0);
  const result = scoring.finish(body.stats);
  if (rampsTakeMedals(selection && selection.ramps, site, runRampLevel)) result.medals = [];      // (ramps on: points and credits, no medals)
  lastResult = result;
  const tyre = TYRES.find(t => t.id === selection.tyreId);
  if (mpOn()) {
    // two players: report my score and wait for the other tyre to stop before anyone sees the results
    mpResult = result;
    state = 'mpwait';
    // (taking turns: one last update, "stopped, here, now", so the watcher's recording ends on the very moment)
    if (mpTurns) { mpContacts(); mpStream(0, true); }
    mp.finish({ total: result.total, headline: result.headline, distance: body.stats.distance, topSpeed: body.stats.maxSpeed,
      targets: scoring.targetsHit || 0, tyreName: spec.name || tyre?.name || '' }, mpLastK >= mpClock ? mpLastK : Math.round(mpClock));
    if (state === 'mpwait') {
      watchSay = `You: ${Math.round(result.total)} pts · ${mpTurns && watch ? 'their turn' : 'theirs is still rolling'}`;
      lobby.status(watchSay);
      // my go is over; the ending is played when both scores are in. (Both at once, with their tyre still on its
      // way: the roll tune goes on for theirs, so it is not wound down here.)
      if (musicScene() !== 'roll') music.finish('none');
    }
    return;
  }
  let dayRec = null;
  if (daily) {
    // (only today's daily is kept: another day's, from a test link, is told but not stored)
    const r = daily.day === dayKey() ? recordDaily(safeStore, daily.day, result.total) : { best: Math.round(result.total), tries: 1, streak: 0, newBest: false };
    dayRec = { label: dayLabel(daily.day), ...r };
  }
  touch.setMode('off');
  const res = showRunEnd(result, { note: dayRec ? `Daily · best today ${dayRec.best}${dayRec.newBest ? ' (new!)' : ''}` : '' });
  bestBit.m = bestMoment(scoring.hits, tape);
  // (Play Games, if the app has it: the spot's leaderboard, the medal, and the progress into the cloud save)
  games.runDone({ siteId: selection.siteId, total: result.total, medal: res && res.medal ? res.medal.id : null, counts: !rampsTakeMedals(selection && selection.ramps, site, runRampLevel) });
  games.saved();
  const cheer = cheersFor(res, dayRec);
  if (cheer) { sfx.cheer(); haptics.play('best', 1); } else sfx.ding();
  // the announcer, once the cheer has gone up: a gold medal, else a high score
  if (cheer || (res && res.medal && res.medal.id === 'gold')) { const gold = !!(res && res.medal && res.medal.id === 'gold'); setTimeout(() => { if (state === 'result') voice.result(gold, cheer); }, 650); }
  // (1.33: a medal or a best gets the run-finish stinger; a dud, the record slowing to a stop)
  const wallStop = !!scoring && wallHitAt >= 0 && wallHitAt <= scoring.time && scoring.time - wallHitAt < 2;
  music.finish(finishHow({ medal: !!(res && res.medal), cheer, total: result.total, distance: body ? body.stats.distance : 0, wallStop }));
}

// ---------- two-player glue ----------
/** The same launch spot, one step to the side (so two tyres do not start inside each other). */
function sideStep(base, side) {
  const off = side * 3.7;                  // half a launch ramp's width and a bit
  const x = base.position.x + Math.cos(base.heading) * off, z = base.position.z - Math.sin(base.heading) * off;
  return { ...base, position: { x, y: terrain.heightAt(x, z), z } };
}

async function mpSession() {
  const transport = await makeLink();
  if (!transport) return null;
  // (tests: ?mp=tab&mpmode=direct|relay makes the two tabs behave as if they were on that kind of link)
  const pretend = transport.kind === 'tab' ? params.get('mpmode') : null;
  mpMode = pretend && LINK[pretend] ? pretend : '';
  gate.clear(); mpGone = ''; mpLastK = NaN;
  mpLink();
  transport.onMode = (m) => { mpMode = m || ''; mpLink(); };
  let lastService = null;
  transport.onStatus = (st) => {
    lastService = st;
    lobby.setService(st.connected, st.total);
    // during a relayed game, say so if the service connection drops (it reconnects by itself)
    if (mpOn() && mpMode === 'relay' && st.connected === 0) hud.toast('Reconnecting…', 2500);
  };
  transport.lastService = () => lastService;
  mpBusy(true);
  return new Session(transport, {
    onPeer: () => {
      lobby.hide();
      sfx.ding();
      hud.toast(mp.isHost ? 'They’re in!' : 'Connected!', 1800);
      chat.clear(); chat.show();
      mpToSetup(mp.isHost ? 'sites' : 'garage');
    },
    onSite: () => { if (lobby.screen === 'wait') lobby.showWait('Host is picking a tyre…'); },
    onPeerReady: (sel) => { if (sel && lobby.screen === 'wait' && mp.isHost) lobby.showWait('Starting…', { leave: false }); },
    onStartAim: gated((args) => {
      // (the spot may be in another area: both phones build that hill first; an id no area has stays on this hill)
      const a = areaOfSite(args.siteId);
      if (a && a !== areaId) { lobby.hide(); mpFlow = null; loadArea(a).then(() => { if (mpOn() && areaId === a) mpStartAim(args); }); }
      else mpStartAim(args);
    }),
    onPeerThrown: () => {
      if (mpTurns) {
        // their tyre is away: follow it from the spotter's place at the front of the platform
        if (watch) { setWatch('run'); hud.reset(); rig.hilltopEye = spotterEye(site.heading + (ghost.aim || 0)); ghost.whooshDue = true; }
        return;
      }
      if (!mpThrow && state === 'aim') { hud.toast('Your throw!', 2000); lobby.status('They’re waiting for you', true); }
    },
    // taking turns: the other player's tyre has stopped and it is my go (mine), or mine has and it is theirs
    onTurn: gated((mine, r) => {
      if (!mpTurns || !mpOn()) return;       // (not on: they left while my recording of their go was playing out)
      if (mine) {
        startAim(mpSel, true);
        lobby.status(null);
        hud.toast(`Your turn · ${Math.round(r && r.total || 0)} to beat`, 2400);
        sfx.ding();
      } else startWatch();
    }),
    onChat: (text) => { chat.add('them', text); sfx.ding(2); },
    onGo: (delay) => {
      if (mpTurns) { if (mpThrow && state === 'aim') release(mpThrow); return; }
      hud.toast('GO!', Math.max(600, delay));
      sfx.ding();
      clearTimeout(mpGoTimer);
      mpGoTimer = setTimeout(() => { if (mpThrow && state === 'aim') release(mpThrow); }, delay);
    },
    onPeerState: (m) => { sfx.ensureRunning('net'); peerState(m, true); },   // (the watcher never touches the screen: news from the other phone wakes the sound)
    // taking turns: a few at a time, oldest first. The newest goes in first: it is the one that says how late the link is.
    // (what rides on them, where the animals and the plane are, is queued oldest first, the order it is played in)
    onPeerStates: (list) => {
      sfx.ensureRunning('net');
      for (let i = list.length - 1; i >= 0; i--) ghostPush(list[i], i === list.length - 1);
      for (let i = 0; i < list.length; i++) peerExtras(list[i]);
    },
    onPeerEvent: (m) => { ghost.events.push(m); },
    onPeerHit: (id, k) => ghostWhen({ e: 'h', id, k }),
    onPeerDone: (r, k) => {
      if (state === 'run') hud.toast(`${r.total} to beat`, 2200);
      // watching their go: what follows waits until my recording of it has got to the end (see gate)
      // (where the recording is: before this phone has drawn a frame of the go, that is the start of what has arrived)
      if (mpTurns && watch === 'run' && ghost.wheel) gate.hold(k, ghost.po.where(), performance.now());
    },
    onBothDone: gated(({ mine, theirs }) => mpShowResults(mine, theirs)),
    // the host chose what is next before the other phone had shown the scores (taking turns, it is still watching)
    // (said on the card itself, in place of the choices; what was chosen happens by itself when that phone is ready)
    onNextWaiting: (on) => {
      if (on && state === 'result') hud.setResultButtons([{ label: 'Leave game', full: true, onClick: () => mpLeave('You left the game') }], 'Waiting for the other phone to catch up…');
      else if (!on) hud.hideResult();
    },
    onNext: gated((action) => { removeGhost(); cleanupRun(); hud.hideResult(); mpToSetup(mp.isHost && action === 'sites' ? 'sites' : 'garage'); }),
    onVersionMismatch: (info) => console.info('two-player: different versions', info),   // (the session ends itself and says why: see mpEnded)
    onClosed: (reason) => mpEnded(reason),
  });
}

async function mpHost() {
  lobby.showWait('Starting…', { leave: false });
  let session = null;
  try {
    session = mp = await mpSession();
    if (!session) throw new Error('two-player play is not available here');
    const info = await session.host(DEFAULT_PORT);
    if (mp !== session || session.active) return;          // cancelled, or someone already joined
    lobby.showHosting(info);
    const st = session.t.lastService && session.t.lastService();
    if (st) lobby.setService(st.connected, st.total);
  } catch (err) {
    if (session && mp !== session) return;
    mp = null;
    mpBusy(false);
    lobby.show('choose');
    hud.toast(`Can’t host: ${err && err.message || err}`, 4000);
  }
}

async function mpJoin(text) {
  let addr = String(text || '').trim(), port = DEFAULT_PORT;
  // a home-network address may carry a port: "192.168.1.23:47600"
  const m = /^(.*?):(\d{2,5})$/.exec(addr);
  if (m && isLanAddress(m[1])) { addr = m[1]; port = +m[2]; }
  let session = null;
  try {
    session = mp = await mpSession();
    if (!session) throw new Error('two-player play is not available here');
    await session.join(addr, port);
  } catch (err) {
    if (session && mp !== session) return;
    mp = null;
    mpBusy(false);
    const why = String(err && err.message || 'no answer');
    lobby.showJoin(isLanAddress(addr)
      ? `No answer (${why}). That address only works on the same Wi-Fi.`
      : `No answer (${why}). Check the address.`);
  }
}

/** Garage / launch-spot screens re-routed for two players. The host picks the spot first, then both pick tyres. */
function mpToSetup(screen) {
  const host = mp.isHost;
  mpFlow = {
    onGarageNext: (sel) => {
      state = 'lobby'; syncShell();
      lobby.showWait(host ? 'They’re picking a tyre…' : (mp.siteId ? 'Host is picking a tyre…' : 'Host is picking a spot…'));
      mp.setReady(sel);
    },
    onGarageBack: () => { if (host) openOverlook(); else mpLeave('You left the game'); },
    onSitesNext: (siteId) => { picks.siteId = siteId; mp.setSite(siteId, !!picks.ramps, mpTurnsPref()); openShed(); },
    onSitesBack: () => mpLeave('You left the game'),
  };
  lobby.status(mpTag(), 'menu');
  if (screen === 'sites') openOverlook(); else openShed();
}

/** How the result card brings things in: quietly if the phone asks for less motion; its sounds from the sound engine. */
// (calm: no bursts or wobbles; with reduced motion, and with screen flashes off, since a burst lights the card up)
/**
 * Result card "Share a picture": the hill as the throw ended (rendered now, without the card over it, and read in the
 * same task so the drawing buffer is still there), with the score and the best moments on it. See ui/sharePic.js.
 */
let shareCanvas = null;
const shareImgs = new Map();
function artImage(src) {
  if (!shareImgs.has(src)) shareImgs.set(src, new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }));
  return shareImgs.get(src);
}
/** The Polaroid frame and the medal picture, loaded once (a missing one is drawn plainly instead). */
async function shareArt(data) {
  const [frame, medal] = await Promise.all([artImage(OVERLAY_ART.polaroid), data.medal ? artImage(MEDAL_ART[data.medal.id]) : null]);
  return { frame, medal };
}
async function shareThrow(data) {
  if (!shareCanvas) { shareCanvas = document.createElement('canvas'); shareCanvas.width = SHARE_W; shareCanvas.height = SHARE_H; }
  const g = shareCanvas.getContext('2d');
  const art = await shareArt(data);      // (first: the scene below is drawn and read in one task, with no wait between)
  let bg = null;
  try { renderer.render(scene, camera); bg = renderer.domElement; } catch (e) { console.error(e); }
  const font = getComputedStyle(document.getElementById('ui') || document.body).fontFamily || 'system-ui, sans-serif';      // (the game's own font, as on the card)
  drawSharePicture(g, data, bg, font, art);
  return sharePicture(shareCanvas, data, window);      // (the card's button says how it went)
}

function cardFx() { return { calm: settings.motion < 0.5 || !(settings.flashes > 0), sound: (name) => sfx.ui(name), noMedals: rampsTakeMedals(selection && selection.ramps, site, runRampLevel), steepRamp: !rampsTakeMedals(selection && selection.ramps, site) && runRampLevel > RAMP_NORMAL }; }

function mpShowResults(mine, theirs) {
  stopWatch();
  hud.hideToast && hud.hideToast();
  lobby.status(null);
  state = 'result';
  const result = mpResult || { total: mine.total, lines: [], medals: [], headline: mine.headline };
  // (they may have left while my recording of their go played out: the scores are still shown, with the game's
  // ordinary buttons, since there is nobody to play the next round with)
  // (the host's choice may have to wait for the other phone to show the scores: the card stays up, saying so, until
  // the choice goes. See onNextWaiting)
  const live = mpOn(), next = (action) => { if (!mp || mp.next(action)) hud.hideResult(); };
  touch.setMode('off');
  const buttons = !live ? undefined : mp.isHost
    ? [{ label: 'Again!', primary: true, keep: true, onClick: () => next('again') },
       { label: 'Change tyres', keep: true, onClick: () => next('garage') },
       { label: 'New spot', keep: true, onClick: () => next('sites') },
       { label: 'Leave game', full: true, onClick: () => mpLeave('You left the game') }]
    : [{ label: 'Leave game', full: true, onClick: () => mpLeave('You left the game') }];
  showRunEnd(result, { versus: { total: theirs.total, tyreName: theirs.tyreName }, won: mine.total > theirs.total, note: !live || mp.isHost ? '' : 'Host picks next' });
  if (buttons) shell.setEndButtons(buttons, !live || mp.isHost ? '' : 'Host picks next');
  // the scores are on my screen: the other phone's choice of what is next waits until they have been there long
  // enough to read (mp.frame, in the frame loop, says so)
  if (live) mp.scoresShown();
  if (mine.total >= theirs.total) sfx.cheer(); else sfx.ding();
  music.finish(mine.total > theirs.total ? 'fanfare' : mine.total < theirs.total ? 'sad' : 'button');
}

/** Leave on purpose. */
function mpLeave(message) {
  const session = mp;
  mp = null;
  if (session) session.leave();
  mpTidy(message);
}

/** The other side went away. */
function mpEnded(reason) {
  if (!mp) return;
  // They left while my recording of their go is still playing, with what follows it put aside (the scores, my turn).
  // All of it had arrived before they left: it plays out first, and this is done after it.
  if (gate.holding && !mpGone) { mpGone = reason || 'connection lost'; gate.defer(() => mpEnded(mpGone)); return; }
  const late = !!mpGone; mpGone = '';
  console.info('two-player game ended:', reason);
  mp = null;
  gate.clear();
  if (late && state === 'result') {
    // (the scores of the last round are up, and stay up: they are what happened)
    mpBusy(false);
    removeGhost(); lobby.status(null); mpFlow = null;
    chat.hide(); mpTurns = false;
    hud.toast(`Game ended: ${reason}`, 3000);
    return;
  }
  if (state === 'run' || state === 'mpwait') {
    // carry on alone: the run in progress finishes as a normal single-player run
    mpBusy(false);
    removeGhost(); lobby.status(null); mpFlow = null;
    chat.hide(); mpTurns = false;
    hud.toast(`Game ended: ${reason}`, 3000);
    if (state === 'mpwait' && mpResult) {
      state = 'result';
      showRunEnd(mpResult, {});
      syncShell();
    }
    return;
  }
  mpTidy(`Game ended: ${reason}`);
}

function mpTidy(message) {
  gate.clear(); mpGone = '';
  if (shell) closeGear();
  mpBusy(false);
  removeGhost();
  chat.hide(); chat.clear(); mpTurns = false;
  lobby.status(null); lobby.hide();
  mpFlow = null;
  touch.setMode('off');
  hud.hideResult(); hud.hideToast();
  cleanupRun();
  goReady(true);
  if (message) hud.toast(message, Math.max(3000, message.length * 70));   // (long enough to read: a long reason stays longer)
}

/**
 * Tell the Android app a two-player session is on, so it keeps the game running if the player switches apps for a
 * moment (to send the address, say). Without this the paused game cannot answer the other player.
 */
function mpBusy(on) {
  try { if (window.TyreNet && window.TyreNet.setBusy) window.TyreNet.setBusy(!!on); } catch (e) { /* older app */ }
}

/** Back in the foreground: check the connections straight away rather than at the next keep-alive. */
function mpResume() {
  if (mp && mp.t && mp.t.poke) mp.t.poke();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mpResume(); });
window.tyreResume = () => { if (sfx) sfx.setVisible(audioFocus); if (music) music.setVisible(audioFocus); mpResume(); };

// ---- the other player's tyre ----
function removeGhost() {
  if (ghost.wheel) { scene.remove(ghost.wheel); disposeWheel(ghost.wheel); ghost.wheel = null; }
  if (ghost.marker) ghost.marker.visible = false;
  ghost.po.reset(); ghostAt.trail.clear(); ghostAt.k = NaN; ghost.events.flush(ghostLeftOver); ghost.events.reset(); ghost.whooshDue = false; ghost.jumped = false; ghost.has = false; ghost.moving = false; ghost.fire = false; ghost.wet = false; ghost.thrown = false; ghost.heldFor = 0; ghost.waiting = false;
  propSyncReset();
  stopWatch();
  if (props) props.puppet = false;       // (they have gone: nobody is left to tell this phone what breaks)
}

// ---- taking turns: watching the other player's go ----
/** Their turn: stand behind the launch ramp while they set up, then follow their tyre down the hill. */
function startWatch(message) {
  touch.setMode('off');
  if (aimPath) aimPath.hide();
  setWatch('aim');
  if (state !== 'mpwait') state = 'mpwatch';          // (mpwait: my own tyre has had its go and is settling)
  props.onEvent = onPropEvent;
  syncShell();
  watchLimits = throwLimits(ghost.spec);
  rig.setAim(site, site.heading + (ghost.aim || 0), ghost.spec.outerRadius, watchLimits.releaseHeight, 0);
  watchSay = 'Their turn';
  lobby.status(watchSay);
  if (message) hud.toast(message, 1800);
}

function stopWatch() {
  if (!watch) return;
  setWatch(null);
  if (hud) hud.setWatching(false);
  sfx.rolling(0, '', true); sfx.wind(0);
}

function watchUpdate(dt) {
  const R = ghost.spec.outerRadius, p = ghost.position;
  if (watch === 'aim' || !ghost.has) {
    // the launch ramp and the camera turn with their aim
    const a = ghost.aim || 0;
    if (swivelRamp(0, a, ghost.rl)) { standOnRamp(); rampHeard(stands[0]); }      // (taking turns we share the one ramp: as steep as they made it)
    rig.turnAim(site, site.heading + a, R, watchLimits.releaseHeight, 0);
    rig.aim(dt, realDt);
    if (grassStale > 0 && (grassStale -= dt) <= 0) grass.rebuild(focus);
    if (ghost.has) { shadowTarget.copy(p); focus.copy(p); }
    else { shadowTarget.set(site.position.x, site.position.y, site.position.z); focus.copy(shadowTarget); }
    return;
  }
  if (ghost.jumped) { ghost.jumped = false; rig.snap(ghost, R); }
  rig.follow(dt, ghost, R, realDt);
  const up = Math.max(0, p.y - R - terrain.heightAt(p.x, p.z)), air = ghost.air;
  hud.update({ speed: ghost.speed || 0, distance: ghost.distance, height: up, airTime: 0, airborne: false, ground: '', score: ghost.score }, false, realDt);
  sfx.tyreAt(p.x, p.y, p.z);
  sfx.rolling(ghost.speed || 0, ghost.groundId || 'pasture', air, R);
  sfx.wind(air ? ghost.speed || 0 : 0);
  shadowTarget.copy(p); focus.copy(p);
}

function setGhost(sel, siteId) {
  removeGhost();
  ghost.spec = specFor(sel);
  ghost.look = lookItems(sel.look);          // (their look came with their tyre, checked: net/session.js cleanSel)
  trailAcc.ghost = 0;
  ghost.wheel = buildWheelMesh(ghost.spec);
  scene.add(ghost.wheel);
  if (!ghost.marker) {
    // a floating marker so you can tell which tyre is theirs
    ghost.marker = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 4), new THREE.MeshBasicMaterial({ color: 0x28d7ff, fog: false }));
    ghost.marker.rotation.x = Math.PI;
    scene.add(ghost.marker);
  }
  ghost.marker.visible = true;
  // until their first update arrives, stand it where they stand
  const theirSite = mpTurns ? site : sideStep(siteById(siteId), mp.isHost ? 1 : -1);
  throwPose(ghost.spec, { power: 0.7, aimYaw: 0, loft: 0, tilt: 0, yawOffset: 0, spin: 0 }, theirSite, terrain, ghost.wheel);
  ghost.position.copy(ghost.wheel.position); ghost.quaternion.copy(ghost.wheel.quaternion); ghost.velocity.set(0, 0, 0);
  ghost.distance = 0; ghost.score = 0; ghost.speed = 0; ghost.aim = 0; ghost.rl = RAMP_NORMAL;
}

/** An update from their phone. clock: it says how late the link is (false for the older ones of a bundle). */
function peerState(m, clock) { ghostPush(m, clock); peerExtras(m); }
/** What rides on an update while I watch: where the animals near their tyre are, and the plane. */
function peerExtras(m) {
  if (watch && m) { if (m.an) ghost.events.push({ e: 'n', k: m.k, a: m.an }); if (m.pl != null) ghost.events.push({ e: 'f', k: m.k, s: m.pl }); if (m.tc != null) ghost.events.push({ e: 'v', k: m.k, t: m.tc }); }
}

function ghostPush(m, clock = true) {
  if (!ghost.wheel) return;
  // (the playout checks every number before it uses any; their distance, score, aim and ground come out of it with
  // the picture, at the moment they belong to: see ghostUpdate)
  if (!ghost.po.push(m, performance.now(), clock)) return;
  ghost.has = true;
}

function ghostUpdate(dt) {
  if (!ghost.wheel) return;
  // taking turns: their tyre is only there once they have one in hand
  const vis = !mpTurns || ghost.has;
  ghost.wheel.visible = vis; ghost.marker.visible = vis && !watch;      // (watching, theirs is the only tyre in view: no marker needed)
  const o = ghost.po.update(performance.now());
  if (o.ok) {
    // where their tyre was a moment ago, on a curve through what they sent (see net/playout.js)
    const R0 = ghost.spec.outerRadius;
    let y = o.p[1];
    if (!(o.fl & FL.AIM)) y = Math.max(y, terrain.heightAt(o.p[0], o.p[2]) + Math.min(R0, ghost.spec.width * 0.5) * 0.6);   // never under the hill
    // moved somewhere else in one step (out of a cave): the watching camera jumps with it, as the thrower's does
    const jx = o.p[0] - ghost.position.x, jy = y - ghost.position.y, jz = o.p[2] - ghost.position.z;
    ghost.jumped = jx * jx + jy * jy + jz * jz > 400;      // (true for this frame only: whoever follows it looks right after this)
    ghost.position.set(o.p[0], y, o.p[2]);
    ghost.velocity.set(o.v[0], o.v[1], o.v[2]);
    ghost.quaternion.set(o.q[0], o.q[1], o.q[2], o.q[3]);
    ghost.speed = Math.hypot(o.v[0], o.v[1], o.v[2]);
    ghost.moving = ghost.speed > 0.3;
    ghost.air = (o.fl & FL.AIR) !== 0;
    ghost.fire = (o.fl & FL.FIRE) !== 0;
    ghost.wet = (o.fl & FL.WET) !== 0;
    ghost.thrown = (o.fl & FL.AIM) === 0;
    ghost.distance = o.d; ghost.score = o.sc; ghost.groundId = o.g;
    if (theirRampChanged(o, ghost, stands.length > 1 ? stands[1] : null) || (o.a === o.a && o.a !== ghost.aim) || (o.rl >= 0 && o.rl !== ghost.rl)) {
      if (o.a === o.a) ghost.aim = o.a;
      if (o.rl >= 0) ghost.rl = o.rl;
      // their launch ramp turns with their aim, and is as steep as they made it (until my own tyre is on its way:
      // after that the hill must not change under it); a change of height is heard
      if (state === 'aim' && stands.length > 1 && swivelRamp(1, ghost.aim, ghost.rl)) rampHeard(stands[1]);
    }
    // a recording that has run out of link waits where it is: say so (silence and a frozen tyre would read as broken)
    ghost.heldFor = o.held ? (ghost.heldFor || 0) + dt : 0;
    const waiting = ghost.heldFor > 0.3;
    if (waiting !== !!ghost.waiting) { ghost.waiting = waiting; if (watch === 'run') lobby.status(waiting ? `${watchSay} · waiting for their phone…` : watchSay); }
    if (waiting) { ghost.speed = 0; ghost.moving = false; }
    ghost.wheel.position.copy(ghost.position); ghost.wheel.quaternion.copy(ghost.quaternion);
    // the throw is heard when their tyre is seen to leave the hand, not when the news of it arrived
    if (ghost.whooshDue && !(o.fl & FL.AIM)) { ghost.whooshDue = false; if (watch) sfx.whoosh(0.7); }
    if (!(o.fl & FL.AIM)) ghostAt.trail.push(ghost.position.x, ghost.position.z, o.k);
    if (vis && ghost.thrown && !waiting && !ghost.wet) lookTrail(ghost.look, ghost.position, ghost.velocity, ghost.speed, R0, dt, 'ghost');
    ghostAt.k = o.k;
    // (a live picture drops a thud that turns up too late to belong to it; a recording is never late for anything)
    ghost.events.play(o.k, mpTurns ? Infinity : 400, ghostPlayEvent);
  } else if (ghost.events.length) ghost.events.flush(ghostPlayEvent);      // no picture to wait for
  terrain.sample(ghost.position.x, ghost.position.z, tSample);
  ghostDeform.px = ghost.position.x; ghostDeform.py = tSample.h; ghostDeform.pz = ghost.position.z;
  ghostDeform.nx = tSample.nx; ghostDeform.ny = tSample.ny; ghostDeform.nz = tSample.nz;
  updateWheelDeform(ghost.wheel, ghostDeform);
  const R = ghost.spec.outerRadius;
  // keep the marker a readable size however far away the camera is
  const d = camera.position.distanceTo(ghost.position);
  const k = Math.max(0.5, d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.032);
  ghost.marker.scale.setScalar(k);
  ghost.marker.position.set(ghost.position.x, ghost.position.y + R + 0.5 + k * 0.6, ghost.position.z);
}

/** Send my tyre to the other player: about 30 times a second while it is moving (15 through the relay), 4 while held. */
// (taking turns they travel a few to a message, with what happened in that time: net/session.js sendState)
function mpStream(dt, now = false) {
  if (!mpOn() || !wheel) return;
  mpGame += dt * 1000;
  mpSendAcc += dt * 1000;
  const moving = state === 'run' && body && !finished;
  const L = LINK[mpMode] || LINK.lan, T = mpTurns ? L.turns : L;
  const every = moving ? T.sendMs : 250;
  // (a few ms early is "this frame": on a 60 Hz screen every 33 ms has to mean every second frame, not every third)
  if (!now && mpSendAcc < every - 5 && !(mpFlag && moving)) return;
  mpSendAcc = 0;
  if (mpTurns && state === 'run') mpContacts();
  const p = wheel.position, q = wheel.quaternion;
  const r3 = (v) => Math.round(v * 1000) / 1000, r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 10000) / 10000;
  let fl = mpFlag; mpFlag = 0;
  const m = { k: (mpLastK = nextStamp(mpClock, mpLastK)), sk: Math.round(mpGame), p: [r3(p.x), r3(p.y), r3(p.z)], q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], v: [0, 0, 0], w: [0, 0, 0], fl: 0,
    d: body ? Math.round(body.stats.distance) : 0, sc: scoring ? Math.round(scoring.liveScore) : 0, a: r3(aimYaw), rl: stands[0] ? stands[0].level : RAMP_NORMAL };
  if (moving) {
    const v = body.velocity, w = body.angularVelocity;
    m.v = [r2(v.x), r2(v.y), r2(v.z)]; m.w = [r2(w.x), r2(w.y), r2(w.z)];
    if (body.stats.airborne) fl |= FL.AIR;
    if (body.state === 'stopped' || body.state === 'sunk') fl |= FL.REST;
    if (body.waterState === 'floating' || body.submerged) fl |= FL.WET;
    m.g = body.ground ? body.ground.id : '';
    // the animals near my tyre wander by themselves, differently on each phone: the watcher's are led to where mine are
    // (and each phone flies the plane on its own clock: the watcher's is put where mine is)
    if (mpTurns && mpClock - mpAnimalsAt >= 200) {
      mpAnimalsAt = mpClock;
      const an = nearbyAnimals(props, p.x, p.z); if (an) m.an = an;
      const pf = planeFrac(props); if (pf >= 0) m.pl = Math.round(pf * 1e5) / 1e5;
      const tc = trafficClock(props); if (tc >= 0) m.tc = tc;
    }
  } else fl = state === 'aim' ? FL.AIM : FL.REST;
  if (mayhem.onFire) fl |= FL.FIRE;
  m.fl = fl;
  mp.sendState(m, mpTurns && moving ? T.pack : 1, T.sendMs);
}

/** Scoring hoops: passing through one scores and nothing else (they are not solid). */
function hitTargets(dt) {
  const hits = targets.update(dt, elapsed, body.position, spec.outerRadius);
  for (let i = 0; i < hits.length; i++) {
    const t = hits[i];
    award(scoring.onTarget(t));
    sfx.cheer();
    particles.emit(60, t.x, t.y, t.z, body.velocity.x * 0.3, 2, body.velocity.z * 0.3, 6, t.air ? 0xffd21e : 0xff7a14, 1.3, 0.5, 1.2);
    if (mpOn()) mp.sendHit(t.id, Math.round(mpClock));
  }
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
  // The physics rolls over a flattened version of soft bumps (a tussock crushes under the tyre); the drawn ground
  // still shows them, so where the drawn ground is higher the tyre is shown squashing into it rather than through it.
  // Only a little of that, though: beyond about a tenth of the sidewall the tyre just sits down into the grass.
  terrain.sample(deform.px, deform.pz, tSample);
  if (tSample.h > deform.py) deform.py += Math.min(tSample.h - deform.py, 0.1 * (spec.sectionHeight || 0.1));
  // (a bare tyre's ovalling is drawn a little under what the physics has, so it reads as rubber rather than jelly)
  deform.oval = (body.oval || 0) * 0.7; deform.ovalAxis = body.ovalAxis || null;
  updateWheelDeform(wheel, deform);

  if (onGround) {
    const load = c.force / (spec.mass * 9.81);
    const landed = !wasOnGround;
    const strength = Math.min(1, landed ? 0.5 + load * 0.08 : 0.25 + load * 0.15);
    // a tyre lying flat leaves a wide smear, an upright one a tread-width line
    const flat = Math.abs(body.axis.y);
    const width = spec.width * (1 - flat) + spec.outerRadius * 2 * flat;
    const onRamp = body.ground && body.ground.id === 'ramp';
    tracks.addPoint(c.px, c.pz, width, onRamp ? 'sealedRoad' : body.ground, strength, elapsed);
    if (onRamp) lastRampIndex = body.ground.rampIndex;
    if (landed && load > 3) grass.stamp(c.px, c.pz, spec.outerRadius * 0.9, Math.min(1, load / 12));
  } else if (wasOnGround) {
    tracks.breakLine();
    // left the ground from a ramp at speed: that is what it is there for
    if (lastRampIndex >= 0 && rampSet && body.stats.speed > 5 && scoring) {
      const r = rampSet.ramps[lastRampIndex];
      if (r && r.kind !== 'launch') { award(scoring.onRamp({ index: r.index, kind: r.kind })); if (r.kind === 'ski') { sfx.whoosh(1); rig.addShake(0.4); } }
    }
  }
  if (onGround && !(body.ground && body.ground.id === 'ramp')) lastRampIndex = -1;
  wasOnGround = onGround;
}

/** The player picked a graphics level in Settings: theirs from now on (it no longer steps down by itself). */
function chooseGfx(v) {
  gfxChosen = true;
  try { localStorage.setItem('tyreroll.gfxChosen', '1'); } catch (e) {}
  setGfx(v);
  sfx.ui('pop');
  if (shell && shell.gearMode) shell.refreshGear(gearModel());
}
/** Set the detail level (0 = everything .. 2 = least). */
function setGfx(level, remember = true) {
  level = Math.max(0, Math.min(2, level | 0));
  if (level === gfx) return;
  gfx = level;
  sizeShadows();
  setupShadows();
  if (baked) baked.uniforms.uBakeOn.value.y = gfx === 0 ? 1 : 0;
  renderer.setPixelRatio(autoRes ? autoRes.setRange(0.85, dprFor(gfx)) : dprFor(gfx));
  resize();
  if (remember) { try { localStorage.setItem('tyreroll.gfx', String(gfx)); } catch (e) {} }
}
// A phone that cannot hold about 25 frames a second with everything on gets a step less, once, a few seconds in.
let slowFor = 0, frameAvg = 1 / 60;
function watchResolution(rawDt) {
  if (!autoRes) return;
  if (!resolutionWatched({ playing: PLAY_STATES.has(state), paused: pauser.paused, held: holdSim, hidden: document.hidden })) { autoRes.reset(); return; }
  const r = autoRes.update(rawDt);
  if (r) { renderer.setPixelRatio(r); resize(); }
}
function watchFrameRate(rawDt) {
  if (gfxPinned() || gfx >= 2 || document.hidden || !(rawDt > 0) || rawDt > 0.5) { slowFor = 0; return; }
  if (state !== 'run' && state !== 'aim') return;
  frameAvg += (rawDt - frameAvg) * 0.08;
  slowFor = frameAvg > 1 / 25 ? slowFor + rawDt : 0;
  if (slowFor > 4) { slowFor = 0; frameAvg = 1 / 40; setGfx(gfx + 1); }
}

// ---------- frame loop ----------
let last = 0, elapsed = 0, dustAcc = 0, lastDrawn = -1e9;
const PLAY_STATES = new Set(['aim', 'run', 'mpwatch', 'mpwait']);     // (drawn as often as the screen can)
// running averages of what a frame costs on the CPU (milliseconds), and what the last frame drew
const perf = { againMs: 0, bootMs: 0, safe: SAFE.safe, rendererAttempt: made.attempt, frameMs: 16.7, updateMs: 0, renderMs: 0, calls: 0, triangles: 0, gl: '', fps: 0, worstMs: 0, _n: 0, _t: 0, _worst: 0 };
try {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  perf.gl = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
} catch (e) {}
const shadowTarget = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  if (worldBusy || !terrain) { last = now; return; }      // (a hill is being swapped: nothing to draw or step)
  if (padsOn) pollPads(now);
  // (between frames, like the news it held back: my turn, the scores)
  if (gate.holding) gate.update(ghost.wheel ? ghost.po.where() : NaN, performance.now());
  // menus, the result card and the pause sheet: 30 frames a second is plenty for a hill that barely moves, and the
  // phone runs cooler (the skipped time is simply part of the next frame's step)
  if ((pauser.paused || !PLAY_STATES.has(state)) && !bestBit.on && !drawDue(now, lastDrawn, MENU_FPS)) return;
  lastDrawn = now;
  const tFrame0 = performance.now();
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016;
  const rawDt = dt;        // (the real time since the last frame, for the frame-rate readout)
  if (mp) mp.frame(rawDt * 1000);        // (the scores must be on screen a while before the other phone is told they were shown)
  mpClock = now;           // (real time, never the clamped step: see mpClock. The frame's own timestamp, which is what
                           // the game is stepped by: the moment this callback happened to start wobbles by milliseconds)
  if (sfx) sfx.tick(dt);
  if (music) {
    // (the tyre's numbers are last frame's: one frame late is nothing to a tune)
    const sc = musicScene(), own = state === 'run';
    musicSig.scene = sc;
    musicSig.area = areaId || 'awhitu';
    musicSig.combo = scoring && sc === 'roll' && own && scoring.time - scoring.lastHitTime <= COMBO_WINDOW ? scoring.comboCount : 0;
    if (sc === 'roll' && own) {
      musicSig.speed = tyreState.speed; musicSig.fire = tyreState.onFire;
      musicSig.air = !!(body && body.stats.airborne);
      musicSig.water = !!body && (body.waterState === 'floating' || !!body.submerged);
      if (pauser.paused) { musicSig.speed = 0; musicSig.air = false; }     // (paused: the tune settles to its quiet layers)
    } else if (sc === 'roll') {
      // the music follows the tyre being watched (both at once, tyreState still holds my own, which has stopped)
      musicSig.speed = ghost.speed || 0; musicSig.fire = !!ghost.fire; musicSig.air = !!ghost.air; musicSig.water = !!ghost.wet;
    }
    music.update(dt, musicSig);
    voice.update();          // (a callout that waited for the sound to come back)
    games.tick();            // (Play Games: a cloud save that is due; one to put back once out of a throw)
  }
  watchFrameRate(dt);
  watchResolution(dt);
  dt = Math.min(dt, 0.05);
  // Wall-clock time, which is what camera shake fades in whatever happens to the game's clock. From the frame time
  // before the 50 ms clamp, or a shake would last longer the slower the phone; a quarter of a second at most, so a
  // page coming back from the background does not count as one giant frame.
  realDt = Math.min(rawDt, 0.25);
  // hit-stop and slow motion: only on my own throw, single-player, with full motion (the shake above runs on realDt)
  timeFx.enabled = state === 'run' && settings.motion >= 0.5 && !mpOn();     // (off clears it: nothing slowed carries past the run)
  const timeK = timeFx.update(realDt);
  sfx.timePitch = timeFx.pitch;
  if (state === 'run') dt *= timeK;
  if (pauser.paused) dt = 0;     // paused: the run stands still (the scene is still drawn, the sheet over it)
  if (holdSim) dt = 0;     // test hook: time stands still between fastForward calls, so a scripted run is repeatable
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
    hud.update({ speed: st.speed, distance: st.distance, height: st.heightAboveGround, airTime: st.airborne ? st.airTime : 0, airborne: st.airborne, ground: placeGround(body.ground), score: scoring.liveScore }, false, dt);
    award(scoring.update(dt, st));
    tape.push(scoring.time, body.position, body.quaternion);
    trackAndDeform(dt);
    hitTargets(dt);
    const gid = body.ground && body.ground.id || '';
    if (gid !== lastGroundId) {
      // into a flooded paddy (Kumano): a splash of muddy water, heard and seen at once (the paddy is not deep: no float)
      if (gid === 'paddy' && lastGroundId !== 'paddy' && st.speed > 2 && !st.airborne) {
        const k = Math.min(1, st.speed / 16), p = body.position;
        sfx.splash(0.35 + 0.5 * k);
        mpEvent({ e: 's', i: +(0.35 + 0.5 * k).toFixed(2), q: 1 });
        particles.emit(Math.round(20 + 40 * k), p.x, terrain.heightAt(p.x, p.z) + 0.1, p.z, body.velocity.x * 0.25, 2 + st.speed * 0.2, body.velocity.z * 0.25, 2.5, 0xc8d4c0, 1.1, 1, 0.9);
      }
      lastGroundId = gid;
    }
    sfx.tyreAt(body.position.x, body.position.y, body.position.z);
    if (pauser.paused) sfx.silence();     // (the tyre stands still mid-roll: its last speed must not start the loops again)
    else {
      sfx.rolling(st.speed, gid, st.airborne || body.waterState === 'floating', spec.outerRadius);
      sfx.wind(st.airborne ? st.speed : 0);
    }
    // a little dust/grass while rolling fast on the ground
    rollDust(dt);
    if (!body.submerged) lookTrail(myLook, body.position, body.velocity, st.speed, spec.outerRadius, dt, 'mine');
    // very big air: a moment of slow motion at the top
    if (!bigAirSlow && st.airborne && st.heightAboveGround > 14 && body.velocity.y < 0) { bigAirSlow = true; timeFx.slowMo(0.45, 800); }
    if (!pauser.paused) {
      if (st.airborne) voice.air(st.heightAboveGround, st.airTime);
      if ((sheepLook -= dt) <= 0) { sheepLook = 0.25; if (props.animals && sheepNear(props.animals.list, body.position.x, body.position.z, st.speed)) voice.say('sheep'); }
    }
    rig.follow(dt, body, spec.outerRadius, realDt);
    if (mayhem.warped) { mayhem.warped = false; mpFlag |= FL.JUMP; rig.snap(body, spec.outerRadius); tracks.breakLine(); wasOnGround = false; }   // out of a cave: the camera jumps too
    runEnds(dt);
    shadowTarget.copy(body.position);
  } else if (watch && ghost.wheel && (state === 'mpwatch' || state === 'mpwait')) {
    // taking turns, and it is theirs: my own tyre (if it has had its go) settles where it is
    if (body) {
      if (!body.settling && !body.waterState) body.settle();
      body.step(dt, terrain, props);
      wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion);
      trackAndDeform(dt);
    }
    // their tyre first, then the camera that follows it (the other way round the camera is always a frame behind it)
    ghostUpdate(dt); ghostMoved = true;
    watchUpdate(dt);
  } else if ((state === 'result' || state === 'mpwait') && body) {
    // keep simulating so it settles behind the result card (one still in the water at the end: once it is out)
    if (!body.settling && !body.waterState) body.settle();
    body.step(dt, terrain, props);
    wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion);
    trackAndDeform(dt);
    // while waiting for the other player's tyre, watch it
    const watch = state === 'mpwait' && ghost.wheel && ghost.has;
    if (watch) {
      // (their tyre first, then the camera that follows it; and the camera jumps with it out of a cave)
      ghostUpdate(dt); ghostMoved = true;
      if (ghost.jumped) rig.snap(ghost, ghost.spec.outerRadius);
    }
    ghost.jumped = false;
    if (watch || bestBit.on) rig.follow(dt, watch ? ghost : body, watch ? ghost.spec.outerRadius : spec.outerRadius, realDt);
    else {
      // RUN_END_ORBIT: the camera circles the resting tyre, slowly, no backdrop (the card sits low)
      endSpin += realDt * (settings.motion >= 0.5 ? 0.22 : 0.06);
      const R = spec.outerRadius, d = 4.2 + R * 6, p = body.position;
      shellEye.set(p.x + Math.sin(endSpin) * d, 0, p.z + Math.cos(endSpin) * d);
      shellEye.y = Math.max(terrain.heightAt(shellEye.x, shellEye.z) + 1.2, p.y + 1.4 + R * 2.2);
      if (camera.aspect < 1) shellLook.set(p.x, p.y - (0.9 + R * 1.2), p.z);      // (portrait: the card is low, the tyre above it)
      else { const k = d * 0.32; shellLook.set(p.x + Math.cos(endSpin) * k, p.y, p.z - Math.sin(endSpin) * k); }   // (landscape: the card is right)
      rig.shell(dt, realDt, shellEye, shellLook, 52);
    }
    shadowTarget.copy(watch ? ghost.position : body.position);
    if (watch) focus.copy(ghost.position);
    if (bestBit.on) bestBitFrame(realDt);
  } else if (state === 'aim') {
    rig.aim(dt, realDt);
    if (aimPath) aimPath.update(dt, camera);
    spotWork(realDt);
    if (spotMarker) spotMarker.update(realDt, camera);
    if (grassStale > 0 && (grassStale -= dt) <= 0) grass.rebuild(focus);
    placeAimWheel();          // (the camera may still be turning: keep the finger target on the tyre)
    if (wheel) {
      // ease the held tyre toward the finger; flatten it on the ground if it is standing there
      heldOff.lerp(heldTarget, 1 - Math.exp(-18 * dt));            // (rule 9: the same rate, whatever the frame rate)
      wheel.position.copy(basePos).add(heldOff);
      terrain.sample(wheel.position.x, wheel.position.z, tSample);
      deform.active = true; deform.px = wheel.position.x; deform.py = tSample.h; deform.pz = wheel.position.z;
      deform.nx = tSample.nx; deform.ny = tSample.ny; deform.nz = tSample.nz; deform.oval = 0; deform.ovalAxis = null;
      updateWheelDeform(wheel, deform);
      shadowTarget.copy(wheel.position);
      focus.copy(wheel.position);
    }
  } else if (state === 'shed' && bench) {
    // SHED_WORKBENCH: the camera springs to the wheel on its axle stand (0.55 s, critically damped)
    bench.update(realDt);
    bench.view(shellEye, shellLook, camera.aspect);
    rig.shell(dt, realDt, shellEye, shellLook, 48);
    shadowTarget.copy(bench.mesh.position); focus.copy(bench.mesh.position);
  } else if (state === 'overlook' && pins) {
    // RIDGE_OVERLOOK: high over the place, a signpost at every spot
    overlookView(shellEye, shellLook);
    rig.shell(dt, realDt, shellEye, shellLook, 55);
    camera.updateMatrixWorld();
    pins.update(camera);
    for (let i = 0; i < pins.pins.length; i++) {
      const p = pins.pins[i], m = pinModels[i];
      if (!m) continue;
      _pinV.copy(p.top).project(camera);
      m.visible = _pinV.z < 1 && Math.abs(_pinV.x) < 1.05 && Math.abs(_pinV.y) < 1.05;
      m.x = (_pinV.x + 1) / 2 * innerWidth; m.y = (1 - _pinV.y) / 2 * innerHeight;
    }
    shell.placePins(pinModels);
    shadowTarget.copy(shellLook); focus.copy(shellLook);
  } else {
    // menus: slow orbit over the chosen (or first) site
    const s = previewSite || (selection && siteById(selection.siteId)) || terrain.launchSites[0];
    rig.idle(realDt, elapsed, s.position);
    shadowTarget.copy(s.position);
    focus.copy(s.position);
  }
  if (ribbon && aimPath) ribbon.update(realDt, aimPath.points, { visible: state === 'aim' && aimPath.band.visible, lock: !!(spot && spotAnswer), radius: spec ? spec.outerRadius : 0 });
  if (touch) touch.update(realDt);
  syncShell();
  if (state === 'aim') refreshRampButton();
  if (state === 'aim') placeRampScreen(); else rampScreen.ok = false;
  // (a ramp drag that the touch layer dropped, a menu opening over it: set the ramp down where it is)
  if (rampDrag && (!touch || !touch.g || touch.g.kind !== 'ramp')) onRampDrag('end', 0, 0);
  if (shell && shell.setRampChip) shell.setRampChip(rampScreen.ok && shell.h && shell.h.rampButton ? (_chipXY.x = rampScreen.cx, _chipXY.y = rampScreen.cy, _chipXY) : null, !!rampDrag);
  if (speedLines) speedLines.update(state === 'run' && body ? speedLineTarget(body.stats.speed, rig.mode, settings.motion) : 0, realDt);

  if (menuOpen && site && !lookCam) {
    // the Main Menu: the camera circles the spot, slowly, high enough to see the hill around it
    const a = elapsed * 0.09, p = site.position;
    const cx = p.x + Math.sin(a) * 16, cz = p.z + Math.cos(a) * 16;
    // (never inside the hill: at least 3 m over the ground under the camera)
    camera.position.set(cx, Math.max(p.y + 6.5, terrain.heightAt(cx, cz) + 3), cz); camera.lookAt(p.x, p.y + 0.5, p.z);
    focus.copy(p); shadowTarget.copy(p);
  }
  if (lookCam) {
    // test hook: look at any part of the hill from anywhere
    camera.position.set(lookCam[0], lookCam[1], lookCam[2]); camera.lookAt(lookCam[3], lookCam[4], lookCam[5]);
    if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
    focus.set(lookCam[3], lookCam[4], lookCam[5]); shadowTarget.copy(focus);
  }
  if (!(state === 'run' && body)) targets.update(dt, elapsed, null);
  if (chat.visible) chat.place(state === 'aim' ? 'aim' : state === 'run' || state === 'mpwait' || state === 'mpwatch' ? 'run' : state === 'result' ? 'result' : 'menu');
  if (mpOn() || ghost.wheel) {
    mpStream(dt);
    if (!ghostMoved) ghostUpdate(dt);
    ghostMoved = false;
    mpPillAcc += dt;
    if (mpPillAcc > 0.3 && mpOn() && state === 'run' && ghost.has) { mpPillAcc = 0; lobby.status(`Them: ${Math.round(ghost.distance)} m · ${Math.round(ghost.score)} pts`); }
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

  // what the hill knows about the tyre this frame: mine, or (watching) theirs
  const tb = (state === 'run' || state === 'result' || state === 'mpwait') && body && !(watch === 'run' && ghost.has) ? body : null;
  if (tb) {
    tyreState.x = tb.position.x; tyreState.y = tb.position.y; tyreState.z = tb.position.z; tyreState.r = spec.outerRadius;
    tyreState.vx = tb.velocity.x; tyreState.vz = tb.velocity.z; tyreState.speed = tb.stats.speed; tyreState.onFire = mayhem.onFire;
    props.tyre = tyreState;
  } else if (watch === 'run' && ghost.has && ghost.wheel) {
    tyreState.x = ghost.position.x; tyreState.y = ghost.position.y; tyreState.z = ghost.position.z; tyreState.r = ghost.spec.outerRadius;
    tyreState.vx = ghost.velocity.x; tyreState.vz = ghost.velocity.z; tyreState.speed = ghost.speed || 0; tyreState.onFire = !!ghost.fire;
    props.tyre = tyreState;
  } else props.tyre = null;
  props.eye = camera.position;
  if (sfx) { placeEar(); ambienceFrame(realDt); }
  veilFrame();
  puppetOn = props.tyre === tyreState && !tb;      // (what their tyre sets off here is seen and heard, not scored)
  props.update(dt);
  puppetOn = false;
  particles.update(dt);
  mayhem.update(dt);
  if (ghost.fire && ghost.wheel && ghost.wheel.visible && ghost.has) { mayhem.flames(ghost.position, ghost.spec.outerRadius, dt, ghost.velocity, ghost.look); mayhem.lampAt(ghost.position, ghost.spec.outerRadius, ghost.look); }
  if (terrain.update) terrain.update(elapsed);
  sky.update(dt, camera.position);
  aimShadow(shadowTarget);
  if (restoreBakes && !worldBusy && !renderer.getContext().isContextLost()) afterContextRestored();
  bakeTick(realDt);
  contactFrame();
  placeBlob(wheelBlob, wheel && wheel.visible && state !== 'shed' ? wheel.position : null, spec ? spec.outerRadius : 0.3);
  placeBlob(ghostBlob, ghost.wheel && ghost.wheel.visible && ghost.has ? ghost.position : null, ghost.spec ? ghost.spec.outerRadius : 0.3);

  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  const tRender0 = performance.now();
  if (!noDraw && !contextLost) renderer.render(scene, camera);
  if (!window.__tyrerollBooted) { window.__tyrerollBooted = true; perf.bootMs = Math.round(performance.now()); }
  // what the frame cost on the CPU, and what the main view drew (read before the garage preview resets the counters)
  const tRender1 = performance.now();
  perf.updateMs += ((tRender0 - tFrame0) - perf.updateMs) * 0.1;
  perf.renderMs += ((tRender1 - tRender0) - perf.renderMs) * 0.1;
  perf.frameMs += (dt * 1000 - perf.frameMs) * 0.1;
  // frames counted over each whole second, and the longest one in it (a smoothed average hides a stutter)
  perf._n++; perf._t += rawDt; if (rawDt * 1000 > perf._worst) perf._worst = rawDt * 1000;
  if (perf._t >= 1) { perf.fps = perf._n / perf._t; perf.worstMs = perf._worst; perf._n = 0; perf._t = 0; perf._worst = 0; }
  perf.calls = renderer.info.render.calls; perf.triangles = renderer.info.render.triangles;
}

let freezeCam = null, lookCam = null, holdSim = false;
let realDt = 1 / 60;      // this frame's wall-clock time (set at the top of frame())

// The state of the game as plain data, for scripted checks and the diagnostics panel. Nothing here reads a mesh
// to find out what the game is doing: it reports what the simulation, the renderer and the audio say themselves.
function snapshot() {
  const r3 = (v) => (v ? [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)] : null);
  const st = body && body.stats;
  const mem = renderer.info.memory;
  return {
    v: 1, three: THREE.REVISION, shaders: { patched: patchLog.applied, failed: patchLog.failed }, baked: baked ? { ms: { ...baked.ms }, pending: baked.pending, casters: (baked._casters || []).length, on: baked.uniforms.uBakeOn.value.toArray() } : null, state, paused: pauser.paused, gfx, night,
    site: site ? site.id : null, seed: props ? props.seed : null,
    run: body && st ? {
      t: +runTime.toFixed(3), pos: r3(body.position), vel: r3(body.velocity), speed: +st.speed.toFixed(3),
      distance: +st.distance.toFixed(2), airborne: !!st.airborne, airTime: +(st.airTime || 0).toFixed(3),
      ground: body.ground ? body.ground.id : null, body: body.state, score: scoring ? scoring.liveScore : 0,
    } : null,
    camera: { pos: r3(camera.position), fov: +camera.fov.toFixed(1) },
    render: {
      calls: perf.calls, triangles: perf.triangles, geometries: mem.geometries, textures: mem.textures,
      programs: renderer.info.programs ? renderer.info.programs.length : 0,
      dpr: renderer.getPixelRatio(), canvas: [canvas.width, canvas.height], gl: perf.gl,
    },
    perf: { fps: +perf.fps.toFixed(1), worstMs: +perf.worstMs.toFixed(1), frameMs: +perf.frameMs.toFixed(2), updateMs: +perf.updateMs.toFixed(2), renderMs: +perf.renderMs.toFixed(2), gfxAuto: !gfxPinned(), bootMs: perf.bootMs, safe: perf.safe, rendererAttempt: perf.rendererAttempt },
    audio: sfx ? sfx.report() : null,
    music: music ? music.report() : null,
    voice: voice ? voice.report() : null,
    mp: mp ? {
      active: mpOn(), mode: mpMode, turns: mpTurns, watch, ghostHas: ghost.has, wrongVersion: mp.stats ? mp.stats.wrongVersion : 0, stale: mp.stats ? mp.stats.stale || 0 : 0, props: propSync, playout: ghost.po.report(), events: ghost.events.stats, eventsWaiting: ghost.events.length, gate: { holding: gate.holding, waiting: gate.q.length, ...gate.stats }, link: mp.t && mp.t.report ? mp.t.report() : null,
      ghostPos: r3(ghost.position),
    } : null,
  };
}
// test hook: advance the run without rendering (software GL in CI is far slower than real time)
/** When a run is over: stopped (or sunk, or floating still, or two minutes gone), then a short tail; off the map, sooner.
 *  Since 1.25 also when it has run out of puff (game/runEnd.js), said and heard at once. */
function runEnds(dt) {
  const stopped = body.state === 'stopped' || body.state === 'sunk';
  const why = runEnd.step(dt, runTime, body.stats.speed);
  const capped = runTime > 120, drifted = body.waterState === 'floating' && runTime > 8 && body.stats.speed < 0.4;
  if ((stopped || capped || drifted || why) && endTimer < 0) {
    endTimer = 1.6;
    // still moving: say why (out of puff, adrift on the water, or two minutes up)
    // (and the other phone is told the same, played when its picture of my tyre gets there: END_SAY)
    if (!stopped && !drifted) { const w = capped ? 2 : body.waterState ? 1 : 0; endSay(w); mpEvent({ e: 'd', w }); }
  }
  // the run is over: the tyre is braked to a stop and held there (TyreBody.settle), so it does not roll on behind
  // the result card breaking things nobody scores, nothing wakes it again, and in two-player the hill does not go on
  // changing on one phone after the run is over. Not while it is in the water (it floats); tried every frame of the
  // pause, so a tyre wading out at the end is settled once it is out.
  if (endTimer >= 0 && !body.waterState) body.settle();
  if (body.position.y < -50 || Math.abs(body.position.x) > 1100 || Math.abs(body.position.z) > 1100) if (endTimer < 0) endTimer = 0.5;
  if (endTimer >= 0) { endTimer -= dt; if (endTimer < 0) finishRun(); }
}

/** A run called over while still moving: why, in words and with a sound (mine, or the other phone's when watching). */
function endSay(w) { hud.toast(END_SAY[w] || END_SAY[0], 1500); sfx.ding(); }

/** For tools (tools/spot-scores.cjs): run the throw to its end as the game would, without drawing; the result, or null. */
let lastResult = null;
function playOut(maxSeconds = 150) {
  for (let t = 0; t < maxSeconds && state === 'run' && body; t += 1 / 60) { fastForward(1 / 60); if (state === 'run') runEnds(1 / 60); }
  if (state === 'run') finishRun();
  return lastResult;
}

function fastForward(seconds) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n && state === 'run' && body; i++) {
    tyreState.x = body.position.x; tyreState.y = body.position.y; tyreState.z = body.position.z; tyreState.r = spec.outerRadius;
    tyreState.vx = body.velocity.x; tyreState.vz = body.velocity.z; tyreState.speed = body.stats.speed; tyreState.onFire = mayhem.onFire; props.tyre = tyreState;
    body.step(1 / 60, terrain, props); props.update(1 / 60); mayhem.update(1 / 60); runTime += 1 / 60;
    award(scoring.update(1 / 60, body.stats));
    tape.push(scoring.time, body.position, body.quaternion);
    trackAndDeform(1 / 60); tracks.update(1 / 60); hitTargets(1 / 60);
    rollDust(1 / 60); particles.update(1 / 60);
    wheel.position.copy(body.position); wheel.quaternion.copy(body.quaternion);
    rig.follow(1 / 60, body, spec.outerRadius, 1 / 60);      // (stepped time: a scripted run's shake is repeatable)
  }
}

/**
 * For checks (rule 3): the result card with a made-up run. records: that many of its lines beat a best stored just
 * below them; feat: the id of a rare feat (highlights.js) whose medals the run has; pb: a personal best.
 */
function demoResult({ records = 2, feat = FEAT_TABLE[0] && FEAT_TABLE[0].id, pb = true, total = 2480, versus = null } = {}) {
  // (a test hook: the bests it sets up, and the ones the card would store, are put back as they were afterwards)
  const keep = [LINE_BESTS_KEY, 'tyreroll.best.v1'].map((k) => { try { return [k, safeStore.getItem(k)]; } catch (_) { return [k, null]; } });
  try {
  const lines = [['Distance', '512 m', 512], ['Big air', '6.1 m high', 122], ['Hang time', '2.4 s', 96], ['Bounces', '11', 31],
    ['Top speed', '71 km/h', 102], ['Fence posts snapped', 'x4', 240], ['Combo bonus', 'best x3 chain', 180], ['Stuck the landing', 'and kept rolling', 75]]
    .map(([label, value, points]) => ({ label, value, points }));
  const bests = {};
  lines.forEach((l, i) => { bests[l.label] = i < records ? Math.max(1, l.points - 10) : l.points + 50; });
  safeStore.setItem(LINE_BESTS_KEY, JSON.stringify(bests));
  if (!pb) { const b = JSON.parse(safeStore.getItem('tyreroll.best.v1') || '{}'); b.byCombo = { ...(b.byCombo || {}), [`${selection ? selection.tyreId : '?'}|${selection ? selection.siteId : '?'}`]: total + 1 }; safeStore.setItem('tyreroll.best.v1', JSON.stringify(b)); }
  const f = FEAT_TABLE.find((x) => x.id === feat);
  const medals = (f ? f.needs : ['longhaul']).map((id) => ({ id, name: id }));
  // (as a real throw ends: the aim controls go)
  touch.setMode('off'); if (aimPath) aimPath.hide();
  state = 'result';
  const res = showRunEnd({ total, lines, medals, headline: 'Sweet as!', bill: 0 }, { noMissions: true, distance: 512, ...(versus ? { versus } : {}) });
  syncShell();
  return res;
  } finally {
    for (const [k, v] of keep) { try { if (v === null) localStorage.removeItem(k); else safeStore.setItem(k, v); } catch (_) {} }
  }
}
window.__tyre = { bootMarks, aimAt(x, z) { if (state !== 'aim') return null; setSpot({ x, y: terrain.heightAt(x, z), z }); return spotFinish(); }, get spot() { return spot ? { ...spot, answer: spotAnswer, solving: !!spotJob, marker: spotMarker.state, pending: !!spotPending, swipePower: spotSwipe } : null; }, pickSpot, setAimMode(m) { if (m !== 'spot') clearSpot(); }, get spotLaunchWaiting() { return !!spotLaunch; }, loadArea, buildings() { return props.wrecks ? props.wrecks.list.map((w) => ({ id: w.id, name: w.name, x: w.x, y: w.y, z: w.z, r: w.r, top: w.top, J: w.J, down: w.down })) : []; }, wreck(id, dx = 0, dz = 1) { return props.wrecks ? props.wrecks.force(id, dx, dz) : null; }, failNextBuild() { failNextBuild = true; }, get area() { return areaId; }, get worldBusy() { return worldBusy; }, hill() { return { colliders: props.colliders.length, puppet: props.puppet, broken: brokenOn(props) }; }, get mayhem() { return mayhem; }, get gfx() { return gfx; }, setGfx, get aimPath() { return aimPath; }, look(...a) { lookCam = a.length >= 6 ? a : null; }, wallet, get myLook() { return myLook; }, get chat() { return chat; }, get watch() { return watch; }, get mpTurns() { return mpTurns; }, get puppet() { return puppetOn; }, setRamps, swivelRamp, setRampLevel, rampHit, setAim(y) { if (state !== 'aim' || !Number.isFinite(y)) return null; aimYaw = y; turnAim(); return aimYaw; }, get rampLevel() { return stands[0] ? stands[0].level : rampChoice; }, get rampChoice() { return rampChoice; }, get stands() { return stands; }, edgeWall() { const W = props.edgeWall; return W ? { ...EDGE_WALL, pieces: W.pieces.length, broken: W.pieces.filter((c) => c.broken).length, gates: W.gates, triangles: W.triangles } : null; }, get rampSet() { return rampSet; }, dragRampBy, get rampScreen() { return { ...rampScreen, q: [...rampScreen.q] }; }, get rampOffsets() { return Object.fromEntries(rampOffsets); }, ceilingAt, get camDucked() { return rig ? rig.ducked : false; }, get runEnd() { return runEnd; }, get mp() { return mp; }, get ghost() { return ghost; }, get targets() { return targets; }, get lobby() { return lobby; }, get shell() { return shell; }, get shellState() { return shellM ? shellM.state : null; }, get shellLog() { return shellM ? shellM.log.slice() : []; }, get touch() { return touch; }, get prog() { return prog; }, setProg(o) { prog = { ...prog, ...o }; saveProg(); refreshWallet(); shellKey = -1; syncShell(); return prog; }, get picks() { return picks; }, openShed, closeShed, openMenu, closeMenu, get menuOpen() { return menuOpen; }, shedCycle, shedCategory, shedAction, openOverlook, closeOverlook, overlookPick, overlookBiome, openGear, closeGear, openRankRoad, closeRankRoad: () => shell.closeRoad('code'), get roadOpen() { return !!(shell && shell.roadOpen); }, rollAgain, goReady, get bench() { return bench; }, get pins() { return pins; }, get scoring() { return scoring; }, renderer, fastForward, freeze(dist = 2.2, height = 0.5, angle = 0.6) { freezeCam = dist ? { dist, height, angle } : null; }, get rig() { return rig; }, get settings() { return settings; }, setShake, setMusic, changeSetting, get haptics() { return haptics; }, get timeFx() { return timeFx; }, get speedLines() { return speedLines; }, get throws() { return throwCount(); }, overrideThrows, get music() { return music; }, get voice() { return voice; }, get games() { return games; }, get state() { return state; }, get body() { return body; }, get terrain() { return terrain; }, get props() { return props; }, get grass() { return grass; }, get scenery() { return cutouts ? { kinds: cutouts.userData.scenery, triangles: cutouts.userData.triangles } : null; }, sceneryAt(id, i) { return cutouts ? cutouts.userData.at(id, i) : null; }, get tracks() { return tracks; }, get limits() { return limits; }, startAim, startDaily, get daily() { return daily; }, launch, finishRun, pause: () => pauser.request('test'), resume: () => pauser.resume(), get paused() { return pauser.paused; }, get about() { return aboutSec; }, playOut, bestBit: () => startBestBit(), stopBestBit, get bestBitInfo() { return { on: bestBit.on, t: bestBit.t, moment: bestBit.m, taped: tape.n, calm: !!bestBit.calm }; }, snapshot, demoResult, shareThrow, get shareCanvas() { return shareCanvas; }, hold(on = true) { holdSim = !!on; }, get veil() { return veilEl ? veilEl.className : ''; }, get ambience() { return { sea: seaK, wait: sheepCalls.wait, on: !pauser.paused }; }, snapAmbience, get perf() { return perf; }, get particles() { return particles; }, get sfx() { return sfx; }, get wheel() { return wheel; }, get baked() { return baked; }, get contact() { return contact; }, get flashLights() { return flashLights; }, get ribbon() { return ribbon ? { shown: ribbon.shown, visible: ribbon.mesh.visible, color: ribbon.material.color.getHex() } : null; }, get models() { return modelsUsed; }, setNight, get night() { return night; } };

boot().catch(err => {
  console.error(err);
  if (window.__tyrerollBootFailed) { window.__tyrerollBootFailed(err); return; }
  bootText.innerHTML = '';
  const d = document.createElement('div'); d.className = 'err';
  d.textContent = 'Could not start: ' + (err && err.message || err);
  bootText.appendChild(d);
});
