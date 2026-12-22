// Сборка атлета из модели Écorché:
//   node scripts/athlete/build.mjs путь/к/ecorche.glb
// Мышцы ставятся в исходную позу приложения, чуть «накачиваются» и срастаются в одну цельную поверхность.
// Каждый треугольник помнит свою мышцу, каждая точка — за какими суставами она идёт. Итог: src/three/athlete.bin.
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { MeshoptSimplifier } from 'meshoptimizer'; // приходит вместе с @types/three
import { Vector3 } from 'three';
import { createServer } from 'vite';
import { readParts } from './glb.mjs';
import { bigPieces, cut, neighbours, normals, smoothTris, surface } from './mesh.mjs';
import { BONES_LOOK, fleshy, lowBack, relief, RULES, SKIP } from './muscles.mjs';
import { fingerJoints, makeWarp, NP, P, params, sm } from './skinning.mjs';
import { closest } from './tri.mjs';

const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? Number(a.split('=')[1]) : d;
};
const H = arg('h', 0.17); // шаг сетки, единицы тела (1 ед. = 1,8 см)
const TARGET = arg('tris', 56000); // треугольников на половину тела
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, ...a);

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { BIND } = await vite.ssrLoadModule('/src/three/skin.ts');
const { BONE } = await vite.ssrLoadModule('/src/logic/rig.ts');
const { COL, GROUPS } = await vite.ssrLoadModule('/src/three/parts.ts');
await vite.close();
const COLS = Object.keys(COL);

// ---------- Что берём ----------
const src = process.argv[2];
const all = readParts(src).filter((p) => !/\bright\b/i.test(p.name));
const fingers = fingerJoints(all);
const warp = makeWarp(BIND, BONE, fingers);
const NQ = NP - 3 + 15; // суставы тела + по три на каждый палец
const FQ = NP - 3;
const v3 = (a) => new Vector3(a[0], a[1], a[2]);

const parts = [];
for (const p of all) {
  if (SKIP.test(p.name)) continue;
  const name = p.name.replace(/\bleft /gi, '');
  const r = RULES.find(([re]) => re.test(name));
  const b = r ? null : BONES_LOOK.find(([re]) => re.test(name));
  parts.push({ ...p, short: name, col: r ? r[1] : b[1], group: r ? r[2] : null, pump: r ? r[3] : b[2], fibre: r ? r[4] : '', bone: !r });
}
log('деталей', parts.length);

/** Волокна: число поперёк волокон, по нему рисуются тонкие линии вдоль мышцы. */
function fibres(p) {
  const n = p.pos.length / 3;
  const out = new Float64Array(n);
  if (!p.fibre) return out;
  const K = 57;
  const nr = normals(p.pos, p.idx);
  const c = [0, 0, 0];
  const N = [0, 0, 0];
  let w = 0;
  for (let i = 0; i < n; i++) {
    const b = p.belly[i] + 0.02;
    w += b;
    for (let k = 0; k < 3; k++) c[k] += p.pos[i * 3 + k] * b;
  }
  for (let k = 0; k < 3; k++) c[k] /= w;
  // Наружу: от оси туловища, руки или ноги.
  const leg = c[1] < 0.88;
  const arm = c[0] > 0.17;
  const axis = leg ? [0.08, 0] : arm ? [0.21 + (1.118 - c[1]) * 0.17, 0] : [0, 0];
  for (let i = 0; i < n; i++) {
    const o = [p.pos[i * 3] - axis[0], 0, p.pos[i * 3 + 2] - axis[1]];
    if (nr[i * 3] * o[0] + nr[i * 3 + 2] * o[2] > 0) for (let k = 0; k < 3; k++) N[k] += nr[i * 3 + k];
  }
  const nn = v3(N).normalize();
  const [kind, what] = p.fibre.split(':');
  const C = v3(c);
  const q = new Vector3();
  if (kind === 'fan') {
    const at = { pec: [0.19, 1.325, 0.02], trap: [0.15, 1.405, -0.06], lat: [0.17, 1.335, -0.02], gmed: [0.15, 0.9, -0.005], temp: [0.052, 1.565, 0.045] }[what];
    const A = v3(at);
    const e1 = C.clone().sub(A).addScaledVector(nn, -C.clone().sub(A).dot(nn)).normalize();
    const e2 = nn.clone().cross(e1);
    const R = C.distanceTo(A);
    for (let i = 0; i < n; i++) {
      q.set(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]).sub(A);
      out[i] = Math.atan2(q.dot(e2), q.dot(e1)) * R * K;
    }
  } else if (what === 'eo') {
    for (let i = 0; i < n; i++) out[i] = Math.atan2(p.pos[i * 3], p.pos[i * 3 + 2]) * 0.14 * K * 0.8 + p.pos[i * 3 + 1] * K * 0.6;
  } else {
    let a;
    if (what === 'glute') a = new Vector3(0.75, -0.66, 0);
    else {
      // Главная ось мышцы: степенной метод.
      const M = Array(9).fill(0);
      for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) M[r * 3 + s] += (p.pos[i * 3 + r] - c[r]) * (p.pos[i * 3 + s] - c[s]);
      a = new Vector3(0.1, 1, 0.1);
      for (let k = 0; k < 40; k++) a.set(M[0] * a.x + M[1] * a.y + M[2] * a.z, M[3] * a.x + M[4] * a.y + M[5] * a.z, M[6] * a.x + M[7] * a.y + M[8] * a.z).normalize();
    }
    const s = a.clone().cross(nn).normalize();
    for (let i = 0; i < n; i++) out[i] = (p.pos[i * 3] * s.x + p.pos[i * 3 + 1] * s.y + p.pos[i * 3 + 2] * s.z) * K;
  }
  return out;
}

// ---------- Треугольники в исходной позе ----------
const REACH = 0.6; // самое большое «зарастание» щелей
const M0 = REACH + 6 * H;
const T = { tri: [], off: [], part: [], at: [] }; // at: на каждую точку belly, волокна, суставы
const NA = 3 + NQ;
const s = new Float64Array(NP);
const tmp = new Vector3();
parts.forEach((p, pi) => {
  const n = p.pos.length / 3;
  const pos = new Float64Array(n * 3);
  const A = new Float64Array(n * NA);
  const fib = fibres(p);
  for (let i = 0; i < n; i++) {
    tmp.set(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]);
    // Детали по середине тела симметричны: правую половину считаем как левую.
    const flip = tmp.x < 0;
    if (flip) tmp.x = -tmp.x;
    const f = params(p.name, tmp, s, fingers);
    const w = warp(tmp, s);
    pos.set([flip ? -w.x : w.x, w.y, w.z], i * 3);
    A[i * NA] = p.bone ? 0 : fleshy(p.short, tmp, p.belly[i]);
    A[i * NA + NA - 1] = relief(p.short, tmp);
    A[i * NA + 1] = fib[i];
    for (let k = 0; k < FQ; k++) A[i * NA + 2 + k] = s[k];
    if (f >= 0) for (let k = 0; k < 3; k++) A[i * NA + 2 + FQ + f * 3 + k] = s[P.f1 + k];
  }
  const nr = normals(pos, p.idx);
  // У наружной косой берём только мясистую часть: белая плёнка закрывает пресс.
  let idx = p.idx;
  if (/external oblique/.test(p.name)) {
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (p.belly[idx[t]] + p.belly[idx[t + 1]] + p.belly[idx[t + 2]] > 1.6) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    idx = Uint32Array.from(keep);
  }
  const pump = (a) => a[NA - 1] + p.pump * (p.bone ? 1 : 0.12 + 0.88 * sm(0.3, 0.9, a[0]));
  const push = (q, a, m) => {
    for (let k = 0; k < 3; k++) T.tri.push(m ? -q[k][0] : q[k][0], q[k][1], q[k][2]);
    for (let k = 0; k < 3; k++) {
      T.off.push(pump(a[k]));
      T.at.push(a[k]);
    }
    T.part.push(pi);
  };
  smoothTris(pos, nr, (i) => A.subarray(i * NA, i * NA + NA), idx, 0.55, (q, a) => {
    const lo = Math.min(q[0][0], q[1][0], q[2][0]);
    if (lo > -M0) push(q, a, false);
    if (lo < M0 && p.side === 'left') push(q, a, true);
  });
});
/** Заполнители: дно таза и гортань, которых в модели нет. Отрезки с толщиной, в метрах модели. */
const CORE = [
  [[0, 0.9, 0.0], [0.03, 0.9, 0.0], 0.05],
  [[0, 0.872, 0.022], [0.012, 0.872, 0.022], 0.034],
  [[0, 0.862, -0.028], [0.012, 0.862, -0.028], 0.03],
  [[0, 1.44, 0.02], [0, 1.52, 0.045], 0.024],
  [[0, 1.2, 0.0], [0, 1.4, 0.0], 0.06],
  [[0, 1.0, 0.0], [0, 1.2, 0.0], 0.06],
];
for (const [a, b, r] of CORE) {
  const q = [a, b, b].map((x) => {
    params('core', v3(x), s, null);
    return [warp(v3(x), s).toArray(), Float64Array.from({ length: NA }, (_, k) => (k >= 2 && k < 2 + FQ ? s[k - 2] : 0))];
  });
  for (const m of [1, -1]) {
    for (const [w] of q) T.tri.push(w[0] * m, w[1], w[2]);
    for (const [, at] of q) {
      T.off.push(r * 55);
      T.at.push(at);
    }
    T.part.push(-1);
  }
}
const shared = (a, C = Float32Array) => {
  const o = new C(new SharedArrayBuffer(a.length * C.BYTES_PER_ELEMENT));
  o.set(a);
  return o;
};
const tri = shared(T.tri, Float64Array);
const off = shared(T.off);
log('треугольников', off.length / 3);

// ---------- Поле расстояний ----------
const lo = [1e9, 1e9, 1e9];
const hi = [-1e9, -1e9, -1e9];
for (let i = 0; i < tri.length; i++) {
  lo[i % 3] = Math.min(lo[i % 3], tri[i]);
  hi[i % 3] = Math.max(hi[i % 3], tri[i]);
}
const PAD = REACH + 5 * H + 0.5;
const R = Math.ceil(REACH / H) + 1;
const i0 = R + 4;
const g = { h: H, r: REACH, x0: -i0 * H, y0: lo[1] - PAD, z0: lo[2] - PAD };
g.nx = Math.ceil((hi[0] + PAD - g.x0) / H);
g.ny = Math.ceil((hi[1] + PAD - g.y0) / H);
g.nz = Math.ceil((hi[2] + PAD - g.z0) / H);
const NN = g.nx * g.ny * g.nz;
const at = (i, j, k) => i + g.nx * (k + g.nz * j);
const phi = new Float32Array(new SharedArrayBuffer(NN * 4)).fill(1e9);
const dist = new Float32Array(new SharedArrayBuffer(NN * 4)).fill(1);
const out = new Uint8Array(new SharedArrayBuffer(NN));
const rad = new Float32Array(new SharedArrayBuffer(NN * 4));
log('сетка', g.nx, g.ny, g.nz, `${(NN / 1e6).toFixed(1)}M`, 'рост', (hi[1] - lo[1]).toFixed(1));

/** Насколько зарастают щели: на корпусе сильнее, на лице и пальцах чуть-чуть. */
const df = BIND.df;
const wr = BIND.wr;
params('Left sclera', v3([0.032, 1.6, 0.06]), s, fingers);
const scl = all.find((p) => /Left sclera/.test(p.name));
let eyeY = 0;
for (let i = 0; i < scl.pos.length; i += 3) eyeY += scl.pos[i + 1];
const EYE_Y = warp(v3([0.032, eyeY / (scl.pos.length / 3), 0.06]), s).y;
log('глаза на высоте', EYE_Y.toFixed(2));
const headY = BIND.neck.y;
for (let j = 0; j < g.ny; j++) {
  const y = g.y0 + j * H;
  for (let k = 0; k < g.nz; k++) {
    const z = g.z0 + k * H;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * H;
      let r = 0.5;
      const t = (x - wr.x) * df.x + (y - wr.y) * df.y + (z - wr.z) * df.z;
      if (x > 14) r = t < -2 ? 0.42 : t < 1 ? 0.5 : t < 5.2 ? 0.58 : Math.max(0.1, 0.58 - (t - 5.2) * 0.35);
      if (y > headY + 1.5) {
        // Глаза: щель между веками остаётся. Рот и щёки зарастают.
        const eye = Math.hypot(x - 1.8, y - EYE_Y) < 1.15 && z > 2;
        r = eye ? 0.08 : 0.3;
      } else if (y < 0.6 && y > -10 && x < 2.6 && z < -1) r = 0.2; // между ягодицами
      if (y < -46) r = z > 5.6 ? 0.12 : 0.45;
      rad[at(i, j, k)] = Math.min(r, REACH);
    }
  }
}

const W = availableParallelism();
const pool = Array.from({ length: W }, () => new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { g, phi, out, dist, tri, off, rad } }));
function run(job, slab) {
  let next = 0;
  return Promise.all(
    pool.map(
      (w) =>
        new Promise((ok, no) => {
          const go = () => {
            if (next >= g.ny) return ok();
            const j0 = next;
            next += slab;
            w.postMessage({ job, j0, j1: Math.min(g.ny, j0 + slab) });
          };
          w.removeAllListeners('message');
          w.removeAllListeners('error');
          w.on('error', no);
          w.on('message', go);
          go();
        }),
    ),
  );
}
await run('splat', 8);
log('расстояния готовы');
// Заливка снаружи: всё, куда проходит шар радиуса rad.
{
  const stack = new Int32Array(NN);
  let sp = 0;
  const free = (p) => !out[p] && phi[p] >= rad[p];
  const push = (p) => {
    out[p] = phi[p] - rad[p] < 1.5 * H ? 1 : 2;
    stack[sp++] = p;
  };
  const p0 = at(g.nx - 1, g.ny - 1, g.nz - 1);
  push(p0);
  while (sp) {
    const p = stack[--sp];
    const i = p % g.nx;
    const q = (p - i) / g.nx;
    const k = q % g.nz;
    const j = (q - k) / g.nz;
    if (i > 0 && free(p - 1)) push(p - 1);
    if (i < g.nx - 1 && free(p + 1)) push(p + 1);
    if (k > 0 && free(p - g.nx)) push(p - g.nx);
    if (k < g.nz - 1 && free(p + g.nx)) push(p + g.nx);
    if (j > 0 && free(p - g.nx * g.nz)) push(p - g.nx * g.nz);
    if (j < g.ny - 1 && free(p + g.nx * g.nz)) push(p + g.nx * g.nz);
  }
}
for (let p = 0; p < NN; p++) if (out[p]) dist[p] = -phi[p];
await run('close', 4);
for (const w of pool) w.terminate();
log('щели зарощены');
// Лёгкое сглаживание поля.
const CL = 2.5;
for (let p = 0; p < NN; p++) dist[p] = Math.min(CL, Math.max(-CL, dist[p]));
const soft = Float32Array.from(dist);
for (let pass = 0; pass < arg('blur', 1); pass++)
  for (const st of [1, g.nx, g.nx * g.nz]) {
    const c = Float32Array.from(soft);
    for (let p = st; p < NN - st; p++) soft[p] = c[p] * 0.5 + (c[p - st] + c[p + st]) * 0.25;
  }

const S0 = surface(soft, g, i0);
const kept = bigPieces(S0.idx, S0.pos.length / 3, 1);
log('поверхность', kept.idx.length / 3, 'куски', kept.sizes.join(' '));
// Выбросить лишние точки.
const re = new Int32Array(S0.pos.length / 3).fill(-1);
const V = [];
const F = Uint32Array.from(kept.idx, (v) => {
  if (re[v] < 0) {
    re[v] = V.length / 3;
    V.push(S0.pos[v * 3], S0.pos[v * 3 + 1], S0.pos[v * 3 + 2]);
  }
  return re[v];
});
const nv = V.length / 3;

// ---------- Чья это мышца ----------
const cell = 1;
const hash = new Map();
const hk = (i, j, k) => (i + 100) * 1e6 + (j + 100) * 1e3 + (k + 100);
for (let t = 0; t < off.length / 3; t++) {
  const a = t * 9;
  const r = (c, f) => Math.floor(f(tri[a + c], tri[a + c + 3], tri[a + c + 6]) / cell);
  if (T.part[t] < 0) continue;
  for (let i = r(0, Math.min); i <= r(0, Math.max); i++) for (let j = r(1, Math.min); j <= r(1, Math.max); j++) for (let k = r(2, Math.min); k <= r(2, Math.max); k++) {
    const key = hk(i, j, k);
    const l = hash.get(key);
    if (l) l.push(t);
    else hash.set(key, [t]);
  }
}
/** Шар вокруг каждого треугольника: далёкие отбрасываем сразу. */
const ball = new Float32Array((off.length / 3) * 4);
for (let t = 0; t < off.length / 3; t++) {
  const c = [0, 1, 2].map((k) => (tri[t * 9 + k] + tri[t * 9 + k + 3] + tri[t * 9 + k + 6]) / 3);
  let r = 0;
  for (let q = 0; q < 3; q++) r = Math.max(r, Math.hypot(tri[t * 9 + q * 3] - c[0], tri[t * 9 + q * 3 + 1] - c[1], tri[t * 9 + q * 3 + 2] - c[2]));
  ball.set([...c, r + Math.max(off[t * 3], off[t * 3 + 1], off[t * 3 + 2])], t * 4);
}
/** Ближайшие детали: [деталь, расстояние с учётом накачки, треугольник, веса]. only — только эта деталь. */
function near(x, y, z, only = -1, reach = 1) {
  const best = new Map();
  let top = 1e9;
  const c = [x, y, z].map((q) => Math.floor(q / cell));
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
    for (const t of hash.get(hk(c[0] + i, c[1] + j, c[2] + k)) ?? []) {
      const p = T.part[t];
      if (only >= 0 && p !== only) continue;
      const bx = x - ball[t * 4];
      const by = y - ball[t * 4 + 1];
      const bz = z - ball[t * 4 + 2];
      const br = top + 0.35 + ball[t * 4 + 3];
      if (br < 0 || bx * bx + by * by + bz * bz > br * br) continue;
      const q = closest(tri, t * 9, x, y, z);
      const d = Math.sqrt(q[0]) - (off[t * 3] * q[1] + off[t * 3 + 1] * q[2] + off[t * 3 + 2] * q[3]);
      if (d < top) top = d;
      const b = best.get(p);
      if (!b || d < b[0]) best.set(p, [d, t, q[1], q[2], q[3]]);
    }
  }
  return best;
}
const N0 = neighbours(F, nv);
if (process.argv.includes('--probe')) for (const p of [[0, 30, 4], [0.6, 31, 4], [0, 33, 4], [0.6, 28.5, 4], [1.5, 28, 5]]) {
  // Первая точка поверхности на луче спереди и ближайшие к ней детали.
  let z = 9;
  while (z > -3 && soft[at(Math.round((p[0] - g.x0) / H), Math.round((p[1] - g.y0) / H), Math.round((z - g.z0) / H))] < 0) z -= H;
  console.log(p, 'z', z.toFixed(2), [...near(p[0], p[1], z, -1, 2)].sort((a, b) => a[1][0] - b[1][0]).slice(0, 5).map(([q, r]) => `${parts[q].short} ${r[0].toFixed(2)}`).join(' | '));
}
const EYE = parts.findIndex((p) => /sclera/.test(p.short));
const CORNEA = parts.findIndex((p) => /cornea/.test(p.short));
const eyeC = [0, 0, 0];
{
  let n = 0;
  for (let t = 0; t < T.part.length; t++) if (T.part[t] === EYE && tri[t * 9] > 0) for (let k = 0; k < 9; k++) {
    eyeC[k % 3] += tri[t * 9 + k];
    if (k % 3 === 0) n++;
  }
  for (let k = 0; k < 3; k++) eyeC[k] /= n;
}
/** Склеиваем одинаково раскрашенные детали одной мышцы: внутри неё борозда не нужна. */
const look = [];
const lookOf = parts.map((p) => {
  const key = p.bone ? 'bone' : /serratus/.test(p.short) ? p.short : p.short;
  let i = look.findIndex((l) => l.key === key);
  if (i < 0) {
    i = look.length;
    look.push({ key, col: p.col, group: p.group, bone: p.bone });
  }
  return i;
});
const L = (key, col) => look.push({ key, col, group: null, bone: true, eye: true }) - 1;
const EYEL = lookOf[EYE];
look[EYEL].eye = true;
const IRIS = L('iris', 'iris');
const PUPIL = L('pupil', 'pupil');

let score = [];
const rep = new Array(nv); // ближайшая деталь каждого вида
for (let v = 0; v < nv; v++) {
  const [x, y, z] = [V[v * 3], V[v * 3 + 1], V[v * 3 + 2]];
  let b = near(x, y, z);
  if (!b.size) b = near(x, y, z, -1, 3);
  const m = new Map();
  let dm = 1e9;
  for (const [, q] of b) dm = Math.min(dm, q[0]);
  for (const [p, q] of b) {
    let l = lookOf[p];
    if (p === EYE || p === CORNEA) {
      const d = [x - eyeC[0], y - eyeC[1], z - eyeC[2]];
      const a = Math.hypot(d[0], d[1]);
      l = d[2] > 0 ? (a < 0.2 ? PUPIL : a < 0.42 ? IRIS : EYEL) : EYEL;
    }
    const w = Math.exp(-(q[0] - dm) / 0.05);
    if (w > 1e-3) m.set(l, Math.max(m.get(l) ?? 0, w));
  }
  if (!m.size) m.set(lookOf[0], 1);
  let sum = 0;
  for (const w of m.values()) sum += w;
  for (const [k, w] of m) m.set(k, w / sum);
  score.push(m);
}
log('мышцы найдены');
/** Границы мышц сглаживаются, крошечные островки исчезают. */
const eyeish = (m) => m.has(IRIS) || m.has(PUPIL) || m.has(EYEL);
for (let it = 0; it < 16; it++) {
  score = score.map((m, v) => {
    if (eyeish(m) || (it > 5 && (V[v * 3 + 1] > headY + 1.5 || V[v * 3 + 1] < -46))) return m;
    const r = new Map();
    for (const [k, w] of m) r.set(k, w * 0.5);
    const nb = N0[v];
    for (const q of nb) for (const [k, w] of score[q]) r.set(k, (r.get(k) ?? 0) + (0.5 * w) / nb.length);
    for (const [k, w] of r) if (w < 0.004) r.delete(k);
    return r;
  });
}
const top = (m) => {
  let b = -1;
  let w = -1;
  for (const [k, x] of m) if (x > w) [b, w] = [k, x];
  return b;
};
for (let round = 0; round < 6; round++) {
  const lab = score.map(top);
  const seen = new Uint8Array(nv);
  let fixed = 0;
  for (let v = 0; v < nv; v++) {
    if (seen[v]) continue;
    const isl = [v];
    seen[v] = 1;
    const rim = new Map();
    for (let q = 0; q < isl.length; q++) for (const u of N0[isl[q]]) {
      if (lab[u] === lab[v]) {
        if (!seen[u]) {
          seen[u] = 1;
          isl.push(u);
        }
      } else rim.set(lab[u], (rim.get(lab[u]) ?? 0) + 1);
    }
    const fine = V[v * 3 + 1] > 25.5 || V[v * 3 + 1] < -44 || V[v * 3] > 26;
    const min = look[lab[v]].eye ? 0 : fine ? 45 : look[lab[v]].bone ? 260 : 130;
    if (isl.length * H * H > (min * 0.17 * 0.17) || !rim.size) continue;
    const to = top(rim);
    for (const u of isl) {
      score[u].delete(lab[v]);
      score[u].set(to, Math.max(score[u].get(to) ?? 0, 0.6));
    }
    fixed++;
  }
  log('островков убрано', fixed);
  if (!fixed) break;
}

{
  const lab = score.map(top);
  const cnt = new Map();
  for (const l of lab) cnt.set(l, (cnt.get(l) ?? 0) + 1);
  if (process.argv.includes('--areas')) for (const [i, l] of look.entries()) console.log(' ', l.key, cnt.get(i) ?? 0);
}
const K = cut(V, F, score);
const kn = K.at.length;
log('после разреза', K.idx.length / 3, 'точек', kn);

// ---------- Данные точек ----------
const tl = (x, y, z, f) => {
  const a = (x - g.x0) / H;
  const b = (y - g.y0) / H;
  const c = (z - g.z0) / H;
  const i = Math.min(g.nx - 2, Math.max(0, Math.floor(a)));
  const j = Math.min(g.ny - 2, Math.max(0, Math.floor(b)));
  const k = Math.min(g.nz - 2, Math.max(0, Math.floor(c)));
  const u = a - i;
  const v = b - j;
  const w = c - k;
  let r = 0;
  for (let q = 0; q < 8; q++) r += f[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))] * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? w : 1 - w);
  return r;
};
const np = K.P.length / 3;
const nrmP = new Float64Array(np * 3);
const aoP = new Float64Array(np);
for (let p = 0; p < np; p++) {
  const [x, y, z] = [K.P[p * 3], K.P[p * 3 + 1], K.P[p * 3 + 2]];
  const e = H * 0.9;
  const n = v3([tl(x - e, y, z, soft) - tl(x + e, y, z, soft), tl(x, y - e, z, soft) - tl(x, y + e, z, soft), tl(x, y, z - e, soft) - tl(x, y, z + e, soft)]);
  if (Math.abs(x) < 1e-6) n.x = 0;
  n.normalize();
  nrmP.set([n.x, n.y, n.z], p * 3);
  let ao = 0;
  let ws = 0;
  for (const [d, w] of [[0.35, 1], [0.7, 0.8], [1.3, 0.6], [2.1, 0.4]]) {
    const q = -tl(x + n.x * d, y + n.y * d, z + n.z * d, dist);
    ao += w * Math.min(1, Math.max(0, q / d));
    ws += w;
  }
  aoP[p] = ao / ws;
}
const Q = new Float64Array(np * NQ); // суставы
const belly = new Float64Array(kn);
const fib = new Float64Array(kn);
const done = new Uint8Array(np);
const partsOf = look.map((_, l) => parts.map((_, p) => p).filter((p) => lookOf[p] === l));
for (let v = 0; v < kn; v++) {
  const p = K.at[v];
  const [x, y, z] = [K.P[p * 3], K.P[p * 3 + 1], K.P[p * 3 + 2]];
  const mine = partsOf[K.lab[v]] ?? [];
  let best = null;
  for (const reach of [1, 2, 4]) {
    const b = near(x, y, z, mine.length === 1 ? mine[0] : -1, reach);
    for (const [q, r] of b) if ((!mine.length || mine.includes(q)) && (!best || r[0] < best[0])) best = r;
    if (best) break;
  }
  if (!best) continue;
  const [, t, ...w] = best;
  const A = [0, 1, 2].map((k) => T.at[t * 3 + k]);
  const get = (c) => A[0][c] * w[0] + A[1][c] * w[1] + A[2][c] * w[2];
  belly[v] = get(0);
  fib[v] = get(1);
  if (!done[p]) {
    done[p] = 1;
    for (let c = 0; c < NQ; c++) Q[p * NQ + c] = get(2 + c);
  }
}
{
  // Граница мяса и сухожилия — плавная линия, а не зубцы.
  const nk = neighbours(K.idx, kn);
  for (let it = 0; it < 16; it++) {
    const b = Float64Array.from(belly);
    for (let v = 0; v < kn; v++) {
      let m = 0;
      for (const q of nk[v]) m += b[q];
      belly[v] = b[v] * 0.4 + (m / (nk[v].length || 1)) * 0.6;
    }
  }
  for (let v = 0; v < kn; v++) if (look[K.lab[v]].eye) {
    belly[v] = 1;
    aoP[K.at[v]] = Math.max(0.8, aoP[K.at[v]]);
  }
}
log('данные точек');

// Суставы сглаживаем по поверхности: соседние мышцы не должны рваться друг от друга.
const idxP = Uint32Array.from(K.idx, (v) => K.at[v]);
const NB = neighbours(idxP, np);
{
  // Пальцы соседних фаланг не смешиваем: сглаживание короткое.
  const tHand = (p) => (K.P[p * 3] - wr.x) * df.x + (K.P[p * 3 + 1] - wr.y) * df.y + (K.P[p * 3 + 2] - wr.z) * df.z;
  const its = Uint8Array.from({ length: np }, (_, p) => (K.P[p * 3] > 14 && tHand(p) > 3.4 ? 4 : K.P[p * 3 + 1] < -47 ? 10 : 34));
  let a = Q;
  for (let it = 0; it < 34; it++) {
    const b = Float64Array.from(a);
    for (let p = 0; p < np; p++) {
      if (it >= its[p]) continue;
      const nb = NB[p];
      for (let c = 0; c < NQ; c++) {
        let m = 0;
        for (const q of nb) m += a[q * NQ + c];
        b[p * NQ + c] = a[p * NQ + c] * 0.4 + (m / nb.length) * 0.6;
      }
    }
    for (let p = 0; p < np; p++) if (K.P[p * 3] === 0) for (const c of [P.shoulder, P.hip, P.girdle]) b[p * NQ + c] = 0;
    a = b;
  }
  Q.set(a);
}
// Расстояние до края мышцы: по нему рисуется бороздка.
const edge = new Float64Array(np).fill(9);
{
  const l1 = new Int32Array(np).fill(-1);
  const heap = [];
  for (let v = 0; v < kn; v++) {
    const p = K.at[v];
    if (l1[p] >= 0 && l1[p] !== K.lab[v] && edge[p]) {
      edge[p] = 0;
      heap.push(p);
    }
    l1[p] = K.lab[v];
  }
  for (let v = 0; v < kn; v++) {
    const p = K.at[v];
    if (K.P[p * 3] === 0 && edge[p] && /gluteus/.test(look[K.lab[v]].key)) {
      edge[p] = 0;
      heap.push(p);
    }
  }
  // Простая волна: сетка мелкая, точность нужна только вблизи края.
  let cur = heap;
  for (let it = 0; it < 14; it++) {
    const nx = new Set();
    for (const p of cur) for (const q of NB[p]) {
      const d = edge[p] + Math.hypot(K.P[p * 3] - K.P[q * 3], K.P[p * 3 + 1] - K.P[q * 3 + 1], K.P[p * 3 + 2] - K.P[q * 3 + 2]);
      if (d < edge[q] - 1e-6) {
        edge[q] = d;
        nx.add(q);
      }
    }
    cur = [...nx];
  }
}
log('края и суставы');

// ---------- Упрощение ----------
await MeshoptSimplifier.ready;
const pf = new Float32Array(kn * 3);
const NAT = 5;
const af = new Float32Array(kn * NAT);
for (let v = 0; v < kn; v++) {
  const p = K.at[v];
  for (let c = 0; c < 3; c++) {
    pf[v * 3 + c] = K.P[p * 3 + c];
    af[v * NAT + c] = nrmP[p * 3 + c];
  }
  af[v * NAT + 3] = Math.min(1, edge[p]);
  af[v * NAT + 4] = belly[v];
}
const [si, err] = MeshoptSimplifier.simplifyWithAttributes(K.idx, pf, 3, af, NAT, [0.55, 0.55, 0.55, 0.25, 0.25], null, TARGET * 3, 0.02, []);
log('упрощено до', si.length / 3, 'ошибка', err);
const map = new Int32Array(kn).fill(-1);
const list = [];
const I = Uint32Array.from(si, (v) => {
  if (map[v] < 0) {
    map[v] = list.length;
    list.push(v);
  }
  return map[v];
});
log('точек', list.length);

// ---------- Файл ----------
const n = list.length;
const box = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] };
for (const v of list) for (let c = 0; c < 3; c++) {
  box.lo[c] = Math.min(box.lo[c], pf[v * 3 + c]);
  box.hi[c] = Math.max(box.hi[c], pf[v * 3 + c]);
}
box.lo[0] = 0;
const pos = new Uint16Array(n * 3);
const nrm = new Int8Array(n * 3);
const paint = new Uint8Array(n * 4); // цвет, группа, мясистость, глубина
const line = new Int16Array(n); // поперёк волокон
const rim = new Uint8Array(n); // расстояние до края
const NJ = FQ + 4;
const joint = new Uint8Array(n * NJ); // суставы тела + палец + три его сустава
list.forEach((v, i) => {
  const p = K.at[v];
  for (let c = 0; c < 3; c++) {
    pos[i * 3 + c] = Math.round(((pf[v * 3 + c] - box.lo[c]) / (box.hi[c] - box.lo[c])) * 65535);
    nrm[i * 3 + c] = Math.round(nrmP[p * 3 + c] * 127);
  }
  const l = look[K.lab[v]];
  const low = lowBack(l.key, pf[v * 3], pf[v * 3 + 1], belly[v]);
  if (low === null) paint.set([COLS.indexOf(l.col), l.group ? GROUPS.indexOf(l.group) + 1 : 0, Math.round(belly[v] * 255)], i * 4);
  else paint.set([COLS.indexOf('tendon'), GROUPS.indexOf('lowerBack') + 1, Math.round(low * 255)], i * 4);
  paint[i * 4 + 3] = Math.round(aoP[p] * 255);
  line[i] = Math.max(-32767, Math.min(32767, Math.round(fib[v] * 400)));
  rim[i] = Math.round(Math.min(1, edge[p] / 1.5) * 255);
  for (let c = 0; c < FQ; c++) joint[i * NJ + c] = Math.round(Math.min(1, Math.max(0, Q[p * NQ + c])) * 255);
  let f = 0;
  for (let k = 1; k < 5; k++) if (Q[p * NQ + FQ + k * 3] > Q[p * NQ + FQ + f * 3]) f = k;
  joint[i * NJ + FQ] = f;
  for (let k = 0; k < 3; k++) joint[i * NJ + FQ + 1 + k] = Math.round(Math.min(1, Math.max(0, Q[p * NQ + FQ + f * 3 + k])) * 255);
});
const fb = fingers.map((js) => js.map((q) => {
  params('hand finger', q, s, fingers);
  return warp(q, s).toArray().map((x) => +x.toFixed(4));
}));
const head = { v: 2, n, t: I.length / 3, box, fingers: fb };
const hb = Buffer.from(JSON.stringify(head));
const chunks = [];
let size = 0;
const add = (b) => {
  chunks.push(b);
  size += b.length;
  if (size % 4) add(Buffer.alloc(4 - (size % 4)));
};
const h4 = Buffer.alloc(4);
h4.writeUInt32LE(hb.length);
add(h4);
add(hb);
const raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const small = n < 65536 ? Uint16Array.from(I) : I;
for (const a of [pos, nrm, paint, line, rim, joint, small]) add(raw(a));
mkdirSync('public', { recursive: true });
writeFileSync('src/three/athlete.bin', Buffer.concat(chunks));
log('готово: athlete.bin', (size / 1024).toFixed(0), 'КБ');
process.exit(0);
