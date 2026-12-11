import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { Mascot, Splat, MOODS, loadMascotAssets, DEFAULT_PARTS, PART_CHOICES } from './mascot.js';

await Promise.all(['600 50px Montserrat', '800 30px Montserrat', '800 100px Montserrat'].map(f => document.fonts.load(f)));
await loadMascotAssets();

const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = .95;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const bg = document.createElement('canvas'); bg.width = 2; bg.height = 512;
{ const x = bg.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0b2142'); g.addColorStop(.55, '#06122a'); g.addColorStop(1, '#02060f'); x.fillStyle = g; x.fillRect(0, 0, 2, 512); }
scene.background = new THREE.CanvasTexture(bg); scene.background.colorSpace = THREE.SRGBColorSpace;
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .75;

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, .05, 100);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xcfe2f5, 0x0b2142, .5));
const key = new THREE.DirectionalLight(0xfff1e0, 1.8); key.position.set(2.5, 4, 3.5); scene.add(key);
const rim = new THREE.DirectionalLight(0x5fb0e8, 2.2); rim.position.set(-3, 2, -3); scene.add(rim);

const gc = document.createElement('canvas'); gc.width = gc.height = 256;
{ const x = gc.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(26,74,133,.55)'); g.addColorStop(.5, 'rgba(15,44,82,.3)'); g.addColorStop(1, 'rgba(6,18,42,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);

const LINES = {
  idle: '', hello: "Hi! I'm Ampy. Welcome to the IEEE ENET'Com SB booth!", talk: 'This is how I will talk to you during the visit.',
  walk: '', fly: 'Up we go!', fall: 'Whoaaa!', engineOut: '', paint: 'Fresh paint, almost done...', splash: 'Oops!', plug: "Let's power it up...",
  shock: '', dazed: "I'm fine... totally fine.", cheer: 'We won!', think: 'Hmm... which event first?', sleep: 'Zzz...',
  point: 'Look over there!', surprised: "Oh! You're here?", proud: 'Chapter of the Year, by the way.', laugh: 'Ha ha ha!'
};
const PART_NAMES = { chest: 'Chest', antenna: 'Antennas', frame: 'Screen frame', jetpack: 'Engine', colours: 'Colours', backlogo: 'Back of head' };

let parts = { ...DEFAULT_PARTS };
try { parts = { ...parts, ...JSON.parse(localStorage.getItem('ampyParts') || '{}') }; } catch (e) { }
const m = new Mascot(parts).addTo(scene);
const splat = new Splat(); splat.attach(camera);
m.on('splash', () => splat.play()).on('plugged', a => a.say('BZZZZT!!'));

const wc = document.createElement('canvas'); wc.width = 1024; wc.height = 512;
const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
const wall = new THREE.Mesh(new THREE.PlaneGeometry(1.3, .65), new THREE.MeshBasicMaterial({ map: wt }));
wall.position.set(-1.05, .78, -.35); wall.rotation.y = .85; wall.visible = false; scene.add(wall);
function drawWall(p) {
  const x = wc.getContext('2d');
  x.fillStyle = '#d9d2c4'; x.fillRect(0, 0, 1024, 512);
  x.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 16; i++) x.fillRect(0, i * 32, 1024, 2);
  x.save(); x.beginPath(); x.rect(0, 0, 1024 * p, 512); x.clip();
  x.font = '800 190px Montserrat'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#0f2c52'; x.fillText("ENET'COM", 512, 270);
  x.restore();
  if (p > 0 && p < 1) { x.fillStyle = 'rgba(232,93,0,.9)'; x.fillRect(1024 * p - 10, 40, 20, 432); }
  wt.needsUpdate = true;
}
drawWall(0);

let token = 0, wallT = -1;
const orbit = { az: 0, el: .12, r: 3.3, tgt: new THREE.Vector3(-.45, .72, 0) };

function setMood(md, line) {
  m.drive = null; m.reset(); m.setMood(md);
  const l = line ?? LINES[md] ?? ''; l ? m.say(l) : m.hush();
  wall.visible = false;
  document.querySelectorAll('#moods button').forEach(b => b.classList.toggle('on', b.dataset.m === md));
}
const wait = (s, tk) => new Promise(r => setTimeout(() => r(tk === token), s * 1000));
const fell = () => new Promise(r => m.on('fell', r));

const DEMOS = {
  async story(tk) {
    m.hurt = false;
    const steps = [
      ['hello', "Hi! I'm Ampy. Welcome to the IEEE ENET'Com Student Branch booth!", 3.6],
      ['talk', "Hold on tight, we're going on a little trip...", 3],
      ['fly', 'Up we go!', 2.4, 'up'],
      ['engineOut', null, 0, 'fall'],
      ['paint', "Almost done... ENET'COM, fresh paint!", 4.2, 'wall'],
      ['surprised', "Oh! You're here already?", 1.4],
      ['splash', 'Oops! Let me fix that.', 3],
      ['plug', "Now let's power up the logo...", 4.2],
      ['dazed', "I'm fine... totally fine.", 3.4],
      ['cheer', "Let's explore what our branch has done!", 3.2],
      ['idle', '', 0]
    ];
    for (const [md, line, d, extra] of steps) {
      if (tk !== token) return;
      if (extra === 'fall') {
        m.drive = null; m.hush(); m.setMood('engineOut');
        await fell();
        if (!(await wait(1, tk))) return;
        m.hurt = true; m.reset();
        continue;
      }
      if (md === 'dazed') { if (m.mood === 'dazed') m.say(line); }
      else setMood(md, line);
      if (extra === 'up') { const t0 = m.time; m.drive = t => ({ y: Math.min(1.1, (t - t0) * .6), x: Math.sin((t - t0) * 1.6) * .3 }); }
      if (extra === 'wall') { wall.visible = true; wallT = 0; }
      if (!(await wait(d, tk))) return;
    }
  },
  async engine(tk) {
    m.hurt = false; m.drive = null; m.reset(); m.hush(); m.setMood('engineOut');
    await fell();
    if (!(await wait(1, tk))) return;
    m.hurt = true; m.reset(); m.say("I'm back! Just a scratch.");
  },
  async cross() {
    setMood('fly', 'Follow me!');
    const t0 = m.time;
    m.drive = t => { const u = (t - t0) * .45; return { x: Math.sin(u) * 1.15, turn: (Math.cos(u) > 0 ? 1 : -1) * .95 }; };
  },
  async paint() { setMood('paint'); wall.visible = true; wallT = 0; },
  async splash() { setMood('splash', 'Oops!'); },
  async plug() { setMood('plug', "Let's power it up..."); },
  async heal() { m.hurt = !m.hurt; }
};
const DEMO_NAMES = { story: '▶ Full story', engine: 'Engine-out fall', cross: 'Cross the view', paint: 'Paint the facade', splash: 'Paint splash', plug: 'Plug + shock', heal: 'Band-aid on/off' };

const partsEl = document.getElementById('parts');
function saveParts() { localStorage.setItem('ampyParts', JSON.stringify(m.parts)); drawParts(); }
function drawParts() {
  partsEl.innerHTML = '';
  for (const [k, opts] of Object.entries(PART_CHOICES)) {
    const row = document.createElement('div'); row.className = 'prow';
    const lab = document.createElement('span'); lab.textContent = PART_NAMES[k]; row.appendChild(lab);
    const grp = document.createElement('div'); grp.className = 'seg';
    opts.forEach(([v, name], i) => {
      const b = document.createElement('button'); b.textContent = (i === 0 ? 'New: ' : 'Old: ') + name;
      b.classList.toggle('on', m.parts[k] === v);
      b.onclick = () => { m.setParts({ [k]: v }); saveParts(); };
      grp.appendChild(b);
    });
    row.appendChild(grp); partsEl.appendChild(row);
  }
  document.getElementById('combo').textContent = 'Your combo: ' + Object.entries(m.parts).map(([k, v]) => PART_NAMES[k] + ' = ' + PART_CHOICES[k].find(o => o[0] === v)[1]).join(' · ');
}
document.getElementById('allNew').onclick = () => { m.setParts({ ...DEFAULT_PARTS }); saveParts(); };
document.getElementById('allOld').onclick = () => { const o = {}; for (const [k, v] of Object.entries(PART_CHOICES)) o[k] = v[1][0]; m.setParts(o); saveParts(); };
drawParts();

const demos = document.getElementById('demos');
Object.keys(DEMOS).forEach(k => { const b = document.createElement('button'); b.textContent = DEMO_NAMES[k]; b.onclick = () => runDemo(k); demos.appendChild(b); });
const moods = document.getElementById('moods');
Object.keys(MOODS).forEach(k => { const b = document.createElement('button'); b.textContent = k; b.dataset.m = k; b.onclick = () => { token++; setMood(k); }; moods.appendChild(b); });

function runDemo(k) { token++; const tk = token; m.drive = null; wall.visible = false; DEMOS[k](tk); }

addEventListener('keydown', e => { if (e.key === 's' || e.key === 'S') runDemo('story'); if (e.key === 'e' || e.key === 'E') runDemo('engine'); });
let drag = null;
renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.style.cursor = 'grabbing'; });
addEventListener('pointerup', () => { drag = null; renderer.domElement.style.cursor = 'grab'; });
addEventListener('pointermove', e => {
  if (!drag) return;
  orbit.az -= (e.clientX - drag.x) * .006; orbit.el = Math.max(-.15, Math.min(1.1, orbit.el + (e.clientY - drag.y) * .004));
  drag = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('wheel', e => { orbit.r = Math.max(1.4, Math.min(12, orbit.r * (1 + Math.sign(e.deltaY) * .08))); }, { passive: true });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

setMood('hello');
window.__lab = { m, setMood, runDemo, splat, camera, orbit };

const clock = new THREE.Clock();
let frozen = false;
window.__lab.step = (sec, fz = true) => { frozen = fz; for (let i = 0; i < Math.round(sec * 60); i++) frame(1 / 60); };
window.__lab.run = () => { frozen = false; clock.getDelta(); };
renderer.setAnimationLoop(() => { const dt = Math.min(clock.getDelta(), .05); if (!frozen) frame(dt); else renderer.render(scene, camera); });
function frame(dt) {
  camera.position.set(orbit.tgt.x + Math.sin(orbit.az) * Math.cos(orbit.el) * orbit.r, orbit.tgt.y + Math.sin(orbit.el) * orbit.r, orbit.tgt.z + Math.cos(orbit.az) * Math.cos(orbit.el) * orbit.r);
  camera.lookAt(orbit.tgt);
  camera.updateMatrixWorld();
  if (wallT >= 0 && wall.visible) { wallT += dt; drawWall(Math.min(1, wallT / 3.8)); }
  m.update(dt, camera);
  splat.update(dt);
  renderer.render(scene, camera);
}
