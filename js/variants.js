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
  uniform sampler2D map, maskT, bldT;
  uniform float uOpacity, uDim, uPing, uGlow, uTime, uNight, uStars, uWin, uWinOff, uFlow, uSign, uScar, uZoom, uStreak, uFrame, uPortal, uFloorV, uSpot, uScan, uHole, uDimK;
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
      float art = m.b;
      float sd = length(vec2(fract(suv.x - uSC.x + 0.5) - 0.5, suv.y - uSC.y) * vec2(2.0, 1.0));
      float pulse = 1.4 + 0.5 * sin(uTime * 10.0);
      col = mix(col, vec3(1.0, 0.55, 0.15) * pulse * 1.3, clamp(art * 1.6, 0.0, 1.0) * uSign * (1.0 - uScar));
      col += vec3(1.0, 0.45, 0.1) * (exp(-sd * sd * 40000.0) * 0.9 + exp(-sd * sd * 4000.0) * 0.35) * uSign * (1.0 - uScar);
      col = mix(col, col * 0.2 + vec3(0.5, 0.12, 0.02) * (0.4 + 0.3 * sin(uTime * 13.0 + suv.x * 900.0)), art * uScar);
    }

    if (uFrame > 0.0 || uPortal > 0.0) {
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
  u.uScar.value = 0;
  u.uZoom.value = 1;
  u.uStreak.value = 0;
  u.uFrame.value = 0;
  u.uPortal.value = 0;
  u.uSpot.value = 0;
  u.uScan.value = 0;
  u.uHole.value = 0;
  u.uC.value.set(FACADE.u, FACADE.v);
}

function syncPano(P, t, L) {
  const v = P.video;
  if (t < L) {
    if (v.readyState >= 2 && Math.abs(v.currentTime - t) > 0.35) v.currentTime = t;
    if (v.paused) v.play().catch(() => {});
  } else {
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
      uWipe: { value: new THREE.Vector2(0, -1) }, uSign: { value: 0 }, uScar: { value: 0 }, uSC: { value: new THREE.Vector2(SIGN.x / PW, 1 - SIGN.y / PH) },
      uZoom: { value: 1 }, uStreak: { value: 0 }, uFrame: { value: 0 }, uPortal: { value: 0 },
      uFrameR: { value: new THREE.Vector4(SIGN_FRAME[0] / PW, 1 - SIGN_FRAME[3] / PH, SIGN_FRAME[2] / PW, 1 - SIGN_FRAME[1] / PH) },
      uFloorV: { value: 1 - FACADE_BOTTOM / PH },
      uSpot: { value: 0 }, uScan: { value: 0 }, uHole: { value: 0 }, uDimK: { value: 0.9 }, bldT: { value: null },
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
  sphere.position.set(0, 1.6, 0);
  sphere.renderOrder = -20;
  sphere.visible = false;
  const credit = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.08),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(2048, 86, (g, w, h) => {
        g.fillStyle = 'rgba(2,8,20,0.55)';
        g.fillRect(0, 0, w, h);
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
  credit.position.set(0, 0.62, -2.3);
  credit.rotation.x = -0.45;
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

export const VARIANTS = [
  {
    id: 'trace',
    name: 'Signal trace',
    blurb: 'Like an oscilloscope beam, glowing lines draw the outline of every piece; then each outline fills and grows into solid 3D.',
    apply(t, { logo, extras }) {
      const o = extras.outlines;
      o.visible = t > 2.6 && t < 6.8;
      o.material.uniforms.uT.value = t;
      o.material.uniforms.uFade.value = 1 - ease.inOutSine(seg(t, 5.7, 6.8)) * 0.999;
      traceSolids(logo, t, 0);
    },
  },
  {
    id: 'xxl',
    name: 'Signal trace XXL',
    blurb: 'In total darkness the trace lines draw the logo at giant scale on a 360° wall of light around you, then everything converges into the logo in front.',
    T: { orbit: [0.7, 6.4], turns: 2.2, zipIn: [6.4, 7.0], sweep: [7.0, 8.0], shift: 1.0 },
    apply(t, { logo, extras }) {
      const o = extras.outlines;
      const u = o.material.uniforms;
      o.visible = t > 0.7 && t < 7.2;
      u.uT.value = t;
      u.uOff.value = -1.9;
      u.uWrap.value = 1 - ease.inOutCubic(seg(t, 4.3, 5.7));
      u.uSpin.value = -0.6 * (1 - ease.outCubic(seg(t, 0.7, 5.0)));
      u.uFade.value = 1 - ease.inOutSine(seg(t, 6.3, 7.2)) * 0.999;
      logo.pieces.forEach((h, i) => {
        const s = seg(t, 5.55 + order(h) * 0.5, 6.15 + order(h) * 0.5);
        h.visible = s > 0;
        h.scale.set(1, 1, Math.max(0.001, ease.outBack(s, 1.6)));
      });
      return { env: ease.inOutSine(seg(t, 4.2, 5.8)), floor: t > 4.6, haloMul: seg(t, 5.6, 6.6) };
    },
  },
  {
    id: 'inside',
    name: 'Inside the monument',
    blurb: 'You start in the dark inside the giant ENET\'Com building; light pours through its windows, the comet streaks past outside, then you drift back out through a window as it shrinks into the logo.',
    T: { orbit: [0.8, 6.6], turns: 1.6, zipIn: [6.6, 7.2], sweep: [7.2, 8.2], shift: 1.3 },
    orbit(tip, center) {
      return bigOrbit(tip, center, { r: 10, turns: 1.6, y: 3.2 });
    },
    apply(t, { logo, extras }) {
      const G = 55;
      const Z0 = 2;
      const sh = extras.shafts;
      if (!sh.target) {
        const b = logo.building;
        const main = b.reduce((m, h) => (h.userData.h * h.userData.w > m.userData.h * m.userData.w ? h : m), b[0]);
        const wins = sh.wins.filter((w) => w.h === main);
        sh.target = wins.reduce((m, w) => ((w.x1 - w.x0) * (w.y1 - w.y0) > (m.x1 - m.x0) * (m.y1 - m.y0) ? w : m), wins[0]);
      }
      const W = sh.target;
      const d = W.h.userData;
      const u = ease.inOutCubic(seg(t, 3.7, 6.1));
      const zm = lerp(Z0, 1, ease.inOutSine(seg(t, 3.9, 6.1)));
      const zFront = (d.depth / 2 + 1.6) * S * zm;
      const wx = d.flat.x + (W.x0 + W.x1) / 2;
      const wy = d.flat.y + (W.y0 + W.y1) / 2;
      const L0 = va.set(wx, wy - (W.y1 - W.y0) * 0.22, 0);
      const Lx = vb.set(wx, wy, zFront + 0.05);
      const L1 = new THREE.Vector3(0, 1.6 - 1.72, 4.2);
      const L = new THREE.Vector3();
      if (u < 0.28) L.lerpVectors(L0, Lx, u / 0.28);
      else L.lerpVectors(Lx, L1, (u - 0.28) / 0.72);
      const s = Math.exp(Math.log(G) * (1 - u));
      const rootPos = EYE.clone().sub(L.multiplyScalar(s));
      for (const h of logo.building) h.scale.z = zm;
      for (const h of [...logo.title, ...logo.subtitle]) h.visible = false;
      for (const m of sh.meshes) m.visible = t < 5.2;
      sh.mat.uniforms.uOpacity.value = seg(t, 0.9, 2.4) * (1 - seg(t, 3.7, 4.8));
      const o = extras.outlines;
      o.visible = t > 5.3 && t < 7.4;
      o.material.uniforms.uT.value = t;
      o.material.uniforms.uOff.value = 2.6;
      o.material.uniforms.uMask.value.set(0, 1, 1);
      o.material.uniforms.uFade.value = 1 - ease.inOutSine(seg(t, 6.6, 7.4)) * 0.999;
      traceSolids(logo, t, 2.6, [0, 1, 1]);
      return { env: seg(t, 0.6, 2.2), floor: t > 5.0, rootPos, rootScale: s, haloMul: seg(t, 5.5, 6.5) };
    },
  },
  {
    id: 'dive',
    name: "Dive to ENET'Com",
    blurb: "From space, Earth turns to Tunisia; you descend over the country, the Sfax region and the real streets of Sakiet Ezzit until you land at the ENET'Com campus. Flash, darkness, and the logo is traced out of the void.",
    T: { pulse: [0, 0.01], orbit: [11.2, 13.4], turns: 1.1, zipIn: [13.4, 14.0], sweep: [14.0, 15.0], shift: 9.2 },
    apply(t, { logo, extras, time }) {
      const X = extras.dive;
      if (!X) return {};
      const E = X.earth;
      const ER = X.EARTH_R;
      const live = t < 10.35;
      X.group.visible = live;
      const k0 = 2.6 / ER;
      const k1 = 0.035;
      const z = ease.inOutCubic(seg(t, 4.0, 9.0));
      const k = Math.exp(lerp(Math.log(k0), Math.log(k1), z));
      const A = va.set(0, lerp(0.2, 0, z), lerp(-3.2, -7, ease.inOutSine(seg(t, 4.0, 9.0))));
      X.D.position.copy(A);
      X.D.scale.setScalar(k);

      const lk = Math.log10(k);
      const band = (a, b, c, e) => seg(lk, Math.log10(a), Math.log10(b)) * (1 - seg(lk, Math.log10(c), Math.log10(e)));
      X.pCountry.material.uniforms.uOpacity.value = band(2.5e-6, 8e-6, 1.6e-4, 4.5e-4);
      X.pRegion.material.uniforms.uOpacity.value = band(1e-4, 3e-4, 2.5e-3, 6e-3);
      X.pCity.material.uniforms.uOpacity.value = band(2e-3, 5e-3, 1e9, 1e10);
      const cityOn = seg(lk, Math.log10(3e-3), Math.log10(1.5e-2));
      X.holo.uniforms.uOpacity.value = cityOn;
      X.holo.uniforms.uRise.value = seg(t, 7.2, 9.6);
      X.realHolo.uniforms.uOpacity.value = cityOn;
      X.realHolo.uniforms.uRise.value = seg(t, 7.2, 9.6);
      X.campusHolo.uniforms.uOpacity.value = cityOn;
      X.campusHolo.uniforms.uRise.value = seg(t, 7.6, 8.6);
      X.pCity.material.uniforms.uPing.value = ((time * 520) % 2600) - 100;
      X.inst.visible = X.holo.uniforms.uOpacity.value > 0.001;

      const front = seg(t, 0.3, 1.6);
      const w = ease.inOutCubic(seg(t, 2.6, 4.0));
      const earthFade = 1 - seg(lk, Math.log10(4e-6), Math.log10(1.4e-5));
      E.outer.visible = earthFade > 0.001;
      E.dots.material.uniforms.uAppear.value = seg(t, 0.4, 1.9) * 1.1;
      E.dots.material.uniforms.uOpacity.value = earthFade;
      E.dots.material.uniforms.uTime.value = time;
      E.atmo.material.uniforms.uOpacity.value = front * earthFade * 0.9;
      E.ocean.scale.setScalar(Math.max(0.0001, ease.outCubic(front)));
      E.pin.visible = false;
      E.inner.rotation.y = -E.lon - TAU * 0.7 * (1 - ease.outCubic(seg(t, 0.3, 2.6)));
      const qF = qa.setFromEuler(eu.set(E.lat, 0, 0));
      const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(Math.PI / 2 - E.lat), 0, 0));
      E.outer.quaternion.slerpQuaternions(qF, qB, w);
      const sF = 2.0 / E.R;
      const sB = (ER * k) / E.R;
      E.outer.scale.setScalar(Math.exp(lerp(Math.log(sF), Math.log(sB), w)) * lerp(0.85, 1, front));
      const cF = new THREE.Vector3(0, 1.3, -6.5);
      const cB = new THREE.Vector3(A.x, A.y - ER * k, A.z);
      E.outer.position.lerpVectors(cF, cB, w);

      X.marker.position.set(A.x, A.y + 0.01, A.z);
      const mk = seg(t, 3.4, 4.2) * (1 - seg(t, 8.2, 9.0));
      X.beam.material.opacity = mk * 0.85;
      X.ring.material.opacity = mk * (0.5 + 0.5 * Math.sin(time * 5));
      X.ring.scale.setScalar(1 + ((time * 0.8) % 1) * 1.5);
      X.flare.material.opacity = mk * 0.9;
      X.platform.material.uniforms.uOpacity.value = seg(t, 0.2, 1.0) * (1 - seg(t, 8.0, 9.0));

      const fl = seg(t, 10.15, 10.3) * (1 - seg(t, 10.35, 10.9));
      X.flash.material.opacity = fl;
      X.flash.visible = fl > 0.001;

      for (const h of logo.pieces) h.visible = false;
      const o = extras.outlines;
      o.visible = t > 10.7 && t < 14.3;
      o.material.uniforms.uT.value = t;
      o.material.uniforms.uOff.value = 8.1;
      o.material.uniforms.uFade.value = 1 - ease.inOutSine(seg(t, 13.4, 14.3)) * 0.999;
      traceSolids(logo, t, 8.1);
      const env = live ? seg(t, 0.0, 1.0) : seg(t, 12.6, 14.0);
      return { env, floor: t > 10.35, haloMul: seg(t, 12.8, 13.8), pulseOff: true };
    },
  },
  {
    id: 'earth360',
    name: 'Google Earth 360',
    blurb: "A real 360° Google Earth flight: from Parc Ali Baba (Hammamet, the booth) up to space, down over the ENET'Com campus and close to its facade. Glowing lines trace the logo's building right on the real facade, it rises in 3D and glides into the logo, then the letters are traced.",
    T: { pulse: [0, 0.01], orbit: [25.0, 27.6], turns: 1.1, zipIn: [27.6, 28.2], sweep: [28.2, 29.2], shift: 22 },
    orbit: earthOrbit,
    apply(t, { logo, extras }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const end = L + 3.8;
      const live = t < end;
      P.sphere.visible = live;
      P.credit.visible = live;
      syncPano(P, t, L);
      if (!P.fit) {
        const r = logo.root;
        const keep = [r.position.clone(), r.scale.clone(), r.rotation.clone()];
        r.position.set(0, 0, 0);
        r.scale.setScalar(1);
        r.rotation.set(0, 0, 0);
        logo.spin.rotation.set(0, 0, 0);
        for (const h of logo.building) h.scale.set(1, 1, 1);
        r.updateMatrixWorld(true);
        const inv = r.matrixWorld.clone().invert();
        const box = new THREE.Box3();
        for (const h of logo.building) box.expandByObject(h);
        box.applyMatrix4(inv);
        r.position.copy(keep[0]);
        r.scale.copy(keep[1]);
        r.rotation.copy(keep[2]);
        const az = THREE.MathUtils.degToRad(FACADE.az) - AZ0;
        const el = THREE.MathUtils.degToRad(FACADE.el);
        const D = 9;
        const H = 2 * D * Math.tan(THREE.MathUtils.degToRad(FACADE.h) / 2);
        const sc = H / (box.max.y - box.min.y);
        const c = box.getCenter(new THREE.Vector3());
        const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
        const pt = EYE.clone().addScaledVector(dir, D);
        const off = c.multiplyScalar(sc).applyAxisAngle(new THREE.Vector3(0, 1, 0), -az);
        P.fit = { pos: pt.sub(off), scale: sc, rot: -az, end: new THREE.Vector3(0, 1.72, -4.2) };
        P.mat.uniforms.uC.value.set(FACADE.u, FACADE.v);
      }
      const F = P.fit;
      const g = ease.inOutCubic(seg(t, L + 2.2, L + 3.7));
      const rootPos = new THREE.Vector3().lerpVectors(F.pos, F.end, g);
      rootPos.y += Math.sin(g * Math.PI) * 0.35;
      const rootScale = Math.exp(lerp(Math.log(F.scale), 0, g));
      const rootRotY = lerp(F.rot, 0, g);
      const u = P.mat.uniforms;
      u.uDim.value = ease.inOutSine(seg(t, L + 0.3, L + 2.2));
      const pg = seg(t, L + 1.4, L + 2.6);
      u.uPing.value = pg > 0 && pg < 1 ? 0.02 + pg * 0.2 : -1;
      u.uGlow.value = Math.sin(seg(t, L + 1.2, L + 2.6) * Math.PI) * 0.5;
      u.uOpacity.value = Math.min(1, t / 0.6) * (1 - ease.inOutSine(seg(t, L + 2.4, end)));
      P.credit.material.opacity = Math.min(1, t / 0.6) * (1 - seg(t, L + 2.4, end));
      for (const h of logo.pieces) h.visible = false;
      const offB = L - 2.92;
      const off2 = 3.2;
      const o = extras.outlines;
      o.visible = t > L && t < L + 7.1;
      o.material.uniforms.uT.value = t;
      o.material.uniforms.uOff.value = offB;
      o.material.uniforms.uOff2.value = off2;
      o.material.uniforms.uWidth.value = lerp(0.0042 * 0.55, 0.0042, g);
      o.material.uniforms.uFade.value = 1 - ease.inOutSine(seg(t, L + 6.0, L + 7.0)) * 0.999;
      traceSolids(logo, t, offB, [1, 1, 1], off2);
      return {
        env: t < L + 2.4 ? 0 : ease.inOutSine(seg(t, L + 2.4, L + 4.0)),
        floor: t > end,
        haloMul: seg(t, L + 4.5, L + 5.5),
        pulseOff: true,
        rootPos,
        rootScale,
        rootRotY,
      };
    },
  },
  {
    id: 'earthBecome',
    name: 'The building becomes the logo',
    blurb: "The flight lands at the ENET'Com building. An orange scan wakes it up, the logo's outline lights on its walls, then the building itself peels off the photo and flies to you, reshaping into the logo while its photo melts into the logo colours. The swoosh painted on the sign tears off as the comet, circles you and zips into the logo, and the real building returns to its place.",
    T: { pulse: [0, 0.01], orbit: [PANO_LEN + 3.2, PANO_LEN + 6.4], turns: 1.25, zipIn: [PANO_LEN + 6.4, PANO_LEN + 7.0], sweep: [PANO_LEN + 7.2, PANO_LEN + 8.2], shift: PANO_LEN + 3.8 },
    orbit: signOrbit,
    apply(t, { logo, extras, time }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const end = L + 7.0;
      earthCommon(t, P, L, end);
      const u = P.mat.uniforms;
      u.uTime.value = time;
      u.uDim.value = 0.88 * ease.inOutSine(seg(t, L - 0.2, L + 0.8)) + 0.12 * ease.inOutSine(seg(t, L + 3.6, L + 5.0));
      u.uDimK.value = 0.45;
      u.uSpot.value = 1 - seg(t, L + 3.9, L + 4.8);
      u.uScan.value = t > L + 0.1 ? (t - (L + 0.1)) / 0.9 : 0;
      u.uHole.value = ease.inOutSine(seg(t, L + 1.25, L + 1.7)) * (1 - ease.inOutSine(seg(t, L + 2.9, L + 3.9)));
      u.uSign.value = seg(t, L + 2.3, L + 2.9) * (1 - seg(t, L + 3.15, L + 3.3));
      u.uOpacity.value = Math.min(1, t / 0.6) * (1 - ease.inOutSine(seg(t, L + 5.3, end)));
      if (!P.ghost) P.ghost = makeGhost(P, logo);
      if (!P.bfit) {
        P.bfit = becomeFit(logo, extras.outlines);
        applyHole(P, logo, P.bfit);
        const F = P.bfit;
        const r = Math.pow(F.sx / F.sy, 0.25);
        const avg = (F.sx + F.sy) / 2;
        const bc = buildingBox(logo).getCenter(new THREE.Vector3());
        const c0 = F.pos.clone().add(new THREE.Vector3(bc.x * F.sx, bc.y * F.sy, 0));
        const c1 = EYE.clone().addScaledVector(va.subVectors(c0, EYE), 0.78).add(new THREE.Vector3(0, 0.12, 0));
        const c3 = LOGO_AT.clone().add(new THREE.Vector3(bc.x, bc.y, 0));
        F.keys = {
          t: [L + 1.2, L + 2.0, L + 3.0, L + 3.9],
          bc,
          path: new THREE.CatmullRomCurve3([c0, c1, new THREE.Vector3(c3.x * 0.4, 1.62, -3.0), c3], false, 'catmullrom', 0.5),
          s: [[F.sx, F.sy, 0.03], [F.sx * 0.83, F.sy * 0.83, avg * 0.43], [1.6 * r, 1.6 / r, 1.6], [1, 1, 1]],
          r: [0, -0.22, 0.55, 0],
        };
      }
      const F = P.bfit;
      const G = P.ghost;
      const K = F.keys;
      let si = 0;
      while (si < 2 && t > K.t[si + 1]) si++;
      const lt = seg(t, K.t[si], K.t[si + 1]);
      const eP = si === 0 ? ease.outCubic(lt) : si === 1 ? ease.inOutSine(lt) : ease.outCubic(lt);
      const eS = si === 2 ? ease.outBack(lt, 1.3) : eP;
      const cPos = K.path.getPoint((si + eP) / 3);
      const sA = K.s[si];
      const sB = K.s[si + 1];
      const sc = new THREE.Vector3(
        Math.exp(lerp(Math.log(sA[0]), Math.log(sB[0]), eS)),
        Math.exp(lerp(Math.log(sA[1]), Math.log(sB[1]), eS)),
        Math.exp(lerp(Math.log(sA[2]), Math.log(sB[2]), eS))
      );
      const rootRotY = lerp(K.r[si], K.r[si + 1], eS);
      const rootPos = cPos.sub(new THREE.Vector3(K.bc.x * sc.x, K.bc.y * sc.y, K.bc.z * sc.z).applyAxisAngle(_Y, rootRotY));
      const f = lerp(1, 0.78, si === 0 ? eP : 1);
      logo.spin.scale.copy(sc);
      for (const h of logo.pieces) h.visible = false;
      traceLogo(extras, logo, t, L - 2.2, 5.85, L + 9.4, false);
      extras.outlines.material.uniforms.uWidth.value = 0.0072 / Math.max(sc.x, sc.y, 1);
      WARP_U.uWarp.value = 1 - ease.inOutSine(seg(t, L + 2.0, L + 3.0));
      extras.outlines.visible = (t > L + 0.4 && t < L + 4.1) || (t > L + 6.2 && t < L + 10.4);
      extras.outlines.material.uniforms.uFade.value *= t < L + 4.5 ? 1 - seg(t, L + 3.5, L + 4.0) : 1;
      if (t > L + 4.5) extras.outlines.material.uniforms.uMask.value.set(0, 1, 1);
      const showB = t > L + 1.15;
      const ghostOn = showB && t < L + 3.95;
      for (const h of logo.building) {
        h.visible = showB;
        h.scale.set(1, 1, 1);
      }
      setGhost(G, ghostOn);
      if (ghostOn) {
        const par = logo.root.parent;
        par.updateWorldMatrix(true, false);
        P.sphere.updateWorldMatrix(true, false);
        G.u.uPanoInv.value.copy(P.sphere.matrixWorld).invert();
        P.sphere.getWorldPosition(G.u.uEye.value);
        spinMatrix(par, F.pos, 0, _s.set(F.sx, F.sy, 0.03).clone(), G.u.uFitM.value);
        spinMatrix(par, rootPos, rootRotY, sc, G.u.uCur.value);
        G.u.uCurInv.value.copy(G.u.uCur.value).invert();
        G.u.uMix.value = ease.inOutSine(seg(t, L + 2.3, L + 3.3));
        G.u.uEdge.value = Math.sin(seg(t, L + 1.15, L + 2.1) * Math.PI) * 1.0 + seg(t, L + 1.8, L + 2.6) * 0.6;
        G.u.uFlash.value = seg(t, L + 3.7, L + 3.95) * 0.85;
        G.u.uSweep.value = t > L + 1.2 && t < L + 2.4 ? lerp(-2, 4, seg(t, L + 1.2, L + 2.4)) * f + 0.5 : 0;
        G.u.uTime.value = time;
      }
      return {
        env: ease.inOutSine(seg(t, L + 5.0, L + 7.0)),
        floor: t > end,
        haloMul: seg(t, L + 6.5, L + 7.5),
        pulseOff: true,
        rootPos,
        rootScale: 1,
        rootRotY,
      };
    },
  },
  {
    id: 'earthNight',
    name: 'Night falls, school wakes',
    blurb: "The Google Earth flight lands at the ENET'Com facade. The sun goes down in seconds and stars come out in the real sky; the school's windows light up one by one, light runs from the building across the ground to your feet, then every lit window lifts off as sparks that fly over you and build the logo.",
    T: { pulse: [0, 0.01], orbit: [PANO_LEN + 7.6, PANO_LEN + 9.8], turns: 1.1, zipIn: [PANO_LEN + 9.8, PANO_LEN + 10.4], sweep: [PANO_LEN + 10.4, PANO_LEN + 11.4], shift: PANO_LEN + 4.2 },
    orbit: earthOrbit,
    apply(t, { logo, extras, time }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const end = L + 7.6;
      earthCommon(t, P, L, end);
      const u = P.mat.uniforms;
      u.uTime.value = time;
      u.uNight.value = ease.inOutSine(seg(t, L + 0.2, L + 2.6));
      u.uStars.value = seg(t, L + 1.4, L + 3.0);
      u.uWin.value = seg(t, L + 1.8, L + 3.6);
      u.uWinOff.value = seg(t, L + 4.3, L + 5.8);
      u.uFlow.value = t > L + 2.9 ? (t - (L + 2.9)) / 1.5 : -1;
      u.uOpacity.value = Math.min(1, t / 0.6) * (1 - ease.inOutSine(seg(t, L + 5.6, end)));
      if (!P.sparks && (P.winPts || t > L + 4)) {
        P.sparks = makeSparks(P, logo);
        P.sphere.parent.add(P.sparks);
      }
      if (P.sparks) {
        const s = P.sparks;
        s.visible = t > L + 4.2 && t < L + 8.2;
        s.material.uniforms.uT.value = t - (L + 4.2);
        s.material.uniforms.uTime.value = time;
        s.material.uniforms.uPix.value = FX.pix;
        s.material.uniforms.uFade.value = 1 - seg(t, L + 6.9, L + 8.1);
      }
      for (const h of logo.pieces) h.visible = false;
      traceLogo(extras, logo, t, L + 1.85, 2.05, L + 9.0, true);
      return { env: ease.inOutSine(seg(t, L + 5.6, L + 7.8)), floor: t > L + 7.4, haloMul: seg(t, L + 8, L + 9), pulseOff: true };
    },
  },
  {
    id: 'earthShatter',
    name: 'World shatters into stars',
    blurb: "At the facade, glowing cracks run through the whole 360° world, starting from the building and spreading behind you. The world breaks into thousands of shards that float around you in slow motion and rise to become the stars of the night sky, while the facade's own shards fly together and lock into the logo building.",
    T: { pulse: [0, 0.01], orbit: [PANO_LEN + 5.4, PANO_LEN + 7.8], turns: 1.1, zipIn: [PANO_LEN + 7.8, PANO_LEN + 8.4], sweep: [PANO_LEN + 8.4, PANO_LEN + 9.4], shift: PANO_LEN + 2.2 },
    orbit: earthOrbit,
    apply(t, { logo, extras, time }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const end = L + 8.8;
      earthCommon(t, P, L, end);
      P.sphere.visible = t < L;
      P.mat.uniforms.uOpacity.value = Math.min(1, t / 0.6);
      if (!P.shards) {
        P.shards = makeShards(P, logo);
        P.sphere.parent.add(P.shards);
      }
      const s = P.shards;
      s.visible = t >= L && t < end;
      s.material.uniforms.uT.value = t - L;
      s.material.uniforms.uTime.value = time;
      s.material.uniforms.uOpacity.value = 1 - ease.inOutSine(seg(t, L + 6.6, end));
      for (const h of logo.pieces) h.visible = false;
      traceLogo(extras, logo, t, L - 0.85, 2.35, L + 6.6, true);
      return { env: ease.inOutSine(seg(t, L + 1.4, L + 4.4)), floor: t > L + 5, haloMul: seg(t, L + 5.5, L + 6.5), pulseOff: true };
    },
  },
  {
    id: 'earthSign',
    name: 'The sign comes alive',
    blurb: "At the facade, the ENET'COM swoosh painted on the real sign ignites orange, tears off the wall as the comet and whips 360° around you. Wherever its trail passes, day turns to starry night, until the comet zips into the logo and the building and letters are traced from it.",
    T: { pulse: [0, 0.01], orbit: [PANO_LEN + 1.2, PANO_LEN + 5.0], turns: 1.25, zipIn: [PANO_LEN + 5.0, PANO_LEN + 5.6], sweep: [PANO_LEN + 8.4, PANO_LEN + 9.4], shift: PANO_LEN + 2.4 },
    orbit: signOrbit,
    apply(t, { logo, extras, time, comet }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const end = L + 6.4;
      earthCommon(t, P, L, end);
      const u = P.mat.uniforms;
      u.uTime.value = time;
      u.uSign.value = seg(t, L + 0.1, L + 1.0);
      u.uDim.value = 0.45 * ease.inOutSine(seg(t, L + 0.0, L + 0.9));
      u.uScar.value = seg(t, L + 1.15, L + 1.6);
      const W = P.wipe || (P.wipe = { a0: 0, last: 0, len: -1 });
      if (t < L + 1.2 || !comet) W.len = -1;
      else if (t > L + 5.0) W.len = 99;
      else {
        const a = Math.atan2(comet.position.x, -comet.position.z);
        if (W.len < 0) {
          W.a0 = a;
          W.last = a;
          W.len = 0;
        } else {
          const d = ((((a - W.last + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
          W.len += Math.max(0, d);
          W.last = a;
        }
      }
      u.uWipe.value.set(W.a0 + AZ0, W.len);
      u.uOpacity.value = Math.min(1, t / 0.6) * (1 - ease.inOutSine(seg(t, L + 4.6, end)));
      for (const h of logo.pieces) h.visible = false;
      traceLogo(extras, logo, t, L + 2.7, 0.6, L + 8.6, false);
      return { env: ease.inOutSine(seg(t, L + 4.4, L + 6.2)), floor: t > L + 6.0, haloMul: seg(t, L + 7, L + 8), pulseOff: true };
    },
  },
  {
    id: 'earthPortal',
    name: 'Through the sign',
    blurb: "At the facade, the frame of the real ENET'COM sign lights up. You rush forward with light streaks, fly into the sign and through it like a portal into darkness, where giant light lines draw the logo 360° around you before it gathers in front.",
    T: { pulse: [0, 0.01], orbit: [PANO_LEN + 2.4, PANO_LEN + 8.1], turns: 2.2, zipIn: [PANO_LEN + 8.1, PANO_LEN + 8.7], sweep: [PANO_LEN + 8.7, PANO_LEN + 9.7], shift: PANO_LEN + 2.7 },
    apply(t, { logo, extras, time }) {
      const P = extras.pano;
      const L = PANO_LEN;
      const dt = L + 1.7;
      const end = L + 2.42;
      earthCommon(t, P, L, end);
      const u = P.mat.uniforms;
      u.uTime.value = time;
      u.uFrame.value = seg(t, L + 0.05, L + 0.7);
      u.uZoom.value = Math.exp(Math.log(18) * ease.inCubic(seg(t, L + 0.7, L + 2.4)));
      u.uStreak.value = seg(t, L + 0.9, L + 1.8);
      u.uPortal.value = seg(t, L + 1.4, L + 2.15);
      u.uOpacity.value = Math.min(1, t / 0.6);
      const F = extras.dive && extras.dive.flash;
      if (F) {
        const fl = seg(t, L + 2.2, L + 2.4) * (1 - seg(t, L + 2.45, L + 3.3)) * 0.85;
        F.visible = fl > 0.001;
        F.material.opacity = fl;
      }
      const o = extras.outlines;
      const ou = o.material.uniforms;
      o.visible = t > 0.7 + dt && t < 7.2 + dt;
      ou.uT.value = t;
      ou.uOff.value = -1.9 + dt;
      ou.uWrap.value = 1 - ease.inOutCubic(seg(t, 4.3 + dt, 5.7 + dt));
      ou.uSpin.value = -0.6 * (1 - ease.outCubic(seg(t, 0.7 + dt, 5.0 + dt)));
      ou.uFade.value = 1 - ease.inOutSine(seg(t, 6.3 + dt, 7.2 + dt)) * 0.999;
      logo.pieces.forEach((h) => {
        const s = seg(t, 5.55 + dt + order(h) * 0.5, 6.15 + dt + order(h) * 0.5);
        h.visible = s > 0;
        h.scale.set(1, 1, Math.max(0.001, ease.outBack(s, 1.6)));
      });
      return { env: t < end ? 0 : ease.inOutSine(seg(t, 4.2 + dt, 5.8 + dt)), floor: t > 4.6 + dt, haloMul: seg(t, 5.6 + dt, 6.6 + dt), pulseOff: true };
    },
  },
];
