import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { registerGlow } from './themes.js';

const EARTH_R = 6371000;

function mapMaterial(map, ping = false) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: map }, uOpacity: { value: 0 }, uPing: { value: -1 }, uPingOn: { value: ping ? 1 : 0 }, uHalf: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float uOpacity, uPing, uPingOn, uHalf; varying vec2 vUv;
      void main(){
        vec4 t = texture2D(map, vUv);
        vec3 col = t.rgb;
        float r = length(vUv - 0.5);
        if (uPingOn > 0.5) {
          float dm = r * 2.0 * uHalf;
          float lum = dot(col, vec3(0.3, 0.55, 0.15));
          float ring = exp(-pow((dm - uPing) / 45.0, 2.0));
          col += vec3(1.0, 0.5, 0.12) * ring * smoothstep(0.18, 0.5, lum) * 1.6;
        }
        float a = uOpacity * (1.0 - smoothstep(0.34, 0.5, r));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
  });
}

function holoMaterial(color, edge) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uRise: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(color) }, uEdge: { value: new THREE.Color(edge) } },
    vertexShader: /* glsl */ `
      attribute float aDist;
      uniform float uRise;
      varying vec3 vL; varying vec3 vN; varying float vH;
      void main(){
        vec3 p = position;
        float r = clamp((uRise * 1700.0 - aDist) / 260.0, 0.0, 1.0);
        r = r * r * (3.0 - 2.0 * r);
        p.y *= max(r, 0.001);
        vL = position; vN = normal; vH = p.y;
        #ifdef USE_INSTANCING
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        #else
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uEdge; uniform float uOpacity;
      varying vec3 vL; varying vec3 vN; varying float vH;
      void main(){
        vec3 q = abs(vL - vec3(0.0, 0.5, 0.0));
        float ex = smoothstep(0.43, 0.5, q.x), ey = smoothstep(0.45, 0.5, q.y), ez = smoothstep(0.43, 0.5, q.z);
        float edge = max(max(ex * ey, ey * ez), ex * ez);
        float top = step(0.5, vN.y);
        vec3 col = uColor * (0.55 + 0.45 * vL.y) + uColor * top * 0.6;
        col = mix(col, uEdge, edge);
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

export async function createDive(makeEarth) {
  const loader = new THREE.TextureLoader();
  const load = (u) =>
    new Promise((res) =>
      loader.load(u, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        res(t);
      })
    );
  const [country, region, cityTex, data] = await Promise.all([
    load('assets/dive/country.jpg'),
    load('assets/dive/region.jpg'),
    load('assets/dive/city.jpg'),
    fetch('assets/dive/city.json').then((r) => r.json()),
  ]);

  const D = new THREE.Group();
  const plane = (tex, half, ping, order) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), mapMaterial(tex, ping));
    m.rotation.x = -Math.PI / 2;
    m.position.y = order * 0.02;
    m.renderOrder = -5 + order;
    m.material.uniforms.uHalf.value = half;
    D.add(m);
    return m;
  };
  const pCountry = plane(country, data.half.country, false, 0);
  const pRegion = plane(region, data.half.region, false, 1);
  const pCity = plane(cityTex, data.half.city, true, 2);

  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const blocks = data.blocks;
  const holo = holoMaterial(0x0b2a55, 0x5aa8ff);
  const inst = new THREE.InstancedMesh(box, holo, blocks.length);
  const dist = new Float32Array(blocks.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  blocks.forEach(([x, y, w, d, h, a], i) => {
    q.setFromAxisAngle(up, a);
    m4.compose(new THREE.Vector3(x, 0, -y), q, new THREE.Vector3(w, h, d));
    inst.setMatrixAt(i, m4);
    dist[i] = Math.hypot(x, y);
  });
  box.setAttribute('aDist', new THREE.InstancedBufferAttribute(dist, 1));
  inst.frustumCulled = false;
  D.add(inst);

  const realGroup = new THREE.Group();
  const campusHolo = holoMaterial(0x7a2a00, 0xffb060);
  const realHolo = holoMaterial(0x123a70, 0x8cc4ff);
  for (const b of data.real) {
    const shape = new THREE.Shape(b.poly.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cz = (bb.min.z + bb.max.z) / 2;
    const sx = bb.max.x - bb.min.x;
    const sz = bb.max.z - bb.min.z;
    geo.translate(-cx, 0, -cz);
    geo.scale(1 / sx, 1, 1 / sz);
    geo.setAttribute('aDist', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(Math.hypot(cx, cz)), 1));
    const mesh = new THREE.Mesh(geo, b.campus ? campusHolo : realHolo);
    mesh.position.set(cx, 0, cz);
    mesh.scale.set(sx, b.h, sz);
    realGroup.add(mesh);
  }
  D.add(realGroup);

  const marker = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.03, 1, 12, 1, true).translate(0, 0.5, 0),
    registerGlow(new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }))
  );
  beam.scale.y = 2.2;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.19, 64).rotateX(-Math.PI / 2),
    registerGlow(new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
  );
  const flare = new THREE.Sprite(registerGlow(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff8a2a, transparent: true, opacity: 0, depthWrite: false })));
  flare.scale.setScalar(0.6);
  marker.add(beam, ring, flare);

  const platform = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 64).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying vec2 vP;
        void main(){
          float d = length(vP) / 0.75;
          float body = smoothstep(1.0, 0.95, d);
          float rim = exp(-pow((d - 0.96) * 26.0, 2.0));
          vec3 col = mix(vec3(0.02,0.06,0.12), vec3(0.05,0.14,0.28), 1.0 - d) * body + vec3(0.3,0.6,1.0) * rim * 0.7;
          gl_FragColor = vec4(col, (body * 0.75 + rim * 0.8) * uOpacity);
        }
      `,
    })
  );
  platform.position.y = 0.003;

  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false })
  );
  flash.renderOrder = 999;

  const earth = await makeEarth();

  const group = new THREE.Group();
  group.add(D, marker, platform, earth.outer);
  group.visible = false;

  return {
    group,
    D,
    pCountry,
    pRegion,
    pCity,
    inst,
    holo,
    campusHolo,
    realHolo,
    marker,
    beam,
    ring,
    flare,
    platform,
    flash,
    earth,
    EARTH_R,
  };
}
