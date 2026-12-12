import * as THREE from 'three';
import { canvasTexture, glowTexture } from './textures.js';
import { ease, damp, lerp, clamp } from './util.js';

export const CAT_STYLES = [
  { id: 'cinema', label: 'Curved cinema' },
];

export const STYLE_GAP = { cinema: 0.66 };

const Y = 1.55;
const TAU = Math.PI * 2;
const ADD = THREE.AdditiveBlending;

function cover(tex, imgA, boxA, zoom = 1, px = 0, py = 0) {
  let rx = 1;
  let ry = 1;
  if (imgA > boxA) rx = boxA / imgA;
  else ry = imgA / boxA;
  rx /= zoom;
  ry /= zoom;
  tex.repeat.set(rx, ry);
  tex.offset.set((1 - rx) * (0.5 + px * 0.5), (1 - ry) * (0.5 + py * 0.5));
}

function kit(ctx) {
  const root = new THREE.Group();
  const bag = [];
  const T = (x) => (bag.push(x), x);
  const photoMat = (extra = {}) => T(new THREE.MeshBasicMaterial({ color: 0x0c2240, transparent: true, toneMapped: false, ...extra }));
  const show = (mat, i, key, boxA, after) => {
    mat.userData.want = i;
    ctx.tex(i, key).then((t) => {
      if (!t || mat.userData.want !== i) return;
      cover(t, ctx.photos[i].aspect, boxA);
      mat.map = t;
      mat.color.set(0xffffff);
      mat.needsUpdate = true;
      if (after) after(t);
    });
  };
  const glow = (w, h, color, opacity) => {
    const m = new THREE.Mesh(T(new THREE.PlaneGeometry(w, h)), T(new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: ADD, depthWrite: false, toneMapped: false })));
    return m;
  };
  const dispose = () => bag.forEach((x) => x.dispose());
  return { root, T, photoMat, show, glow, dispose };
}

class Loop {
  constructor(n, period) {
    this.n = n;
    this.period = period;
    this.t = 0;
    this.i = 0;
  }
  tick(dt, paused) {
    if (paused || this.n < 2) return false;
    this.t += dt;
    if (this.t < this.period) return false;
    this.t -= this.period;
    this.i = (this.i + 1) % this.n;
    return true;
  }
}

let roundTex;
let sheenTex;
function filmMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      map: { value: null }, uRep: { value: new THREE.Vector2(1, 1) }, uOff: { value: new THREE.Vector2() }, uOn: { value: 0 },
      uSepia: { value: 1 }, uA: { value: 1 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 50 }, uPhi: { value: 0 }, uSpan: { value: 9 },
    },
    vertexShader: 'varying vec2 vUv; varying float vAng; void main(){ vUv = uv; vAng = atan(position.x, -position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec2 uRep, uOff; uniform float uOn, uSepia, uA, uTime, uSeed, uPhi, uSpan; varying vec2 vUv; varying float vAng;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float clip = smoothstep(uSpan, uSpan - 0.006, abs(vAng + uPhi));
        if (clip <= 0.0) discard;
        vec3 c = vec3(0.06, 0.045, 0.03);
        if (uOn > 0.5) c = texture2D(map, vUv * uRep + uOff).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 sep = vec3(l) * vec3(1.12, 0.9, 0.62) + vec3(0.025, 0.012, 0.0);
        c = mix(c, sep, uSepia * 0.9);
        float g = h(vUv * vec2(700.0, 420.0) + fract(uTime * 6.0)) - 0.5;
        c += g * (0.01 + 0.03 * uSepia) * (0.5 + l);
        float dust = step(0.9993, h(floor(vUv * vec2(220.0, 130.0)) + floor(uTime * 8.0)));
        c = mix(c, vec3(0.02), dust * 0.8 * uSepia);
        vec2 q = vUv - 0.5;
        float vig = 1.0 - dot(q * vec2(1.25, 1.7), q * vec2(1.25, 1.7)) * 1.1;
        c *= mix(1.0, clamp(vig, 0.0, 1.0), 0.55);
        c *= 0.93 + 0.07 * sin(uTime * 21.0 + uSeed) * (0.4 + uSepia);
        gl_FragColor = vec4(c, uA * clip);
        #include <colorspace_fragment>
      }
    `,
  });
}

function flipU(geo) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return geo;
}

function filmStripTexture(period, stripH, PH) {
  const W = 1024;
  const H = Math.round((W * stripH) / period);
  const t = canvasTexture(W, H, (g) => {
    const ph = (PH / stripH) * H;
    const top = (H - ph) / 2;
    g.fillStyle = 'rgb(92,58,30)';
    g.fillRect(0, 0, W, H);
    const sh = g.createLinearGradient(0, 0, 0, H);
    sh.addColorStop(0, 'rgba(255,190,110,0.10)');
    sh.addColorStop(0.5, 'rgba(255,190,110,0.0)');
    sh.addColorStop(1, 'rgba(255,190,110,0.10)');
    g.fillStyle = sh;
    g.fillRect(0, 0, W, H);
    const holes = 8;
    const hw = (W / holes) * 0.46;
    const hh = top * 0.42;
    const holePath = (x, y, grow) => {
      g.beginPath();
      g.roundRect(x - hw / 2 - grow, y - hh / 2 - grow, hw + grow * 2, hh + grow * 2, hh * 0.28 + grow);
    };
    for (const y of [top * 0.5, H - top * 0.5]) {
      for (let i = 0; i < holes; i++) {
        holePath((i + 0.5) * (W / holes), y, 5);
        g.fillStyle = 'rgba(255,214,160,0.55)';
        g.fill();
      }
    }
    g.globalCompositeOperation = 'destination-out';
    for (const y of [top * 0.5, H - top * 0.5]) {
      for (let i = 0; i < holes; i++) {
        holePath((i + 0.5) * (W / holes), y, 0);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#050403';
    const gap = W * 0.035;
    g.fillRect(gap, top - 4, W - gap * 2, ph + 8);
    g.strokeStyle = 'rgba(255,200,130,0.18)';
    g.lineWidth = 3;
    g.strokeRect(gap, top - 4, W - gap * 2, ph + 8);
    g.font = '700 22px Montserrat';
    g.fillStyle = 'rgba(255,160,60,0.8)';
    if ('letterSpacing' in g) g.letterSpacing = '6px';
    g.fillText("IEEE ENET'COM SB  ·  35", gap + 10, top - 10);
    g.fillText('◂ SAFETY FILM', W * 0.62, H - top + 28);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function cinema(ctx, R) {
  const k = kit(ctx);
  const n = ctx.photos.length;
  const SPAN = ctx.span || 0.5;
  const PH = 0.92;
  const PW = PH * 1.5;
  const A = PW / PH;
  const period = PW + 0.12;
  const step = period / R;
  const M = Math.max(n, Math.ceil((2 * SPAN) / step) + 2);
  const total = M * step;
  const SH = PH + 0.36;
  const CY = 1.6;
  const stripTex = k.T(filmStripTexture(period, SH, PH));
  const rep = (2 * SPAN * R) / period;
  stripTex.repeat.set(rep, 1);
  const stripMat = k.T(new THREE.MeshStandardMaterial({ map: stripTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.2, emissive: 0x3a2412, emissiveIntensity: 0.7 }));
  const strip = new THREE.Mesh(k.T(flipU(new THREE.CylinderGeometry(R + 0.012, R + 0.012, SH, 72, 1, true, Math.PI - SPAN, 2 * SPAN))), stripMat);
  strip.position.set(0, CY, R);
  strip.renderOrder = 1;
  k.root.add(strip);
  const half = PW / 2 / R;
  const pgeo = k.T(flipU(new THREE.CylinderGeometry(R, R, PH, 24, 1, true, Math.PI - half, 2 * half)));
  const slots = [];
  for (let s = 0; s < M; s++) {
    const mat = k.T(filmMaterial());
    const mesh = new THREE.Mesh(pgeo, mat);
    const pivot = new THREE.Group();
    pivot.position.set(0, CY, R);
    pivot.add(mesh);
    mesh.renderOrder = 2;
    k.root.add(pivot);
    const i = s % n;
    ctx.tex(i, `c${s}`).then((t) => {
      if (!t) return;
      cover(t, ctx.photos[i].aspect, A);
      mat.uniforms.map.value = t;
      mat.uniforms.uRep.value.copy(t.repeat);
      mat.uniforms.uOff.value.copy(t.offset);
      mat.uniforms.uOn.value = 1;
    });
    slots.push({ pivot, mesh, mat, i });
  }
  const beamMat = k.T(new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd49a, transparent: true, opacity: 0.12, blending: ADD, depthWrite: false, toneMapped: false }));
  const beam = new THREE.Mesh(k.T(new THREE.PlaneGeometry(2.6, 1.3)), beamMat);
  beam.position.set(0, CY, 0.05);
  beam.renderOrder = 3;
  k.root.add(beam);
  let scroll = 0;
  let speed = 0.065;
  let hover = 0;
  let cur = 0;
  return {
    root: k.root,
    openAt: new THREE.Vector3(0, CY - SH / 2 - 0.13, 0.02),
    hit: strip,
    hits: [strip],
    current: () => cur,
    hover: (h) => (hover = h ? 1 : 0),
    update(dt, t, paused) {
      speed = damp(speed, paused || hover ? 0 : 0.065, 3, dt);
      scroll += speed * dt;
      stripTex.offset.x = 0.5 - 0.5 * rep + (scroll * R) / period;
      let best = 9;
      for (let s = 0; s < M; s++) {
        const sl = slots[s];
        let phi = (((s * step - scroll) % total) + total) % total;
        if (phi > total / 2) phi -= total;
        const f = clamp(1 - Math.abs(phi) / (SPAN * 0.8));
        sl.pivot.rotation.y = -phi;
        sl.mesh.visible = Math.abs(phi) < SPAN + half;
        sl.mat.uniforms.uPhi.value = phi;
        sl.mat.uniforms.uSpan.value = SPAN - 0.012;
        sl.mat.uniforms.uSepia.value = 1 - f * f;
        sl.mat.uniforms.uTime.value = t;
        if (Math.abs(phi) < best) {
          best = Math.abs(phi);
          cur = sl.i;
        }
      }
      this.h = damp(this.h || 0, hover, 10, dt);
      stripMat.emissiveIntensity = 0.55 + 0.4 * this.h;
      beamMat.opacity = (0.1 + 0.04 * Math.sin(t * 17) + 0.06 * this.h);
    },
    dispose: k.dispose,
  };
}

const BUILDERS = { cinema };

export function buildCategoryDisplay(style, ctx, R) {
  return BUILDERS[style](ctx, R);
}
