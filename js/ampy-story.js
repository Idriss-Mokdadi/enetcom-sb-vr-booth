import * as THREE from 'three';
import { Mascot, Splat, loadMascotAssets } from './mascot.js';
import { STORY, storyEdge, signPoint } from './variants.js';
import { ease, seg, lerp, damp, angleDelta, clamp } from './util.js';

const V = THREE.Vector3;
const PI = Math.PI;
const PAINT_TURN = PI + 0.72;
const S0 = 0.55;
const S_SIGN = 0.42;
const SIDE = new V(-0.8, 0.95, -1.5);
const SIDE_S = 0.55;
const SIDE_TURN = 0.5;
const ROAM_S = 0.46;
const SPOTS = [new V(-0.98, 1.0, -1.18), new V(0.98, 1.0, -1.18)];
const PERFORM = ['hello', 'cheer', 'think', 'surprised', 'point', 'cheer', 'hello'];
const WELCOME = new V(0.3, 0.95, -1.85);
const FLY = new V(0.38, 1.02, -1.9);
const NEAR = new V(0, 0.95, -1.1);
const PLUG = new V(0.85, 0.52, -3.0);
const ENGINE_OUT = 15.0;
const SIGN_ART_D = 4.0;
const SIGN_D = 2.3;
const CABLE_FROM = [new V(1.1, 1.35, -4.15), new V(-1.1, 1.35, -4.15)];
const F = STORY.F;

const CUES = [
  [0, 'idle', ''],
  [1.0, 'surprised', null],
  [1.08, null, null, (m) => m.poof()],
  [1.5, 'hello', "Hi! I'm Ampy, the IEEE ENET'Com SB mascot. Welcome to our booth!"],
  [4.7, 'talk', "Hold on tight... we're flying somewhere special!"],
  [STORY.W, 'fly', 'Up we go!'],
  [9.4, null, 'Wooo! Look how small everything gets!'],
  [12.3, null, 'Space! Look at our planet!'],
  [ENGINE_OUT, 'engineOut', ''],
  [ENGINE_OUT + 5.1, null, ''],
  [F, 'paintHigh', null],
  [F + 0.6, null, "A little paint for our sign..."],
  [F + 4.6, 'surprised', 'A visitor?! Quick, act natural...'],
  [F + 5.6, 'proud', null],
  [F + 5.9, 'fly', null],
  [F + 6.4, 'splash', 'WHOA!'],
  [STORY.logoIn + 0.3, 'wipe', 'Oops! Let me clean that...'],
  [STORY.wipe[1] - 0.3, 'hello', 'There, good as new!'],
  [STORY.wipe[1] + 0.4, 'paint', 'Now the 3D logo... in SB colours!', null, ['think', 'Hmm... our logo has no colours yet.']],
  [STORY.plugAt, 'plug', "Let's power it up..."],
  [STORY.plugged + 2.2, null, "I'm fine... totally fine."],
  [57.5, 'cheer', "Let's explore what our branch has done!"],
  [59.7, 'idle', null],
];

function cutPlate(x, x0, y0, w, h, cut) {
  x.beginPath();
  x.moveTo(x0, y0);
  x.lineTo(x0 + w - cut, y0);
  x.lineTo(x0 + w, y0 + cut);
  x.lineTo(x0 + w, y0 + h);
  x.lineTo(x0 + cut, y0 + h);
  x.lineTo(x0, y0 + h - cut);
  x.closePath();
}

function makeSignArt() {
  const W = 1024;
  const H = 420;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const p0 = signPoint(0, SIGN_ART_D);
  const p1 = signPoint(1, SIGN_ART_D);
  const w = p0.distanceTo(p1) * 1.3;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  signPoint(0.5, SIGN_ART_D, mesh.position);
  mesh.position.y += w * 0.06;
  const dir = new V(0, 1.6, 0).sub(mesh.position).normalize();
  mesh.quaternion.setFromUnitVectors(new V(0, 0, 1), dir);
  mesh.renderOrder = 2;
  mesh.visible = false;
  const squares = [];
  for (let i = 0; i < 13; i++) {
    for (let r = 0; r < 4; r++) {
      if ((i * 7 + r * 5) % 9 === 0 || (r === 3 && i > 7) || (r === 0 && i < 2)) continue;
      const sz = 30 - i * 1.7 - r * 1.5;
      squares.push({ x: 200 + i * 33 + r * 12, y: 228 - i * 11.5 - r * 30, s: sz });
    }
  }
  function shape(fill, stroke, lw) {
    x.save();
    x.setTransform(1, 0, -0.24, 1, 60, 0);
    x.font = '800 168px Montserrat, sans-serif';
    const sc = 900 / x.measureText("ENET'COM").width;
    x.restore();
    x.save();
    x.setTransform(sc, 0, -0.24 * sc, 1, 70, 0);
    x.font = '800 168px Montserrat, sans-serif';
    x.textBaseline = 'alphabetic';
    x.lineJoin = 'round';
    if (stroke) {
      x.lineWidth = lw / sc;
      x.strokeStyle = stroke;
      x.strokeText("ENET'COM", 0, 380);
    }
    x.fillStyle = fill;
    x.fillText("ENET'COM", 0, 380);
    x.restore();
    x.save();
    x.beginPath();
    x.moveTo(470, 78);
    x.bezierCurveTo(700, 10, 1010, 40, 1000, 250);
    x.quadraticCurveTo(995, 300, 965, 345);
    x.quadraticCurveTo(990, 260, 960, 175);
    x.bezierCurveTo(910, 70, 700, 50, 470, 78);
    x.closePath();
    if (stroke) {
      x.lineWidth = lw;
      x.strokeStyle = stroke;
      x.stroke();
    }
    x.fillStyle = fill;
    x.fill();
    for (const q of squares) {
      if (stroke) {
        x.lineWidth = lw * 0.6;
        x.strokeStyle = stroke;
        x.strokeRect(q.x, q.y, q.s, q.s);
      }
      x.fillStyle = fill;
      x.fillRect(q.x, q.y, q.s, q.s);
    }
    x.restore();
  }
  let drawn = -1;
  function draw(p, done) {
    const k = Math.round(p * 300) + (done ? 1000 : 0);
    if (k === drawn) return;
    drawn = k;
    x.clearRect(0, 0, W, H);
    x.save();
    x.beginPath();
    x.rect(0, 0, W * p, H);
    x.clip();
    if (done) {
      x.shadowColor = 'rgba(255,110,10,0.95)';
      x.shadowBlur = 34;
    }
    shape('#ffffff', '#0f2c52', 16);
    x.restore();
    if (p > 0 && p < 1) {
      x.fillStyle = 'rgba(255,140,40,0.9)';
      x.fillRect(W * p - 4, 20, 8, H - 40);
    }
    tex.needsUpdate = true;
  }
  return { mesh, draw, reset() { drawn = -1; draw(0, false); mesh.visible = false; } };
}

function makeRestartButton() {
  const W = 512;
  const H = 144;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  cutPlate(x, 6, 6, W - 12, H - 12, 34);
  x.fillStyle = '#e85d00';
  x.fill();
  x.lineWidth = 6;
  x.strokeStyle = '#ffffff';
  x.stroke();
  x.font = '800 58px Montserrat, sans-serif';
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('↺ RESTART', W / 2, H / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = 0.34;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  plate.renderOrder = 30;
  const barGeo = new THREE.PlaneGeometry(w * 0.86, 0.011);
  barGeo.translate((w * 0.86) / 2, 0, 0);
  const bar = new THREE.Mesh(barGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, toneMapped: false }));
  bar.position.set((-w * 0.86) / 2, -0.06, 0.001);
  bar.renderOrder = 31;
  plate.add(bar);
  const group = new THREE.Group();
  group.add(plate);
  group.visible = false;
  return { group, plate, bar, hover: false, progress: 0, yaw: 0 };
}

export async function createAmpyStory({ scene, world, camera, input, onRestart }) {
  await Promise.all(['600 50px Montserrat', '800 30px Montserrat', '800 100px Montserrat'].map((f) => document.fonts.load(f)));
  await loadMascotAssets();
  const holder = new THREE.Group();
  world.add(holder);
  const m = new Mascot();
  m.noShadow = true;
  holder.add(m.root);
  scene.add(m.bubble.mesh);
  const splat = new Splat();
  splat.driven = true;
  splat.attach(camera);
  const sign = makeSignArt();
  world.add(sign.mesh);

  const roam = { side: 0, from: new V(), to: new V(), t: 1, dur: 2.4, dir: 0, nextAt: 0, perfEnd: -1, flip: 0, s: SIDE_S };
  const st = { on: false, post: false, idx: 0, last: -1, turn: 0, turnT: 0, lean: 0, hideAt: -1, idleAt: -1, chatAt: 0, yaw: 0, hintAt: -1, xr: false };
  const hintLine = () => (st.xr ? 'Look at a chapter and hold your gaze, or point and pull the trigger!' : 'Click a chapter to open it!');
  m.drive = () => ({ turn: st.turn + roam.flip, lean: st.lean });
  m.on('splash', () => {}).on('plugged', (a) => a.say('BZZZZT!!'));

  const tmp = new V();
  const tmp2 = new V();
  const signEnd = new V();

  function show() {
    m.gone = false;
    m.mover.visible = true;
  }

  function run(c) {
    let [t, mood, line, fn, alt] = c;
    if (alt && st.photo) [mood, line] = alt;
    m.hurt = t >= F;
    if (mood) {
      show();
      m.setMood(mood);
    }
    if (line === '') m.hush();
    else if (line) m.say(line);
    if (fn) fn(m);
  }

  function signSpot(p, out) {
    return signPoint(p, SIGN_D, out).add(tmp2.set(-0.03, -0.5, 0.12));
  }

  function wipeSpot(p, out) {
    const [hx, hy] = splat.wipeAt(p);
    return out.set(clamp((hx - 0.5) * 2.0, -0.85, 0.85), 1.6 + (0.5 - hy) * 1.7 - 0.42, -1.1);
  }

  function place(t, out) {
    st.lean = 0;
    if (t < STORY.W) {
      out.copy(WELCOME);
      return [t < 1.0 ? 0.0001 : S0 * ease.outBack(seg(t, 1.0, 1.45), 2.2), 0];
    }
    if (t < ENGINE_OUT + 5.2) {
      const u = t - STORY.W;
      out.copy(WELCOME).lerp(FLY, ease.inOutCubic(seg(t, STORY.W, STORY.W + 1.2)));
      out.y += 0.06 * Math.sin(u * 2.2) * (1 - seg(t, ENGINE_OUT - 0.5, ENGINE_OUT));
      out.x = lerp(out.x, 0, ease.inOutSine(seg(t, ENGINE_OUT - 1.2, ENGINE_OUT)));
      return [S0, 0];
    }
    if (t < F) {
      out.set(0, 1.07, -2.2);
      return [S0, 0];
    }
    if (t < F + 4.6) {
      signSpot(seg(t, ...STORY.sign), out);
      return [S_SIGN, PAINT_TURN];
    }
    signSpot(1, signEnd).add(tmp2.set(0.42, -0.08, 0.1));
    if (t < F + 5.9) {
      signSpot(1, out).lerp(signEnd, ease.inOutCubic(seg(t, F + 4.45, F + 5.0)));
      return [S_SIGN, 0];
    }
    if (t < STORY.logoIn) {
      const k = ease.inOutCubic(seg(t, F + 5.9, F + 6.6));
      out.copy(signEnd).lerp(NEAR, k);
      return [lerp(S_SIGN, S0, k), 0];
    }
    if (t < STORY.wipe[1] + 0.1) {
      wipeSpot(seg(t, ...STORY.wipe), out);
      return [S0, 0];
    }
    if (t < STORY.paint[0]) {
      wipeSpot(1, out).lerp(tmp.set(storyEdge(t) - 0.1, 1.3, -3.75), ease.inOutCubic(seg(t, STORY.wipe[1] + 0.1, STORY.paint[0])));
      return [S0, t < STORY.wipe[1] + 0.4 ? 0 : PAINT_TURN];
    }
    if (t < STORY.paint[1] + 0.05) {
      out.set(storyEdge(t) - 0.1, 1.3, -3.75);
      return [S0, PAINT_TURN];
    }
    if (t < 57.3) {
      out.set(storyEdge(STORY.paint[1]) - 0.1, 1.3, -3.75).lerp(PLUG, ease.inOutCubic(seg(t, STORY.paint[1] + 0.05, STORY.plugAt + 0.3)));
      return [S0, 0];
    }
    const k = ease.inOutCubic(seg(t, 57.3, 58.7));
    out.copy(PLUG).lerp(SIDE, k);
    return [lerp(S0, SIDE_S, k), SIDE_TURN * k];
  }

  function stopSplat() {
    splat.t = -1;
    splat.mesh.visible = false;
  }

  function resetRun() {
    st.idx = 0;
    st.last = -1;
    st.post = false;
    m.reset();
    m.hurt = false;
    m.hush();
    stopSplat();
    sign.reset();
    st.turn = st.turnT = 0;
    st.yaw = 0;
    roam.t = 1;
    roam.flip = 0;
    roam.perfEnd = -1;
  }

  function flyTo(side, dur = 2.4) {
    roam.from.copy(m.root.position);
    roam.to.copy(SPOTS[side]);
    roam.dir = Math.sign(roam.to.x - roam.from.x) || 1;
    roam.side = side;
    roam.quiet = false;
    roam.t = 0;
    roam.dur = dur;
    m.setMood('fly');
  }

  function roamUpdate(dt, o) {
    const busy = st.hideAt > 0;
    if (roam.t < 1) {
      roam.t = Math.min(1, roam.t + dt / roam.dur);
      const e = ease.inOutSine(roam.t);
      const arc = Math.sin(Math.PI * e);
      m.root.position.lerpVectors(roam.from, roam.to, e);
      m.root.position.y -= arc * 0.42;
      m.root.position.z += arc * 0.18;
      st.turnT = roam.t < 0.82 ? roam.dir * 1.25 : (roam.side ? -SIDE_TURN : SIDE_TURN);
      st.lean = roam.dir * -0.28 * arc;
      roam.s = damp(roam.s, ROAM_S, 3, dt);
      if (roam.quiet) st.turnT = SIDE_TURN;
      if (roam.t >= 1) {
        if (!busy && !roam.quiet) {
          m.setMood(Math.random() < 0.5 ? 'hello' : 'cheer');
          roam.perfEnd = m.time + 1.8;
        }
        roam.quiet = false;
        roam.nextAt = m.time + 7 + Math.random() * 5;
      }
    } else {
      const t = m.time;
      const home = SPOTS[roam.side];
      m.root.position.set(home.x + 0.06 * Math.sin(t * 0.7), home.y + 0.045 * Math.sin(t * 1.13), home.z + 0.04 * Math.sin(t * 0.51));
      st.turnT = (roam.side ? -SIDE_TURN : SIDE_TURN) + 0.25 * Math.sin(t * 0.4);
      st.lean = damp(st.lean, 0.05 * Math.sin(t * 0.9), 4, dt);
      roam.s = damp(roam.s, ROAM_S, 3, dt);
      if (roam.perfEnd > 0 && t > roam.perfEnd && !busy) {
        roam.perfEnd = -1;
        m.setMood('idle');
      }
      if (t > roam.nextAt && !busy && roam.perfEnd < 0 && st.idleAt < 0) {
        const r = Math.random();
        if (r < 0.4) flyTo(1 - roam.side);
        else if (r < 0.55) {
          roam.flipT = 0;
          m.setMood('cheer');
          roam.perfEnd = t + 1.6;
          roam.nextAt = t + 6 + Math.random() * 4;
        } else {
          const md = PERFORM[Math.floor(Math.random() * PERFORM.length)];
          m.setMood(md === 'point' && roam.side ? 'hello' : md);
          roam.perfEnd = t + 2.2 + Math.random();
          roam.nextAt = t + 6 + Math.random() * 5;
        }
      }
    }
    if (roam.flipT != null && roam.flipT < 1) {
      roam.flipT = Math.min(1, roam.flipT + dt / 1.1);
      roam.flip = ease.inOutCubic(roam.flipT) * Math.PI * 2;
    } else roam.flip = 0;
    m.root.scale.setScalar(roam.s);
  }

  return {
    m,
    splat,
    reset(on) {
      st.on = on;
      resetRun();
      m.root.visible = on;
    },
    apply(t, on) {
      st.on = on;
      m.root.visible = on;
      if (!on) {
        sign.mesh.visible = false;
        return;
      }
      if (t < st.last - 1e-3) resetRun();
      const jump = t - st.last > 0.25;
      let lastMood = null;
      while (st.idx < CUES.length && CUES[st.idx][0] <= t) {
        const c = CUES[st.idx++];
        run(c);
        if (c[1]) lastMood = c;
      }
      if (jump && lastMood) m.mt = t - lastMood[0];
      st.last = t;
      const [s, turn] = place(t, m.root.position);
      m.root.scale.setScalar(s);
      st.turnT = turn;
      sign.mesh.visible = t >= STORY.sign[0] - 0.05 && t < STORY.logoIn;
      if (sign.mesh.visible) sign.draw(seg(t, ...STORY.sign), t > STORY.sign[1]);
      if (t >= STORY.splat && t < STORY.wipe[1]) {
        if (splat.t < 0) splat.play();
        splat.t = t - STORY.splat;
        splat.wipe = seg(t, ...STORY.wipe);
        splat.mesh.visible = true;
      } else if (splat.t >= 0) stopSplat();
    },
    finish(stoppedAt) {
      const skipped = !st.on || stoppedAt < 57.5;
      st.post = true;
      stopSplat();
      sign.mesh.visible = false;
      m.root.visible = true;
      show();
      m.hurt = st.on && stoppedAt >= ENGINE_OUT + 5.1;
      m.root.position.copy(SIDE);
      m.root.scale.setScalar(SIDE_S);
      st.turnT = SIDE_TURN;
      st.lean = 0;
      if (skipped) {
        m.setMood('hello');
        m.say(hintLine());
        st.hintAt = -1;
      } else {
        if (m.mood !== 'cheer') m.setMood('idle');
        st.hintAt = m.time + 3.5;
      }
      st.hideAt = m.time + (skipped ? 6 : 3.4);
      st.idleAt = skipped ? m.time + 2.2 : -1;
      st.chatAt = m.time + 25;
      roam.s = SIDE_S;
      roam.side = 0;
      roam.t = 1;
      roam.nextAt = m.time + (skipped ? 6.5 : 4);
      roam.from.copy(SIDE);
      roam.to.copy(SPOTS[0]);
      roam.dir = -1;
      roam.t = 0;
      roam.dur = 1.6;
      roam.quiet = true;
    },
    setPhoto(on) {
      st.photo = on;
    },
    cameo(on) {
      st.cameo = on ? { to: m.root.position.clone(), s: m.root.scale.x, turn: st.turnT, k: 3 } : null;
    },
    cameoTo(pos, { turn = 0, scale = S0, k = 3, snap = false, hard = false } = {}) {
      if (!st.cameo) return;
      st.cameo.to.copy(pos);
      Object.assign(st.cameo, { turn, s: scale, k, hard });
      if (snap) {
        m.root.position.copy(pos);
        st.turn = st.turnT = turn;
      }
    },
    say(mood, line) {
      show();
      if (mood) m.setMood(mood);
      if (line === '') m.hush();
      else if (line) m.say(line);
    },
    event(ev) {
      if (!st.post) return;
      st.chatAt = m.time + 30;
      if (!ev || !ev.ampy) {
        m.setMood('idle');
        m.hush();
        return;
      }
      m.setMood(ev.ampy.mood);
      m.say(ev.ampy.line);
      st.hideAt = m.time + 4.5;
      st.idleAt = m.time + 4.5;
    },
    update(dt, o) {
      st.xr = !!o.xr;
      if (st.post) st.yaw += angleDelta(st.yaw, o.camYaw) * (1 - Math.exp(-3 * dt));
      else st.yaw = 0;
      holder.rotation.y = st.yaw;
      st.turn = damp(st.turn, st.turnT, 7, dt);
      if (m.mood === 'plug' || m.mood === 'shock') {
        m.root.updateMatrixWorld(true);
        CABLE_FROM.forEach((p, i) => m.cableAnchors[i].copy(m.root.worldToLocal(world.localToWorld(tmp.copy(p)))));
      }
      camera.getWorldPosition(tmp);
      m.root.getWorldPosition(tmp2);
      m.bubble.width = clamp(tmp.distanceTo(tmp2) * 0.5, 0.5, 1.5);
      if (st.cameo) {
        const c = st.cameo;
        if (c.hard) m.root.position.copy(c.to);
        else m.root.position.lerp(c.to, 1 - Math.exp(-c.k * dt));
        m.root.scale.setScalar(damp(m.root.scale.x, c.s, 3, dt));
        st.turnT = c.turn;
        if (c.hard) st.turn = c.turn;
        st.lean = damp(st.lean, clamp((c.to.x - m.root.position.x) * -0.4, -0.3, 0.3), 4, dt);
      }
      m.update(dt, camera);
      splat.update(dt);
      if (st.post) {
        roamUpdate(dt, o);
        if (st.hintAt > 0 && m.time > st.hintAt) {
          st.hintAt = -1;
          if (!o.open) {
            m.setMood('point');
            m.say(hintLine());
            st.hideAt = m.time + 6;
            st.idleAt = m.time + 2.5;
          }
        }
        if (st.hideAt > 0 && m.time > st.hideAt) {
          m.hush();
          st.hideAt = -1;
        }
        if (st.idleAt > 0 && m.time > st.idleAt) {
          m.setMood('idle');
          st.idleAt = -1;
        }
        if (!o.open && o.idle > 22 && m.time > st.chatAt) {
          st.chatAt = m.time + 30;
          m.setMood('point');
          m.say(hintLine());
          st.hideAt = st.idleAt = m.time + 6;
        }
      }
    },
  };
}
