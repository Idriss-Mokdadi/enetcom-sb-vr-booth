import * as THREE from 'three';
import { SVGLoader } from 'three/addons/SVGLoader.js';
import { glowTexture } from './textures.js';
import { registerGlow } from './themes.js';

export const S = 0.0047;
const svgLoader = new SVGLoader();

function shapesFromD(d) {
  const data = svgLoader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`);
  return data.paths.flatMap((p) => p.toShapes());
}

function extrude(shapes, depth, bevel) {
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth,
    curveSegments: 10,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.55,
    bevelSegments: 2,
  });
  geo.computeBoundingBox();
  return geo;
}

function paintVertices(geo, fn) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), c);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

export async function createLogo() {
  const data = await fetch('assets/logo/logo-parts.json').then((r) => r.json());
  const [, , vbW, vbH] = data.viewBox;

  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  const svgSpace = new THREE.Object3D();
  svgSpace.scale.set(S, -S, S);
  svgSpace.position.set((-vbW / 2) * S, (vbH / 2) * S, 0);
  spin.add(svgSpace);

  const printClip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e5);
  const pc = [printClip];
  const titleFront = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 0.3, metalness: 0.12, clippingPlanes: pc });
  const titleSide = new THREE.MeshStandardMaterial({ color: 0x006ca9, roughness: 0.42, metalness: 0.35, clippingPlanes: pc });
  const subFront = new THREE.MeshStandardMaterial({ color: 0xd6e6f4, roughness: 0.35, metalness: 0.1, clippingPlanes: pc });
  const buildFront = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.3, clippingPlanes: pc, side: THREE.DoubleSide });
  const buildSide = new THREE.MeshStandardMaterial({ color: 0x0f2c52, roughness: 0.45, metalness: 0.45, clippingPlanes: pc, side: THREE.DoubleSide });
  const clip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -1e5);
  const swooshFront = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, clippingPlanes: [clip] });
  const swooshSide = new THREE.MeshBasicMaterial({ color: 0xc23800, toneMapped: false, clippingPlanes: [clip] });

  const gradA = new THREE.Color('#0a90d4');
  const gradB = new THREE.Color('#163f72');
  const gc = { x: 43.33, y: 189.8, r: 180.23 };

  function piece(geo, mats, px, py, depth, kind, shapes) {
    const bb = geo.boundingBox.clone();
    geo.translate(-px, -py, -depth / 2);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.scale.set(S, -S, S);
    const holder = new THREE.Group();
    holder.position.set((px - vbW / 2) * S, (vbH / 2 - py) * S, 0);
    holder.add(mesh);
    holder.userData = {
      kind,
      mesh,
      flat: holder.position.clone(),
      w: (bb.max.x - bb.min.x) * S,
      h: (bb.max.y - bb.min.y) * S,
      bottom: (vbH / 2 - bb.max.y) * S,
      top: (vbH / 2 - bb.min.y) * S,
      shapes,
      px,
      py,
      depth,
    };
    spin.add(holder);
    return holder;
  }

  const building = data.building
    .map((d) => {
      const shapes = shapesFromD(d);
      const geo = extrude(shapes, 18, 1.6);
      paintVertices(geo, (x, y, c) => {
        const t = Math.min(1, Math.hypot(x - gc.x, y - gc.y) / gc.r);
        c.copy(gradA).lerp(gradB, t);
      });
      const bb = geo.boundingBox;
      return piece(geo, [buildFront, buildSide], (bb.min.x + bb.max.x) / 2, bb.max.y, 18, 'building', shapes);
    })
    .sort((a, b) => a.position.x - b.position.x);

  const letterPieces = (list, depth, front, kind) =>
    list
      .map((d) => {
        const shapes = shapesFromD(d);
        const geo = extrude(shapes, depth, 1.2);
        const bb = geo.boundingBox;
        return piece(geo, [front, titleSide], (bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, depth, kind, shapes);
      })
      .sort((a, b) => a.position.x - b.position.x);

  const title = letterPieces(data.title, 12, titleFront, 'title');
  const subtitle = letterPieces(data.subtitle, 7, subFront, 'subtitle');

  const swooshShapes = shapesFromD(data.swoosh[0]);
  const swooshGeo = extrude(swooshShapes, 8, 1.2);
  const sbb = swooshGeo.boundingBox.clone();
  const hot = new THREE.Color('#ff9a00');
  const deep = new THREE.Color('#ff3a00');
  paintVertices(swooshGeo, (x, y, c) => {
    const t = (x - sbb.min.x) / (sbb.max.x - sbb.min.x);
    c.copy(hot).lerp(deep, Math.pow(t, 0.9));
  });
  swooshGeo.translate(0, 0, -4);
  const swoosh = new THREE.Mesh(swooshGeo, [swooshFront, swooshSide]);
  swoosh.scale.set(S, -S, S);
  swoosh.position.copy(svgSpace.position);
  spin.add(swoosh);

  const pts = swooshShapes.flatMap((s) => s.getPoints(40));
  const bins = 18;
  const centerline = [];
  for (let i = 0; i <= bins; i++) {
    const x0 = sbb.min.x + ((sbb.max.x - sbb.min.x) * (i - 0.5)) / bins;
    const x1 = sbb.min.x + ((sbb.max.x - sbb.min.x) * (i + 0.5)) / bins;
    const inBin = pts.filter((p) => p.x >= x0 && p.x <= x1);
    if (!inBin.length) continue;
    const y = inBin.reduce((s, p) => s + p.y, 0) / inBin.length;
    const x = inBin.reduce((s, p) => s + p.x, 0) / inBin.length;
    centerline.push(new THREE.Vector3(x, y, 6));
  }
  const tipY = pts.reduce((m, p) => (p.x < sbb.min.x + 2 ? p : m), pts[0]);
  centerline[0].set(sbb.min.x, tipY.y, 6);
  const hookPt = pts.reduce((m, p) => (p.y < m.y ? p : m), pts[0]);
  centerline[centerline.length - 1].set(hookPt.x, hookPt.y, 6);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    registerGlow(new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x0d5fa8, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }))
  );
  halo.scale.set(5.2, 2.6, 1);
  halo.position.set(-0.2, 0, -0.35);
  root.add(halo);

  const swooshGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    registerGlow(new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff5a00, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }))
  );
  swooshGlow.scale.set((sbb.max.x - sbb.min.x) * S * 1.9, (sbb.max.y - sbb.min.y) * S * 2.2, 1);
  swooshGlow.position.set(((sbb.min.x + sbb.max.x) / 2 - vbW / 2) * S, (vbH / 2 - (sbb.min.y + sbb.max.y) / 2) * S, -0.1);
  spin.add(swooshGlow);

  const hit = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.1), new THREE.MeshBasicMaterial({ visible: false }));
  root.add(hit);

  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const pieces = [...building, ...title, ...subtitle];

  return {
    root,
    spin,
    svgSpace,
    building,
    title,
    subtitle,
    pieces,
    swoosh,
    halo,
    swooshGlow,
    hit,
    clip,
    printClip,
    mats: { titleFront, subFront },
    setTheme(t) {
      titleFront.color.set(t.title);
      subFront.color.set(t.sub);
    },
    resetPieces() {
      for (const h of pieces) {
        h.position.copy(h.userData.flat);
        h.rotation.set(0, 0, 0);
        h.scale.set(1, 1, 1);
        h.visible = true;
      }
      spin.position.set(0, 0, 0);
      spin.rotation.set(0, 0, 0);
      spin.scale.set(1, 1, 1);
    },
    centerlineWorld() {
      root.updateMatrixWorld(true);
      return centerline.map((p) => svgSpace.localToWorld(p.clone()));
    },
    setReveal(f, mode = 'in') {
      root.updateMatrixWorld(true);
      const x = THREE.MathUtils.lerp(sbb.min.x - 2, sbb.max.x + 2, f);
      svgSpace.localToWorld(p1.set(x, 0, 0));
      svgSpace.localToWorld(p2.set(x + 10, 0, 0));
      p2.sub(p1).normalize();
      if (mode === 'in') p2.negate();
      clip.setFromNormalAndCoplanarPoint(p2, p1);
    },
    revealAll() {
      clip.normal.set(-1, 0, 0);
      clip.constant = 1e5;
    },
    hideAll() {
      clip.normal.set(-1, 0, 0);
      clip.constant = -1e5;
    },
  };
}
