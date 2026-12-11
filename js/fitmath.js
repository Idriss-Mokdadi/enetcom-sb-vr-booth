import * as THREE from 'three';
import { S } from './logo.js';

export const PW = 4096;
export const PH = 2048;
export const FIT_AZ0 = THREE.MathUtils.degToRad(13.27);
export const FIT_EYE = new THREE.Vector3(0, 1.6, 0);
export const FIT_DZ = 9;
const TAU = Math.PI * 2;

export const DEFAULT_HOLE = [2081, 1160, 2081, 995, 2090, 987.5, 2165, 949, 2200, 946, 2215, 942.5, 2250, 924, 2290, 937.5, 2310, 962.5, 2322.5, 995, 2330, 1050, 2335, 1135, 2337.5, 1152.5, 2310, 1162.5, 2215, 1174, 2165, 1172.5];

export const GRID_MIN = 4;
export const GRID_MAX = 10;

export function rectGrid(x0, y0, x1, y1, cols = 4, rows = 4) {
  const g = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) g.push([x0 + ((x1 - x0) * i) / (cols - 1), y0 + ((y1 - y0) * j) / (rows - 1)]);
  return g;
}

export function defaultFit() {
  return { cols: 4, rows: 4, grid: rectGrid(2080, 948, 2335, 1170), hole: DEFAULT_HOLE.slice(), holeMode: 'real', pins: [] };
}

export function normalizeFit(f) {
  const d = defaultFit();
  if (!f || typeof f !== 'object') return d;
  const dim = (v) => (Number.isInteger(v) && v >= GRID_MIN && v <= GRID_MAX ? v : 4);
  const cols = dim(f.cols);
  const rows = dim(f.rows);
  const okGrid = Array.isArray(f.grid) && f.grid.length === cols * rows && f.grid.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  const okHole = Array.isArray(f.hole) && f.hole.length >= 6 && f.hole.length % 2 === 0 && f.hole.every(Number.isFinite);
  return {
    cols: okGrid ? cols : 4,
    rows: okGrid ? rows : 4,
    grid: okGrid ? f.grid.map((p) => [p[0], p[1]]) : d.grid,
    hole: okHole ? f.hole.slice() : d.hole,
    holeMode: f.holeMode === 'logo' ? 'logo' : 'real',
    pins: Array.isArray(f.pins) ? f.pins.filter((p) => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite)).map((p) => p.slice()) : [],
  };
}

export function pxDir(x, y, target = new THREE.Vector3()) {
  const az = (x / PW - 0.5) * TAU - FIT_AZ0;
  const el = (0.5 - y / PH) * Math.PI;
  return target.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

export function dirPx(d) {
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  const el = Math.asin(Math.max(-1, Math.min(1, d.y / l)));
  const az = Math.atan2(d.x, -d.z);
  let u = (az + FIT_AZ0) / TAU + 0.5;
  u -= Math.floor(u);
  return [u * PW, (0.5 - el / Math.PI) * PH];
}

export function pxToPlane(x, y) {
  const d = pxDir(x, y);
  return [FIT_EYE.x + (d.x * FIT_DZ) / -d.z, FIT_EYE.y + (d.y * FIT_DZ) / -d.z];
}

export function planeToPx(px, py) {
  return dirPx(new THREE.Vector3(px - FIT_EYE.x, py - FIT_EYE.y, -FIT_DZ));
}

export function crWeights(n, count) {
  const u = Math.max(0, Math.min(count - 1, n * (count - 1)));
  const c = Math.min(count - 2, Math.floor(u));
  const t = n * (count - 1) - c;
  const t2 = t * t;
  const t3 = t2 * t;
  const w = [(-t + 2 * t2 - t3) / 2, (2 - 5 * t2 + 3 * t3) / 2, (t + 4 * t2 - 3 * t3) / 2, (-t2 + t3) / 2];
  if (c === 0) {
    w[1] += 2 * w[0];
    w[2] -= w[0];
    w[0] = 0;
  }
  if (c + 2 > count - 1) {
    w[2] += 2 * w[3];
    w[1] -= w[3];
    w[3] = 0;
  }
  return { c, w };
}

export function gridEval(grid, nx, ny, cols = 4, rows = 4) {
  const A = crWeights(nx, cols);
  const B = crWeights(ny, rows);
  let x = 0;
  let y = 0;
  for (let j = 0; j < 4; j++) {
    if (!B.w[j]) continue;
    const r = B.c - 1 + j;
    for (let i = 0; i < 4; i++) {
      const w = A.w[i] * B.w[j];
      if (!w) continue;
      const p = grid[r * cols + A.c - 1 + i];
      x += p[0] * w;
      y += p[1] * w;
    }
  }
  return [x, y];
}

export function buildingBox(logo) {
  const r = logo.root;
  const keep = [r.position.clone(), r.scale.clone(), r.rotation.clone(), logo.spin.rotation.clone(), logo.spin.scale.clone()];
  const hs = logo.building.map((h) => h.scale.clone());
  r.position.set(0, 0, 0);
  r.scale.setScalar(1);
  r.rotation.set(0, 0, 0);
  logo.spin.rotation.set(0, 0, 0);
  logo.spin.scale.set(1, 1, 1);
  for (const h of logo.building) h.scale.set(1, 1, 1);
  r.updateMatrixWorld(true);
  const inv = r.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  for (const h of logo.building) box.expandByObject(h);
  box.applyMatrix4(inv);
  r.position.copy(keep[0]);
  r.scale.copy(keep[1]);
  r.rotation.copy(keep[2]);
  logo.spin.rotation.copy(keep[3]);
  logo.spin.scale.copy(keep[4]);
  logo.building.forEach((h, i) => h.scale.copy(hs[i]));
  r.updateMatrixWorld(true);
  return box;
}

export function buildingLoops(logo, box, seg = 14) {
  const bw = box.max.x - box.min.x;
  const bh = box.max.y - box.min.y;
  const out = [];
  for (const h of logo.building) {
    const d = h.userData;
    for (const sh of d.shapes) {
      for (const loop of [sh.getPoints(seg), ...sh.holes.map((hl) => hl.getPoints(seg))]) {
        out.push(
          loop.map((p) => {
            const lx = d.flat.x + (p.x - d.px) * S;
            const ly = d.flat.y - (p.y - d.py) * S;
            return [(lx - box.min.x) / bw, (box.max.y - ly) / bh];
          })
        );
      }
    }
  }
  return out;
}

export function warpedLoopsPx(warp, loops) {
  return loops.map((loop) => loop.map(([nx, ny]) => planeToPx(...warp(nx, ny))));
}

export function buildingRest(logo) {
  const r = logo.root;
  const keep = [r.position.clone(), r.scale.clone(), r.rotation.clone(), logo.spin.rotation.clone(), logo.spin.scale.clone()];
  const hs = logo.building.map((h) => h.scale.clone());
  r.position.set(0, 0, 0);
  r.scale.setScalar(1);
  r.rotation.set(0, 0, 0);
  logo.spin.rotation.set(0, 0, 0);
  logo.spin.scale.set(1, 1, 1);
  for (const h of logo.building) h.scale.set(1, 1, 1);
  r.updateMatrixWorld(true);
  const inv = r.matrixWorld.clone().invert();
  const mats = logo.building.map((h) => inv.clone().multiply(h.userData.mesh.matrixWorld));
  r.position.copy(keep[0]);
  r.scale.copy(keep[1]);
  r.rotation.copy(keep[2]);
  logo.spin.rotation.copy(keep[3]);
  logo.spin.scale.copy(keep[4]);
  logo.building.forEach((h, i) => h.scale.copy(hs[i]));
  r.updateMatrixWorld(true);
  return mats;
}

export function boxAspect(box) {
  return (box.max.x - box.min.x) / (box.max.y - box.min.y);
}

export function edgeHandles(loops, asp, step = 0.11) {
  const pts = [];
  const edges = [];
  const find = (p) => {
    for (let i = 0; i < pts.length; i++) if (Math.hypot((pts[i][0] - p[0]) * asp, pts[i][1] - p[1]) < 3e-4) return i;
    pts.push([p[0], p[1]]);
    return pts.length - 1;
  };
  const dist = (a, b) => Math.hypot((b[0] - a[0]) * asp, b[1] - a[1]);
  for (const loop of loops) {
    const L = [];
    for (const p of loop) if (!L.length || dist(L[L.length - 1], p) > 1e-5) L.push(p);
    if (L.length > 2 && dist(L[0], L[L.length - 1]) < 1e-5) L.pop();
    const n = L.length;
    if (n < 3) continue;
    const keep = [];
    for (let i = 0; i < n; i++) {
      const a = L[(i - 1 + n) % n];
      const b = L[i];
      const c = L[(i + 1) % n];
      const a1 = Math.atan2(b[1] - a[1], (b[0] - a[0]) * asp);
      const a2 = Math.atan2(c[1] - b[1], (c[0] - b[0]) * asp);
      let d = Math.abs(a2 - a1);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > 0.38) keep.push(i);
    }
    if (!keep.length) keep.push(0);
    const ids = [];
    for (let k = 0; k < keep.length; k++) {
      const i0 = keep[k];
      const i1 = keep[(k + 1) % keep.length] + (k + 1 === keep.length ? n : 0);
      ids.push(find(L[i0]));
      const seg = [];
      let len = 0;
      for (let i = i0; i < i1; i++) {
        const l = dist(L[i % n], L[(i + 1) % n]);
        seg.push([i, l]);
        len += l;
      }
      const m = Math.floor(len / step);
      for (let s = 1; s <= m; s++) {
        let want = (len * s) / (m + 1);
        for (const [i, l] of seg) {
          if (want <= l) {
            const a = L[i % n];
            const b = L[(i + 1) % n];
            const t = l ? want / l : 0;
            ids.push(find([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
            break;
          }
          want -= l;
        }
      }
    }
    for (let k = 0; k < ids.length; k++) {
      const a = ids[k];
      const b = ids[(k + 1) % ids.length];
      if (a !== b) edges.push([a, b]);
    }
  }
  return { pts, edges };
}

function tpsU(r2) {
  return r2 > 1e-12 ? 0.5 * r2 * Math.log(r2) : 0;
}

function solve(A, B) {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [B[c], B[p]] = [B[p], B[c]];
    const d = A[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      B[r][0] -= f * B[c][0];
      B[r][1] -= f * B[c][1];
    }
  }
  const X = Array.from({ length: n }, () => [0, 0]);
  for (let r = n - 1; r >= 0; r--) {
    for (const j of [0, 1]) {
      let s = B[r][j];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * X[k][j];
      X[r][j] = s / (A[r][r] || 1e-12);
    }
  }
  return X;
}

export function pinIndex(handles, pins, asp) {
  const out = new Map();
  for (const pin of pins || []) {
    let best = -1;
    let bd = 2e-3;
    handles.pts.forEach((p, i) => {
      const d = Math.hypot((p[0] - pin[0]) * asp, p[1] - pin[1]);
      if (d < bd) (bd = d), (best = i);
    });
    if (best >= 0) out.set(best, [pin[2], pin[3]]);
  }
  return out;
}

export function makeWarper(fit, handles, asp) {
  const gp = fit.grid.map(([x, y]) => pxToPlane(x, y));
  const base = (nx, ny) => gridEval(gp, nx, ny, fit.cols, fit.rows);
  const pins = handles ? pinIndex(handles, fit.pins, asp) : new Map();
  if (!pins.size) return base;
  const P = handles.pts;
  const N = P.length;
  const q = P.map(([x, y]) => [x * asp, y]);
  const A = Array.from({ length: N + 3 }, () => new Float64Array(N + 3));
  const B = Array.from({ length: N + 3 }, () => [0, 0]);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) A[i][j] = tpsU((q[i][0] - q[j][0]) ** 2 + (q[i][1] - q[j][1]) ** 2);
    A[i][i] += 1e-7;
    A[i][N] = A[N][i] = 1;
    A[i][N + 1] = A[N + 1][i] = q[i][0];
    A[i][N + 2] = A[N + 2][i] = q[i][1];
    const t = pins.get(i);
    if (t) {
      const [X, Y] = pxToPlane(t[0], t[1]);
      const [bx, by] = base(P[i][0], P[i][1]);
      B[i] = [X - bx, Y - by];
    }
  }
  const W = solve(A.map((r) => Array.from(r)), B);
  return (nx, ny) => {
    const [bx, by] = base(nx, ny);
    const x = nx * asp;
    let sx = W[N][0] + W[N + 1][0] * x + W[N + 2][0] * ny;
    let sy = W[N][1] + W[N + 1][1] * x + W[N + 2][1] * ny;
    for (let i = 0; i < N; i++) {
      const u = tpsU((x - q[i][0]) ** 2 + (ny - q[i][1]) ** 2);
      sx += W[i][0] * u;
      sy += W[i][1] * u;
    }
    return [bx + sx, by + sy];
  };
}
