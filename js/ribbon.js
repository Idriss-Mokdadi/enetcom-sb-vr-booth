import * as THREE from 'three';
import { registerGlow } from './themes.js';

const EYE = new THREE.Vector3(0, 1.6, 0);

function stripGeometry(curve, segments) {
  const n = segments + 1;
  const pos = new Float32Array(n * 2 * 3);
  const side = new Float32Array(n * 2 * 3);
  const tAttr = new Float32Array(n * 2);
  const edge = new Float32Array(n * 2);
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const toEye = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = i / segments;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan);
    toEye.subVectors(EYE, p).normalize();
    s.crossVectors(tan, toEye);
    if (s.lengthSq() < 1e-6) s.set(0, 1, 0);
    s.normalize();
    for (let k = 0; k < 2; k++) {
      const j = i * 2 + k;
      pos.set([p.x, p.y, p.z], j * 3);
      side.set([s.x, s.y, s.z], j * 3);
      tAttr[j] = u;
      edge[j] = k ? 1 : -1;
    }
  }
  const index = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 3));
  geo.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 1;
  return geo;
}

export function createTrail(curve, { segments = 360, width = 0.07, length = 0.32 } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uHead: { value: -1 }, uLen: { value: length }, uWidth: { value: width }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aSide; attribute float aT; attribute float aEdge;
      uniform float uHead, uLen, uWidth;
      varying float vK; varying float vEdge;
      void main(){
        float d = uHead - aT;
        float k = (d >= 0.0 && d <= uLen) ? 1.0 - d / uLen : 0.0;
        vK = k; vEdge = aEdge;
        vec3 p = position + aSide * aEdge * uWidth * pow(k, 0.65);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; varying float vK; varying float vEdge;
      void main(){
        if (vK <= 0.001) discard;
        float core = 1.0 - abs(vEdge);
        float a = pow(vK, 1.5) * pow(core, 1.4) * uOpacity;
        vec3 col = mix(vec3(1.0,0.22,0.0), vec3(1.0,0.60,0.16), pow(vK, 2.5));
        col = mix(col, vec3(1.0,0.94,0.82), pow(vK, 10.0) * core);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  registerGlow(mat);
  const mesh = new THREE.Mesh(stripGeometry(curve, segments), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

export function createTrack(curve, { segments = 300, width = 0.022, ends = 0.035 } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uReveal: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 1 }, uWidth: { value: width }, uActive: { value: -1 }, uBase: { value: new THREE.Vector3(0.32, 0.62, 0.95) }, uGaps: { value: Array.from({ length: 8 }, () => new THREE.Vector2(-9, 0)) }, uEnds: { value: ends } },
    vertexShader: /* glsl */ `
      attribute vec3 aSide; attribute float aT; attribute float aEdge;
      uniform float uWidth;
      varying float vT; varying float vEdge;
      void main(){
        vT = aT; vEdge = aEdge;
        vec3 p = position + aSide * aEdge * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uReveal, uTime, uOpacity, uActive, uEnds; uniform vec3 uBase; uniform vec2 uGaps[8];
      varying float vT; varying float vEdge;
      void main(){
        if (vT > uReveal) discard;
        float cut = 1.0;
        for (int i = 0; i < 8; i++) cut *= smoothstep(uGaps[i].y, uGaps[i].y * 1.12, abs(vT - uGaps[i].x));
        if (cut <= 0.001) discard;
        float core = 1.0 - abs(vEdge);
        float line = smoothstep(0.62, 0.9, core);
        float glow = pow(core, 3.0) * 0.28;
        float pulse = pow(max(0.0, 1.0 - abs(fract(vT * 1.2 - uTime * 0.09) - 0.5) * 2.0), 22.0);
        float head = exp(-pow((uReveal - vT) * 38.0, 2.0)) * step(uReveal, 0.999);
        float act = uActive < 0.0 ? 0.0 : exp(-pow((vT - uActive) * 9.0, 2.0));
        vec3 base = uBase;
        vec3 hot = vec3(1.0, 0.48, 0.08);
        vec3 col = base * (line * 0.85 + glow) + hot * ((pulse + act * 0.9) * (line + glow * 0.6) * 1.2 + head * (line + glow) * 2.2);
        float a = clamp(line * 0.8 + glow + (pulse + act) * line + head, 0.0, 1.0);
        float ends = uEnds > 0.0 ? smoothstep(0.0, uEnds, vT) * smoothstep(1.0, 1.0 - uEnds, vT) : 1.0;
        gl_FragColor = vec4(col, a * ends * uOpacity * cut);
      }
    `,
  });
  registerGlow(mat);
  const mesh = new THREE.Mesh(stripGeometry(curve, segments), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
