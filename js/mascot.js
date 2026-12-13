import * as THREE from 'three';
import { SVGLoader } from 'three/addons/SVGLoader.js';
import { voice } from './audio.js';

export const C = {
  navy: 0x0f2c52, navy2: 0x17427a, ieee: 0x006ca9, orange: 0xe85d00, orangeL: 0xff8a2a, gold: 0xffc15a, white: 0xf4f7fb, ink: 0x081a33
};

const V = THREE.Vector3;
const S = Math.sin, A = Math.abs, PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const hop = (t, t0, d, h) => { const u = (t - t0) / d; return u > 0 && u < 1 ? h * 4 * u * (1 - u) : 0; };
const rnd = (a, b) => a + Math.random() * (b - a);

export const DEFAULT_PARTS = { chest: 'icon', antenna: 'leaf', frame: 'sb', jetpack: 'on', colours: 'brand', backlogo: 'on' };
export const PART_CHOICES = {
  chest: [['icon', 'SB icon'], ['swoosh', 'SB swoosh']],
  antenna: [['swoosh', 'Swoosh'], ['leaf', 'Leaf']],
  frame: [['sb', 'SB cut corners'], ['brackets', 'Brackets']],
  jetpack: [['on', 'Rocket jetpack'], ['off', 'Blue glow']],
  colours: [['brand', 'SB brand'], ['round2', 'Round 2']],
  backlogo: [['on', 'SB logo'], ['off', 'None']]
};

let ASSETS = null;
export async function loadMascotAssets(base = '') {
  if (ASSETS) return ASSETS;
  const parts = await fetch(base + 'assets/logo/logo-parts.json').then(r => r.json());
  const d = Array.isArray(parts.swoosh) ? parts.swoosh[0] : parts.swoosh;
  const svg = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`);
  const swoosh = svg.paths.flatMap(p => p.toShapes());
  const toShapes = (list) => new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg">${list.map(x => `<path d="${x}"/>`).join('')}</svg>`).paths.flatMap(p => SVGLoader.createShapes(p));
  const icon = { building: toShapes(parts.building), swoosh: toShapes([d]) };
  const img = new Image(); img.src = base + 'assets/logo/logo-white.png';
  await img.decode();
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * img.naturalHeight / img.naturalWidth);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const logo = new THREE.CanvasTexture(c); logo.colorSpace = THREE.SRGBColorSpace; logo.anisotropy = 4;
  ASSETS = { swoosh, icon, logo, logoAsp: c.width / c.height };
  return ASSETS;
}

function roundedBox(w, h, d, r, s = 14) {
  const g = new THREE.BoxGeometry(w, h, d, s, s, s);
  const p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  const v = new V(), q = new V(), dd = new V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    q.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz));
    dd.subVectors(v, q);
    if (dd.lengthSq() > 1e-10) { dd.normalize(); v.copy(q).addScaledVector(dd, r); n.setXYZ(i, dd.x, dd.y, dd.z); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function radialTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function smokeTex(dark) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  for (let i = 0; i < 7; i++) {
    const cx = 64 + rnd(-22, 22), cy = 64 + rnd(-22, 22), r = rnd(22, 40);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    const col = dark ? '92,96,108' : '196,202,214';
    g.addColorStop(0, `rgba(${col},.75)`); g.addColorStop(.6, `rgba(${col},.35)`); g.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function starTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.translate(64, 64);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,220,150,.9)'); g.addColorStop(1, 'rgba(255,160,60,0)');
  x.fillStyle = g;
  for (let i = 0; i < 4; i++) { x.rotate(PI / 2); x.beginPath(); x.moveTo(0, -60); x.quadraticCurveTo(5, -5, 0, 0); x.quadraticCurveTo(-5, -5, 0, -60); x.fill(); }
  x.beginPath(); x.arc(0, 0, 14, 0, PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function glowSprite(col, size, op = .8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, `rgba(${col},${op})`], [.35, `rgba(${col},${op * .3})`], [1, `rgba(${col},0)`]]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

function makeStrip(n, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 8), 4));
  const idx = [];
  for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setIndex(idx);
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.matrixAutoUpdate = false;
  return m;
}
const _t = new V(), _v = new V(), _s = new V();
function setStrip(mesh, pts, cam, wFn, colFn) {
  const P = mesh.geometry.attributes.position, Cc = mesh.geometry.attributes.color, n = pts.length;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    _t.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]);
    _v.subVectors(cam, pts[i]);
    _s.crossVectors(_t, _v);
    if (_s.lengthSq() < 1e-12) _s.set(0, 1, 0);
    _s.normalize().multiplyScalar(wFn(u));
    const p = pts[i];
    P.setXYZ(i * 2, p.x + _s.x, p.y + _s.y, p.z + _s.z);
    P.setXYZ(i * 2 + 1, p.x - _s.x, p.y - _s.y, p.z - _s.z);
    const c = colFn(u);
    Cc.setXYZW(i * 2, c[0], c[1], c[2], c[3]); Cc.setXYZW(i * 2 + 1, c[0], c[1], c[2], c[3]);
  }
  P.needsUpdate = true; Cc.needsUpdate = true;
}
function worldSpace(mesh, parent) { parent.updateWorldMatrix(true, false); mesh.matrix.copy(parent.matrixWorld).invert(); }

function rrNear(x, y, hw, hh, r) {
  const qx = Math.abs(x), qy = Math.abs(y), cx = hw - r, cy = hh - r;
  let nx = Math.min(qx, hw), ny = Math.min(qy, hh);
  if (qx > cx && qy > cy) { const dx = qx - cx, dy = qy - cy, d = Math.hypot(dx, dy); if (d > r) { nx = cx + dx / d * r; ny = cy + dy / d * r; } else { nx = qx; ny = qy; } }
  return [x < 0 ? -nx : nx, y < 0 ? -ny : ny];
}
function capRect(w, h, rad, seg = 32) {
  const g = new THREE.PlaneGeometry(w, h, seg, seg);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const [x, y] = rrNear(p.getX(i), p.getY(i), w / 2, h / 2, rad);
    uv.setXY(i, x / w + .5, y / h + .5); p.setXYZ(i, x, y, 0);
  }
  return g;
}
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function swooshGeo(width, depth, bendR = 0) {
  const g = new THREE.ExtrudeGeometry(ASSETS.swoosh, { depth, bevelEnabled: true, bevelThickness: depth * .45, bevelSize: depth * .35, bevelSegments: 4, curveSegments: 32 });
  g.computeBoundingBox();
  const b = g.boundingBox, s = width / (b.max.x - b.min.x);
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  g.scale(s, -s, -s);
  if (bendR) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + Math.sqrt(Math.max(0, bendR * bendR - x * x - y * y)) - bendR); }
  }
  g.computeVertexNormals();
  return g;
}

const _c = new THREE.Color();
function iconGeos(width, depth, surf) {
  const opts = { depth, bevelEnabled: true, bevelThickness: 1.6, bevelSize: .88, bevelSegments: 2, curveSegments: 10 };
  const geos = { building: new THREE.ExtrudeGeometry(ASSETS.icon.building, opts), swoosh: new THREE.ExtrudeGeometry(ASSETS.icon.swoosh, { ...opts, depth: depth * 1.4 }) };
  const box = new THREE.Box3();
  for (const g of Object.values(geos)) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const s = width / (box.max.x - box.min.x), cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2;
  const cols = { building: [[.2, .5, .76], [.09, .19, .37]], swoosh: [[.96, .6, .22], [.9, .3, .16]] };
  for (const [k, g] of Object.entries(geos)) {
    g.translate(-cx, -cy, 0); g.scale(s, -s, -s);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const hw = (box.max.x - box.min.x) * s / 2, hh = (box.max.y - box.min.y) * s / 2;
    const [a, b] = cols[k];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      if (surf) p.setZ(i, p.getZ(i) + surf(x, y));
      const u = k === 'swoosh' ? clamp((x + hw) / (2 * hw), 0, 1) : clamp(((x + hw) / (2 * hw) + (y + hh) / (2 * hh)) / 2, 0, 1);
      _c.setRGB(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, THREE.SRGBColorSpace);
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
  }
  return geos;
}

class Face {
  constructor(asp) {
    this.H = 512; this.W = Math.round(512 * asp);
    this.c = document.createElement('canvas'); this.c.width = this.W; this.c.height = this.H;
    this.x = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.key = ''; this.frame = 'sb';
    this.st = { eye: '#a6e9ff', glow: '#2fb6ff', inside: 'rgba(80,190,255,.25)', tongue: 'rgba(150,220,255,.5)', blush: '255,120,60', accent: '#ff7a1f', ex: .17, ey: .45, er: .17, my: .75, mw: .2, bx: .33, by: .66 };
  }
  draw(f) {
    const key = [this.frame, f.eye, f.mouth, f.open.toFixed(2), f.mo.toFixed(2), f.lx.toFixed(2), f.ly.toFixed(2), f.blush.toFixed(2), f.spin.toFixed(1)].join('|');
    if (key === this.key) return;
    this.key = key;
    const x = this.x, W = this.W, H = this.H, st = this.st;
    x.clearRect(0, 0, W, H);
    x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = st.accent; x.shadowBlur = 14; x.shadowColor = st.accent;
    if (this.frame === 'brackets') {
      x.lineWidth = 12;
      const m = 40, l = 46;
      for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
        x.beginPath(); x.moveTo(cx, cy + sy * l); x.lineTo(cx, cy); x.lineTo(cx + sx * l, cy); x.stroke();
      }
    } else {
      x.lineWidth = 9; x.lineCap = 'butt';
      const m = 36, c = 44, l = 120;
      x.beginPath(); x.moveTo(m, m + c + l * .6); x.lineTo(m, m + c); x.lineTo(m + c, m); x.lineTo(m + c + l, m); x.stroke();
      x.beginPath(); x.moveTo(W - m, H - m - c - l * .6); x.lineTo(W - m, H - m - c); x.lineTo(W - m - c, H - m); x.lineTo(W - m - c - l, H - m); x.stroke();
      x.lineWidth = 6;
      x.beginPath(); x.moveTo(W - m - 34, m); x.lineTo(W - m, m); x.lineTo(W - m, m + 34); x.stroke();
      x.beginPath(); x.moveTo(m + 34, H - m); x.lineTo(m, H - m); x.lineTo(m, H - m - 34); x.stroke();
    }
    x.shadowBlur = 0; x.lineCap = 'round';
    if (f.blush > .02) {
      x.fillStyle = `rgba(${st.blush},${.45 * f.blush})`;
      for (const sd of [-1, 1]) { x.beginPath(); x.ellipse(W * (.5 + sd * st.bx), H * st.by, H * .06, H * .03, 0, 0, PI * 2); x.fill(); }
    }
    for (const sd of [-1, 1]) this.eye(W * (.5 + sd * st.ex), H * st.ey, H * st.er, f, sd);
    this.mouth(f);
    this.tex.needsUpdate = true;
  }
  eye(cx, cy, er, f, sd) {
    const x = this.x, st = this.st;
    let e = f.eye;
    if (e === 'wink') e = sd < 0 ? 'happy' : 'normal';
    const px = cx + f.lx * er * .35, py = cy - f.ly * er * .3;
    x.strokeStyle = st.eye; x.fillStyle = st.eye; x.shadowBlur = 28; x.shadowColor = st.glow; x.lineWidth = er * .34;
    if (e === 'happy') { x.beginPath(); x.arc(cx, cy + er * .55, er * .85, PI * 1.15, PI * 1.85); x.stroke(); }
    else if (e === 'closed') { x.beginPath(); x.arc(cx, cy - er * .35, er * .8, PI * .15, PI * .85); x.stroke(); }
    else if (e === 'x') { const r = er * .7; x.beginPath(); x.moveTo(cx - r, cy - r); x.lineTo(cx + r, cy + r); x.moveTo(cx + r, cy - r); x.lineTo(cx - r, cy + r); x.stroke(); }
    else if (e === 'dazed') {
      x.lineWidth = er * .22; x.beginPath();
      for (let i = 0; i <= 60; i++) { const a = i / 60 * PI * 5 + f.spin * sd, r = er * i / 60; const X = cx + Math.cos(a) * r, Y = cy + S(a) * r; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
      x.stroke();
    } else {
      const wide = e === 'wide' ? 1.18 : 1, open = Math.max(f.open, .06);
      if (open < .22) { x.beginPath(); x.moveTo(px - er * .8, py); x.quadraticCurveTo(px, py + er * .25, px + er * .8, py); x.stroke(); }
      else {
        x.save();
        const lid = e === 'focus' || e === 'half';
        const rx = er * .72 * wide, ry = er * .92 * wide * open;
        const ly0 = py - ry * (e === 'focus' ? .1 : .02), slope = e === 'focus' ? -sd * ry * .3 : 0;
        if (lid) { x.beginPath(); x.moveTo(px - rx * 2, ly0 - slope * 2); x.lineTo(px + rx * 2, ly0 + slope * 2); x.lineTo(px + rx * 2, py + ry * 3); x.lineTo(px - rx * 2, py + ry * 3); x.closePath(); x.clip(); }
        x.beginPath(); x.ellipse(px, py, rx, ry, 0, 0, PI * 2); x.fill();
        x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,.55)';
        x.beginPath(); x.ellipse(px - rx * .28, py - ry * .4, rx * .22, ry * .16, -.4, 0, PI * 2); x.fill();
        x.restore();
        if (lid) { x.lineWidth = er * .22; x.shadowBlur = 18; x.beginPath(); x.moveTo(px - rx * 1.2, ly0 - slope * 1.2); x.lineTo(px + rx * 1.2, ly0 + slope * 1.2); x.stroke(); }
      }
    }
    x.shadowBlur = 0;
  }
  mouth(f) {
    const x = this.x, W = this.W, H = this.H, st = this.st;
    const mx = W * .5 + f.lx * H * .02, my = H * st.my - f.ly * H * .01, w = H * st.mw;
    x.strokeStyle = st.eye; x.lineWidth = w * .11; x.shadowBlur = 20; x.shadowColor = st.glow;
    const m = f.mouth, open = m === 'grin' ? .35 + .65 * f.mo : f.mo;
    if ((m === 'smile' || m === 'grin') && open > .06) {
      const ww = w * (.48 + open * .14), dep = w * (.22 + .5 * open);
      x.beginPath(); x.moveTo(mx - ww, my); x.quadraticCurveTo(mx, my + w * .1, mx + ww, my);
      x.bezierCurveTo(mx + ww * .85, my + dep * 1.25, mx - ww * .85, my + dep * 1.25, mx - ww, my); x.closePath();
      x.fillStyle = st.inside; x.fill(); x.lineWidth = w * .09; x.stroke();
    } else if (m === 'smile' || m === 'grin') { x.beginPath(); x.moveTo(mx - w * .4, my); x.quadraticCurveTo(mx, my + w * .38, mx + w * .4, my); x.stroke(); }
    else if (m === 'o') { const rx = w * .17 * (.8 + f.mo * .35), ry = w * (.14 + .18 * f.mo); x.beginPath(); x.ellipse(mx, my + ry * .4, rx, ry, 0, 0, PI * 2); x.fillStyle = st.inside; x.fill(); x.lineWidth = w * .09; x.stroke(); }
    else if (m === 'flat') { x.beginPath(); x.moveTo(mx - w * .26, my + w * .06); x.lineTo(mx + w * .28, my + w * .02); x.stroke(); }
    else if (m === 'wavy') { x.lineWidth = w * .1; x.beginPath(); for (let i = 0; i <= 6; i++) { const X = mx - w * .4 + i * w * .133, Y = my + w * .08 + (i % 2 ? -1 : 1) * w * .06; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); }
    else if (m === 'tongue') {
      x.beginPath(); x.moveTo(mx - w * .36, my); x.quadraticCurveTo(mx, my + w * .28, mx + w * .36, my - w * .02); x.stroke();
      x.fillStyle = st.tongue; x.beginPath(); x.ellipse(mx + w * .18, my + w * .18, w * .1, w * .12, .3, 0, PI * 2); x.fill(); x.lineWidth = w * .07; x.stroke();
    }
    x.shadowBlur = 0;
  }
}

export class Bubble {
  constructor(name) {
    this.name = name.toUpperCase();
    this.c = document.createElement('canvas'); this.c.width = 1024; this.c.height = 400;
    this.x = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 400 / 1024), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
    this.mesh.renderOrder = 20; this.mesh.visible = false;
    this.width = .95; this.s = 0; this.sv = 0; this.vis = false; this.text = ''; this.n = 0; this.drawn = -1; this.lines = [];
  }
  say(t) { this.text = t; this.n = 0; this.vis = !!t; this.drawn = -1; this.layout(); }
  hide() { this.vis = false; }
  get typing() { return this.vis && this.n < this.text.length; }
  layout() {
    const x = this.x; x.font = '600 50px Montserrat, sans-serif';
    const lines = []; let cur = '';
    for (const w of this.text.split(' ')) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > 860 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    this.lines = lines.slice(0, 3);
    this.bw = Math.max(320, ...this.lines.map(l => x.measureText(l).width)) + 90;
    this.bh = 50 + this.lines.length * 62;
  }
  draw(k) {
    const x = this.x, W = 1024, H = 400;
    x.clearRect(0, 0, W, H);
    const x0 = 34, y0 = 330 - this.bh - 40, bw = Math.min(this.bw, W - x0 - 10), bh = this.bh, cut = 26;
    this.tip = [40, y0 + bh + 52];
    x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(x0 + cut, y0); x.lineTo(x0 + bw, y0); x.lineTo(x0 + bw, y0 + bh - cut); x.lineTo(x0 + bw - cut, y0 + bh);
    x.lineTo(x0 + 150, y0 + bh); x.lineTo(this.tip[0], this.tip[1]); x.lineTo(x0 + 80, y0 + bh);
    x.lineTo(x0, y0 + bh); x.lineTo(x0, y0 + cut); x.closePath();
    x.fillStyle = '#ffffff'; x.fill(); x.lineWidth = 7; x.strokeStyle = '#0f2c52'; x.stroke();
    x.font = '800 30px Montserrat, sans-serif';
    const nw = x.measureText(this.name).width + 44, ty = y0 - 30;
    x.beginPath(); x.moveTo(x0 + 30, ty); x.lineTo(x0 + 30 + nw, ty); x.lineTo(x0 + 16 + nw, ty + 46); x.lineTo(x0 + 16, ty + 46); x.closePath();
    x.fillStyle = '#e85d00'; x.fill();
    x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.fillText(this.name, x0 + 37, ty + 24);
    x.font = '600 50px Montserrat, sans-serif'; x.fillStyle = '#0b2142'; x.textBaseline = 'alphabetic';
    let left = k;
    this.lines.forEach((l, i) => { if (left <= 0) return; const s = l.slice(0, left); left -= l.length + 1; x.fillText(s, x0 + 44, y0 + 78 + i * 62); });
    this.tex.needsUpdate = true;
  }
  update(dt, cam, anchor) {
    if (this.vis) this.n += dt * 40;
    const k = Math.min(this.text.length, Math.floor(this.n));
    if (this.vis && k !== this.drawn) { this.drawn = k; this.draw(k); }
    const tgt = this.vis ? 1 : 0;
    this.sv += ((tgt - this.s) * 260 - this.sv * 22) * dt;
    this.s = Math.max(0, this.s + this.sv * dt);
    if (!this.vis && this.s < .02) { this.s = 0; this.sv = 0; }
    this.mesh.visible = this.s > .01 && !!this.tip;
    if (!this.mesh.visible) return;
    const sc = this.s * this.width;
    this.mesh.scale.setScalar(sc);
    this.mesh.quaternion.copy(cam.quaternion);
    const offx = (this.tip[0] / 1024 - .5) * sc, offy = (.5 - this.tip[1] / 400) * (400 / 1024) * sc;
    _v.set(-offx, -offy, 0).applyQuaternion(cam.quaternion);
    this.mesh.position.copy(anchor).add(_v);
  }
}

export class Splat {
  constructor() {
    this.S = 1024;
    this.c = document.createElement('canvas'); this.c.width = this.c.height = this.S;
    this.x = this.c.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 999; this.mesh.visible = false; this.mesh.frustumCulled = false;
    this.t = -1;
  }
  attach(cam) { cam.add(this.mesh); this.cam = cam; }
  play() {
    this.t = 0; this.mesh.visible = true;
    const r = () => Math.random();
    this.ph = [r() * 6, r() * 6, r() * 6];
    this.sat = Array.from({ length: 16 }, () => ({ a: r() * PI * 2, d: .25 + r() * .35, r: .02 + r() * .07 }));
    this.drips = Array.from({ length: 14 }, (_, i) => ({ x: (i + .3 + r() * .4) / 14, w: .012 + r() * .03, sp: .12 + r() * .3, d: r() * .4 }));
    this.gloss = Array.from({ length: 7 }, () => ({ x: r(), y: r(), r: .05 + r() * .14, a: r() * PI }));
  }
  get active() { return this.t >= 0; }
  blob(x, cx, cy, R) {
    const W = this.S; x.beginPath();
    for (let i = 0; i <= 80; i++) {
      const a = i / 80 * PI * 2;
      const rr = R * (1 + .13 * S(3 * a + this.ph[0]) + .08 * S(7 * a + this.ph[1]) + .05 * S(13 * a + this.ph[2]));
      const X = (cx + Math.cos(a) * rr) * W, Y = (cy + S(a) * rr) * W;
      i ? x.lineTo(X, Y) : x.moveTo(X, Y);
    }
    x.closePath();
  }
  wipePath() {
    const pts = [];
    for (let r = 0; r < 5; r++) { const y = (r + .5) / 5, a = r % 2 ? 1.15 : -.15; pts.push([a, y - .05], [1 - a, y + .05]); }
    return pts;
  }
  wipeAt(p) {
    const pts = this.wipePath(), seg = [];
    let tot = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; }
    let left = p * tot;
    for (let i = 1; i < pts.length; i++) {
      if (left <= seg[i - 1]) { const u = left / seg[i - 1]; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u, i]; }
      left -= seg[i - 1];
    }
    const l = pts[pts.length - 1]; return [l[0], l[1], pts.length - 1];
  }
  update(dt) {
    if (this.t < 0) return;
    if (!this.driven) this.t += dt;
    const t = this.t, x = this.x, W = this.S;
    if (this.cam) {
      const d = .12, h = 2 * d * Math.tan(THREE.MathUtils.degToRad((this.cam.fov || 90) / 2)) * 1.6;
      this.mesh.position.set(0, 0, -d); this.mesh.scale.set(h * Math.max(1, this.cam.aspect || 1), h, 1);
    }
    x.clearRect(0, 0, W, W);
    const paint = x.createRadialGradient(W * .5, W * .45, 0, W * .5, W * .5, W * .75);
    paint.addColorStop(0, '#ff8a2a'); paint.addColorStop(.55, '#f06a0c'); paint.addColorStop(1, '#c84a00');
    if (t < .26) {
      const u = t / .26, R = .12 + 1.05 * (1 - Math.pow(1 - u, 3));
      x.fillStyle = paint; this.blob(x, .5, .46, R); x.fill();
      for (const s of this.sat) { const d = s.d + u * .5; x.beginPath(); x.arc((.5 + Math.cos(s.a) * d) * W, (.46 + S(s.a) * d) * W, s.r * W * (.4 + u), 0, PI * 2); x.fill(); }
    } else {
      x.fillStyle = paint; x.fillRect(0, 0, W, W);
      x.fillStyle = 'rgba(160,50,0,.35)';
      for (const d of this.drips) { const len = clamp((t - .3 - d.d) * d.sp, 0, 1.2); if (len <= 0) continue; x.beginPath(); x.roundRect((d.x - d.w / 2) * W, -.05 * W, d.w * W, len * W, d.w * W / 2); x.fill(); }
      x.fillStyle = 'rgba(255,220,180,.35)';
      for (const d of this.drips) { const len = clamp((t - .3 - d.d) * d.sp, 0, 1.2); if (len <= .02) continue; x.beginPath(); x.ellipse((d.x - d.w * .15) * W, (len - .03) * W, d.w * W * .18, d.w * W * .5, 0, 0, PI * 2); x.fill(); }
      x.strokeStyle = 'rgba(255,235,210,.4)'; x.lineCap = 'round';
      for (const g of this.gloss) { x.lineWidth = g.r * W * .12; x.beginPath(); x.arc(g.x * W, g.y * W, g.r * W, g.a, g.a + .9); x.stroke(); }
    }
    if (this.driven && this.wipe > 0) {
      const pts = this.wipePath(), [hx, hy, n] = this.wipeAt(this.wipe);
      x.save(); x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = W * .3;
      x.beginPath(); x.moveTo(pts[0][0] * W, pts[0][1] * W);
      for (let i = 1; i < n; i++) x.lineTo(pts[i][0] * W, pts[i][1] * W);
      x.lineTo(hx * W, hy * W); x.stroke(); x.restore();
      x.strokeStyle = 'rgba(200,70,0,.45)'; x.lineWidth = W * .012; x.lineCap = 'round';
      for (const o of [-.15, .15]) { x.beginPath(); x.moveTo(pts[0][0] * W, (pts[0][1] + o) * W); for (let i = 1; i < n; i++) x.lineTo(pts[i][0] * W, (pts[i][1] + o) * W); x.lineTo(hx * W, (hy + o) * W); x.stroke(); }
    }
    if (!this.driven && t > 1.7) {
      const u = ease((t - 1.7) / .7), edge = u * 1.25 - .1;
      x.save(); x.globalCompositeOperation = 'destination-out';
      x.beginPath(); x.moveTo(0, 0);
      for (let i = 0; i <= 40; i++) { const y = i / 40; x.lineTo((edge + .025 * S(y * 19 + this.ph[0])) * W, y * W); }
      x.lineTo(0, W); x.closePath(); x.fill(); x.restore();
      x.strokeStyle = 'rgba(120,35,0,.8)'; x.lineWidth = W * .02; x.beginPath();
      for (let i = 0; i <= 40; i++) { const y = i / 40; const X = (edge + .025 * S(y * 19 + this.ph[0]) + .012) * W; i ? x.lineTo(X, y * W) : x.moveTo(X, 0); }
      x.stroke();
    }
    this.tex.needsUpdate = true;
    if ((!this.driven && t > 2.5) || (this.driven && this.wipe >= 1)) { this.t = -1; this.mesh.visible = false; }
  }
}

const DEF = {
  x: 0, y: 0, z: 0, turn: 0, lean: 0, pitch: 0, sq: 1, by: 0,
  aLz: .12, aLf: 0, aLy: 0, aLs: 1, aRz: .12, aRf: 0, aRy: 0, aRs: 1,
  tilt: 0, nod: 0, glow: 0, shake: 0, soot: 0, mo: 0, lx: 0, ly: 0, blush: .45, plug: 0, sh: 0, ear: 0, bent: 0,
  engine: .35, fy: 0, fz: 0, spin: 0
};
const DIRECT = new Set(['glow', 'shake', 'engine', 'fy', 'fz', 'spin']);

export const MOODS = {
  idle: t => ({ by: .012 * S(t * 2.2), sq: 1 + .012 * S(t * 2.2), aLz: .14 + .04 * S(t * 1.7), aRz: .14 + .04 * S(t * 1.7 + 1), lx: .45 * S(t * .45), ly: .1 * S(t * .3), tilt: .05 * S(t * .7) }),
  hello: t => { const h = hop(t, .18, .42, .16); return { y: h, sq: t < .18 ? 1 - .12 * ease(t / .18) : h > 0 ? 1.06 : 1, aRz: 2.45 + .38 * S(t * 11), aRf: -.25, aLz: .35, eye: 'happy', mouth: 'grin', mo: .55, tilt: .12 * S(t * 3), blush: .9, ear: .45 + .2 * S(t * 9), engine: h > 0 ? .8 : .35 }; },
  talk: t => ({ by: .01 * S(t * 4), aRz: .5 + .25 * S(t * 2.3), aRf: .7 + .25 * S(t * 3.1), aRy: .3, aLz: .25 + .05 * S(t * 1.9), tilt: .07 * S(t * 1.6), lx: .1 * S(t * .9) }),
  walk: t => { const w = t * 9; return { by: .03 * A(S(w)), aLf: -.45 * S(w), aRf: .45 * S(w), pitch: .06, lean: .04 * S(w), tilt: .04 * S(w), engine: .55 }; },
  fly: t => ({ y: .05 * S(t * 3), pitch: .42, aRz: .3, aRf: 2.1, aLz: .55, aLf: -.5, eye: 'happy', mouth: 'grin', mo: .45, tilt: .08 * S(t * 2), lean: .08 * S(t * 1.4), engine: 1 }),
  fall: t => ({ lean: .45 * S(t * 2.6), pitch: .3 * S(t * 1.9), turn: .4 * S(t * 1.3), aLz: 2.1 + .6 * S(t * 17), aRz: 2.1 + .6 * S(t * 17 + 1.7), aLf: .3 * S(t * 9), aRf: .3 * S(t * 9 + 1), eye: 'wide', mouth: 'o', mo: .9, snap: 18, engine: 0, trail: 1 }),
  engineOut: (t, m) => {
    const coughs = [.35, .8, 1.15, 1.5];
    coughs.forEach((c, i) => m.once('c' + i, c, () => m.cough(i === coughs.length - 1)));
    m.once('s1', .05, () => m.say('Uh... is that normal?'));
    m.once('s2', 2.25, () => m.say('Uh-oh... out of battery!'));
    m.once('tw', 5.1, () => m.twinkle());
    m.once('end', 5.5, () => m.emit('fell'));
    if (t < 1.6) {
      const kick = coughs.reduce((a, c) => a + Math.max(0, 1 - A(t - c) * 8), 0);
      const e = (S(t * 47) > -.2 ? 1 : .15) * (1 - t / 1.6 * .55) * (kick > .25 ? .05 : 1);
      return { engine: e, y: .04 * S(t * 2), by: -.035 * kick, sq: 1 - .07 * kick, eye: 'wide', mouth: 'o', mo: .3 + .5 * kick, ly: -.45, lx: .25 * S(t * 4), aLz: .55 + .3 * kick, aRz: .55 + .3 * kick, tilt: .1 * kick * S(t * 30), snap: 22, ear: -.1 + .3 * kick };
    }
    if (t < 3.05) {
      const u = t - 1.6, look = u < .7;
      return { engine: 0, y: .04 - .01 * u, eye: look ? 'normal' : 'wide', ly: look ? -.95 : .05, lx: 0, mouth: look ? 'flat' : 'o', mo: .55, aRz: u > .9 ? 2.2 + .25 * S(t * 18) : .35, aRf: -.15, aLz: .2, tilt: look ? .16 : -.04, nod: look ? .18 : 0, blush: 0, ear: -.25, sq: u > .85 && u < 1 ? 1.08 : 1 };
    }
    const u = t - 3.05;
    return { engine: 0, fy: -.7 * u * u - .2 * u, fz: -4 * u * u, spin: u * 6.5, aLz: 1.6 + u * 15, aRz: 1.6 + u * 15 + PI, aLs: 1.1, aRs: 1.1, lean: .55 * S(u * 8), pitch: .35 * S(u * 6), eye: 'wide', mouth: 'o', mo: 1, bent: 1, trail: 1, snap: 24, ear: .5 * S(u * 22), blush: 0 };
  },
  wipe: t => ({ aRz: 1.25 + .85 * S(t * 7), aRf: 1.7 + .45 * Math.cos(t * 7), aRy: .2, aLz: .4, aLf: .3, eye: 'focus', mouth: 'tongue', lean: .06 * S(t * 7), tilt: .08 * S(t * 3.5), by: .01 * S(t * 14), engine: .6 }),
  paintHigh: t => { const r = S(t * 4.6); return { aRf: 2.75 + .25 * r, aRz: .1, aLz: .5 + .1 * r, aLf: .2, by: .012 * r, lean: .04 * r, eye: 'focus', mouth: 'tongue', ly: .8, lx: .1 * r, prop: 'roller', engine: .7 }; },
  paint: t => { const r = S(t * 4.6); return { turn: -.72, aRf: 1.45 + .42 * r, aRz: .15, aRy: .25, aLz: .3, aLf: -.2, by: .012 * r, lean: .03 * r, eye: 'focus', mouth: 'tongue', lx: -.5, ly: .15 * r, prop: 'roller', tilt: -.06 }; },
  splash: (t, m) => {
    m.once('throw', .8, () => { m.bucketEmpty = true; m.emit('splash'); });
    if (t < .62) { const u = ease(t / .62); return { pitch: -.3 * u, sq: 1 - .06 * u, aLf: 2.7 * u, aRf: 2.7 * u, aLz: .35, aRz: .35, aLy: .35 * u, aRy: .35 * u, eye: 'focus', mouth: 'grin', mo: .3, prop: 'bucket', ly: .4 * u }; }
    if (t < 1.05) return { pitch: .35, aLf: 1.3, aRf: 1.3, aLy: .55, aRy: .55, aLz: .2, aRz: .2, y: hop(t, .62, .4, .05), eye: 'happy', mouth: 'grin', mo: .9, prop: 'bucket', snap: 24 };
    return { aLf: 2.5, aRf: 2.5, aLz: -.25, aRz: -.25, aLy: .6, aRy: .6, aLs: .85, aRs: .85, eye: 'wide', mouth: 'o', mo: .5, tilt: .1 * S(t * 3), prop: 'bucket', blush: 1 };
  },
  plug: (t, m) => {
    m.once('done', 1.8, () => { m.emit('plugged'); m.setMood('shock'); });
    if (t < 1) return { aLz: 1.1, aRz: 1.1, aLf: .5, aRf: .5, eye: 'focus', mouth: 'tongue', lx: .6 * S(t * 3), prop: 'plugs', cables: 1, lean: .05 * S(t * 3) };
    const u = ease((t - 1) / .7);
    return { aLz: 1.1 + .05 * u, aRz: 1.1 + .05 * u, aLy: 1.9 * u, aRy: 1.9 * u, aLf: .5 * (1 - u), aRf: .5 * (1 - u), aLs: 1 + .3 * u, aRs: 1 + .3 * u, sh: .22 * u, plug: u, eye: 'focus', mouth: 'flat', prop: 'plugs', cables: 1, pitch: .05 * u, ly: -.3 * u };
  },
  shock: (t, m) => {
    m.once('puff', 1.5, () => m.smokeBurst(m.headLocal(), 9, false, .35));
    m.once('end', 1.9, () => m.setMood('dazed'));
    const f = Math.floor(t * 15) % 2, on = t < 1.5;
    return { aLz: 2.2, aRz: 2.2, aLf: .15, aRf: .15, aLs: 1.15, aRs: 1.15, sq: 1.06, glow: on ? (f ? 1 : .25) : 0, shake: on ? 1 : 0, eye: f ? 'x' : 'wide', mouth: 'wavy', mo: .6, bolts: on ? 1 : 0, soot: t > 1.42 ? 1 : 0, snap: 30, prop: on ? 'plugs' : '', cables: on ? 1 : 0, hot: 1, blush: 0, engine: on ? (f ? 1 : 0) : 0 };
  },
  dazed: (t, m) => { m.once('rec', 4.4, () => m.setMood('idle')); return { lean: .14 * S(t * 2.4), tilt: .18 * S(t * 2.4 + 1), by: -.01, aLz: .05, aRz: .05, eye: 'dazed', mouth: 'wavy', mo: .2, soot: Math.max(0, 1 - t / 3.5), stars: t < 3.4 ? 1 : 0, blush: 0, sq: .97, ear: -.3 + .15 * S(t * 3), engine: .15 }; },
  cheer: t => { const p = t % .62, h = hop(p, .08, .5, .17); return { y: h, sq: p < .08 ? .88 : h > 0 ? 1.07 : 1, aLz: 2.55 + .22 * S(t * 11), aRz: 2.55 + .22 * S(t * 11 + 1), eye: 'happy', mouth: 'grin', mo: .9, blush: 1, tilt: .1 * S(t * 5), ear: .55 + .3 * S(t * 16), engine: h > 0 ? .9 : .4 }; },
  think: t => ({ aRf: 2.35, aRz: -.12, aRs: .82, aLz: .5, aLf: .9, aLy: 1.2, aLs: .9, tilt: .16 + .03 * S(t * 1.2), lx: .45, ly: .6, mouth: 'flat', by: .008 * S(t * 1.5), nod: .05, ear: .1 }),
  sleep: t => ({ eye: 'closed', mouth: 'o', mo: .15 + .1 * S(t * 1.3), sq: 1 + .025 * S(t * 1.3), by: -.02, lean: .12, tilt: .22, aLz: .04, aRz: .04, zzz: 1, blush: .7, nod: .12, ear: -.45, engine: .2 }),
  point: t => ({ aRz: 1.45, aRf: .25, turn: -.25, lx: -.8, ly: .1, mouth: 'grin', mo: .25, aLz: .3, aLf: -.2, tilt: -.08, by: .01 * S(t * 3) }),
  surprised: t => { const h = hop(t, 0, .35, .12); return { y: h, sq: t < .35 ? 1.12 : 1, aLz: 1.8, aRz: 1.8, aLf: -.2, aRf: -.2, eye: 'wide', mouth: 'o', mo: .8, snap: 20, ear: .75, engine: h > 0 ? .9 : .35 }; },
  proud: t => ({ aLz: 1.0, aRz: 1.0, aLf: -.55, aRf: -.55, aLs: .8, aRs: .8, pitch: -.08, eye: 'half', mouth: 'grin', mo: .25, tilt: .1, by: .01 * S(t * 1.8), blush: .8, lx: .2, ear: .25 }),
  laugh: t => ({ by: .025 * A(S(t * 13)), sq: 1 + .04 * A(S(t * 13)), pitch: -.12, eye: 'happy', mouth: 'grin', mo: .5 + .5 * A(S(t * 13)), aLz: .35, aRz: .35, aLf: .7, aRf: .7, aLy: .9, aRy: .9, blush: 1, tilt: .1 * S(t * 2) })
};

function arm(m, side, sx, sy, len, handGeo, handMat, handY = 0) {
  const pivot = new THREE.Group(); pivot.position.set(sx * side, sy, 0);
  const hand = new THREE.Group(); hand.position.y = -len; pivot.add(hand);
  const hm = new THREE.Mesh(handGeo, handMat); hm.position.y = handY; hand.add(hm);
  m.upper.add(pivot);
  return { pivot, hand, len, hm };
}

const SOOT = new THREE.Color(0x2a2a30), FLASH = new THREE.Color(0xfff0c0);
const COLOURS = { brand: { navy: C.navy, trim: C.ieee }, round2: { navy: C.navy2, trim: C.navy2 } };

export class Mascot {
  constructor(parts = {}) {
    if (!ASSETS) throw new Error('call loadMascotAssets() first');
    this.name = 'Ampy';
    this.root = new THREE.Group(); this.mover = new THREE.Group(); this.tilt = new THREE.Group(); this.inner = new THREE.Group(); this.upper = new THREE.Group();
    this.root.add(this.mover); this.mover.add(this.tilt); this.tilt.add(this.inner); this.inner.add(this.upper);
    this.mats = []; this.cur = { ...DEF, eye: 'normal', mouth: 'smile' };
    this.mood = 'idle'; this.mt = 0; this.time = 0; this.fired = new Set(); this.events = {};
    this.blinkIn = 1.5; this.blinkT = -1; this.drive = null; this.bucketEmpty = false; this.hurt = false; this.gone = false; this.trailT = 0;
    this.build();
    this.tilt.position.y = this.piv; this.inner.position.y = -this.piv;
    this.bubble = new Bubble(this.name);
    this.cableAnchors = [new V(.95, 1.75, -.55), new V(-.95, 1.75, -.55)];
    this.buildProps(); this.buildFx();
    this.parts = { ...DEFAULT_PARTS };
    this.setParts({ ...DEFAULT_PARTS, ...parts });
  }
  mat(color, emissive = 0, o = {}) {
    const m = new THREE.MeshPhysicalMaterial({ color, emissive, emissiveIntensity: o.ei ?? 1, roughness: o.r ?? .32, metalness: o.m ?? 0, clearcoat: o.cc ?? 1, clearcoatRoughness: o.ccr ?? .12, transparent: !!o.tr, map: o.map || null, polygonOffset: !!o.po, polygonOffsetFactor: o.po ? -2 : 0 });
    m.userData.base = new THREE.Color(color); m.userData.em = new THREE.Color(emissive); m.userData.ei = o.ei ?? 1;
    this.mats.push(m);
    return m;
  }
  on(n, fn) { this.events[n] = fn; return this; }
  emit(n) { if (this.events[n]) this.events[n](this); }
  setMood(md) { if (!MOODS[md]) return; this.mood = md; this.mt = 0; this.fired.clear(); if (md !== 'splash') this.bucketEmpty = false; }
  once(k, t, fn) { if (this.mt >= t && !this.fired.has(k)) { this.fired.add(k); fn(); } }
  say(t) { voice(t); this.bubble.say(t); }
  hush() { this.bubble.hide(); }
  addTo(scene) { scene.add(this.root); scene.add(this.bubble.mesh); return this; }
  reset() { this.gone = false; this.mover.visible = true; this.setMood('idle'); }

  build() {
    this.piv = .75;
    const white = this.mat(C.white, 0, { r: .3 });
    this.navyM = this.mat(C.navy, 0, { r: .32 });
    this.trimM = this.mat(C.ieee, 0, { r: .3 });
    const orange = this.mat(C.orange, 0xff3a00, { ei: .12, r: .3 });
    const glass = this.mat(0x05080f, 0, { r: .1, ccr: .03 });
    const head = new THREE.Group(); head.position.y = 1.04; this.upper.add(head); this.head = head;
    head.add(new THREE.Mesh(roundedBox(.66, .5, .48, .13, 24), white));
    const visor = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(.52, .34, .1), { depth: .01, bevelEnabled: true, bevelThickness: .016, bevelSize: .014, bevelSegments: 5, curveSegments: 24 }), glass);
    visor.position.z = .222; head.add(visor);
    this.face = new Face(.5 / .32);
    const face = new THREE.Mesh(capRect(.5, .32, .1), this.face.mat); face.position.z = .252; head.add(face);
    this.leafs = []; this.swooshAnt = [];
    const antMat = this.mat(C.orange, 0xff3a00, { ei: .35, r: .28 });
    for (const sd of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .08, 40), this.navyM); pod.rotation.z = PI / 2; pod.position.x = sd * .35; head.add(pod);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .02, 40), orange); cap.rotation.z = PI / 2; cap.position.x = sd * .395; head.add(cap);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.085, .008, 10, 40), this.trimM); ring.rotation.y = PI / 2; ring.position.x = sd * .393; head.add(ring);
      const lp = new THREE.Group(); lp.position.set(sd * .36, .08, 0); head.add(lp); lp.userData.sd = sd; lp.userData.base = .32;
      const leaf = new THREE.Mesh(new THREE.CapsuleGeometry(.034, .13, 8, 20), orange); leaf.scale.set(1, 1, .55); leaf.position.y = .1; lp.add(leaf);
      this.leafs.push(lp);
      const sp = new THREE.Group(); sp.position.set(sd * .37, .07, 0); head.add(sp); sp.userData.sd = sd; sp.userData.base = 0;
      const sw = new THREE.Mesh(swooshGeo(.19, 30), antMat);
      sw.rotation.set(0, sd > 0 ? 0 : PI, 1.05); sw.position.set(sd * .02, .1, 0); sp.add(sw);
      this.swooshAnt.push(sp);
    }
    const decal = new THREE.Group(); head.add(decal); this.decal = decal;
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(.46, .24, .08), { depth: .004, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 3, curveSegments: 16 }), this.navyM);
    plate.rotation.y = PI; plate.position.z = -.232; decal.add(plate);
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(.38, .38 / ASSETS.logoAsp), new THREE.MeshBasicMaterial({ map: ASSETS.logo, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    logo.rotation.y = PI; logo.position.z = -.249; decal.add(logo);
    const band = new THREE.Group(); band.position.set(-.205, .125, .263); band.rotation.set(0, 0, .62); head.add(band); this.bandage = band;
    const bm = this.mat(0xf1c08f, 0, { r: .6, cc: .2 }), padM = this.mat(0xfbe7d2, 0, { r: .7, cc: 0 });
    for (const [r, z] of [[.55, 0], [-.55, .007]]) { const b = new THREE.Mesh(roundedBox(.17, .05, .006, .003, 4), bm); b.rotation.z = r; b.position.z = z; band.add(b); const pad = new THREE.Mesh(roundedBox(.045, .036, .004, .003, 3), padM); pad.position.z = z + .004; band.add(pad); }
    band.visible = false;
    const body = new THREE.Group(); body.position.y = .52; this.upper.add(body); this.body = body;
    const bs = new THREE.Mesh(new THREE.SphereGeometry(.27, 64, 40), white); bs.scale.set(1, 1.08, .95); body.add(bs);
    const col = new THREE.Mesh(new THREE.SphereGeometry(.27 * 1.012, 64, 24, 0, PI * 2, 0, 1.08), this.navyM); col.scale.set(1, 1.08, .95); body.add(col);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(.27 * Math.sin(1.08) * 1.02, .009, 10, 64), this.trimM); lip.rotation.x = PI / 2; lip.position.y = .27 * Math.cos(1.08) * 1.08; lip.scale.set(1, .95, 1); body.add(lip);
    this.lamp = new THREE.Group(); body.add(this.lamp);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .02, 40), this.mat(0xffffff, 0xff6a10, { ei: 1.1, r: .2 })); lamp.rotation.x = PI / 2; lamp.position.set(0, .12, .222); this.lamp.add(lamp);
    const lg = glowSprite('255,120,30', .2, .5); lg.position.set(0, .12, .25); this.lamp.add(lg);
    this.emblem = new THREE.Group(); body.add(this.emblem);
    this.emblemMat = this.mat(0xff7a1f, 0xff4d00, { ei: 1.2, r: .25 });
    const em = new THREE.Mesh(swooshGeo(.25, 22, .27), this.emblemMat); em.position.set(0, .02, .25); this.emblem.add(em);
    this.emblemGlow = glowSprite('255,110,20', .34, .45); this.emblemGlow.position.set(0, .03, .27); this.emblem.add(this.emblemGlow);
    this.icon = new THREE.Group(); body.add(this.icon);
    const ig = iconGeos(.24, 9, (x, y) => .27 * .95 * Math.sqrt(Math.max(0, 1 - (x / .27) ** 2 - ((y - .03) / (.27 * 1.08)) ** 2)) + .016);
    this.iconBMat = this.mat(0xffffff, 0, { r: .35, cc: .6, ccr: .25 }); this.iconBMat.vertexColors = true;
    this.iconSMat = this.mat(0xffffff, 0xff4d00, { ei: .25, r: .3, cc: .6, ccr: .25 }); this.iconSMat.vertexColors = true;
    const ib = new THREE.Mesh(ig.building, this.iconBMat), is = new THREE.Mesh(ig.swoosh, this.iconSMat);
    ib.position.set(0, -.03, 0); is.position.set(0, -.03, .004);
    this.icon.add(ib, is);
    this.jet = new THREE.Group(); body.add(this.jet);
    const pack = new THREE.Mesh(roundedBox(.3, .27, .13, .05, 12), this.navyM); pack.position.set(0, .04, -.27); this.jet.add(pack);
    for (const sd of [-1, 1]) { const st = new THREE.Mesh(roundedBox(.035, .2, .02, .008, 4), orange); st.position.set(sd * .09, .05, -.337); this.jet.add(st); }
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(.045, .07, .09, 32), this.mat(0xbfc8d4, 0, { m: .7, r: .25 })); noz.position.set(0, -.13, -.28); this.jet.add(noz);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(.068, .01, 10, 32), orange); ring2.rotation.x = PI / 2; ring2.position.set(0, -.175, -.28); this.jet.add(ring2);
    this.nozzleJet = new V(0, -.2, -.28); this.nozzleGlow = new V(0, -.33, 0);
    this.nozzle = new THREE.Object3D(); body.add(this.nozzle);
    this.flameO = glowSprite('255,120,30', .3, 1); this.flameI = glowSprite('255,240,200', .18, 1);
    this.flameO.renderOrder = this.flameI.renderOrder = 5;
    this.root.add(this.flameO); this.root.add(this.flameI);
    const pg = new THREE.CapsuleGeometry(.06, .17, 10, 24); pg.scale(1, 1, .72);
    this.armL = arm(this, 1, .33, .62, .24, pg, white, .1);
    this.armR = arm(this, -1, .33, .62, .24, pg, white, .1);
    for (const a of [this.armL, this.armR]) { const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.064, .064, .04, 32), this.trimM); cuff.position.y = .125; a.hm.add(cuff); }
    this.top = new THREE.Object3D(); this.top.position.set(0, .28, 0); head.add(this.top);
  }

  setParts(p) {
    Object.assign(this.parts, p);
    const P = this.parts;
    this.emblem.visible = P.chest === 'swoosh'; this.lamp.visible = P.chest === 'lamp'; this.icon.visible = P.chest === 'icon';
    this.leafs.forEach(l => l.visible = P.antenna === 'leaf'); this.swooshAnt.forEach(l => l.visible = P.antenna === 'swoosh');
    this.face.frame = P.frame; this.face.key = '';
    this.jet.visible = P.jetpack === 'on';
    this.nozzle.position.copy(P.jetpack === 'on' ? this.nozzleJet : this.nozzleGlow);
    const blue = P.jetpack !== 'on';
    this.flameO.material.map = radialTex(blue ? [[0, 'rgba(90,190,255,.9)'], [.35, 'rgba(90,190,255,.27)'], [1, 'rgba(90,190,255,0)']] : [[0, 'rgba(255,140,40,1)'], [.35, 'rgba(255,100,20,.35)'], [1, 'rgba(255,80,0,0)']]);
    this.flameO.material.needsUpdate = true;
    const col = COLOURS[P.colours];
    this.navyM.userData.base.setHex(col.navy); this.trimM.userData.base.setHex(col.trim);
    this.decal.visible = P.backlogo === 'on';
  }

  buildProps() {
    const ink = this.mat(C.ink), orange = this.mat(C.orange), metal = this.mat(0xdfe6ee);
    const roller = new THREE.Group();
    const h1 = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .2, 10), ink); h1.position.y = -.1; roller.add(h1);
    const h2 = new THREE.Mesh(new THREE.CylinderGeometry(.01, .01, .1, 8), metal); h2.rotation.z = PI / 2; h2.position.set(-.05, -.2, 0); roller.add(h2);
    const rl = new THREE.Mesh(new THREE.CylinderGeometry(.048, .048, .2, 20), orange); rl.rotation.z = PI / 2; rl.position.set(-.1, -.24, 0); roller.add(rl);
    this.armR.hand.add(roller); roller.visible = false;
    const bucket = new THREE.Group();
    this.paintTop = this.mat(C.orangeL, 0x401400); this.emptyTop = this.mat(0x3a3f48);
    const bk = new THREE.Mesh(new THREE.CylinderGeometry(.11, .088, .16, 28), [metal, this.paintTop, metal]); bucket.add(bk); this.bucketMesh = bk;
    const hd = new THREE.Mesh(new THREE.TorusGeometry(.1, .008, 6, 24, PI), ink); hd.position.y = .08; hd.rotation.y = PI / 2; bucket.add(hd);
    const drip = new THREE.Mesh(new THREE.CapsuleGeometry(.012, .05, 4, 8), orange); drip.position.set(0, .03, .1); bucket.add(drip);
    this.upper.add(bucket); bucket.visible = false;
    const plugs = [0, 1].map(() => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(roundedBox(.06, .055, .1, .012, 4), ink); b.position.z = .05; g.add(b);
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, .045), metal); p.position.set(.015 * sd, 0, .12); g.add(p); }
      const lt = new THREE.Mesh(new THREE.BoxGeometry(.03, .012, .004), new THREE.MeshBasicMaterial({ color: C.orangeL })); lt.position.set(0, .03, .07); g.add(lt);
      g.scale.setScalar(1.35); this.upper.add(g); g.visible = false;
      return g;
    });
    this.propObj = { roller, bucket, plugs };
    this.cableMat = this.mat(0x22364f);
    this.cables = [null, null];
  }

  buildFx() {
    const add = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
    this.bolts = Array.from({ length: 6 }, () => { const s = makeStrip(7, add); s.visible = false; this.root.add(s); s.userData.pts = Array.from({ length: 7 }, () => new V()); return s; });
    this.boltT = 0;
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? .025 : .06, a = i / 10 * PI * 2 + PI / 2; i ? starShape.lineTo(Math.cos(a) * r, S(a) * r) : starShape.moveTo(Math.cos(a) * r, S(a) * r); }
    const sg = new THREE.ShapeGeometry(starShape), sm = new THREE.MeshBasicMaterial({ color: C.gold, side: THREE.DoubleSide, toneMapped: false });
    this.stars = new THREE.Group(); this.top.add(this.stars);
    for (let i = 0; i < 3; i++) this.stars.add(new THREE.Mesh(sg, sm));
    this.stars.visible = false;
    const zc = document.createElement('canvas'); zc.width = zc.height = 128; const zx = zc.getContext('2d');
    zx.font = '800 100px Montserrat, sans-serif'; zx.textAlign = 'center'; zx.textBaseline = 'middle'; zx.lineWidth = 12; zx.strokeStyle = '#0f2c52'; zx.strokeText('Z', 64, 68); zx.fillStyle = '#dff2ff'; zx.fillText('Z', 64, 68);
    const zt = new THREE.CanvasTexture(zc); zt.colorSpace = THREE.SRGBColorSpace;
    this.zzz = Array.from({ length: 3 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: zt, transparent: true, depthWrite: false, toneMapped: false })); s.userData.ph = i / 3; s.visible = false; this.root.add(s); return s; });
    const dark = smokeTex(true), light = smokeTex(false);
    this.smoke = Array.from({ length: 56 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dark, transparent: true, depthWrite: false })); s.visible = false; s.userData.life = -1; this.root.add(s); return s; });
    this.smokeTex = { dark, light }; this.smokeI = 0;
    this.star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    this.star.visible = false; this.starT = -1; this.root.add(this.star);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(0,0,0,.55)'], [.6, 'rgba(0,0,0,.2)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -PI / 2; this.shadow.position.y = .002; this.root.add(this.shadow);
  }

  local(obj) { obj.updateWorldMatrix(true, false); return this.root.worldToLocal(obj.getWorldPosition(new V())); }
  headLocal() { return this.local(this.top); }
  smokeBurst(p, n, dark = true, spread = .2, out = 1, size = 1, life = 1.3) {
    for (let i = 0; i < n; i++) {
      const s = this.smoke[this.smokeI++ % this.smoke.length];
      s.material.map = dark ? this.smokeTex.dark : this.smokeTex.light;
      s.visible = true; s.userData.life = 0; s.userData.d = life * rnd(.75, 1.25); s.userData.sz = size * rnd(.7, 1.3); s.material.rotation = rnd(0, PI * 2);
      s.position.copy(p).add(new V(rnd(-spread, spread) * .3, rnd(-spread, spread) * .3, rnd(-spread, spread) * .3));
      s.userData.v = new V(rnd(-1, 1) * out * .55, rnd(-.2, .45) * out - .1, rnd(-.2, 1) * out * .55);
    }
  }
  flameOut() { return this.parts.jetpack === 'on' ? new V(0, -.04, .05).applyQuaternion(this.mover.quaternion) : new V(); }
  smokeAt() { return this.local(this.nozzle).add(this.flameOut()).add(new V(0, -.16, this.parts.jetpack === 'on' ? .2 : .05).applyQuaternion(this.mover.quaternion)); }
  cough(last) {
    const p = this.smokeAt();
    this.smokeBurst(p, last ? 7 : 4, true, .3, last ? 1.6 : 1.1, last ? 1.8 : 1.4, last ? 1.8 : 1.3);
    this.smokeBurst(p, last ? 7 : 4, false, .3, last ? 1.6 : 1.1, last ? 1.8 : 1.4, last ? 1.8 : 1.3);
    this.popT = .12;
  }
  poof() {
    const p = this.local(this.body);
    this.smokeBurst(p, 18, false, .45, 2.2, 2.4, 1.1);
    this.star.position.copy(p); this.starT = 0; this.star.visible = true;
  }
  twinkle() {
    this.star.position.copy(this.local(this.body));
    this.starT = 0; this.star.visible = true;
    this.gone = true; this.mover.visible = false;
  }

  update(dt, cam) {
    this.mt += dt; this.time += dt;
    const fn = MOODS[this.mood];
    const T = Object.assign({}, DEF, { eye: 'normal', mouth: 'smile', prop: '' }, fn(this.mt, this));
    if (MOODS[this.mood] !== fn) return this.update(0, cam);
    const k = 1 - Math.exp(-dt * (T.snap || 11)), c = this.cur;
    for (const key in DEF) c[key] = DIRECT.has(key) ? T[key] : c[key] + (T[key] - c[key]) * k;
    c.eye = T.eye; c.mouth = T.mouth;

    const blinkable = ['normal', 'wide', 'focus', 'half', 'wink'].includes(c.eye);
    let open = 1;
    if (blinkable) {
      if (this.blinkT < 0) { this.blinkIn -= dt; if (this.blinkIn <= 0) { this.blinkT = 0; this.blinkIn = 2 + Math.random() * 3.5; } }
      else { this.blinkT += dt; open = clamp(A(this.blinkT - .075) / .075, 0, 1); if (this.blinkT > .15) this.blinkT = -1; }
    }
    let mo = c.mo;
    const talking = this.bubble.typing;
    if (talking && ['smile', 'grin', 'o'].includes(c.mouth)) mo = Math.max(mo, .3 + .7 * A(S(this.time * 13)) * (.6 + .4 * S(this.time * 5.3)));
    this.face.draw({ eye: c.eye, mouth: c.mouth, open, mo, lx: c.lx, ly: c.ly, blush: c.blush, spin: Math.floor(this.time * 8) });

    const hov = .035 * S(this.time * 1.9);
    let jx = 0, jy = 0, jr = 0;
    if (c.shake > .05) { jx = rnd(-.02, .02) * c.shake; jy = rnd(-.02, .02) * c.shake; jr = rnd(-.08, .08) * c.shake; }
    const d = this.drive ? this.drive(this.time, this) || {} : {};
    this.mover.position.set(c.x + jx + (d.x || 0), c.y + jy + hov + c.fy + (d.y || 0), c.z + c.fz + (d.z || 0));
    this.mover.rotation.set(0, c.turn + c.spin + (d.turn || 0), 0);
    this.tilt.rotation.set(c.pitch + (d.pitch || 0), 0, c.lean + jr + (d.lean || 0));
    const sq = c.sq; this.tilt.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.upper.position.y = c.by;
    this.head.rotation.set(c.nod, 0, c.tilt);
    const L = this.armL, R = this.armR;
    L.pivot.rotation.set(-c.aLf, -c.aLy, c.aLz); R.pivot.rotation.set(-c.aRf, c.aRy, -c.aRz);
    L.pivot.position.z = R.pivot.position.z = c.sh;
    for (const [a, s] of [[L, c.aLs], [R, c.aRs]]) a.hand.position.y = -a.len * s;
    const shk = c.shake > .05 ? rnd(-.4, .4) : 0;
    for (const e of [...this.leafs, ...this.swooshAnt]) {
      const sd = e.userData.sd, w = .06 * S(this.time * 2.1 + sd);
      const bend = sd > 0 ? c.bent * 1.3 : 0;
      e.rotation.set(0, 0, -sd * (e.userData.base + c.ear * .7 + w) + bend + shk);
    }
    this.bandage.visible = this.hurt;

    const pulse = talking ? .5 + .5 * A(S(this.time * 9)) : .5 + .2 * S(this.time * 2);
    this.emblemMat.userData.ei = 1 + 1.4 * pulse;
    this.emblemGlow.material.opacity = .5 + .5 * pulse;
    this.iconSMat.userData.ei = .15 + .5 * pulse;
    const baseSoot = this.hurt ? .22 : 0;
    for (const m of this.mats) {
      if (m === this.cableMat) continue;
      m.color.copy(m.userData.base).lerp(SOOT, Math.max(c.soot, baseSoot) * .72);
      m.emissive.copy(m.userData.em).lerp(FLASH, clamp(c.glow, 0, 1) * .85);
      m.emissiveIntensity = m.userData.ei;
    }

    this.root.updateMatrixWorld(true);
    this.updateProps(T, c, cam, dt);
    this.updateFx(T, c, cam, dt);
    this.top.updateWorldMatrix(true, false);
    const anchor = this.top.getWorldPosition(new V());
    _s.set(.12, .06, 0).applyQuaternion(cam.quaternion); anchor.add(_s);
    this.bubble.update(dt, cam, anchor);
  }

  updateProps(T, c, cam, dt) {
    const P = this.propObj;
    P.roller.visible = T.prop === 'roller';
    P.bucket.visible = T.prop === 'bucket';
    this.bucketMesh.material[1] = this.bucketEmpty ? this.emptyTop : this.paintTop;
    const hl = this.armL.hand.getWorldPosition(new V()), hr = this.armR.hand.getWorldPosition(new V());
    if (P.bucket.visible) {
      const mid = hl.clone().add(hr).multiplyScalar(.5);
      P.bucket.position.copy(this.upper.worldToLocal(mid)).add(new V(0, -.05, 0));
      P.bucket.rotation.x = this.bucketEmpty ? -1.2 : 0;
    }
    const showPlugs = T.prop === 'plugs', hands = [hl, hr];
    P.plugs.forEach((g, i) => {
      g.visible = showPlugs;
      if (!showPlugs) return;
      const me = hands[i], other = hands[1 - i];
      const dir = other.clone().sub(me).normalize();
      const slide = c.plug * Math.max(0, me.distanceTo(other) / 2 - .2);
      const wp = me.clone().addScaledVector(dir, .02 + slide);
      g.position.copy(this.upper.worldToLocal(wp.clone()));
      g.lookAt(this.upper.worldToLocal(other.clone()));
      g.userData.back = wp;
    });
    const showC = !!T.cables && showPlugs;
    const h = T.hot ? .5 + .5 * S(this.time * 30) : 0;
    this.cableMat.emissive.setRGB(h, .35 * h, 0);
    this.cables.forEach((cb, i) => {
      if (cb) { this.root.remove(cb); cb.geometry.dispose(); this.cables[i] = null; }
      if (!showC) return;
      const a = this.root.localToWorld(this.cableAnchors[i].clone());
      const b = P.plugs[i].userData.back;
      const mid = a.clone().lerp(b, .5); mid.y -= .45;
      const curve = new THREE.CatmullRomCurve3([a, a.clone().lerp(mid, .55).setY(mid.y + .1), mid, b.clone().add(new V(0, -.18, 0)), b]);
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, .013, 6), this.cableMat);
      m.matrixAutoUpdate = false; worldSpace(m, this.root); m.frustumCulled = false;
      this.root.add(m); this.cables[i] = m;
    });
  }

  updateFx(T, c, cam, dt) {
    const camW = cam.getWorldPosition(new V());
    this.boltT -= dt;
    const showB = !!T.bolts;
    const ctr = this.head.getWorldPosition(new V());
    if (showB && this.boltT <= 0) {
      this.boltT = .045;
      for (const b of this.bolts) {
        const dir = new V(rnd(-1, 1), rnd(-.6, 1), rnd(-.4, 1)).normalize();
        const s0 = ctr.clone().addScaledVector(dir, .2), s1 = ctr.clone().addScaledVector(dir, rnd(.5, .75));
        b.userData.pts.forEach((p, i) => { p.lerpVectors(s0, s1, i / 6); if (i && i < 6) p.add(new V(rnd(-.05, .05), rnd(-.05, .05), rnd(-.05, .05))); });
        b.userData.w = rnd(.008, .016);
      }
    }
    for (const b of this.bolts) {
      b.visible = showB;
      if (!showB) continue;
      worldSpace(b, this.root);
      setStrip(b, b.userData.pts, camW, u => b.userData.w * (1 - u * .6), u => [1, .85 - u * .4, .55 - u * .5, 1]);
    }
    const nz = this.local(this.nozzle);
    this.popT = Math.max(0, (this.popT || 0) - dt);
    const e = this.gone ? 0 : Math.max(clamp(c.engine, 0, 1.2), this.popT > 0 ? 1.6 : 0), fl = .85 + .3 * S(this.time * 37) * S(this.time * 23);
    const jet = this.parts.jetpack === 'on';
    this.flameO.visible = e > .02;
    this.flameI.visible = jet && e > .02;
    const fo = this.flameOut();
    this.flameO.position.copy(nz).add(fo).add(new V(0, -.26 * e, 0));
    this.flameO.scale.set((jet ? .34 : .32) * e * fl + .02, (jet ? .8 : .5) * e * fl + .02, 1);
    this.flameI.position.copy(nz).add(fo).add(new V(0, -.16 * e, 0));
    this.flameI.scale.set(.16 * e * fl, .42 * e * fl, 1);
    this.trailT -= dt;
    if (T.trail && !this.gone && this.trailT <= 0) { this.trailT = .045; this.smokeBurst(this.smokeAt(), 1, Math.random() < .5, .1, .15, .8, 1.8); }
    this.stars.visible = !!T.stars;
    if (this.stars.visible) this.stars.children.forEach((s, i) => { const a = this.time * 3.2 + i * PI * 2 / 3; s.position.set(Math.cos(a) * .24, .06 + .02 * S(a * 2), S(a) * .24); s.quaternion.copy(cam.quaternion); });
    const topL = this.headLocal();
    for (const z of this.zzz) {
      z.visible = !!T.zzz;
      if (!z.visible) continue;
      const u = (this.time * .4 + z.userData.ph) % 1;
      z.position.set(topL.x + .15 + u * .25 + .04 * S(u * 9), topL.y + u * .45, topL.z);
      z.scale.setScalar(.06 + u * .1); z.material.opacity = u < .15 ? u / .15 : 1 - (u - .15) / .85;
    }
    for (const s of this.smoke) {
      if (s.userData.life < 0) continue;
      s.userData.life += dt;
      const u = s.userData.life / s.userData.d;
      if (u >= 1) { s.userData.life = -1; s.visible = false; continue; }
      s.userData.v.multiplyScalar(Math.exp(-dt * 2.2)); s.userData.v.y += dt * .25;
      s.position.addScaledVector(s.userData.v, dt);
      s.scale.setScalar((.14 + u * .45) * s.userData.sz); s.material.opacity = Math.min(1, u * 8) * (1 - u) * .9;
    }
    if (this.starT >= 0) {
      this.starT += dt;
      const u = this.starT / .55;
      if (u >= 1) { this.starT = -1; this.star.visible = false; }
      else { this.star.scale.setScalar(.6 * S(u * PI) + .02); this.star.material.rotation = u * 2; }
    }
    const wp = this.root.worldToLocal(this.mover.getWorldPosition(new V()));
    const hgt = Math.max(0, wp.y + .4);
    this.shadow.visible = !this.gone && !this.noShadow;
    this.shadow.position.set(wp.x, .002, wp.z);
    const sc = .7 / (1 + hgt * 1.2);
    this.shadow.scale.set(sc, sc, 1);
    this.shadow.material.opacity = 1 / (1 + hgt * 2);
  }
}
