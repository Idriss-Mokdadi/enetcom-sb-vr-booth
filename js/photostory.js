import * as THREE from 'three';
import { GROUPS } from './groups.generated.js';
import { canvasTexture } from './textures.js';
import { ease, seg, lerp, clamp } from './util.js';

const N = GROUPS.length;
const ROWS = 3;
const COLS = Math.max(6, Math.ceil(N / ROWS));
const CELLS = COLS * ROWS;
const MAX_CELLS = 48;
const KNOB = 0.24;
const THICK = 0.035;
const CARD_W = 1.45;
const CARD_HMAX = 1.15;
const KN = [[0, 26, -90], [0.32, 6, -12], [0.8, 2.6, -6], [1, 0, -22]];
const RING_SCALE = 0.4;
const RING_R = 1.6;
const RING_D = 3.2;
const LOGO_D = 6.4;
const LOGO_SMALL = 0.55;
const LOGO_HOME = new THREE.Vector3(0, 1.72, -4.2);
const UP = new THREE.Vector3(0, 1, 0);
const PI = Math.PI;
const TRAVEL = PI;
const FINAL = 0;
const V = THREE.Vector3;

function travelZ(u) {
  let i = 0;
  while (i < KN.length - 2 && u > KN[i + 1][0]) i++;
  const [u0, z0, m0] = KN[i];
  const [u1, z1, m1] = KN[i + 1];
  const h = u1 - u0;
  const s = clamp((u - u0) / h, 0, 1);
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * z0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * z1 + (s3 - s2) * h * m1;
}

function rng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function edgePath(path, ax, ay, bx, by, sign) {
  if (!sign) {
    path.lineTo(bx, by);
    return;
  }
  const dx = bx - ax;
  const dy = by - ay;
  const P = (u, v) => [ax + dx * u + dy * sign * v, ay + dy * u - dx * sign * v];
  const k = KNOB / 0.29;
  path.lineTo(...P(0.36, 0));
  path.bezierCurveTo(...P(0.4, 0.02 * k), ...P(0.44, 0.1 * k), ...P(0.39, 0.16 * k));
  path.bezierCurveTo(...P(0.34, 0.23 * k), ...P(0.42, 0.29 * k), ...P(0.5, 0.29 * k));
  path.bezierCurveTo(...P(0.58, 0.29 * k), ...P(0.66, 0.23 * k), ...P(0.61, 0.16 * k));
  path.bezierCurveTo(...P(0.56, 0.1 * k), ...P(0.6, 0.02 * k), ...P(0.64, 0));
  path.lineTo(bx, by);
}

function pieceShape(col, row, aspect, hEdge, vEdge) {
  const w = 0.5;
  const h = aspect / 2;
  const top = row < ROWS - 1 ? hEdge[row + 1][col] : 0;
  const bottom = row > 0 ? -hEdge[row][col] : 0;
  const right = col < COLS - 1 ? vEdge[row][col + 1] : 0;
  const left = col > 0 ? -vEdge[row][col] : 0;
  const path = new THREE.Path();
  path.moveTo(-w, -h);
  edgePath(path, -w, -h, w, -h, bottom);
  edgePath(path, w, -h, w, h, right);
  edgePath(path, w, h, -w, h, top);
  edgePath(path, -w, h, -w, -h, left);
  const pts = path.getSpacedPoints(180).map((p) => new THREE.Vector2(-p.x, p.y));
  pts.pop();
  return new THREE.Shape(pts.reverse());
}

const capVert = /* glsl */ `
  varying vec2 vXY;
  varying float vNz;
  varying vec3 vN;
  void main() {
    vXY = position.xy;
    vNz = normal.z;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const capFrag = /* glsl */ `
  uniform sampler2D uPhoto, uLogo;
  uniform vec4 uBB, uCrop, uCell, uBox;
  uniform float uSat, uOpacity, uDim, uBack;
  varying vec2 vXY;
  varying float vNz;
  varying vec3 vN;
  void main() {
    vec3 col;
    float a = uOpacity;
    float lit = 0.8 + 0.2 * max(dot(normalize(vN), normalize(vec3(0.25, 0.55, 0.8))), 0.0);
    if (vNz > 0.5) {
      vec2 p = (vXY - uBB.xy) / uBB.zw;
      col = texture2D(uPhoto, uCrop.xy + p * uCrop.zw).rgb;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l) * vec3(0.93, 0.96, 1.0), col, uSat) * lit;
    } else if (vNz < -0.5) {
      vec2 lp = vec2(uCell.x - vXY.x * uCell.z, uCell.y + vXY.y * uCell.z);
      vec2 uv = (lp - uBox.xy) / uBox.zw;
      vec4 L = texture2D(uLogo, clamp(uv, 0.0, 1.0));
      L *= step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      vec3 logoCol = L.rgb / max(L.a, 0.001);
      #ifdef TONE_MAPPING
        logoCol = toneMapping(logoCol);
      #endif
      logoCol = mix(vec3(dot(logoCol, vec3(0.299, 0.587, 0.114)) * 0.5 + 0.03), logoCol, uBack);
      col = mix(vec3(0.028, 0.06, 0.12) * lit, logoCol, L.a);
      a *= mix(0.82, 1.0, L.a);
    } else {
      col = vec3(0.86, 0.83, 0.77) * lit;
    }
    gl_FragColor = vec4(col * uDim, a);
    #include <colorspace_fragment>
  }
`;

function maskPatch(mat, u, additive) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec3 vWPos;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader =
      `uniform float uFill[${MAX_CELLS}]; uniform vec4 uBox; uniform vec2 uGrid; uniform mat4 uToRoot; uniform float uGlint; varying vec3 vWPos;\n` +
      s.fragmentShader.replace(
        '#include <dithering_fragment>',
        `{
          vec3 lp = (uToRoot * vec4(vWPos, 1.0)).xyz;
          vec2 g = clamp(floor((lp.xy - uBox.xy) / uBox.zw * uGrid), vec2(0.0), uGrid - 1.0);
          float f = uFill[int(g.y) * int(uGrid.x) + int(g.x)];
          float l = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 grey = ${additive ? 'vec3(0.0)' : 'vec3(l * 0.5 + 0.03)'};
          gl_FragColor.rgb = mix(grey, gl_FragColor.rgb, f) + uGlint * f * vec3(1.0, 0.75, 0.5) * 0.3;
        }
        #include <dithering_fragment>`
      );
  };
  mat.needsUpdate = true;
}

function captionTexture(title, year) {
  return canvasTexture(1024, 96, (g, w, h) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 54px Montserrat';
    g.fillStyle = '#0d2a55';
    g.fillText(title, w / 2 - 70, h / 2 + 3);
    const tw = g.measureText(title).width;
    g.font = '600 46px Montserrat';
    g.fillStyle = '#e8650f';
    g.fillText(String(year), w / 2 + tw / 2 - 10 + 40, h / 2 + 3);
  });
}

export function createPhotoStory({ world, camera, logo, story, renderer, scene }) {
  const loader = new THREE.TextureLoader();
  const textures = new Array(N);
  let loaded = false;
  Promise.all(
    GROUPS.map(
      (it, i) =>
        new Promise((res) =>
          loader.load(
            it.file,
            (t) => {
              t.colorSpace = THREE.SRGBColorSpace;
              t.anisotropy = 4;
              textures[i] = t;
              res();
            },
            undefined,
            () => res()
          )
        )
    )
  ).then(() => (loaded = true));

  const enabled = new URLSearchParams(location.search).get('photos') !== 'off';

  const group = new THREE.Group();
  group.visible = false;
  world.add(group);


  const dustN = 200;
  const dustPos = new Float32Array(dustN * 3);
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3)),
    new THREE.PointsMaterial({ color: 0xcfe0f5, size: 0.03, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  );
  dust.frustumCulled = false;
  group.add(dust);
  const dustSeed = [];
  {
    const r = rng(11);
    for (let i = 0; i < dustN; i++) {
      const a = r() * Math.PI * 2;
      const rad = lerp(1.8, 7, r());
      dustSeed.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.6, z: lerp(-2, 30, r()) });
    }
  }

  const eye = new V(0, 1.6, 0);
  const eyeW = new V();
  const base = { pos: new V(), rotY: 0 };
  const tmp = new V();
  const tmp2 = new V();
  const tmp3 = new V();

  let logoTex = null;
  let box = null;
  let coverage = null;
  let pieces = [];
  let swapped = [];
  let maskU = null;
  let sch = null;
  let state = null;
  let spin = 0;
  let pre = false;

  function setSpin(phi) {
    spin = phi;
    world.rotation.y = base.rotY + phi;
    tmp.copy(base.pos).sub(eyeW).applyAxisAngle(UP, phi);
    world.position.set(eyeW.x + tmp.x, base.pos.y, eyeW.z + tmp.z);
    world.updateMatrixWorld(true);
  }

  function capture() {
    camera.getWorldPosition(eyeW);
    base.pos.copy(world.position);
    base.rotY = world.rotation.y;
  }

  function at(phi, x, y, z, out = new V()) {
    return out.set(x, y, z).applyAxisAngle(UP, -phi).add(eye);
  }

  function renderLogo() {
    const parent = logo.root.parent;
    const saved = { pos: logo.root.position.clone(), rot: logo.root.rotation.clone(), scale: logo.root.scale.clone() };
    const pc = logo.printClip.clone();
    const cc = logo.clip.clone();
    const halo = logo.halo.material.opacity;
    const glow = logo.swooshGlow.material.opacity;
    logo.resetPieces();
    logo.swoosh.visible = true;
    logo.printClip.set(new V(0, -1, 0), 1e5);
    logo.clip.set(new V(-1, 0, 0), 1e5);
    logo.halo.material.opacity = 0;
    logo.swooshGlow.material.opacity = 0;

    const tmpScene = new THREE.Scene();
    tmpScene.environment = scene.environment;
    tmpScene.environmentIntensity = scene.environmentIntensity;
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(2.5, 2.8, 6.2);
    const rim = new THREE.DirectionalLight(0xff8a3a, 1.6);
    rim.position.set(-4, 0.8, -4.8);
    tmpScene.add(new THREE.HemisphereLight(0x9cc4f0, 0x081a30, 0.7), key, rim, logo.root);
    logo.root.position.set(0, 0, 0);
    logo.root.rotation.set(0, 0, 0);
    logo.root.scale.set(1, 1, 1);
    tmpScene.updateMatrixWorld(true);
    box = new THREE.Box3();
    for (const o of [...logo.pieces, logo.swoosh]) box.expandByObject(o);
    box.min.x -= 0.02;
    box.min.y -= 0.02;
    box.max.x += 0.02;
    box.max.y += 0.02;
    const size = box.getSize(new V());
    const cam = new THREE.OrthographicCamera(box.min.x, box.max.x, box.max.y, box.min.y, 0.1, 30);
    cam.position.set(0, 0, 10);

    const W = 2048;
    const H = Math.round((W * size.y) / size.x);
    if (logoTex) logoTex.dispose();
    logoTex = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
    const SW = COLS * 16;
    const SH = ROWS * 16;
    const small = new THREE.WebGLRenderTarget(SW, SH);
    const xr = renderer.xr.enabled;
    const prevTarget = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const clearA = renderer.getClearAlpha();
    renderer.xr.enabled = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(logoTex);
    renderer.clear();
    renderer.render(tmpScene, cam);
    renderer.setRenderTarget(small);
    renderer.clear();
    renderer.render(tmpScene, cam);
    const px = new Uint8Array(SW * SH * 4);
    renderer.readRenderTargetPixels(small, 0, 0, SW, SH, px);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(clear, clearA);
    renderer.xr.enabled = xr;
    small.dispose();
    coverage = new Array(CELLS).fill(0);
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) coverage[Math.floor(y / 16) * COLS + Math.floor(x / 16)] += px[(y * SW + x) * 4 + 3] / 255;

    parent.add(logo.root);
    logo.root.position.copy(saved.pos);
    logo.root.rotation.copy(saved.rot);
    logo.root.scale.copy(saved.scale);
    logo.printClip.copy(pc);
    logo.clip.copy(cc);
    logo.halo.material.opacity = halo;
    logo.swooshGlow.material.opacity = glow;
  }

  function patchLogo() {
    const size = box.getSize(new V());
    maskU = {
      uFill: { value: new Float32Array(MAX_CELLS) },
      uBox: { value: new THREE.Vector4(box.min.x, box.min.y, size.x, size.y) },
      uGrid: { value: new THREE.Vector2(COLS, ROWS) },
      uToRoot: { value: new THREE.Matrix4() },
      uGlint: { value: 0 },
    };
    const clones = new Map();
    logo.root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const orig = mesh.material;
      const arr = Array.isArray(orig) ? orig : [orig];
      if (arr.some((m) => m.isShaderMaterial)) return;
      const list = arr.map((m) => {
        if (!clones.has(m)) {
          const c = m.clone();
          c.clippingPlanes = null;
          const add = m.blending === THREE.AdditiveBlending;
          maskPatch(c, maskU, add);
          c.customProgramCacheKey = () => 'photoMask' + (add ? 'A' : 'S');
          clones.set(m, c);
        }
        return clones.get(m);
      });
      swapped.push({ mesh, orig });
      mesh.material = Array.isArray(orig) ? list : list[0];
    });
    swapped.clones = [...clones.values()];
  }

  function restoreLogo() {
    for (const s of swapped) s.mesh.material = s.orig;
    if (swapped.clones) for (const c of swapped.clones) c.dispose();
    swapped = [];
  }

  function makePieces() {
    const size = box.getSize(new V());
    const cw = size.x / COLS;
    const ch = size.y / ROWS;
    const aspect = ch / cw;
    const r = rng(77);
    const hEdge = [];
    const vEdge = [];
    for (let y = 0; y <= ROWS; y++) hEdge.push(Array.from({ length: COLS }, () => (r() < 0.5 ? 1 : -1)));
    for (let y = 0; y < ROWS; y++) vEdge.push(Array.from({ length: COLS + 1 }, () => (r() < 0.5 ? 1 : -1)));

    const count = Math.min(N, CELLS);
    const cells = [...Array(CELLS).keys()].sort((a, b) => coverage[b] - coverage[a]).slice(0, count);
    const order = [...cells].sort((a, b) => ((a * 7919) % 23) - ((b * 7919) % 23));
    const bbW = 1 + 2 * KNOB * aspect;
    const bbH = aspect + 2 * KNOB;
    const out = [];
    for (let k = 0; k < count; k++) {
      const cell = order[k];
      const col = cell % COLS;
      const row = Math.floor(cell / COLS);
      const geo = new THREE.ExtrudeGeometry(pieceShape(col, row, aspect, hEdge, vEdge), { depth: THICK, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 4 });
      geo.translate(0, 0, -THICK / 2);
      const it = GROUPS[k];
      const ia = it.w / it.h;
      const ba = bbW / bbH;
      const crop = ia > ba ? [(1 - ba / ia) / 2, 0, ba / ia, 1] : [0, (1 - ia / ba) / 2, 1, ia / ba];
      const cx = box.min.x + (col + 0.5) * cw;
      const cy = box.min.y + (row + 0.5) * ch;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uPhoto: { value: textures[k] },
          uLogo: { value: logoTex.texture },
          uBB: { value: new THREE.Vector4(-bbW / 2, -bbH / 2, bbW, bbH) },
          uCrop: { value: new THREE.Vector4(...crop) },
          uCell: { value: new THREE.Vector4(cx, cy, cw, 0) },
          uBox: { value: maskU.uBox.value },
          uSat: { value: 1 },
          uOpacity: { value: 1 },
          uDim: { value: 1 },
          uBack: { value: 0 },
        },
        vertexShader: capVert,
        fragmentShader: capFrag,
        transparent: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      group.add(mesh);
      let cwid = CARD_W;
      let chei = CARD_W / ia;
      if (chei > CARD_HMAX) {
        chei = CARD_HMAX;
        cwid = chei * ia;
      }
      const card = new THREE.Group();
      const cardMats = [
        new THREE.MeshBasicMaterial({ color: 0xf3f0e9, transparent: true, toneMapped: false }),
        new THREE.MeshBasicMaterial({ map: textures[k], transparent: true, toneMapped: false }),
        new THREE.MeshBasicMaterial({ map: captionTexture(it.title, it.year), transparent: true, depthWrite: false, toneMapped: false }),
      ];
      const frame = new THREE.Mesh(new THREE.PlaneGeometry(cwid + 0.07, chei + 0.24), cardMats[0]);
      frame.position.set(0, -0.085, -0.004);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(cwid, chei), cardMats[1]);
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(cwid, 1.3), Math.min(cwid, 1.3) * (96 / 1024)), cardMats[2]);
      cap.position.set(0, -chei / 2 - 0.1, 0.002);
      pic.renderOrder = 1;
      cap.renderOrder = 2;
      card.add(frame, pic, cap);
      card.visible = false;
      group.add(card);
      const pr = rng(900 + k * 13);
      const side = k % 2 === 0 ? -1 : 1;
      out.push({
        k, cell, mesh, mat, cx, cy, cw, side, card, cardMats,
        flyS: CARD_W / bbW,
        nearX: side * lerp(0.95, 1.1, pr()),
        passX: side * lerp(1.25, 1.4, pr()),
        passY: lerp(-0.12, 0.18, pr()),
        startX: side * lerp(1.8, 3.0, pr()),
        startY: lerp(-0.4, 1.2, pr()),
        roll: (pr() - 0.5) * 0.12,
      });
    }
    return out;
  }

  function schedule() {
    const travel = [];
    const n = pieces.length;
    let t = 1.2;
    for (let k = 0; k < n; k++) {
      const u = k / Math.max(1, n - 1);
      const dur = lerp(7.0, 5.6, ease.inOutSine(u));
      travel.push({ launch: t, dur });
      t += lerp(1.75, 1.05, ease.inOutSine(u));
    }
    const last = travel[n - 1];
    const lastPass = last.launch + last.dur;
    const turn = [lastPass - 0.25, lastPass + 3.85];
    const fills = [];
    let f = turn[1] + 1.0;
    for (let j = 0; j < n; j++) {
      const u = j / Math.max(1, n - 1);
      fills.push({ at: f, fly: lerp(0.95, 0.62, u) });
      f += lerp(0.5, 0.11, ease.outCubic(u));
    }
    const lastLand = fills[n - 1].at + fills[n - 1].fly;
    const complete = lastLand + 0.6;
    const approach = [complete + 0.5, complete + 2.2];
    return { travel, lastPass, turn, fills, complete, approach, end: approach[1] + 0.05 };
  }

  function begin() {
    state = { t: 0, started: false, said: {} };
    story.cameo(true);
  }

  function start() {
    if (!pre) {
      capture();
      setSpin(PI);
    }
    world.updateMatrixWorld(true);
    eye.copy(world.worldToLocal(eyeW.clone()));
    eye.y = clamp(eye.y, 1.1, 1.9);
    renderLogo();
    patchLogo();
    pieces = makePieces();
    sch = schedule();
    logo.root.visible = true;
    group.visible = true;
    state.started = true;
    state.flipped = true;
    story.cameoTo(at(PI, -1.3, -0.95, -1.1, tmp), { turn: 0.55 - PI, k: 2.2 });
  }

  function say(key, t0, mood, line) {
    if (state.t >= t0 && !state.said[key]) {
      state.said[key] = true;
      story.say(mood, line);
    }
  }

  function ringSlot(p, t, out) {
    const a = PI / 2 + (p.k / pieces.length) * PI * 2 + t * 0.06;
    return at(FINAL, Math.cos(a) * RING_R, 0.05 + Math.sin(a) * RING_R * 0.92, -RING_D, out);
  }

  function placeLogo(t) {
    const a = ease.inOutCubic(seg(t, ...sch.approach));
    logo.root.position.lerpVectors(at(FINAL, 0, 0.12, -LOGO_D, tmp3), LOGO_HOME, a);
    logo.root.scale.setScalar(lerp(LOGO_SMALL, 1, a));
    logo.root.rotation.set(0, 0, 0);
    logo.root.updateMatrixWorld(true);
    maskU.uToRoot.value.copy(logo.root.matrixWorld).invert();
  }

  function setLook(p, sat, opacity, dim = 1) {
    p.mat.uniforms.uSat.value = sat;
    p.mat.uniforms.uOpacity.value = opacity;
    p.mat.uniforms.uDim.value = dim;
  }

  function cellTarget(p, out) {
    out.set(p.cx, p.cy, box.max.z + (THICK / 2) * p.cw + 0.004);
    logo.root.localToWorld(out);
    return world.worldToLocal(out);
  }

  function bezier(P0, P1, P2, P3, e, out) {
    const a = 1 - e;
    const w0 = a * a * a;
    const w1 = 3 * a * a * e;
    const w2 = 3 * a * e * e;
    const w3 = e * e * e;
    return out.set(
      w0 * P0.x + w1 * P1.x + w2 * P2.x + w3 * P3.x,
      w0 * P0.y + w1 * P1.y + w2 * P2.y + w3 * P3.y,
      w0 * P0.z + w1 * P1.z + w2 * P2.z + w3 * P3.z
    );
  }

  const P0 = new V();
  const P1 = new V();
  const P2 = new V();
  const ring = new V();

  function updatePiece(p, t) {
    const tr = sch.travel[p.k];
    const fl = sch.fills[p.k];
    const m = p.mesh;
    const c = p.card;
    if (t < tr.launch || !state.flipped) {
      m.visible = false;
      c.visible = false;
      return;
    }
    const tPass = tr.launch + tr.dur;
    if (t < tPass + 0.4) {
      const u = (t - tr.launch) / tr.dur;
      const z = u <= 1 ? travelZ(u) : -(t - tPass) * 3.2;
      const a = ease.inOutSine(seg(26 - z, 0, 20));
      const x = lerp(p.startX, p.nearX, a) + (p.passX - p.nearX) * ease.inOutSine(seg(6 - z, 0, 6));
      at(TRAVEL, x, lerp(p.startY, p.passY, a), -z, c.position);
      c.visible = true;
      c.lookAt(eyeW);
      c.rotateZ(p.roll + 0.02 * Math.sin(t * 0.7 + p.k));
      const o = seg(26 - z, 0, 3.5) * (1 - seg(t, tPass, tPass + 0.4));
      for (const mt of p.cardMats) mt.opacity = o;
    } else c.visible = false;
    if (t < tPass) {
      m.visible = false;
      return;
    }
    m.visible = true;
    ringSlot(p, t, ring);
    if (t < fl.at) {
      const fu = seg(t, tPass, tPass + 2.1);
      const e = ease.outCubic(fu);
      at(TRAVEL, p.passX, p.passY, 0, P0);
      at(TRAVEL, p.passX * 0.95, p.passY, 1.6, P1);
      P2.copy(ring).add(tmp.set(0, 0, 0.9));
      bezier(P0, P1, P2, ring, e, m.position);
      const turnU = ease.inOutSine(seg(fu, 0.1, 0.85));
      m.rotation.set(0, PI + PI * turnU, p.roll * (1 - turnU) + 0.025 * Math.sin(t * 1.1 + p.k));
      m.scale.setScalar(lerp(p.flyS, RING_SCALE, ease.inOutCubic(seg(fu, 0.05, 0.9))));
      setLook(p, 1 - ease.inOutSine(seg(fu, 0, 0.3)), seg(t, tPass, tPass + 0.4), lerp(1, 0.88, fu));
      return;
    }
    if (!p.from) p.from = { pos: m.position.clone(), roll: m.rotation.z, s: m.scale.x };
    const land = fl.at + fl.fly;
    const target = cellTarget(p, tmp2);
    const sCell = p.cw * logo.root.scale.x;
    if (t < land) {
      const u = seg(t, fl.at, land);
      const e = ease.inOutCubic(u);
      m.position.lerpVectors(p.from.pos, target, e);
      m.position.y += Math.sin(PI * u) * 0.3;
      m.position.z += Math.sin(PI * u) * 0.5;
      const flip = ease.inOutSine(seg(u, 0.12, 0.88));
      m.rotation.set(0, 2 * PI + PI * flip, p.from.roll * (1 - flip));
      m.scale.setScalar(lerp(p.from.s, sCell, ease.inOutCubic(seg(u, 0, 0.9))));
      setLook(p, ease.inOutSine(seg(u, 0, 0.5)), 1, lerp(0.88, 1, u));
      p.mat.uniforms.uBack.value = ease.inOutSine(seg(u, 0.35, 0.95));
      return;
    }
    const sink = ease.inCubic(seg(t, land + 0.12, land + 0.5));
    m.position.copy(target);
    m.position.z -= 0.025 * sink * logo.root.scale.x;
    m.rotation.set(0, 3 * PI, 0);
    p.mat.uniforms.uBack.value = 1;
    m.scale.setScalar(sCell * (1 + 0.05 * Math.sin(PI * seg(t, land, land + 0.14))));
    setLook(p, 1, 1 - seg(t, land + 0.2, land + 0.5), 1);
    maskU.uFill.value[p.cell] = ease.inOutSine(seg(t, land + 0.06, land + 0.4));
    if (t > land + 0.55) m.visible = false;
  }

  function update(dt) {
    if (!state) return false;
    if (!state.started) {
      if (!loaded) return false;
      start();
    }
    state.t += dt;
    const t = state.t;

    if (t < sch.turn[0]) setSpin(PI);
    else {
      const u = ease.inOutSine(seg(t, ...sch.turn));
      setSpin(u >= 1 ? 0 : PI + PI * u);
      if (!state.flewToPlug) story.cameoTo(at(spin, -1.3, -0.95, -1.1, tmp), { turn: 0.55 - spin, hard: true });
    }

    say('a', 0.1, 'surprised', 'Wait... something is coming!');
    say('b', 6.5, 'laugh', "It's us! Our crowds!");
    say('c', sch.lastPass - 2.5, 'cheer', 'Thirteen years of us!');
    say('d', sch.turn[0] + 0.5, 'point', "Look... they're all gathering!");
    say('e', sch.fills[2].at, 'proud', 'Every crowd is a piece of our logo.');

    dust.material.opacity = 0.5 * seg(t, 1.3, 2.4) * (1 - seg(t, sch.lastPass - 0.5, sch.lastPass + 1.0));
    dust.visible = dust.material.opacity > 0.001 && state.flipped;
    if (dust.visible) {
      const v = lerp(4, 9, seg(t, 2, sch.lastPass - 3)) * dt;
      for (let i = 0; i < dustN; i++) {
        const d = dustSeed[i];
        d.z -= v;
        if (d.z < -2) d.z += 32;
        at(TRAVEL, d.x, d.y, -d.z, tmp);
        dustPos.set([tmp.x, tmp.y, tmp.z], i * 3);
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }

    if (state.flipped) placeLogo(t);
    for (const p of pieces) updatePiece(p, t);

    if (t > sch.complete - 0.3) {
      const v = maskU.uFill.value;
      const k = ease.inOutSine(seg(t, sch.complete - 0.3, sch.complete + 0.2));
      for (let i = 0; i < CELLS; i++) v[i] = Math.max(v[i], k);
      maskU.uGlint.value = Math.sin(PI * seg(t, sch.complete - 0.1, sch.complete + 0.9)) * 0.8;
    }

    if (!state.flewToPlug && t > sch.approach[0] + 0.2) {
      state.flewToPlug = true;
      story.say('fly', '');
      story.cameoTo(tmp.set(1.65, 1.3, -3.75), { turn: 0, k: 2.6 });
    }

    if (t >= sch.end) {
      end();
      return true;
    }
    return false;
  }

  function cleanup() {
    for (const p of pieces) {
      group.remove(p.mesh, p.card);
      p.mesh.geometry.dispose();
      p.mat.dispose();
      p.card.traverse((o) => o.geometry && o.geometry.dispose());
      for (const mt of p.cardMats) {
        if (mt.map && mt.map !== textures[p.k]) mt.map.dispose();
        mt.dispose();
      }
    }
    pieces = [];
    dust.material.opacity = 0;
    group.visible = false;
    restoreLogo();
    if ((state && state.started) || pre) setSpin(0);
    pre = false;
    logo.root.visible = true;
    logo.root.position.copy(LOGO_HOME);
    logo.root.scale.setScalar(1);
    logo.root.rotation.set(0, 0, 0);
  }

  function end() {
    cleanup();
    story.cameo(false);
    state = null;
  }

  return {
    enabled,
    get active() {
      return !!state;
    },
    begin,
    update,
    get spin() {
      return spin;
    },
    seek(t) {
      if (state && state.started) state.t = t;
    },
    get schedule() {
      return sch;
    },
    preSpin(on) {
      if (!enabled || on === pre) return;
      pre = on;
      if (state && state.started) return;
      if (on) {
        capture();
        setSpin(PI);
      } else setSpin(0);
    },
    abort() {
      if (state) end();
      else if (pre) {
        setSpin(0);
        pre = false;
      }
    },
  };
}
