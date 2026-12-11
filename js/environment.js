import * as THREE from 'three';

const raw = (hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);

const skyUniforms = {
  uZen: { value: new THREE.Color() },
  uHor: { value: new THREE.Color() },
  uGnd: { value: new THREE.Color() },
  uHaze: { value: new THREE.Color() },
  uWarm: { value: new THREE.Color() },
  uCool: { value: new THREE.Color() },
  uHazeS: { value: 0 },
  uWarmS: { value: 0 },
  uCoolS: { value: 0 },
  uWarmDir: { value: new THREE.Vector2(0.6, 0.8) },
  uFade: { value: 0 },
};

const skyChunk = /* glsl */ `
  uniform vec3 uZen, uHor, uGnd, uHaze, uWarm, uCool;
  uniform float uHazeS, uWarmS, uCoolS, uFade;
  uniform vec2 uWarmDir;
  float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec3 skyCol(vec3 d){
    float h = d.y;
    vec3 col = mix(uHor, uZen, smoothstep(0.0, 0.62, h));
    col = mix(col, uGnd, smoothstep(0.03, -0.55, h));
    col = mix(col, uHaze, exp(-abs(h) * 4.5) * uHazeS);
    vec2 az = normalize(d.xz + 1e-5);
    float warm = pow(max(dot(az, normalize(uWarmDir)), 0.0), 5.0) * exp(-abs(h - 0.02) * 4.0);
    col += uWarm * warm * uWarmS;
    float cool = pow(max(dot(az, vec2(0.0, -1.0)), 0.0), 3.0) * exp(-abs(h - 0.12) * 5.0);
    col += uCool * cool * uCoolS;
    return col;
  }
`;

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      ${skyChunk}
      varying vec3 vDir;
      void main(){
        vec3 col = skyCol(normalize(vDir));
        col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col * uFade, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(90, 64, 32), mat);
  mesh.renderOrder = -10;
  return mesh;
}

function makeFloor() {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...skyUniforms,
      uPulse: { value: -1 },
      uNear: { value: new THREE.Color() },
      uNearS: { value: 0 },
      uPulseCol: { value: new THREE.Color(1.0, 0.45, 0.08) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos; varying vec3 vWorld;
      void main(){
        vPos = position;
        vec4 w = modelMatrix * vec4(position,1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${skyChunk}
      uniform float uPulse, uNearS; uniform vec3 uNear, uPulseCol;
      varying vec3 vPos; varying vec3 vWorld;
      void main(){
        float r = length(vPos.xy);
        vec3 d = normalize(vWorld - cameraPosition);
        vec3 col = uGnd;
        col = mix(col, uNear, exp(-r * r * 0.05) * uNearS);
        float pw = exp(-pow((r - uPulse) * 0.8, 2.0)) * (1.0 - smoothstep(3.0, 16.0, uPulse));
        col += uPulseCol * pw * 0.3;
        col = mix(col, skyCol(d), smoothstep(-0.75, 0.0, d.y));
        col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(col * uFade, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(86, 128), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function makeStars() {
  const n = 1600;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    do v.randomDirection(); while (v.y < 0.03);
    v.multiplyScalar(80);
    pos.set([v.x, v.y, v.z], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed*1.8) + aSeed*40.0);
        vA = tw * (0.25 + 0.75*aSeed*aSeed) * smoothstep(0.02, 0.3, normalize(position).y);
        gl_PointSize = 1.0 + aSeed*aSeed*2.2;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade; varying float vA;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.75,0.86,1.0), smoothstep(0.5, 0.0, r) * vA * uFade);
      }
    `,
  });
  return new THREE.Points(geo, mat);
}

function makeDust() {
  const n = 380;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = 2.2 + Math.random() * 13;
    const a = Math.random() * Math.PI * 2;
    pos.set([Math.cos(a) * r, Math.random() * 6.5, Math.sin(a) * r], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uScale: { value: 1 }, uColor: { value: new THREE.Color(0.55, 0.75, 1) } },
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime, uScale; varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime*0.18 + aSeed*31.0) * 0.35;
        p.x += sin(uTime*0.11 + aSeed*17.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((2.0 + aSeed*3.5) * uScale * 3.0 / -mv.z, 1.0, 9.0);
        vA = 0.16 + 0.36*aSeed;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade; uniform vec3 uColor; varying float vA;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor, smoothstep(0.5, 0.05, r) * vA * uFade);
      }
    `,
  });
  return { points: new THREE.Points(geo, mat), mat };
}

export function createEnvironment() {
  const group = new THREE.Group();
  const sky = makeSky();
  const floor = makeFloor();
  const stars = makeStars();
  const dust = makeDust();
  group.add(sky, floor, stars, dust.points);
  let starAmt = 1;
  let fade = 0;

  return {
    group,
    setTheme(t) {
      const s = t.sky;
      skyUniforms.uZen.value.copy(raw(s.zenith));
      skyUniforms.uHor.value.copy(raw(s.horizon));
      skyUniforms.uGnd.value.copy(raw(s.ground));
      skyUniforms.uHaze.value.copy(raw(s.haze));
      skyUniforms.uWarm.value.copy(raw(s.warm));
      skyUniforms.uCool.value.copy(raw(s.cool));
      skyUniforms.uHazeS.value = s.hazeStrength;
      skyUniforms.uWarmS.value = s.warmStrength;
      skyUniforms.uCoolS.value = s.coolStrength;
      skyUniforms.uWarmDir.value.set(...s.warmDir);
      floor.material.uniforms.uNear.value.copy(raw(t.floor.near));
      floor.material.uniforms.uNearS.value = t.floor.nearStrength;
      dust.mat.uniforms.uColor.value.setRGB(...t.dust);
      dust.mat.blending = t.light ? THREE.NormalBlending : THREE.AdditiveBlending;
      dust.mat.needsUpdate = true;
      starAmt = t.stars;
      stars.visible = starAmt > 0;
      this.setFade(fade);
    },
    setFade(f) {
      fade = f;
      skyUniforms.uFade.value = f;
      stars.material.uniforms.uFade.value = f * starAmt;
      dust.mat.uniforms.uFade.value = f;
    },
    setFloor(v) {
      floor.visible = v;
    },
    setPulse(r) {
      floor.material.uniforms.uPulse.value = r;
    },
    setPixelScale(s) {
      dust.mat.uniforms.uScale.value = s;
    },
    update(time) {
      stars.material.uniforms.uTime.value = time;
      dust.mat.uniforms.uTime.value = time;
    },
  };
}
