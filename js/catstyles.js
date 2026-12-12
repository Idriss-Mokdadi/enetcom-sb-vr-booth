import * as THREE from 'three';
import { canvasTexture, glowTexture } from './textures.js';
import { ease, damp, lerp, clamp } from './util.js';

export const CAT_STYLES = [
  { id: 'tv', label: 'Big TV' },
  { id: 'cinema', label: 'Curved cinema' },
];

export const STYLE_GAP = { tv: 0.5, cinema: 0.66 };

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

function dotsRow(k, n, y, col) {
  const g = new THREE.Group();
  const geo = k.T(new THREE.CircleGeometry(0.018, 16));
  const mats = [];
  const gap = 0.07;
  for (let i = 0; i < n; i++) {
    const m = k.T(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, toneMapped: false }));
    const d = new THREE.Mesh(geo, m);
    d.position.set((i - (n - 1) / 2) * gap, y, 0);
    g.add(d);
    mats.push(m);
  }
  const white = new THREE.Color(0xffffff);
  return {
    g,
    set(i, dt) {
      mats.forEach((m, j) => {
        const on = j === i ? 1 : 0;
        m.userData.v = damp(m.userData.v || 0, on, 8, dt);
        m.color.copy(white).lerp(col, m.userData.v);
        m.opacity = 0.3 + 0.7 * m.userData.v;
      });
    },
  };
}

function bend(geo, rc) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, p.getZ(i) + (x * x) / (2 * rc));
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

let roundTex;
function roundedMask() {
  if (roundTex) return roundTex;
  roundTex = canvasTexture(512, 288, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(3, 3, w - 6, h - 6, 16);
    g.fill();
  });
  return roundTex;
}

let sheenTex;
function sheenTexture() {
  if (sheenTex) return sheenTex;
  sheenTex = canvasTexture(512, 128, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, w, 0);
    l.addColorStop(0, 'rgba(255,255,255,0)');
    l.addColorStop(0.42, 'rgba(255,255,255,0)');
    l.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    l.addColorStop(0.56, 'rgba(255,255,255,0.08)');
    l.addColorStop(0.62, 'rgba(255,255,255,0)');
    l.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
  });
  sheenTex.wrapS = THREE.ClampToEdgeWrapping;
  return sheenTex;
}

const avgCache = new WeakMap();
function averageColor(tex, fallback) {
  const img = tex.image;
  if (!img) return fallback.clone();
  if (avgCache.has(img)) return avgCache.get(img).clone();
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d');
  let col = fallback.clone();
  try {
    g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let r = 0;
    let gg = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      gg += d[i + 1];
      b += d[i + 2];
    }
    col = new THREE.Color().setRGB(r / 64 / 255, gg / 64 / 255, b / 64 / 255, THREE.SRGBColorSpace);
    const hsl = {};
    col.getHSL(hsl);
    col.setHSL(hsl.h, Math.min(1, hsl.s * 1.6 + 0.15), 0.55);
  } catch (e) {}
  avgCache.set(img, col);
  return col.clone();
}

function bigTV(ctx) {
  const k = kit(ctx);
  const W = 2.7;
  const H = W / (16 / 9);
  const A = W / H;
  const CY = 1.62;
  const RC = 3.2;
  const n = ctx.photos.length;
  const tv = new THREE.Group();
  tv.position.set(0, CY, 0);
  k.root.add(tv);
  const bodyMat = k.T(new THREE.MeshPhysicalMaterial({ color: 0x0b111b, roughness: 0.28, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.1, emissive: ctx.col, emissiveIntensity: 0 }));
  const body = new THREE.Mesh(k.T(bend(new THREE.BoxGeometry(W + 0.07, H + 0.07, 0.05, 64, 1, 1), RC)), bodyMat);
  body.position.z = -0.03;
  const back = new THREE.Mesh(k.T(bend(new THREE.BoxGeometry(W * 0.7, H * 0.62, 0.09, 40, 1, 1), RC)), bodyMat);
  back.position.z = -0.09;
  const edgeMat = k.T(new THREE.MeshStandardMaterial({ color: 0xaab6c6, roughness: 0.2, metalness: 1 }));
  const lip = new THREE.Mesh(k.T(bend(new THREE.BoxGeometry(W + 0.075, 0.012, 0.055, 64, 1, 1), RC)), edgeMat);
  lip.position.set(0, -(H + 0.07) / 2, -0.03);
  const amb = k.glow(W * 1.75, H * 2.3, ctx.col, 0.45);
  amb.position.z = -0.2;
  const ambCol = ctx.col.clone();
  const ambTarget = ctx.col.clone();
  const sgeo = k.T(bend(new THREE.PlaneGeometry(W, H, 64, 1), RC));
  const mask = roundedMask();
  const mats = [k.photoMat({ alphaMap: mask }), k.photoMat({ alphaMap: mask, opacity: 0 })];
  const planes = mats.map((m, i) => {
    const p = new THREE.Mesh(sgeo, m);
    p.position.z = 0.002 + i * 0.002;
    p.renderOrder = 1 + i;
    return p;
  });
  const sheenMat = k.T(new THREE.MeshBasicMaterial({ map: sheenTexture(), alphaMap: mask, transparent: true, opacity: 0.0, blending: ADD, depthWrite: false, toneMapped: false }));
  const sheen = new THREE.Mesh(sgeo, sheenMat);
  sheen.position.z = 0.008;
  sheen.renderOrder = 4;
  const ledMat = k.T(new THREE.MeshBasicMaterial({ color: ctx.col, toneMapped: false }));
  const led = new THREE.Mesh(k.T(new THREE.CircleGeometry(0.008, 12)), ledMat);
  led.position.set(W / 2 - 0.08, -(H + 0.07) / 2 + 0.018, 0.0);
  const brand = new THREE.Mesh(
    k.T(new THREE.PlaneGeometry(0.34, 0.034)),
    k.T(new THREE.MeshBasicMaterial({
      map: k.T(canvasTexture(512, 52, (g, w) => {
        g.font = '700 30px Montserrat';
        g.textAlign = 'center';
        g.fillStyle = 'rgba(200,214,232,0.75)';
        if ('letterSpacing' in g) g.letterSpacing = '9px';
        g.fillText("ENET'COM SB", w / 2, 38);
      })),
      transparent: true, toneMapped: false, depthWrite: false,
    }))
  );
  brand.position.set(0, -(H + 0.07) / 2 + 0.018, 0.0);
  const dots = dotsRow(k, Math.min(n, 12), -(H / 2) - 0.14, ctx.col);
  tv.add(amb, back, body, lip, ...planes, sheen, led, brand, dots.g);
  const loop = new Loop(n, 4.6);
  const kb = [{ t: 0, px: 0.6, py: -0.3 }, { t: 0, px: -0.5, py: 0.4 }];
  let front = 0;
  let fade = 1;
  let sweep = 0;
  const onTex = (t) => ambTarget.copy(averageColor(t, ctx.col)).lerp(ctx.col, 0.25);
  k.show(mats[0], 0, 'a', A, onTex);
  if (n > 1) ctx.tex(1, 'b');
  let hover = 0;
  const bx = W / 2 - 0.17;
  return {
    root: k.root,
    openAt: new THREE.Vector3(bx, CY - H / 2 + 0.17, (bx * bx) / (2 * RC) + 0.03),
    hit: planes[1],
    hits: [planes[1], body],
    current: () => loop.i,
    hover: (h) => (hover = h ? 1 : 0),
    update(dt, t, paused) {
      if (loop.tick(dt, paused)) {
        const back2 = 1 - front;
        k.show(mats[back2], loop.i, back2 ? 'b' : 'a', A, onTex);
        ctx.tex((loop.i + 1) % n, front ? 'b' : 'a');
        kb[back2] = { t: 0, px: (Math.random() * 2 - 1) * 0.8, py: (Math.random() * 2 - 1) * 0.8 };
        planes[back2].position.z = 0.006;
        planes[front].position.z = 0.002;
        planes[back2].renderOrder = 2;
        planes[front].renderOrder = 1;
        front = back2;
        fade = 0;
        sweep = 0;
      }
      fade = Math.min(1, fade + dt / 1.0);
      mats[front].opacity = ease.inOutSine(fade);
      mats[1 - front].opacity = fade >= 1 ? 0 : 1;
      for (let i = 0; i < 2; i++) {
        if (!paused) kb[i].t += dt;
        const m = mats[i].map;
        if (m && mats[i].userData.want != null) {
          const p = clamp(kb[i].t / 5.6);
          cover(m, ctx.photos[mats[i].userData.want].aspect, A, 1 + 0.12 * p, kb[i].px * p, kb[i].py * p);
        }
      }
      sweep = Math.min(1.4, sweep + dt / 1.3);
      sheenTex.offset.x = lerp(0.75, -0.75, Math.min(1, sweep));
      sheenMat.opacity = sweep < 1 ? 0.5 * Math.sin(Math.PI * sweep) : 0;
      ambCol.lerp(ambTarget, 1 - Math.exp(-2.5 * dt));
      amb.material.color.copy(ambCol);
      this.h = damp(this.h || 0, hover, 10, dt);
      bodyMat.emissiveIntensity = 0.35 * this.h;
      amb.material.opacity = 0.42 + 0.25 * this.h + 0.05 * Math.sin(t * 1.7);
      tv.position.y = CY + Math.sin(t * 0.8) * 0.012;
      ledMat.color.copy(ctx.col).multiplyScalar(0.7 + 0.3 * Math.sin(t * 3));
      dots.set(loop.i, dt);
    },
    dispose: k.dispose,
  };
}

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

const BUILDERS = { tv: bigTV, cinema };

export function buildCategoryDisplay(style, ctx, R) {
  return BUILDERS[style](ctx, R);
}
