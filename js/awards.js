import * as THREE from 'three';
import { canvasTexture } from './textures.js';
import { progressRingMaterial } from './ui.js';
import { damp } from './util.js';

export const AWARD_STYLES = [
  { id: 'wall', label: 'Hall of Fame wall' },
  { id: 'pedestals', label: 'Pedestal ring' },
  { id: 'stars', label: 'Trophy constellation' },
];

const EYE = new THREE.Vector3(0, 1.6, 0);
const ringPos = (a, y, r, t = new THREE.Vector3()) => t.set(Math.sin(a) * r, y, -Math.cos(a) * r);

function kindOf(title) {
  if (/winner|1st|first|local|gold|medal/i.test(title)) return 'medal';
  if (/best|cup|champion|award/i.test(title)) return 'cup';
  return 'plaque';
}

function spread(n, step) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.PI + (i - (n - 1) / 2) * step);
  return out;
}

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
    g.fillStyle = 'rgba(8,20,42,0.86)';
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

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  glowTex = canvasTexture(256, 256, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,236,190,1)');
    r.addColorStop(0.25, 'rgba(255,200,110,0.55)');
    r.addColorStop(1, 'rgba(255,170,60,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, w);
  });
  return glowTex;
}

function goldMat() {
  return new THREE.MeshPhysicalMaterial({ color: 0xf3c252, metalness: 1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, emissive: 0x6a4200, emissiveIntensity: 0.6, envMapIntensity: 2.2 });
}

function buildTrophy(kind, hex, mats) {
  const g = new THREE.Group();
  const gold = mats.gold;
  if (kind === 'cup') {
    const pts = [
      [0, 0], [0.085, 0], [0.085, 0.022], [0.06, 0.03], [0.06, 0.052], [0.022, 0.062], [0.016, 0.11], [0.03, 0.125],
      [0.1, 0.15], [0.118, 0.2], [0.122, 0.26], [0.11, 0.262], [0.104, 0.205], [0.088, 0.165], [0.02, 0.15], [0, 0.15],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), gold);
    g.add(cup);
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 12, 32, Math.PI * 1.15), gold);
      h.position.set(s * 0.122, 0.215, 0);
      h.rotation.z = s > 0 ? -Math.PI * 0.58 : Math.PI * 1.58;
      g.add(h);
    }
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.2), mats.dark);
    base.position.y = -0.025;
    g.add(base);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.026, 0.004), gold);
    plate.position.set(0, -0.025, 0.101);
    g.add(plate);
  } else if (kind === 'medal') {
    const ribbonMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: 0.45, sheen: 1, sheenColor: 0xffffff });
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.006), ribbonMat);
      r.position.set(s * 0.035, 0.24, -0.01);
      r.rotation.z = s * 0.32;
      g.add(r);
    }
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.022, 64), gold);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 0.11;
    g.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.01, 12, 64), gold);
    rim.position.y = 0.11;
    g.add(rim);
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const rr = i % 2 ? 0.024 : 0.058;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i) star.lineTo(x, y);
      else star.moveTo(x, y);
    }
    const st = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }), gold);
    st.position.set(0, 0.11, 0.011);
    g.add(st);
    mats.extra.push(ribbonMat);
  } else {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.03), mats.wood);
    board.position.y = 0.14;
    g.add(board);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.008), gold);
    plate.position.set(0, 0.15, 0.018);
    g.add(plate);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.01), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), metalness: 0.3, roughness: 0.3, clearcoat: 1 }));
    band.position.set(0, 0.09, 0.023);
    mats.extra.push(band.material);
    g.add(band);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.09), mats.dark);
    foot.position.set(0, 0.0, 0.01);
    g.add(foot);
  }
  return g;
}

export function buildAwards(style, ctx) {
  const { awards, hex, tex, onSelect, input } = ctx;
  const root = new THREE.Group();
  const mats = {
    gold: goldMat(),
    dark: new THREE.MeshPhysicalMaterial({ color: 0x0b1a33, metalness: 0.2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }),
    wood: new THREE.MeshPhysicalMaterial({ color: 0x6b4426, emissive: 0x2a160a, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf4f6fb, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
    extra: [],
  };
  const disposables = [];
  const track = (o) => (disposables.push(o), o);
  const col = new THREE.Color(hex);
  const items = [];
  const n = awards.length;
  let angles;
  let radius;
  if (style === 'wall') {
    radius = 3.15;
    const bay = 0.78;
    angles = spread(n, bay / radius);
  } else if (style === 'pedestals') {
    radius = 3.0;
    angles = spread(n, Math.min(0.7, (Math.PI * 1.3) / Math.max(1, n)));
  } else {
    radius = 4.2;
    angles = spread(n, Math.min(0.5, (Math.PI * 1.2) / Math.max(1, n)));
  }

  if (style === 'wall' && n) {
    const half = 0.39 / radius;
    const a0 = angles[0] - half;
    const a1 = angles[n - 1] + half;
    const yc = 3.75;
    const arc = (r, h) => track(new THREE.CylinderGeometry(r, r, h, 64, 1, true, Math.PI - a1, a1 - a0));
    const wall = new THREE.Mesh(arc(radius + 0.06, 1.25), track(new THREE.MeshPhysicalMaterial({ color: 0x0a1830, metalness: 0.15, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.BackSide })));
    wall.position.y = yc;
    root.add(wall);
    const trimMat = track(new THREE.MeshBasicMaterial({ color: 0xf3c252, side: THREE.DoubleSide, toneMapped: false }));
    for (const dy of [0.62, -0.62]) {
      const trim = new THREE.Mesh(arc(radius + 0.02, 0.03), trimMat);
      trim.position.y = yc + dy;
      root.add(trim);
    }
    const sign = new THREE.Mesh(
      track(new THREE.PlaneGeometry(1.4, 1.4 * (150 / 1024))),
      track(new THREE.MeshBasicMaterial({
        map: track(canvasTexture(1024, 150, (g, w, h) => {
          g.font = '800 92px Montserrat';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = '#ffd36b';
          g.fillText('HALL OF FAME', w / 2, h / 2);
        })),
        transparent: true, depthWrite: false, toneMapped: false,
      }))
    );
    ringPos(Math.PI, yc + 0.8, radius - 0.05, sign.position);
    sign.lookAt(EYE);
    root.add(sign);
  }

  if (style === 'stars' && n > 1) {
    const pts = [];
    for (let i = 0; i < n - 1; i++) {
      pts.push(ringPos(angles[i], 4.4 + (i % 2 ? 0.55 : 0), radius), ringPos(angles[i + 1], 4.4 + ((i + 1) % 2 ? 0.55 : 0), radius));
    }
    const lg = track(new THREE.BufferGeometry().setFromPoints(pts));
    const lines = new THREE.LineSegments(lg, track(new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.45, toneMapped: false })));
    root.add(lines);
    const sg = new THREE.BufferGeometry();
    const sp = [];
    for (let i = 0; i < 140; i++) {
      const a = Math.PI + (Math.random() - 0.5) * Math.PI * 1.5;
      sp.push(...ringPos(a, 3.6 + Math.random() * 2.6, 5 + Math.random() * 1.5).toArray());
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    track(sg);
    root.add(new THREE.Points(sg, track(new THREE.PointsMaterial({ color: 0xffe3a6, size: 0.035, transparent: true, opacity: 0.8, toneMapped: false }))));
  }

  awards.forEach((aw, i) => {
    const a = angles[i];
    const g = new THREE.Group();
    const kind = kindOf(aw.title);
    let y;
    if (style === 'wall') y = 3.62;
    else if (style === 'pedestals') y = 3.15 + (i % 2) * 0.18;
    else y = 4.4 + (i % 2 ? 0.55 : 0);
    ringPos(a, y, radius, g.position);
    if (style === 'wall') g.lookAt(EYE.x, y, EYE.z);
    else {
      g.lookAt(EYE);
      if (style === 'pedestals') g.rotateX(0.25);
      else g.scale.setScalar(1.45);
    }
    root.add(g);

    const spin = new THREE.Group();
    const trophy = buildTrophy(kind, hex, mats);
    spin.add(trophy);
    g.add(spin);
    const it = { a, g, spin, trophy, hover: 0, hovered: false, base: g.position.clone(), phase: Math.random() * 6 };

    const glow = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), track(new THREE.MeshBasicMaterial({ map: glowTexture(), color: col.clone().lerp(new THREE.Color(0xffd27a), 0.6), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    glow.renderOrder = -1;
    it.glow = glow;

    let poster = null;
    if (style === 'wall') {
      spin.scale.setScalar(1.25);
      spin.position.set(0.16, -0.36, 0.12);
      const shelf = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.025, 0.2)), mats.gold);
      shelf.position.set(0, -0.375, 0.1);
      g.add(shelf);
      const frame = new THREE.Mesh(track(new THREE.PlaneGeometry(0.44, 0.44)), track(new THREE.MeshBasicMaterial({ color: 0x0c2240, toneMapped: false })));
      poster = new THREE.Mesh(track(new THREE.PlaneGeometry(0.4, 0.4)), track(new THREE.MeshBasicMaterial({ color: 0x1a2a48, toneMapped: false })));
      frame.position.set(-0.12, 0.1, 0.02);
      poster.position.set(-0.12, 0.1, 0.025);
      const edge = new THREE.Mesh(track(new THREE.PlaneGeometry(0.47, 0.47)), mats.gold);
      edge.position.set(-0.12, 0.1, 0.015);
      g.add(edge, frame, poster);
      glow.scale.set(0.9, 0.9, 1);
      glow.position.set(0.16, -0.2, 0.05);
      const beam = new THREE.Mesh(track(new THREE.ConeGeometry(0.17, 0.5, 32, 1, true)), track(new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })));
      beam.position.set(0.16, -0.12, 0.12);
      g.add(beam);
      it.beam = beam;
    } else if (style === 'pedestals') {
      spin.scale.setScalar(1.7);
      spin.position.y = 0.02;
      const ped = new THREE.Mesh(track(new THREE.CylinderGeometry(0.17, 0.19, 0.2, 48)), mats.dark);
      ped.position.y = -0.1;
      const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.172, 0.009, 10, 64)), mats.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.0;
      const ring2 = ring.clone();
      ring2.position.y = -0.2;
      ring2.scale.setScalar(1.12);
      g.add(ped, ring, ring2);
      const beam = new THREE.Mesh(track(new THREE.ConeGeometry(0.2, 0.9, 32, 1, true)), track(new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xfff0c8), 0.6), transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })));
      beam.position.y = 0.45;
      g.add(beam);
      it.beam = beam;
      glow.scale.set(0.8, 0.8, 1);
      glow.position.set(0, 0.15, -0.05);
    } else {
      spin.scale.setScalar(1.5);
      spin.position.y = -0.17;
      glow.scale.set(1.3, 1.3, 1);
      glow.position.set(0, 0, -0.08);
      if (kind !== 'medal') {
        poster = new THREE.Mesh(track(new THREE.CircleGeometry(0.17, 48)), track(new THREE.MeshBasicMaterial({ color: 0x1a2a48, toneMapped: false })));
        poster.position.set(0, 0.32, 0.01);
        const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.17, 0.012, 10, 64)), mats.gold);
        rim.position.copy(poster.position);
        g.add(rim, poster);
      }
    }
    g.add(glow);

    const label = new THREE.Mesh(track(new THREE.PlaneGeometry(0.62, 0.62 * (240 / 1024))), track(new THREE.MeshBasicMaterial({ map: track(labelTexture(aw.title, hex)), transparent: true, depthWrite: false, toneMapped: false })));
    label.position.set(0, style === 'wall' ? -0.47 : style === 'pedestals' ? -0.31 : -0.33, 0.06);
    g.add(label);

    const ringM = progressRingMaterial(0xff7a1a);
    track(ringM);
    const pring = new THREE.Mesh(track(new THREE.RingGeometry(0.3, 0.318, 64)), ringM);
    pring.position.set(style === 'wall' ? 0.16 : 0, style === 'wall' ? -0.2 : 0.12, 0.08);
    g.add(pring);
    it.ring = ringM;

    const hit = new THREE.Mesh(track(new THREE.PlaneGeometry(style === 'wall' ? 0.72 : 0.6, style === 'wall' ? 1.05 : 0.75)), track(new THREE.MeshBasicMaterial({ visible: false })));
    hit.position.set(0, style === 'wall' ? -0.08 : 0.05, 0.15);
    g.add(hit);
    it.hit = hit;
    it.h = {
      dwell: 1.3,
      enabled: false,
      onHover: (on) => (it.hovered = on),
      onProgress: (p) => (ringM.uniforms.uProgress.value = p),
      onSelect: () => onSelect(aw, g),
    };
    input.add(hit, it.h);

    if (poster) {
      tex(aw, i).then((t) => {
        if (!t || it.dead) return;
        poster.material.map = t;
        poster.material.color.set(0xffffff);
        poster.material.needsUpdate = true;
        const im = t.image;
        if (im && im.width && im.height && t.repeat) {
          const asp = im.width / im.height;
          if (asp > 1) {
            t.repeat.set(1 / asp, 1);
            t.offset.set((1 - 1 / asp) / 2, 0);
          } else {
            t.repeat.set(1, asp);
            t.offset.set(0, (1 - asp) / 2);
          }
        }
      });
    }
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
        const s = 1 + 0.14 * it.hover;
        it.trophy.scale.setScalar(s);
        if (style === 'wall') it.spin.rotation.y = Math.sin(t * 0.8 + it.phase) * 0.35 + it.hover * t * 1.5;
        else if (style === 'pedestals') {
          it.spin.rotation.y = t * 0.55 + it.phase;
          it.g.position.y = it.base.y + Math.sin(t * 0.9 + it.phase) * 0.03;
        } else {
          it.spin.rotation.y = Math.sin(t * 0.6 + it.phase) * 0.5;
          it.g.position.y = it.base.y + Math.sin(t * 0.7 + it.phase) * 0.06;
          it.glow.material.opacity = 0.4 + 0.18 * Math.sin(t * 2.3 + it.phase * 3) + 0.3 * it.hover;
        }
        if (style !== 'stars') it.glow.material.opacity = 0.35 + 0.4 * it.hover;
        if (it.beam) it.beam.material.opacity = (style === 'wall' ? 0.07 : 0.08) + 0.1 * it.hover;
        it.ring.uniforms.uOpacity.value = it.hover;
      }
    },
    dispose() {
      for (const it of items) {
        it.dead = true;
        input.remove(it.hit);
      }
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      for (const d of disposables) if (d && d.dispose && d !== glowTex) d.dispose();
      mats.gold.dispose();
      mats.dark.dispose();
      mats.wood.dispose();
      mats.white.dispose();
      for (const m of mats.extra) m.dispose();
    },
  };
}
