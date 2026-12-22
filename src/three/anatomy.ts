// Анатомический атлет, как учебная модель: мышцы вылеплены прямо на поверхности тела.
// Каждая мышца — выпуклость со своим цветом и волокнами. Где две мышцы сходятся,
// поверхность проседает в светлую бороздку. В вершинах записано, какая это мышца, —
// по этому номеру шейдер подсвечивает работающие мышцы красным.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { BONE } from '../logic/rig';
import type { MuscleId } from '../logic/technique';
import type { P3 } from './body';

type Prof = [number, number][];

/** Плавная кривая через точки профиля (Катмулл — Ром). */
function interp(p: Prof, t: number): number {
  if (t <= p[0][0]) return p[0][1];
  if (t >= p[p.length - 1][0]) return p[p.length - 1][1];
  let i = 0;
  while (t > p[i + 1][0]) i++;
  const [t1, y1] = p[i];
  const [t2, y2] = p[i + 1];
  const y0 = p[Math.max(0, i - 1)][1];
  const y3 = p[Math.min(p.length - 1, i + 2)][1];
  const s = (t - t1) / (t2 - t1);
  const m1 = (y2 - y0) / 2;
  const m2 = (y3 - y1) / 2;
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * y1 + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * y2 + (s3 - s2) * m2;
}

// Корпус под мышцами: полуширина, глубина спереди и сзади вдоль позвоночника.
const TW: Prof = [[-0.16, 4.7], [-0.08, 6.3], [0.05, 7.3], [0.3, 5.9], [0.6, 7.4], [0.8, 9.0], [0.9, 8.9], [0.97, 5.1], [1, 2.8]];
const TF: Prof = [[-0.16, 1.9], [-0.08, 3.0], [0.05, 4.2], [0.3, 4.3], [0.55, 4.9], [0.75, 5.8], [0.9, 4.8], [1, 2.6]];
const TB: Prof = [[-0.16, 2.5], [-0.08, 3.7], [0.02, 4.5], [0.2, 3.8], [0.45, 4.1], [0.7, 5.3], [0.88, 5.0], [1, 2.8]];

const LIMB = {
  upper: [[0, 2.45], [0.4, 2.15], [0.85, 1.75], [1, 1.95]] as Prof,
  fore: [[0, 1.95], [0.25, 1.95], [0.75, 1.4], [1, 1.35]] as Prof,
  thigh: [[0, 3.5], [0.45, 3.1], [0.85, 2.35], [1, 2.55]] as Prof,
  shin: [[0, 2.5], [0.25, 2.3], [0.75, 1.55], [1, 1.6]] as Prof,
  neck: [[0, 3.2], [0.5, 2.8], [1, 2.8]] as Prof,
};
export const NECK_LEN = BONE.neck + 2;

/** Группы для подсветки: номер в этом списке хранится в вершинах. */
export const GROUPS: MuscleId[] = [
  'chest',
  'frontDelt',
  'sideDelt',
  'rearDelt',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'traps',
  'lats',
  'lowerBack',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
];

const COL = {
  pink: '#f3b3a4',
  rose: '#ea9da9',
  lav: '#b9a6e8',
  mint: '#a9dca2',
  blue: '#a4b8f0',
  sand: '#f3d09a',
  tendon: '#f3ecda',
  white: '#fdfaf2',
};
type Col = keyof typeof COL;

/** Мышца: полоса вдоль плавной линии (pts, полуширина w) или пятно (at, hx, hy). */
interface Mus {
  g?: MuscleId;
  c: Col;
  /** Толщина, единицы тела */
  h: number;
  /** Лежит поверх остальных (губы, веки) */
  layer?: boolean;
  /** Узкая лента: не расширять вместе с остальными */
  tight?: boolean;
  pts?: [number, number][];
  w?: number[];
  at?: [number, number];
  hx?: number;
  hy?: number;
  /** Есть ли на концах полосы светлое сухожилие: [начало, конец], по умолчанию есть */
  ends?: [boolean, boolean];
  /** Поворот пятна вместе с волокнами, радианы */
  rot?: number;
  /** Форма пятна: 2 — эллипс, больше — ближе к прямоугольнику */
  p?: number;
}

const PI = Math.PI;
const D = PI / 180;
const wrap = (x: number) => x - 2 * PI * Math.round(x / (2 * PI));
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const color = (hex: string) => new Color(hex);

// ---------- Основа: сетка точек ----------
/** Шаг сетки, единицы тела. Меньше — глаже, но тяжелее для телефона. */
const STEP = 0.32;

interface Base {
  rings: number;
  around: number;
  pos: P3[];
  /** Координаты на поверхности: вдоль и по кругу (радианы) */
  par: [number, number][];
  /** Поверхность, по которой меряем расстояния, если pos уже с рельефом */
  met?: P3[];
}

/** Рука, нога, шея: угол 0 — наружу (+x), 90° — вперёд (+z). */
function limbBase(prof: Prof, len: number, around: number): Base {
  const r0 = prof[0][1];
  const r1 = prof[prof.length - 1][1];
  const rows: [number, number][] = [];
  const NC = 8;
  for (let k = 0; k < NC; k++) {
    const al = -PI / 2 + (k / NC) * (PI / 2);
    rows.push([r0 * Math.sin(al), r0 * Math.cos(al)]);
  }
  const n = Math.ceil(len / STEP);
  for (let k = 0; k <= n; k++) rows.push([(len * k) / n, interp(prof, k / n)]);
  for (let k = 1; k <= NC; k++) {
    const al = (k / NC) * (PI / 2);
    rows.push([len + r1 * Math.sin(al), r1 * Math.cos(al)]);
  }
  const pos: P3[] = [];
  const par: [number, number][] = [];
  for (const [y, r] of rows) {
    for (let j = 0; j < around; j++) {
      const ph = (2 * PI * j) / around;
      pos.push([r * Math.cos(ph), y, r * Math.sin(ph)]);
      par.push([y, ph]);
    }
  }
  return { rings: rows.length, around, pos, par };
}

/** Ладонь и стопа: сплюснутая форма вдоль +Y, полуширина hw, толщина вверх (+z) и вниз. */
function flatBase(y0: number, y1: number, cap0: number, cap1: number, hw: Prof, top: Prof, bot: Prof, around: number): Base {
  const rows: { y: number; t: number; k: number }[] = [];
  const NC = 7;
  for (let k = 0; k < NC; k++) {
    const al = -PI / 2 + (k / NC) * (PI / 2);
    rows.push({ y: y0 + cap0 * Math.sin(al), t: 0, k: Math.cos(al) });
  }
  const n = Math.ceil((y1 - y0) / 0.24);
  for (let k = 0; k <= n; k++) rows.push({ y: y0 + ((y1 - y0) * k) / n, t: k / n, k: 1 });
  for (let k = 1; k <= NC; k++) {
    const al = (k / NC) * (PI / 2);
    rows.push({ y: y1 + cap1 * Math.sin(al), t: 1, k: Math.cos(al) });
  }
  const pos: P3[] = [];
  const par: [number, number][] = [];
  const pw = (v: number) => Math.sign(v) * Math.abs(v) ** 0.8;
  for (const r of rows) {
    for (let j = 0; j < around; j++) {
      const ph = (2 * PI * j) / around;
      const s = Math.sin(ph);
      pos.push([interp(hw, r.t) * r.k * pw(Math.cos(ph)), r.y, (s >= 0 ? interp(top, r.t) : interp(bot, r.t)) * r.k * pw(s)]);
      par.push([r.y, ph]);
    }
  }
  return { rings: rows.length, around, pos, par };
}

/** Корпус: a — угол от середины груди в сторону +x (π — середина спины), t — вдоль позвоночника. */
function torsoBase(around: number): Base {
  const S = BONE.spine;
  const t0 = -0.16;
  const rows: { t: number; k: number; dy: number }[] = [];
  for (const al of [1, 0.88, 0.75, 0.62, 0.48, 0.34, 0.2, 0.08]) rows.push({ t: t0, k: Math.cos((al * PI) / 2), dy: -Math.sin((al * PI) / 2) * 2.8 });
  const n = Math.ceil(((1 - t0) * S) / STEP);
  for (let k = 0; k <= n; k++) rows.push({ t: t0 + ((1 - t0) * k) / n, k: 1, dy: 0 });
  for (const al of [0.2, 0.45, 0.7, 1]) rows.push({ t: 1, k: Math.cos((al * PI) / 2), dy: Math.sin((al * PI) / 2) * 1.6 });
  const pos: P3[] = [];
  const par: [number, number][] = [];
  for (const r of rows) {
    const w = interp(TW, r.t) * r.k;
    const f = interp(TF, r.t) * r.k;
    const b = interp(TB, r.t) * r.k;
    for (let j = 0; j < around; j++) {
      const a = (2 * PI * j) / around;
      const c = Math.sin(a);
      const s = Math.cos(a);
      pos.push([w * Math.sign(c) * Math.abs(c) ** 0.88, r.t * S + r.dy, (s >= 0 ? f : b) * Math.sign(s) * Math.abs(s) ** 0.92]);
      par.push([r.t + r.dy / S, a]);
    }
  }
  return { rings: rows.length, around, pos, par };
}

function gridIndex(B: Base): number[] {
  const { rings, around, pos } = B;
  // Треугольники наружу: сторону проверяем на среднем кольце.
  const m = (rings >> 1) * around;
  const p = pos[m];
  const a = pos[m + around];
  const b = pos[m + 1];
  const u: P3 = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const v: P3 = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
  const flip = (u[1] * v[2] - u[2] * v[1]) * p[0] + (u[0] * v[1] - u[1] * v[0]) * p[2] < 0;
  const idx: number[] = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < around; j++) {
      const q = i * around + j;
      const r = q + around;
      const qn = i * around + ((j + 1) % around);
      const rn = qn + around;
      if (flip) idx.push(q, qn, r, qn, rn, r);
      else idx.push(q, r, qn, qn, r, rn);
    }
  }
  return idx;
}

// ---------- Лепка ----------
interface Hit {
  h: number;
  /** Поперёк волокон — по ней рисуются полоски */
  f: number;
  /** 1 — брюшко мышцы, 0 — сухожилие на конце */
  k: number;
  /** Наклон высоты: по кругу и вдоль */
  gx: number;
  gy: number;
}

/** Мышца, готовая к расчёту: линия сглажена, известны пределы вдоль оси. */
interface Ready extends Mus {
  a0: number;
  a1: number;
  mid: number;
  /** Половина размаха по углу */
  span: number;
  wmax: number;
}

/** wide — во сколько раз расширить мышцы, чтобы они плотно прилегали друг к другу. */
function prepare(m0: Mus, wide: number): Ready {
  const k0 = m0.layer || m0.tight || m0.c === 'white' ? 1 : wide;
  const m = { ...m0, w: m0.w?.map((x) => x * k0) };
  if (m.at) return { ...m, a0: m.at[0], a1: m.at[0], mid: m.at[1], span: 0, wmax: Math.max(m.hx!, m.hy!) };
  const P = m.pts!;
  const N = P.length - 1;
  const grid = P.map((_, i) => i);
  const sa: Prof = grid.map((i) => [i, P[i][0]]);
  const sb: Prof = grid.map((i) => [i, P[i][1]]);
  const sw: Prof = grid.map((i) => [i, m.w![i]]);
  const steps = N * 4;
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

/** Профиль поперёк мышцы: округлый, без отвесных краёв — иначе на сетке видны зубчики. */
const dome = (q: number) => 1 - q ** 2.2;
const slope = (q: number) => 2.2 * q ** 1.2;

function evalMus(m: Ready, pa: number, pb: number, sa: number, sb: number): Hit | null {
  const margin = m.wmax / sa;
  if (pa < m.a0 - margin || pa > m.a1 + margin) return null;
  if ((Math.abs(wrap(pb - m.mid)) - m.span) * sb > m.wmax) return null;
  if (m.at) {
    const vx = wrap(pb - m.at[1]) * sb;
    const vy = (pa - m.at[0]) * sa;
    const c = Math.cos(m.rot ?? 0);
    const s = Math.sin(m.rot ?? 0);
    const lx = (vx * c + vy * s) / m.hx!;
    const ly = (-vx * s + vy * c) / m.hy!;
    const p = m.p ?? 2;
    const q = (Math.abs(lx) ** p + Math.abs(ly) ** p) ** (1 / p);
    if (q >= 1) return null;
    const g = -m.h * slope(q);
    const ql = (Math.sign(lx) * (Math.abs(lx) / (q || 1)) ** (p - 1)) / m.hx!;
    const qm = (Math.sign(ly) * (Math.abs(ly) / (q || 1)) ** (p - 1)) / m.hy!;
    return { h: m.h * dome(q), f: (lx * m.hx!) / Math.sqrt(Math.max(0.12, 1 - ly * ly)), k: 1, gx: g * (ql * c - qm * s), gy: g * (ql * s + qm * c) };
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
  if (best >= 1) return null;
  const top = m.h * (bw / m.wmax) ** 0.5;
  const g = (top * slope(best)) / bw / (best * bw || 1);
  return {
    h: top * dome(best),
    gx: g * bx,
    gy: g * by,
    f: bf * m.wmax,
    k: 0.25 + 0.75 * (m.ends?.[0] === false ? 1 : smooth(0, 0.09, bt)) * (m.ends?.[1] === false ? 1 : smooth(1, 0.88, bt)),
  };
}

function sculpt(B: Base, defs: Mus[], wide = 1): BufferGeometry {
  const { rings, around, pos, par } = B;
  const met = B.met ?? pos;
  const N = rings * around;
  const idx = gridIndex(B);
  const base = new BufferGeometry();
  base.setAttribute('position', new Float32BufferAttribute(pos.flat(), 3));
  base.setIndex(idx);
  base.computeVertexNormals();
  const nrm = base.getAttribute('normal');
  const ms = defs.map((m) => prepare(m, wide));
  const under = ms.filter((m) => !m.layer);
  const over = ms.filter((m) => m.layer);
  const cols = Object.fromEntries(Object.entries(COL).map(([k, v]) => [k, color(v)])) as Record<Col, Color>;
  const tendon = cols.tendon;
  const out = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const grp = new Float32Array(N);
  const mus = new Float32Array(N);
  const fib = new Float32Array(N);
  const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (let i = 0; i < rings; i++) {
    const ip = Math.min(rings - 1, i + 1) * around;
    const im = Math.max(0, i - 1) * around;
    // Мышцы, которые вообще могут задеть это кольцо сетки.
    const row = i * around;
    const daRow = par[ip][0] - par[im][0];
    let saMin = Infinity;
    for (let j = 0; j < around; j += 4) saMin = Math.min(saMin, daRow > 1e-6 ? dist(met[ip + j], met[im + j]) / daRow : 1);
    const reach = 1.3 / Math.max(1e-3, saMin);
    const near = under.filter((m) => par[row][0] > m.a0 - m.wmax * reach && par[row][0] < m.a1 + m.wmax * reach);
    for (let j = 0; j < around; j++) {
      const v = i * around + j;
      const [pa, pb] = par[v];
      // Сколько единиц тела в единице координат: вдоль и по кругу.
      const da = par[ip + j][0] - par[im + j][0];
      const sa = da > 1e-6 ? dist(met[ip + j], met[im + j]) / da : 1;
      const sb = Math.max(0.2, dist(met[i * around + ((j + 1) % around)], met[i * around + ((j + around - 1) % around)]) / ((4 * PI) / around));
      let win: Ready | null = null;
      let second: Ready | null = null;
      let hit: Hit | null = null;
      let hit2: Hit | null = null;
      let h1 = 0;
      let h2 = 0;
      for (const m of near) {
        const r = evalMus(m, pa, pb, sa, sb);
        if (!r) continue;
        if (r.h > h1) {
          h2 = h1;
          second = win;
          hit2 = hit;
          h1 = r.h;
          win = m;
          hit = r;
        } else if (r.h > h2) {
          h2 = r.h;
          second = m;
          hit2 = r;
        }
      }
      let gap = h1 - h2;
      for (const m of over) {
        const r = evalMus(m, pa, pb, sa, sb);
        if (!r) continue;
        h1 = h1 * 0.94 + r.h;
        gap = r.h;
        win = m;
        second = null;
        hit = r;
        hit2 = null;
      }
      // Расстояние до границы с соседней мышцей: разность высот делим на её наклон.
      // Так бороздка везде одной ширины и без зубчиков.
      const d = hit ? gap / Math.max(0.05, Math.hypot(hit.gx - (hit2?.gx ?? 0), hit.gy - (hit2?.gy ?? 0))) : 0;
      // Части одной мышцы (грудь, трапеция) разделены мягче, чем разные мышцы.
      const soft = !!win && !!second && !!win.g && win.g === second.g && win.c === second.c;
      const thin = win ? Math.min(1, 0.45 + win.wmax * 0.45) : 1;
      const h = h1 * (1 - (win?.layer ? 0 : soft ? 0.1 : 0.42) * (1 - smooth(0, (soft ? 0.9 : 0.62) * thin, d)));
      const edge = smooth(0.05, 0.33 * thin, d);
      const k = hit ? (soft ? 0.72 + 0.28 * edge : edge) * hit.k : 0;
      const p = pos[v];
      out[v * 3] = p[0] + nrm.getX(v) * h;
      out[v * 3 + 1] = p[1] + nrm.getY(v) * h;
      out[v * 3 + 2] = p[2] + nrm.getZ(v) * h;
      const c = win ? cols[win.c] : tendon;
      // Лёгкое затемнение в глубине бороздки между мышцами.
      const ao = 1 - 0.2 * (1 - smooth(0, 0.4 * thin, d)) * smooth(0.2, 0.9, h1);
      col[v * 3] = (tendon.r + (c.r - tendon.r) * k) * ao;
      col[v * 3 + 1] = (tendon.g + (c.g - tendon.g) * k) * ao;
      col[v * 3 + 2] = (tendon.b + (c.b - tendon.b) * k) * ao;
      grp[v] = win?.g ? GROUPS.indexOf(win.g) : -1;
      mus[v] = k;
      fib[v] = hit ? hit.f : 0;
    }
  }
  // Полюс сетки — одна точка: без этого на макушке и на концах были бы щели.
  for (const i of [0, rings - 1]) {
    const c: P3 = [0, 0, 0];
    for (let j = 0; j < around; j++) for (let a = 0; a < 3; a++) c[a] += out[(i * around + j) * 3 + a] / around;
    for (let j = 0; j < around; j++) for (let a = 0; a < 3; a++) out[(i * around + j) * 3 + a] = c[a];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('grp', new Float32BufferAttribute(grp, 1));
  g.setAttribute('mus', new Float32BufferAttribute(mus, 1));
  g.setAttribute('fib', new Float32BufferAttribute(fib, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Склеивает части с одинаковым набором данных в одну геометрию. */
function merge(list: BufferGeometry[]): BufferGeometry {
  const g = new BufferGeometry();
  const total = list.reduce((n, x) => n + x.getAttribute('position').count, 0);
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['grp', 1], ['mus', 1], ['fib', 1]] as const) {
    const all = new Float32Array(total * size);
    let at = 0;
    for (const x of list) {
      const a = x.getAttribute(name).array;
      all.set(a, at);
      at += a.length;
    }
    g.setAttribute(name, new Float32BufferAttribute(all, size));
  }
  const idx: number[] = [];
  let base = 0;
  for (const x of list) {
    const ix = x.getIndex()!;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    base += x.getAttribute('position').count;
  }
  g.setIndex(idx);
  return g;
}

/** Гладкая капсула между двумя точками с разными радиусами: фаланга пальца. */
function phalanx(a: P3, b: P3, ra: number, rb: number): BufferGeometry {
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d) || 1e-3;
  const y: P3 = [d[0] / len, d[1] / len, d[2] / len];
  const h: P3 = Math.abs(y[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1];
  let z: P3 = [h[1] * y[2] - h[2] * y[1], h[2] * y[0] - h[0] * y[2], h[0] * y[1] - h[1] * y[0]];
  const zl = Math.hypot(...z);
  z = [z[0] / zl, z[1] / zl, z[2] / zl];
  const x: P3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const A = 12;
  const rows: [number, number][] = [];
  for (let k = 0; k <= 4; k++) rows.push([-ra * Math.cos((k / 4) * (PI / 2)), ra * Math.sin((k / 4) * (PI / 2))]);
  for (let k = 0; k <= 4; k++) rows.push([len + rb * Math.sin((k / 4) * (PI / 2)), rb * Math.cos((k / 4) * (PI / 2))]);
  const pos: P3[] = [];
  for (const [t, r] of rows) {
    for (let j = 0; j < A; j++) {
      const c = Math.cos((2 * PI * j) / A) * r;
      const s = Math.sin((2 * PI * j) / A) * r;
      pos.push([a[0] + y[0] * t + x[0] * c + z[0] * s, a[1] + y[1] * t + x[1] * c + z[1] * s, a[2] + y[2] * t + x[2] * c + z[2] * s]);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < A; j++) {
      const q = i * A + j;
      const qn = i * A + ((j + 1) % A);
      idx.push(q, q + A, qn, qn, q + A, qn + A);
    }
  }
  return plain(pos, idx, COL.tendon);
}

function plain(pos: P3[], idx: number[], hex: string): BufferGeometry {
  const c = color(hex);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos.flat(), 3));
  g.setAttribute('color', new Float32BufferAttribute(pos.flatMap(() => [c.r, c.g, c.b]), 3));
  g.setAttribute('grp', new Float32BufferAttribute(pos.map(() => -1), 1));
  g.setAttribute('mus', new Float32BufferAttribute(pos.map(() => 0), 1));
  g.setAttribute('fib', new Float32BufferAttribute(pos.map(() => 0), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- Мышцы корпуса ----------
// [t вдоль позвоночника, угол от середины груди]; ширины — в единицах тела.
function torsoMuscles(): Mus[] {
  const out: Mus[] = [];
  for (const s of [1, -1]) {
    const T = (pts: [number, number][]): [number, number][] => pts.map(([t, a]) => [t, s * a]);
    const B = (t: number, a: number): [number, number] => [t, s * a];
    // Большая грудная: нижняя, средняя и ключичная части веером сходятся к плечу.
    out.push({ g: 'chest', c: 'pink', h: 2.0, ends: [false, true], pts: T([[0.725, 0.36], [0.745, 0.76], [0.82, 1.3]]), w: [2.5, 2.7, 1.3] });
    out.push({ g: 'chest', c: 'pink', h: 1.9, ends: [false, true], pts: T([[0.815, 0.32], [0.82, 0.76], [0.845, 1.3]]), w: [2.2, 2.4, 1.3] });
    out.push({ g: 'chest', c: 'pink', h: 1.45, ends: [false, true], pts: T([[0.905, 0.28], [0.895, 0.75], [0.875, 1.28]]), w: [1.6, 1.8, 1.2] });
    // Прямая мышца живота: кубики.
    out.push({ g: 'abs', c: 'rose', h: 1.15, at: B(0.578, 0.235), hx: 1.72, hy: 1.62, p: 3.2 });
    out.push({ g: 'abs', c: 'rose', h: 1.2, at: B(0.47, 0.245), hx: 1.72, hy: 1.62, p: 3.2 });
    out.push({ g: 'abs', c: 'rose', h: 1.15, at: B(0.361, 0.245), hx: 1.72, hy: 1.65, p: 3.2 });
    out.push({ g: 'abs', c: 'rose', h: 1.0, pts: T([[0.262, 0.225], [0.15, 0.2], [-0.02, 0.1]]), w: [1.35, 1.25, 0.6] });
    // Наружная косая: зубцы сверху и широкая часть на боку.
    out.push({ g: 'obliques', c: 'lav', h: 1.35, ends: [false, false], pts: T([[0.47, 1.62], [0.33, 1.2], [0.17, 0.72]]), w: [1.7, 2.6, 1.1] });
    out.push({ g: 'obliques', c: 'lav', h: 1.2, ends: [false, false], pts: T([[0.55, 1.3], [0.45, 0.92], [0.37, 0.66]]), w: [1.0, 1.35, 0.6] });
    out.push({ g: 'obliques', c: 'lav', h: 1.1, ends: [false, false], pts: T([[0.31, 1.75], [0.2, 1.4], [0.1, 1.0]]), w: [1.4, 1.5, 0.8] });
    // Передняя зубчатая: пальцы под грудной.
    for (const [t, a] of [[0.7, 1.42], [0.64, 1.36], [0.58, 1.38]] as const) {
      out.push({ c: 'blue', h: 1.15, ends: [false, false], pts: T([[t + 0.045, a + 0.3], [t, a - 0.12], [t - 0.025, a - 0.36]]), w: [0.95, 0.95, 0.45] });
    }
    // Широчайшая: от поясницы веером к подмышке.
    out.push({ g: 'lats', c: 'blue', h: 1.5, ends: [false, true], pts: T([[0.26, PI - 0.62], [0.45, PI - 0.86], [0.64, 1.95], [0.8, 1.6]]), w: [1.6, 3.0, 2.7, 1.3] });
    // Трапеция ромбом: верх — к плечу, середина — поперёк, низ — клином вдоль позвоночника.
    out.push({ g: 'traps', c: 'pink', h: 1.5, ends: [false, true], pts: T([[0.985, PI - 0.24], [0.955, PI - 0.85], [0.92, PI - 1.4]]), w: [2.4, 1.8, 0.8] });
    out.push({ g: 'traps', c: 'pink', h: 1.35, ends: [false, true], pts: T([[0.87, PI - 0.08], [0.877, PI - 0.55], [0.9, PI - 1.2]]), w: [2.0, 1.7, 0.7] });
    out.push({ g: 'traps', c: 'pink', h: 1.3, ends: [true, false], pts: T([[0.42, PI - 0.05], [0.62, PI - 0.16], [0.79, PI - 0.3]]), w: [0.4, 1.35, 2.2] });
    // Лопатка: подостная, малая и большая круглые.
    out.push({ g: 'rearDelt', c: 'lav', h: 1.4, ends: [false, true], pts: T([[0.73, PI - 0.66], [0.79, PI - 1.0], [0.84, PI - 1.36]]), w: [1.3, 1.45, 0.7] });
    out.push({ g: 'rearDelt', c: 'mint', h: 1.35, ends: [false, true], pts: T([[0.66, PI - 0.85], [0.72, PI - 1.15], [0.8, PI - 1.45]]), w: [0.95, 1.05, 0.7] });
    // Разгибатели спины.
    out.push({ g: 'lowerBack', c: 'sand', h: 1.35, pts: T([[0.1, PI - 0.2], [0.27, PI - 0.27], [0.5, PI - 0.24]]), w: [0.9, 1.35, 0.7] });
    // Ягодичные.
    out.push({ g: 'glutes', c: 'rose', h: 2.9, ends: [false, true], pts: T([[0.06, PI - 0.42], [-0.05, PI - 0.72], [-0.17, PI - 1.15]]), w: [2.4, 3.5, 2.2] });
    out.push({ g: 'glutes', c: 'lav', h: 1.6, ends: [false, true], pts: T([[0.17, PI - 0.9], [0.09, PI - 1.35], [-0.06, PI - 1.6]]), w: [1.5, 2.2, 1.0] });
    // Напрягатель широкой фасции у таза.
    out.push({ c: 'mint', h: 1.1, pts: T([[0.12, 1.25], [0, 1.2], [-0.14, 1.25]]), w: [0.8, 1.3, 1.2] });
  }
  return out;
}

// ---------- Мышцы рук, ног, шеи ----------
// [расстояние вдоль кости, градусы от «наружу» к «вперёд»].
const deg = (ms: Mus[]): Mus[] =>
  ms.map((m) => ({
    ...m,
    pts: m.pts?.map(([y, a]): [number, number] => [y, a * D]),
    at: m.at ? ([m.at[0], m.at[1] * D] as [number, number]) : undefined,
  }));

const UPPER = deg([
  // Дельта: три пучка сходятся к середине плеча.
  { g: 'frontDelt', c: 'pink', h: 2.0, ends: [false, true], pts: [[-1.9, 100], [2.6, 66], [8.6, 14]], w: [1.5, 1.75, 0.45] },
  { g: 'sideDelt', c: 'pink', h: 2.2, ends: [false, true], pts: [[-2.2, 0], [2.8, 0], [9.0, 0]], w: [1.6, 1.85, 0.5] },
  { g: 'rearDelt', c: 'pink', h: 2.0, ends: [false, true], pts: [[-1.9, -100], [2.6, -66], [8.6, -14]], w: [1.5, 1.75, 0.45] },
  // Бицепс: короткая и длинная головки.
  { g: 'biceps', c: 'lav', h: 1.95, pts: [[3.2, 122], [9.6, 116], [15.2, 94]], w: [0.7, 1.35, 0.5] },
  { g: 'biceps', c: 'lav', h: 1.95, pts: [[3.2, 80], [9.6, 72], [15.2, 88]], w: [0.7, 1.3, 0.5] },
  // Плечевая — снаружи, под бицепсом.
  { g: 'biceps', c: 'blue', h: 1.3, pts: [[8.2, 22], [12, 24], [15.6, 50]], w: [0.55, 1.05, 0.6] },
  { c: 'blue', h: 1.0, pts: [[0.6, 160], [8.2, 158]], w: [0.9, 0.5] },
  // Трицепс: длинная, наружная и внутренняя головки.
  { g: 'triceps', c: 'mint', h: 1.95, pts: [[0.6, -150], [7, -132], [13.4, -100]], w: [1.0, 1.75, 0.55] },
  { g: 'triceps', c: 'blue', h: 1.85, pts: [[4.2, -46], [8.6, -56], [13.4, -82]], w: [0.6, 1.5, 0.55] },
  { g: 'triceps', c: 'rose', h: 1.2, pts: [[9.4, 184], [12.4, 190], [15.4, 210]], w: [0.6, 0.95, 0.5] },
]);

const FORE = deg([
  { g: 'forearms', c: 'mint', h: 1.6, pts: [[-2, 34], [3.8, 48], [11, 62]], w: [0.8, 1.25, 0.35] },
  { g: 'forearms', c: 'blue', h: 1.35, pts: [[-1, 4], [4.4, 2], [11.6, -10]], w: [0.7, 0.95, 0.3] },
  { g: 'forearms', c: 'pink', h: 1.35, pts: [[-0.4, -36], [5, -42], [12.6, -58]], w: [0.65, 0.95, 0.35] },
  { g: 'forearms', c: 'mint', h: 1.25, pts: [[-0.2, -84], [5.6, -88], [12.4, -100]], w: [0.65, 0.9, 0.3] },
  { g: 'forearms', c: 'rose', h: 1.45, pts: [[0, 128], [5, 100], [11.4, 84]], w: [0.75, 1.05, 0.3] },
  { g: 'forearms', c: 'lav', h: 1.4, pts: [[-0.2, 150], [5.4, 138], [12, 116]], w: [0.7, 1.05, 0.32] },
  { g: 'forearms', c: 'blue', h: 1.4, pts: [[-0.2, 188], [5.6, 186], [12.6, 168]], w: [0.75, 1.1, 0.35] },
  { g: 'forearms', c: 'sand', h: 1.1, pts: [[0.2, 228], [5.6, 228], [12, 214]], w: [0.55, 0.8, 0.3] },
  // Разгибатели большого пальца — наискосок у запястья.
  { g: 'forearms', c: 'lav', h: 0.9, pts: [[8.6, -36], [11, -10], [13.8, 26]], w: [0.35, 0.55, 0.3] },
]);

const THIGH = deg([
  // Квадрицепс.
  { g: 'quads', c: 'rose', h: 2.25, pts: [[0, 84], [9.5, 88], [20.8, 90]], w: [0.8, 1.95, 0.6] },
  { g: 'quads', c: 'mint', h: 2.25, pts: [[1.5, 22], [11.5, 28], [21.6, 58]], w: [1.3, 2.5, 0.8] },
  { g: 'quads', c: 'lav', h: 2.3, pts: [[8.5, 142], [16.4, 140], [22.4, 122]], w: [0.6, 2.0, 1.2] },
  // Приводящие и тонкая.
  { c: 'blue', h: 1.9, pts: [[0, 142], [5.2, 154], [12.5, 170]], w: [1.6, 1.9, 0.6] },
  { c: 'pink', h: 1.6, pts: [[0.4, 186], [6, 190], [14, 190]], w: [1.4, 1.5, 0.5] },
  { c: 'lav', h: 1.4, pts: [[0.4, 214], [11, 206], [22.6, 196]], w: [0.8, 0.95, 0.4] },
  // Задняя поверхность.
  { g: 'hamstrings', c: 'pink', h: 2.1, pts: [[2.5, -84], [11.5, -62], [21.8, -34]], w: [1.0, 1.95, 0.6] },
  { g: 'hamstrings', c: 'mint', h: 2.1, pts: [[2.5, -100], [11.5, -106], [21.8, -138]], w: [1.0, 1.75, 0.5] },
  { g: 'hamstrings', c: 'lav', h: 1.8, pts: [[7, -140], [14, -146], [22, -150]], w: [0.7, 1.4, 0.6] },
  // Подвздошно-большеберцовый тракт — светлая лента снаружи.
  { c: 'white', h: 1.25, pts: [[2, -14], [12, -16], [23.5, 0]], w: [1.0, 0.9, 0.7] },
  // Портняжная — лентой наискосок к внутренней стороне колена.
  { c: 'sand', h: 2.7, tight: true, pts: [[-1.5, 46], [6, 104], [14, 158], [23.4, 176]], w: [0.75, 1.15, 1.1, 0.7] },
]);

const SHIN = deg([
  { g: 'calves', c: 'pink', h: 2.5, pts: [[-1, -122], [5, -128], [11.4, -114]], w: [1.0, 1.85, 0.75] },
  { g: 'calves', c: 'lav', h: 2.3, pts: [[-1, -60], [4.6, -54], [10.4, -70]], w: [1.0, 1.75, 0.7] },
  { g: 'calves', c: 'blue', h: 1.45, pts: [[6, -22], [12, -40], [17.4, -76]], w: [0.7, 1.15, 0.4] },
  { g: 'calves', c: 'blue', h: 1.45, pts: [[5.4, -170], [12, -150], [17.4, -106]], w: [0.7, 1.15, 0.4] },
  // Ахиллово сухожилие.
  { c: 'white', h: 0.95, pts: [[10.5, -92], [17, -90], [23.5, -90]], w: [0.9, 0.5, 0.75] },
  { c: 'mint', h: 1.6, pts: [[1, 70], [7, 66], [17.6, 92]], w: [0.8, 1.2, 0.3] },
  { c: 'rose', h: 1.35, pts: [[1.6, 34], [8.5, 30], [18, 58]], w: [0.55, 0.85, 0.3] },
  { c: 'sand', h: 1.35, pts: [[1.2, 0], [9, -6], [18.4, -22]], w: [0.65, 0.9, 0.35] },
  // Большеберцовая кость спереди и связка надколенника.
  { c: 'white', h: 0.7, pts: [[2.4, 108], [12, 118], [22, 136]], w: [0.75, 0.85, 0.7] },
  { c: 'white', h: 1.0, pts: [[-1.8, 90], [2.6, 92]], w: [1.25, 0.6] },
]);

function neckMuscles(): Mus[] {
  const out: Mus[] = [];
  for (const s of [1, -1]) {
    const A = (a: number) => (s > 0 ? a : 180 - a);
    out.push({ c: 'blue', h: 1.35, pts: [[0.4, A(76)], [4, A(44)], [8.6, A(-6)]], w: [0.5, 0.95, 0.9] });
    out.push({ c: 'lav', h: 0.9, pts: [[1, A(18)], [5, A(8)]], w: [0.9, 0.7] });
    out.push({ c: 'rose', h: 0.7, pts: [[1.6, A(84)], [7, A(78)]], w: [0.45, 0.55] });
    out.push({ g: 'traps', c: 'pink', h: 1.3, ends: [false, true], pts: [[-1, A(-40)], [4, A(-62)], [9, A(-74)]], w: [1.7, 1.35, 0.9] });
  }
  return deg(out);
}

// ---------- Голова ----------
/** Рельеф лица: [поворот, наклон, ширина, высота, выпуклость]. */
const FACE: [number, number, number, number, number][] = [
  [0, 0.02, 0.07, 0.12, 0.55],
  [0, -0.15, 0.085, 0.11, 1.15],
  [0, -0.245, 0.1, 0.05, 0.75],
  ...[1, -1].flatMap((s): [number, number, number, number, number][] => [
    [s * 0.12, -0.255, 0.055, 0.045, 0.45],
    [s * 0.3, 0.15, 0.2, 0.06, 0.5],
    [s * 0.33, 0, 0.15, 0.085, -0.85],
    [s * 0.33, 0, 0.09, 0.055, 0.6],
    [s * 0.68, -0.15, 0.18, 0.09, 0.5],
    [s * 1.0, -0.62, 0.22, 0.14, 0.45],
    [s * 0.55, -0.42, 0.15, 0.14, -0.35],
  ]),
  [0, -0.47, 0.26, 0.16, 0.5],
  [0, -0.425, 0.14, 0.035, 0.3],
  [0, -0.475, 0.17, 0.024, -0.38],
  [0, -0.525, 0.12, 0.035, 0.32],
  [0, -0.61, 0.15, 0.04, -0.25],
  [0, -0.76, 0.19, 0.1, 0.85],
];

function headBase(): Base {
  const NV = 96;
  const NU = 112;
  const pos: P3[] = [];
  const met: P3[] = [];
  const par: [number, number][] = [];
  for (let i = 0; i <= NV; i++) {
    const v = -PI / 2 + (PI * i) / NV;
    for (let j = 0; j < NU; j++) {
      const u = -PI + (2 * PI * j) / NU;
      const d: P3 = [Math.cos(v) * Math.sin(u), Math.sin(v), Math.cos(v) * Math.cos(u)];
      // Челюсть сужается к подбородку, затылок чуть шире лица.
      const front = smooth(-0.5, 0.5, d[2]);
      const jaw = 1 - 0.2 * smooth(-0.05, -0.8, d[1]) * front;
      const p: P3 = [d[0] * (5.1 + 0.35 * smooth(0.3, -0.7, d[2])) * jaw, d[1] * 6.5, d[2] * (d[2] > 0 ? 5.7 : 6.2)];
      met.push(p);
      let b = 0;
      for (const [cu, cv, su, sv, a] of FACE) b += a * Math.exp(-(((u - cu) / su) ** 2) - ((v - cv) / sv) ** 2);
      const l = Math.hypot(...p);
      pos.push([p[0] * (1 + b / l), p[1] * (1 + b / l) + 0.3, p[2] * (1 + b / l) - 0.2]);
      par.push([v, u]);
    }
  }
  return { rings: NV + 1, around: NU, pos, par, met };
}

function headMuscles(): Mus[] {
  const out: Mus[] = [
    // rot: PI / 2 — волокна поперёк, поэтому hx здесь высота, а hy ширина.
    { c: 'pink', h: 0.24, at: [-0.475, 0], hx: 1.05, hy: 1.75, rot: PI / 2 },
    { c: 'rose', h: 0.14, layer: true, at: [-0.475, 0], hx: 1.0, hy: 0.5 },
    { c: 'pink', h: 0.2, at: [-0.76, 0], hx: 1.05, hy: 0.7 },
    { c: 'sand', h: 0.2, at: [-0.08, 0], hx: 0.62, hy: 1.25 },
  ];
  for (const s of [1, -1]) {
    const T = (pts: [number, number][]): [number, number][] => pts.map(([v, u]) => [v, s * u]);
    out.push({ c: 'rose', h: 0.4, pts: T([[0.24, 0.3], [0.5, 0.32], [0.86, 0.3]]), w: [1.35, 1.5, 0.9] });
    out.push({ c: 'mint', h: 0.6, pts: T([[-0.08, 1.02], [0.3, 1.32], [0.52, 1.62]]), w: [0.8, 2.0, 1.4] });
    out.push({ c: 'pink', h: 0.3, at: [0.0, s * 0.35], hx: 1.5, hy: 1.1 });
    out.push({ c: 'white', h: 0.16, layer: true, at: [0.0, s * 0.33], hx: 0.72, hy: 0.36 });
    out.push({ c: 'rose', h: 0.34, pts: T([[-0.17, 0.78], [-0.4, 0.42]]), w: [0.6, 0.45] });
    out.push({ c: 'blue', h: 0.7, pts: T([[-0.2, 0.96], [-0.42, 1.02], [-0.7, 1.05]]), w: [0.75, 1.1, 0.9] });
    out.push({ c: 'sand', h: 0.26, at: [-0.46, s * 0.62], hx: 0.95, hy: 0.85, rot: PI / 2 });
    out.push({ c: 'pink', h: 0.45, ends: [false, true], pts: T([[-1.0, PI - 0.5], [-0.5, PI - 0.36], [-0.12, PI - 0.34]]), w: [1.8, 1.7, 1.2] });
    out.push({ c: 'blue', h: 0.5, pts: T([[-0.65, PI - 0.9], [-0.3, 1.9]]), w: [1.2, 0.8] });
  }
  return out;
}

function ear(s: number): BufferGeometry {
  // Раковина: сплюснутый овал с валиком по краю.
  const NR = 10;
  const NA = 28;
  const pos: P3[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= NR; i++) {
    const r = i / NR;
    const lift = 0.35 + 0.75 * smooth(0.45, 0.85, r) - 1.3 * smooth(0.88, 1, r);
    for (let j = 0; j < NA; j++) {
      const a = (2 * PI * j) / NA;
      const drop = Math.sin(a) < 0 ? 0.82 : 1;
      pos.push([s * (5.0 + lift + 0.25 * r * (Math.cos(a) < 0 ? 1 : 0)), -0.5 + 1.65 * r * Math.sin(a) + 0.15, -0.35 + 1.05 * r * Math.cos(a) * drop]);
    }
  }
  for (let i = 0; i < NR; i++) {
    for (let j = 0; j < NA; j++) {
      const q = i * NA + j;
      const qn = i * NA + ((j + 1) % NA);
      if (s > 0) idx.push(q, qn, q + NA, qn, qn + NA, q + NA);
      else idx.push(q, q + NA, qn, qn, q + NA, qn + NA);
    }
  }
  return plain(pos, idx, COL.tendon);
}

// ---------- Кисть и стопа ----------
/** Точка хвата в системе кисти: сюда ложится рукоятка. */
export const GRIP: P3 = [0, 3.55, 1.15];

/** Кисть: +Y к пальцам, +Z — ладонь, +X — большой палец. curl 0 — раскрыта, 1 — кулак. */
function handGeo(curl: number): BufferGeometry {
  const palm = sculpt(
    flatBase(0.1, 3.9, 0.7, 0.45, [[0, 1.2], [0.5, 1.75], [1, 1.85]], [[0, 0.8], [1, 0.62]], [[0, 0.85], [1, 0.62]], 56),
    deg([
      { c: 'pink', h: 0.55, pts: [[0.4, 60], [2.6, 26]], w: [0.7, 0.75] },
      { c: 'lav', h: 0.45, pts: [[0.5, 128], [2.9, 150]], w: [0.6, 0.6] },
      { c: 'mint', h: 0.3, pts: [[1.4, -14], [3.4, -30]], w: [0.4, 0.4] },
      ...[-48, -76, -104, -132].map((a): Mus => ({ c: 'white', h: 0.24, pts: [[0.2, -90 + (a + 90) * 0.4], [4, a]], w: [0.2, 0.24] })),
    ]),
  );
  const parts = [palm];
  const X = [1.38, 0.48, -0.44, -1.3];
  const BY = [3.9, 4.15, 4.0, 3.65];
  const L = [3.3, 3.7, 3.4, 2.7];
  const R = [0.44, 0.45, 0.43, 0.38];
  const bend = [8 + 74 * curl, 10 + 84 * curl, 8 + 62 * curl];
  for (let f = 0; f < 4; f++) {
    let p: P3 = [X[f], BY[f] - 0.2, 0];
    let a = 0;
    const spread = (1 - curl) * X[f] * 0.07;
    [0.46, 0.31, 0.23].forEach((k, j) => {
      a += bend[j] * D;
      const l = L[f] * k;
      const q: P3 = [p[0] + spread * l, p[1] + Math.cos(a) * l, p[2] + Math.sin(a) * l];
      parts.push(phalanx(p, q, R[f] * (1 - j * 0.09), R[f] * (0.93 - j * 0.09)));
      p = q;
    });
  }
  const mix = (a: P3, b: P3): P3 => [a[0] + (b[0] - a[0]) * curl, a[1] + (b[1] - a[1]) * curl, a[2] + (b[2] - a[2]) * curl];
  const t0 = mix([1.15, 1.0, 0.3], [1.15, 1.1, 0.5]);
  const t1 = mix([2.15, 2.5, 0.65], [1.95, 2.5, 1.55]);
  const t2 = mix([2.6, 3.7, 0.8], [1.5, 3.5, 2.35]);
  const t3 = mix([2.75, 4.6, 0.85], [0.5, 3.9, 2.55]);
  parts.push(phalanx(t0, t1, 0.62, 0.5), phalanx(t1, t2, 0.5, 0.44), phalanx(t2, t3, 0.43, 0.35));
  return merge(parts);
}

/** Стопа: +Y к носку, +Z — подъём, +X — наружу. Начало — под щиколоткой. */
function footGeo(): BufferGeometry {
  const body = sculpt(
    flatBase(-1.7, 8.3, 1.7, 0.8, [[0, 1.5], [0.25, 1.45], [0.6, 1.85], [1, 2.05]], [[0, 1.7], [0.2, 2.2], [0.45, 1.5], [0.75, 0.55], [1, 0.05]], [[0, 2], [0.4, 1.75], [0.7, 1.9], [1, 1.9]], 64),
    deg([
      { c: 'mint', h: 0.5, pts: [[1.4, 24], [4.6, 40]], w: [0.75, 0.55] },
      { c: 'lav', h: 0.45, pts: [[-1.2, 196], [3, 192], [6.6, 196]], w: [0.75, 0.7, 0.4] },
      { c: 'blue', h: 0.4, pts: [[-1.2, -16], [3, -12], [6.6, -14]], w: [0.65, 0.6, 0.35] },
      { c: 'white', h: 0.32, pts: [[1.6, 96], [5, 122], [8.3, 146]], w: [0.32, 0.28, 0.28] },
      { c: 'white', h: 0.26, pts: [[1.8, 90], [5, 98], [8.3, 108]], w: [0.22, 0.2, 0.22] },
      { c: 'white', h: 0.26, pts: [[1.8, 86], [5, 80], [8.3, 76]], w: [0.22, 0.2, 0.22] },
      { c: 'white', h: 0.26, pts: [[1.8, 82], [5, 62], [8.2, 46]], w: [0.22, 0.2, 0.22] },
    ]),
  );
  const toes: [number, number, number][] = [[-1.4, 11.0, 0.66], [-0.4, 11.0, 0.46], [0.4, 10.6, 0.44], [1.1, 10.1, 0.42], [1.7, 9.5, 0.4]];
  return merge([
    body,
    ...toes.flatMap(([x, end, r]) => {
      const m: P3 = [x, 8.2 + (end - 8.2) * 0.55, -0.85];
      return [phalanx([x * 0.95, 7.9, -0.95], m, r * 1.05, r), phalanx(m, [x * 1.02, end - r, -1.9 + r], r, r * 0.92)];
    }),
  ]);
}

export interface Anatomy {
  torso: BufferGeometry;
  neck: BufferGeometry;
  head: BufferGeometry;
  upper: BufferGeometry;
  fore: BufferGeometry;
  thigh: BufferGeometry;
  shin: BufferGeometry;
  foot: BufferGeometry;
  handOpen: BufferGeometry;
  handFist: BufferGeometry;
}

const WIDE = 1.28;

/** Всё тело по частям, каждая часть в своей системе координат. */
export function buildAnatomy(): Anatomy {
  return {
    torso: sculpt(torsoBase(160), torsoMuscles(), WIDE),
    neck: sculpt(limbBase(LIMB.neck, NECK_LEN, 72), neckMuscles(), WIDE),
    head: merge([sculpt(headBase(), headMuscles()), ear(1), ear(-1)]),
    upper: sculpt(limbBase(LIMB.upper, BONE.upper, 80), UPPER, WIDE),
    fore: sculpt(limbBase(LIMB.fore, BONE.fore, 76), FORE, WIDE),
    thigh: sculpt(limbBase(LIMB.thigh, BONE.thigh, 104), THIGH, WIDE),
    shin: sculpt(limbBase(LIMB.shin, BONE.shin, 88), SHIN, WIDE),
    foot: footGeo(),
    handOpen: handGeo(0),
    handFist: handGeo(1),
  };
}
