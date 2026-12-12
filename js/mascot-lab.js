import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

const DIR = 'assets/board/ayoub/';
await document.fonts.load('800 70px Montserrat');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const bg = document.createElement('canvas'); bg.width = 2; bg.height = 512;
{ const x = bg.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#0b2142'); g.addColorStop(.55, '#06122a'); g.addColorStop(1, '#02060f'); x.fillStyle = g; x.fillRect(0, 0, 2, 512); }
scene.background = new THREE.CanvasTexture(bg); scene.background.colorSpace = THREE.SRGBColorSpace;
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .5;
scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x0b2142, .9));
const key = new THREE.DirectionalLight(0xfff1e0, 1.6); key.position.set(1.5, 3, 4); scene.add(key);
const rim = new THREE.DirectionalLight(0x5fb0e8, 1.6); rim.position.set(-3, 2, -3); scene.add(rim);

function radial(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([p, col]) => g.addColorStop(p, col)); x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(232,93,0,.35)'], [.5, 'rgba(15,44,82,.3)'], [1, 'rgba(6,18,42,0)']]), transparent: true, depthWrite: false }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.9, .45), new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = .002; scene.add(shadow);

const loader = new THREE.TextureLoader();
const tex = n => new Promise(r => loader.load(DIR + n, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; r(t); }));
const pixels = n => new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); r({ w: i.width, h: i.height, d: x.getImageData(0, 0, i.width, i.height).data }); }; i.src = DIR + n; });
const [T, D] = await Promise.all([
  Promise.all(['stand_smile.png', 'stand_talk.png', 'head.png', 'card_fg.png'].map(tex)),
  Promise.all(['stand_smile_depth.png', 'stand_talk_depth.png', 'head_depth.png'].map(pixels)),
]);
const [tSmile, tTalk, tHead, tCardFg] = T;
const [dSmile, dTalk, dHead] = D;

function relief(map, depth, w, h, amount, { segX = 90, segY = 200, clipTop = 1, back = true } = {}) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const px = Math.min(depth.w - 1, Math.round(u * (depth.w - 1))), py = Math.min(depth.h - 1, Math.round((1 - v) * (depth.h - 1)));
    p.setZ(i, depth.d[(py * depth.w + px) * 4] / 255 * amount);
  }
  g.computeVertexNormals();
  const clip = { value: clipTop };
  const patch = m => { m.onBeforeCompile = s => { s.uniforms.uClip = clip; s.fragmentShader = 'uniform float uClip;\n' + s.fragmentShader.replace('#include <alphatest_fragment>', 'if (vMapUv.y > uClip) discard;\n#include <alphatest_fragment>'); }; return m; };
  const front = new THREE.Mesh(g, patch(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .45, color: 0xb8b8b8, roughness: .75, metalness: 0, alphaTest: .5, side: THREE.FrontSide })));
  const o = new THREE.Group(); o.add(front);
  if (back) {
    const bg = g.clone(); const bp = bg.attributes.position;
    for (let i = 0; i < bp.count; i++) bp.setZ(i, -bp.getZ(i) * .6);
    bg.computeVertexNormals();
    o.add(new THREE.Mesh(bg, patch(new THREE.MeshStandardMaterial({ map, color: 0x2a2a2e, roughness: .9, alphaTest: .5, side: THREE.BackSide }))));
  }
  return o;
}

const HOLO_V = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
const HOLO_F = `
uniform sampler2D uMap; uniform float uT; uniform vec2 uTexel; varying vec2 vUv;
float h(float n){ return fract(sin(n)*43758.5453); }
void main(){
  vec2 uv = vUv;
  float band = step(.985, h(floor(uT*7.)) ) * step(abs(uv.y - h(floor(uT*7.)+1.)), .04);
  uv.x += band * .02 * (h(uT) - .5);
  vec4 c = texture2D(uMap, uv);
  float a = c.a;
  float mn = min(min(texture2D(uMap, uv + vec2(uTexel.x*4., 0.)).a, texture2D(uMap, uv - vec2(uTexel.x*4., 0.)).a), min(texture2D(uMap, uv + vec2(0., uTexel.y*4.)).a, texture2D(uMap, uv - vec2(0., uTexel.y*4.)).a));
  float edge = clamp(a - mn, 0., 1.);
  float lum = dot(c.rgb, vec3(.299,.587,.114));
  vec3 tint = mix(vec3(.05,.35,.75), vec3(.6,.9,1.), lum);
  vec3 col = mix(tint, c.rgb * vec3(.9,1.,1.15), .72);
  float scan = .86 + .14 * sin(vUv.y * 900. - uT * 6.);
  float sweep = smoothstep(.03, 0., abs(fract(vUv.y - uT*.25) - .5)) * .6;
  float flick = .9 + .1 * sin(uT * 37.) * sin(uT * 11.);
  col = col * scan * flick + vec3(.4,.8,1.) * (edge * 2.5 + sweep);
  float fadeB = smoothstep(0., .12, vUv.y);
  gl_FragColor = vec4(col, a * (.82 + edge) * fadeB * flick);
  #include <colorspace_fragment>
}`;

const FG_F = `
uniform sampler2D uMap; uniform float uClip; varying vec2 vUv; varying float vY;
void main(){ if (vY < uClip) discard; vec4 c = texture2D(uMap, vUv); if (c.a < .5) discard; gl_FragColor = vec4(c.rgb, 1.);
#include <colorspace_fragment>
}`;
const FG_V = `varying vec2 vUv; varying float vY; uniform float uYOff; void main(){ vUv = uv; vY = position.y + uYOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;

function rr(x, X, Y, W, H, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
function cardCanvas(backSide) {
  const c = document.createElement('canvas'); c.width = 600; c.height = 900; const x = c.getContext('2d');
  rr(x, 6, 6, 588, 888, 34); const g = x.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, '#12305c'); g.addColorStop(1, '#050d20'); x.fillStyle = g; x.fill();
  x.lineWidth = 10; x.strokeStyle = '#e85d00'; x.stroke();
  x.textAlign = 'center'; x.fillStyle = '#fff';
  if (backSide) {
    x.font = '800 54px Montserrat'; x.fillText('IEEE', 300, 400);
    x.font = '800 34px Montserrat'; x.fillStyle = '#5fb0e8'; x.fillText("ENET'Com SB", 300, 450);
    x.font = '800 22px Montserrat'; x.fillStyle = '#e85d00'; x.fillText('EXECUTIVE BOARD 2026', 300, 510);
  } else {
    rr(x, 40, 120, 520, 640, 18);
    const w = x.createRadialGradient(300, 330, 20, 300, 420, 420); w.addColorStop(0, '#2e6db0'); w.addColorStop(.6, '#123a6e'); w.addColorStop(1, '#081a36'); x.fillStyle = w; x.fill();
    x.save(); x.clip(); x.globalAlpha = .12; x.strokeStyle = '#9fd0ff'; x.lineWidth = 2;
    for (let i = -10; i < 20; i++) { x.beginPath(); x.moveTo(i * 50, 760); x.lineTo(i * 50 + 400, 120); x.stroke(); }
    x.restore(); x.lineWidth = 3; x.strokeStyle = 'rgba(159,208,255,.6)'; x.stroke();
        rr(x, 40, 40, 130, 38, 19); x.fillStyle = '#e85d00'; x.fill(); x.font = '800 20px Montserrat'; x.fillStyle = '#fff'; x.fillText('CHAIR', 105, 66);
    x.font = '800 50px Montserrat'; x.fillStyle = '#fff'; x.fillText('AYOUB KALLEL', 300, 826);
    x.font = '800 20px Montserrat'; x.fillStyle = '#5fb0e8'; x.fillText("IEEE ENET'Com STUDENT BRANCH", 300, 862);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const uT = { value: 0 };
const BUILD = {
  holo() {
    const g = new THREE.Group();
    const H = 1.78, W = H * 443 / 1048;
    const m = new THREE.ShaderMaterial({ vertexShader: HOLO_V, fragmentShader: HOLO_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uMap: { value: tSmile }, uT, uTexel: { value: new THREE.Vector2(1 / 443, 1 / 1048) } } });
    const fig = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m); fig.position.y = .12 + H / 2; g.add(fig);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(.48, .52, .1, 64), new THREE.MeshStandardMaterial({ color: 0x0c1a30, metalness: .8, roughness: .3 })); disc.position.y = .05; g.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.46, .012, 8, 96), new THREE.MeshBasicMaterial({ color: 0x5fd0ff })); ring.rotation.x = Math.PI / 2; ring.position.y = .1; g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(.5, .008, 8, 96), new THREE.MeshBasicMaterial({ color: 0xe85d00 })); ring2.rotation.x = Math.PI / 2; ring2.position.y = .03; g.add(ring2);
    const cc = document.createElement('canvas'); cc.width = 4; cc.height = 256; { const x = cc.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(95,208,255,0)'); gr.addColorStop(1, 'rgba(95,208,255,.22)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); }
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(.62, .44, 2, 64, 1, true), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); cone.position.y = 1.1; g.add(cone);
    return { group: g, face: fig, cap: 'Hologram: his real photo projected from a booth pad, scanlines and glow. Always faces the visitor.', update(t) { uT.value = t; fig.position.y = .12 + H / 2 + Math.sin(t * 1.3) * .015; ring.scale.setScalar(1 + Math.sin(t * 3) * .02); } };
  },
  living() {
    const g = new THREE.Group();
    const H = 1.76, W = H * 443 / 1048;
    const fig = relief(tSmile, dSmile, W, H, .16);
    const pivot = new THREE.Group(); pivot.add(fig); fig.position.y = H / 2 - .02; g.add(pivot);
    return { group: g, face: pivot, maxYaw: .45, cap: 'Living photo: the real cut-out photo with body volume (2.5D), lit by the scene, breathing and turning slightly toward you.', update(t) { pivot.scale.set(1 + Math.sin(t * 1.6) * .004, 1 + Math.sin(t * 1.6) * .007, 1); pivot.rotation.z = Math.sin(t * .7) * .012; } };
  },
  card() {
    const g = new THREE.Group(), card = new THREE.Group();
    card.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5), new THREE.MeshStandardMaterial({ map: cardCanvas(false), transparent: true, alphaTest: .5, roughness: .45, metalness: .1, emissive: 0xffffff, emissiveIntensity: .25, emissiveMap: cardCanvas(false) })));
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5), new THREE.MeshStandardMaterial({ map: cardCanvas(true), transparent: true, alphaTest: .5, roughness: .45 })); back.rotation.y = Math.PI; back.position.z = -.012; card.add(back);
    const iw = .76, ih = iw * 1024 / 425, top = .955, yOff = top - ih / 2;
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), new THREE.ShaderMaterial({ vertexShader: FG_V, fragmentShader: FG_F, uniforms: { uMap: { value: tCardFg }, uClip: { value: -.517 }, uYOff: { value: yOff } } }));
    fg.position.set(-.04, yOff, .07); card.add(fg);
    const pivot = new THREE.Group(); pivot.add(card); card.position.y = 1.05; g.add(pivot);
    return { group: g, face: pivot, cap: 'Pop-out card: an exec-board trading card, he leans out of the frame (thumbs up). Floats and tilts; back side has the SB title.', update(t) { card.position.y = 1.05 + Math.sin(t * 1.2) * .03; card.rotation.x = Math.sin(t * .9) * .05; card.rotation.z = Math.sin(t * .6) * .02; } };
  },
  bobble() {
    const g = new THREE.Group(), pivot = new THREE.Group(); g.add(pivot);
    const BH = 1.0, BW = BH * 435 / 1048;
    const body = relief(tTalk, dTalk, BW, BH, .1, { clipTop: .8 }); body.position.y = BH / 2; pivot.add(body);
    const neck = new THREE.Group(); neck.position.set(.0, BH * .8 - .02, .02); pivot.add(neck);
    const HH = .62, HW = HH * 470 / 536;
    const head = relief(tHead, dHead, HW, HH, .2, { segX: 80, segY: 90 }); head.position.set(.02, HH * .42, .02); neck.add(head);
    const s = { a: 0, v: 0, b: 0, bv: 0 };
    return { group: g, face: pivot, cap: 'Bobblehead: his real laughing face on a big springy head over his real body. Press "Bobble!" to flick it.', kick() { s.v += 3.2; s.bv += 2; }, update(t, dt) {
      const k = 40, d = 3.5; s.v += (-k * s.a - d * s.v) * dt; s.a += s.v * dt; s.bv += (-k * s.b - d * s.bv) * dt; s.b += s.bv * dt;
      neck.rotation.z = s.a * .25 + Math.sin(t * 2.1) * .03; neck.rotation.x = s.b * .15 + Math.sin(t * 1.7) * .02;
    } };
  },
};

let cur = null, curName = 'holo', follow = true;
function setStyle(n) {
  if (cur) scene.remove(cur.group);
  curName = n; cur = BUILD[n](); scene.add(cur.group);
  document.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === n));
  document.getElementById('cap').textContent = cur.cap;
}
document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => setStyle(b.dataset.s));
document.getElementById('f').onclick = e => { follow = !follow; e.target.classList.toggle('on', follow); };
document.getElementById('k').onclick = () => { if (curName !== 'bobble') setStyle('bobble'); cur.kick(); };
setStyle(new URLSearchParams(location.search).get('s') || 'holo');

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, .05, 50);
const o = { az: 0, el: .05, r: 4.6 };
const tgt = new THREE.Vector3(0, .95, 0);
const VIEWS = { front: 0, three: .6, side: 1.4 };
function place() { camera.position.set(tgt.x + o.r * Math.sin(o.az) * Math.cos(o.el), tgt.y + o.r * Math.sin(o.el), tgt.z + o.r * Math.cos(o.az) * Math.cos(o.el)); camera.lookAt(tgt); }
document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { o.az = VIEWS[b.dataset.v]; });
let drag = null;
renderer.domElement.onpointerdown = e => { drag = [e.clientX, e.clientY]; };
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', e => { if (!drag) return; o.az -= (e.clientX - drag[0]) * .008; o.el = Math.max(-.2, Math.min(1, o.el + (e.clientY - drag[1]) * .005)); drag = [e.clientX, e.clientY]; });
addEventListener('wheel', e => { o.r = Math.max(1.5, Math.min(8, o.r * (1 + e.deltaY * .001))); });
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
window.__o = o; window.__set = setStyle;

const clock = new THREE.Clock(); let last = 0;
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime(), dt = Math.min(.05, t - last); last = t;
  place();
  if (cur) {
    cur.update(t, dt);
    const want = follow ? Math.atan2(camera.position.x, camera.position.z) : 0;
    const lim = cur.maxYaw ?? Math.PI;
    const y = Math.max(-lim, Math.min(lim, want));
    cur.face.rotation.y += (y - cur.face.rotation.y) * Math.min(1, dt * 4);
  }
  renderer.render(scene, camera);
});
