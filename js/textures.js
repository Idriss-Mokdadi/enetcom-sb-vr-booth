import * as THREE from 'three';

export async function loadFonts() {
  const weights = ['500', '600', '700', '800'];
  await Promise.all(
    weights.map(async (w) => {
      const f = new FontFace('Montserrat', `url(vendor/fonts/montserrat-${w}.woff2)`, { weight: w });
      document.fonts.add(await f.load());
    })
  );
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

let glow;
export function glowTexture() {
  if (glow) return glow;
  glow = canvasTexture(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });
  return glow;
}

export function chamferPath(g, x, y, w, h, c) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w - c, y);
  g.lineTo(x + w, y + c);
  g.lineTo(x + w, y + h);
  g.lineTo(x + c, y + h);
  g.lineTo(x, y + h - c);
  g.closePath();
}

export function setSpacing(g, px) {
  if ('letterSpacing' in g) g.letterSpacing = `${px}px`;
}

export function wrapLines(g, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export class TextureQueue {
  constructor(renderer) {
    this.renderer = renderer;
    this.loader = new THREE.ImageBitmapLoader();
    this.loader.setOptions({ imageOrientation: 'flipY' });
    this.pending = [];
  }
  load(url) {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (bitmap) => {
          const tex = new THREE.Texture(bitmap);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.flipY = false;
          tex.anisotropy = 4;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          this.pending.push({ tex, resolve });
          setTimeout(() => this.update(), 150);
        },
        undefined,
        reject
      );
    });
  }
  update() {
    const item = this.pending.shift();
    if (!item) return;
    this.renderer.initTexture(item.tex);
    item.resolve(item.tex);
  }
}

export function disposeTexture(tex) {
  if (!tex) return;
  if (tex.image && typeof tex.image.close === 'function') tex.image.close();
  tex.dispose();
}
