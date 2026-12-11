import * as THREE from 'three';

export const THEMES = [
  {
    id: 'night',
    name: 'Night',
    light: false,
    sky: { zenith: '#02060f', horizon: '#0b2142', ground: '#02050b', haze: '#12305c', hazeStrength: 0.22, warm: '#ff5c0a', warmStrength: 0.32, warmDir: [0.62, 0.78], cool: '#004c94', coolStrength: 0.2 },
    floor: { near: '#06122a', nearStrength: 0.45 },
    stars: 1,
    dust: [0.55, 0.75, 1.0],
    lights: { hemi: 0.7, key: 2.4, rim: 1.6, env: 0.55 },
    title: '#f2f6fb',
    sub: '#d6e6f4',
    track: [0.32, 0.62, 0.95],
    ui: { bg1: 'rgba(10,32,64,0.94)', bg2: 'rgba(5,18,38,0.94)', stroke: 'rgba(110,165,225,0.45)', text: '#ffffff', body: 'rgba(214,230,246,0.92)', dim: 'rgba(150,190,230,0.85)', kicker: '#ff8a2a', shadow: 'rgba(0,10,30,0.9)', hint: 'rgba(200,225,250,0.92)', hint2: 'rgba(160,195,230,0.7)' },
  },
  {
    id: 'dawn',
    name: 'Dawn',
    light: false,
    sky: { zenith: '#0a1a3c', horizon: '#e9805a', ground: '#0d0a12', haze: '#ff9a6a', hazeStrength: 0.55, warm: '#ffb070', warmStrength: 0.7, warmDir: [-0.78, -0.62], cool: '#3b4f9a', coolStrength: 0.25 },
    floor: { near: '#2a1a24', nearStrength: 0.7 },
    stars: 0.35,
    dust: [1.0, 0.75, 0.55],
    lights: { hemi: 0.8, key: 2.2, rim: 2.4, env: 0.6 },
    title: '#fff6ee',
    sub: '#ffe3cf',
    track: [1.0, 0.72, 0.45],
    ui: { bg1: 'rgba(28,20,44,0.92)', bg2: 'rgba(14,10,24,0.92)', stroke: 'rgba(255,170,120,0.45)', text: '#ffffff', body: 'rgba(255,232,215,0.92)', dim: 'rgba(255,200,170,0.85)', kicker: '#ff9a4a', shadow: 'rgba(20,5,10,0.9)', hint: 'rgba(255,230,210,0.95)', hint2: 'rgba(255,205,180,0.75)' },
  },
  {
    id: 'studio',
    name: 'Studio',
    light: true,
    sky: { zenith: '#c9d6e6', horizon: '#f4f7fb', ground: '#e9eef4', haze: '#ffffff', hazeStrength: 0.4, warm: '#ffd2b0', warmStrength: 0.25, warmDir: [0.62, 0.78], cool: '#cfe2f5', coolStrength: 0.25 },
    floor: { near: '#ffffff', nearStrength: 0.35 },
    stars: 0,
    dust: [0.45, 0.55, 0.7],
    lights: { hemi: 1.2, key: 2.6, rim: 0.9, env: 0.9 },
    title: '#006ca9',
    sub: '#0f2c52',
    track: [0.0, 0.42, 0.66],
    ui: { bg1: 'rgba(255,255,255,0.96)', bg2: 'rgba(236,242,248,0.96)', stroke: 'rgba(15,44,82,0.25)', text: '#0f2c52', body: 'rgba(15,44,82,0.85)', dim: 'rgba(15,44,82,0.6)', kicker: '#e85d00', shadow: 'rgba(255,255,255,0)', hint: 'rgba(15,44,82,0.85)', hint2: 'rgba(15,44,82,0.6)' },
  },
];

export const theme = { current: THEMES[0] };

const glowMats = new Set();
export function registerGlow(mat) {
  glowMats.add(mat);
  mat.blending = theme.current.light ? THREE.NormalBlending : THREE.AdditiveBlending;
  return mat;
}

export function setTheme(id) {
  theme.current = THEMES.find((t) => t.id === id) || THEMES[0];
  const blending = theme.current.light ? THREE.NormalBlending : THREE.AdditiveBlending;
  for (const m of glowMats) {
    if (m.blending !== blending) {
      m.blending = blending;
      m.needsUpdate = true;
    }
  }
  return theme.current;
}
