import * as THREE from 'three';
import { PHOTOS } from './photos.generated.js';
import { panelTexture, chamferFrameGeometry, progressRingMaterial } from './ui.js';
import { disposeTexture, canvasTexture, setSpacing } from './textures.js';
import { damp, lerp } from './util.js';
import { ease } from './util.js';
import { theme } from './themes.js';
import { Gallery } from './gallery.js';
import { CAT_STYLES, STYLE_GAP, buildCategoryDisplay } from './catstyles.js';
import { AWARD_STYLES, buildAwards } from './awards.js';

const deg = THREE.MathUtils.degToRad;
const R = 3.3;
const AV_R = 2.95;
const CELL = 0.84;
const LOCAL_EYE = new THREE.Vector3(0, 1.6, 0);
const LAYOUTS = { 1: [40], 2: [-42, 42], 3: [-42, 42, 180], 4: [-45, 45, 135, -135], 5: [-40, 40, 110, -110, 180], 6: [-32, 32, 92, -92, 152, -152], 7: [-26, 26, 78, -78, 130, -130, 180], 8: [-22, 22, 67, -67, 112, -112, 157, -157] };
const slotAngle = (n, i) => (LAYOUTS[Math.min(8, n)] || LAYOUTS[8])[i % Math.min(8, n)];

const iconCache = {};
function iconTexture(kind) {
  if (iconCache[kind]) return iconCache[kind];
  iconCache[kind] = canvasTexture(256, 256, (g, w) => {
    g.strokeStyle = '#ffffff';
    g.lineWidth = 16;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const c = w / 2;
    if (kind === 'close') {
      g.beginPath();
      g.moveTo(c - 48, c - 48);
      g.lineTo(c + 48, c + 48);
      g.moveTo(c + 48, c - 48);
      g.lineTo(c - 48, c + 48);
      g.stroke();
      return;
    }
    const a = 62;
    const t = 34;
    g.beginPath();
    for (const [sx, sy] of [[1, -1], [-1, 1], [1, 1], [-1, -1]]) {
      g.moveTo(c + sx * a, c + sy * (a - t));
      g.lineTo(c + sx * a, c + sy * a);
      g.lineTo(c + sx * (a - t), c + sy * a);
    }
    g.stroke();
  });
  return iconCache[kind];
}

function makeButton(kind, r = 0.1) {
  const g = new THREE.Group();
  const discMat = new THREE.MeshBasicMaterial({ color: 0x0b2142, transparent: true, opacity: 0.88, toneMapped: false, depthWrite: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), discMat);
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0x9fc2e6, transparent: true, opacity: 0.7, toneMapped: false, depthWrite: false });
  const edge = new THREE.Mesh(new THREE.RingGeometry(r * 0.94, r, 48), edgeMat);
  const ringMat = progressRingMaterial(0xff7a1a);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.94, r * 1.16, 48), ringMat);
  const iconMat = new THREE.MeshBasicMaterial({ map: iconTexture(kind), transparent: true, toneMapped: false, depthWrite: false });
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.2, r * 1.2), iconMat);
  edge.position.z = 0.002;
  ring.position.z = 0.003;
  icon.position.z = 0.004;
  for (const m of [disc, edge, ring, icon]) m.renderOrder = 8;
  const hit = new THREE.Mesh(new THREE.CircleGeometry(r * 1.35, 24), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(disc, edge, ring, icon, hit);
  const btn = {
    g, hit, hover: 0, hovered: false,
    progress: (p) => (ringMat.uniforms.uProgress.value = p),
    update(dt) {
      btn.hover = damp(btn.hover, btn.hovered ? 1 : 0, 12, dt);
      g.scale.setScalar(1 + 0.18 * btn.hover);
      edgeMat.color.set(btn.hovered ? 0xff8a2a : 0x9fc2e6);
      discMat.opacity = 0.88 + 0.1 * btn.hover;
    },
    dispose() {
      for (const m of [disc, edge, ring, icon, hit]) {
        m.geometry.dispose();
        if (m.material !== iconMat) m.material.dispose();
      }
      iconMat.dispose();
    },
  };
  return btn;
}

function captionTexture(text, hex) {
  return canvasTexture(1024, 96, (g, w) => {
    g.textAlign = 'center';
    g.font = '600 44px Montserrat';
    if ('letterSpacing' in g) g.letterSpacing = '2px';
    g.fillStyle = hex;
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 12;
    let t = text;
    while (g.measureText(t).width > w - 40 && t.length > 4) t = t.slice(0, -2);
    if (t !== text) t = t.trimEnd() + '…';
    g.fillText(t, w / 2, 62);
  });
}
const planeGeo = new THREE.PlaneGeometry(1, 1);
const frameWhite = new THREE.Color(0x9fc2e6);

function titleTexture(text, hex) {
  return canvasTexture(768, 160, (g, w) => {
    g.textAlign = 'center';
    g.font = '800 70px Montserrat';
    g.fillStyle = theme.current.ui.text;
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 16;
    g.fillText(text, w / 2, 86);
    g.shadowBlur = 0;
    g.fillStyle = hex;
    g.fillRect(w / 2 - 60, 116, 120, 7);
  });
}

const ringPos = (a, y, r, t) => t.set(Math.sin(a) * r, y, -Math.cos(a) * r);

export class ChapterView extends Gallery {
  constructor(opts) {
    super(opts);
    this.extras = [];
    this.avatars = [];
    this.time = 0;
    this.displays = [];
    this.viewer = null;
    this.texSets = [];
    this.style = 'cinema';
    const q = new URLSearchParams(location.search).get('awards');
    const saved = q || localStorage.getItem('awardStyle');
    this.awardStyle = AWARD_STYLES.some((s) => s.id === saved) ? saved : 'pedestals';
    this.awardsSet = null;
  }

  setAwardStyle(id) {
    if (!AWARD_STYLES.some((s) => s.id === id)) return;
    this.awardStyle = id;
    localStorage.setItem('awardStyle', id);
    if (this.onAwardStyle) this.onAwardStyle(id);
    if (this.currentId && this.lastEv) {
      const ev = this.lastEv;
      const from = this.lastFrom.clone();
      this.clearImmediate();
      this.open(ev, from);
    }
  }

  cycleAwardStyle(dir = 1) {
    const i = AWARD_STYLES.findIndex((s) => s.id === this.awardStyle);
    this.setAwardStyle(AWARD_STYLES[(i + dir + AWARD_STYLES.length) % AWARD_STYLES.length].id);
  }

  _buildAwards(ev, hex, texSet, delay, angle) {
    const aws = buildAwards(this.awardStyle, {
      awards: ev.awards,
      hex,
      angle,
      gap: this._gap,
      radius: R,
      input: this.input,
      tex: (aw, i) => texSet.get(`assets/photos/${aw.dir}/md/${aw.file}`, 'award' + i),
      onSelect: (aw, g) => this._openAward(aw, g),
    });
    this.group.add(aws.root);
    this.awardsSet = aws;
    this.tweens.to(0.01, () => {}, { delay: delay + 1.6, done: () => !aws.dead && aws.enable() });
  }

  _openAward(aw, g) {
    const p = this.group.worldToLocal(g.getWorldPosition(new THREE.Vector3()));
    const d = {
      award: true,
      ctx: { photos: [{ aspect: aw.w / aw.h, lg: `assets/photos/${aw.dir}/lg/${aw.file}` }] },
      current: () => 0,
      root: { position: p.sub(new THREE.Vector3(0, 1.55, 0)) },
      paused: false,
    };
    if (this.viewer && this.viewer.d.award && this.viewer.d.src === aw) return this.closeViewer();
    d.src = aw;
    this.openViewer(d);
  }

  setStyle(id) {
    if (!CAT_STYLES.some((s) => s.id === id)) return;
    this.style = id;
    localStorage.setItem('catStyle', id);
    if (this.onStyle) this.onStyle(id);
    if (this.currentId && this.lastEv) {
      const ev = this.lastEv;
      const from = this.lastFrom.clone();
      this.clearImmediate();
      this.open(ev, from);
    }
  }

  cycleStyle(dir = 1) {
    const i = CAT_STYLES.findIndex((s) => s.id === this.style);
    this.setStyle(CAT_STYLES[(i + dir + CAT_STYLES.length) % CAT_STYLES.length].id);
  }

  _texSet(token) {
    const set = { token, orig: new Map(), clones: new Map(), list: [] };
    set.get = (url, key) => {
      const ck = url + '|' + key;
      if (set.clones.has(ck)) return set.clones.get(ck);
      if (!set.orig.has(url)) {
        set.orig.set(url, this.queue.load(url));
      }
      const c = set.orig.get(url).then((t) => {
        if (set.dead) return null;
        const cl = t.clone();
        set.list.push(cl);
        return cl;
      });
      set.clones.set(ck, c);
      return c;
    };
    set.dispose = () => {
      set.dead = true;
      for (const t of set.list) t.dispose();
      for (const p of set.orig.values()) p.then((t) => disposeTexture(t), () => {});
      set.list = [];
    };
    this.texSets.push(set);
    return set;
  }

  _buildDisplay(cl, ci, hex, fromPos, delay, texSet) {
    const ctx = {
      col: new THREE.Color(hex),
      photos: cl.photos.map(({ ph, id, event }) => ({ aspect: ph.w / ph.h, md: `assets/photos/${id}/md/${ph.file}`, lg: `assets/photos/${id}/lg/${ph.file}`, event: event || '' })),
      span: Math.min(0.5, this._gap / 2 - 0.05),
    };
    ctx.tex = (i, key) => texSet.get(ctx.photos[i].md, key + ':' + ci);
    const d = buildCategoryDisplay(this.style, ctx, R);
    d.ctx = ctx;
    const capMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7 * (96 / 1024)), capMat);
    ringPos(cl.a, 2.52, R, cap.position);
    cap.lookAt(this.eye());
    this.group.add(cap);
    this.extras.push({ obj: cap, mat: capMat, map: { dispose: () => capMat.map && capMat.map.dispose() } });
    d.cap = { mat: capMat, hex, shown: null, want: null, a: 0, alive: true };
    d.paused = false;
    d.hoverN = 0;
    const root = d.root;
    const target = ringPos(cl.a, 0, R, new THREE.Vector3());
    root.rotation.y = -cl.a;
    root.position.copy(fromPos);
    root.scale.setScalar(0.0001);
    this.group.add(root);
    d.handlers = [];
    for (const mesh of d.hits || [d.hit]) {
      const h = {
        enabled: false,
        noDwell: true,
        dwell: 1.5,
        onHover: (on) => {
          d.hoverN = Math.max(0, d.hoverN + (on ? 1 : -1));
          d.hover(d.hoverN > 0);
        },
        onSelect: () => this.openViewer(d),
      };
      this.input.add(mesh, h);
      d.handlers.push({ mesh, h });
    }
    if (d.openAt) {
      const btn = makeButton('open');
      btn.g.position.copy(d.openAt);
      root.add(btn.g);
      const h = {
        enabled: false,
        dwell: 1.2,
        onHover: (on) => {
          btn.hovered = on;
          d.hoverN = Math.max(0, d.hoverN + (on ? 1 : -1));
          d.hover(d.hoverN > 0);
        },
        onProgress: (p) => btn.progress(p),
        onSelect: () => this.openViewer(d),
      };
      this.input.add(btn.hit, h);
      d.handlers.push({ mesh: btn.hit, h });
      d.openBtn = btn;
    }
    const start = fromPos.clone();
    const ctrl = new THREE.Vector3().addVectors(fromPos, target).multiplyScalar(0.5);
    ctrl.y += 1.2;
    this.tweens.to(1.15, (e, p) => {
      if (d.dead) return;
      root.position.copy(start).multiplyScalar((1 - e) * (1 - e)).addScaledVector(ctrl, 2 * e * (1 - e)).addScaledVector(target, e * e);
      root.scale.setScalar(Math.max(0.0001, ease.outBack(Math.min(1, p * 1.1), 1.2)));
    }, { delay: delay + 0.2 + ci * 0.12, ease: ease.outCubic, done: () => d.handlers.forEach(({ h }) => (h.enabled = true)) });
    this.displays.push(d);
  }

  openViewer(d) {
    if (this.viewer && this.viewer.d === d) return this.closeViewer();
    if (this.viewer) this.closeViewer(true);
    const ph = d.ctx.photos[d.current()];
    const cam = this.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    dir.y = Math.max(-0.25, Math.min(0.25, dir.y));
    dir.normalize();
    const camPos = new THREE.Vector3();
    cam.getWorldPosition(camPos);
    const target = this.group.worldToLocal(camPos.clone().addScaledVector(dir, 1.75));
    const look = this.group.worldToLocal(camPos.clone());
    const W = 1.75;
    const H = W / ph.aspect;
    const mat = new THREE.MeshBasicMaterial({ color: 0x0c2240, transparent: true, toneMapped: false, depthTest: false });
    const geo = new THREE.PlaneGeometry(W, H);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 31;
    const fgeo = chamferFrameGeometry(W, H, 0.02, 0.09);
    const fmat = new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.9, toneMapped: false, depthTest: false, depthWrite: false });
    const frame = new THREE.Mesh(fgeo, fmat);
    frame.position.z = -0.003;
    frame.renderOrder = 30;
    const g = new THREE.Group();
    g.add(frame, mesh);
    const from = d.root.position.clone().add(new THREE.Vector3(0, 1.55, 0));
    g.position.copy(from);
    g.scale.setScalar(0.2);
    this.group.add(g);
    const v = { d, g, mat, fmat, geo, fgeo, mesh, tex: null, alive: true };
    this.viewer = v;
    this.focused = v;
    d.paused = true;
    this.tweens.to(0.6, (e) => {
      if (!v.alive) return;
      g.position.lerpVectors(from, target, e);
      g.scale.setScalar(lerp(0.2, 1, e));
      g.lookAt(this.group.localToWorld(look.clone()));
    }, { ease: ease.inOutCubic });
    this.queue.load(ph.lg).then((tex) => {
      if (!v.alive) return disposeTexture(tex);
      v.tex = tex;
      mat.map = tex;
      mat.color.set(0xffffff);
      mat.needsUpdate = true;
    });
    v.h = { noDwell: true, dwell: 1.0, onSelect: () => this.closeViewer() };
    this.input.add(mesh, v.h);
    const close = makeButton('close', 0.075);
    close.g.position.set(W / 2 - 0.02, H / 2 - 0.02, 0.02);
    for (const o of close.g.children) if (o.material) o.material.depthTest = false;
    close.g.traverse((o) => (o.renderOrder = 33));
    g.add(close.g);
    v.close = close;
    v.ch = { dwell: 1.0, onHover: (on) => (close.hovered = on), onProgress: (p) => close.progress(p), onSelect: () => this.closeViewer() };
    this.input.add(close.hit, v.ch);
    if (this.onPhotoOpen) this.onPhotoOpen();
  }

  closeViewer(fast = false) {
    const v = this.viewer;
    if (!v) return;
    this.viewer = null;
    if (this.focused === v) this.focused = null;
    v.d.paused = false;
    this.input.remove(v.mesh);
    this.input.remove(v.close.hit);
    v.alive = false;
    const end = () => {
      this.group.remove(v.g);
      v.mat.dispose();
      v.fmat.dispose();
      v.geo.dispose();
      v.fgeo.dispose();
      v.close.dispose();
      disposeTexture(v.tex);
    };
    if (fast) return end();
    const s0 = v.g.scale.x;
    this.tweens.to(0.35, (e) => {
      v.g.scale.setScalar(Math.max(0.0001, s0 * (1 - e)));
      v.mat.opacity = 1 - e;
      v.fmat.opacity = 0.9 * (1 - e);
    }, { ease: ease.inCubic, done: end });
  }

  open(ev, fromPos) {
    const token = ++this.token;
    const closing = this.closeNow(fromPos);
    this.currentId = ev.id;
    this.lastEv = ev;
    this.lastFrom = fromPos.clone();
    const grid = this.style === 'grid';
    const texSet = grid ? null : this._texSet(token);
    this.curTexSet = texSet;
    const delay = closing ? 0.3 : 0;
    const cats = ev.categories;
    const hex = ev.hex || '#ff6a00';
    const eye = this.eye();
    const shared = new Map();
    let total = 0;

    const hasAwards = !!(ev.awards && ev.awards.length && texSet);
    const slots = cats.length + (hasAwards ? 1 : 0);
    this._gap = deg(slots >= 8 ? 42 : slots === 7 ? 48 : slots === 6 ? 56 : slots === 5 ? 70 : 84);
    const clusters = cats.map((cat, ci) => {
      const photos = [];
      const per = grid ? 2 : Math.ceil(8 / Math.max(1, (cat.photos || []).length));
      if (cat.items) for (const it of cat.items) photos.push({ ph: it, id: it.dir, event: it.event });
      else for (const id of cat.photos) for (const ph of (PHOTOS[id] || []).slice(0, per)) photos.push({ ph, id });
      return { cat, photos: photos.slice(0, grid ? 4 : 12), a: deg(slotAngle(slots, ci)) };
    });
    total = clusters.reduce((n, c) => n + c.photos.length, 0);

    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6 * (640 / 1200)),
      new THREE.MeshBasicMaterial({ map: panelTexture(ev, total), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
    );
    ringPos(0, 2.8, 2.45, panel.position);
    panel.lookAt(eye);
    panel.scale.set(1, 0.001, 1);
    panel.renderOrder = 2;
    panel.userData.base = 0;
    this.panelDim = 0;
    this.group.add(panel);
    this.panel = panel;
    this.tweens.to(0.7, (e) => {
      panel.scale.y = Math.max(0.001, e);
      panel.userData.base = Math.min(1, e * 1.6);
    }, { delay: delay + 0.1, ease: ease.outExpo });

    let n = 0;
    clusters.forEach((cl, ci) => {
      const yc = 1.55;
      const title = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.5 * (160 / 768)),
        new THREE.MeshBasicMaterial({ map: titleTexture(cl.cat.title, hex), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
      );
      ringPos(cl.a, yc + 1.2, R, title.position);
      title.lookAt(eye);
      this.group.add(title);
      this.extras.push({ obj: title, mat: title.material, map: title.material.map });
      this.tweens.to(0.6, (e) => (title.material.opacity = e), { delay: delay + 0.5 + ci * 0.12 });
      if (!grid) {
        if (cl.photos.length) this._buildDisplay(cl, ci, hex, fromPos, delay, texSet);
        return;
      }

      cl.photos.forEach(({ ph, id }, k) => {
        const aspect = ph.w / ph.h;
        const w = Math.min(CELL, CELL * aspect);
        const col = k % 2;
        const row = Math.floor(k / 2);
        const target = ringPos(cl.a + ((col ? 1 : -1) * 0.47) / R, yc + (row ? -1 : 1) * 0.47, R, new THREE.Vector3());
        const g = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0x0c2240, transparent: true, opacity: 1, toneMapped: false });
        const photo = new THREE.Mesh(planeGeo, mat);
        photo.scale.set(w, w / aspect, 1);
        const fmat = new THREE.MeshBasicMaterial({ color: frameWhite, transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false });
        const frame = new THREE.Mesh(chamferFrameGeometry(w, w / aspect, 0.014, 0.05), fmat);
        frame.position.z = -0.003;
        g.add(frame, photo);
        g.position.copy(fromPos);
        g.scale.setScalar(0.0001);
        g.lookAt(eye);
        this.group.add(g);
        const item = {
          g, photo, frame, mat, fmat, target, home: target.clone(), aspect, w, hover: 0, dim: 0, focusT: 0,
          md: `assets/photos/${id}/md/${ph.file}`, lg: `assets/photos/${id}/lg/${ph.file}`, tex: null, lgTex: null, flying: true, hovered: false, alive: true, geo: frame.geometry,
        };
        this.items.push(item);
        const ctrl = new THREE.Vector3().addVectors(fromPos, target).multiplyScalar(0.5);
        ctrl.y += 0.9;
        ctrl.multiplyScalar(1.15);
        const start = fromPos.clone();
        const tmp = new THREE.Vector3();
        this.tweens.to(1.05, (e, p) => {
          if (!item.alive) return;
          tmp.copy(start).multiplyScalar((1 - e) * (1 - e)).addScaledVector(ctrl, 2 * e * (1 - e)).addScaledVector(target, e * e);
          g.position.copy(tmp);
          g.scale.setScalar(Math.max(0.0001, ease.outBack(Math.min(1, p * 1.15), 1.3)));
          g.lookAt(this.eye());
        }, { delay: delay + 0.2 + n++ * 0.05, ease: ease.outCubic, done: () => {
          item.flying = false;
          item.handler.enabled = true;
        } });
        item.owns = !shared.has(item.md);
        if (item.owns) shared.set(item.md, this.queue.load(item.md));
        shared.get(item.md).then((tex) => {
          if (!item.alive || token !== this.token) return item.owns && disposeTexture(tex);
          item.tex = tex;
          mat.map = tex;
          mat.color.set(0xffffff);
          mat.needsUpdate = true;
        });
        item.handler = { enabled: false, dwell: 1.5, onHover: (h) => (item.hovered = h), onSelect: () => this.toggleFocus(item) };
        this.input.add(photo, item.handler);
      });
    });
    if (hasAwards) {
      const aa = deg(slotAngle(slots, slots - 1));
      const title = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.5 * (160 / 768)),
        new THREE.MeshBasicMaterial({ map: titleTexture('Awards', hex), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
      );
      ringPos(aa, 1.55 + 1.2, R, title.position);
      title.lookAt(eye);
      this.group.add(title);
      this.extras.push({ obj: title, mat: title.material, map: title.material.map });
      this.tweens.to(0.6, (e) => (title.material.opacity = e), { delay: delay + 0.5 + cats.length * 0.12 });
      this._buildAwards(ev, hex, texSet, delay, aa);
    }
  }

  _dropExtras(animate) {
    this.closeViewer(true);
    if (this.awardsSet) {
      const aws = this.awardsSet;
      this.awardsSet = null;
      aws.dead = true;
      const end = () => {
        this.group.remove(aws.root);
        aws.dispose();
      };
      if (animate) {
        const s0 = aws.root.scale.x;
        aws.update = () => {};
        this.tweens.to(0.4, (e) => aws.root.scale.setScalar(Math.max(0.0001, s0 * (1 - e))), { ease: ease.inCubic, done: end });
      } else end();
    }
    const displays = this.displays;
    this.displays = [];
    const sets = this.texSets;
    this.texSets = [];
    for (const d of displays) {
      d.dead = true;
      for (const { mesh } of d.handlers) this.input.remove(mesh);
      const end = () => {
        this.group.remove(d.root);
        d.dispose();
        if (d.openBtn) d.openBtn.dispose();
      };
      if (animate) {
        const s0 = d.root.scale.x;
        this.tweens.to(0.4, (e) => d.root.scale.setScalar(Math.max(0.0001, s0 * (1 - e))), { ease: ease.inCubic, done: end });
      } else end();
    }
    if (sets.length) {
      if (animate) this.tweens.to(0.5, () => {}, { done: () => sets.forEach((s) => s.dispose()) });
      else sets.forEach((s) => s.dispose());
    }
    const list = this.extras;
    this.extras = [];
    this.avatars = [];
    for (const ex of list) {
      if (ex.avatar) {
        const av = ex.avatar;
        const from = av.show;
        if (animate) {
          this.tweens.to(0.35, (e) => (av.show = from * (1 - e)), {
            ease: ease.inCubic,
            done: () => {
              this.group.remove(av.group);
              av.dispose();
            },
          });
        } else {
          this.group.remove(av.group);
          av.dispose();
        }
      } else {
        const done = () => {
          this.group.remove(ex.obj);
          ex.map.dispose();
          ex.mat.dispose();
        };
        if (animate) this.tweens.to(0.3, (e) => (ex.mat.opacity = 1 - e), { done });
        else done();
      }
    }
  }

  closeNow(toPos) {
    this._dropExtras(true);
    const geos = this.items.map((i) => i.geo);
    const r = super.closeNow(toPos);
    if (geos.length) this.tweens.to(1.2, () => {}, { done: () => geos.forEach((g) => g.dispose()) });
    return r;
  }

  clearImmediate() {
    this._dropExtras(false);
    super.clearImmediate();
  }

  update(dt) {
    super.update(dt);
    this.time += dt;
    for (const av of this.avatars) av.update(this.time, LOCAL_EYE);
    if (this.awardsSet) this.awardsSet.update(dt, this.time);
    if (this.viewer && this.viewer.d.award) this.viewer.close.update(dt);
    for (const d of this.displays) {
      if (d.dead) continue;
      d.update(dt, this.time, d.paused);
      if (this.viewer && this.viewer.d === d) this.viewer.close.update(dt);
      if (d.openBtn) d.openBtn.update(dt);
      const c = d.cap;
      const ev = d.ctx.photos[d.current()]?.event || '';
      c.want = ev;
      if (c.shown !== c.want) {
        c.a = Math.max(0, c.a - dt * 4);
        if (c.a === 0) {
          if (c.mat.map) c.mat.map.dispose();
          c.mat.map = c.want ? captionTexture(c.want, c.hex) : null;
          c.mat.needsUpdate = true;
          c.shown = c.want;
        }
      } else if (c.shown) c.a = Math.min(1, c.a + dt * 3);
      c.mat.opacity = c.a * (c.mat.map ? 0.95 : 0);
    }
  }
}
