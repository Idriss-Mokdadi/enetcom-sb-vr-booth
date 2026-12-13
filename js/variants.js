import * as THREE from 'three';
import { ease, seg, lerp, clamp } from './util.js';
import { glowTexture, canvasTexture } from './textures.js';
import { registerGlow } from './themes.js';
import { S } from './logo.js';
import { pxDir, dirPx, buildingBox, buildingLoops, buildingRest, boxAspect, edgeHandles, makeWarper, normalizeFit, defaultFit } from './fitmath.js';

const TAU = Math.PI * 2;
const ID_Q = new THREE.Quaternion();
const qa = new THREE.Quaternion();
const eu = new THREE.Euler();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const deg = THREE.MathUtils.degToRad;

const order = (h) => clamp((h.userData.flat.x + 1.7) / 3.4);

function bounce(t) {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}

function riseSub(logo, t, t0) {
  logo.subtitle.forEach((h, i) => {
    const s = seg(t, t0 + i * 0.03, t0 + i * 0.03 + 0.6);
    const e = ease.outCubic(s);
    h.position.y = h.userData.flat.y - (1 - e) * 0.12;
    h.scale.setScalar(Math.max(0.0001, e));
    h.visible = s > 0;
  });
}

function latLon(lat, lon, r, target) {
  const la = deg(lat);
  const lo = deg(lon);
  return target.set(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
}

export async function makeEarth() {
  const data = await fetch('assets/earth-dots.json').then((r) => r.json());
  const R = 1.05;
  const outer = new THREE.Group();
  const inner = new THREE.Group();
  outer.add(inner);

  const n = data.dots.length / 3;
  const pos = new Float32Array(n * 3);
  const tn = new Float32Array(n);
  const lat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    latLon(data.dots[i * 3], data.dots[i * 3 + 1], R * 1.004, va);
    pos.set([va.x, va.y, va.z], i * 3);
    tn[i] = data.dots[i * 3 + 2];
    lat[i] = data.dots[i * 3];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aTn', new THREE.BufferAttribute(tn, 1));
  geo.setAttribute('aLat', new THREE.BufferAttribute(lat, 1));
  const dots = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uAppear: { value: 0 }, uOpacity: { value: 1 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aTn; attribute float aLat;
        uniform float uAppear, uTime; varying float vA; varying float vTn;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * normalize(position));
          float face = dot(n, normalize(-mv.xyz));
          float sweep = smoothstep(0.0, 0.08, uAppear - (1.0 - (aLat + 90.0) / 180.0));
          vA = sweep * smoothstep(-0.05, 0.25, face);
          vTn = aTn;
          gl_Position = projectionMatrix * mv;
          float pulse = aTn * (0.6 + 0.4 * sin(uTime * 4.0));
          gl_PointSize = clamp((10.0 + aTn * 6.0 + pulse * 4.0) / -mv.z, 1.0, 6.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying float vA; varying float vTn;
        void main(){
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, r) * vA * uOpacity;
          vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.45, 0.05), vTn);
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );

  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(R, 64, 40),
    new THREE.MeshStandardMaterial({ color: 0x061a36, roughness: 0.62, metalness: 0.25 })
  );

  const atmoMat = registerGlow(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        varying float vF;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          vF = 1.0 - abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying float vF;
        void main(){
          float a = pow(vF, 3.2) * uOpacity;
          gl_FragColor = vec4(vec3(0.25, 0.6, 1.0), a);
        }
      `,
    })
  );
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.08, 64, 40), atmoMat);

  const sfax = latLon(data.sfax[0], data.sfax[1], R, new THREE.Vector3());
  const pin = new THREE.Group();
  pin.position.copy(sfax);
  pin.lookAt(sfax.clone().multiplyScalar(2));
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.012, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    registerGlow(new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }))
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.036, 48),
    registerGlow(new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
  );
  const flare = new THREE.Sprite(registerGlow(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false })));
  flare.scale.setScalar(0.3);
  pin.add(beam, ring, flare);

  inner.add(ocean, dots, pin);
  outer.add(atmo);
  outer.visible = false;
  return { outer, inner, dots, ocean, atmo, pin, beam, ring, flare, R, lat: deg(data.sfax[0]), lon: deg(data.sfax[1]) };
}

function makeOutlines(logo) {
  const pos = [];
  const side = [];
  const tAttr = [];
  const start = [];
  const dur = [];
  const edge = [];
  const group = [];
  const index = [];
  let base = 0;
  for (const h of logo.pieces) {
    const d = h.userData;
    const z = (d.depth / 2 + 1.2) * S + 0.004;
    const st = 2.7 + order(h) * 1.5 + (d.kind === 'subtitle' ? 0.35 : 0);
    const du = d.kind === 'building' ? 1.3 : 0.85;
    const loops = d.shapes.flatMap((sh) => [sh.getPoints(14), ...sh.holes.map((hl) => hl.getPoints(14))]);
    loops.forEach((pts, li) => {
      const P = pts.map((p) => new THREE.Vector2(d.flat.x + (p.x - d.px) * S, d.flat.y - (p.y - d.py) * S));
      if (P[0].distanceTo(P[P.length - 1]) > 1e-6) P.push(P[0].clone());
      let total = 0;
      const acc = [0];
      for (let i = 1; i < P.length; i++) acc.push((total += P[i].distanceTo(P[i - 1])));
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)];
        const b = P[Math.min(P.length - 1, i + 1)];
        const tx = b.x - a.x;
        const ty = b.y - a.y;
        const l = Math.hypot(tx, ty) || 1;
        for (const e of [-1, 1]) {
          pos.push(P[i].x, P[i].y, z);
          side.push(-ty / l, tx / l, 0);
          tAttr.push(total ? acc[i] / total : 0);
          start.push(st + li * 0.06);
          dur.push(du);
          edge.push(e);
          group.push(d.kind === 'building' ? 0 : d.kind === 'title' ? 1 : 2);
        }
      }
      for (let i = 0; i < P.length - 1; i++) {
        const k = base + i * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
      base += P.length * 2;
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 3));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(tAttr, 1));
  geo.setAttribute('aStart', new THREE.Float32BufferAttribute(start, 1));
  geo.setAttribute('aDur', new THREE.Float32BufferAttribute(dur, 1));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setAttribute('aGroup', new THREE.Float32BufferAttribute(group, 1));
  geo.setAttribute('aWarp', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 === 2 ? [] : [pos[i]])), 2));
  geo.setIndex(index);
  const mat = registerGlow(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uT: { value: 0 }, uFade: { value: 1 }, uWidth: { value: 0.0042 }, uOff: { value: 0 }, uOff2: { value: 0 },
        uWrap: { value: 0 }, uR: { value: 7 }, uYS: { value: 7 }, uWM: { value: 3 }, uSpin: { value: 0 },
        uCenter: { value: new THREE.Vector3(0, 1.68, 4.2) }, uMask: { value: new THREE.Vector3(1, 1, 1) },
        ...WARP_U,
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSide; attribute float aT; attribute float aStart; attribute float aDur; attribute float aEdge; attribute float aGroup;
        uniform float uT, uWidth, uOff, uOff2, uWrap, uR, uYS, uWM, uSpin; uniform vec3 uCenter, uMask;
        varying float vT; varying float vP; varying float vEdge; varying float vMask;
        attribute vec2 aWarp; uniform float uWarp;
        vec3 wrapP(vec3 p){
          float a = p.x / 1.72 * 2.9 + uSpin;
          return vec3(uCenter.x + sin(a) * uR, uCenter.y + p.y * uYS, uCenter.z - cos(a) * uR);
        }
        void main(){
          vT = aT; vEdge = aEdge;
          vMask = aGroup < 0.5 ? uMask.x : (aGroup < 1.5 ? uMask.y : uMask.z);
          vP = clamp((uT - uOff - (aGroup < 0.5 ? 0.0 : uOff2) - aStart) / aDur, 0.0, 1.0);
          vec3 wp = position;
          if (uWarp > 0.0001 && aGroup < 0.5) wp.xy = mix(position.xy, aWarp, uWarp);
          vec3 fp = wp + aSide * aEdge * uWidth;
          vec3 p = fp;
          if (uWrap > 0.0001) p = mix(fp, wrapP(position + aSide * aEdge * uWidth * uWM), uWrap);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFade; varying float vT; varying float vP; varying float vEdge; varying float vMask;
        void main(){
          if (vT > vP || vP <= 0.0 || vMask < 0.5) discard;
          float core = 1.0 - abs(vEdge);
          float head = exp(-pow((vP - vT) * 24.0, 2.0)) * step(vP, 0.999);
          vec3 col = mix(vec3(0.45, 0.75, 1.0), vec3(1.0, 0.85, 0.6), head);
          col = mix(col, vec3(1.0, 0.5, 0.1), head * 0.6);
          float a = (0.55 + 0.45 * core + head) * uFade;
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
        }
      `,
    })
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 7;
  return mesh;
}

function windowsOf(logo) {
  const out = [];
  for (const h of logo.building) {
    const d = h.userData;
    for (const sh of d.shapes) {
      for (const hl of sh.holes) {
        const pts = hl.getPoints(4);
        const xs = pts.map((p) => (p.x - d.px) * S);
        const ys = pts.map((p) => -(p.y - d.py) * S);
        out.push({ h, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
      }
    }
  }
  return out;
}

function makeShafts(logo) {
  const wins = windowsOf(logo);
  const mat = registerGlow(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vU; void main(){ vU = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying vec3 vU;
        void main(){
          float along = clamp(vU.z, 0.0, 1.0);
          float a = pow(1.0 - along, 1.6) * 0.22 * uOpacity;
          gl_FragColor = vec4(vec3(0.55, 0.78, 1.0), a);
        }
      `,
    })
  );
  const meshes = [];
  for (const w of wins) {
    const d = w.h.userData;
    const zb = -(d.depth / 2 + 1.6) * S;
    const zf = (d.depth / 2 + 1.6) * S;
    const g = new THREE.BufferGeometry();
    const W = w.x1 - w.x0;
    const H = w.y1 - w.y0;
    const drop = (zf - zb) * 0.35;
    const v = [
      [w.x0, w.y0, zb, 0], [w.x1, w.y0, zb, 0], [w.x1, w.y1, zb, 0], [w.x0, w.y1, zb, 0],
      [w.x0 - W * 0.4, w.y0 - drop, zf, 1], [w.x1 + W * 0.4, w.y0 - drop, zf, 1], [w.x1 + W * 0.4, w.y1 - drop + H * 0.3, zf, 1], [w.x0 - W * 0.4, w.y1 - drop + H * 0.3, zf, 1],
    ];
    const pos = [];
    const uvz = [];
    const quads = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    for (const qd of quads) {
      for (const i of [qd[0], qd[1], qd[2], qd[0], qd[2], qd[3]]) {
        pos.push(v[i][0], v[i][1], v[i][2]);
        uvz.push(v[i][3]);
      }
    }
    const arr = new Float32Array(pos.length);
    for (let i = 0; i < pos.length / 3; i++) {
      arr[i * 3] = pos[i * 3];
      arr[i * 3 + 1] = pos[i * 3 + 1];
      arr[i * 3 + 2] = uvz[i];
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, mat);
    m.onBeforeRender = () => {};
    w.h.add(m);
    meshes.push(m);
  }
  const fix = `varying vec3 vU; attribute float aZ; void main(){ vU = vec3(position.xy, aZ); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  mat.vertexShader = fix;
  for (const m of meshes) {
    const n = m.geometry.attributes.position.count;
    const z = new Float32Array(n);
    const p = m.geometry.attributes.position.array;
    const zs = p.filter((_, i) => i % 3 === 2);
    const zmin = Math.min(...zs);
    const zmax = Math.max(...zs);
    for (let i = 0; i < n; i++) z[i] = (p[i * 3 + 2] - zmin) / (zmax - zmin);
    m.geometry.setAttribute('aZ', new THREE.BufferAttribute(z, 1));
    m.visible = false;
  }
  return { meshes, mat, wins };
}

export async function createVariantExtras(logo) {
  const outlines = makeOutlines(logo);
  logo.spin.add(outlines);
  const shafts = makeShafts(logo);
  return { outlines, shafts, dive: null, pano: makePano() };
}

export const PANO_LEN = 22;
export const FX = { pix: 1 };
const FACADE = { az: 13.27, el: -3.43, h: 20.5, u: 2199 / 4096, v: 1 - 1063 / 2048 };
const PW = 4096;
const PH = 2048;
const SIGN = { x: 2256, y: 1067 };
const SIGN_FRAME = [2205, 972, 2307, 1161];
const FACADE_BOTTOM = 1180;
const PANEL = [[2204.4, 974], [2296, 981], [2307.6, 1150], [2213, 1161]];
const PANEL_H = (() => {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = PANEL;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return new THREE.Matrix3().set(x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1);
})();
const PANEL_INV = PANEL_H.clone().invert();
const PANEL_C = { x: 2255.3, y: 1066.5 };
export function panelPoint(s, t, dist, target = new THREE.Vector3()) {
  const v = new THREE.Vector3(s, t, 1).applyMatrix3(PANEL_H);
  return pxDir(v.x / v.z, v.y / v.z, target).multiplyScalar(dist).add(EYE);
}

function drawPanelArt(c) {
  const W = c.width;
  const H = c.height;
  const x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  const k = (W * 0.9) / 1024;
  const top = H * 0.555 - 0.82 * 420 * k;
  x.save();
  x.filter = 'blur(7px)';
  x.fillStyle = 'rgba(206,213,224,0.94)';
  x.fillRect(W * 0.07, top + 10 * k, W * 0.86, 420 * k * 0.98);
  x.restore();
  x.save();
  x.translate(W * 0.05, top);
  x.scale(k, k);
  const squares = [];
  for (let i = 0; i < 13; i++) {
    for (let r = 0; r < 4; r++) {
      if ((i * 7 + r * 5) % 9 === 0 || (r === 3 && i > 7) || (r === 0 && i < 2)) continue;
      squares.push({ x: 200 + i * 33 + r * 12, y: 228 - i * 11.5 - r * 30, s: 30 - i * 1.7 - r * 1.5 });
    }
  }
  x.lineJoin = 'round';
  x.beginPath();
  x.moveTo(470, 78);
  x.bezierCurveTo(700, 10, 1010, 40, 1000, 250);
  x.quadraticCurveTo(995, 300, 965, 345);
  x.quadraticCurveTo(990, 260, 960, 175);
  x.bezierCurveTo(910, 70, 700, 50, 470, 78);
  x.closePath();
  x.lineWidth = 12;
  x.strokeStyle = '#ffffff';
  x.stroke();
  x.fillStyle = '#f26a10';
  x.fill();
  for (const q of squares) {
    x.fillStyle = '#ffffff';
    x.fillRect(q.x - 4, q.y - 4, q.s + 8, q.s + 8);
    x.fillStyle = '#f26a10';
    x.fillRect(q.x, q.y, q.s, q.s);
  }
  x.font = '800 168px Montserrat, sans-serif';
  const sc = 900 / x.measureText("ENET'COM").width;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.translate(W * 0.05, top);
  x.scale(k, k);
  x.transform(sc, 0, -0.24 * sc, 1, 70, 0);
  x.font = '800 168px Montserrat, sans-serif';
  x.lineWidth = 14 / sc;
  x.strokeStyle = '#ffffff';
  x.strokeText("ENET'COM", 0, 380);
  x.fillStyle = '#0d2a55';
  x.fillText("ENET'COM", 0, 380);
  x.restore();
}

const LOGO_AT = new THREE.Vector3(0, 1.72, -4.2);
const AZ0 = deg(FACADE.az);
const BLD = { x0: 2080, x1: 2335, y0: 948, y1: 1170, top: 920, bottom: 1185 };
let FIT = defaultFit();
try {
  const r = await fetch('assets/dive/fit.json', { cache: 'no-store' });
  if (r.ok) FIT = normalizeFit(await r.json());
} catch (e) {}
export function getFit() {
  return FIT;
}
export function setFit(f, extras) {
  FIT = normalizeFit(f);
  if (extras && extras.pano) extras.pano.bfit = null;
}

function holeLoops(logo, F) {
  if (FIT.holeMode === 'logo' && F) {
    return F.loops.map((loop) => loop.map(([nx, ny]) => dirPx(va.set(...F.warp(nx, ny), -F.Dz).sub(EYE))));
  }
  const h = FIT.hole;
  const loop = [];
  for (let i = 0; i < h.length; i += 2) loop.push([h[i], h[i + 1]]);
  return [loop];
}

function applyHole(P, logo, F) {
  const loops = holeLoops(logo, F);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const l of loops) for (const [x, y] of l) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const top = y0;
  const bottom = y1;
  x0 = Math.floor(x0 - 20); y0 = Math.floor(y0 - 20); x1 = Math.ceil(x1 + 20); y1 = Math.ceil(y1 + 20);
  const tex = canvasTexture(x1 - x0, y1 - y0, (g) => {
    g.filter = 'blur(1px)';
    g.fillStyle = '#fff';
    g.beginPath();
    for (const l of loops) l.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x - x0, y - y0));
    g.closePath();
    g.fill('evenodd');
  });
  const u = P.mat.uniforms;
  if (u.bldT.value) u.bldT.value.dispose();
  u.bldT.value = tex;
  u.uBldR.value.set(x0 / PW, 1 - y1 / PH, x1 / PW, 1 - y0 / PH);
  u.uBld.value.set(x0 / PW, 1 - (bottom + 5) / PH, x1 / PW, 1 - (top - 5) / PH);
}

const PANO_CREDIT = 'Google Earth  ·  Imagery: Airbus, Maxar Technologies, Landsat / Copernicus, Data SIO, NOAA, U.S. Navy, NGA, GEBCO, IBCAO, U.S. Geological Survey, PGC/NASA';

const PANO_FRAG = /* glsl */ `
  #define SIGN_U0 0.541016
  #define SIGN_U1 0.560547
  uniform sampler2D map, maskT, bldT, uArt;
  uniform mat3 uPanelH;
  uniform float uArtOn, uArtP, uArtDone;
  uniform float uOpacity, uDim, uPing, uGlow, uTime, uNight, uStars, uWin, uWinOff, uFlow, uSign, uSignP, uScar, uZoom, uStreak, uFrame, uPortal, uFloorV, uSpot, uScan, uHole, uDimK;
  uniform vec2 uC, uWipe, uSC; uniform vec4 uFrameR, uBld, uBldR;
  varying vec2 vUv;
  const float PI = 3.14159265;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 wrapUv(vec2 c, vec2 q){ return vec2(fract(c.x + q.x * 0.5), clamp(c.y + q.y, 0.001, 0.999)); }
  void main(){
    vec2 suv = vUv;
    vec3 c;
    vec2 d = vec2(fract(vUv.x - uSC.x + 0.5) - 0.5, vUv.y - uSC.y) * vec2(2.0, 1.0);
    float rl = length(d);
    if (uZoom > 1.001) {
      suv = wrapUv(uSC, d / uZoom);
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        float k = 1.0 - uStreak * float(i) / 7.0 * 0.22;
        acc += texture2D(map, wrapUv(uSC, d * k / uZoom)).rgb;
      }
      c = acc / 8.0;
    } else {
      c = texture2D(map, suv).rgb;
    }
    vec3 m = texture2D(maskT, suv).rgb;
    float sky = m.r;
    float lum = dot(c, vec3(0.3, 0.55, 0.15));

    float az = (suv.x - 0.5) * 2.0 * PI;
    float wipe = 0.0;
    float wipeEdge = 0.0;
    if (uWipe.y >= 0.0) {
      float dd = mod(az - uWipe.x, 2.0 * PI);
      wipe = uWipe.y > 2.0 * PI + 0.5 ? 1.0 : smoothstep(0.0, 0.5, uWipe.y - dd) * mix(smoothstep(0.0, 0.3, dd), 1.0, smoothstep(2.0 * PI - 0.4, 2.0 * PI + 0.5, uWipe.y));
      wipeEdge = uWipe.y > 2.0 * PI + 0.5 ? 0.0 : exp(-pow((uWipe.y - dd - 0.12) / 0.1, 2.0));
    }
    float night = max(uNight, wipe);
    float sunset = sin(clamp(night, 0.0, 1.0) * PI) * (1.0 - wipe);
    vec3 col = mix(c, c * vec3(1.25, 0.72, 0.52) + vec3(0.06, 0.01, 0.0), sunset * 0.55);
    vec3 skyN = mix(vec3(0.03, 0.075, 0.19), vec3(0.004, 0.014, 0.045), smoothstep(0.5, 0.8, suv.y));
    vec3 grdN = vec3(0.008, 0.02, 0.05) + vec3(0.09, 0.17, 0.36) * pow(lum, 1.6) * 0.42;
    vec3 nc = mix(grdN, skyN, sky);
    vec2 g = suv * vec2(620.0, 310.0);
    vec2 id = floor(g);
    float h = hash(id);
    vec2 f = fract(g) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.6;
    float st = step(0.982, h) * smoothstep(0.2, 0.0, length(f)) * (0.55 + 0.45 * sin(uTime * 2.5 + h * 60.0));
    nc += vec3(0.8, 0.88, 1.0) * st * sky * smoothstep(0.5, 0.58, suv.y) * 1.6 * max(uStars, wipe);
    col = mix(col, nc, night);

    col += vec3(1.0, 0.5, 0.15) * wipeEdge * 0.35;
    vec3 navy = vec3(0.012, 0.035, 0.09) + vec3(0.10, 0.24, 0.52) * pow(lum, 1.3) * uDimK;
    vec2 bq = (suv - uBldR.xy) / (uBldR.zw - uBldR.xy);
    float bld = bq.x > 0.0 && bq.x < 1.0 && bq.y > 0.0 && bq.y < 1.0 ? texture2D(bldT, bq).r : 0.0;
    col = mix(col, navy, uDim * (1.0 - uSpot * bld));
    if (uScan > 0.0 && uScan < 1.2) {
      float vs = mix(uBld.y, uBld.w, uScan);
      float band = exp(-pow((suv.y - vs) / 0.0035, 2.0)) * 1.6 + step(suv.y, vs) * 0.16 * (1.0 - smoothstep(0.9, 1.2, uScan));
      col += vec3(1.0, 0.5, 0.12) * band * bld * (1.0 - smoothstep(1.0, 1.2, uScan));
    }
    if (uHole > 0.0) {
      vec3 hc = navy * 0.75;
      float ln = pow(0.5 + 0.5 * sin(suv.y * 1400.0 - uTime * 6.0), 10.0);
      float lv = pow(0.5 + 0.5 * sin(suv.x * 2600.0), 16.0);
      hc += vec3(1.0, 0.45, 0.1) * (ln * 0.22 + lv * 0.08);
      col = mix(col, hc, uHole * bld);
      float rim = clamp(fwidth(bld) * 55.0, 0.0, 1.0);
      col += vec3(1.0, 0.5, 0.12) * rim * uHole * 1.3;
    }

    if (uWin > 0.0) {
      vec2 wid = floor(suv * vec2(330.0, 120.0));
      float wh = hash(wid);
      float on = smoothstep(wh, wh + 0.06, uWin * 1.08);
      on *= 0.75 + 0.25 * step(0.35, fract(sin(uTime * 31.0 + wh * 91.0) * 7.0)) * (1.0 - smoothstep(wh + 0.06, wh + 0.2, uWin * 1.08)) + 0.25 * smoothstep(wh + 0.06, wh + 0.2, uWin * 1.08);
      on *= 1.0 - smoothstep(wh, wh + 0.12, uWinOff * 1.12);
      vec3 warm = mix(vec3(1.0, 0.5, 0.12), vec3(1.0, 0.8, 0.45), hash(wid + 1.7));
      col += warm * m.g * on * (1.5 + 0.2 * sin(uTime * 6.0 + wh * 30.0));
      col += vec3(1.0, 0.45, 0.1) * 0.05 * on * smoothstep(0.03, 0.0, abs(suv.y - (uFloorV + 0.06))) * smoothstep(0.06, 0.0, abs(fract(suv.x - uC.x + 0.5) - 0.5));
    }

    if (uFlow >= 0.0) {
      float lat = (suv.y - 0.5) * PI;
      float hv = mix(uFloorV, 0.0, clamp(uFlow, 0.0, 1.0));
      float fade = 1.0 - smoothstep(1.0, 1.6, uFlow);
      float wu = 0.0011 / max(cos(lat), 0.04);
      float acc = 0.0;
      for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float off = (fi - 4.0) * 0.017 + (hash(vec2(fi, 2.0)) - 0.5) * 0.008;
        float dx = abs(fract(suv.x - (uC.x + off) + 0.5) - 0.5);
        float line = exp(-pow(dx / wu, 2.0));
        float lag = hash(vec2(fi, 5.0)) * 0.05;
        float hvi = mix(uFloorV, 0.0, clamp(uFlow - lag, 0.0, 1.0));
        float trail = step(hvi, suv.y) * step(suv.y, uFloorV) * (exp(-(suv.y - hvi) * 55.0) * 1.5 + 0.07);
        acc += line * trail;
      }
      col += vec3(1.0, 0.55, 0.16) * acc * fade * 1.4;
      float pool = exp(-pow(suv.y / 0.045, 2.0)) * smoothstep(0.85, 1.0, uFlow) * fade;
      col += vec3(1.0, 0.6, 0.2) * pool * 0.9;
    }

    if (uSign > 0.0 || uScar > 0.0) {
      float art = m.b * clamp((uSignP - (suv.x - SIGN_U0) / (SIGN_U1 - SIGN_U0)) / 0.08 + 0.5, 0.0, 1.0);
      float done = step(1.0, uSignP);
      float sd = length(vec2(fract(suv.x - uSC.x + 0.5) - 0.5, suv.y - uSC.y) * vec2(2.0, 1.0));
      float pulse = 1.0 + 0.18 * sin(uTime * 6.0);
      col = mix(col, vec3(0.98, 0.42, 0.06) * pulse, clamp(art * 1.6, 0.0, 1.0) * uSign * (1.0 - uScar));
      col += vec3(1.0, 0.45, 0.1) * (exp(-sd * sd * 40000.0) * 0.35 + exp(-sd * sd * 4000.0) * 0.15) * uSign * done * (1.0 - uScar);
      col = mix(col, col * 0.2 + vec3(0.5, 0.12, 0.02) * (0.4 + 0.3 * sin(uTime * 13.0 + suv.x * 900.0)), art * uScar);
    }

    if (uArtOn > 0.0 || uPortal > 0.0 || uFrame > 0.0) {
      vec3 hp = uPanelH * vec3(suv.x * 4096.0, (1.0 - suv.y) * 2048.0, 1.0);
      vec2 pq = hp.xy / hp.z;
      float ex = min(pq.x, 1.0 - pq.x) * 0.52;
      float ey = min(pq.y, 1.0 - pq.y);
      float pe = min(ex, ey);
      float inP = smoothstep(-0.002, 0.004, pe);
      if (uArtOn > 0.0 && inP > 0.0) {
        vec4 A = texture2D(uArt, vec2(clamp(pq.x, 0.0, 1.0), 1.0 - clamp(pq.y, 0.0, 1.0)));
        float rv = clamp((uArtP - pq.x) / 0.025 + 0.5, 0.0, 1.0);
        float glow = uArtDone * (0.75 + 0.25 * sin(uTime * 5.0));
        vec3 ac = A.rgb + vec3(1.0, 0.45, 0.1) * glow * 0.35 * smoothstep(0.3, 0.9, A.a);
        col = mix(col, ac, A.a * rv * uArtOn * inP);
        float band = smoothstep(0.38, 0.44, pq.y) * smoothstep(0.62, 0.57, pq.y);
        col += vec3(1.0, 0.55, 0.15) * exp(-pow((pq.x - uArtP) / 0.012, 2.0)) * band * uArtOn * (1.0 - step(1.0, uArtP)) * 0.9;
      }
      if (uPortal > 0.0 || uFrame > 0.0) {
        float pr = length((pq - 0.5) * vec2(0.52, 1.0));
        float rad = uPortal * 0.62;
        float open = smoothstep(rad, rad - 0.03, pr) * inP;
        float ps = step(0.985, hash(floor(vUv * vec2(1400.0, 700.0))));
        vec3 deep = mix(vec3(0.012, 0.035, 0.1), vec3(0.004, 0.012, 0.04), smoothstep(0.0, 0.5, pr));
        deep += vec3(0.85, 0.9, 1.0) * ps * 0.9;
        deep += vec3(1.0, 0.48, 0.12) * exp(-max(pe, 0.0) / 0.035) * 0.45;
        col = mix(col, deep, open);
        col += vec3(1.0, 0.52, 0.14) * exp(-pow((pr - rad) / 0.012, 2.0)) * inP * step(0.001, uPortal) * (1.0 - smoothstep(0.9, 1.0, uPortal));
        col += vec3(1.0, 0.52, 0.14) * (exp(-pow(pe / 0.006, 2.0)) * 1.8 + exp(-abs(pe) / 0.02) * 0.35) * uFrame;
      }
    }

    if (false) {
      vec2 cen = (uFrameR.xy + uFrameR.zw) * 0.5;
      vec2 hs = (uFrameR.zw - uFrameR.xy) * 0.5 * vec2(2.0, 1.0);
      vec2 q = abs(vec2((fract(suv.x - cen.x + 0.5) - 0.5) * 2.0, suv.y - cen.y)) - hs;
      float sdb = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      float edge = exp(-pow(sdb / 0.0016, 2.0));
      float halo = exp(-abs(sdb) / 0.007);
      float inside = smoothstep(0.002, -0.004, sdb);
      vec3 deep = vec3(0.004, 0.012, 0.035) + vec3(0.7, 0.8, 1.0) * st * 1.4;
      col = mix(col, deep, inside * uPortal);
      col += vec3(1.0, 0.52, 0.14) * (edge * 2.0 + halo * 0.5) * uFrame;
    }

    if (uStreak > 0.0) {
      col *= 1.0 - uStreak * smoothstep(0.04, 0.45, rl) * 0.9;
      float ang = atan(d.y, d.x);
      float ln = step(0.93, hash(vec2(floor(ang * 70.0), 1.0)));
      float dash = smoothstep(0.55, 1.0, fract(rl * 5.0 - uTime * 4.0 + hash(vec2(floor(ang * 70.0), 4.0))));
      col += vec3(1.0, 0.85, 0.7) * ln * dash * smoothstep(0.03, 0.25, rl) * uStreak * 0.9;
    }

    vec2 q = vec2((fract(suv.x - uC.x + 0.5) - 0.5) * 2.0, (suv.y - uC.y));
    float dc = length(q);
    float ring = exp(-pow((dc - uPing) * 70.0, 2.0)) * step(0.0, uPing);
    col += vec3(1.0, 0.48, 0.1) * ring * (1.0 - uPing * 4.0) * 1.4;
    col += vec3(1.0, 0.55, 0.15) * exp(-dc * dc * 900.0) * uGlow;
    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
  }
`;

function resetPano(P) {
  const u = P.mat.uniforms;
  u.uDim.value = 0;
  u.uDimK.value = 0.9;
  u.uPing.value = -1;
  u.uGlow.value = 0;
  u.uNight.value = 0;
  u.uStars.value = 0;
  u.uWin.value = 0;
  u.uWinOff.value = 0;
  u.uFlow.value = -1;
  u.uWipe.value.set(0, -1);
  u.uSign.value = 0;
  u.uSignP.value = 9;
  u.uScar.value = 0;
  u.uZoom.value = 1;
  u.uStreak.value = 0;
  u.uFrame.value = 0;
  u.uPortal.value = 0;
  u.uSpot.value = 0;
  u.uScan.value = 0;
  u.uHole.value = 0;
  u.uArtOn.value = 0;
  u.uArtP.value = 0;
  u.uArtDone.value = 0;
  u.uC.value.set(FACADE.u, FACADE.v);
}

function syncPano(P, t, L) {
  const v = P.video;
  if (t < L) {
    const drift = t - v.currentTime;
    if (v.readyState >= 2 && (Math.abs(drift) > 1.2 || (v.paused && Math.abs(drift) > 0.1))) v.currentTime = t;
    else v.playbackRate = clamp(1 + drift * 0.8, 0.75, 1.5);
    if (v.paused) v.play().catch(() => {});
  } else {
    v.playbackRate = 1;
    if (!v.paused) v.pause();
    if (v.readyState >= 2 && v.duration && v.currentTime < v.duration - 0.08) v.currentTime = v.duration - 0.04;
  }
}

async function loadWindowPoints(P) {
  const img = await fetch('assets/dive/endmask.png').then((r) => r.blob()).then((b) => createImageBitmap(b));
  const y0 = 840;
  const h = 360;
  const cv = document.createElement('canvas');
  cv.width = img.width;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, -y0);
  const data = g.getImageData(0, 0, img.width, h).data;
  const pts = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < img.width; x += 2) if (data[(y * img.width + x) * 4 + 1] > 150) pts.push(x, y + y0);
  P.winPts = pts;
}

function makePano() {
  const video = document.createElement('video');
  video.src = 'assets/dive/flight360.mp4';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  const tex = new THREE.VideoTexture(video);
  tex.colorSpace = THREE.SRGBColorSpace;
  const maskTex = new THREE.TextureLoader().load('assets/dive/endmask.png');
  maskTex.colorSpace = THREE.NoColorSpace;
  maskTex.generateMipmaps = false;
  maskTex.minFilter = THREE.LinearFilter;
  const geo = new THREE.SphereGeometry(60, 128, 64);
  geo.scale(-1, 1, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      map: { value: tex }, maskT: { value: maskTex }, uOpacity: { value: 1 }, uDim: { value: 0 }, uPing: { value: -1 }, uGlow: { value: 0 },
      uC: { value: new THREE.Vector2(FACADE.u, FACADE.v) }, uTime: { value: 0 },
      uNight: { value: 0 }, uStars: { value: 0 }, uWin: { value: 0 }, uWinOff: { value: 0 }, uFlow: { value: -1 },
      uWipe: { value: new THREE.Vector2(0, -1) }, uSign: { value: 0 }, uSignP: { value: 9 }, uScar: { value: 0 }, uSC: { value: new THREE.Vector2(SIGN.x / PW, 1 - SIGN.y / PH) },
      uZoom: { value: 1 }, uStreak: { value: 0 }, uFrame: { value: 0 }, uPortal: { value: 0 },
      uFrameR: { value: new THREE.Vector4(SIGN_FRAME[0] / PW, 1 - SIGN_FRAME[3] / PH, SIGN_FRAME[2] / PW, 1 - SIGN_FRAME[1] / PH) },
      uFloorV: { value: 1 - FACADE_BOTTOM / PH },
      uSpot: { value: 0 }, uScan: { value: 0 }, uHole: { value: 0 }, uDimK: { value: 0.9 }, bldT: { value: null },
      uArt: { value: null }, uPanelH: { value: PANEL_INV }, uArtOn: { value: 0 }, uArtP: { value: 0 }, uArtDone: { value: 0 },
      uBldR: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBld: { value: new THREE.Vector4(BLD.x0 / PW, 1 - BLD.bottom / PH, BLD.x1 / PW, 1 - BLD.top / PH) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ PANO_FRAG,
  });
  const sphere = new THREE.Mesh(geo, mat);
  sphere.rotation.y = -Math.PI / 2 + AZ0;
  sphere.userData.rot0 = sphere.rotation.y;
  sphere.position.set(0, 1.6, 0);
  sphere.renderOrder = -20;
  sphere.visible = false;
  const credit = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.08),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(2048, 86, (g, w, h) => {
        g.font = '500 30px Montserrat, sans-serif';
        g.fillStyle = 'rgba(235,242,250,0.95)';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(PANO_CREDIT, w / 2, h / 2 + 1);
      }),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  credit.position.set(0, 0.06, -1.15);
  credit.rotation.x = -Math.PI / 2;
  credit.renderOrder = 40;
  credit.visible = false;
  const P = { video, sphere, mat, credit, tex, winPts: null };
  applyHole(P, null, null);
  loadWindowPoints(P).catch(() => {});
  return P;
}

function buildingSampler(logo) {
  const r = logo.root;
  const keep = [r.position.clone(), r.scale.clone(), r.rotation.clone(), logo.spin.rotation.clone()];
  r.position.copy(LOGO_AT);
  r.scale.setScalar(1);
  r.rotation.set(0, 0, 0);
  logo.spin.rotation.set(0, 0, 0);
  const scales = logo.building.map((h) => h.scale.clone());
  for (const h of logo.building) h.scale.set(1, 1, 1);
  r.parent.updateMatrixWorld(true);
  const parentInv = r.parent.matrixWorld.clone().invert();
  const tris = [];
  let total = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const h of logo.building) {
    h.traverse((m) => {
      if (!m.isMesh) return;
      const mw = parentInv.clone().multiply(m.matrixWorld);
      const pos = m.geometry.attributes.position;
      const idx = m.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(mw);
        b.fromBufferAttribute(pos, ib).applyMatrix4(mw);
        c.fromBufferAttribute(pos, ic).applyMatrix4(mw);
        const area = vb.subVectors(b, a).cross(va.subVectors(c, a)).length() * 0.5;
        if (area < 1e-7) continue;
        total += area;
        tris.push(total, a.clone(), b.clone(), c.clone());
      }
    });
  }
  r.position.copy(keep[0]);
  r.scale.copy(keep[1]);
  r.rotation.copy(keep[2]);
  logo.spin.rotation.copy(keep[3]);
  logo.building.forEach((h, i) => h.scale.copy(scales[i]));
  const box = new THREE.Box3();
  for (let i = 0; i < tris.length; i += 4) box.expandByPoint(tris[i + 1]);
  return {
    box,
    sample(target) {
      const x = Math.random() * total;
      let lo = 0;
      let hi = tris.length / 4 - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tris[mid * 4] < x) lo = mid + 1;
        else hi = mid;
      }
      let u = Math.random();
      let v = Math.random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const A = tris[lo * 4 + 1];
      const B = tris[lo * 4 + 2];
      const C = tris[lo * 4 + 3];
      return target.copy(A).addScaledVector(vb.subVectors(B, A), u).addScaledVector(va.subVectors(C, A), v);
    },
  };
}


const GHOST_VERT = /* glsl */ `
  attribute vec3 color;
  attribute vec2 aWarp;
  uniform mat4 uCur, uCurInv, uFitM;
  uniform float uWarp;
  varying vec3 vW, vFit, vN, vCol;
  void main(){
    vec4 w0 = modelMatrix * vec4(position, 1.0);
    vec3 l = (uCurInv * w0).xyz;
    vec2 wl = aWarp;
    vec4 w = uCur * vec4(mix(l.xy, wl, uWarp), l.z, 1.0);
    vW = w.xyz;
    vFit = (uFitM * vec4(wl, l.z, 1.0)).xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vCol = color;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const GHOST_FRAG = /* glsl */ `
  uniform sampler2D map; uniform mat4 uPanoInv; uniform vec3 uEye, uSideCol;
  uniform float uMix, uEdge, uSide, uTime, uFlash, uSweep;
  varying vec3 vW, vFit, vN, vCol;
  const float PI = 3.14159265;
  void main(){
    vec3 d = normalize((uPanoInv * vec4(vFit, 1.0)).xyz);
    float phi = atan(d.z, d.x);
    if (phi < 0.0) phi += 2.0 * PI;
    vec2 uv = vec2(phi / (2.0 * PI), 1.0 - acos(clamp(d.y, -1.0, 1.0)) / PI);
    vec3 photo = texture2D(map, uv).rgb;
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(uEye - vW);
    vec3 base = mix(vCol, uSideCol, uSide);
    float lit = 0.8 + 0.7 * max(dot(N, normalize(vec3(0.35, 0.6, 0.75))), 0.0);
    vec3 logoC = base * lit + vec3(0.02, 0.05, 0.1);
    float fr = pow(1.0 - abs(dot(N, V)), 2.5);
    float m = clamp(uMix * 1.25 - (photo.r + photo.g) * 0.15 + uSide * 0.25, 0.0, 1.0);
    vec3 col = mix(photo, logoC, m);
    vec3 hot = vec3(1.0, 0.5, 0.12);
    col += hot * (fr * 1.1 + uSide * 0.9) * uEdge;
    float sw = exp(-pow((vW.y - uSweep) / 0.06, 2.0));
    col += hot * sw * uEdge * 1.4 * step(0.001, uSweep);
    col = mix(col, vec3(1.0, 0.75, 0.45) * 1.8, uFlash);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function makeGhost(P, logo) {
  const shared = {
    map: { value: P.tex }, uPanoInv: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() },
    uCur: { value: new THREE.Matrix4() }, uCurInv: { value: new THREE.Matrix4() }, uFitM: { value: new THREE.Matrix4() },
    ...WARP_U,
    uMix: { value: 0 }, uEdge: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uSweep: { value: 0 },
  };
  const mk = (side, col) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uSide: { value: side }, uSideCol: { value: new THREE.Color(col) } },
      vertexShader: GHOST_VERT,
      fragmentShader: GHOST_FRAG,
      side: THREE.DoubleSide,
    });
  const mats = [mk(0, 0x0f2c52), mk(1, 0x2a6fb5)];
  const meshes = logo.building.map((h) => h.userData.mesh);
  return { mats, meshes, orig: meshes.map((m) => m.material), u: shared, on: false };
}

function setGhost(G, on) {
  if (!G || G.on === on) return;
  G.meshes.forEach((m, i) => (m.material = on ? G.mats : G.orig[i]));
  G.on = on;
}

function becomeFit(logo, outlines) {
  const box = buildingBox(logo);
  const Dz = 9;
  const loops = buildingLoops(logo, box);
  const asp = boxAspect(box);
  const warp = makeWarper(FIT, edgeHandles(loops, asp), asp);
  const pl = [];
  for (let j = 0; j <= 12; j++) for (let i = 0; i <= 12; i++) pl.push(warp(i / 12, j / 12));
  const xs = pl.map((p) => p[0]);
  const ys = pl.map((p) => p[1]);
  const xL = Math.min(...xs);
  const xR = Math.max(...xs);
  const yB = Math.min(...ys);
  const yT = Math.max(...ys);
  const bw = box.max.x - box.min.x;
  const bh = box.max.y - box.min.y;
  const sx = (xR - xL) / bw;
  const sy = (yT - yB) / bh;
  const bc = box.getCenter(new THREE.Vector3());
  const pos = new THREE.Vector3((xL + xR) / 2 - bc.x * sx, (yT + yB) / 2 - bc.y * sy, -Dz);
  const toLocal = (lx, ly, out, k) => {
    const [X, Y] = warp((lx - box.min.x) / bw, (box.max.y - ly) / bh);
    out[k] = (X - pos.x) / sx;
    out[k + 1] = (Y - pos.y) / sy;
  };
  const mats = buildingRest(logo);
  const v = new THREE.Vector3();
  logo.building.forEach((h, mi) => {
    const geo = h.userData.mesh.geometry;
    const P = geo.attributes.position;
    const out = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(mats[mi]);
      toLocal(v.x, v.y, out, i * 2);
    }
    geo.setAttribute('aWarp', new THREE.BufferAttribute(out, 2));
  });
  if (outlines) {
    const geo = outlines.geometry;
    const P = geo.attributes.position;
    const G = geo.attributes.aGroup;
    const out = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) {
      if (G.getX(i) < 0.5) toLocal(P.getX(i), P.getY(i), out, i * 2);
      else (out[i * 2] = P.getX(i)), (out[i * 2 + 1] = P.getY(i));
    }
    geo.setAttribute('aWarp', new THREE.BufferAttribute(out, 2));
  }
  return { pos, sx, sy, Dz, loops, warp };
}

const WARP_U = { uWarp: { value: 0 } };
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
function spinMatrix(parent, pos, rotY, scl, out) {
  _m1.compose(pos, _q.setFromAxisAngle(_Y, rotY), _s.set(1, 1, 1));
  _m2.makeScale(scl.x, scl.y, scl.z);
  return out.multiplyMatrices(parent.matrixWorld, _m1).multiply(_m2);
}

function makeSparks(P, logo, n = 1800) {
  const S0 = new Float32Array(n * 3);
  const E0 = new Float32Array(n * 3);
  const R0 = new Float32Array(n * 4);
  const smp = buildingSampler(logo);
  const pts = P.winPts && P.winPts.length ? P.winPts : null;
  const near = [];
  if (pts) for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - FACADE.u * PW) < 320) near.push(i);
  const d = new THREE.Vector3();
  const e = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    let x;
    let y;
    if (pts) {
      const j = Math.random() < 0.72 && near.length ? near[(Math.random() * near.length) | 0] : ((Math.random() * (pts.length / 2)) | 0) * 2;
      x = pts[j] + Math.random() * 2;
      y = pts[j + 1] + Math.random() * 2;
    } else {
      x = 2080 + Math.random() * 240;
      y = 950 + Math.random() * 220;
    }
    pxDir(x, y, d);
    const D = 9 + Math.random() * 3;
    S0.set([EYE.x + d.x * D, EYE.y + d.y * D, EYE.z + d.z * D], i * 3);
    smp.sample(e);
    E0.set([e.x, e.y, e.z], i * 3);
    R0.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(E0, 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(S0, 3));
  geo.setAttribute('aR', new THREE.BufferAttribute(R0, 4));
  const mat = registerGlow(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: -1 }, uFade: { value: 1 }, uTime: { value: 0 }, uPix: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 aS; attribute vec4 aR;
        uniform float uT, uTime, uPix; varying float vA; varying float vK;
        void main(){
          float st = aR.x * 1.2;
          float lt = clamp((uT - st) / (1.45 + aR.y * 0.55), 0.0, 1.0);
          float e = lt * lt * (3.0 - 2.0 * lt);
          vec3 side = normalize(cross(position - aS, vec3(0.0, 1.0, 0.0)) + 0.0001);
          vec3 mid = mix(aS, position, 0.45) + vec3(0.0, 1.6 + aR.z * 2.6, 0.0) + side * (aR.w - 0.5) * 5.0;
          vec3 p = mix(mix(aS, mid, e), mix(mid, position, e), e);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.75 + 0.25 * sin(uTime * 14.0 + aR.w * 50.0);
          vK = lt;
          vA = step(st, uT) * tw;
          float sz = mix(85.0, 40.0, smoothstep(0.85, 1.0, lt)) * (0.6 + aR.y * 0.8);
          gl_PointSize = clamp(sz * uPix / -mv.z, 2.0, 30.0 * uPix);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFade; varying float vA; varying float vK;
        void main(){
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, r);
          a = a * a * vA * uFade;
          vec3 col = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.86, 0.6), smoothstep(0.32, 0.5, 0.5 - r) + vK * 0.15);
          gl_FragColor = vec4(col * a, a);
        }
      `,
    })
  );
  const pts3 = new THREE.Points(geo, mat);
  pts3.frustumCulled = false;
  pts3.renderOrder = 8;
  return pts3;
}

function makeShards(P, logo, seg = [96, 48], R = 14) {
  const [W, H] = seg;
  const base = new THREE.SphereGeometry(R, W, H);
  const pos = base.attributes.position;
  const uv = base.attributes.uv;
  for (let iy = 0; iy <= H; iy++) {
    for (let ix = 0; ix <= W; ix++) {
      const i = iy * (W + 1) + ix;
      let u = ix / W;
      let v = iy / H;
      if (iy > 0 && iy < H && ix > 0 && ix < W) {
        u += ((Math.random() - 0.5) * 0.8) / W;
        v += ((Math.random() - 0.5) * 0.8) / H;
      }
      const phi = u * TAU;
      const th = v * Math.PI;
      pos.setXYZ(i, -R * Math.cos(phi) * Math.sin(th), R * Math.cos(th), R * Math.sin(phi) * Math.sin(th));
      uv.setXY(i, u, 1 - v);
    }
  }
  base.scale(-1, 1, 1);
  const g = base.toNonIndexed();
  const p = g.attributes.position;
  const n = p.count;
  const aC = new Float32Array(n * 3);
  const aR = new Float32Array(n * 3);
  const aB = new Float32Array(n * 3);
  const aF = new Float32Array(n);
  const aT = new Float32Array(n * 3);
  const smp = buildingSampler(logo);
  const holder = new THREE.Object3D();
  holder.rotation.y = -Math.PI / 2 + AZ0;
  holder.position.set(0, 1.6, 0);
  holder.updateMatrix();
  const inv = holder.matrix.clone().invert();
  const uvA = g.attributes.uv;
  const fu0 = 2080 / PW;
  const fu1 = 2318 / PW;
  const fv0 = 1 - FACADE_BOTTOM / PH;
  const fv1 = 1 - 947 / PH;
  const t = new THREE.Vector3();
  for (let f = 0; f < n; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3;
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    const cu = (uvA.getX(f) + uvA.getX(f + 1) + uvA.getX(f + 2)) / 3;
    const cv = (uvA.getY(f) + uvA.getY(f + 1) + uvA.getY(f + 2)) / 3;
    const isF = cu > fu0 && cu < fu1 && cv > fv0 && cv < fv1 ? 1 : 0;
    const r = [Math.random(), Math.random(), Math.random()];
    smp.sample(t).applyMatrix4(inv);
    for (let k = 0; k < 3; k++) {
      const i = f + k;
      aC.set([cx, cy, cz], i * 3);
      aR.set(r, i * 3);
      aB.set([k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0], i * 3);
      aF[i] = isF;
      aT.set([t.x, t.y, t.z], i * 3);
    }
  }
  g.setAttribute('aC', new THREE.BufferAttribute(aC, 3));
  g.setAttribute('aR', new THREE.BufferAttribute(aR, 3));
  g.setAttribute('aB', new THREE.BufferAttribute(aB, 3));
  g.setAttribute('aF', new THREE.BufferAttribute(aF, 1));
  g.setAttribute('aTgt', new THREE.BufferAttribute(aT, 3));
  const fd = pxDir(FACADE.u * PW, (1 - FACADE.v) * PH, new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - AZ0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { map: { value: P.tex }, uT: { value: 0 }, uFDir: { value: fd }, uTime: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aC, aR, aB, aTgt; attribute float aF;
      uniform float uT, uTime; uniform vec3 uFDir;
      varying vec2 vUv; varying vec3 vB; varying float vCrack, vStar, vF, vA, vK;
      mat3 rotA(vec3 a, float g){ float s = sin(g), c = cos(g), o = 1.0 - c;
        return mat3(o*a.x*a.x + c, o*a.x*a.y + a.z*s, o*a.z*a.x - a.y*s,
                    o*a.x*a.y - a.z*s, o*a.y*a.y + c, o*a.y*a.z + a.x*s,
                    o*a.z*a.x + a.y*s, o*a.y*a.z - a.x*s, o*a.z*a.z + c); }
      void main(){
        vUv = uv; vB = aB;
        vec3 dir = normalize(aC);
        float ang = acos(clamp(dot(dir, uFDir), -1.0, 1.0));
        float delay = ang / 3.14159 * 1.6;
        vCrack = uT - (0.25 + delay * 0.8);
        vec3 axis = normalize(aR - 0.5 + vec3(0.001));
        vec3 local = position - aC;
        vec3 p;
        if (aF > 0.5) {
          float lt = clamp((uT - 1.25 - aR.x * 0.55) / 1.8, 0.0, 1.0);
          float e = lt * lt * (3.0 - 2.0 * lt);
          vec3 mid = mix(aC, aTgt, 0.5) + vec3(0.0, 2.0 + aR.y * 2.0, 0.0);
          vec3 c = mix(mix(aC, mid, e), mix(mid, aTgt, e), e);
          local = rotA(axis, e * (3.0 + aR.z * 4.0)) * local * mix(1.0, 0.07, smoothstep(0.0, 0.8, e));
          p = c + local;
          vF = smoothstep(0.0, 0.35, lt);
          vStar = 0.0;
          vK = lt;
          vA = 1.0 - smoothstep(0.96, 1.0, lt);
        } else {
          float lt = uT - (1.0 + delay * 1.15 + aR.x * 0.4);
          float k = clamp(lt / 4.4, 0.0, 1.0);
          float e = 1.0 - pow(1.0 - k, 2.2);
          float azs = atan(dir.z, dir.x);
          float el = mix(0.12, 1.35, aR.y);
          vec3 sd = vec3(cos(azs) * cos(el), sin(el), sin(azs) * cos(el));
          vec3 d2 = normalize(mix(dir, sd, e) + vec3(0.0, 0.0001, 0.0));
          float rad = length(aC) * (1.0 - 0.32 * sin(e * 3.14159)) + e * 4.0;
          float spin = max(lt, 0.0) * (0.5 + aR.z * 1.8);
          local = rotA(axis, spin) * local * mix(1.0, 0.03, smoothstep(0.05, 0.75, k));
          p = d2 * rad + local;
          vStar = smoothstep(0.45, 0.85, k);
          vF = 0.0;
          vK = k;
          vA = 1.0;
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uTime, uOpacity;
      varying vec2 vUv; varying vec3 vB; varying float vCrack, vStar, vF, vA, vK;
      void main(){
        vec3 c = texture2D(map, vUv).rgb;
        float e = min(min(vB.x, vB.y), vB.z);
        float edge = 1.0 - smoothstep(0.0, 0.028, e);
        float crack = step(0.0, vCrack) * (0.07 + 2.2 * exp(-vCrack * 5.0));
        vec3 col = mix(c, c * vec3(0.32, 0.42, 0.72), smoothstep(0.0, 0.45, vK) * (1.0 - vF));
        col = mix(col, vec3(1.0, 0.72, 0.4) * 1.6, clamp(edge * crack, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.5, vK)));
        float tw = 0.75 + 0.25 * sin(uTime * 3.0 + vUv.x * 900.0);
        col = mix(col, vec3(0.85, 0.92, 1.0) * 2.4 * tw, vStar);
        col = mix(col, vec3(1.0, 0.55, 0.15) * 1.7 + edge * 0.6, vF);
        gl_FragColor = vec4(col, vA * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.rotation.y = -Math.PI / 2 + AZ0;
  mesh.position.set(0, 1.6, 0);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

function earthCommon(t, P, L, end) {
  syncPano(P, t, L);
  const live = t < end;
  P.sphere.visible = live;
  P.credit.visible = live;
  P.credit.material.opacity = Math.min(1, t / 0.6) * (1 - seg(t, end - 1.4, end));
  return live;
}

function earthOrbit(tip) {
  const pts = [];
  const n = 160;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const th = 0.2 + u * TAU * 1.05;
    const r = lerp(11, 3.2, ease.outCubic(u));
    va.set(Math.sin(th) * r, lerp(2.6, 2.1, u) + Math.sin(u * Math.PI) * 0.4, -Math.cos(th) * r);
    va.lerp(tip, ease.inOutSine(seg(u, 0.78, 1)));
    pts.push(va.clone());
  }
  pts[n].copy(tip);
  return pts;
}

function traceLogo(extras, logo, t, offB, off2, fadeAt, maskBuildingLines) {
  const o = extras.outlines;
  o.visible = t > offB + 2.6 && t < fadeAt + 1.0;
  o.material.uniforms.uT.value = t;
  o.material.uniforms.uOff.value = offB;
  o.material.uniforms.uOff2.value = off2;
  if (maskBuildingLines) o.material.uniforms.uMask.value.set(0, 1, 1);
  o.material.uniforms.uFade.value = 1 - ease.inOutSine(seg(t, fadeAt, fadeAt + 0.9)) * 0.999;
  traceSolids(logo, t, offB, [1, 1, 1], off2);
}

export function hideExtras(x, logo) {
  x.outlines.visible = false;
  WARP_U.uWarp.value = 0;
  const u = x.outlines.material.uniforms;
  u.uWrap.value = 0;
  u.uOff.value = 0;
  u.uOff2.value = 0;
  u.uSpin.value = 0;
  u.uMask.value.set(1, 1, 1);
  for (const m of x.shafts.meshes) m.visible = false;
  if (x.dive) x.dive.group.visible = false;
  x.pano.sphere.visible = false;
  x.pano.credit.visible = false;
  x.pano.mat.uniforms.uOpacity.value = 1;
  resetPano(x.pano);
  if (x.pano.shards) x.pano.shards.visible = false;
  if (x.pano.sparks) x.pano.sparks.visible = false;
  setGhost(x.pano.ghost, false);
  if (x.dive && x.dive.flash) x.dive.flash.visible = false;
  logo.printClip.constant = 1e5;
}

function traceSolids(logo, t, off, mask = [1, 1, 1], off2 = 0) {
  logo.pieces.forEach((h) => {
    const k = h.userData.kind;
    const gi = k === 'building' ? 0 : k === 'title' ? 1 : 2;
    if (!mask[gi]) return;
    const st = off + (gi ? off2 : 0) + 2.7 + order(h) * 1.5 + (k === 'subtitle' ? 0.35 : 0) + (k === 'building' ? 1.3 : 0.85);
    const s = seg(t, st + 0.15, st + 0.75);
    h.visible = s > 0;
    h.scale.set(1, 1, Math.max(0.001, ease.outBack(s, 1.6)));
  });
}

function bigOrbit(tip, center, { r = 9, turns = 1.6, y = 3.5, steps = 200 } = {}) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const th = Math.PI * 0.75 + u * TAU * turns;
    va.set(Math.sin(th) * r, y + Math.sin(u * TAU * 1.5) * 0.8, -Math.cos(th) * r);
    va.lerp(tip, ease.inOutSine(seg(u, 0.72, 1)));
    pts.push(va.clone());
  }
  pts[pts.length - 1].copy(tip);
  return pts;
}

const EYE = new THREE.Vector3(0, 1.6, 0);

function signOrbit(tip) {
  const s = EYE.clone().addScaledVector(pxDir(SIGN.x, SIGN.y), 9);
  const th0 = Math.atan2(s.x, -s.z);
  const r0 = Math.hypot(s.x, s.z);
  const pts = [];
  const n = 200;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const th = th0 + ease.inOutSine(u) * TAU * 1.25;
    const r = lerp(lerp(r0, 5.2, ease.outCubic(seg(u, 0, 0.22))), 3.4, ease.inOutSine(seg(u, 0.22, 1)));
    const y = lerp(s.y, 2.4, ease.outCubic(seg(u, 0, 0.3))) + Math.sin(u * TAU) * 0.35 * (1 - u);
    va.set(Math.sin(th) * r, y, -Math.cos(th) * r);
    va.lerp(tip, ease.inOutSine(seg(u, 0.84, 1)));
    pts.push(va.clone());
  }
  pts[0].copy(s);
  pts[n].copy(tip);
  return pts;
}

export const STORY = {
  W: 7.5,
  hold: [14.5, 6.5],
  F: PANO_LEN + 14,
  sign: [PANO_LEN + 13.3, PANO_LEN + 17.8],
  portal: [PANO_LEN + 18.8, PANO_LEN + 19.9],
  enter: [PANO_LEN + 20.1, PANO_LEN + 22.3],
  logoIn: PANO_LEN + 22.1,
  zoomMax: 40,
  paint: [47.9, 51.9],
  plugAt: 52.2,
  plugged: 54.0,
  edge: [-1.7, 1.75],
  zoom: 1,
};
export function videoTime(t) {
  const [h0, len] = STORY.hold;
  if (t < h0) return t - STORY.W;
  if (t < h0 + len) return h0 - STORY.W;
  return t - STORY.W - len;
}
export const SIGN_PX = { x0: 2216, x1: 2296, y: 1070 };
export function signPoint(p, dist, target = new THREE.Vector3()) {
  const z = STORY.zoom;
  return pxDir(SIGN.x + (lerp(SIGN_PX.x0, SIGN_PX.x1, p) - SIGN.x) * z, SIGN.y + (SIGN_PX.y - SIGN.y) * z, target).multiplyScalar(dist).add(EYE);
}
export function storyEdge(t) {
  return lerp(STORY.edge[0], STORY.edge[1], ease.inOutSine(seg(t, ...STORY.paint)));
}
export function facadePoint(dist, target = new THREE.Vector3()) {
  const el = THREE.MathUtils.degToRad(FACADE.el);
  return target.set(0, Math.sin(el), -Math.cos(el)).multiplyScalar(dist).add(EYE);
}
const _n = new THREE.Vector3();
const _p = new THREE.Vector3();

export const VARIANTS = [
  {
    id: 'ampy',
    name: 'Ampy story',
    blurb: "Ampy welcomes you at the booth and flies with you to space until his engine dies. In Sfax he paints ENET'COM on the real facade, splashes your view, paints the 3D logo and plugs it in: the shock lights the logo's orange comet.",
    T: { pulse: [0, 0.01], orbit: [47.4, 47.5], turns: 1.12, zipIn: [47.9, 51.9], sweep: [54.0, 55.5], zipOut: [56.7, 57.2], dive: [57.2, 58.15], move: [57.25, 58.6], arc: [58.15, 59.35], swooshBack: [58.85, 59.5], hint: [59.7, 60.3], end: 60.5 },
    apply(t, { logo, extras, time }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const tv = videoTime(t);
      const held = t >= STORY.hold[0] && t < STORY.hold[0] + STORY.hold[1];
      const live = t >= STORY.W && t < STORY.logoIn + 0.8;
      P.sphere.visible = live;
      P.credit.visible = live && tv < L;
      if (tv < 0) {
        if (!P.video.paused) P.video.pause();
        if (P.video.readyState >= 1 && P.video.currentTime > 0.05) P.video.currentTime = 0;
      } else if (held) {
        if (!P.video.paused) P.video.pause();
        if (P.video.readyState >= 1 && Math.abs(P.video.currentTime - tv) > 0.05) P.video.currentTime = tv;
      } else syncPano(P, tv, L);
      const u = P.mat.uniforms;
      u.uOpacity.value = seg(t - STORY.W, 0, 0.8) * (1 - seg(t, STORY.logoIn - 0.15, STORY.logoIn + 0.75));
      u.uTime.value = time;
      u.uSign.value = 0;
      const en = seg(t, ...STORY.enter);
      u.uZoom.value = 1 + (STORY.zoomMax - 1) * ease.inCubic(en);
      u.uStreak.value = ease.inCubic(en) * (1 - seg(t, STORY.logoIn, STORY.logoIn + 0.6));
      if (!u.uArt.value) {
        {
          const c = document.createElement('canvas');
          c.width = 512;
          c.height = 1000;
          drawPanelArt(c);
          u.uArt.value = new THREE.CanvasTexture(c);
          u.uArt.value.colorSpace = THREE.SRGBColorSpace;
          u.uArt.value.anisotropy = 8;
        }
      }
      if (t >= STORY.sign[0] - 1) {
        u.uArtOn.value = seg(t, STORY.F - 0.3, STORY.F + 0.15);
        u.uArtP.value = lerp(-0.06, 1.04, seg(t, ...STORY.sign));
        u.uArtDone.value = seg(t, STORY.sign[1], STORY.sign[1] + 0.5);
        u.uPortal.value = ease.inOutCubic(seg(t, ...STORY.portal));
        u.uFrame.value = seg(t, STORY.portal[0] - 0.5, STORY.portal[0] + 0.2);
      }
      P.credit.material.opacity = 0.6 * seg(tv, 0, 0.6) * (1 - seg(tv, L - 1.4, L));
      const [p0, p1] = STORY.paint;
      const painting = t <= p1;
      const world = logo.root.parent;
      _n.set(-1, 0, 0).applyQuaternion(world.quaternion);
      world.localToWorld(_p.set(storyEdge(t), 1.7, -4.2));
      if (t < p0 - 0.05) for (const h of logo.pieces) h.visible = false;
      else if (painting) {
        logo.printClip.setFromNormalAndCoplanarPoint(_n, _p);
        logo.clip.setFromNormalAndCoplanarPoint(_n, _p);
      }
      const zo = this.T.zipOut[0];
      const shock = t > STORY.plugged && t < STORY.plugged + 1.6;
      return {
        env: t < STORY.logoIn - 0.1 ? 0 : ease.inOutSine(seg(t, STORY.logoIn - 0.1, STORY.logoIn + 0.7)),
        floor: t > STORY.logoIn + 0.3,
        black: t < STORY.W ? 1 : 1 - seg(t - STORY.W, 0, 0.8),
        pulseOff: true,
        haloMul: seg(t, p1, p1 + 1.4),
        noComet: t < zo,
        noTrails: t < zo,
        ownReveal: t >= p0 - 0.05 && painting,
        glowMul: t < zo ? seg(t, STORY.plugged - 0.1, STORY.plugged + 0.4) * (shock ? 0.55 + 0.45 * Math.sin(time * 47) : 1) : 1,
      };
    },
  },
];
