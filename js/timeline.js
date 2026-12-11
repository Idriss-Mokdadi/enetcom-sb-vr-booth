import * as THREE from 'three';
import { createTrack } from './ribbon.js';
import { glowTexture } from './textures.js';
import { nodeLabelTexture, progressRingMaterial, hintTexture } from './ui.js';
import { damp, lerp, ease, seg } from './util.js';
import { registerGlow, theme } from './themes.js';

export const ARC = { r: 1.42, y: 0.98, span: THREE.MathUtils.degToRad(58) };
const EYE = new THREE.Vector3(0, 1.6, 0);

export function arcPoint(f, target = new THREE.Vector3()) {
  const a = lerp(-ARC.span, ARC.span, f);
  return target.set(Math.sin(a) * ARC.r, ARC.y, -Math.cos(a) * ARC.r);
}

class ArcCurve extends THREE.Curve {
  getPoint(t, target = new THREE.Vector3()) {
    return arcPoint(t, target);
  }
}

const discGeo = new THREE.CircleGeometry(0.072, 56);
const ringGeo = new THREE.RingGeometry(0.075, 0.0815, 72);
const dwellGeo = new THREE.RingGeometry(0.089, 0.096, 72);
const glowGeo = new THREE.PlaneGeometry(0.42, 0.42);
const labelGeo = new THREE.PlaneGeometry(0.36, 0.36 * (220 / 768));
const hitGeo = new THREE.PlaneGeometry(0.34, 0.34);

const white = new THREE.Color(0xdfeaf6);
const navy = new THREE.Color(0x0f2c52);
let ringBase = white;
const orange = new THREE.Color(0xff6a00);

export function createTimeline(events, thumbs) {
  const group = new THREE.Group();
  const curve = new ArcCurve();
  const track = createTrack(curve);
  group.add(track);

  const tickPos = [];
  const ticks = 116;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let i = 0; i <= ticks; i++) {
    const f = i / ticks;
    arcPoint(f, p);
    const major = i % 10 === 0;
    q.copy(p).multiplyScalar(1.006);
    tickPos.push(q.x, p.y - 0.016, q.z, q.x, p.y - (major ? 0.04 : 0.026), q.z);
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPos, 3));
  const tickMat = new THREE.LineBasicMaterial({ color: 0x4f86c0, transparent: true, opacity: 0.55, depthWrite: false });
  const tickLines = new THREE.LineSegments(tickGeo, tickMat);
  tickLines.geometry.setDrawRange(0, 0);
  group.add(tickLines);

  const n = events.length;
  const nodes = events.map((ev, i) => {
    const f = n === 1 ? 0.5 : lerp(0.13, 0.87, i / (n - 1));
    const g = new THREE.Group();
    arcPoint(f, g.position);
    g.lookAt(EYE);

    const inner = new THREE.Group();
    g.add(inner);

    const glow = new THREE.Mesh(
      glowGeo,
      registerGlow(new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff6a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }))
    );
    glow.position.z = -0.004;
    const tex = thumbs[i];
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const img = tex.image;
    const aspect = img.width / img.height;
    if (aspect > 1) {
      tex.repeat.set(1 / aspect, 1);
      tex.offset.set((1 - 1 / aspect) / 2, 0);
    } else {
      tex.repeat.set(1, aspect);
      tex.offset.set(0, (1 - aspect) / 2);
    }
    const disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true }));
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: white, transparent: true, toneMapped: false }));
    ring.position.z = 0.001;
    const dwell = new THREE.Mesh(dwellGeo, progressRingMaterial(0xff7a1a));
    dwell.position.z = 0.002;
    inner.add(glow, disc, ring, dwell);

    const label = new THREE.Mesh(
      labelGeo,
      new THREE.MeshBasicMaterial({ map: nodeLabelTexture(ev.kicker, ev.title), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
    );
    label.position.y = 0.152;
    g.add(label);

    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.06;
    g.add(hit);

    group.add(g);
    inner.scale.setScalar(0.0001);
    return { ev, f, g, inner, glow, disc, ring, dwell, label, hit, hover: 0, act: 0, pop: 0, labelPop: 0, active: false, hovered: false };
  });

  const hint = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62 * (150 / 1024)),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  );
  arcPoint(0.5, hint.position);
  hint.position.y -= 0.105;
  hint.lookAt(EYE);
  group.add(hint);
  let hintTarget = 0;
  let hintOpacity = 0;

  let hintXr = false;
  function setHintText(xr) {
    hintXr = xr;
    const old = hint.material.map;
    hint.material.map = hintTexture(
      xr ? ['LOOK AT AN EVENT  ·  HOLD YOUR GAZE', 'OR POINT WITH THE CONTROLLER AND PULL THE TRIGGER'] : ['CLICK AN EVENT TO OPEN IT', 'DRAG TO LOOK AROUND  ·  360°']
    );
    hint.material.needsUpdate = true;
    if (old) old.dispose();
  }
  setHintText(false);

  const api = {
    group,
    nodes,
    track,
    hint,
    setHintText,
    refreshTheme() {
      const t = theme.current;
      ringBase = t.light ? navy : white;
      track.material.uniforms.uBase.value.set(...t.track);
      tickMat.color.set(t.light ? 0x6a8db3 : 0x4f86c0);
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
      track.material.uniforms.uReveal.value = reveal;
      tickLines.geometry.setDrawRange(0, Math.floor(reveal * (ticks + 1)) * 2);
      for (const nd of nodes) {
        const at = start + (dur * Math.acos(1 - 2 * nd.f)) / Math.PI;
        nd.pop = ease.outBack(seg(t, at - 0.05, at + 0.5), 2.2);
        nd.labelPop = ease.outCubic(seg(t, at + 0.15, at + 0.75));
      }
      return reveal;
    },
    setActive(id) {
      for (const nd of nodes) nd.active = nd.ev.id === id;
      const a = nodes.find((nd) => nd.active);
      track.material.uniforms.uActive.value = a ? a.f : -1;
    },
    nodeWorldPos(id, target = new THREE.Vector3()) {
      const nd = nodes.find((x) => x.ev.id === id);
      return nd.disc.getWorldPosition(target);
    },
    update(dt, time) {
      track.material.uniforms.uTime.value = time;
      hintOpacity = damp(hintOpacity, hintTarget, 4, dt);
      hint.material.opacity = hintOpacity * (0.75 + 0.25 * Math.sin(time * 2.2));
      hint.visible = hintOpacity > 0.01;
      for (const nd of nodes) {
        nd.hover = damp(nd.hover, nd.hovered ? 1 : 0, 12, dt);
        nd.act = damp(nd.act, nd.active ? 1 : 0, 8, dt);
        const breathe = nd.active ? Math.sin(time * 3) * 0.02 : 0;
        const s = Math.max(0.0001, nd.pop * (1 + 0.16 * nd.hover + 0.08 * nd.act + breathe));
        nd.inner.scale.setScalar(s);
        nd.ring.material.color.copy(ringBase).lerp(orange, Math.max(nd.hover, nd.act));
        nd.glow.material.opacity = nd.pop * (0.12 + 0.55 * nd.hover + 0.4 * nd.act);
        nd.label.material.opacity = nd.labelPop * (0.72 + 0.28 * Math.max(nd.hover, nd.act));
        nd.label.position.y = 0.152 + 0.014 * nd.hover;
        nd.label.visible = nd.labelPop > 0.001;
      }
    },
  };
  return api;
}
