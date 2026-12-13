import * as THREE from 'three';
import { GROUPS } from './groups.generated.js';
import { canvasTexture } from './textures.js';
import { ease, seg, lerp, clamp } from './util.js';

const N = GROUPS.length;
const COLS = 7;
const ROWS = 5;
const CELLS = COLS * ROWS;
const PRINT_H = 1.05;
const RING_SCALE = 0.4;
const PAPER = 0xf3efe6;
const WARM = new THREE.Color(1.0, 0.6, 0.28);
const V = THREE.Vector3;
const RING_X = new THREE.Vector3(1, 0, 0);
const RING_Z = new THREE.Vector3(0, 0, 1);

const HITS = new Set([3, 8, 12, 16, 19]);
const REGION_ORDER = [
  ['building', 1], ['title', 0], ['subtitle', 2], ['title', 5], ['building', 0], ['title', 3], ['subtitle', 6],
  ['title', 7], ['building', 2], ['title', 1], ['subtitle', 0], ['title', 6], ['subtitle', 8], ['title', 2],
  ['subtitle', 4], ['title', 4], ['subtitle', 1], ['subtitle', 9], ['subtitle', 3], ['subtitle', 7], ['subtitle', 5],
];
const SUB_CHUNKS = 10;

function rng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const shardVert = /* glsl */ `
  attribute vec4 aUv;
  varying vec2 vUv;
  void main() {
    vUv = aUv.xy + uv * aUv.zw;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const shardFrag = /* glsl */ `
  uniform sampler2D map;
  uniform float uSat, uOpacity, uDim;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(map, vUv);
    float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    vec3 g = vec3(l) * vec3(0.93, 0.96, 1.0);
    gl_FragColor = vec4(mix(g, c.rgb, uSat) * uDim, uOpacity);
    #include <colorspace_fragment>
  }
`;

function fillPatch(mat, u) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uC = u.uC;
    s.uniforms.uR = u.uR;
    s.uniforms.uFlash = u.uFlash;
    s.uniforms.uEdge = u.uEdge;
    s.vertexShader = 'varying vec3 vWPos;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader =
      'uniform vec3 uC; uniform float uR, uFlash, uEdge; varying vec3 vWPos;\n' +
      s.fragmentShader.replace(
        '#include <dithering_fragment>',
        `{
          float d = distance(vWPos, uC);
          float fill = 1.0 - smoothstep(uR - 0.05, uR, d);
          float l = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 grey = vec3(l * 0.62 + 0.035) * vec3(0.92, 0.95, 1.0);
          float band = smoothstep(uR - 0.11, uR - 0.025, d) * (1.0 - smoothstep(uR - 0.025, uR + 0.01, d)) * step(0.001, uR) * uEdge;
          gl_FragColor.rgb = mix(grey, gl_FragColor.rgb, fill) + band * vec3(1.0, 0.6, 0.28) * 1.6 + uFlash * fill * vec3(1.0, 0.72, 0.45) * 0.55;
        }
        #include <dithering_fragment>`
      );
  };
  mat.needsUpdate = true;
}

function vignetteTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, w * 0.18, w / 2, h / 2, w * 0.72);
    r.addColorStop(0, 'rgba(255,170,110,0)');
    r.addColorStop(0.6, 'rgba(255,150,80,0.35)');
    r.addColorStop(1, 'rgba(255,236,214,0.95)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
}

function yearTexture(year) {
  return canvasTexture(512, 160, (g, w, h) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 108px Montserrat';
    if ('letterSpacing' in g) g.letterSpacing = '18px';
    g.fillStyle = 'rgba(255,196,150,0.95)';
    g.fillText(String(year), w / 2 + 9, h / 2 + 4);
  });
}

export function createPhotoStory({ world, camera, logo, story }) {
  const loader = new THREE.TextureLoader();
  const textures = new Array(N);
  let loaded = false;
  const ready = Promise.all(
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

  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.5),
    new THREE.MeshBasicMaterial({ map: vignetteTexture(), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false })
  );
  flash.position.z = -0.12;
  flash.renderOrder = 9998;
  flash.visible = false;
  camera.add(flash);

  const dustN = 220;
  const dustPos = new Float32Array(dustN * 3);
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustPos, 3)),
    new THREE.PointsMaterial({ color: 0xcfe0f5, size: 0.035, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  );
  dust.frustumCulled = false;
  group.add(dust);
  const dustSeed = [];
  {
    const r = rng(11);
    for (let i = 0; i < dustN; i++) {
      const a = r() * Math.PI * 2;
      const rad = lerp(1.6, 6.5, r());
      dustSeed.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.6, z: lerp(-30, 2, r()) });
    }
  }

  const years = [];
  const yearOf = [];
  GROUPS.forEach((it, i) => {
    if (i === 0 || GROUPS[i - 1].year !== it.year) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4 * (160 / 512)), new THREE.MeshBasicMaterial({ map: yearTexture(it.year), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      group.add(m);
      years.push({ m, first: i });
    }
    yearOf.push(years.length - 1);
  });

  const eye = new V(0, 1.6, 0);
  const tmp = new V();
  const tmp2 = new V();
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const m4 = new THREE.Matrix4();
  const dummy = new THREE.Object3D();
  const facing = new THREE.Object3D();

  let prints = [];
  let regions = [];
  let swapped = [];
  let sch = null;
  let state = null;

  function makePrint(i) {
    const it = GROUPS[i];
    let H = PRINT_H;
    let W = (H * it.w) / it.h;
    if (W > 1.75) {
      H = (H * 1.75) / W;
      W = 1.75;
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    const uvs = new Float32Array(CELLS * 4);
    const home = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const k = r * COLS + c;
        uvs.set([c / COLS, r / ROWS, 1 / COLS, 1 / ROWS], k * 4);
        home.push(new V(((c + 0.5) / COLS - 0.5) * W, ((r + 0.5) / ROWS - 0.5) * H, 0.002));
      }
    geo.setAttribute('aUv', new THREE.InstancedBufferAttribute(uvs, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: textures[i] }, uSat: { value: 1 }, uOpacity: { value: 1 }, uDim: { value: 1 } },
      vertexShader: shardVert,
      fragmentShader: shardFrag,
      transparent: true,
      toneMapped: false,
    });
    const cells = new THREE.InstancedMesh(geo, mat, CELLS);
    cells.frustumCulled = false;
    const cw = (W / COLS) * 1.004;
    const chh = (H / ROWS) * 1.004;
    for (let k = 0; k < CELLS; k++) {
      dummy.position.copy(home[k]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(cw, chh, 1);
      dummy.updateMatrix();
      cells.setMatrixAt(k, dummy.matrix);
    }
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.07, H + 0.07), new THREE.MeshBasicMaterial({ color: PAPER, side: THREE.DoubleSide, transparent: true, toneMapped: false }));
    const g = new THREE.Group();
    g.add(paper, cells);
    g.visible = false;
    group.add(g);
    const r = rng(101 + i * 7);
    const shard = home.map((h) => ({
      home: h,
      delay: r() * 0.22,
      spin: new V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(9),
      bulge: new V(r() - 0.5, r() - 0.5, r() * 0.6).multiplyScalar(0.9),
    }));
    return { i, g, paper, cells, mat, W, H, cw, chh, shard, shattered: false };
  }

  function setPrintLook(p, sat, opacity, dim = 1) {
    p.mat.uniforms.uSat.value = sat;
    p.mat.uniforms.uOpacity.value = opacity;
    p.mat.uniforms.uDim.value = dim;
    p.paper.material.opacity = opacity;
    p.paper.material.color.setHex(PAPER).multiplyScalar(lerp(0.55, 1, sat) * dim);
  }

  function buildRegions() {
    logo.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const chunks = [];
    const subs = [...logo.subtitle];
    for (let k = 0; k < SUB_CHUNKS; k++) chunks.push(subs.slice(Math.round((k * subs.length) / SUB_CHUNKS), Math.round(((k + 1) * subs.length) / SUB_CHUNKS)));
    const list = REGION_ORDER.map(([kind, k]) => (kind === 'subtitle' ? chunks[k] : [logo[kind][k]]));
    list.push([logo.swoosh]);
    const out = [];
    const matMap = new Map();
    list.forEach((objs, ri) => {
      box.makeEmpty();
      for (const o of objs) box.expandByObject(o);
      const cW = box.getCenter(new V());
      cW.z = box.max.z;
      let rmax = 0;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) rmax = Math.max(rmax, Math.hypot(x - cW.x, y - cW.y));
      const u = { uC: { value: cW.clone() }, uR: { value: 0 }, uFlash: { value: 0 }, uEdge: { value: 1 } };
      const local = new Map();
      for (const o of objs) {
        const mesh = o.userData.mesh || o;
        const orig = mesh.material;
        const mats = Array.isArray(orig) ? orig : [orig];
        const clones = mats.map((m) => {
          if (!local.has(m)) {
            const c = m.clone();
            c.clippingPlanes = null;
            fillPatch(c, u);
            local.set(m, c);
          }
          return local.get(m);
        });
        swapped.push({ mesh, orig });
        mesh.material = Array.isArray(orig) ? clones : clones[0];
        matMap.set(mesh, true);
      }
      const cL = world.worldToLocal(cW.clone());
      out.push({ objs, u, cW, cL, rmax: rmax + 0.06, swoosh: ri === list.length - 1 });
    });
    return out;
  }

  function restoreMaterials() {
    for (const s of swapped) {
      const cur = Array.isArray(s.mesh.material) ? s.mesh.material : [s.mesh.material];
      if (s.mesh.material !== s.orig) for (const c of cur) if (!(Array.isArray(s.orig) ? s.orig : [s.orig]).includes(c)) c.dispose();
      s.mesh.material = s.orig;
    }
    swapped = [];
  }

  function schedule() {
    const travel = [];
    let t = 1.6;
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1);
      const dur = lerp(3.0, 2.25, u);
      travel.push({ launch: t, dur });
      t += lerp(0.62, 0.27, u);
    }
    const lastPass = travel[N - 1].launch + travel[N - 1].dur;
    const ringAt = lastPass + 0.5 + 2.7;
    const logoAt = lastPass - 0.6;
    const fills = [];
    let f = ringAt + 0.9;
    const R = REGION_ORDER.length;
    for (let j = 0; j < N - 1; j++) {
      fills.push({ print: j, region: j % R, at: f, fly: 0.6 });
      f += lerp(0.62, 0.17, j / (N - 2));
    }
    fills.push({ print: N - 1, region: R, at: f + 0.5, fly: 1.05 });
    const lastFill = fills[N - 1];
    const end = lastFill.at + lastFill.fly + 0.45 + 1.2 + 1.0;
    return { travel, ringAt, logoAt, fills, end, lines: lastPass };
  }

  function ringSlot(i, t, out) {
    const a = (i / N) * Math.PI * 2 + 0.4 + t * 0.13;
    const A = 2.6;
    const B = 1.35;
    out.set(Math.cos(a) * A, 0, Math.sin(a) * B);
    out.applyAxisAngle(RING_X, 0.46);
    out.applyAxisAngle(RING_Z, 0.1);
    out.y -= 0.12;
    return out.add(state.logoC);
  }

  function face(obj, target) {
    facing.position.copy(obj.position);
    facing.lookAt(target);
    return facing.quaternion;
  }

  function travelPose(p, k, t) {
    const tr = sch.travel[k];
    const side = k % 2 === 0 ? -1 : 1;
    const r = rng(900 + k * 13);
    const u = (t - tr.launch) / tr.dur;
    const hit = HITS.has(k);
    const g = p.g;
    if (!hit) {
      const o = lerp(0.48, 0.78, r());
      const b1 = lerp(-0.22, 0.28, r());
      const start = tmp.set(side * lerp(0.6, 1.5, r()), lerp(-0.5, 0.5, r()), -26);
      if (u <= 1) {
        g.position.set(lerp(start.x, side * o, u), lerp(start.y, b1, u), lerp(-26, 0, u)).add(eye);
      } else {
        const e = (t - tr.launch - tr.dur) / 0.4;
        g.position.set(side * (o + 0.3 * e), b1, 1.5 * e).add(eye);
      }
      const z = g.position.z - eye.z;
      const prox = ease.inOutSine(seg(z, -4.5, 0.4));
      g.rotation.set(0.12 * Math.sin(t * 6 + k) * prox, side * 1.15 * prox, side * 0.32 * prox + 0.05 * Math.sin(t * 7.3 + k) * prox);
      g.scale.setScalar(1);
      return { out: u > 1, exit: u > 1 + 0.4 / tr.dur, flash: 0 };
    }
    const tC = tr.launch + tr.dur;
    const contactZ = -0.42;
    let flash = 0;
    if (t < tC - 0.14) {
      const uu = (t - tr.launch) / (tr.dur - 0.14);
      const zz = lerp(-26, -1.25, uu);
      g.position.set(lerp(side * 0.35, side * 0.06, uu), lerp(0.12, 0.0, uu), zz).add(eye);
      g.rotation.set(0, 0, 0.04 * Math.sin(t * 5 + k));
      g.scale.setScalar(1);
    } else if (t < tC + 0.08) {
      const uu = ease.outCubic(seg(t, tC - 0.14, tC));
      g.position.set(side * 0.06, 0, lerp(-1.25, contactZ, uu)).add(eye);
      const sq = seg(t, tC - 0.02, tC + 0.08);
      g.scale.set(1 + 0.03 * Math.sin(sq * Math.PI), 1 - 0.02 * Math.sin(sq * Math.PI), 1);
      g.rotation.set(0, 0, side * 0.04 * sq);
      flash = seg(t, tC - 0.05, tC + 0.02);
    } else {
      const uu = ease.inCubic(seg(t, tC + 0.08, tC + 0.55));
      g.position.set(lerp(side * 0.06, side * 1.35, uu), lerp(0, -0.32, uu), lerp(contactZ, 0.75, uu)).add(eye);
      g.rotation.set(-0.2 * uu, side * 1.45 * uu, side * (0.04 + 0.5 * uu));
      g.scale.setScalar(1);
      flash = 1 - seg(t, tC + 0.02, tC + 0.4);
    }
    return { out: t > tC + 0.08, exit: t > tC + 0.55, flash };
  }

  function begin() {
    state = { t: 0, phase: 'wait', logoC: new V(), started: false, done: false };
    story.cameo(true);
    story.say('fly', '');
    story.cameoTo(tmp.set(-1.25, 0.62, -0.95), { turn: 0.55, k: 2.2 });
  }

  function start() {
    const p = logo.root.position;
    state.logoC.copy(p);
    camera.getWorldPosition(tmp);
    world.worldToLocal(tmp);
    eye.set(tmp.x, clamp(tmp.y, 1.1, 1.9), tmp.z);
    sch = schedule();
    prints = GROUPS.map((_, i) => makePrint(i));
    regions = buildRegions();
    for (const h of logo.pieces) {
      h.visible = true;
      h.scale.setScalar(0.0001);
    }
    logo.swoosh.visible = false;
    logo.halo.material.opacity = 0;
    logo.swooshGlow.material.opacity = 0;
    group.visible = true;
    state.started = true;
    state.said = {};
  }

  function say(key, at, mood, line) {
    if (state.t >= at && !state.said[key]) {
      state.said[key] = true;
      story.say(mood, line);
    }
  }

  function updateLogo(t) {
    const pieces = logo.pieces;
    pieces.forEach((h, i) => {
      const d = sch.logoAt + (i / pieces.length) * 1.1;
      const u = seg(t, d, d + 0.7);
      h.scale.setScalar(Math.max(0.0001, ease.outBack(u, 1.4)));
    });
    logo.swoosh.visible = t > sch.logoAt + 1.2;
  }

  function updateShatter(p, t0, t, target, dur) {
    const lt = p.g.worldToLocal(tmp.copy(target));
    let alive = 0;
    for (let k = 0; k < CELLS; k++) {
      const s = p.shard[k];
      const u = clamp((t - t0 - s.delay) / dur);
      if (u >= 1) {
        dummy.scale.set(0.0001, 0.0001, 1);
        dummy.position.copy(lt);
      } else {
        alive++;
        const e = ease.inCubic(u);
        dummy.position.lerpVectors(s.home, lt, e).addScaledVector(s.bulge, Math.sin(Math.PI * u) * 0.6);
        dummy.rotation.set(s.spin.x * u, s.spin.y * u, s.spin.z * u);
        const k2 = Math.pow(1 - u, 0.8);
        dummy.scale.set(p.cw * k2, p.chh * k2, 1);
      }
      dummy.updateMatrix();
      p.cells.setMatrixAt(k, dummy.matrix);
    }
    p.cells.instanceMatrix.needsUpdate = true;
    return alive;
  }

  function update(dt) {
    if (!state) return false;
    if (!state.started) {
      if (!loaded) return false;
      start();
    }
    state.t += dt;
    const t = state.t;

    say('a', 0.25, 'surprised', 'Wait... something is coming!');
    say('b', 4.2, 'laugh', "Whoa! It's us!");
    say('c', sch.lines - 1.2, 'cheer', 'Thirteen years of us!');
    say('d', sch.ringAt - 0.6, 'point', 'Every crowd we ever gathered...');
    say('e', sch.fills[3].at, 'proud', '...gives our logo its colours.');

    const travelling = t < sch.lines + 0.6;
    dust.material.opacity = 0.55 * seg(t, 0.8, 1.8) * (1 - seg(t, sch.lines - 0.5, sch.lines + 1.2));
    if (dust.material.opacity > 0) {
      const v = 10 * dt * (travelling ? 1 : 0.4);
      for (let i = 0; i < dustN; i++) {
        const d = dustSeed[i];
        d.z += v;
        if (d.z > 2) d.z -= 32;
        dustPos.set([eye.x + d.x, eye.y + d.y, eye.z + d.z], i * 3);
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }

    years.forEach((y, k) => {
      const t0 = sch.travel[y.first].launch;
      const next = years[k + 1];
      const t1 = next ? sch.travel[next.first].launch : sch.lines - 0.4;
      y.m.position.set(eye.x, eye.y + 0.95, eye.z - 11);
      y.m.material.opacity = 0.75 * seg(t, t0 - 0.2, t0 + 0.4) * (1 - seg(t, t1 - 0.1, t1 + 0.4));
      y.m.visible = y.m.material.opacity > 0.002;
    });

    updateLogo(t);

    let flashV = 0;
    const fillOf = new Map(sch.fills.map((f) => [f.print, f]));
    for (const p of prints) {
      const k = p.i;
      const tr = sch.travel[k];
      const fl = fillOf.get(k);
      if (t < tr.launch) {
        p.g.visible = false;
        continue;
      }
      p.g.visible = true;
      if (!p.turnFrom) {
        const pose = travelPose(p, k, t);
        flashV = Math.max(flashV, pose.flash);
        const z = p.g.position.z - eye.z;
        setPrintLook(p, 1, seg(z, -26, -21), 1);
        if (pose.exit) {
          p.turnFrom = { t, pos: p.g.position.clone(), quat: p.g.quaternion.clone(), side: Math.sign(p.g.position.x - eye.x) || 1 };
        }
        continue;
      }
      const tf = p.turnFrom;
      const ringPos = ringSlot(k, t, tmp2.clone());
      if (t < fl.at) {
        const u = seg(t, tf.t, tf.t + 2.7);
        const e = ease.inOutSine(u);
        const s = tf.side;
        const P0 = tf.pos;
        const P1 = tmp.set(P0.x + s * 2.0, P0.y + 0.15, P0.z + 1.3);
        const P2 = new V(eye.x + s * 4.6, state.logoC.y + 0.25, state.logoC.z + 1.6);
        const a = 1 - e;
        p.g.position.set(
          a * a * a * P0.x + 3 * a * a * e * P1.x + 3 * a * e * e * P2.x + e * e * e * ringPos.x,
          a * a * a * P0.y + 3 * a * a * e * P1.y + 3 * a * e * e * P2.y + e * e * e * ringPos.y,
          a * a * a * P0.z + 3 * a * a * e * P1.z + 3 * a * e * e * P2.z + e * e * e * ringPos.z
        );
        q.copy(tf.quat).slerp(face(p.g, eye), ease.inOutCubic(seg(u, 0.2, 1)));
        p.g.quaternion.copy(q);
        p.g.scale.setScalar(lerp(1, RING_SCALE, ease.inOutCubic(seg(u, 0.1, 0.9))));
        setPrintLook(p, 1 - ease.inOutSine(seg(u, 0.15, 0.85)), 1, lerp(1, 0.82, u));
        continue;
      }
      const reg = regions[fl.region];
      const approach = tmp.copy(reg.cL);
      approach.z += reg.swoosh ? 0.9 : 0.55;
      const tFly = fl.at + fl.fly;
      if (t < tFly) {
        if (!p.flyFrom) p.flyFrom = { pos: p.g.position.clone(), quat: p.g.quaternion.clone() };
        const u = ease.inOutCubic(seg(t, fl.at, tFly));
        const arc = Math.sin(Math.PI * u) * (reg.swoosh ? 0.5 : 0.25);
        p.g.position.lerpVectors(p.flyFrom.pos, approach, u);
        p.g.position.y += arc;
        q2.copy(p.flyFrom.quat).slerp(face(p.g, eye), u);
        p.g.quaternion.copy(q2);
        p.g.scale.setScalar(lerp(RING_SCALE, reg.swoosh ? 0.42 : 0.3, u));
        setPrintLook(p, ease.inOutSine(u), 1, lerp(0.82, 1, u));
        continue;
      }
      const dur = reg.swoosh ? 0.6 : 0.42;
      const into = tmp.copy(reg.cL);
      p.g.parent.localToWorld(into);
      const alive = updateShatter(p, tFly, t, into, dur);
      p.paper.material.opacity = 1 - seg(t, tFly, tFly + 0.12);
      if (!alive) p.g.visible = false;
      const g0 = tFly + dur * 0.55;
      const grow = reg.swoosh ? 1.2 : 0.75;
      reg.u.uR.value = reg.rmax * ease.outCubic(seg(t, g0, g0 + grow));
      reg.u.uFlash.value = Math.max(0, 1 - seg(t, g0, g0 + grow + 0.3)) * seg(t, g0 - 0.05, g0 + 0.1);
      reg.u.uEdge.value = 1 - seg(t, g0 + grow - 0.15, g0 + grow + 0.15);
    }

    const last = sch.fills[N - 1];
    const fin = last.at + last.fly + 0.6 * 0.55 + 1.2;
    if (t > fin - 0.2) {
      const pulse = Math.sin(Math.PI * seg(t, fin - 0.2, fin + 0.6));
      for (const r of regions) {
        r.u.uFlash.value = Math.max(r.u.uFlash.value, pulse * 0.7);
        if (r.u.uR.value < r.rmax && !sch.fills.some((f) => regions[f.region] === r && t < f.at + f.fly + 1.6)) r.u.uR.value = Math.max(r.u.uR.value, r.rmax * ease.outCubic(seg(t, fin - 0.2, fin + 0.8)));
      }
    }
    if (!state.flewToPlug && t > sch.end - 1.9) {
      state.flewToPlug = true;
      story.say('fly', '');
      story.cameoTo(tmp.set(1.65, 1.3, -3.75), { turn: 0, k: 3.2 });
    }

    flash.visible = flashV > 0.001;
    flash.material.opacity = flashV * 0.55;

    if (t >= sch.end) {
      end();
      return true;
    }
    return false;
  }

  function cleanup() {
    for (const p of prints) {
      group.remove(p.g);
      p.cells.geometry.dispose();
      p.mat.dispose();
      p.paper.geometry.dispose();
      p.paper.material.dispose();
    }
    prints = [];
    for (const y of years) y.m.visible = false;
    dust.material.opacity = 0;
    group.visible = false;
    flash.visible = false;
    restoreMaterials();
    regions = [];
    for (const h of logo.pieces) h.scale.setScalar(1);
    logo.swoosh.visible = true;
  }

  function end() {
    cleanup();
    story.cameo(false);
    state = null;
  }

  return {
    enabled,
    ready,
    get active() {
      return !!state;
    },
    begin,
    update,
    abort() {
      if (state) end();
    },
  };
}
