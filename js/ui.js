import * as THREE from 'three';
import { canvasTexture, chamferPath, setSpacing, wrapLines } from './textures.js';
import { theme } from './themes.js';

export function progressRingMaterial(color = 0xff7a1a) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uProgress: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress, uOpacity; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        vec2 p = vUv - 0.5;
        float f = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
        if (f > uProgress || uProgress <= 0.001) discard;
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
  });
}

export function nodeLabelTexture(kicker, title) {
  const u = theme.current.ui;
  return canvasTexture(768, 220, (g, w) => {
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = '700 30px Montserrat';
    setSpacing(g, 6);
    g.fillStyle = u.kicker;
    g.fillText(kicker.toUpperCase(), w / 2, 52);
    setSpacing(g, 0);
    g.font = '800 64px Montserrat';
    g.fillStyle = u.text;
    g.shadowColor = u.shadow;
    g.shadowBlur = 16;
    g.fillText(title, w / 2, 132);
  });
}

export function hintTexture(lines) {
  const u = theme.current.ui;
  return canvasTexture(1024, 150, (g, w) => {
    g.textAlign = 'center';
    g.font = '600 32px Montserrat';
    setSpacing(g, 5);
    g.fillStyle = u.hint;
    g.fillText(lines[0], w / 2, 54);
    g.font = '500 26px Montserrat';
    setSpacing(g, 4);
    g.fillStyle = u.hint2;
    g.fillText(lines[1], w / 2, 108);
  });
}

export function panelTexture(event, count) {
  const u = theme.current.ui;
  return canvasTexture(1200, 640, (g, w, h) => {
    const pad = 14;
    const cut = 56;
    chamferPath(g, pad, pad, w - pad * 2, h - pad * 2, cut);
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, u.bg1);
    bg.addColorStop(1, u.bg2);
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = u.stroke;
    g.stroke();

    g.lineWidth = 7;
    g.strokeStyle = '#ff6a00';
    g.lineCap = 'square';
    g.beginPath();
    g.moveTo(w - pad - cut - 170, pad);
    g.lineTo(w - pad - cut, pad);
    g.lineTo(w - pad, pad + cut);
    g.lineTo(w - pad, pad + cut + 120);
    g.stroke();
    g.beginPath();
    g.moveTo(pad + cut + 170, h - pad);
    g.lineTo(pad + cut, h - pad);
    g.lineTo(pad, h - pad - cut);
    g.lineTo(pad, h - pad - cut - 120);
    g.stroke();

    const x = 92;
    g.textAlign = 'left';
    g.font = '700 30px Montserrat';
    setSpacing(g, 7);
    g.fillStyle = u.kicker;
    g.fillText(event.kicker.toUpperCase(), x, 128);

    setSpacing(g, -1);
    g.font = '800 92px Montserrat';
    g.fillStyle = u.text;
    g.fillText(event.title, x, 238);

    g.fillStyle = '#ff6a00';
    g.fillRect(x, 278, 96, 6);

    setSpacing(g, 0);
    g.font = '500 36px Montserrat';
    g.fillStyle = u.body;
    const lines = wrapLines(g, event.text, w - x * 2);
    lines.slice(0, 3).forEach((l, i) => g.fillText(l, x, 350 + i * 52));

    g.font = '700 26px Montserrat';
    setSpacing(g, 6);
    g.fillStyle = u.dim;
    g.fillText(`${count} PHOTOS`, x, h - 76);
    g.textAlign = 'right';
    g.fillStyle = u.kicker;
    g.fillText('LOOK AROUND  ⟲', w - 92, h - 76);
  });
}

export function chamferFrameGeometry(w, h, t, cut) {
  const outer = new THREE.Shape();
  const x = -w / 2 - t;
  const y = -h / 2 - t;
  const W = w + t * 2;
  const H = h + t * 2;
  const c = cut + t * 0.6;
  outer.moveTo(x, y + c);
  outer.lineTo(x + c, y);
  outer.lineTo(x + W, y);
  outer.lineTo(x + W, y + H - c);
  outer.lineTo(x + W - c, y + H);
  outer.lineTo(x, y + H);
  outer.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2);
  hole.lineTo(-w / 2, h / 2);
  hole.lineTo(w / 2, h / 2);
  hole.lineTo(w / 2, -h / 2);
  hole.closePath();
  outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 1);
}
