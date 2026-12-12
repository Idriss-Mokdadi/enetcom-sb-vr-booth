import * as THREE from 'three';
import { canvasTexture, glowTexture } from './textures.js';
import { setSpacing } from './textures.js';
import { theme } from './themes.js';

const capsule = new THREE.CapsuleGeometry(1, 1, 6, 14);
const sphere = new THREE.SphereGeometry(1, 28, 20);
const SKIN = [0xe0ac8a, 0xc68863, 0x9a6544, 0xf0c7a5];
const HAIR = [0x1c1410, 0x2c1d14, 0x0e0e10, 0x4a3020];

function tagTexture(member) {
  return canvasTexture(640, 190, (g, w) => {
    g.textAlign = 'center';
    g.font = '700 34px Montserrat';
    setSpacing(g, 7);
    g.fillStyle = member.color;
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 14;
    g.fillText(member.role.toUpperCase(), w / 2, 64);
    setSpacing(g, 0);
    g.font = '800 64px Montserrat';
    g.fillStyle = theme.current.ui.text;
    g.fillText(member.name, w / 2, 142);
  });
}

function mannequin(member, idx) {
  const root = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: new THREE.Color(member.color).multiplyScalar(0.55), roughness: 0.6, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14202e, roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[idx % SKIN.length], roughness: 0.62 });
  const hair = new THREE.MeshStandardMaterial({ color: HAIR[idx % HAIR.length], roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 0.7 });

  const part = (geo, mat, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };
  part(capsule, dark, 0.075, 0.36, 0.075, -0.1, 0.46, 0);
  part(capsule, dark, 0.075, 0.36, 0.075, 0.1, 0.46, 0);
  part(sphere, dark, 0.085, 0.045, 0.13, -0.1, 0.045, 0.03);
  part(sphere, dark, 0.085, 0.045, 0.13, 0.1, 0.045, 0.03);
  part(capsule, suit, 0.19, 0.2, 0.11, 0, 1.12, 0);
  part(sphere, shirt, 0.045, 0.1, 0.03, 0, 1.2, 0.1);
  const armL = part(capsule, suit, 0.055, 0.25, 0.055, -0.27, 1.12, 0);
  const armR = part(capsule, suit, 0.055, 0.25, 0.055, 0.27, 1.12, 0);
  armL.rotation.z = 0.08;
  armR.rotation.z = -0.08;
  part(sphere, skin, 0.05, 0.05, 0.05, -0.285, 0.78, 0);
  part(sphere, skin, 0.05, 0.05, 0.05, 0.285, 0.78, 0);
  part(capsule, skin, 0.05, 0.05, 0.05, 0, 1.46, 0);
  const head = part(sphere, skin, 0.105, 0.125, 0.11, 0, 1.62, 0);
  part(sphere, hair, 0.11, 0.1, 0.115, 0, 1.68, -0.012);
  return { root, head, armR };
}

export function createAvatar(member, idx = 0) {
  const group = new THREE.Group();
  const body = mannequin(member, idx);
  group.add(body.root);

  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(member.color), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.01;
  group.add(pad);

  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.62 * (190 / 640)),
    new THREE.MeshBasicMaterial({ map: tagTexture(member), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
  );
  tag.position.y = 1.98;
  group.add(tag);

  const seed = Math.random() * 6;
  const api = {
    group,
    show: 0,
    update(time, eye) {
      const s = Math.max(0.0001, api.show);
      body.root.scale.setScalar(s);
      body.root.position.y = (1 - s) * -0.3 + Math.sin(time * 1.4 + seed) * 0.004;
      body.root.rotation.z = Math.sin(time * 0.9 + seed) * 0.012;
      body.head.rotation.y = Math.sin(time * 0.7 + seed) * 0.25;
      body.armR.rotation.z = -0.08 - 0.04 * Math.sin(time * 1.2 + seed);
      pad.material.opacity = 0.9 * api.show;
      tag.material.opacity = api.show;
      tag.position.y = 1.98 + Math.sin(time * 1.6 + seed) * 0.012;
      if (eye) {
        const p = group.position;
        group.rotation.y = Math.atan2(eye.x - p.x, eye.z - p.z);
      }
    },
    dispose() {
      tag.material.map.dispose();
      group.traverse((o) => {
        if (o.isMesh) o.material.dispose();
      });
    },
  };
  return api;
}
