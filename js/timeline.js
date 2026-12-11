import * as THREE from 'three';
import { createTrack } from './ribbon.js';
import { glowTexture } from './textures.js';
import { nodeLabelTexture, progressRingMaterial, hintTexture } from './ui.js';
import { damp, lerp, ease, seg } from './util.js';
import { registerGlow, theme } from './themes.js';

export const ARC = { r: 1.55, y: 0.98, span: THREE.MathUtils.degToRad(58) };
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

function normUv(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - b.min.x) / (b.max.x - b.min.x), (pos.getY(i) - b.min.y) / (b.max.y - b.min.y));
  return geo;
}
function cardPath(w, h, c, path = new THREE.Shape()) {
  path.moveTo(-w / 2 + c, h / 2);
  path.lineTo(w / 2, h / 2);
  path.lineTo(w / 2, -h / 2 + c);
  path.lineTo(w / 2 - c, -h / 2);
  path.lineTo(-w / 2, -h / 2);
  path.lineTo(-w / 2, h / 2 - c);
  path.closePath();
  return path;
}
function hexPath(r, path = new THREE.Shape()) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    i ? path.lineTo(Math.sin(a) * r, Math.cos(a) * r) : path.moveTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  path.closePath();
  return path;
}
function frame(outer, inner) {
  const s = outer;
  const h = new THREE.Path();
  inner(h);
  s.holes.push(h);
  return normUv(new THREE.ShapeGeometry(s, 4));
}

const CW = 0.3;
const CH = 0.19;
export const TL_STYLES = {
  ring: {
    name: 'Ring',
    aspect: 1,
    disc: () => new THREE.CircleGeometry(0.088, 56),
    ring: () => new THREE.RingGeometry(0.091, 0.1, 72),
    dwell: () => new THREE.RingGeometry(0.108, 0.117, 72),
    labelY: 0.2,
    glow: 0.5,
  },
  cards: {
    name: 'Cards',
    aspect: CW / CH,
    disc: () => normUv(new THREE.ShapeGeometry(cardPath(CW, CH, 0.04), 4)),
    ring: () => frame(cardPath(CW + 0.018, CH + 0.018, 0.046), (p) => cardPath(CW, CH, 0.04, p)),
    dwell: () => frame(cardPath(CW + 0.05, CH + 0.05, 0.058), (p) => cardPath(CW + 0.032, CH + 0.032, 0.052, p)),
    labelY: 0.19,
    glow: 0.62,
  },
  hex: {
    name: 'Hex',
    aspect: 1,
    disc: () => normUv(new THREE.ShapeGeometry(hexPath(0.1), 1)),
    ring: () => frame(hexPath(0.112), (p) => hexPath(0.1, p)),
    dwell: () => frame(hexPath(0.13), (p) => hexPath(0.12, p)),
    labelY: 0.215,
    glow: 0.55,
  },
};
const labelGeo = new THREE.PlaneGeometry(0.52, 0.52 * (220 / 768));
const hitGeo = new THREE.PlaneGeometry(0.42, 0.4);

const white = new THREE.Color(0xdfeaf6);
const navy = new THREE.Color(0x0f2c52);
let ringBase = white;
const orange = new THREE.Color(0xff6a00);

export function createTimeline(events, thumbs, styleId = 'ring') {
  const ST = TL_STYLES[styleId] || TL_STYLES.ring;
  const discGeo = ST.disc();
  const ringGeo = ST.ring();
  const dwellGeo = ST.dwell();
  const glowGeo = new THREE.PlaneGeometry(ST.glow, ST.glow);
  ARC.span = THREE.MathUtils.degToRad(Math.min(90, 58 + Math.max(0, events.length - 4) * 8));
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
    const aspect = img.width / img.height / ST.aspect;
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
    label.position.y = ST.labelY;
    g.add(label);

    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.07;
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
  hint.position.y -= 0.14;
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
        nd.label.position.y = ST.labelY + 0.014 * nd.hover;
        nd.label.visible = nd.labelPop > 0.001;
      }
    },
  };
  return api;
}
