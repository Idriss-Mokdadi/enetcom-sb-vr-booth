import * as THREE from 'three';
import { canvasTexture } from './textures.js';
import { damp } from './util.js';

export const AWARD_STYLES = [
  { id: 'pedestals', label: 'Pedestal ring' },
  { id: 'wall', label: 'Hall of Fame wall' },
];

const EYE = new THREE.Vector3(0, 1.6, 0);
const ringPos = (a, y, r, t = new THREE.Vector3()) => t.set(Math.sin(a) * r, y, -Math.cos(a) * r);

function wrapLines(g, text, max, lines = 2) {
  const words = text.split(/\s+/);
  const out = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > max && cur) {
      out.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…';
  }
  return out;
}

function labelTexture(title, hex) {
  return canvasTexture(1024, 240, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(8,20,42,0.88)';
    g.beginPath();
    g.roundRect(8, 8, w - 16, h - 16, 26);
    g.fill();
    g.strokeStyle = hex;
    g.lineWidth = 5;
    g.stroke();
    g.font = '700 58px Montserrat';
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = wrapLines(g, title, w - 90);
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 70));
  });
}

function grid(n) {
  if (n <= 3) return [n, 1];
  if (n === 4) return [2, 2];
  if (n <= 6) return [3, 2];
  return [Math.ceil(n / 3), 3];
}

export function buildAwards(style, ctx) {
  const { awards, hex, tex, onSelect, input, angle: A, gap } = ctx;
  const root = new THREE.Group();
  const disposables = [];
  const track = (o) => (disposables.push(o), o);
  const col = new THREE.Color(hex);
  const gold = track(new THREE.MeshPhysicalMaterial({ color: 0xf3c252, metalness: 1, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x6a4200, emissiveIntensity: 0.6, envMapIntensity: 2.2 }));
  const dark = track(new THREE.MeshPhysicalMaterial({ color: 0x0b1a33, metalness: 0.2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  const items = [];
  const n = awards.length;
  const W = gap * 0.9;
  const slots = [];

  if (style === 'wall') {
    const rw = 3.25;
    const [cols, rows] = grid(n);
    const cellA = W / cols;
    const H = Math.min(1.5, 0.78 * rows + 0.1);
    const cellH = (H - 0.1) / rows;
    const size = Math.min(rw * cellA * 0.72, cellH - 0.2);
    const yc = 1.6;
    const arc = (r, h) => track(new THREE.CylinderGeometry(r, r, h, 48, 1, true, Math.PI - (A + W / 2 + 0.03), W + 0.06));
    const wall = new THREE.Mesh(arc(rw + 0.05, H + 0.1), track(new THREE.MeshPhysicalMaterial({ color: 0x0a1830, metalness: 0.15, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.BackSide })));
    wall.position.y = yc;
    root.add(wall);
    const trimMat = track(new THREE.MeshBasicMaterial({ color: 0xf3c252, side: THREE.DoubleSide, toneMapped: false }));
    for (const dy of [(H + 0.1) / 2, -(H + 0.1) / 2]) {
      const trim = new THREE.Mesh(arc(rw + 0.02, 0.03), trimMat);
      trim.position.y = yc + dy;
      root.add(trim);
    }
    awards.forEach((aw, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const inRow = Math.min(cols, n - r * cols);
      const a = A + (c - (inRow - 1) / 2) * cellA;
      const y = yc + H / 2 - 0.05 - cellH * (r + 0.5) + 0.07;
      slots.push({ a, y, r: rw - 0.04, size });
    });
  } else {
    const rp = 2.95;
    const step = Math.min(W / Math.max(1, n), 0.32);
    const size = Math.min(0.52, rp * step * 0.82);
    awards.forEach((aw, i) => {
      const a = A + (i - (n - 1) / 2) * step;
      slots.push({ a, y: 1.32 + size / 2, r: rp, size, ped: true });
    });
  }

  awards.forEach((aw, i) => {
    const s = slots[i];
    const g = new THREE.Group();
    ringPos(s.a, s.y, s.r, g.position);
    g.lookAt(EYE.x, s.y, EYE.z);
    root.add(g);
    const asp = aw.w / aw.h;
    const fw = asp >= 1 ? s.size : s.size * asp;
    const fh = fw / asp;
    const frame = new THREE.Group();
    g.add(frame);
    const edge = new THREE.Mesh(track(new THREE.PlaneGeometry(fw + 0.05, fh + 0.05)), gold);
    const mat = new THREE.Mesh(track(new THREE.PlaneGeometry(fw + 0.02, fh + 0.02)), track(new THREE.MeshBasicMaterial({ color: 0x0c2240, toneMapped: false })));
    const poster = new THREE.Mesh(track(new THREE.PlaneGeometry(fw, fh)), track(new THREE.MeshBasicMaterial({ color: 0x1a2a48, toneMapped: false })));
    mat.position.z = 0.004;
    poster.position.z = 0.008;
    frame.add(edge, mat, poster);

    const lw = Math.max(fw + 0.06, 0.42);
    const label = new THREE.Mesh(track(new THREE.PlaneGeometry(lw, lw * (240 / 1024))), track(new THREE.MeshBasicMaterial({ map: track(labelTexture(aw.title, hex)), transparent: true, depthWrite: false, toneMapped: false })));
    label.position.set(0, -fh / 2 - 0.035 - (lw * 240) / 1024 / 2, 0.02);
    g.add(label);

    const bar = new THREE.Mesh(track(new THREE.PlaneGeometry(lw - 0.04, 0.012)), track(new THREE.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false })));
    bar.position.set(0, label.position.y - (lw * 240) / 1024 / 2 - 0.02, 0.02);
    bar.scale.x = 0.0001;
    g.add(bar);

    const it = { g, frame, hover: 0, hovered: false, bar, phase: Math.random() * 6 };

    if (s.ped) {
      const top = label.position.y - (lw * 240) / 1024 / 2 - 0.05;
      const h = s.y + top;
      const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.18, h, 48)), dark);
      ped.position.set(0, top - h / 2, -0.12);
      g.add(ped);
      for (const yy of [top - 0.01, top - h + 0.04]) {
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(yy === top - 0.01 ? 0.152 : 0.182, 0.009, 10, 64)), gold);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(0, yy, -0.12);
        g.add(ring);
      }
      const beam = new THREE.Mesh(
        track(new THREE.ConeGeometry(s.size * 0.75, 1.1, 32, 1, true)),
        track(new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xfff0c8), 0.6), transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }))
      );
      beam.position.set(0, fh / 2 + 0.35, -0.05);
      g.add(beam);
      it.beam = beam;
    }

    const hit = new THREE.Mesh(track(new THREE.PlaneGeometry(fw + 0.1, fh + 0.1)), track(new THREE.MeshBasicMaterial({ visible: false })));
    hit.position.z = 0.03;
    g.add(hit);
    it.hit = hit;
    it.h = {
      dwell: 1.3,
      enabled: false,
      onHover: (on) => (it.hovered = on),
      onProgress: (p) => (bar.scale.x = Math.max(0.0001, p)),
      onSelect: () => onSelect(aw, g),
    };
    input.add(hit, it.h);

    tex(aw, i).then((t) => {
      if (!t || it.dead) return;
      poster.material.map = t;
      poster.material.color.set(0xffffff);
      poster.material.needsUpdate = true;
    });
    items.push(it);
  });

  root.scale.setScalar(0.0001);
  let show = 0;
  return {
    root,
    count: n,
    enable() {
      for (const it of items) it.h.enabled = true;
    },
    update(dt, t) {
      show = damp(show, 1, 3, dt);
      root.scale.setScalar(Math.max(0.0001, show));
      for (const it of items) {
        it.hover = damp(it.hover, it.hovered ? 1 : 0, 10, dt);
        it.frame.scale.setScalar(1 + 0.08 * it.hover);
        it.frame.position.z = 0.06 * it.hover;
        if (!it.hovered) it.bar.scale.x = Math.max(0.0001, it.bar.scale.x * (1 - Math.min(1, dt * 8)));
        if (it.beam) it.beam.material.opacity = 0.06 + 0.02 * Math.sin(t * 1.3 + it.phase) + 0.08 * it.hover;
      }
    },
    dispose() {
      for (const it of items) {
        it.dead = true;
        input.remove(it.hit);
      }
      for (const d of disposables) if (d && d.dispose) d.dispose();
    },
  };
}
