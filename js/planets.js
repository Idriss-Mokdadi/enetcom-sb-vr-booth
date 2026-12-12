import * as THREE from 'three';
import { createTrack } from './ribbon.js';
import { glowTexture } from './textures.js';
import { nodeLabelTexture, progressRingMaterial, hintTexture } from './ui.js';
import { damp, lerp, ease, seg } from './util.js';
import { registerGlow, theme } from './themes.js';
import { ARC, arcPoint } from './timeline.js';

const EYE = new THREE.Vector3(0, 1.6, 0);
const R = 0.14;
const R_SUN = 0.2;
const SILVER = 0xc9d6e6;
const LOGO_TURN = Math.PI / 2;
const coinGeo = new THREE.CylinderGeometry(1, 1, 0.2, 72, 1);
coinGeo.rotateX(Math.PI / 2);
const rimGeo = new THREE.TorusGeometry(1, 0.06, 18, 96);
const white = new THREE.Color(0xdfeaf6);
const orange = new THREE.Color(0xff6a00);

const deg = THREE.MathUtils.degToRad;
const FRONT = [-72, -36, 0, 36, 72];
const BACK = [-140, 180, 140];
const BACK_SPAN = [124, 236];

class ArcCurve extends THREE.Curve {
  constructor(a0, a1) {
    super();
    this.a0 = a0;
    this.a1 = a1;
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = lerp(this.a0, this.a1, t);
    return target.set(Math.sin(a) * ARC.r, ARC.y, -Math.cos(a) * ARC.r);
  }
}

function placeAt(a, target) {
  return target.set(Math.sin(a) * ARC.r, ARC.y, -Math.cos(a) * ARC.r);
}

function ringMaterial(hex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(hex) }, uA: { value: 1 }, uIn: { value: 0.5 } },
    vertexShader: 'varying vec2 vUv; varying float vR; void main(){ vUv = uv; vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform float uA, uIn; varying vec2 vUv; varying float vR;
      void main(){
        float k = (vR - uIn) / (1.0 - uIn);
        float band = 0.55 + 0.45 * sin(k * 38.0) * sin(k * 11.0 + 1.3);
        float edge = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.86, k);
        gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35 * band), edge * band * 0.85 * uA);
      }`,
  });
}

function makeRing(a, b, hex) {
  const geo = new THREE.RingGeometry(a, b, 96, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (Math.hypot(x, y) - a) / (b - a), 0);
  }
  const mat = ringMaterial(hex);
  mat.uniforms.uIn.value = a;
  return new THREE.Mesh(geo, mat);
}

const sphereGeo = new THREE.SphereGeometry(1, 40, 28);
const moonBase = new THREE.SphereGeometry(1, 32, 22);
const GRAD_DIR = new THREE.Vector3(0.6, 1, 0.35).normalize();

function moonMesh(pair) {
  const a = new THREE.Color(pair[0]);
  const b = new THREE.Color(pair[1]);
  const geo = moonBase.clone();
  const n = geo.attributes.normal;
  const col = new Float32Array(n.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    const t = THREE.MathUtils.smoothstep(v.dot(GRAD_DIR), -0.75, 0.75);
    c.copy(b).lerp(a, t).toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15,
    emissive: a.clone().lerp(b, 0.5), emissiveIntensity: 0.28,
  });
  return new THREE.Mesh(geo, mat);
}
const waveGeo = new THREE.RingGeometry(0.97, 1, 72);
const hitGeo = new THREE.PlaneGeometry(1, 1);

export function createPlanets(chapters, sb, logos) {
  ARC.r = 1.7;
  ARC.span = deg(88);
  const group = new THREE.Group();
  const FR = deg(BACK_SPAN[0]);
  const front = createTrack(new ArcCurve(-FR, FR), { segments: 420, ends: 0 });
  const back = createTrack(new ArcCurve(deg(BACK_SPAN[0]), deg(BACK_SPAN[1])), { ends: 0 });
  const tracks = [front, back];
  const track = new THREE.Group();
  track.add(front, back);
  group.add(track);
  const frontIdx = [2, 3, 4, 5, 6];

  const all = [...chapters.slice(0, 4), sb, ...chapters.slice(4)];
  const nodes = all.map((ev, i) => {
    const isSun = ev === sb;
    const r = isSun ? R_SUN : R;
    const fi = frontIdx.indexOf(i);
    const ang = fi >= 0 ? deg(FRONT[fi]) : deg(BACK[[7, 0, 1].indexOf(i)]);
    const onBack = fi < 0;
    const f = onBack ? 1 : (ang + ARC.span) / (2 * ARC.span);
    const trackT = onBack ? (((ang / deg(1)) + 360) % 360 - BACK_SPAN[0]) / (BACK_SPAN[1] - BACK_SPAN[0]) : (ang + FR) / (2 * FR);
    const g = new THREE.Group();
    placeAt(ang, g.position);
    g.lookAt(EYE);

    const inner = new THREE.Group();
    g.add(inner);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 7, r * 7),
      registerGlow(new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x9fc2e6, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }))
    );
    glow.position.z = -r * 1.2;

    const body = new THREE.Group();
    const logoTex = logos[ev.id];
    logoTex.anisotropy = 8;
    logoTex.center.set(0.5, 0.5);
    logoTex.repeat.setScalar(1 / 0.9);
    logoTex.rotation = LOGO_TURN;
    const faceMat = new THREE.MeshStandardMaterial({ map: logoTex, emissiveMap: logoTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 1, metalness: 0, color: 0x8a8a8a });
    const rimMat = new THREE.MeshStandardMaterial({ color: SILVER, roughness: 0.22, metalness: 0.95, emissive: 0x20324a, emissiveIntensity: 0.4 });
    const coin = new THREE.Mesh(coinGeo, [rimMat, faceMat, rimMat]);
    coin.scale.set(r, r, r);
    const bezel = new THREE.Mesh(rimGeo, rimMat);
    bezel.scale.setScalar(r * 0.985);
    bezel.position.z = 0.0;
    const bezelB = bezel.clone();
    const turn = new THREE.Group();
    turn.add(coin);
    bezel.position.z = 0.1 * r;
    bezelB.position.z = -0.1 * r;
    turn.add(bezel, bezelB);
    body.add(turn);
    const planet = coin;

    const orbit = new THREE.Group();
    orbit.rotation.x = 0.5;
    const spinners = [];
    const cfg = ev.planet || {};
    let ringHolder = null;
    if (cfg.ring) {
      ringHolder = new THREE.Group();
      ringHolder.rotation.set(0, 0, cfg.ring.tilt);
      const ring = makeRing(cfg.ring.a * r, cfg.ring.b * r, SILVER);
      ring.rotation.x = -Math.PI / 2 + 0.38;
      ringHolder.add(ring);
      body.add(ringHolder);
      spinners.push(ring);
    }
    const moons = (cfg.moons || []).map((m, k) => {
      const holder = new THREE.Group();
      holder.rotation.set(0.5, 0, m.tilt);
      const mesh = moonMesh(m.c || (k % 2 ? [ev.theme[1], ev.theme[0]] : ev.theme));
      mesh.scale.setScalar(m.s * r);
      holder.add(mesh);
      body.add(holder);
      return { holder, mesh, d: m.d * r, v: m.v, phase: m.phase ?? k * 2.4 };
    });

    const ringW = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    ringW.position.z = 0.003;
    const dwell = new THREE.Mesh(new THREE.RingGeometry(r * 1.32, r * 1.4, 72), progressRingMaterial(0xff7a1a));
    dwell.position.z = 0.004;
    const ringBase = new THREE.Mesh(new THREE.RingGeometry(r * 1.24, r * 1.27, 72), new THREE.MeshBasicMaterial({ color: white, transparent: true, opacity: 0.0, toneMapped: false, depthWrite: false }));
    ringBase.position.z = 0.002;
    inner.add(glow, body, ringW, ringBase, dwell);

    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.52 * (220 / 768)),
      new THREE.MeshBasicMaterial({ map: nodeLabelTexture(ev.kicker, ev.title), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
    );
    const labelY0 = -(r * 2.2 + 0.07);
    label.position.y = labelY0;
    g.add(label);

    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hit.scale.set(r * 2.6, r * 2.6, 1);
    g.add(hit);

    group.add(g);
    inner.scale.setScalar(0.0001);
    return {
      ev, f, ph: i * 0.37, trackT, onBack, g, inner, glow, body, disc: planet, planet, turn, ring: ringBase, ringW, dwell, label, labelY0, hit, spinners, moons, r, isSun,
      hover: 0, act: 0, pop: 0, labelPop: 0, active: false, hovered: false, spin: Math.random() * 6, wave: 1, boost: 0, wasActive: false, flip: 0, flipT: 1,
    };
  });

  const gapList = [[], []];
  for (const nd of nodes) {
    const len = nd.onBack ? ARC.r * deg(BACK_SPAN[1] - BACK_SPAN[0]) : ARC.r * 2 * FR;
    gapList[nd.onBack ? 1 : 0].push(new THREE.Vector2(nd.trackT, (nd.r * 1.08) / len));
  }
  tracks.forEach((tr, k) => gapList[k].forEach((v, i) => tr.material.uniforms.uGaps.value[i].copy(v)));

  const hint = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62 * (150 / 1024)),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  );
  arcPoint(0.5, hint.position);
  hint.position.y -= 0.7;
  hint.lookAt(EYE);
  group.add(hint);
  let hintTarget = 0;
  let hintOpacity = 0;
  let hintXr = false;
  function setHintText(xr) {
    hintXr = xr;
    const old = hint.material.map;
    hint.material.map = hintTexture(
      xr ? ['LOOK AT A CHAPTER  ·  HOLD YOUR GAZE', 'OR POINT WITH THE CONTROLLER AND PULL THE TRIGGER'] : ['CLICK A CHAPTER TO OPEN IT', 'DRAG TO LOOK AROUND  ·  360°']
    );
    hint.material.needsUpdate = true;
    if (old) old.dispose();
  }
  setHintText(false);

  return {
    group,
    nodes,
    track,
    hint,
    setHintText,
    refreshTheme() {
      const t = theme.current;
      for (const tr of tracks) tr.material.uniforms.uBase.value.set(...t.track);
      for (const nd of nodes) {
        const old = nd.label.material.map;
        nd.label.material.map = nodeLabelTexture(nd.ev.kicker, nd.ev.title);
        nd.label.material.needsUpdate = true;
        old.dispose();
      }
      setHintText(hintXr);
    },
    showHint(v) {
      hintTarget = v ? 1 : 0;
    },
    setIntro(t, start, dur) {
      const s = seg(t, start, start + dur);
      const reveal = ease.inOutSine(s);
      const lead = (FR - ARC.span) / (2 * FR);
      front.material.uniforms.uReveal.value = reveal >= 0.999 ? 1 : lead + reveal * (1 - 2 * lead);
      back.material.uniforms.uReveal.value = reveal;
      for (const nd of nodes) {
        const at = start + (dur * Math.acos(1 - 2 * nd.f)) / Math.PI;
        nd.pop = ease.outBack(seg(t, at - 0.05, at + 0.55), 2.2);
        nd.labelPop = ease.outCubic(seg(t, at + 0.15, at + 0.75));
      }
      return reveal;
    },
    setActive(id) {
      for (const nd of nodes) nd.active = nd.ev.id === id;
      const a = nodes.find((nd) => nd.active);
      front.material.uniforms.uActive.value = a && !a.onBack ? a.trackT : -1;
      back.material.uniforms.uActive.value = a && a.onBack ? a.trackT : -1;
    },
    nodeWorldPos(id, target = new THREE.Vector3()) {
      const nd = nodes.find((x) => x.ev.id === id);
      return nd.planet.getWorldPosition(target);
    },
    update(dt, time) {
      for (const tr of tracks) tr.material.uniforms.uTime.value = time;
      hintOpacity = damp(hintOpacity, hintTarget, 4, dt);
      hint.material.opacity = hintOpacity * (0.75 + 0.25 * Math.sin(time * 2.2));
      hint.visible = hintOpacity > 0.01;
      for (const nd of nodes) {
        nd.hover = damp(nd.hover, nd.hovered ? 1 : 0, 12, dt);
        nd.act = damp(nd.act, nd.active ? 1 : 0, 8, dt);
        if (nd.active && !nd.wasActive) {
          nd.flipT = 0;
          nd.wave = 0;
          nd.boost = 1;
        }
        nd.wasActive = nd.active;
        nd.boost = damp(nd.boost, 0, 1.6, dt);
        if (nd.flipT < 1) {
          nd.flipT = Math.min(1, nd.flipT + dt / 1.1);
          nd.flip = ease.inOutCubic(nd.flipT) * Math.PI * 2;
        }
        nd.wave = Math.min(1, nd.wave + dt * 0.9);
        const speed = 1 + 0.9 * nd.hover + 1.8 * nd.act + 6 * nd.boost;
        nd.spin += dt * 0.35 * speed;
        nd.turn.rotation.y = Math.sin(nd.spin * 0.9) * 0.3 + nd.flip;
        for (const sp of nd.spinners) sp.rotation.z += dt * 0.25 * speed;
        for (const m of nd.moons) {
          const a = time * m.v * speed * 0.7 + m.phase;
          m.mesh.position.set(Math.cos(a) * m.d, 0, Math.sin(a) * m.d);
        }
        const breathe = nd.active ? Math.sin(time * 3) * 0.015 : 0;
        const s = Math.max(0.0001, nd.pop * (1 + 0.14 * nd.hover + 0.1 * nd.act + 0.18 * nd.boost + breathe));
        nd.inner.scale.setScalar(s);
        nd.body.position.y = Math.sin(time * 0.9 + nd.ph * 9) * 0.006 * nd.pop;
        nd.turn.rotation.x = Math.sin(time * 0.7 + nd.ph * 7) * 0.08;
        nd.glow.material.opacity = nd.pop * (0.16 + 0.5 * nd.hover + 0.4 * nd.act + 0.5 * nd.boost);
        nd.ring.material.color.copy(white).lerp(orange, Math.max(nd.hover, nd.act));
        nd.ring.material.opacity = 0.7 * Math.max(nd.hover, nd.act);
        const w = nd.wave;
        nd.ringW.visible = w < 1;
        nd.ringW.scale.setScalar(nd.r * (1.3 + 5.5 * ease.outCubic(w)));
        nd.ringW.material.opacity = (1 - w) * 0.85;
        nd.label.material.opacity = nd.labelPop * (0.72 + 0.28 * Math.max(nd.hover, nd.act));
        nd.label.position.y = nd.labelY0 - 0.014 * nd.hover;
        nd.label.visible = nd.labelPop > 0.001;
      }
    },
  };
}
