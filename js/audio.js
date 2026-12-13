const BASE = 'assets/audio/';
const AMB_VOL = 0.5;
const DUCK = 0.45;
const STALE = 4;

const LINES = {
  "Hi! I'm Ampy, the IEEE ENET'Com SB mascot. Welcome to our booth!": 1,
  "Hold on tight... we're flying somewhere special!": 2,
  'Up we go!': 3,
  'Wooo! Look how small everything gets!': 4,
  'Space! Look at our planet!': 5,
  'A little paint for our sign...': 6,
  "ENET'COM! Our home!": 7,
  'Now follow me... inside!': 8,
  'Welcome to our universe!': 9,
  'This is where our story lives...': 10,
  'Now the 3D logo... in SB colours!': 11,
  "Let's power it up...": 12,
  "I'm fine... totally fine.": 13,
  "Let's explore what our branch has done!": 14,
  'BZZZZT!!': 15,
  'Uh... is that normal?': 16,
  'Uh-oh... out of battery!': 17,
  'Look up ahead... here come our memories!': 18,
  "It's us! Our crowds!": 19,
  'Thirteen years of us!': 20,
  "Look... they're all gathering!": 21,
  'Every crowd is a piece of our logo.': 22,
  'Our new season starts here!': 23,
  'Happy IEEE Day!': 24,
  "24 hours of code... I'd need a recharge!": 25,
  'Look at this one!': 26,
  'Checkmate!': 27,
  'Beach time!': 28,
  'Future engineers!': 29,
  'Nights like this keep us together.': 30,
  'This is our branch!': 31,
  'CASS chapter!': 32,
  'CS chapter!': 33,
  'EMBS chapter!': 34,
  'IAS chapter!': 35,
  'IES-PES chapter!': 36,
  'RAS chapter!': 37,
  'WIE chapter!': 38,
  'Click a chapter to open it!': 39,
  'Look at a chapter and hold your gaze, or point and pull the trigger!': 40,
};

const AC = window.AudioContext || window.webkitAudioContext;
const ctx = AC ? new AC() : null;
const bufs = {};
const loading = {};
let master, ambBus, sfxBus, voBus;
const amb = { id: null, src: null, gain: null, level: 1 };
const vo = { src: null, endsAt: 0, queued: null };
let charge = null;

if (ctx) {
  master = ctx.createGain();
  master.connect(ctx.destination);
  ambBus = ctx.createGain();
  ambBus.gain.value = AMB_VOL;
  ambBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.7;
  sfxBus.connect(master);
  voBus = ctx.createGain();
  voBus.connect(master);
  const unlock = () => {
    if (ctx.state !== 'running') ctx.resume();
  };
  for (const e of ['pointerdown', 'keydown', 'touchend', 'click']) window.addEventListener(e, unlock, { capture: true, passive: true });
}

function load(name) {
  if (!ctx) return Promise.resolve(null);
  if (bufs[name]) return Promise.resolve(bufs[name]);
  if (!loading[name]) {
    loading[name] = fetch(BASE + name)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((b) => ctx.decodeAudioData(b))
      .then((b) => (bufs[name] = b))
      .catch(() => (bufs[name] = null));
  }
  return loading[name];
}

const voName = (n) => `vo/v${String(n).padStart(2, '0')}.mp3`;

export function preloadAudio() {
  if (!ctx) return;
  load('a1_ambient_intro.mp3');
  load('a2_gaze_charge.mp3');
  load('a3_ambient_portal.mp3');
  for (const n of new Set(Object.values(LINES))) load(voName(n));
}

function ramp(param, v, dur) {
  const t = ctx.currentTime;
  param.cancelScheduledValues(t);
  param.setValueAtTime(param.value, t);
  param.linearRampToValueAtTime(v, t + dur);
}

export async function ambient(id, { fade = 2, level = 1 } = {}) {
  if (!ctx) return;
  const name = id ? `${id}.mp3` : null;
  if (amb.id === name) {
    setAmbientLevel(level, fade);
    return;
  }
  const old = amb.src;
  if (old) {
    ramp(amb.gain.gain, 0, fade);
    old.stop(ctx.currentTime + fade + 0.05);
  }
  amb.id = name;
  amb.src = null;
  amb.level = level;
  if (!name) return;
  const buf = await load(name);
  if (!buf || amb.id !== name) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(g).connect(ambBus);
  src.start();
  ramp(g.gain, level, fade);
  amb.src = src;
  amb.gain = g;
}

export function setAmbientLevel(level, fade = 1.5) {
  amb.level = level;
  if (ctx && amb.src) ramp(amb.gain.gain, level, fade);
}

function duck(on) {
  if (ambBus) ramp(ambBus.gain, on ? AMB_VOL * DUCK : AMB_VOL, on ? 0.25 : 0.8);
}

function playVoice(n) {
  const buf = bufs[voName(n)];
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(voBus);
  src.start();
  vo.src = src;
  vo.endsAt = ctx.currentTime + buf.duration;
  duck(true);
  src.onended = () => {
    if (vo.src !== src) return;
    vo.src = null;
    const q = vo.queued;
    vo.queued = null;
    if (q && ctx.currentTime - q.at < STALE) playVoice(q.n);
    else duck(false);
  };
}

export function voice(text) {
  if (!ctx || !text) return;
  const n = LINES[text.trim()];
  if (!n) return;
  load(voName(n));
  if (ctx.state !== 'running') return;
  if (vo.src && ctx.currentTime < vo.endsAt - 0.05) vo.queued = { n, at: ctx.currentTime };
  else playVoice(n);
}

export function stopVoice() {
  vo.queued = null;
  if (vo.src) {
    const s = vo.src;
    vo.src = null;
    s.stop();
    duck(false);
  }
}

export function chargeDone() {
  charge = null;
}

export function chargeSound(p) {
  if (!ctx) return;
  if (p > 0 && p < 1) {
    if (charge || ctx.state !== 'running') return;
    const buf = bufs['a2_gaze_charge.mp3'];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    src.connect(g).connect(sfxBus);
    src.start(0, Math.min(p * 1.8, buf.duration - 0.1));
    charge = { src, g };
    src.onended = () => {
      if (charge && charge.src === src) charge = null;
    };
  } else if (charge && p <= 0) {
    const { src, g } = charge;
    charge = null;
    ramp(g.gain, 0, 0.12);
    src.stop(ctx.currentTime + 0.15);
  }
}
