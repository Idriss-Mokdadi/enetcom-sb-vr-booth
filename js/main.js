import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { SBCS, SB } from './content.js';
import { createPlanets } from './planets.js';
import { ChapterView } from './chapterview.js';
const EVENTS = [...SBCS, SB];
import { PHOTOS } from './photos.generated.js';
import { createEnvironment } from './environment.js';
import { THEMES, setTheme, registerGlow } from './themes.js';
import { VARIANTS, createVariantExtras, hideExtras, makeEarth, FX, setFit, getFit } from './variants.js';
import { createDive } from './dive.js';
import { createLogo } from './logo.js';
import { createTrail } from './ribbon.js';
import { arcPoint, ARC } from './timeline.js';
import { Input } from './input.js';
import { loadFonts, TextureQueue, glowTexture } from './textures.js';
import { Tweens, ease, seg, lerp, damp, angleDelta } from './util.js';
import { createAmpyStory } from './ampy-story.js';
import { progressRingMaterial } from './ui.js';
import { canvasTexture } from './textures.js';
import { remoteTopic, startRemote } from './remote.js';
import { createMemories, MEMORY_MODES } from './memories.js';

const ui = {
  loader: document.getElementById('loader'),
  bar: document.getElementById('loader-bar'),
  vr: document.getElementById('btn-vr'),
  vrNote: document.getElementById('vr-note'),
  replay: document.getElementById('btn-replay'),
  gaze: document.getElementById('btn-gaze'),
  chrome: document.getElementById('chrome'),
  restart: document.getElementById('btn-restart'),
};
const progress = (f) => (ui.bar.style.transform = `scaleX(${f})`);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.localClippingEnabled = true;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.6);
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02060d);
const skyColor = new THREE.Color(0x02060d);
const BLACK = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 220);
camera.position.set(0, 1.6, 0);
scene.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const world = new THREE.Group();
scene.add(world);

const hemi = new THREE.HemisphereLight(0x9cc4f0, 0x081a30, 0.7);
world.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(2.5, 4.5, 2);
const rim = new THREE.DirectionalLight(0xff8a3a, 1.6);
rim.position.set(-4, 2.5, -9);
const sweep = new THREE.PointLight(0xffe2c0, 0, 3.2, 2);
world.add(key, rim, sweep);

const env = createEnvironment();
world.add(env.group);

const tweens = new Tweens();
const queue = new TextureQueue(renderer);
const input = new Input({ renderer, camera, scene, dom: renderer.domElement });
const DESK_PITCH = -0.1;
input.pitch = input.pitchT = DESK_PITCH;

const LOGO_POS = new THREE.Vector3(0, 1.72, -4.2);
const EMBLEM_POS = new THREE.Vector3(0, 2.98, -5.2);
const EMBLEM_SCALE = 0.5;

const BASE_T = {
  pulse: [0.2, 3.4],
  orbit: [0.7, 3.25],
  turns: 1.12,
  zipIn: [3.25, 3.85],
  sweep: [5.6, 7.0],
  zipOut: [7.75, 8.2],
  dive: [8.2, 9.15],
  move: [8.25, 9.6],
  arc: [9.15, 10.35],
  swooshBack: [9.85, 10.5],
  hint: [10.7, 11.3],
  end: 11.4,
};

const variant = VARIANTS[0];
const themeId = 'night';
const SHIFTED = ['zipOut', 'dive', 'move', 'arc', 'swooshBack', 'hint'];
function makeT(v) {
  const o = { ...BASE_T, ...(v.T || {}) };
  const sh = o.shift || 0;
  for (const k of SHIFTED) o[k] = o[k].map((x) => x + sh);
  o.end += sh;
  return o;
}
const T = makeT(variant);
let extras;
let introEndTime = 0;

let logo, timeline, gallery, trailA, trailB, trailZ, story, memories;
let curveA, curveB, curveZ;
const comet = new THREE.Group();
const cometGlow = new THREE.Sprite(registerGlow(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff7a1a, transparent: true, depthWrite: false, toneMapped: false })));
const cometCore = new THREE.Sprite(registerGlow(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff1dc, transparent: true, depthWrite: false, toneMapped: false })));
cometGlow.scale.setScalar(0.55);
cometCore.scale.setScalar(0.13);
comet.add(cometGlow, cometCore);
comet.renderOrder = 6;

let introT = 0;
let introPlaying = false;
let waiting = false;
let followYaw = 0;
let lastActivity = performance.now();
const tmpV = new THREE.Vector3();

function buildCurves() {
  logo.root.position.copy(LOGO_POS);
  logo.root.scale.setScalar(1);
  logo.root.rotation.set(0, 0, 0);
  logo.resetPieces();
  world.updateMatrixWorld(true);
  const line = logo.centerlineWorld().map((p) => world.worldToLocal(p));
  const tip = line[0];
  const hook = line[line.length - 1];
  curveZ = new THREE.CatmullRomCurve3(line, false, 'centripetal');

  let pts;
  if (variant.orbit) pts = variant.orbit(tip, LOGO_POS.clone());
  else {
    const rTip = Math.hypot(tip.x, tip.z);
    const aTip = Math.atan2(tip.x, -tip.z);
    const a0 = aTip - Math.PI * 2 * T.turns;
    pts = [];
    const steps = Math.round(80 * T.turns);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = lerp(a0, aTip, u);
      const r = lerp(2.7, rTip, ease.inOutSine(u));
      const y = lerp(0.3, tip.y, ease.inOutSine(u)) + Math.sin(u * Math.PI * 2) * 0.18 * (1 - u);
      pts.push(new THREE.Vector3(Math.sin(a) * r, y, -Math.cos(a) * r));
    }
    pts[pts.length - 1].copy(tip);
  }
  curveA = new THREE.CatmullRomCurve3(pts, false, 'centripetal');

  const left = arcPoint(0);
  const tan = new THREE.Vector3(Math.cos(-ARC.span), 0, Math.sin(-ARC.span));
  curveB = new THREE.CatmullRomCurve3(
    [
      hook.clone(),
      new THREE.Vector3(hook.x + 0.9, hook.y - 0.1, hook.z + 0.6),
      new THREE.Vector3(1.1, 0.62, -2.3),
      new THREE.Vector3(-0.3, 0.5, -1.75),
      left.clone().addScaledVector(tan, -0.35),
      left.clone(),
    ],
    false,
    'centripetal'
  );

  for (const t of [trailA, trailB, trailZ]) if (t) { world.remove(t); t.geometry.dispose(); }
  trailA = createTrail(curveA, { segments: Math.round(380 * T.turns), width: 0.075, length: 0.3 / T.turns * 1.12 });
  trailZ = createTrail(curveZ, { segments: 120, width: 0.06, length: 0.8 });
  trailB = createTrail(curveB, { segments: 260, width: 0.06, length: 0.45 });
  world.add(trailA, trailZ, trailB);
}

function applyIntro(t) {
  env.setFade(ease.inOutSine(seg(t, 0, 1.3)));
  env.setPulse(lerp(-0.5, 16, ease.outCubic(seg(t, ...T.pulse))));

  const sA = seg(t, ...T.orbit);
  const hA = ease.inOutCubic(sA);
  const drainA = seg(t, T.orbit[1], T.orbit[1] + 0.5);
  trailA.material.uniforms.uHead.value = t < T.orbit[0] ? -1 : hA + drainA * (trailA.material.uniforms.uLen.value + 0.01);
  trailA.visible = t >= T.orbit[0] && drainA < 1;

  const sZ = ease.inOutSine(seg(t, ...T.zipIn));
  const sZo = ease.inOutSine(seg(t, ...T.zipOut));
  const zipping = t >= T.zipIn[0] && t <= T.zipIn[1] + 0.6;
  const unzipping = t >= T.zipOut[0] && t <= T.zipOut[1] + 0.3;
  trailZ.visible = zipping || unzipping;
  if (zipping) trailZ.material.uniforms.uHead.value = sZ + seg(t, T.zipIn[1], T.zipIn[1] + 0.6) * 0.81;
  if (unzipping) trailZ.material.uniforms.uHead.value = sZo + seg(t, T.zipOut[1], T.zipOut[1] + 0.3) * 0.81;

  const sB = ease.inOutCubic(seg(t, ...T.dive));
  const drainB = seg(t, T.dive[1], T.dive[1] + 0.4);
  trailB.visible = t >= T.dive[0] && drainB < 1;
  trailB.material.uniforms.uHead.value = sB + drainB * 0.46;

  const reveal = timeline.setIntro(t, T.arc[0], T.arc[1] - T.arc[0]);
  timeline.track.visible = t >= T.arc[0] - 0.01;

  let cometVisible = true;
  if (t < T.orbit[0]) cometVisible = false;
  else if (t < T.orbit[1]) curveA.getPointAt(hA, comet.position);
  else if (t < T.zipIn[1]) curveZ.getPointAt(sZ, comet.position);
  else if (t < T.zipOut[0]) cometVisible = false;
  else if (t < T.zipOut[1]) curveZ.getPointAt(sZo, comet.position);
  else if (t < T.dive[1]) curveB.getPointAt(sB, comet.position);
  else if (t < T.arc[1] + 0.35) arcPoint(Math.min(1, reveal), comet.position);
  else cometVisible = false;
  comet.visible = cometVisible;
  const cometFade = t > T.arc[1] ? 1 - seg(t, T.arc[1], T.arc[1] + 0.35) : Math.min(1, seg(t, T.orbit[0], T.orbit[0] + 0.3) + (t > T.zipOut[0] ? 1 : 0));
  cometGlow.material.opacity = cometFade;
  cometCore.material.opacity = cometFade;

  logo.resetPieces();
  hideExtras(extras, logo);
  const r = variant.apply(t, { logo, extras, time, comet }) || {};
  scene.background.copy(skyColor).lerp(BLACK, r.black || 0);
  if (r.noComet) comet.visible = false;
  if (r.noTrails) trailA.visible = trailZ.visible = false;
  story.apply(t, variant.id === 'ampy');
  if (r.env !== undefined) env.setFade(r.env);
  if (r.pulseOff) env.setPulse(-0.5);
  env.setFloor(r.floor === undefined ? true : r.floor);

  const m = ease.inOutCubic(seg(t, ...T.move));
  logo.root.position.lerpVectors(LOGO_POS, EMBLEM_POS, m);
  logo.root.scale.setScalar(lerp(1, EMBLEM_SCALE, m));
  logo.root.rotation.y = Math.sin(m * Math.PI) * 0.28;
  if (r.rootPos && m <= 0) {
    logo.root.position.copy(r.rootPos);
    logo.root.scale.setScalar(r.rootScale);
    if (r.rootRotY !== undefined) logo.root.rotation.y = r.rootRotY;
  }

  if (r.ownReveal) {}
  else if (t < T.zipIn[0]) logo.hideAll();
  else if (t <= T.zipIn[1]) logo.setReveal(sZ, 'in');
  else if (t < T.zipOut[0]) logo.revealAll();
  else if (t <= T.zipOut[1]) logo.setReveal(sZo, 'out');
  else if (t < T.swooshBack[0]) logo.hideAll();
  else if (t <= T.swooshBack[1]) logo.setReveal(ease.inOutSine(seg(t, ...T.swooshBack)), 'in');
  else logo.revealAll();

  const swooshOn = (t >= T.zipIn[0] && t < T.zipOut[1]) || t >= T.swooshBack[0];
  logo.swooshGlow.material.opacity = swooshOn ? 0.35 * (r.glowMul ?? 1) * (t >= T.swooshBack[0] ? seg(t, ...T.swooshBack) : seg(t, T.zipIn[1] - 0.2, T.zipIn[1] + 0.4) * (1 - seg(t, ...T.zipOut))) : 0;
  logo.halo.material.opacity = 0.55 * ease.outCubic(seg(t, 3.0, 4.6)) * lerp(1, 0.6, m) * (r.haloMul === undefined ? 1 : r.haloMul);

  const sw = seg(t, ...T.sweep);
  sweep.position.set(lerp(-2.6, 2.6, ease.inOutSine(sw)), LOGO_POS.y + 0.25, LOGO_POS.z + 0.65);
  sweep.intensity = Math.sin(sw * Math.PI) * 7;

}

function startIntro() {
  if (memories) memories.stop();
  waiting = false;
  startGate.visible = false;
  gallery.clearImmediate();
  timeline.setActive(null);
  tweens.clear();
  recenter();
  introT = 0;
  introPlaying = true;
  input.locked = true;
  timeline.group.rotation.y = 0;
  followYaw = 0;
  story.reset(variant.id === 'ampy');
  applyIntro(0);
}

const startGate = new THREE.Group();
startGate.visible = false;
scene.add(startGate);
const gateLogo = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 / 3.27), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
{
  const img = new Image();
  img.src = 'assets/logo/logo-white.png';
  img.decode().then(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = Math.round((1024 * img.naturalHeight) / img.naturalWidth);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    gateLogo.material.map = t;
    gateLogo.geometry = new THREE.PlaneGeometry(0.42, (0.42 * c.height) / c.width);
    gateLogo.material.needsUpdate = true;
  });
}
const gateBase = new THREE.Mesh(new THREE.RingGeometry(0.255, 0.262, 96), new THREE.MeshBasicMaterial({ color: 0x6f8fb3, transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
const gateRing = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.268, 96), progressRingMaterial(0xff7a1a));
gateRing.position.z = gateBase.position.z = -0.002;
const gateHint = new THREE.Mesh(
  new THREE.PlaneGeometry(0.62, 0.62 * (90 / 1024)),
  new THREE.MeshBasicMaterial({
    map: canvasTexture(1024, 90, (g, w, h) => {
      g.font = '600 34px Montserrat';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(214,230,246,0.85)';
      g.fillText('LOOK AT THE LOGO TO START', w / 2, h / 2);
    }),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
);
gateHint.position.y = -0.36;
const gateHit = new THREE.Mesh(new THREE.CircleGeometry(0.27, 48), new THREE.MeshBasicMaterial({ visible: false }));
startGate.add(gateBase, gateRing, gateLogo, gateHint, gateHit);
const gateTmp = new THREE.Vector3();
input.add(gateHit, {
  always: true,
  dwell: 1.8,
  onProgress: (p) => (gateRing.material.uniforms.uProgress.value = p),
  onSelect: () => {
    if (!waiting) return;
    waiting = false;
    startGate.visible = false;
    startIntro();
  },
});

function restart() {
  waitForGaze();
}

function waitForGaze() {
  startIntro();
  waiting = true;
  if (!renderer.xr.isPresenting) {
    input.yawT = input.yaw = 0;
    input.pitchT = input.pitch = DESK_PITCH;
    camera.rotation.set(DESK_PITCH, 0, 0, 'YXZ');
    camera.updateMatrixWorld();
  }
  placeGate();
  startGate.visible = true;
}

const gateDir = new THREE.Vector3();
const gateTo = new THREE.Vector3();
function headPose() {
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  cam.getWorldPosition(gateTmp);
  cam.getWorldDirection(gateDir);
  gateDir.y = THREE.MathUtils.clamp(gateDir.y, -0.35, 0.35);
  gateDir.normalize();
}
function placeGate() {
  headPose();
  startGate.position.copy(gateTmp).addScaledVector(gateDir, 1.8);
  startGate.lookAt(gateTmp);
}
function keepGateInView() {
  headPose();
  gateTo.copy(startGate.position).sub(gateTmp);
  const far = Math.abs(gateTo.length() - 1.8) > 0.6;
  if (far || gateTo.normalize().dot(gateDir) < 0.6) placeGate();
}

let restartLogo = null;
function buildRestartLogo() {
  const g = new THREE.Group();
  g.position.set(0, 3.55, -1.75);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 64), new THREE.MeshBasicMaterial({ color: 0x0b2142, transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false }));
  const base = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.31, 96), new THREE.MeshBasicMaterial({ color: 0x6f8fb3, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.296, 0.322, 96), progressRingMaterial(0xff7a1a));
  const mark = new THREE.Mesh(gateLogo.geometry, gateLogo.material);
  mark.scale.setScalar(1.15);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.7 * (90 / 1024)),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1024, 90, (c, w, h) => {
        c.font = '700 40px Montserrat';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = 'rgba(255,170,100,0.95)';
        c.fillText('LOOK HERE TO RESTART', w / 2, h / 2);
      }),
      transparent: true, depthWrite: false, toneMapped: false,
    })
  );
  label.position.y = -0.4;
  base.position.z = ring.position.z = 0.001;
  mark.position.z = 0.002;
  const hit = new THREE.Mesh(new THREE.CircleGeometry(0.33, 48), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(disc, base, ring, mark, label, hit);
  g.lookAt(new THREE.Vector3(0, 1.6, 0));
  g.visible = false;
  world.add(g);
  input.add(hit, {
    dwell: 2.4,
    onProgress: (p) => (ring.material.uniforms.uProgress.value = p),
    onSelect: () => {
      if (introPlaying || memories.playing) return;
      if (memories.mode === 'mosaic') memories.play('mosaic', () => restart());
      else restart();
    },
  });
  restartLogo = { g, mark, hit };
}

function finishIntro() {
  const stoppedAt = introT;
  introT = T.end;
  applyIntro(T.end);
  introPlaying = false;
  input.locked = false;
  comet.visible = false;
  introEndTime = time;
  story.finish(stoppedAt);
}

function applyTheme(id) {
  const t = setTheme(id);
  env.setTheme(t);
  logo.setTheme(t);
  hemi.intensity = t.lights.hemi;
  key.intensity = t.lights.key;
  rim.intensity = t.lights.rim;
  scene.environmentIntensity = t.lights.env;
  skyColor.set(t.sky.zenith);
  scene.background.copy(skyColor);
  timeline.refreshTheme();
  document.body.dataset.theme = id;
}

function recenter() {
  if (!renderer.xr.isPresenting) {
    world.position.set(0, 0, 0);
    world.rotation.set(0, 0, 0);
    return;
  }
  const xrCam = renderer.xr.getCamera();
  xrCam.getWorldPosition(tmpV);
  const dir = new THREE.Vector3();
  xrCam.getWorldDirection(dir);
  world.rotation.y = Math.atan2(-dir.x, -dir.z);
  world.position.set(tmpV.x, 0, tmpV.z);
}

function viewFrom(id) {
  return gallery.group.worldToLocal(timeline.nodeWorldPos(id));
}

function selectEvent(ev) {
  timeline.showHint(false);
  if (gallery.currentId !== ev.id) {
    const p = world.worldToLocal(timeline.nodeWorldPos(ev.id));
    gallery.group.rotation.y = -Math.atan2(p.x, -p.z);
  }
  const from = viewFrom(ev.id);
  if (gallery.currentId === ev.id) {
    gallery.closeNow(from);
    timeline.setActive(null);
    story.event(null);
    return;
  }
  gallery.open(ev, from);
  timeline.setActive(ev.id);
  story.event(ev);
}

let tlLogos;
function buildTimeline() {
  if (timeline) {
    world.remove(timeline.group);
    for (const nd of timeline.nodes) input.remove(nd.hit);
  }
  timeline = createPlanets(SBCS, SB, tlLogos);
  world.add(timeline.group);
  timeline.nodes.forEach((nd) => {
    input.add(nd.hit, {
      dwell: 1.25,
      onHover: (h) => (nd.hovered = h),
      onProgress: (p) => (nd.dwell.material.uniforms.uProgress.value = p),
      onSelect: () => selectEvent(nd.ev),
    });
  });
}
function cameraYawLocal() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  return Math.atan2(-dir.x, -dir.z) - world.rotation.y;
}

const marks = {};
const mark = (k) => (marks[k] = Math.round(performance.now()));
async function boot() {
  mark('start');
  progress(0.08);
  await loadFonts();
  mark('fonts');
  progress(0.2);
  logo = await createLogo();
  mark('logo');
  world.add(logo.root);
  progress(0.4);

  const logoList = await Promise.all(EVENTS.map((ev) => queue.load(ev.logo)));
  progress(0.7);

  tlLogos = Object.fromEntries(EVENTS.map((ev, i) => [ev.id, logoList[i]]));
  buildTimeline();
  buildRestartLogo();

  extras = await createVariantExtras(logo);
  extras.dive = await createDive(makeEarth);
  world.add(extras.dive.group);
  camera.add(extras.dive.flash);
  world.add(extras.pano.sphere);
  world.add(extras.pano.credit);
  applyTheme(themeId);
  gallery = new ChapterView({ parent: world, tweens, input, queue, camera });
  startBoothRemote();
  world.add(comet);
  story = await createAmpyStory({ scene, world, camera, input, onRestart: () => restart() });
  buildCurves();
  memories = createMemories({ scene, world, camera, input, getSbPos: () => timeline.nodeWorldPos('sb') });
  buildMemoryPicker();
  input.onLockedSelect = () => {
    if (memories.playing) return memories.skip();
    return !waiting && introT > 0.8 && finishIntro();
  };
  input.onActivity = () => (lastActivity = performance.now());

  mark('built');
  renderer.compile(scene, camera);
  mark('compiled');
  window.__booth.marks = marks;
  window.__booth.extras = extras;
  window.__booth.logo = logo;
  window.__booth.ready = true;
  progress(1);
  setTimeout(() => {
    ui.loader.classList.add('done');
    waitForGaze();
  }, 250);
}

let prev = performance.now();
let time = 0;
let frozen = false;
window.__booth = {
  at(t) {
    frozen = true;
    introPlaying = true;
    input.locked = true;
    introT = t;
    applyIntro(t);
  },
  play() {
    frozen = false;
  },
  waitForGaze() {
    waitForGaze();
  },
  get waiting() {
    return waiting;
  },
  look(yaw, pitch = DESK_PITCH) {
    input.yawT = input.yaw = yaw;
    input.pitchT = input.pitch = pitch;
  },
  open(i) {
    selectEvent(EVENTS[i]);
  },
  get story() {
    return story;
  },
  get gallery() {
    return gallery;
  },
  get memories() {
    return memories;
  },
  finish() {
    frozen = false;
    finishIntro();
  },
  state() {
    return { open: gallery.currentId, gazeT: input.gaze.t, gazeOn: !!input.gaze.handler, consumed: input.gaze.consumed, locked: input.locked, intro: introPlaying };
  },
  focus(i) {
    gallery.toggleFocus(gallery.items[i]);
  },
  setFit(f) {
    setFit(f, extras);
    if (frozen) applyIntro(introT);
  },
  getFit,
};
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - prev) / 1000);
  prev = now;
  time += dt;
  queue.update();
  if (!logo || !timeline || !gallery || !story) {
    renderer.render(scene, camera);
    return;
  }
  const xr = renderer.xr.isPresenting;

  if (restartLogo) restartLogo.g.visible = !introPlaying && !memories.playing;
  if (introPlaying) {
    if (waiting) {
      if (xr) keepGateInView();
      const k = 1 + 0.04 * Math.sin(time * 2.4);
      gateLogo.scale.setScalar(k);
    } else if (!frozen) {
      introT += dt;
      if (introT >= T.end) {
        finishIntro();
        if (memories.mode === 'travel') memories.play('travel');
      } else applyIntro(introT);
    }
  } else {
    if (restartLogo) restartLogo.mark.geometry = gateLogo.geometry;
    logo.root.position.y = EMBLEM_POS.y + Math.sin(time * 0.7) * 0.018;
    const since = time - introEndTime;
    logo.spin.rotation.y = Math.sin(since * 0.55) * 0.26 * Math.min(1, since / 2);
    const g = (time % 11) / 11;
    sweep.position.set(lerp(-1.1, 1.1, ease.inOutSine(seg(g, 0.0, 0.18))), EMBLEM_POS.y + 0.1, EMBLEM_POS.z + 0.45);
    sweep.intensity = Math.sin(seg(g, 0, 0.18) * Math.PI) * 4;
    if (xr && gallery.currentId && now - lastActivity > 120000) {
      gallery.closeNow(viewFrom(gallery.currentId));
      timeline.setActive(null);
    }
  }

  env.update(time);
  tweens.update(dt);
  input.update(dt, xr);
  timeline.update(dt, time);
  if (gallery) gallery.update(dt);
  memories.update(dt, !introPlaying);
  story.update(dt, {
    hidden: memories.playing, follow: introPlaying ? 0 : followYaw, camYaw: cameraYawLocal(), xr, intro: introPlaying, idle: (now - lastActivity) / 1000, open: !!gallery.currentId });
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') restart();
  if (e.key === ' ' && memories && memories.playing) memories.skip();
  else if (e.key === ' ' && introPlaying && !waiting) finishIntro();
  if (e.key === 'm' || e.key === 'M') playMemory();
  if (e.key === 'g' || e.key === 'G') toggleGaze();
});

function playMemory() {
  if (!memories || introPlaying) return;
  const m = memories.mode;
  if (m === 'travel' || m === 'mosaic') memories.play(m);
  else if (m === 'constellation') {
    memories.update(0, false);
    input.yawT = Math.PI + world.rotation.y;
    input.pitchT = 0.22;
  }
}

function buildMemoryPicker() {
  const lab = document.createElement('div');
  lab.id = 'lab';
  const blurbs = {
    travel: 'Plays after the intro: the crowds fly past left and right, year by year, until today lands in the SB planet.',
    mosaic: 'Plays as the ending (when the restart logo is gazed): the group photos tile into the SB logo, then zoom out.',
    constellation: 'Behind the visitor: the stars draw "13", each star a group photo. Gaze a star to open it.',
    off: 'No group photo scene.',
  };
  lab.innerHTML = '<div class="lab-title">Group photos</div><div class="row" id="mem-modes"></div><div class="blurb" id="mem-blurb"></div><div class="row"><button class="chip" id="mem-play"><span class="k">M</span>Play now</button></div>';
  document.body.appendChild(lab);
  const row = lab.querySelector('#mem-modes');
  const blurb = lab.querySelector('#mem-blurb');
  const sync = () => {
    for (const b of row.children) b.classList.toggle('on', b.dataset.id === memories.mode);
    blurb.textContent = blurbs[memories.mode];
  };
  for (const m of MEMORY_MODES) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.id = m.id;
    b.textContent = m.label;
    b.addEventListener('click', () => {
      b.blur();
      memories.setMode(m.id);
      sync();
    });
    row.appendChild(b);
  }
  lab.querySelector('#mem-play').addEventListener('click', (e) => {
    e.currentTarget.blur();
    playMemory();
  });
  sync();
}

let remote = null;

function startBoothRemote() {
  const topic = remoteTopic();
  if (!topic) return;
  remote = startRemote({ topic, onCommand: runRemote, getState: remoteState });
  remote.publish();
}

function remoteState() {
  return {
    intro: waiting ? 'waiting' : introPlaying ? 'playing' : 'done',
    theme: document.body.dataset.theme || themeId,
    gaze: input.gazeDesktop,
    vr: renderer.xr.isPresenting,
  };
}

function runRemote(c) {
  if (c.cmd === 'restart') restart();
  else if (c.cmd === 'replay') waitForGaze();
  else if (c.cmd === 'skip') {
    if (introPlaying && !waiting) finishIntro();
  } else if (c.cmd === 'gaze') {
    if (input.gazeDesktop !== !!c.arg) toggleGaze();
  } else if (c.cmd === 'theme') {
    if (THEMES.some((t) => t.id === c.arg)) applyTheme(c.arg);
  }
  if (remote) remote.publish();
}

input.gazeDesktop = true;
ui.gaze.classList.add('on');
function toggleGaze() {
  input.gazeDesktop = !input.gazeDesktop;
  ui.gaze.classList.toggle('on', input.gazeDesktop);
}
for (const b of [ui.replay, ui.restart]) b.addEventListener('click', () => {
  b.blur();
  waitForGaze();
});
ui.gaze.addEventListener('click', () => toggleGaze());

async function setupVR() {
  const ok = navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
  if (!ok) {
    ui.vr.disabled = true;
    ui.vrNote.textContent = window.isSecureContext ? 'VR headset not detected' : 'VR needs HTTPS or localhost';
    return;
  }
  ui.vr.addEventListener('click', async () => {
    if (renderer.xr.isPresenting) return renderer.xr.getSession().end();
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    let hidden = false;
    session.addEventListener('visibilitychange', () => {
      if (session.visibilityState === 'hidden') hidden = true;
      else if (session.visibilityState === 'visible' && hidden) {
        hidden = false;
        setTimeout(waitForGaze, 300);
      }
    });
    session.addEventListener('end', () => {
      ui.chrome.classList.remove('in-vr');
      document.body.classList.remove('in-vr');
      ui.vr.textContent = 'Enter VR';
      timeline.setHintText(false);
      env.setPixelScale(1);
      FX.pix = 1;
      input.yawT = input.yaw = 0;
      input.pitchT = input.pitch = DESK_PITCH;
      camera.position.set(0, 1.6, 0);
      waitForGaze();
    });
    await renderer.xr.setSession(session);
    ui.chrome.classList.add('in-vr');
    document.body.classList.add('in-vr');
    ui.vr.textContent = 'Exit VR';
    timeline.setHintText(true);
    env.setPixelScale(2.2);
    FX.pix = 2.2;
    setTimeout(waitForGaze, 400);
  });
}

setupVR();
boot().catch((err) => {
  console.error(err);
  ui.vrNote.textContent = 'Failed to load: ' + err.message;
});
