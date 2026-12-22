// Лепка мышц на основе. Каждая мышца — выпуклость со своим цветом и волокнами.
// Где мышцы сходятся, граница считается точно: в вершины пишется расстояние до неё,
// и шейдер (stage.ts) рисует чёткую линию независимо от частоты сетки.
import type { MuscleId } from '../logic/technique';
import { codeOf, type Col, type Geo } from './parts';

export type Prof = [number, number][];

/** Плавная кривая через точки профиля, шаг между точками может быть любым. */
export function interp(p: Prof, t: number): number {
  const n = p.length - 1;
  if (t <= p[0][0]) return p[0][1];
  if (t >= p[n][0]) return p[n][1];
  let i = 0;
  while (t > p[i + 1][0]) i++;
  const [t1, y1] = p[i];
  const [t2, y2] = p[i + 1];
  const a = p[Math.max(0, i - 1)];
  const b = p[Math.min(n, i + 2)];
  const L = t2 - t1;
  const s = (t - t1) / L;
  const m1 = ((y2 - a[1]) / (t2 - a[0])) * L;
  const m2 = ((b[1] - y1) / (b[0] - t1)) * L;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * y1 + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * y2 + (s3 - s2) * m2;
}

export const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const PI = Math.PI;
const wrap = (x: number) => x - 2 * PI * Math.round(x / (2 * PI));

/** Мышца: полоса вдоль плавной линии (pts, полуширина w) или пятно (at, hx, hy). */
export interface Mus {
  g?: MuscleId;
  c: Col;
  /** Толщина, единицы тела */
  h: number;
  /** Лежит поверх остальных: портняжная, губы */
  layer?: boolean;
  /** Не расширять вместе с остальными */
  tight?: boolean;
  /** Кость или сухожилие: без волокон */
  bone?: boolean;
  pts?: [number, number][];
  w?: number[];
  at?: [number, number];
  hx?: number;
  hy?: number;
  /** Светлое сухожилие на концах полосы: [начало, конец], по умолчанию есть */
  ends?: [boolean, boolean];
  /** Форма пятна: 2 — эллипс, больше — ближе к прямоугольнику */
  p?: number;
  /** Только на одной стороне формы (ладонь и тыл кисти) */
  side?: 1 | -1;
}

/** Основа: точки, треугольники и координаты на поверхности. */
export interface Base {
  n: number;
  pos: Float32Array;
  nrm: Float32Array;
  idx: number[];
  /** Координаты на поверхности: вдоль и по кругу (радианы) */
  pa: Float32Array;
  pb: Float32Array;
  /** Сколько единиц тела в единице координаты */
  sa: Float32Array;
  sb: Float32Array;
  side?: Int8Array;
  /** Вершины, где мышц быть не должно (уши) */
  bare?: Float32Array;
  /** Концы сетки, сходящиеся в точку: [начало, сколько] */
  poles?: [number, number][];
}

function normals(pos: Float32Array, idx: ArrayLike<number>): Float32Array<ArrayBuffer> {
  const out = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3;
    const b = idx[t + 1] * 3;
    const c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a];
    const uy = pos[b + 1] - pos[a + 1];
    const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a];
    const vy = pos[c + 1] - pos[a + 1];
    const vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      out[v] += nx;
      out[v + 1] += ny;
      out[v + 2] += nz;
    }
  }
  for (let v = 0; v < out.length; v += 3) {
    const l = Math.hypot(out[v], out[v + 1], out[v + 2]) || 1;
    out[v] /= l;
    out[v + 1] /= l;
    out[v + 2] /= l;
  }
  return out;
}

export interface TubeRow {
  y: number;
  /** Полуширина наружу (+x) и внутрь (−x), глубина вперёд (+z) и назад (−z) */
  w: number;
  wi: number;
  f: number;
  b: number;
  cx: number;
  cz: number;
}

/** Труба с закруглёнными концами: рука, нога, шея, корпус. Угол 0 — +x, 90° — +z. */
export function tube(row: (y: number) => TubeRow, y0: number, y1: number, cap0: number, cap1: number, around: number, step: number, pw = 1, angle0 = 0): Base {
  const rows: { r: TubeRow; k: number; y: number }[] = [];
  const NC = 8;
  for (let k = 0; k < NC; k++) {
    const al = -PI / 2 + (k / NC) * (PI / 2);
    rows.push({ r: row(y0), k: Math.cos(al), y: y0 + cap0 * Math.sin(al) });
  }
  const n = Math.ceil((y1 - y0) / step);
  for (let k = 0; k <= n; k++) {
    const y = y0 + ((y1 - y0) * k) / n;
    rows.push({ r: row(y), k: 1, y });
  }
  for (let k = 1; k <= NC; k++) {
    const al = (k / NC) * (PI / 2);
    rows.push({ r: row(y1), k: Math.cos(al), y: y1 + cap1 * Math.sin(al) });
  }
  const N = rows.length * around;
  const pos = new Float32Array(N * 3);
  const pa = new Float32Array(N);
  const pb = new Float32Array(N);
  const sgn = (v: number) => (v < 0 ? -1 : 1);
  rows.forEach(({ r, k, y }, i) => {
    for (let j = 0; j < around; j++) {
      const v = i * around + j;
      const ph = (2 * PI * j) / around;
      const c = Math.cos(ph);
      const s = Math.sin(ph);
      pos[v * 3] = r.cx + (c >= 0 ? r.w : r.wi) * k * sgn(c) * Math.abs(c) ** pw;
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = r.cz + (s >= 0 ? r.f : r.b) * k * sgn(s) * Math.abs(s) ** pw;
      pa[v] = y;
      pb[v] = ph + angle0;
    }
  });
  const idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < around; j++) {
      const q = i * around + j;
      const qn = i * around + ((j + 1) % around);
      idx.push(q, q + around, qn, qn, q + around, qn + around);
    }
  }
  const sa = new Float32Array(N);
  const sb = new Float32Array(N);
  const d = (a: number, b: number) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  for (let i = 0; i < rows.length; i++) {
    const ip = Math.min(rows.length - 1, i + 1);
    const im = Math.max(0, i - 1);
    const dy = rows[ip].y - rows[im].y;
    for (let j = 0; j < around; j++) {
      const v = i * around + j;
      sa[v] = dy > 1e-6 ? d(ip * around + j, im * around + j) / dy : 1;
      sb[v] = Math.max(0.2, d(i * around + ((j + 1) % around), i * around + ((j + around - 1) % around)) / ((4 * PI) / around));
    }
  }
  return { n: N, pos, nrm: normals(pos, idx), idx, pa, pb, sa, sb, poles: [[0, around], [N - around, around]] };
}

// ---------- Мышца, готовая к расчёту ----------
interface Ready extends Mus {
  a0: number;
  a1: number;
  mid: number;
  span: number;
  wmax: number;
  code: number;
}

function prepare(m0: Mus, wide: number): Ready {
  const k0 = m0.layer || m0.tight ? 1 : wide;
  const m = { ...m0, w: m0.w?.map((x) => x * k0), code: codeOf(m0.c, m0.g) };
  if (m.at) return { ...m, a0: m.at[0], a1: m.at[0], mid: m.at[1], span: 0, wmax: Math.max(m.hx!, m.hy!) };
  const P = m.pts!;
  const N = P.length - 1;
  const grid = P.map((_, i) => i);
  const sa: Prof = grid.map((i) => [i, P[i][0]]);
  const sb: Prof = grid.map((i) => [i, P[i][1]]);
  const sw: Prof = grid.map((i) => [i, m.w![i]]);
  const steps = N * 5;
  const pts: [number, number][] = [];
  const w: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = (N * k) / steps;
    pts.push([interp(sa, t), interp(sb, t)]);
    w.push(Math.max(0.05, interp(sw, t)));
  }
  const as = pts.map((p) => p[0]);
  const bs = pts.map((p) => p[1]);
  return { ...m, pts, w, a0: Math.min(...as), a1: Math.max(...as), mid: (Math.min(...bs) + Math.max(...bs)) / 2, span: (Math.max(...bs) - Math.min(...bs)) / 2, wmax: Math.max(...w) };
}

/** Профиль поперёк мышцы: пологий сверху, без отвесных краёв. */
const dome = (q: number) => 1 - q ** 2.4;
const slope = (q: number) => 2.4 * q ** 1.4;

// Результат расчёта одной мышцы в точке — в общих переменных, чтобы не создавать миллионы объектов.
let eH = 0;
let eF = 0;
let eK = 0;
let eX = 0;
let eY = 0;

/** Насколько за край мышцы продолжать расчёт: там высота отрицательная, зато граница выходит ровной. */
const OVER = 1.7;

function evalMus(m: Ready, pa: number, pb: number, sa: number, sb: number): boolean {
  const reach = m.wmax * OVER;
  const margin = reach / sa;
  if (pa < m.a0 - margin || pa > m.a1 + margin) return false;
  if ((Math.abs(wrap(pb - m.mid)) - m.span) * sb > reach) return false;
  if (m.at) {
    const lx = (wrap(pb - m.at[1]) * sb) / m.hx!;
    const ly = ((pa - m.at[0]) * sa) / m.hy!;
    const p = m.p ?? 2;
    const q = (Math.abs(lx) ** p + Math.abs(ly) ** p) ** (1 / p);
    if (q >= OVER) return false;
    const g = -m.h * slope(q);
    eH = m.h * dome(q);
    eF = m.bone ? 0 : lx * m.hx!;
    eK = 1;
    eX = (g * Math.sign(lx) * (Math.abs(lx) / (q || 1)) ** (p - 1)) / m.hx!;
    eY = (g * Math.sign(ly) * (Math.abs(ly) / (q || 1)) ** (p - 1)) / m.hy!;
    return true;
  }
  const P = m.pts!;
  const W = m.w!;
  let best = Infinity;
  let bf = 0;
  let bw = 1;
  let bt = 0;
  let bx = 0;
  let by = 0;
  // Линия мышцы относительно точки, с учётом того, что угол замыкается по кругу.
  const rel = m.mid + wrap(pb - m.mid);
  let x0 = (P[0][1] - rel) * sb;
  let y0 = (P[0][0] - pa) * sa;
  for (let k = 0; k < P.length - 1; k++) {
    const x1 = (P[k + 1][1] - rel) * sb;
    const y1 = (P[k + 1][0] - pa) * sa;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l2 = dx * dx + dy * dy || 1e-9;
    const t = Math.min(1, Math.max(0, -(x0 * dx + y0 * dy) / l2));
    const w = W[k] + (W[k + 1] - W[k]) * t;
    const cx = x0 + t * dx;
    const cy = y0 + t * dy;
    const d = Math.sqrt(cx * cx + cy * cy) / w;
    if (d < best) {
      best = d;
      bx = cx;
      by = cy;
      bw = w;
      bt = (k + t) / (P.length - 1);
      bf = (dx * y0 - dy * x0) / Math.sqrt(l2) / w;
    }
    x0 = x1;
    y0 = y1;
  }
  if (best >= OVER) return false;
  const top = m.h * (bw / m.wmax) ** 0.5;
  const g = (top * slope(best)) / bw / (best * bw || 1);
  eF = m.bone ? 0 : bf * m.wmax;
  eK = (m.ends?.[0] === false ? 1 : smooth(0.005, 0.075, bt)) * (m.ends?.[1] === false ? 1 : smooth(0.995, 0.91, bt));
  // К сухожилию мышца становится тоньше.
  const thin = 0.55 + 0.45 * eK;
  eH = top * dome(best) * thin;
  eX = g * bx * thin;
  eY = g * by * thin;
  return true;
}

const TOP = 6;

export interface SculptOpts {
  /** Во сколько раз расширить мышцы, чтобы они сомкнулись */
  wide?: number;
  /** Порог, ниже которого видна основа (кость, сухожилие) */
  bare?: number;
  /** Цвет основы */
  base?: Col;
  /** Глубина бороздки между мышцами, доля высоты */
  groove?: number;
  /** К каким костям привязана точка: [номер кости, доля следующей] */
  skin?: (y: number) => number;
}

export function sculpt(B: Base, defs: Mus[], o: SculptOpts = {}): Geo {
  const { n: N, pos, nrm, idx, pa, pb } = B;
  const wide = o.wide ?? 1;
  const s0 = o.bare ?? 0.1;
  const groove = o.groove ?? 0.3;
  const ms = defs.map((m) => prepare(m, wide));
  const baseCode = codeOf(o.base ?? 'tendon');
  const code = (id: number) => (id < 0 ? baseCode : ms[id].code);
  // Лучшие мышцы в каждой точке: номер, высота, наклон, поперёк волокон, сухожилие.
  const id = new Int16Array(N * TOP).fill(-2);
  const H = new Float32Array(N * TOP);
  const GX = new Float32Array(N * TOP);
  const GY = new Float32Array(N * TOP);
  const F = new Float32Array(N * TOP);
  const K = new Float32Array(N * TOP);
  const put = (v: number, m: number, h: number, gx: number, gy: number, f: number, k: number) => {
    let s = v * TOP + TOP - 1;
    if (id[s] !== -2 && H[s] >= h) return;
    while (s > v * TOP && (id[s - 1] === -2 || H[s - 1] < h)) {
      id[s] = id[s - 1];
      H[s] = H[s - 1];
      GX[s] = GX[s - 1];
      GY[s] = GY[s - 1];
      F[s] = F[s - 1];
      K[s] = K[s - 1];
      s--;
    }
    id[s] = m;
    H[s] = h;
    GX[s] = gx;
    GY[s] = gy;
    F[s] = f;
    K[s] = k;
  };
  const under = ms.map((_, i) => i).filter((i) => !ms[i].layer);
  const over = ms.map((_, i) => i).filter((i) => ms[i].layer);
  for (let v = 0; v < N; v++) {
    put(v, -1, s0, 0, 0, 0, 0);
    // У края голого места (ухо) мышца плавно сходит на нет, иначе граница рваная.
    const cap = B.bare ? B.bare[v] : 9;
    if (cap <= 0) continue;
    const side = B.side?.[v];
    for (const i of under) {
      if (ms[i].side && ms[i].side !== side) continue;
      if (evalMus(ms[i], pa[v], pb[v], B.sa[v], B.sb[v])) put(v, i, Math.min(eH, cap - s0), eX, eY, eF, eK);
    }
    for (const i of over) {
      if (ms[i].side && ms[i].side !== side) continue;
      const t = v * TOP;
      if (evalMus(ms[i], pa[v], pb[v], B.sa[v], B.sb[v])) put(v, i, H[t] + eH, GX[t] + eX, GY[t] + eY, eF, eK);
    }
  }
  const find = (v: number, m: number) => {
    for (let s = v * TOP; s < v * TOP + TOP; s++) if (id[s] === m) return s;
    return -1;
  };
  /** Расстояние до границы мышц a и b: со знаком, плюс — на стороне a. */
  const signed = (v: number, a: number, b: number) => {
    const i = find(v, a);
    const j = find(v, b);
    const dh = (i < 0 ? -0.5 * s0 : H[i]) - (j < 0 ? -0.5 * s0 : H[j]);
    const gx = (i < 0 ? 0 : GX[i]) - (j < 0 ? 0 : GX[j]);
    const gy = (i < 0 ? 0 : GY[i]) - (j < 0 ? 0 : GY[j]);
    return Math.max(-3, Math.min(3, dh / Math.max(s0, 0.08, Math.hypot(gx, gy))));
  };

  // Рельеф.
  const out = new Float32Array(N * 3);
  for (let v = 0; v < N; v++) {
    const t = v * TOP;
    // Рельеф считаем по обычным мышцам, лежащие сверху (портняжная, губы) добавляем потом.
    let i1 = -1;
    let i2 = -1;
    for (let q = t; q < t + TOP && i2 < 0 && id[q] !== -2; q++) {
      if (id[q] >= 0 && ms[id[q]].layer) continue;
      if (i1 < 0) i1 = q;
      else i2 = q;
    }
    const m1 = id[i1];
    let h = H[i1] - (m1 === -1 ? s0 : 0) * 0.5;
    if (m1 >= 0 && i2 >= 0) {
      const m2 = id[i2];
      const d = signed(v, m1, m2);
      if (code(m1) === code(m2)) {
        // Пучки одной мышцы сливаются мягко: общая масса с тонкой линией, а не рёбра.
        const k = 0.55 * ms[m1].h;
        const q = Math.max(0, k - (H[i1] - H[i2])) / k;
        h += q * q * k * 0.25;
        h *= 1 - groove * 0.22 * (1 - smooth(0, 0.35, d));
      } else h *= 1 - groove * (1 - smooth(0, 0.6, d));
    }
    if (i1 > t) {
      const e = Math.max(0, H[t] - H[i1]);
      h += (e * e) / ms[id[t]].h;
    }
    out[v * 3] = pos[v * 3] + nrm[v * 3] * h;
    out[v * 3 + 1] = pos[v * 3 + 1] + nrm[v * 3 + 1] * h;
    out[v * 3 + 2] = pos[v * 3 + 2] + nrm[v * 3 + 2] * h;
  }
  for (const [from, cnt] of B.poles ?? []) {
    for (let a = 0; a < 3; a++) {
      let c = 0;
      for (let j = 0; j < cnt; j++) c += out[(from + j) * 3 + a] / cnt;
      for (let j = 0; j < cnt; j++) out[(from + j) * 3 + a] = c;
    }
  }
  const nn = normals(out, idx);
  for (const [from, cnt] of B.poles ?? []) {
    const c = [0, 0, 0];
    for (let j = 0; j < cnt; j++) for (let a = 0; a < 3; a++) c[a] += nn[(from + j) * 3 + a];
    const l = Math.hypot(c[0], c[1], c[2]) || 1;
    for (let j = 0; j < cnt; j++) for (let a = 0; a < 3; a++) nn[(from + j) * 3 + a] = c[a] / l;
  }

  // Вершины на границе удваиваем: у каждой пары мышц — свои цвета и расстояние до границы.
  const src: number[] = [];
  const A: number[] = [];
  const Bm: number[] = [];
  for (let v = 0; v < N; v++) {
    src.push(v);
    A.push(id[v * TOP]);
    Bm.push(id[v * TOP + 1] === -2 ? id[v * TOP] : id[v * TOP + 1]);
  }
  const dup = new Map<number, number>();
  const M = ms.length + 3;
  const vert = (v: number, a: number, b: number) => {
    const key = (v * M + a + 1) * M + b + 1;
    let r = dup.get(key);
    if (r === undefined) {
      r = src.length;
      src.push(v);
      A.push(a);
      Bm.push(b);
      dup.set(key, r);
    }
    return r;
  };
  const idx2: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    const m = v.map((x) => id[x * TOP]);
    if (m[0] === m[1] && m[1] === m[2]) {
      idx2.push(v[0], v[1], v[2]);
      continue;
    }
    let a = m[0];
    let b = m[1] === a ? m[2] : m[1];
    if (m[1] === m[2]) {
      a = m[1];
      b = m[0];
    }
    idx2.push(vert(v[0], a, b), vert(v[1], a, b), vert(v[2], a, b));
  }

  const T = src.length;
  const P = new Float32Array(T * 3);
  const Nn = new Float32Array(T * 3);
  const C = new Float32Array(T * 4);
  const X = new Float32Array(T * 4);
  for (let i = 0; i < T; i++) {
    const v = src[i];
    for (let a = 0; a < 3; a++) {
      P[i * 3 + a] = out[v * 3 + a];
      Nn[i * 3 + a] = nn[v * 3 + a];
    }
    const a = A[i];
    const b = Bm[i];
    C[i * 4] = code(a);
    C[i * 4 + 1] = code(b);
    C[i * 4 + 2] = a === b ? 3 : signed(v, a, b);
    const sA = find(v, a);
    const sB = find(v, b);
    X[i * 4] = sA < 0 ? 0 : F[sA];
    X[i * 4 + 1] = sB < 0 ? 0 : F[sB];
    X[i * 4 + 2] = sA < 0 ? (a < 0 ? 0 : 1) : K[sA];
    X[i * 4 + 3] = sB < 0 ? (b < 0 ? 0 : 1) : K[sB];
  }
  const g: Geo = { pos: P, nrm: Nn, code: C, fx: X, idx: new Uint32Array(idx2) };
  if (o.skin) {
    const bones = new Uint16Array(T * 4);
    const weights = new Float32Array(T * 4);
    for (let i = 0; i < T; i++) {
      const b = o.skin(pa[src[i]]);
      const lo = Math.floor(b);
      bones[i * 4] = lo;
      bones[i * 4 + 1] = Math.ceil(b);
      weights[i * 4] = 1 - (b - lo);
      weights[i * 4 + 1] = b - lo;
    }
    g.bones = bones;
    g.weights = weights;
  }
  return g;
}

/** Деталь одного цвета: глаз, радужка. */
export function solid(points: number[], idx: number[], c: Col): Geo {
  const n = points.length / 3;
  const pos = new Float32Array(points);
  const code = new Float32Array(n * 4);
  const fx = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    code[i * 4] = code[i * 4 + 1] = codeOf(c);
    code[i * 4 + 2] = 3;
    fx[i * 4 + 2] = fx[i * 4 + 3] = 1;
  }
  return { pos, nrm: normals(pos, idx), code, fx, idx: new Uint32Array(idx) };
}

/** Склеивает жёсткие части в одну сетку. */
export function merge(list: Geo[]): Geo {
  const glue = (k: 'pos' | 'nrm' | 'code' | 'fx') => {
    const all = new Float32Array(list.reduce((n, x) => n + x[k].length, 0));
    let at = 0;
    for (const x of list) {
      all.set(x[k], at);
      at += x[k].length;
    }
    return all;
  };
  const idx = new Uint32Array(list.reduce((n, x) => n + x.idx.length, 0));
  let at = 0;
  let base = 0;
  for (const x of list) {
    for (const i of x.idx) idx[at++] = i + base;
    base += x.pos.length / 3;
  }
  return { pos: glue('pos'), nrm: glue('nrm'), code: glue('code'), fx: glue('fx'), idx };
}
