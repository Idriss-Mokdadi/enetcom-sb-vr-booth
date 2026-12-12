import * as THREE from 'three';

const V3 = THREE.Vector3;
const lerp = (a, b, t) => a + (b - a) * t;

const VERT = `
varying vec3 vN; varying vec3 vW;
uniform float uWidth;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  mat3 nm = transpose(inverse(mat3(modelMatrix)));
  vN = normalize(nm * normal);
  w.xyz += vN * uWidth;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = `
#include <common>
uniform vec3 uBase, uShade, uRimCol, uSpecCol, uLight;
uniform float uSoft, uRim, uSpec;
varying vec3 vN; varying vec3 vW;
void main(){
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = normalize(uLight);
  float d = dot(n, L) * 0.5 + 0.5;
  float t = smoothstep(0.52 - uSoft, 0.52 + uSoft, d);
  float t2 = smoothstep(0.3 - uSoft, 0.3 + uSoft, d);
  vec3 col = mix(uShade * 0.78, uShade, t2);
  col = mix(col, uBase, t);
  float fr = pow(1.0 - max(dot(n, V), 0.0), 2.6);
  float side = smoothstep(-0.1, 0.5, dot(n, normalize(vec3(-0.5, 0.35, -0.8))));
  col += uRimCol * fr * side * uRim;
  vec3 H = normalize(L + V);
  float sp = pow(max(dot(n, H), 0.0), 26.0);
  col = mix(col, uSpecCol, smoothstep(0.5, 0.56, sp) * uSpec);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const OUT_FRAG = `
#include <common>
uniform vec3 uBase;
void main(){
  gl_FragColor = vec4(uBase, 1.0);
  #include <colorspace_fragment>
}`;

const STYLES = {
  ghibli: { soft: 0.1, rim: 0.28, rimCol: 0xffd9a8, outline: 0.0034, outlineMul: 0.55, spec: 0.0, eyes: 'dot', blush: 0.55 },
  anime: { soft: 0.012, rim: 0.55, rimCol: 0x9fd0ff, outline: 0.0046, outlineMul: 0.38, spec: 1.0, eyes: 'big', blush: 0.25 }
};

export function buildChair(styleName = 'ghibli') {
  const S = STYLES[styleName];
  const root = new THREE.Group();
  const light = new V3(0.45, 0.85, 0.55);

  const toon = (base, shade, specCol = 0xffffff, spec = 0) => {
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uBase: { value: new THREE.Color(base) }, uShade: { value: new THREE.Color(shade) }, uLight: { value: light },
        uSoft: { value: S.soft }, uRim: { value: S.rim }, uRimCol: { value: new THREE.Color(S.rimCol) },
        uSpec: { value: spec * S.spec }, uSpecCol: { value: new THREE.Color(specCol) }, uWidth: { value: 0 }
      }
    });
    const o = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: OUT_FRAG, side: THREE.BackSide,
      uniforms: { uBase: { value: new THREE.Color(shade).multiplyScalar(S.outlineMul) }, uWidth: { value: S.outline } }
    });
    return { m, o };
  };

  const M = {
    skin: toon(0xf3c4a2, 0xd58a73),
    hair: toon(0x2d2638, 0x0f0c1a, 0x8c8cc0, 0.85),
    jacket: toon(0x34508f, 0x182650),
    rib: toon(0x1c2d58, 0x0d1633),
    hood: toon(0xd5c1e2, 0x9684b8),
    jeans: toon(0x8db0dc, 0x4f72a8),
    shoe: toon(0xf8f5ee, 0xb3b6c6),
    sole: toon(0xd8d5cc, 0x9a9aa8),
    snap: toon(0xdfe4ee, 0x8791a8),
    cord: toon(0xf2eef5, 0xb5aac4)
  };

  const add = (parent, geo, k, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, outline = true) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.set(sx, sy, sz);
    g.add(new THREE.Mesh(geo, k.m));
    if (outline) g.add(new THREE.Mesh(geo, k.o));
    parent.add(g);
    return g;
  };

  const sph = new THREE.SphereGeometry(1, 40, 28);
  const taper = (pts, r0, r1, seg = 18, rad = 10) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)));
    const g = new THREE.TubeGeometry(curve, seg, 1, rad, false);
    const pos = g.attributes.position;
    for (let i = 0; i <= seg; i++) {
      const c = curve.getPointAt(i / seg);
      const r = lerp(r0, r1, i / seg);
      for (let j = 0; j <= rad; j++) {
        const idx = i * (rad + 1) + j;
        const v = new V3().fromBufferAttribute(pos, idx).sub(c).multiplyScalar(r).add(c);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    g.computeVertexNormals();
    return g;
  };

  // legs
  const legs = new THREE.Group();
  root.add(legs);
  for (const s of [-1, 1]) {
    add(legs, taper([[s * 0.06, 0.5, 0], [s * 0.062, 0.3, 0.004], [s * 0.064, 0.085, 0.006]], 0.056, 0.047, 12), M.jeans);
    add(legs, sph, M.jeans, 0.056, 0.056, 0.056, s * 0.06, 0.5, 0);
    add(legs, sph, M.shoe, 0.056, 0.042, 0.1, s * 0.066, 0.042, 0.032);
    add(legs, sph, M.sole, 0.058, 0.014, 0.104, s * 0.066, 0.016, 0.034);
    add(legs, new THREE.TorusGeometry(1, 0.2, 8, 20), M.jeans, 0.047, 0.047, 0.047, s * 0.064, 0.1, 0.006).rotation.x = Math.PI / 2;
  }

  // torso
  const body = new THREE.Group();
  root.add(body);
  add(body, sph, M.hood, 0.118, 0.145, 0.082, 0, 0.62, -0.006);
  add(body, sph, M.jacket, 0.135, 0.175, 0.09, 0, 0.635, 0);
  add(body, sph, M.hood, 0.038, 0.125, 0.03, 0, 0.62, 0.075);
  add(body, new THREE.TorusGeometry(1, 0.17, 10, 36), M.rib, 0.12, 0.085, 0.14, 0, 0.495, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) add(body, sph, M.snap, 0.011, 0.011, 0.008, -0.052, 0.74 - i * 0.065, 0.082, false);
  for (const s of [-1, 1]) {
    add(body, taper([[s * 0.026, 0.785, 0.07], [s * 0.03, 0.72, 0.082], [s * 0.028, 0.66, 0.086]], 0.006, 0.006, 8, 5), M.cord);
    add(body, sph, M.cord, 0.009, 0.009, 0.009, s * 0.028, 0.655, 0.086, false);
  }
  add(body, taper([[-0.135, 0.76, 0.0], [0, 0.8, 0.06], [0.135, 0.76, 0.0]], 0.032, 0.032, 12, 8), M.hood);
  add(body, sph, M.hood, 0.1, 0.075, 0.07, 0, 0.775, -0.06);
  add(body, new THREE.CylinderGeometry(1, 1, 1, 20), M.skin, 0.038, 0.05, 0.038, 0, 0.815, 0);
  const pc = document.createElement('canvas');
  pc.width = 256; pc.height = 128;
  const pg = pc.getContext('2d');
  pg.font = '800 78px Montserrat, system-ui, sans-serif';
  pg.fillStyle = '#fff'; pg.textAlign = 'center'; pg.textBaseline = 'middle';
  pg.fillText('TSYP', 128, 68);
  const pt = new THREE.CanvasTexture(pc);
  pt.colorSpace = THREE.SRGBColorSpace;
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshBasicMaterial({ map: pt, transparent: true, toneMapped: false }));
  patch.position.set(0.062, 0.7, 0.076);
  patch.rotation.y = 0.62;
  body.add(patch);

  // arms
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.128, 0.745, 0);
    root.add(arm);
    add(arm, sph, M.jacket, 0.05, 0.05, 0.05, 0, 0, 0);
    add(arm, taper([[0, 0, 0], [s * 0.03, -0.12, 0.004], [s * 0.04, -0.235, 0.04]], 0.046, 0.04, 14), M.jacket);
    add(arm, new THREE.TorusGeometry(1, 0.28, 8, 20), M.rib, 0.04, 0.04, 0.04, s * 0.04, -0.245, 0.044).rotation.set(Math.PI / 2 - 0.2, 0, s * 0.15);
    const hand = new THREE.Group();
    hand.position.set(s * 0.042, -0.29, 0.05);
    arm.add(hand);
    add(hand, sph, M.skin, 0.034, 0.038, 0.03, 0, 0, 0);
    add(hand, sph, M.skin, 0.014, 0.022, 0.014, s * -0.026, 0.008, 0.012).rotation.z = s * 0.7;
    arms.push(arm);
  }

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.0, 0);
  head.scale.setScalar(1.16);
  root.add(head);
  const HX = 0.172, HY = 0.188, HZ = 0.172;
  const deform = (g, grow = 1) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) {
        const k = 1 - 0.3 * Math.pow(-y, 1.5);
        x *= k; z *= k * 0.96;
        y *= 1.02;
      }
      p.setXYZ(i, x * grow, y * grow, z * grow);
    }
    g.computeVertexNormals();
  };
  const headGeo = new THREE.SphereGeometry(1, 48, 34);
  deform(headGeo);
  add(head, headGeo, M.skin, HX, HY, HZ, 0, 0, 0);
  for (const s of [-1, 1]) add(head, sph, M.skin, 0.024, 0.04, 0.02, s * 0.168, -0.012, -0.01);

  // painted face on a sphere patch
  const PHI = 2.7, TH = 1.9, TH0 = 0.65;
  const faceGeo = new THREE.SphereGeometry(1, 64, 40, Math.PI / 2 - PHI / 2, PHI, TH0, TH);
  deform(faceGeo, 1.004);
  const W = 1536, H = 1024;
  const px = a => W / 2 + a * (W / PHI);
  const py = t => H / 2 + (t - (TH0 + TH / 2)) * (H / TH);

  const drawFace = (blink) => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.lineCap = 'round'; g.lineJoin = 'round';
    const ink = '#1a1218';
    const beard = styleName === 'anime' ? '#1f1816' : '#2a1d18';

    g.save();
    g.fillStyle = beard;
    g.beginPath();
    g.moveTo(px(-1.28), py(1.45));
    g.bezierCurveTo(px(-1.22), py(1.85), px(-1.0), py(2.35), px(-0.6), py(2.62));
    g.bezierCurveTo(px(-0.25), py(2.72), px(0.25), py(2.72), px(0.6), py(2.62));
    g.bezierCurveTo(px(1.0), py(2.35), px(1.22), py(1.85), px(1.28), py(1.45));
    g.lineTo(px(1.1), py(1.6));
    g.bezierCurveTo(px(0.95), py(1.95), px(0.62), py(2.0), px(0.4), py(1.98));
    g.bezierCurveTo(px(0.2), py(1.93), px(-0.2), py(1.93), px(-0.4), py(1.98));
    g.bezierCurveTo(px(-0.62), py(2.0), px(-0.95), py(1.95), px(-1.1), py(1.6));
    g.closePath();
    g.fill();
    g.globalAlpha = 0.35;
    g.fillStyle = '#5a4033';
    for (let i = 0; i < 700; i++) {
      const a = (Math.random() - 0.5) * 2.2, t = 2.0 + Math.random() * 0.62;
      if (Math.abs(a) < 0.3 && t < 2.1) continue;
      g.fillRect(px(a), py(t), 3, 3);
    }
    g.restore();
    g.fillStyle = beard;
    g.beginPath();
    g.moveTo(px(0), py(1.96));
    g.bezierCurveTo(px(0.12), py(1.9), px(0.3), py(1.94), px(0.42), py(2.02));
    g.bezierCurveTo(px(0.3), py(2.07), px(0.12), py(2.03), px(0), py(2.04));
    g.bezierCurveTo(px(-0.12), py(2.03), px(-0.3), py(2.07), px(-0.42), py(2.02));
    g.bezierCurveTo(px(-0.3), py(1.94), px(-0.12), py(1.9), px(0), py(1.96));
    g.fill();

    const my = py(2.13), mw = 120;
    g.fillStyle = '#4a1a22';
    g.beginPath();
    g.moveTo(px(0) - mw, my);
    g.quadraticCurveTo(px(0), my + 138, px(0) + mw, my);
    g.quadraticCurveTo(px(0), my + 28, px(0) - mw, my);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(px(0) - mw, my, mw * 2, 36);
    g.fillStyle = '#e5707e';
    g.beginPath(); g.ellipse(px(0), my + 80, 64, 28, 0, 0, Math.PI * 2); g.fill();
    g.restore();
    g.strokeStyle = ink; g.lineWidth = 6;
    g.beginPath();
    g.moveTo(px(0) - mw - 6, my - 6);
    g.quadraticCurveTo(px(0) - mw, my + 4, px(0) - mw + 10, my + 12);
    g.moveTo(px(0) + mw + 6, my - 6);
    g.quadraticCurveTo(px(0) + mw, my + 4, px(0) + mw - 10, my + 12);
    g.stroke();

    g.strokeStyle = '#b8705e'; g.lineWidth = 7;
    g.beginPath();
    g.moveTo(px(0.02) - 14, py(1.9));
    g.quadraticCurveTo(px(0.02) + 12, py(1.9) + 14, px(0.02) + 2, py(1.9) - 2);
    g.stroke();

    for (const s of [-1, 1]) {
      const gr = g.createRadialGradient(px(s * 0.52), py(1.95), 0, px(s * 0.52), py(1.95), 90);
      gr.addColorStop(0, `rgba(240,110,110,${S.blush})`);
      gr.addColorStop(1, 'rgba(240,110,110,0)');
      g.fillStyle = gr;
      g.fillRect(px(s * 0.52) - 100, py(1.95) - 100, 200, 200);
    }

    for (const s of [-1, 1]) {
      const ex = px(s * 0.36), ey = py(1.68);
      g.save(); g.translate(ex, ey); g.scale(1.22, 1.22); g.translate(-ex, -ey);
      if (blink) {
        g.strokeStyle = ink; g.lineWidth = 12;
        g.beginPath();
        g.moveTo(ex - 52, ey + 4);
        g.quadraticCurveTo(ex, ey + 32, ex + 52, ey + 4);
        g.stroke();
      } else if (S.eyes === 'dot') {
        g.fillStyle = '#17101a';
        g.beginPath(); g.ellipse(ex, ey, 29, 44, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.ellipse(ex - 8, ey - 15, 9, 12, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(ex + 9, ey + 16, 4, 5, 0, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = '#fbfbff';
        g.beginPath(); g.ellipse(ex, ey, 58, 62, 0, 0, Math.PI * 2); g.fill();
        const ir = g.createLinearGradient(0, ey - 56, 0, ey + 56);
        ir.addColorStop(0, '#1b0f14'); ir.addColorStop(0.55, '#5b3a2a'); ir.addColorStop(1, '#b0794d');
        g.fillStyle = ir;
        g.beginPath(); g.ellipse(ex, ey + 2, 44, 56, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#0a0508';
        g.beginPath(); g.ellipse(ex, ey - 2, 22, 30, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.ellipse(ex - 16, ey - 22, 15, 19, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(ex + 16, ey + 24, 7, 8, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = ink; g.lineWidth = 15;
        g.beginPath();
        g.moveTo(ex - 62, ey - 8);
        g.quadraticCurveTo(ex, ey - 78, ex + 60, ey - 14);
        g.stroke();
      }
      g.strokeStyle = styleName === 'anime' ? '#1d1517' : '#241a1c'; g.lineWidth = 22;
      g.beginPath();
      g.moveTo(ex - 64, py(1.43) + 10);
      g.quadraticCurveTo(ex, py(1.43) - 22, ex + 64, py(1.43) + 4);
      g.stroke();
      g.strokeStyle = '#17141c'; g.lineWidth = 11;
      g.beginPath();
      const gx = ex, gy = ey - 6, gw = 100, gh = 88, gr = 38;
      g.moveTo(gx - gw + gr, gy - gh);
      g.lineTo(gx + gw - gr, gy - gh); g.quadraticCurveTo(gx + gw, gy - gh, gx + gw, gy - gh + gr);
      g.lineTo(gx + gw, gy + gh - gr); g.quadraticCurveTo(gx + gw, gy + gh, gx + gw - gr, gy + gh);
      g.lineTo(gx - gw + gr, gy + gh); g.quadraticCurveTo(gx - gw, gy + gh, gx - gw, gy + gh - gr);
      g.lineTo(gx - gw, gy - gh + gr); g.quadraticCurveTo(gx - gw, gy - gh, gx - gw + gr, gy - gh);
      g.closePath();
      g.fillStyle = 'rgba(190,225,255,0.12)';
      g.fill();
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 9;
      g.beginPath(); g.moveTo(gx - 58, gy - 36); g.lineTo(gx - 24, gy - 62); g.stroke();
      g.beginPath(); g.moveTo(gx - 64, gy - 8); g.lineTo(gx - 52, gy - 18); g.stroke();
      g.strokeStyle = '#17141c'; g.lineWidth = 10;
      g.beginPath();
      g.moveTo(gx + s * gw, gy - gh + 26);
      g.lineTo(gx + s * (gw + 130), gy - gh + 20);
      g.stroke();
      g.restore();
    }
    g.strokeStyle = '#17141c'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(px(-0.36) + 122, py(1.68) - 30); g.quadraticCurveTo(px(0), py(1.68) - 50, px(0.36) - 122, py(1.68) - 30); g.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  const faceOpen = drawFace(false), faceBlink = drawFace(true);
  const faceMat = new THREE.MeshBasicMaterial({ map: faceOpen, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.scale.set(HX, HY, HZ);
  head.add(face);

  // hair
  const hair = new THREE.Group();
  head.add(hair);
  const capGeo = new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, 0, 1.62);
  add(hair, capGeo, M.hair, HX * 1.03, HY * 1.04, HZ * 1.04, 0, 0.004, -0.004).rotation.x = -0.42;
  const lock = (pts, r0, r1, parent = hair) => add(parent, taper(pts, r0, r1, 16, 9), M.hair);
  const top = new THREE.Group();
  hair.add(top);
  const Q = [
    [[-0.1, 0.1, 0.15], [-0.12, 0.17, 0.14], [-0.1, 0.225, 0.07], [-0.05, 0.24, -0.02]],
    [[-0.04, 0.11, 0.165], [-0.05, 0.18, 0.15], [-0.03, 0.245, 0.07], [0.0, 0.26, -0.03]],
    [[0.03, 0.11, 0.165], [0.04, 0.185, 0.15], [0.06, 0.25, 0.07], [0.08, 0.265, -0.02]],
    [[0.09, 0.1, 0.15], [0.12, 0.17, 0.13], [0.14, 0.22, 0.06], [0.13, 0.24, -0.03]],
    [[-0.15, 0.07, 0.1], [-0.19, 0.14, 0.08], [-0.19, 0.2, 0.02], [-0.15, 0.22, -0.05]],
    [[0.15, 0.07, 0.1], [0.19, 0.14, 0.08], [0.2, 0.2, 0.02], [0.16, 0.22, -0.05]],
    [[-0.02, 0.2, 0.05], [-0.04, 0.26, 0.0], [-0.02, 0.28, -0.09]],
    [[0.06, 0.2, 0.04], [0.09, 0.26, -0.01], [0.1, 0.28, -0.1]]
  ];
  for (const q of Q) lock(q, 0.042, 0.006, top);
  for (const s of [-1, 1]) lock([[s * 0.15, 0.1, 0.08], [s * 0.185, 0.03, 0.06], [s * 0.19, -0.05, 0.04], [s * 0.18, -0.1, 0.03]], 0.03, 0.006);
  for (const x of [-0.12, -0.04, 0.04, 0.12]) lock([[x, 0.1, -0.15], [x * 1.1, 0.0, -0.18], [x, -0.1, -0.15]], 0.04, 0.01);

  const api = {
    group: root, head, wave: 0, styleName,
    update(t) {
      const br = Math.sin(t * 1.7);
      body.scale.y = 1 + br * 0.008;
      head.position.y = 1.0 + br * 0.005;
      head.rotation.y = Math.sin(t * 0.6) * 0.1;
      head.rotation.z = Math.sin(t * 0.8) * 0.03;
      top.rotation.z = Math.sin(t * 1.2) * 0.02;
      top.rotation.x = Math.sin(t * 1.7 + 1) * 0.012;
      arms[0].rotation.z = 0.04 + Math.sin(t * 1.7 + 1) * 0.015;
      const w = api.wave;
      arms[1].rotation.z = -0.04 - w * 2.35 + Math.sin(t * 1.7) * 0.015 * (1 - w);
      arms[1].rotation.x = w * (-0.15 + Math.sin(t * 8) * 0.18);
      faceMat.map = (t % 3.6) > 3.47 ? faceBlink : faceOpen;
    },
    dispose() {
      root.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== sph) o.geometry.dispose(); });
      faceOpen.dispose(); faceBlink.dispose();
    }
  };
  return api;
}
