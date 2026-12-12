import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { buildChair } from './chair.js';

await document.fonts.load('800 70px Montserrat');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const bg = document.createElement('canvas'); bg.width = 2; bg.height = 512;
{ const x = bg.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0b2142'); g.addColorStop(.55, '#06122a'); g.addColorStop(1, '#02060f'); x.fillStyle = g; x.fillRect(0, 0, 2, 512); }
scene.background = new THREE.CanvasTexture(bg); scene.background.colorSpace = THREE.SRGBColorSpace;
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .75;
scene.add(new THREE.HemisphereLight(0xcfe2f5, 0x0b2142, .5));
const key = new THREE.DirectionalLight(0xfff1e0, 1.8); key.position.set(2.5, 4, 3.5); scene.add(key);
const rim = new THREE.DirectionalLight(0x5fb0e8, 2.2); rim.position.set(-3, 2, -3); scene.add(rim);

const gc = document.createElement('canvas'); gc.width = gc.height = 256;
{ const x = gc.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(232,93,0,.4)'); g.addColorStop(.5, 'rgba(15,44,82,.3)'); g.addColorStop(1, 'rgba(6,18,42,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);

let chair = buildChair('ghibli');
scene.add(chair.group);
function setStyle(n){ const w=chair.wave; scene.remove(chair.group); chair.dispose(); chair = buildChair(n); chair.wave=w; scene.add(chair.group); window.__chair=chair; document.querySelectorAll('[data-s]').forEach(b=>b.classList.toggle('on',b.dataset.s===n)); }
document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>setStyle(b.dataset.s));
setStyle('ghibli');

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .05, 50);
const o = { az: 0, el: .06, r: 3.2 };
const tgt = new THREE.Vector3(0, .64, 0);
const VIEWS = { front: 0, three: .6, side: 1.57, back: 3.14 };
function place() {
  camera.position.set(tgt.x + o.r * Math.sin(o.az) * Math.cos(o.el), tgt.y + o.r * Math.sin(o.el), tgt.z + o.r * Math.cos(o.az) * Math.cos(o.el));
  camera.lookAt(tgt);
}
document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { o.az = VIEWS[b.dataset.v]; });
document.getElementById('w').onclick = () => { chair.wave = chair.wave ? 0 : 1; };
let drag = null;
renderer.domElement.onpointerdown = e => { drag = [e.clientX, e.clientY]; };
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', e => { if (!drag) return; o.az -= (e.clientX - drag[0]) * .008; o.el = Math.max(-.2, Math.min(1, o.el + (e.clientY - drag[1]) * .005)); drag = [e.clientX, e.clientY]; });
addEventListener('wheel', e => { o.r = Math.max(1.2, Math.min(6, o.r * (1 + e.deltaY * .001))); });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
window.__o = o;

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { chair.update(clock.elapsedTime); place(); renderer.render(scene, camera); });
