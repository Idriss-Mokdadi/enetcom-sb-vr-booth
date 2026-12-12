import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { progressRingMaterial } from './ui.js';

function isShown(o) {
  while (o) {
    if (!o.visible) return false;
    o = o.parent;
  }
  return true;
}

const GAZE_UP = 0.14;

export class Input {
  constructor({ renderer, camera, scene, dom }) {
    this.renderer = renderer;
    this.camera = camera;
    this.scene = scene;
    this.dom = dom;
    this.targets = [];
    this.raycaster = new THREE.Raycaster();
    this.locked = false;
    this.onLockedSelect = null;
    this.onActivity = null;
    this.gazeDesktop = false;

    this.mouse = new THREE.Vector2();
    this.mouseInside = false;
    this.mouseHit = null;
    this.drag = { down: false, moved: false, x: 0, y: 0, t: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.yawT = 0;
    this.pitchT = 0;

    this.gaze = { handler: null, t: 0, consumed: false, blocked: null, offT: 0 };
    this.makeReticle();
    this.setupMouse();
    this.controllers = [0, 1].map((i) => this.makeController(i));

    this._o = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }

  add(mesh, handler) {
    handler.enabled = handler.enabled ?? true;
    handler.hovered = false;
    mesh.userData.handler = handler;
    this.targets.push(mesh);
  }

  remove(mesh) {
    const i = this.targets.indexOf(mesh);
    if (i >= 0) this.targets.splice(i, 1);
    const h = mesh.userData.handler;
    if (h && h.onHover && h.hovered) h.onHover(false);
    if (this.gaze.handler === h) this.gaze.handler = null;
  }

  makeReticle() {
    const g = new THREE.Group();
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.0045, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, toneMapped: false })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.0095, 0.0118, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false, toneMapped: false })
    );
    const fillMat = progressRingMaterial(0xff7a1a);
    fillMat.depthTest = false;
    const fill = new THREE.Mesh(new THREE.RingGeometry(0.0088, 0.0135, 48), fillMat);
    for (const m of [dot, ring, fill]) m.renderOrder = 100;
    g.add(ring, fill, dot);
    g.position.set(0, Math.sin(GAZE_UP) * 2, -Math.cos(GAZE_UP) * 2);
    g.scale.setScalar(2);
    g.visible = false;
    this.camera.add(g);
    this.reticle = { g, dot, ring, fill };
  }

  makeController(i) {
    const ctrl = this.renderer.xr.getController(i);
    this.scene.add(ctrl);
    const beamGeo = new THREE.CylinderGeometry(0.0012, 0.0035, 1, 8, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    beamGeo.translate(0, 0, -0.5);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    tip.scale.setScalar(0.05);
    ctrl.add(beam);
    this.scene.add(tip);
    const c = { ctrl, beam, tip, source: null, hit: null };
    ctrl.visible = false;
    tip.visible = false;
    ctrl.addEventListener('connected', (e) => {
      c.source = e.data;
      ctrl.visible = e.data.targetRayMode === 'tracked-pointer';
    });
    ctrl.addEventListener('disconnected', () => {
      c.source = null;
      ctrl.visible = false;
      tip.visible = false;
    });
    ctrl.addEventListener('select', () => {
      this.activity();
      if (c.hit) return this.fire(c.hit);
      if (this.locked) return this.onLockedSelect && this.onLockedSelect();
      else if (c.source && c.source.targetRayMode === 'gaze' && this.gaze.handler) this.fire(this.gaze.handler);
    });
    return c;
  }

  setupMouse() {
    const el = this.dom;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.mouseInside = true;
      if (this.drag.down) {
        const dx = e.clientX - this.drag.x;
        const dy = e.clientY - this.drag.y;
        if (!this.drag.moved && Math.hypot(dx, dy) > 5) this.drag.moved = true;
        if (this.drag.moved) {
          this.yawT += dx * 0.0042;
          this.pitchT += dy * 0.0042;
          this.pitchT = Math.max(-1.25, Math.min(1.25, this.pitchT));
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
          this.activity();
        }
      }
    });
    el.addEventListener('pointerleave', () => (this.mouseInside = false));
    el.addEventListener('pointerdown', (e) => {
      this.drag = { down: true, moved: false, x: e.clientX, y: e.clientY, t: performance.now() };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointerup', (e) => {
      const wasClick = this.drag.down && !this.drag.moved;
      this.drag.down = false;
      el.releasePointerCapture(e.pointerId);
      if (!wasClick) return;
      this.activity();
      if (this.mouseHit) return this.fire(this.mouseHit);
      if (this.locked) return this.onLockedSelect && this.onLockedSelect();
    });
    window.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'ArrowLeft') this.yawT += 0.12;
      if (k === 'ArrowRight') this.yawT -= 0.12;
      if (k === 'ArrowUp') this.pitchT = Math.min(1.25, this.pitchT + 0.1);
      if (k === 'ArrowDown') this.pitchT = Math.max(-1.25, this.pitchT - 0.1);
    });
  }

  activity() {
    if (this.onActivity) this.onActivity();
  }

  fire(handler) {
    if (handler && handler.enabled && handler.onSelect) handler.onSelect();
  }

  cast(origin, dir, onlyAlways = false, noGazeOnly = false) {
    this.raycaster.set(origin, dir);
    this.raycaster.far = 40;
    const hits = this.raycaster.intersectObjects(this.targets, false);
    for (const h of hits) {
      const hd = h.object.userData.handler;
      if (hd && hd.enabled && (!onlyAlways || hd.always) && !(noGazeOnly && hd.gazeOnly) && isShown(h.object)) return { handler: hd, distance: h.distance, point: h.point };
    }
    return null;
  }

  update(dt, xr) {
    const hovered = new Set();
    const cam = this.camera;

    if (!xr) {
      const k = 1 - Math.exp(-14 * dt);
      this.yaw += (this.yawT - this.yaw) * k;
      this.pitch += (this.pitchT - this.pitch) * k;
      cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      cam.updateMatrixWorld();
      this.mouseHit = null;
      if (this.mouseInside && !this.drag.moved && !this.gazeDesktop) {
        this.raycaster.setFromCamera(this.mouse, cam);
        const hit = this.cast(this.raycaster.ray.origin.clone(), this.raycaster.ray.direction.clone(), this.locked, true);
        if (hit) {
          this.mouseHit = hit.handler;
          hovered.add(hit.handler);
        }
      }
      this.dom.style.cursor = this.drag.moved ? 'grabbing' : this.mouseHit ? 'pointer' : 'grab';
      for (const c of this.controllers) c.tip.visible = false;
    } else {
      for (const c of this.controllers) {
        c.hit = null;
        if (!c.ctrl.visible) {
          c.tip.visible = false;
          c.beam.scale.z = 0.6;
          continue;
        }
        this._m.identity().extractRotation(c.ctrl.matrixWorld);
        this._o.setFromMatrixPosition(c.ctrl.matrixWorld);
        this._d.set(0, 0, -1).applyMatrix4(this._m);
        const hit = this.cast(this._o, this._d, this.locked, true);
        if (hit) {
          c.hit = hit.handler;
          hovered.add(hit.handler);
          c.beam.scale.z = hit.distance;
          c.tip.position.copy(hit.point);
          c.tip.visible = true;
          c.beam.material.color.setHex(0xffa060);
        } else {
          c.beam.scale.z = 3;
          c.tip.visible = false;
          c.beam.material.color.setHex(0x9fd0ff);
        }
      }
    }

    const useGaze = xr || this.gazeDesktop;
    const ret = this.reticle;
    ret.g.visible = useGaze;
    let progress = 0;
    if (useGaze) {
      cam.getWorldPosition(this._o);
      this._d.set(0, Math.sin(GAZE_UP), -Math.cos(GAZE_UP)).transformDirection(cam.matrixWorld);
      const hit = this.cast(this._o, this._d, this.locked);
      const h = hit ? hit.handler : null;
      if (h) hovered.add(h);
      if (this.gaze.blocked) {
        if (h === this.gaze.blocked) this.gaze.offT = 0;
        else if ((this.gaze.offT += dt) > 0.6) this.gaze.blocked = null;
      }
      if (h !== this.gaze.handler) {
        this.gaze.handler = h;
        this.gaze.t = 0;
        this.gaze.consumed = h !== null && h === this.gaze.blocked;
      }
      if (h && !this.gaze.consumed && !h.noDwell) {
        this.gaze.t += dt;
        progress = Math.min(1, this.gaze.t / (h.dwell || 1.2));
        if (progress >= 1) {
          this.gaze.consumed = true;
          this.gaze.blocked = h;
          this.gaze.offT = 0;
          progress = 0;
          this.activity();
          this.fire(h);
        }
      }
      const d = hit ? Math.max(0.4, Math.min(8, hit.distance - 0.02)) : 2.2;
      ret.g.position.set(0, Math.sin(GAZE_UP) * d, -Math.cos(GAZE_UP) * d);
      ret.g.scale.setScalar(d);
      ret.fill.material.uniforms.uProgress.value = progress;
      ret.ring.material.opacity = h ? 0.85 : 0.3;
      ret.dot.material.color.setHex(h ? 0xffa060 : 0xffffff);
    }

    for (const m of this.targets) {
      const hd = m.userData.handler;
      const on = hovered.has(hd);
      if (on !== hd.hovered) {
        hd.hovered = on;
        if (hd.onHover) hd.onHover(on);
      }
      if (hd.onProgress) hd.onProgress(this.gaze.handler === hd ? progress : 0);
    }
  }
}
