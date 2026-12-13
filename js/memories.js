import * as THREE from 'three';
import { GROUPS } from './groups.generated.js';
import { canvasTexture, glowTexture } from './textures.js';
import { progressRingMaterial } from './ui.js';
import { ease, seg, lerp } from './util.js';

export const MEMORY_MODES = [
  { id: 'travel', label: 'Time travel' },
  { id: 'mosaic', label: 'Face mosaic' },
  { id: 'constellation', label: 'Constellation' },
  { id: 'off', label: 'Off' },
];

const ORANGE = 0xff7a1a;
const N = GROUPS.length;

function textTexture(lines, { w = 1024, h = 160, color = '#ffffff', align = 'center' } = {}) {
  return canvasTexture(w, h, (g) => {
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 14;
    const x = align === 'center' ? w / 2 : 24;
    for (const l of lines) {
      let size = l.size;
      if ('letterSpacing' in g) g.letterSpacing = `${l.spacing || 0}px`;
      g.font = `${l.weight || 800} ${size}px Montserrat`;
      while (size > 18 && g.measureText(l.text).width > w - 40) {
        size -= 2;
        g.font = `${l.weight || 800} ${size}px Montserrat`;
      }
      g.fillStyle = l.color || color;
      g.fillText(l.text, x, l.y);
    }
  });
}

function textPlane(lines, width, opts = {}) {
  const w = opts.w || 1024;
  const h = opts.h || 160;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, (width * h) / w),
    new THREE.MeshBasicMaterial({ map: textTexture(lines, opts), transparent: true, depthWrite: false, toneMapped: false })
  );
  return m;
}

function photoPlane(tex, item, height, maxW = Infinity) {
  let w = (height * item.w) / item.h;
  let h = height;
  if (w > maxW) {
    h = (h * maxW) / w;
    w = maxW;
  }
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.05, h + 0.05), new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, depthWrite: false, toneMapped: false }));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  pic.position.z = 0.003;
  g.add(frame, pic);
  g.userData = { w, h, mats: [frame.material, pic.material] };
  return g;
}

function setOpacity(obj, o) {
  obj.visible = o > 0.002;
  obj.traverse((c) => {
    if (c.material && !c.userData.keepOpacity) {
      if (c.material.uniforms && c.material.uniforms.uOpacity) c.material.uniforms.uOpacity.value = o;
      else c.material.opacity = o;
    }
  });
}

export function createMemories({ scene, world, camera, input, getSbPos }) {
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

  const params = new URLSearchParams(location.search);
  let mode = params.get('memories') || localStorage.getItem('memoryMode') || 'travel';
  if (!MEMORY_MODES.some((m) => m.id === mode)) mode = 'travel';

  const fade = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false })
  );
  fade.renderOrder = 9999;
  fade.visible = false;
  camera.add(fade);
  const setFade = (o) => {
    fade.material.opacity = o;
    fade.visible = o > 0.001;
  };

  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const eye = new THREE.Vector3(0, 1.6, 0);
  const tmp = new THREE.Vector3();

  let seq = null;

  function anchor() {
    root.position.copy(world.position);
    root.rotation.copy(world.rotation);
    root.updateMatrixWorld(true);
    camera.getWorldPosition(tmp);
    eye.set(0, THREE.MathUtils.clamp(root.worldToLocal(tmp).y, 1.1, 1.9), 0);
  }

  function clearRoot() {
    for (const c of [...root.children]) {
      root.remove(c);
      c.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map && !textures.includes(o.material.map) && o.material.map !== mosaicTex) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
  }

  function starfield(count, rMin, rMax) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = lerp(rMin, rMax, Math.random());
      const s = Math.sqrt(1 - u * u);
      pos.set([Math.cos(a) * s * r, u * r * 0.6 + 2, Math.sin(a) * s * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbcd4f0, size: 0.09, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }));
  }

  // ---------- Time travel ----------
  function buildTravel() {
    const GAP = 0.62;
    const V = 8;
    const Z0 = -28;
    const START = 2.0;
    const SIDE_X = 1.95;
    const photos = [];
    const years = [];
    for (let i = 0; i < N; i++) {
      const it = GROUPS[i];
      const last = i === N - 1;
      const p = photoPlane(textures[i], it, last ? 1.55 : 1.1, last ? 2.6 : 1.9);
      const label = textPlane([{ text: it.title, size: 58, y: 80 }], last ? 2.2 : 1.6);
      label.position.y = -p.userData.h / 2 - 0.16;
      p.add(label);
      root.add(p);
      const side = i % 2 === 0 ? -1 : 1;
      photos.push({ p, side, y: (i % 3 - 1) * 0.18, t0: START + i * GAP, last });
      if (i === 0 || GROUPS[i - 1].year !== it.year) {
        const y = textPlane([{ text: String(it.year), size: 150, y: 110, color: '#ffb070', spacing: 8 }], 2.4, { h: 220 });
        root.add(y);
        years.push({ m: y, t0: START + i * GAP - 0.3 });
      }
    }
    const tL = START + (N - 1) * GAP + 0.4;
    const tE = tL + 5.2;

    const title = textPlane([{ text: 'HOW WE GOT HERE', size: 96, y: 70, spacing: 6 }, { text: 'Our crowds through the years', size: 44, weight: 600, y: 160, color: '#9fc2e6' }], 3.0, { h: 220 });
    root.add(title);
    const now = textPlane([{ text: 'TODAY', size: 120, y: 90, color: '#ffb070', spacing: 10 }, { text: 'and the story continues with you', size: 46, weight: 600, y: 190, color: '#d6e6f6' }], 2.8, { h: 240 });
    root.add(now);

    const M = 180;
    const sPos = new Float32Array(M * 6);
    const sCol = new Float32Array(M * 6);
    const streaks = [];
    const cBlue = new THREE.Color(0x4f8bd6);
    const cOr = new THREE.Color(0xff8a3a);
    for (let i = 0; i < M; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = lerp(2.8, 8, Math.random());
      streaks.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.75, z: lerp(-45, 2, Math.random()), len: lerp(0.8, 2.2, Math.random()) });
      const c = Math.random() < 0.2 ? cOr : cBlue;
      sCol.set([c.r, c.g, c.b, 0, 0, 0], i * 6);
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const lines = new THREE.LineSegments(sGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    lines.frustumCulled = false;
    root.add(lines);
    const stars = starfield(500, 35, 60);
    root.add(stars);

    const sb = new THREE.Vector3();
    let switched = false;
    let lastT = 0;

    return {
      length: tE + 1.8,
      update(t) {
        const dt = Math.max(0, t - lastT);
        lastT = t;
        setFade(t < 0.45 ? seg(t, 0, 0.45) : t < 1.1 ? 1 - seg(t, 0.45, 1.1) : t < tE ? 0 : t < tE + 0.45 ? seg(t, tE, tE + 0.45) : 1 - seg(t, tE + 0.45, tE + 1.0));
        const inside = t >= 0.45 && t < tE + 0.45;
        world.visible = !inside;
        stars.visible = lines.visible = inside;
        if (t >= tE + 0.45 && !switched) {
          switched = true;
          sb.copy(getSbPos());
          root.worldToLocal(sb);
        }

        title.position.set(0, eye.y + 0.25, -5.2);
        setOpacity(title, seg(t, 0.7, 1.2) * (1 - seg(t, 1.9, 2.5)));

        const arrive = ease.outCubic(seg(t, tL, tL + 2.6));
        const speed = t < tL ? 1 : 1 - arrive;
        const sp = V * 1.7 * speed * dt;
        for (let i = 0; i < M; i++) {
          const s = streaks[i];
          s.z += sp;
          if (s.z > 3) s.z -= 48;
          const L = s.len * (0.25 + 0.75 * speed);
          sPos.set([s.x, eye.y + s.y, s.z, s.x, eye.y + s.y, s.z - L], i * 6);
        }
        sGeo.attributes.position.needsUpdate = true;
        lines.material.opacity = 0.6 * seg(t, 0.6, 1.6);

        for (const ph of photos) {
          if (ph.last) continue;
          const z = Z0 + V * (t - ph.t0);
          if (t < ph.t0 || z > 2) {
            ph.p.visible = false;
            continue;
          }
          ph.p.position.set(ph.side * SIDE_X, eye.y + ph.y, z);
          ph.p.rotation.y = -ph.side * 0.5;
          setOpacity(ph.p, seg(z, Z0, Z0 + 6) * (1 - seg(z, -1.2, 1.2)));
        }
        years.forEach((y, k) => {
          const z = Z0 + V * (t - y.t0);
          if (t < y.t0 || z > -3) {
            y.m.visible = false;
            return;
          }
          const next = years[k + 1];
          const gone = next ? seg(t, next.t0, next.t0 + 0.35) : 0;
          y.m.position.set(0, eye.y + 1.3, z);
          setOpacity(y.m, seg(z, Z0, Z0 + 5) * (1 - seg(z, -9, -4)) * (1 - gone));
        });

        const fin = photos[N - 1].p;
        if (t < tL) fin.visible = false;
        else if (!switched) {
          fin.position.set(0, eye.y + 0.05, lerp(Z0, -3.8, arrive));
          fin.scale.setScalar(1);
          setOpacity(fin, seg(t, tL, tL + 0.8));
        } else {
          const u = ease.inOutCubic(seg(t, tE + 0.45, tE + 1.7));
          fin.position.lerpVectors(tmp.set(0, eye.y + 0.05, -3.8), sb, u);
          fin.scale.setScalar(lerp(1, 0.12, u));
          setOpacity(fin, 1 - seg(u, 0.6, 1));
        }
        now.position.set(0, eye.y + 1.4, -4.0);
        setOpacity(now, switched ? 0 : seg(t, tL + 2.0, tL + 2.8));
      },
      end() {
        world.visible = true;
      },
    };
  }

  // ---------- Face mosaic ----------
  let mosaicTex = null;
  let mosaicInfo = null;
  async function buildMosaicTexture() {
    if (mosaicTex) return;
    const img = new Image();
    img.src = 'assets/logo/logo-white.png';
    await img.decode();
    const cols = 92;
    const rows = Math.round((cols * img.naturalHeight) / img.naturalWidth);
    const pad = 3;
    const C = cols + pad * 2;
    const R = rows + pad * 2;
    const cell = Math.floor(Math.min(4000 / C, 4000 / R));
    const small = document.createElement('canvas');
    small.width = cols * 4;
    small.height = rows * 4;
    const sg = small.getContext('2d');
    sg.drawImage(img, 0, 0, small.width, small.height);
    const data = sg.getImageData(0, 0, small.width, small.height).data;
    const inside = (cx, cy) => {
      let a = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) a += data[((cy * 4 + y) * small.width + cx * 4 + x) * 4 + 3];
      return a / (16 * 255) > 0.3;
    };
    const c = document.createElement('canvas');
    c.width = C * cell;
    c.height = R * cell;
    const g = c.getContext('2d');
    g.fillStyle = '#02060d';
    g.fillRect(0, 0, c.width, c.height);
    const imgs = textures.filter(Boolean).map((t) => t.image);
    let rnd = 7;
    const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    let pivot = null;
    let best = Infinity;
    for (let y = 0; y < R; y++) {
      for (let x = 0; x < C; x++) {
        const lx = x - pad;
        const ly = y - pad;
        const inLogo = lx >= 0 && ly >= 0 && lx < cols && ly < rows && inside(lx, ly);
        const im = imgs[Math.floor(rand() * imgs.length)];
        const iw = im.naturalWidth || im.width;
        const ih = im.naturalHeight || im.height;
        const s = Math.min(iw, ih) * lerp(0.18, 0.38, rand());
        const sx = rand() * (iw - s);
        const sy = lerp(0.3, 0.75, rand()) * ih - s / 2;
        g.drawImage(im, sx, Math.max(0, Math.min(ih - s, sy)), s, s, x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        if (inLogo) {
          g.fillStyle = 'rgba(255,150,70,0.10)';
          g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
          const d = Math.hypot(x - C / 2, (y - R / 2) * 1.5);
          if (d < best) {
            best = d;
            pivot = [x, y];
          }
        } else {
          g.fillStyle = 'rgba(3,10,24,0.86)';
          g.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        }
      }
    }
    mosaicTex = new THREE.CanvasTexture(c);
    mosaicTex.colorSpace = THREE.SRGBColorSpace;
    mosaicTex.anisotropy = 8;
    mosaicInfo = { C, R, pivot };
  }

  function buildMosaic() {
    const { C, R, pivot } = mosaicInfo;
    const W = 5.2;
    const H = (W * R) / C;
    const center = new THREE.Vector3(0, eye.y + 0.1, -4.6);
    const pv = new THREE.Vector3(((pivot[0] + 0.5) / C - 0.5) * W, (0.5 - (pivot[1] + 0.5) / R) * H, 0);
    const holder = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: mosaicTex, transparent: true, depthWrite: false, toneMapped: false }));
    plane.position.copy(pv).multiplyScalar(-1);
    holder.add(plane);
    root.add(holder);
    const S0 = 14;
    const startPos = center.clone();
    const endPos = center.clone().add(pv);

    const ring = [];
    for (let i = 0; i < N; i++) {
      const p = photoPlane(textures[i], GROUPS[i], 0.85, 1.4);
      root.add(p);
      const a = (i / N) * Math.PI * 2;
      ring.push({ p, a, y: eye.y + ((i % 3) - 1) * 0.5, d: (i / N) * 1.3 });
    }
    const title = textPlane([{ text: 'EVERY FACE MAKES THE SB', size: 92, y: 80, spacing: 6 }], 3.6, { h: 160 });
    root.add(title);
    const sub = textPlane([{ text: 'Thousands of faces · one Student Branch', size: 52, weight: 600, y: 60, color: '#ffb070' }], 3.2, { h: 120 });
    root.add(sub);
    const stars = starfield(500, 30, 55);
    root.add(stars);

    const target = center.clone();
    const tE = 14.4;
    return {
      length: tE + 1.0,
      update(t) {
        setFade(t < 0.45 ? seg(t, 0, 0.45) : t < 1.1 ? 1 - seg(t, 0.45, 1.1) : t < tE ? 0 : seg(t, tE, tE + 0.5));
        world.visible = !(t >= 0.45 && t < tE + 0.5);
        const spin = t * 0.08;
        for (const r of ring) {
          const a = r.a + spin;
          tmp.set(Math.sin(a) * 3.2, r.y, -Math.cos(a) * 3.2);
          const u = ease.inCubic(seg(t, 3.8 + r.d, 4.9 + r.d));
          r.p.position.lerpVectors(tmp, target, u);
          r.p.lookAt(eye.x, r.p.position.y, eye.z);
          r.p.scale.setScalar(lerp(1, 0.05, u) * ease.outBack(seg(t, 1.0 + r.d * 0.5, 1.7 + r.d * 0.5)));
          setOpacity(r.p, seg(t, 1.0 + r.d * 0.5, 1.4 + r.d * 0.5) * (1 - seg(u, 0.75, 1)));
        }
        const z = ease.inOutCubic(seg(t, 6.0, 11.4));
        holder.scale.setScalar(Math.exp(lerp(Math.log(S0), 0, z)));
        holder.position.lerpVectors(startPos, endPos, z);
        setOpacity(plane, seg(t, 5.3, 6.0));
        title.position.set(0, eye.y + 0.1 + H / 2 + 0.38, -4.6);
        setOpacity(title, seg(t, 1.6, 2.3) * (1 - seg(t, 4.2, 4.8)) + seg(t, 10.6, 11.4));
        sub.position.set(0, eye.y + 0.1 - H / 2 - 0.3, -4.6);
        setOpacity(sub, seg(t, 11.4, 12.2));
      },
      end() {
        world.visible = true;
      },
    };
  }

  // ---------- Constellation ----------
  const cons = new THREE.Group();
  cons.visible = false;
  world.add(cons);
  const consEye = new THREE.Vector3(0, 1.6, 0);
  let consBuilt = false;
  let consShownAt = -1;
  let consTime = 0;
  const consStars = [];
  let consLine = null;
  let consLen = 0;
  let consGroup = null;
  let openPanel = null;
  let openIndex = -1;

  function glyph13() {
    const pts = [];
    const strokes = [];
    const add = (arr) => strokes.push(arr);
    add([
      [-1.85, 0.95],
      [-1.25, 1.6],
      [-1.25, -1.6],
    ]);
    const three = [];
    const bowl = (cx, cy, r, a0, a1, n) => {
      for (let i = 0; i <= n; i++) {
        const a = lerp(a0, a1, i / n);
        three.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    };
    bowl(0.75, 0.82, 0.8, Math.PI * 0.85, -Math.PI * 0.5, 24);
    bowl(0.75, -0.8, 0.82, Math.PI * 0.5, -Math.PI * 0.82, 26);
    add(three);
    const dense = [];
    for (const s of strokes) {
      const out = [];
      for (let i = 0; i < s.length - 1; i++) {
        const [x0, y0] = s[i];
        const [x1, y1] = s[i + 1];
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.05));
        for (let k = 0; k < n; k++) out.push([lerp(x0, x1, k / n), lerp(y0, y1, k / n)]);
      }
      out.push(s[s.length - 1]);
      dense.push(out);
    }
    const K = 1.3;
    for (const d of dense) pts.push(d.map(([x, y]) => [x * K, y * K]));
    return pts;
  }

  function buildConstellation() {
    consBuilt = true;
    consGroup = new THREE.Group();
    cons.add(consGroup);
    cons.position.set(0, 3.3, 8.0);
    cons.lookAt(consEye);
    const strokes = glyph13();
    const segs = [];
    let total = 0;
    for (const s of strokes) {
      for (let i = 0; i < s.length - 1; i++) {
        const l = Math.hypot(s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]);
        segs.push({ a: s[i], b: s[i + 1], s0: total, l });
        total += l;
      }
    }
    consLen = total;
    const pos = new Float32Array(segs.length * 6);
    segs.forEach((sg, i) => pos.set([sg.a[0], sg.a[1], 0, sg.b[0], sg.b[1], 0], i * 6));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    consLine = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffa060, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    consLine.userData.segs = segs;
    consGroup.add(consLine);

    const at = (d) => {
      const sg = segs.find((x) => d <= x.s0 + x.l + 1e-6) || segs[segs.length - 1];
      const u = sg.l ? (d - sg.s0) / sg.l : 0;
      return [lerp(sg.a[0], sg.b[0], u), lerp(sg.a[1], sg.b[1], u)];
    };
    const glow = glowTexture();
    for (let i = 0; i < N; i++) {
      const d = N === 1 ? 0 : (i / (N - 1)) * total;
      const [x, y] = at(d);
      const g = new THREE.Group();
      g.position.set(x, y, 0.02);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: ORANGE, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(0.8);
      const tex = textures[i] ? textures[i].clone() : null;
      if (tex) {
        const it = GROUPS[i];
        const k = Math.min(it.w, it.h);
        tex.repeat.set(k / it.w, k / it.h);
        tex.offset.set((1 - k / it.w) / 2, (1 - k / it.h) / 2);
        tex.needsUpdate = true;
      }
      const thumb = new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      thumb.position.z = 0.01;
      const edge = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.24, 64), new THREE.MeshBasicMaterial({ color: 0xffe2c0, transparent: true, depthWrite: false, toneMapped: false }));
      edge.position.z = 0.012;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.245, 0.285, 64), progressRingMaterial(ORANGE));
      ring.position.z = 0.014;
      const hit = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), new THREE.MeshBasicMaterial({ visible: false }));
      g.add(halo, thumb, edge, ring, hit);
      if (i === 0 || GROUPS[i - 1].year !== GROUPS[i].year) {
        const yl = textPlane([{ text: String(GROUPS[i].year), size: 90, y: 64, color: '#ffb070', spacing: 4 }], 0.8, { w: 512, h: 128 });
        yl.position.set(x < 0 ? -0.6 : 0.62, 0, 0.02);
        g.add(yl);
      }
      consGroup.add(g);
      const st = { g, halo, ring, d, i, phase: Math.random() * 6 };
      consStars.push(st);
      input.add(hit, {
        dwell: 1.2,
        onProgress: (p) => (ring.material.uniforms.uProgress.value = p),
        onSelect: () => openStar(i),
      });
    }
    const title = textPlane([{ text: '13 YEARS OF LEGACY', size: 96, y: 70, spacing: 8 }, { text: 'Look at a star to see the crowd', size: 44, weight: 600, y: 160, color: '#9fc2e6' }], 3.6, { h: 220 });
    title.position.set(0, 2.75, 0);
    consGroup.add(title);
    consGroup.userData.title = title;
  }

  const closeBtn = new THREE.Group();
  {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.11, 40), new THREE.MeshBasicMaterial({ color: 0x0b2142, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    const x = textPlane([{ text: '✕', size: 150, y: 128 }], 0.16, { w: 256, h: 256 });
    x.position.z = 0.002;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.115, 0.14, 48), progressRingMaterial(ORANGE));
    ring.position.z = 0.003;
    const hit = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ visible: false }));
    closeBtn.add(disc, x, ring, hit);
    input.add(hit, { dwell: 1.0, onProgress: (p) => (ring.material.uniforms.uProgress.value = p), onSelect: () => closeStar() });
  }

  function closeStar() {
    if (!openPanel) return;
    world.remove(openPanel);
    openPanel.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map && !textures.includes(o.material.map)) o.material.map.dispose();
        o.material.dispose();
      }
    });
    openPanel.remove(closeBtn);
    openPanel = null;
    openIndex = -1;
  }

  function openStar(i) {
    if (openIndex === i) return;
    closeStar();
    const it = GROUPS[i];
    const p = photoPlane(textures[i], it, 1.35, 2.3);
    const label = textPlane([{ text: it.title, size: 64, y: 60 }, { text: String(it.year), size: 46, weight: 600, y: 130, color: '#ffb070' }], 2.0, { h: 170 });
    label.position.y = -p.userData.h / 2 - 0.22;
    p.add(label);
    closeBtn.position.set(p.userData.w / 2 + 0.02, p.userData.h / 2 + 0.02, 0.01);
    p.add(closeBtn);
    consStars[i].g.getWorldPosition(tmp);
    world.worldToLocal(tmp);
    const dir = tmp.sub(consEye).normalize();
    p.position.copy(consEye).addScaledVector(dir, 2.5);
    p.position.y = Math.max(p.position.y, 1.75);
    p.lookAt(consEye);
    world.add(p);
    openPanel = p;
    openIndex = i;
    p.userData.t = 0;
    p.scale.setScalar(0.6);
  }

  function updateConstellation(dt, show) {
    const want = show && mode === 'constellation';
    if (want && !consBuilt && loaded) buildConstellation();
    if (!consBuilt) return;
    if (want && consShownAt < 0) {
      consShownAt = consTime;
    }
    if (!want) {
      consShownAt = -1;
      closeStar();
    }
    consTime += dt;
    cons.visible = want;
    if (!want) return;
    const t = consTime - consShownAt;
    const drawn = ease.inOutSine(seg(t, 0.8, 7.5)) * consLen;
    const segs = consLine.userData.segs;
    let n = 0;
    while (n < segs.length && segs[n].s0 < drawn) n++;
    consLine.geometry.setDrawRange(0, n * 2);
    for (const s of consStars) {
      const on = seg(drawn, s.d - 0.3, s.d + 0.001);
      const tw = 1 + 0.12 * Math.sin(consTime * 2.2 + s.phase);
      s.g.scale.setScalar(ease.outBack(on) * 1);
      s.g.visible = on > 0.001;
      s.halo.scale.setScalar(0.8 * tw);
      s.halo.material.opacity = 0.55 + 0.25 * Math.sin(consTime * 1.7 + s.phase);
    }
    setOpacity(consGroup.userData.title, seg(t, 0.2, 1.2));
    if (openPanel) {
      openPanel.userData.t += dt;
      openPanel.scale.setScalar(lerp(0.6, 1, ease.outBack(seg(openPanel.userData.t, 0, 0.45))));
    }
  }

  // ---------- Playback ----------
  async function play(kind, onDone) {
    stop();
    await ready;
    if (kind === 'mosaic') await buildMosaicTexture();
    anchor();
    clearRoot();
    const s = kind === 'mosaic' ? buildMosaic() : buildTravel();
    root.visible = true;
    input.locked = true;
    seq = { s, t: 0, onDone, kind };
  }

  function finish() {
    if (!seq) return;
    const { s, onDone } = seq;
    seq = null;
    s.end();
    clearRoot();
    root.visible = false;
    setFade(0);
    world.visible = true;
    input.locked = false;
    if (onDone) onDone();
  }

  function stop() {
    if (!seq) return;
    seq.onDone = null;
    finish();
  }

  return {
    get mode() {
      return mode;
    },
    setMode(m) {
      mode = m;
      localStorage.setItem('memoryMode', m);
    },
    get playing() {
      return !!seq;
    },
    get kind() {
      return seq ? seq.kind : null;
    },
    ready,
    play,
    skip: finish,
    stop,
    constellation: cons,
    update(dt, show) {
      if (seq) {
        seq.t += dt;
        if (seq.t >= seq.s.length) finish();
        else seq.s.update(seq.t);
      }
      updateConstellation(dt, show && !seq);
    },
  };
}
