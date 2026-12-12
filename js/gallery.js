import * as THREE from 'three';
import { PHOTOS } from './photos.generated.js';
import { panelTexture, chamferFrameGeometry } from './ui.js';
import { disposeTexture } from './textures.js';
import { damp, ease, lerp } from './util.js';

const EYE = new THREE.Vector3(0, 1.6, 0);
const R = 3.3;
const W = 1.25;
const deg = THREE.MathUtils.degToRad;
const FILL = 20;
const planeGeo = new THREE.PlaneGeometry(1, 1);
const frameGeos = new Map();
const frameWhite = new THREE.Color(0x9fc2e6);
const frameOrange = new THREE.Color(0xff6a00);

function frameGeo(aspect) {
  const key = aspect.toFixed(3);
  if (!frameGeos.has(key)) frameGeos.set(key, chamferFrameGeometry(W, W / aspect, 0.016, 0.07));
  return frameGeos.get(key);
}

function layout(n) {
  const out = [];
  if (n <= 7) {
    const steps = [38, -38, 78, -78, 118, -118, 165];
    for (let i = 0; i < n; i++) out.push({ a: deg(steps[i]), y: 1.68 });
    return out;
  }
  const top = Math.ceil(n / 2);
  const bottom = n - top;
  const from = 34;
  const to = 326;
  const step = (to - from) / (top - 1);
  for (let i = 0; i < top; i++) out.push({ a: deg(from + i * step), y: 2.22 });
  const step2 = bottom > 1 ? (to - from - step) / (bottom - 1) : 0;
  for (let i = 0; i < bottom; i++) out.push({ a: deg(from + step / 2 + i * step2), y: 1.17 });
  return out;
}

function placeOnRing(a, y, r, target) {
  return target.set(Math.sin(a) * r, y, -Math.cos(a) * r);
}

export class Gallery {
  constructor({ parent, tweens, input, queue, camera }) {
    this.parent = parent;
    this.tweens = tweens;
    this.input = input;
    this.queue = queue;
    this.camera = camera;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    this.currentId = null;
    this.panel = null;
    this.focused = null;
    this.token = 0;
    this.onPhotoOpen = null;
    this._eye = new THREE.Vector3();
  }

  eye() {
    return this.parent.localToWorld(this._eye.copy(EYE));
  }

  open(event, fromPos) {
    const token = ++this.token;
    const closing = this.closeNow(fromPos);
    this.currentId = event.id;
    const delay = closing ? 0.28 : 0;
    const photos = PHOTOS[event.id] || [];
    const count = photos.length ? Math.max(photos.length, FILL) : 0;
    const list = Array.from({ length: count }, (_, i) => photos[i % photos.length]);
    const slots = layout(list.length);
    const shared = new Map();
    const base = `assets/photos/${event.id}`;

    const panelMat = new THREE.MeshBasicMaterial({ map: panelTexture(event, photos.length), transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6 * (640 / 1200)), panelMat);
    placeOnRing(0, 1.66, 2.45, panel.position);
    panel.lookAt(this.eye());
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

    list.forEach((ph, i) => {
      const aspect = ph.w / ph.h;
      const slot = slots[i];
      const g = new THREE.Group();
      const target = placeOnRing(slot.a, slot.y, R, new THREE.Vector3());
      const mat = new THREE.MeshBasicMaterial({ color: 0x0c2240, transparent: true, opacity: 1, toneMapped: false });
      const photo = new THREE.Mesh(planeGeo, mat);
      photo.scale.set(W, W / aspect, 1);
      const fmat = new THREE.MeshBasicMaterial({ color: frameWhite, transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false });
      const frame = new THREE.Mesh(frameGeo(aspect), fmat);
      frame.position.z = -0.003;
      g.add(frame, photo);
      g.position.copy(fromPos);
      g.scale.setScalar(0.0001);
      g.lookAt(this.eye());
      this.group.add(g);

      const item = {
        g, photo, frame, mat, fmat, target, home: target.clone(), aspect, hover: 0, dim: 0, focusT: 0,
        md: `${base}/md/${ph.file}`, lg: `${base}/lg/${ph.file}`, tex: null, lgTex: null, flying: true, hovered: false, alive: true,
      };
      this.items.push(item);

      const ctrl = new THREE.Vector3().addVectors(fromPos, target).multiplyScalar(0.5);
      ctrl.y += 0.9;
      ctrl.multiplyScalar(1.15);
      const start = fromPos.clone();
      const tmp = new THREE.Vector3();
      this.tweens.to(1.05, (e, p) => {
        if (!item.alive) return;
        const u = e;
        tmp.copy(start).multiplyScalar((1 - u) * (1 - u)).addScaledVector(ctrl, 2 * u * (1 - u)).addScaledVector(target, u * u);
        g.position.copy(tmp);
        g.scale.setScalar(Math.max(0.0001, ease.outBack(Math.min(1, p * 1.15), 1.3)));
        g.lookAt(this.eye());
      }, { delay: delay + 0.18 + i * 0.045, ease: ease.outCubic, done: () => {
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

      item.handler = {
        enabled: false,
        dwell: 1.5,
        onHover: (h) => (item.hovered = h),
        onSelect: () => this.toggleFocus(item),
      };
      this.input.add(photo, item.handler);
    });
  }

  toggleFocus(item) {
    if (this.focused === item) return this.unfocus();
    if (this.focused) this.unfocus(true);
    this.focused = item;
    const cam = this.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    dir.y = Math.max(-0.25, Math.min(0.25, dir.y));
    dir.normalize();
    const camPos = new THREE.Vector3();
    cam.getWorldPosition(camPos);
    const worldTarget = camPos.clone().addScaledVector(dir, 1.75);
    const localTarget = this.group.worldToLocal(worldTarget.clone());
    const from = item.g.position.clone();
    const scaleTo = 1.75 / (item.w || W);
    const look = this.group.worldToLocal(camPos.clone());
    this.setOnTop(item, true);
    this.tweens.to(0.65, (e) => {
      item.g.position.lerpVectors(from, localTarget, e);
      item.g.scale.setScalar(lerp(1, scaleTo, e));
      item.g.lookAt(this.group.localToWorld(look.clone()));
    }, { ease: ease.inOutCubic });
    this.queue.load(item.lg).then((tex) => {
      if (this.focused !== item || !item.alive) return disposeTexture(tex);
      item.lgTex = tex;
      item.mat.map = tex;
      item.mat.needsUpdate = true;
    });
    if (this.onPhotoOpen) this.onPhotoOpen();
  }

  setOnTop(item, on) {
    item.mat.depthTest = !on;
    item.fmat.depthTest = !on;
    item.photo.renderOrder = on ? 31 : 0;
    item.frame.renderOrder = on ? 30 : 0;
  }

  unfocus(fast = false) {
    const item = this.focused;
    if (!item) return;
    this.focused = null;
    const from = item.g.position.clone();
    const fromScale = item.g.scale.x;
    this.tweens.to(fast ? 0.35 : 0.6, (e) => {
      if (!item.alive) return;
      item.g.position.lerpVectors(from, item.home, e);
      item.g.scale.setScalar(lerp(fromScale, 1, e));
      item.g.lookAt(this.eye());
    }, {
      ease: ease.inOutCubic,
      done: () => {
        this.setOnTop(item, false);
        if (item.lgTex) {
          item.mat.map = item.tex;
          item.mat.needsUpdate = true;
          disposeTexture(item.lgTex);
          item.lgTex = null;
        }
      },
    });
  }

  closeNow(toPos) {
    if (!this.currentId) return false;
    this.focused = null;
    const items = this.items;
    const panel = this.panel;
    this.items = [];
    this.panel = null;
    this.currentId = null;
    items.forEach((item, i) => {
      item.alive = false;
      this.input.remove(item.photo);
      const from = item.g.position.clone();
      const s0 = item.g.scale.x;
      this.tweens.to(0.42, (e) => {
        item.g.position.lerpVectors(from, toPos, e);
        item.g.scale.setScalar(Math.max(0.0001, s0 * (1 - e)));
      }, {
        delay: i * 0.012,
        ease: ease.inCubic,
        done: () => {
          this.group.remove(item.g);
          item.mat.dispose();
          item.fmat.dispose();
          if (item.owns) disposeTexture(item.tex);
          disposeTexture(item.lgTex);
        },
      });
    });
    if (panel) {
      this.tweens.to(0.3, (e) => {
        panel.scale.y = Math.max(0.001, 1 - e);
        panel.material.opacity = 1 - e;
      }, {
        ease: ease.inCubic,
        done: () => {
          this.group.remove(panel);
          panel.material.map.dispose();
          panel.material.dispose();
          panel.geometry.dispose();
        },
      });
    }
    return true;
  }

  clearImmediate() {
    this.token++;
    for (const item of this.items) {
      item.alive = false;
      this.input.remove(item.photo);
      this.group.remove(item.g);
      item.mat.dispose();
      item.fmat.dispose();
      if (item.owns) disposeTexture(item.tex);
      disposeTexture(item.lgTex);
    }
    if (this.panel) {
      this.group.remove(this.panel);
      this.panel.material.map.dispose();
      this.panel.material.dispose();
    }
    this.items = [];
    this.panel = null;
    this.currentId = null;
    this.focused = null;
  }

  update(dt) {
    const anyFocus = !!this.focused;
    for (const item of this.items) {
      item.hover = damp(item.hover, item.hovered ? 1 : 0, 12, dt);
      item.dim = damp(item.dim, anyFocus && this.focused !== item ? 1 : 0, 6, dt);
      item.fmat.color.copy(frameWhite).lerp(frameOrange, item.hover);
      item.fmat.opacity = (0.3 + 0.7 * item.hover) * (1 - item.dim * 0.8);
      item.mat.opacity = 1 - item.dim * 0.78;
      if (!item.flying && this.focused !== item) {
        const s = 1 + 0.045 * item.hover;
        item.g.scale.setScalar(damp(item.g.scale.x, s, 10, dt));
      }
    }
    this.panelDim = damp(this.panelDim || 0, anyFocus ? 1 : 0, 6, dt);
    if (this.panel) this.panel.material.opacity = this.panel.userData.base * (1 - 0.75 * this.panelDim);
  }
}
