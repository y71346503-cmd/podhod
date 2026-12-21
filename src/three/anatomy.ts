// Анатомический атлет, как учебная фигура: под мышцами светлые сухожилия и фасции,
// сверху отдельные мышцы пастельных цветов. Каждая мышца — выпуклая «подушка»,
// натянутая на поверхность тела. Между мышцами остаются светлые бороздки.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { BONE } from '../logic/rig';
import type { P3 } from './body';

export type Prof = [number, number][];

/** Плавная кривая через точки профиля (Катмулл — Ром). */
export function interp(p: Prof, t: number): number {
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

// Корпус: полуширина, глубина спереди (грудь, живот) и сзади (лопатки, ягодицы) вдоль позвоночника.
export const TW: Prof = [[-0.16, 5.6], [-0.08, 7.2], [0.05, 8.2], [0.3, 7.1], [0.6, 8.3], [0.8, 10.1], [0.9, 10.1], [0.97, 6], [1, 3.4]];
export const TF: Prof = [[-0.16, 2.6], [-0.08, 3.6], [0.05, 5], [0.3, 5], [0.55, 5.1], [0.75, 6.3], [0.9, 5.2], [1, 2.9]];
export const TB: Prof = [[-0.16, 3.2], [-0.08, 4.6], [0.02, 6.1], [0.2, 4.9], [0.45, 4.4], [0.7, 5.6], [0.88, 5.3], [1, 2.9]];
/** Корпус под мышцами тоньше: объём возвращают сами мышцы. */
export const TORSO_GROW = -0.8;

/** Основа рук, ног и шеи под мышцами: радиус вдоль кости. */
export const LIMB = {
  upper: [[0, 2.55], [0.4, 2.3], [1, 1.95]] as Prof,
  fore: [[0, 2.1], [0.25, 2.15], [1, 1.45]] as Prof,
  thigh: [[0, 3.7], [0.45, 3.3], [1, 2.6]] as Prof,
  shin: [[0, 2.6], [0.25, 2.7], [0.7, 1.95], [1, 1.7]] as Prof,
  neck: [[0, 2.4], [1, 2.2]] as Prof,
};
export const NECK_LEN = BONE.neck + 2;

/** Пастельные цвета мышц, как на учебной анатомической модели. */
export const MCOL = {
  pink: '#eba193',
  rose: '#de8797',
  lav: '#aa96de',
  mint: '#9bd497',
  blue: '#95a8e4',
  sand: '#ebc48f',
};
type MCol = keyof typeof MCOL;

interface Def {
  c: MCol;
  /** Высота подушки над основой */
  h: number;
  /** (u вдоль волокон, v поперёк) → координаты на поверхности */
  at: (u: number, v: number) => [number, number];
  /** Где мышца толще всего по длине, 0..1 */
  peak?: number;
  /** Наклон волокон, радианы */
  fib?: number;
  nu?: number;
  nv?: number;
}

type Surf = (a: number, b: number) => P3;

const PI = Math.PI;
const L = (a: number, b: number, t: number) => a + (b - a) * t;

/** Точка корпуса: t вдоль позвоночника, a — угол от середины груди в сторону +x (π — середина спины). */
function torsoSurf(t: number, a: number): P3 {
  const th = PI / 2 - a;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const w = interp(TW, t) + TORSO_GROW;
  const f = interp(TF, t) + TORSO_GROW;
  const b = interp(TB, t) + TORSO_GROW;
  return [w * Math.sign(c) * Math.abs(c) ** 0.88, t * BONE.spine, (s >= 0 ? f : b) * s];
}

/** Точка руки, ноги или шеи: y вдоль кости, угол в градусах от +x (наружу) к +z (вперёд). */
function limbSurf(prof: Prof, len: number): Surf {
  const r0 = prof[0][1];
  const r1 = prof[prof.length - 1][1];
  return (y, deg) => {
    let r: number;
    if (y < 0) r = r0 * Math.sqrt(Math.max(0, 1 - (y / r0) ** 2));
    else if (y > len) r = r1 * Math.sqrt(Math.max(0, 1 - ((y - len) / r1) ** 2));
    else r = interp(prof, y / len);
    const ph = (deg * PI) / 180;
    return [r * Math.cos(ph), y, r * Math.sin(ph)];
  };
}

// ---------- Сборка подушек ----------
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface Acc {
  pos: number[];
  uv: number[];
  col: number[];
  idx: number[];
}
/** Ширина текстуры волокон в единицах тела. */
const TEX = 12;

function addPatch(acc: Acc, S: Surf, axisLo: number, axisHi: number, d: Def) {
  const nu = d.nu ?? 14;
  const nv = d.nv ?? 8;
  const peak = d.peak ?? 0.5;
  const base = acc.pos.length / 3;
  const P: P3[] = [];
  // «Наружу» — от оси кости или позвоночника.
  const out = (p: P3): P3 => {
    const o = sub(p, [0, Math.min(axisHi, Math.max(axisLo, p[1])), 0]);
    return Math.hypot(o[0], o[1], o[2]) < 1e-9 ? [0, p[1] < axisLo ? -1 : 1, 0] : o;
  };
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const u = i / nu;
      const v = j / nv;
      const [a, b] = d.at(u, v);
      const p = S(a, b);
      const e = 1e-3;
      let n = cross(sub(S(a + e, b), p), sub(S(a, b + e), p));
      const o = out(p);
      n = Math.hypot(...n) < 1e-12 ? unit(o) : unit(n);
      if (dot(n, o) < 0) n = [-n[0], -n[1], -n[2]];
      const edge = i === 0 || i === nu || j === 0 || j === nv;
      const su = u < peak ? u / peak : (1 - u) / (1 - peak);
      // Край уходит под основу, середина выпуклая: получается отдельная мышца с бороздкой вокруг.
      const h = edge ? -0.08 : 0.08 + d.h * Math.sin((su * PI) / 2) ** 0.5 * Math.sin(v * PI) ** 0.42;
      P.push([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]);
    }
  }
  const at = (i: number, j: number) => P[i * (nv + 1) + j];
  const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let lu = 0;
  for (let i = 0; i < nu; i++) lu += dist(at(i, nv >> 1), at(i + 1, nv >> 1));
  let lv = 0;
  for (let j = 0; j < nv; j++) lv += dist(at(nu >> 1, j), at(nu >> 1, j + 1));
  const cf = Math.cos(d.fib ?? 0);
  const sf = Math.sin(d.fib ?? 0);
  const col = new Color(MCOL[d.c]);
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const p = at(i, j);
      acc.pos.push(p[0], p[1], p[2]);
      const x = ((j / nv) * lv) / TEX;
      const y = ((i / nu) * lu) / TEX;
      acc.uv.push(x * cf - y * sf, x * sf + y * cf);
      acc.col.push(col.r, col.g, col.b);
    }
  }
  // Треугольники наружу: проверяем по середине подушки.
  const i0 = nu >> 1;
  const j0 = nv >> 1;
  const fn = cross(sub(at(i0 + 1, j0), at(i0, j0)), sub(at(i0, j0 + 1), at(i0, j0)));
  const flip = dot(fn, out(at(i0, j0))) < 0;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = base + i * (nv + 1) + j;
      const b = a + nv + 1;
      const c = a + 1;
      const dd = b + 1;
      if (flip) acc.idx.push(a, c, b, c, dd, b);
      else acc.idx.push(a, b, c, c, b, dd);
    }
  }
}

/** Все мышцы одной части тела — одна геометрия (цвет в вершинах): меньше работы видеокарте. */
function build(S: Surf, axisLo: number, axisHi: number, defs: Def[]): BufferGeometry {
  const a: Acc = { pos: [], uv: [], col: [], idx: [] };
  for (const d of defs) addPatch(a, S, axisLo, axisHi, d);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(a.pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(a.uv, 2));
  geo.setAttribute('color', new Float32BufferAttribute(a.col, 3));
  geo.setIndex(a.idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------- Мышцы ----------
const TRAP: Prof = [[0.42, 0.1], [0.6, 0.55], [0.8, 0.95], [0.92, 1.3], [1, 1.45]];

function torsoDefs(): Def[] {
  const out: Def[] = [];
  for (const s of [1, -1]) {
    const A = (a: number) => s * a;
    // Большая грудная: волокна от грудины к плечу.
    out.push({ c: 'pink', h: 1.4, peak: 0.42, nu: 16, nv: 10, at: (u, v) => [L(0.655 + 0.13 * u ** 1.6, 0.935 - 0.045 * u, v), A(0.07 + 1.13 * u)] });
    // Прямая мышца живота: четыре ряда, между ними светлые сухожилия.
    const rows: [number, number][] = [[0.548, 0.645], [0.437, 0.53], [0.326, 0.419], [0.085, 0.308]];
    rows.forEach(([t0, t1], k) =>
      out.push({
        c: 'rose',
        h: k === 3 ? 0.85 : 0.95,
        nu: 9,
        nv: 7,
        at: (u, v) => [L(t0, t1, u), A(L(0.045, k === 3 ? L(0.24, 0.36, Math.min(1, u * 1.6)) : 0.36, v))],
      }),
    );
    // Наружная косая: волокна вниз и вперёд.
    out.push({ c: 'lav', h: 0.95, fib: 0.6 * s, nu: 12, nv: 10, at: (u, v) => [L(0.12, 0.54, u), A(L(L(0.42, 0.46, u), L(1.2, 1.5, u), v))] });
    // Передняя зубчатая: три «пальца» на боку под грудной.
    for (const t0 of [0.572, 0.642, 0.712]) {
      out.push({ c: 'blue', h: 0.7, fib: -0.35 * s, nu: 8, nv: 5, at: (u, v) => [L(t0, t0 + 0.052, v) - 0.025 * (1 - u), A(L(1.08, 1.47, u))] });
    }
    // Трапеция: ромб на спине и скат от шеи к плечу.
    out.push({ c: 'pink', h: 1.0, peak: 0.72, nu: 16, nv: 9, at: (u, v) => {
      const t = L(0.42, 1, u);
      return [t, A(PI - L(0.035, interp(TRAP, t), v))];
    } });
    // Подостная и большая круглая: на лопатке.
    out.push({ c: 'lav', h: 0.8, fib: 0.5 * s, nu: 10, nv: 8, at: (u, v) => {
      const t = L(0.72, 0.84, u);
      return [t, A(PI - L(interp(TRAP, t) + 0.06, 1.42, v))];
    } });
    // Широчайшая: от поясницы веером к подмышке.
    out.push({ c: 'blue', h: 1.05, peak: 0.6, nu: 14, nv: 10, at: (u, v) => [
      L(L(0.2, 0.46, v), L(0.69, 0.76, v), u),
      A(L(L(PI - 0.44, PI - 0.54, v), L(1.5, 1.6, v), u)),
    ] });
    // Разгибатели спины: два валика вдоль позвоночника.
    out.push({ c: 'sand', h: 0.95, nu: 12, nv: 6, at: (u, v) => [L(0.14, 0.42, u), A(PI - L(0.05, 0.36, v))] });
    // Ягодичные: большая и средняя.
    out.push({ c: 'rose', h: 1.75, peak: 0.42, fib: 0.6 * s, nu: 14, nv: 10, at: (u, v) => [L(-0.155, 0.125, u), A(PI - L(0.045, 1.12, v))] });
    out.push({ c: 'lav', h: 0.9, fib: -0.3 * s, nu: 9, nv: 7, at: (u, v) => [L(0.07, 0.2, u), A(L(1.25, 1.95, v))] });
  }
  return out;
}

function neckDefs(): Def[] {
  const out: Def[] = [];
  for (const s of [1, -1]) {
    const P = (deg: number) => (s > 0 ? deg : 180 - deg);
    // Грудино-ключично-сосцевидная: от грудины за ухо.
    out.push({ c: 'blue', h: 0.9, nu: 12, nv: 5, at: (u, v) => {
      const c = L(76, -14, u);
      const w = L(11, 14, u);
      return [L(1.2, 7, u), P(c + L(-w, w, v))];
    } });
    // Верх трапеции на затылке.
    out.push({ c: 'pink', h: 0.7, nu: 10, nv: 6, at: (u, v) => [L(0.6, 6.5, u), P(L(-86, -32, v))] });
  }
  return out;
}

// У рук и ног +x — наружная сторона, +z — передняя (бицепс, квадрицепс, носок).
const UPPER: Def[] = [
  // Дельта: три пучка, сходятся к середине плеча.
  { c: 'pink', h: 1.7, peak: 0.3, nu: 14, nv: 8, at: (u, v) => [L(-2.3, 8.4, u), L(L(36, 128, v), L(9, 21, v), u ** 0.8)] },
  { c: 'pink', h: 1.85, peak: 0.3, nu: 14, nv: 8, at: (u, v) => [L(-2.4, 8.6, u), L(L(-30, 30, v), L(-5, 5, v), u ** 0.8)] },
  { c: 'pink', h: 1.7, peak: 0.3, nu: 14, nv: 8, at: (u, v) => [L(-2.3, 8.4, u), L(L(-128, -36, v), L(-21, -9, v), u ** 0.8)] },
  // Бицепс спереди.
  { c: 'lav', h: 1.55, peak: 0.55, nu: 14, nv: 8, at: (u, v) => {
    const w = 10 + 32 * Math.sin(PI * u) ** 0.5;
    return [L(4.2, 15, u), 96 + L(-w, w, v)];
  } },
  // Плечевая — снаружи между бицепсом и трицепсом.
  { c: 'blue', h: 0.95, nu: 10, nv: 5, at: (u, v) => [L(8.6, 14.8, u), L(16, 50, v)] },
  // Клювовидно-плечевая — с внутренней стороны.
  { c: 'blue', h: 0.85, nu: 10, nv: 5, at: (u, v) => [L(2.5, 9.5, u), L(142, 188, v)] },
  // Трицепс: наружная и длинная головки.
  { c: 'blue', h: 1.35, peak: 0.45, nu: 12, nv: 7, at: (u, v) => [L(7.2, 13.6, u), L(-84, -26, v)] },
  { c: 'mint', h: 1.45, peak: 0.45, nu: 14, nv: 8, at: (u, v) => [L(2.4, 13.4, u), L(-166, -88, v)] },
];

const FORE: Def[] = [
  // Плечелучевая — сверху снаружи.
  { c: 'mint', h: 1.3, peak: 0.3, nu: 14, nv: 7, at: (u, v) => {
    const w = L(32, 12, u);
    return [L(-1.2, 10.8, u), 46 + L(-w, w, v)];
  } },
  // Сгибатели — со стороны ладони.
  { c: 'lav', h: 1.25, peak: 0.3, nu: 14, nv: 9, at: (u, v) => {
    const w = L(52, 24, u);
    return [L(0, 10.4, u), 136 + L(-w, w, v)];
  } },
  // Разгибатели — с тыльной стороны.
  { c: 'blue', h: 1.15, peak: 0.32, nu: 14, nv: 8, at: (u, v) => {
    const w = L(40, 18, u);
    return [L(0.2, 10.6, u), -42 + L(-w, w, v)];
  } },
  { c: 'mint', h: 1.05, peak: 0.32, nu: 12, nv: 6, at: (u, v) => {
    const w = L(30, 14, u);
    return [L(0.2, 9.8, u), -124 + L(-w, w, v)];
  } },
];

/** Полуширина прямой мышцы бедра (градусы) на высоте y: соседние мышцы подстраиваются под неё. */
const rfw = (y: number) => 10 + 22 * Math.sin(PI * Math.min(1, Math.max(0, (y - 1.2) / 20))) ** 0.5;

const THIGH: Def[] = [
  // Прямая мышца бедра — посередине спереди.
  { c: 'rose', h: 1.55, peak: 0.45, nu: 16, nv: 8, at: (u, v) => {
    const y = L(1.2, 21.2, u);
    return [y, 90 + L(-rfw(y), rfw(y), v)];
  } },
  // Латеральная широкая — снаружи.
  { c: 'mint', h: 1.75, peak: 0.55, nu: 16, nv: 10, at: (u, v) => {
    const y = L(2.2, 22.6, u);
    return [y, L(-26, 86 - rfw(y), v)];
  } },
  // Медиальная широкая — «капля» над коленом изнутри.
  { c: 'lav', h: 1.75, peak: 0.72, nu: 12, nv: 7, at: (u, v) => {
    const y = L(11, 22.8, u);
    return [y, L(94 + rfw(y), 172, v)];
  } },
  // Приводящие — внутри сверху.
  { c: 'blue', h: 1.45, peak: 0.3, nu: 12, nv: 7, at: (u, v) => {
    const y = L(0.8, 10.6, u);
    return [y, L(94 + rfw(y), 176, v)];
  } },
  // Задняя поверхность: двуглавая и полусухожильная.
  { c: 'pink', h: 1.5, peak: 0.45, nu: 16, nv: 8, at: (u, v) => [L(1.6, 20.8, u), L(-96, -30, v)] },
  { c: 'lav', h: 1.5, peak: 0.45, nu: 16, nv: 8, at: (u, v) => [L(1.6, 20.4, u), L(-178, -100, v)] },
];

const SHIN: Def[] = [
  // Икроножная: две головки сзади.
  { c: 'pink', h: 1.85, peak: 0.38, nu: 14, nv: 8, at: (u, v) => [L(-0.6, 12.6, u), L(-176, -94, v)] },
  { c: 'lav', h: 1.65, peak: 0.36, nu: 14, nv: 8, at: (u, v) => [L(-0.6, 11.4, u), L(-88, -18, v)] },
  // Камбаловидная — ниже, шире.
  { c: 'blue', h: 1.1, peak: 0.4, nu: 10, nv: 8, at: (u, v) => {
    const w = L(64, 42, u);
    return [L(12.8, 18.6, u), -95 + L(-w, w, v)];
  } },
  // Передняя большеберцовая и малоберцовые.
  { c: 'mint', h: 1.15, peak: 0.35, nu: 14, nv: 6, at: (u, v) => {
    const w = L(36, 12, u);
    return [L(1, 16.5, u), 60 + L(-w, w, v)];
  } },
  // Камбаловидная и сгибатели пальцев видны и изнутри, за большеберцовой костью.
  { c: 'blue', h: 0.95, peak: 0.45, nu: 12, nv: 5, at: (u, v) => [L(5, 17.5, u), L(128, 176, v)] },
  { c: 'blue', h: 0.9, nu: 12, nv: 5, at: (u, v) => {
    const w = L(17, 8, u);
    return [L(1.5, 15.5, u), 3 + L(-w, w, v)];
  } },
];

export interface Anatomy {
  torso: BufferGeometry;
  neck: BufferGeometry;
  upper: BufferGeometry;
  fore: BufferGeometry;
  thigh: BufferGeometry;
  shin: BufferGeometry;
}

/** Мышцы по частям тела, каждая часть в своей системе координат. */
export function buildAnatomy(): Anatomy {
  const limb = (k: keyof typeof LIMB, len: number, defs: Def[]) => build(limbSurf(LIMB[k], len), 0, len, defs);
  return {
    torso: build(torsoSurf, -0.16 * BONE.spine, BONE.spine, torsoDefs()),
    neck: limb('neck', NECK_LEN, neckDefs()),
    upper: limb('upper', BONE.upper, UPPER),
    fore: limb('fore', BONE.fore, FORE),
    thigh: limb('thigh', BONE.thigh, THIGH),
    shin: limb('shin', BONE.shin, SHIN),
  };
}
