// Тело человека по его размерам: берём анатомическую модель стоя и меняем толщину корпуса, рук и ног там, где их измерила камера.
// Сверху — «кожа»: рельеф мышц смягчён. Отдельно считается прирост мышц для прогноза. Здесь только числа, без three.js.
import type { Shape } from '../logic/future';
import { LEVELS } from '../logic/pose/scan';
import type { MuscleId } from '../logic/technique';
import type { Anatomy } from './athlete';
import type { Body3, P3 } from './body';
import { ARM, armBone, BONES, HEAD, LEG, legBone, PELVIS } from './bones';
import { GROUPS } from './parts';

/** Ровно как у модели. */
export const SAME: Shape = { sh: 1, w: LEVELS.map(() => 1), d: LEVELS.map(() => 1), arm: 1, fore: 1, thigh: 1, calf: 1 };

/**
 * Насколько мышца раздвигает поверхность, если станет толще вдвое, единицы скелета (1,8 см).
 * Это не вся её толщина: растёт она не во все стороны одинаково. Для руки и бедра сверено с обхватами из исследований.
 */
const THICK: Record<MuscleId, number> = {
  chest: 1.5,
  frontDelt: 1.5,
  sideDelt: 1.5,
  rearDelt: 1.1,
  biceps: 1.3,
  triceps: 1.5,
  forearms: 1.1,
  abs: 0.7,
  obliques: 0.8,
  traps: 0.9,
  lats: 1.2,
  lowerBack: 1.4,
  glutes: 2.6,
  quads: 2.8,
  hamstrings: 2.8,
  calves: 2,
};

/** Чей рост виден сквозь шорты. */
const UNDER: MuscleId[] = ['glutes', 'quads', 'hamstrings'];

/** Где над коленом кончаются шорты, единицы скелета. */
const HEM = 9;

/** Сколько мышечного рельефа видно под кожей у человека обычного сложения. */
const RELIEF = 0.35;

/** Насколько подробна голова манекена: чем больше, тем заметнее нос и подбородок. */
const FACE = 24;

/** Сила одного шага сглаживания, 0…1. */
const SMOOTH = 0.9;
/** Насколько широк плавный переход от корпуса к руке и ноге, шагов по сетке. */
const BLEND = 24;
/** Дальше этого от оси руки или ноги точка уже не её: половина толщины, единицы скелета. */
const REACH = 5;

/** Рост модели от пола до макушки, единицы скелета. */
export const TALL = 94.3;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
/** Плавная линия через узлы [где, сколько]; за краями — крайнее значение. */
function along(knots: readonly (readonly [number, number])[], t: number): number {
  if (t <= knots[0][0]) return knots[0][1];
  for (let i = 1; i < knots.length; i++)
    if (t <= knots[i][0]) {
      const [a, x] = knots[i - 1];
      const [b, y] = knots[i];
      return x + (y - x) * smooth((t - a) / (b - a));
    }
  return knots[knots.length - 1][1];
}
/** Кривая через узлы без ступенек: в узле наклон общий с обеих сторон. У along он там нулевой, и на животе выходили бы «валики». */
function curve(knots: readonly (readonly [number, number])[], t: number): number {
  const n = knots.length;
  if (t <= knots[0][0]) return knots[0][1];
  if (t >= knots[n - 1][0]) return knots[n - 1][1];
  let i = 1;
  while (t > knots[i][0]) i++;
  const tilt = (j: number) => (j <= 0 || j >= n - 1 ? 0 : (knots[j + 1][1] - knots[j - 1][1]) / (knots[j + 1][0] - knots[j - 1][0]));
  const [a, x] = knots[i - 1];
  const [b, y] = knots[i];
  const h = b - a;
  const u = (t - a) / h;
  return x * (1 + 2 * u) * (1 - u) ** 2 + y * u * u * (3 - 2 * u) + h * (tilt(i - 1) * u * (1 - u) ** 2 - tilt(i) * u * u * (1 - u));
}
/** Часть отклонения от единицы. */
const some = (s: number, k: number) => 1 + (s - 1) * k;

export interface BodyMesh {
  pos: Float32Array<ArrayBuffer>;
  nrm: Float32Array<ArrayBuffer>;
  /** Куда и насколько сдвинется точка при полном приросте мышц */
  grow: Float32Array<ArrayBuffer>;
  /** Насколько мышца в этом месте прибавит, 0…1: для красного оттенка */
  heat: Float32Array<ArrayBuffer>;
  /** Шорты: больше нуля — ткань, меньше — тело, ноль — край. От −1 до −2 — гладкие места, голова и подмышки: там не нужны бороздки мышц */
  cloth: Float32Array<ArrayBuffer>;
}

export type Girths = Record<'shoulders' | 'chest' | 'arm' | 'thigh' | 'calf', number>;

export class Sculptor {
  /** Сваренные точки: у точек на границах мышц одно место, но разные цвета */
  private at: Uint32Array;
  private m: number;
  private tri: Uint32Array<ArrayBuffer>;
  private from: Uint32Array;
  private near: Uint32Array;
  /** Доля руки, ноги, головы; положение в цепочке руки и ноги; сторона */
  private arm: Float32Array;
  private leg: Float32Array;
  private head: Float32Array;
  private elbow: Float32Array;
  private foot: Float32Array;
  private side: Int8Array;
  /** Где кожа смягчает рельеф: кисти, стопы и лицо остаются как есть */
  private soft: Float32Array;
  /** То же с плавными переходами, а fold — подмышки и пах, где встречаются движения корпуса, руки и ноги */
  private zone: Record<'arm' | 'leg' | 'head' | 'fold', Float32Array>;
  private belly: Float32Array;
  private group: Int8Array;

  constructor(private a: Anatomy) {
    const n = a.pos.length / 3;
    const seen = new Map<string, number>();
    this.at = new Uint32Array(n);
    const first: number[] = [];
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(a.pos[i * 3] * 1e3)}_${Math.round(a.pos[i * 3 + 1] * 1e3)}_${Math.round(a.pos[i * 3 + 2] * 1e3)}`;
      let w = seen.get(k);
      if (w === undefined) {
        w = first.length;
        seen.set(k, w);
        first.push(i);
      }
      this.at[i] = w;
    }
    const m = (this.m = first.length);
    this.tri = Uint32Array.from(a.idx, (i) => this.at[i]);
    // Соседи каждой точки.
    const count = new Uint32Array(m + 1);
    const T = this.tri;
    for (let t = 0; t < T.length; t++) count[T[t] + 1]++;
    for (let i = 0; i < m; i++) count[i + 1] += count[i];
    this.from = count.slice();
    this.near = new Uint32Array(T.length);
    const fill = count.slice(0, m);
    // Сетка замкнута: у точки столько же соседей, сколько треугольников вокруг, и каждый даёт следующего.
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) this.near[fill[T[t + k]]++] = T[t + ((k + 1) % 3)];

    const armAt = new Int16Array(BONES).fill(-1);
    const legAt = new Int16Array(BONES).fill(-1);
    const sideOf = new Int8Array(BONES);
    for (const s of [0, 1])
      for (let k = 1; k <= ARM.count; k++) {
        armAt[armBone(s, k)] = k;
        sideOf[armBone(s, k)] = s;
      }
    for (const s of [0, 1])
      for (let k = 1; k <= LEG.count; k++) {
        legAt[legBone(s, k)] = k;
        sideOf[legBone(s, k)] = s;
      }
    this.arm = new Float32Array(m);
    this.leg = new Float32Array(m);
    this.head = new Float32Array(m);
    this.elbow = new Float32Array(m);
    this.foot = new Float32Array(m);
    this.side = new Int8Array(m);
    this.soft = new Float32Array(m);
    this.belly = new Float32Array(m);
    this.group = new Int8Array(m).fill(-1);
    for (let w = 0; w < m; w++) {
      const i = first[w];
      let ca = 0;
      let cl = 0;
      let ch = 0;
      let hand = 0;
      for (let k = 0; k < 4; k++) {
        const v = a.weights[i * 4 + k] / 255;
        const b = a.bones[i * 4 + k];
        if (!v) continue;
        if (armAt[b] > 0) {
          ca += v * Math.min(armAt[b], ARM.hand);
          if (armAt[b] >= ARM.hand - 1) hand += v;
          this.side[w] = sideOf[b];
        } else if (legAt[b] > 0) {
          cl += v * legAt[b];
          this.side[w] = sideOf[b];
        } else if (b > PELVIS && b <= HEAD) ch += v * (b - PELVIS);
      }
      this.arm[w] = clamp((ca - 1) / (ARM.upper - 1));
      this.elbow[w] = clamp((ca - ARM.upper) / (ARM.fore - ARM.upper));
      this.leg[w] = clamp(cl / LEG.thigh);
      this.foot[w] = clamp((cl - LEG.shin) / (LEG.foot - LEG.shin));
      this.head[w] = clamp(ch / (HEAD - PELVIS));
      this.soft[w] = clamp(1 - hand * 1.5) * clamp(1 - this.foot[w] * 1.3);
    }
    // Где кончается корпус и начинается рука, у мышц решено резко. Для размеров переход должен быть плавным, иначе будут складки.
    const [A, G, H] = [this.arm, this.leg, this.head].map((x) => this.blur(x as Float32Array<ArrayBuffer>, 1, BLEND));
    this.zone = { arm: A, leg: G, head: H, fold: A.map((v, w) => smooth(clamp(Math.max(4 * v * (1 - v), 4 * G[w] * (1 - G[w])) * 1.6))) };
    for (let i = 0; i < n; i++) {
      const g = a.paint[i * 4 + 1] - 1;
      if (g < 0) continue;
      const w = this.at[i];
      const b = smooth(clamp(a.line[i * 2 + 1] / 150)) * smooth(clamp(a.paint[i * 4 + 2] / 200));
      if (b >= this.belly[w]) {
        this.belly[w] = b;
        this.group[w] = g;
      }
    }
  }

  /** Сгладить значения по соседям: size чисел на точку, mask — насколько слушаться соседей. */
  private blur(x: Float32Array<ArrayBuffer>, size: 1 | 3, times: number, mask?: Float32Array): Float32Array<ArrayBuffer> {
    let cur = x.slice();
    let next = x.slice();
    const { from, near, m } = this;
    // Где маска ноль, точка стоит на месте — её и не считаем.
    const live = Uint32Array.from({ length: m }, (_, i) => i).filter((i) => !mask || mask[i] > 0.002);
    const L = live.length;
    for (let r = 0; r < times; r++) {
      for (let j = 0; j < L; j++) {
        const i = live[j];
        const a = from[i];
        const b = from[i + 1];
        const k = (mask ? mask[i] : 1) * SMOOTH;
        const h = k / (b - a);
        if (size === 1) {
          let s = 0;
          for (let j = a; j < b; j++) s += cur[near[j]];
          next[i] = cur[i] * (1 - k) + s * h;
          continue;
        }
        let u = 0;
        let v = 0;
        let w = 0;
        for (let j = a; j < b; j++) {
          const o = near[j] * 3;
          u += cur[o];
          v += cur[o + 1];
          w += cur[o + 2];
        }
        const o = i * 3;
        next[o] = cur[o] * (1 - k) + u * h;
        next[o + 1] = cur[o + 1] * (1 - k) + v * h;
        next[o + 2] = cur[o + 2] * (1 - k) + w * h;
      }
      [cur, next] = [next, cur];
    }
    return cur;
  }

  /** «Кожа»: рельеф мягче, а толщина та же. Потерянное при сглаживании сглаживаем отдельно и возвращаем. */
  private skin(p: Float32Array<ArrayBuffer>, mask: Float32Array, times = 24): Float32Array<ArrayBuffer> {
    const q = this.blur(p, 3, times, mask);
    const lost = this.blur(p.map((v, i) => v - q[i]), 3, times, mask);
    return q.map((v, i) => v + lost[i] * mask[Math.floor(i / 3)]);
  }

  /**
   * Голова — гладкая, как у манекена: это не портрет. Для каждого направления от середины головы берём, где поверхность, и сглаживаем.
   * Возвращает нормали: у глазниц и рта складки ложатся внахлёст, обычные нормали там врут.
   */
  private face(p: Float32Array<ArrayBuffer>, on: Float32Array): Float32Array {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.m; i++)
      if (on[i] > 0.95)
        for (let c = 0; c < 3; c++) {
          lo[c] = Math.min(lo[c], p[i * 3 + c]);
          hi[c] = Math.max(hi[c], p[i * 3 + c]);
        }
    const o = lo.map((x, c) => (x + hi[c]) / 2);
    // Направления: ROWS × 2·ROWS клеток, в каждой — самая дальняя точка.
    const ROWS = 30;
    const COLS = ROWS * 2;
    const far = new Float32Array(ROWS * COLS);
    const cell = (x: number, y: number, z: number): [number, number] => [(Math.acos(clamp(y, -1, 1)) / Math.PI) * ROWS - 0.5, ((Math.atan2(x, z) / Math.PI + 1) / 2) * COLS - 0.5];
    const wrap = (j: number) => (j + COLS) % COLS;
    for (let i = 0; i < this.m; i++) {
      if (on[i] < 0.3) continue;
      const d = [p[i * 3] - o[0], p[i * 3 + 1] - o[1], p[i * 3 + 2] - o[2]];
      const l = Math.hypot(...d);
      const [u, v] = cell(d[0] / l, d[1] / l, d[2] / l);
      const k = Math.round(clamp(u, 0, ROWS - 1)) * COLS + wrap(Math.round(v));
      far[k] = Math.max(far[k], l);
    }
    const dirs: { k: number; d: P3; area: number }[] = [];
    for (let i = 0; i < ROWS; i++)
      for (let j = 0; j < COLS; j++) {
        const a = ((i + 0.5) / ROWS) * Math.PI;
        const f = (((j + 0.5) / COLS) * 2 - 1) * Math.PI;
        dirs.push({ k: i * COLS + j, d: [Math.sin(a) * Math.sin(f), Math.cos(a), Math.sin(a) * Math.cos(f)], area: Math.sin(a) });
      }
    const full = dirs.filter((x) => far[x.k] > 0);
    const R = new Float32Array(ROWS * COLS);
    for (const { k, d } of dirs) {
      let sum = 0;
      let w = 0;
      for (const q of full) {
        const e = Math.exp(FACE * (d[0] * q.d[0] + d[1] * q.d[1] + d[2] * q.d[2] - 1)) * q.area + 1e-9;
        sum += e * far[q.k];
        w += e;
      }
      R[k] = sum / w;
    }
    const at = (x: number, y: number, z: number) => {
      const l = Math.hypot(x, y, z) || 1;
      const [u, v] = cell(x / l, y / l, z / l);
      const i = clamp(Math.floor(u), 0, ROWS - 2);
      const j = Math.floor(v);
      const a = clamp(u - i);
      const b = v - j;
      const row = (r: number) => R[r * COLS + wrap(j)] * (1 - b) + R[r * COLS + wrap(j + 1)] * b;
      return row(i) * (1 - a) + row(i + 1) * a;
    };
    const n = new Float32Array(this.m * 3);
    for (let i = 0; i < this.m; i++) {
      if (on[i] <= 0) continue;
      const d = [p[i * 3] - o[0], p[i * 3 + 1] - o[1], p[i * 3 + 2] - o[2]];
      const l = Math.hypot(...d) || 1;
      const u = d.map((x) => x / l);
      const r0 = at(u[0], u[1], u[2]);
      // Нормаль поверхности r = R(направление): само направление минус наклон R.
      const h = 0.09;
      const t = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const k = t[0] * u[0] + t[1] * u[1] + t[2] * u[2];
      const e = t.map((x, c) => x - k * u[c]);
      const el = Math.hypot(...e);
      const e1 = e.map((x) => x / el);
      const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
      const slope = (q: number[]) => (at(u[0] + q[0] * h, u[1] + q[1] * h, u[2] + q[2] * h) - at(u[0] - q[0] * h, u[1] - q[1] * h, u[2] - q[2] * h)) / (2 * h * r0);
      const [s1, s2] = [slope(e1), slope(e2)];
      for (let c = 0; c < 3; c++) {
        p[i * 3 + c] += (o[c] + u[c] * r0 - p[i * 3 + c]) * on[i];
        n[i * 3 + c] = u[c] - e1[c] * s1 - e2[c] * s2;
      }
      const nl = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      for (let c = 0; c < 3; c++) n[i * 3 + c] /= nl;
    }
    return n;
  }

  /** Под челюстью у мышц карман с дыркой. Его дно смотрит вверх — поднимаем дно внутрь головы, и шея сходится с подбородком. */
  private throat(p: Float32Array<ArrayBuffer>, b: Body3) {
    const n = this.normals(p);
    let up = new Float32Array(this.m);
    for (let i = 0; i < this.m; i++) {
      const [x, y, z] = [p[i * 3] - b.neck[0], p[i * 3 + 1] - b.neck[1], p[i * 3 + 2] - b.neck[2]];
      up[i] = this.head[i] > 0.4 && Math.abs(x) < 4 && z > -1 ? smooth(clamp(n[i * 3 + 1] * 2)) * clamp(2 - Math.abs(y - 2.6)) : 0;
    }
    up = this.blur(up, 1, 6);
    for (let i = 0; i < this.m; i++) p[i * 3 + 1] += 2.4 * up[i];
  }

  private normals(p: Float32Array): Float32Array {
    const out = new Float32Array(p.length);
    const T = this.tri;
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3];
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a];
      const vy = p[c + 1] - p[a + 1];
      const vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      for (const o of [a, b, c]) {
        out[o] += x;
        out[o + 1] += y;
        out[o + 2] += z;
      }
    }
    for (let i = 0; i < out.length; i += 3) {
      const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
      out[i] /= l;
      out[i + 1] /= l;
      out[i + 2] /= l;
    }
    return out;
  }

  /** Точки модели в позе: M — матрицы костей из skin.ts. */
  private posed(M: Float32Array): { p: Float32Array<ArrayBuffer>; n: Float32Array } {
    const { a, at, m } = this;
    const p = new Float32Array(m * 3);
    const nr = new Float32Array(a.pos.length);
    for (let i = 0; i < at.length; i++) {
      const [x, y, z] = [a.pos[i * 3], a.pos[i * 3 + 1], a.pos[i * 3 + 2]];
      const [nx, ny, nz] = [a.nrm[i * 4], a.nrm[i * 4 + 1], a.nrm[i * 4 + 2]];
      const q = [0, 0, 0];
      const r = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const w = a.weights[i * 4 + k] / 255;
        if (!w) continue;
        const o = a.bones[i * 4 + k] * 16;
        for (let c = 0; c < 3; c++) {
          q[c] += w * (M[o + c] * x + M[o + 4 + c] * y + M[o + 8 + c] * z + M[o + 12 + c]);
          r[c] += w * (M[o + c] * nx + M[o + 4 + c] * ny + M[o + 8 + c] * nz);
        }
      }
      const l = Math.hypot(r[0], r[1], r[2]) || 1;
      for (let c = 0; c < 3; c++) {
        p[at[i] * 3 + c] = q[c];
        nr[i * 3 + c] = r[c] / l;
      }
    }
    return { p, n: nr };
  }

  private base: { M: Float32Array; soft: Float32Array<ArrayBuffer>; /** Совсем гладкая: по ней считаем сдвиги, чтобы рельеф не раздувался вместе с телом */ big: Float32Array<ArrayBuffer>; n: Float32Array; flat: Float32Array; face: Float32Array; faceN: Float32Array; neck: Float32Array } | null = null;

  /** Модель в этой позе, сглаженная «кожей». Поза одна и та же, поэтому считаем её один раз. */
  private ready(M: Float32Array, b: Body3, skin: number) {
    if (this.base && this.base.M.every((v, i) => Math.abs(v - M[i]) < 1e-5)) return this.base;
    const { p, n } = this.posed(M);
    const mask = this.soft.map((v) => v * skin);
    const soft = skin ? this.skin(p, mask) : p;
    // Голова переходит в шею плавно: у мышц под челюстью граница резкая, и там торчали бы края.
    const face = this.blur(Float32Array.from(this.head, (v) => (skin ? smooth(clamp((v - 0.72) / 0.25)) : 0)), 1, 20).map((v) => smooth(clamp(v * 1.04 - 0.02)));
    const neck = face.map((f) => Math.min(1, 6 * f * (1 - f)));
    const faceN = this.face(soft, face);
    if (skin) this.throat(soft, b);
    return (this.base = { M: M.slice(), soft, big: this.skin(soft, mask, 40), n, flat: this.normals(p), face, faceN, neck });
  }

  private last: { key: string; p: Float32Array<ArrayBuffer>; n: Float32Array; /** Где ткань, 0…1 */ on: Float32Array; pos: BodyMesh['pos']; nrm: BodyMesh['nrm']; cloth: BodyMesh['cloth'] } | null = null;

  /**
   * Вылепить тело: b — суставы в этой позе, s — размеры человека, grow — прирост толщины каждой мышцы (0,1 — на десятую).
   * Форма считается один раз на размеры, прирост — отдельно: упражнения в прогнозе меняют часто.
   */
  sculpt(M: Float32Array, b: Body3, s: Shape, grow: Partial<Record<MuscleId, number>> = {}, skin = 1): BodyMesh {
    const f = this.form(M, b, s, skin);
    const { m } = this;
    // Прирост: мышца толстеет в середине, у краёв и сухожилий остаётся на месте.
    // У тонкой руки и мышца тоньше, поэтому и прибавка меньше.
    const g = GROUPS.map((id) => (grow[id] ?? 0) * THICK[id] * (id === 'biceps' || id === 'triceps' ? s.arm : id === 'forearms' ? s.fore : id === 'calves' ? s.calf : id === 'quads' || id === 'hamstrings' ? s.thigh : 1));
    const most = Math.max(1e-6, ...GROUPS.map((id) => grow[id] ?? 0));
    let amp = new Float32Array(m);
    let heat = new Float32Array(m);
    if (g.some((x) => x > 0)) {
      for (let i = 0; i < m; i++) {
        const k = this.group[i];
        if (k < 0 || !g[k]) continue;
        // Под шортами видно только ноги и ягодицы: нижний пресс там не показываем.
        if (f.on[i] > 0.2 && !UNDER.includes(GROUPS[k])) continue;
        amp[i] = g[k] * this.belly[i];
        heat[i] = ((grow[GROUPS[k]] ?? 0) / most) * Math.min(1, this.belly[i] * 1.6);
      }
      // После сглаживания середина становится ниже, поэтому прирост чуть поднимаем.
      amp = this.blur(amp, 1, 10);
      heat = this.blur(heat, 1, 12);
    }
    const n = this.at.length;
    const res: BodyMesh = { pos: f.pos, nrm: f.nrm, cloth: f.cloth, grow: new Float32Array(n * 3), heat: new Float32Array(n) };
    for (let i = 0; i < n; i++) {
      const w = this.at[i];
      res.heat[i] = heat[w];
      for (let c = 0; c < 3; c++) res.grow[i * 3 + c] = f.n[w * 3 + c] * amp[w] * 1.15;
    }
    return res;
  }

  private form(M: Float32Array, b: Body3, s: Shape, skin: number) {
    const key = JSON.stringify([s, skin, b.hip, b.el, b.kn]);
    if (this.last?.key === key) return this.last;
    const base = this.ready(M, b, skin);
    const { m } = this;
    const big = base.big;
    // Модель — атлет без кожи, а человек глаже. У худого мышцы заметнее, у плотного — почти не видны.
    const relief = 1 - skin * (1 - clamp(RELIEF - 0.8 * Math.log((s.d[1] + s.d[2] + s.d[3]) / 3), 0.12, 0.5));
    const p = base.soft.slice();
    for (let i = 0; i < m; i++) {
      const k = (1 - relief) * this.soft[i] * (1 - base.face[i]);
      for (let o = i * 3; o < i * 3 + 3; o++) p[o] += (big[o] - p[o]) * k;
    }
    const top = b.sh[0][1];
    const low = b.hj[0][1];
    const trunk = (v: number[], shoulder: number, neck: number): [number, number][] => [[-0.3, neck], [-0.08, some(shoulder, 0.75)], [0.08, shoulder], ...LEVELS.map((t, i): [number, number] => [t, v[i]])];
    const mean = (s.w[0] + s.d[0]) / 2;
    const neck = some(mean, 0.45);
    const W = trunk(s.w, (s.sh + s.w[0]) / 2, neck);
    const D = trunk(s.d, some(s.d[0], 0.9), neck);
    const hipW = s.w[s.w.length - 1];
    const el = (s.arm + s.fore) / 2;
    const kn = (s.thigh + s.calf) / 2;
    const UP = [[-0.1, some(s.arm, 0.9)], [0.3, s.arm], [0.75, s.arm], [1, some(el, 0.7)]] as const;
    const FORE = [[0, some(el, 0.7)], [0.25, s.fore], [0.5, s.fore], [1, some(s.fore, 0.55)], [1.25, 1]] as const;
    const THIGH = [[-0.1, (hipW + s.thigh) / 2], [0.35, s.thigh], [0.6, s.thigh], [1, some(kn, 0.6)]] as const;
    const SHIN = [[0, some(kn, 0.6)], [0.22, s.calf], [0.45, s.calf], [1, some(s.calf, 0.4)]] as const;
    // Плечо отходит в сторону и за широкими плечами, и за широкой грудью: рука не должна утонуть в боку.
    const half = Math.abs(b.sh[0][0] - b.hip[0]);
    const chestOut = half * 0.8 * (s.w[0] - 1);
    const armOut = Math.max(half * (s.sh - 1), (half * (s.sh - 1) + chestOut) / 2);
    // У широкого в поясе руки висят чуть дальше от тела.
    const swing = clamp(half * 0.7 * (Math.max(s.w[2], s.w[3], hipW) - 1) - armOut, 0, 4);
    const out = [0, 0, 0];
    /** Отодвинуть точку от оси A → B: чем дальше точка от оси, тем больше сдвиг. */
    const around = (o: number, A: P3, B: P3, knots: readonly (readonly [number, number])[], k: number) => {
      if (k <= 0) return;
      const ax = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const L2 = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2;
      const r = [big[o] - A[0], big[o + 1] - A[1], big[o + 2] - A[2]];
      const t = (r[0] * ax[0] + r[1] * ax[1] + r[2] * ax[2]) / L2;
      const q = [r[0] - ax[0] * t, r[1] - ax[1] * t, r[2] - ax[2] * t];
      const e = (along(knots, t) - 1) * k * Math.min(1, REACH / (Math.hypot(q[0], q[1], q[2]) || 1));
      for (let c = 0; c < 3; c++) out[c] += q[c] * e;
    };
    let move = new Float32Array(m * 3);
    const Z = this.zone;
    for (let i = 0; i < m; i++) {
      const o = i * 3;
      const [A, G, H] = [Z.arm[i], Z.leg[i], Z.head[i]];
      const limb = this.arm[i] > 0 || this.leg[i] > 0;
      const sd = limb ? (this.side[i] as 0 | 1) : (big[o] - b.hip[0]) * (b.sh[0][0] - b.hip[0]) >= 0 ? 0 : 1;
      const sg = Math.sign(b.sh[sd][0] - b.hip[0]);
      out[0] = out[1] = out[2] = 0;
      const T = Math.max(0, 1 - A - G - H);
      const t = (top - big[o + 1]) / (top - low);
      if (T > 0 || H > 0) {
        const k = T + H * (1 - H);
        out[0] += (big[o] - b.hip[0]) * (curve(W, t) - 1) * k;
        // Живот прибавляет вперёд, спина почти не меняется.
        out[2] += (big[o + 2] - b.hip[2] + 1.2) * (curve(D, t) - 1) * k;
      }
      if (A > 0) {
        const e = this.elbow[i];
        const down = clamp((b.sh[sd][1] - big[o + 1]) / (b.sh[sd][1] - b.wr[sd][1]), 0, 1.3);
        out[0] += sg * (armOut + swing * down) * A;
        around(o, b.sh[sd], b.el[sd], UP, A * (1 - e));
        around(o, b.el[sd], b.wr[sd], FORE, A * e);
      }
      if (G > 0) {
        const above = big[o + 1] - b.kn[sd][1];
        const e = smooth(clamp(0.5 - above / 8));
        out[0] += sg * Math.abs(b.hj[sd][0] - b.hip[0]) * (hipW - 1) * 0.7 * G;
        around(o, b.hj[sd], b.kn[sd], THIGH, G * (1 - e));
        around(o, b.kn[sd], b.an[sd], SHIN, G * e * (1 - this.foot[i]));
      }
      for (let c = 0; c < 3; c++) move[o + c] = out[c];
    }
    // Там, где встречаются корпус и рука или нога, сдвиги спорят: сглаживаем их, чтобы не было складок.
    move = this.blur(move, 3, 30, Z.fold);
    for (let i = 0; i < p.length; i++) p[i] += move[i];
    // Щели между мышцами в подмышках, на шее и в паху под кожей и тканью не видны. Точек там мало, а сетка густая: сглаживаем долго.
    const spots: [P3, number][] = [
      ...([0, 1] as const).flatMap((sd): [P3, number][] => {
        const x = Math.sign(b.sh[sd][0] - b.hip[0]);
        const at = b.sh[sd];
        return [[[at[0] - x * 2 + x * armOut, at[1] - 6, at[2] + 2.5], 5.8], [[at[0] - x + x * armOut, at[1] - 6, at[2] - 3], 5]];
      }),
      [[b.hip[0], low - 1, b.hip[2] + 5], 8],
    ];
    const seam = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const o = i * 3;
      let k = this.arm[i] > 0.5 ? 0 : base.neck[i];
      // Сама рука от этого не худеет: ниже подмышки её не трогаем.
      const free = this.arm[i] > 0.5 ? smooth(clamp((p[o + 1] - b.sh[0][1] + 9) / 3)) * smooth(clamp((9.5 + armOut - Math.abs(p[o] - b.hip[0])) / 1.5)) : 1;
      for (const [c, r] of spots) k = Math.max(k, free * smooth(clamp(1.6 - (1.6 * Math.hypot(p[o] - c[0], p[o + 1] - c[1], p[o + 2] - c[2])) / r)));
      seam[i] = k * this.soft[i];
    }
    p.set(this.blur(p, 3, 160, seam));

    // Фигура в спортивных шортах: свободная ткань сглажена и чуть отстоит от тела.
    const cloth = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const o = i * 3;
      const sd = this.side[i] as 0 | 1;
      const belt = low + (top - low) * 0.1 - p[o + 1];
      const [K, J] = [b.kn[sd], b.hj[sd]];
      const ax = [J[0] - K[0], J[1] - K[1], J[2] - K[2]];
      const hem = ((p[o] - K[0]) * ax[0] + (p[o + 1] - K[1]) * ax[1] + (p[o + 2] - K[2]) * ax[2]) / Math.hypot(...ax) - HEM;
      cloth[i] = this.arm[i] > 0.2 || this.elbow[i] > 0 ? -1 : clamp(Math.min(belt, this.leg[i] > 0.2 ? hem : 1), -1, 1);
    }
    const on = cloth.map((v) => clamp(v * 0.5 + 0.5));
    const wear = this.skin(p, on, 50);
    const nc = this.normals(wear);
    for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = wear[i * 3 + c] + nc[i * 3 + c] * 0.55 * on[i];

    // Мелкий рельеф берём из модели, а крупную форму — из новой поверхности.
    const nw = this.normals(p);
    const n = this.at.length;
    const pos = new Float32Array(n * 3);
    const nrm = new Float32Array(n * 3);
    const edge = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const w = this.at[i];
      const f = base.face[w];
      const keep = (1 - 0.85 * skin * this.soft[w]) * (1 - on[w]) * (1 - f);
      edge[i] = cloth[w] > -1 ? cloth[w] : -1 - Math.max(f, seam[w]);
      let l = 0;
      for (let c = 0; c < 3; c++) {
        pos[i * 3 + c] = p[w * 3 + c];
        const v = nw[w * 3 + c] * (1 - f) + base.faceN[w * 3 + c] * f + (base.n[i * 3 + c] - base.flat[w * 3 + c]) * keep;
        nrm[i * 3 + c] = v;
        l += v * v;
      }
      l = Math.sqrt(l) || 1;
      for (let c = 0; c < 3; c++) nrm[i * 3 + c] /= l;
    }
    return (this.last = { key, p, n: nw, on, pos, nrm, cloth: edge });
  }

  /** Обхваты и ширина плеч, как сантиметровой лентой, в единицах скелета. k — доля прироста мышц. */
  girths(mesh: BodyMesh, b: Body3, k = 0): Girths {
    const n = this.at.length;
    const p = new Float32Array(this.m * 3);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[this.at[i] * 3 + c] = mesh.pos[i * 3 + c] + mesh.grow[i * 3 + c] * k;
    const mid = (a: P3, c: P3, t: number): P3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
    const sub = (a: P3, c: P3): P3 => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
    const limb = (part: Float32Array, a: P3, c: P3, t: number) => this.slice(p, mid(a, c, t), sub(c, a), (i) => part[i] > 0.5 && this.side[i] === 0).around;
    const line = (t: number): P3 => [b.hip[0], b.sh[0][1] + (b.hj[0][1] - b.sh[0][1]) * t, b.hip[2]];
    let wide = 0;
    // Самое широкое место дельт.
    for (const t of [-0.02, 0.04, 0.1, 0.16]) wide = Math.max(wide, this.slice(p, line(t), [0, 1, 0], () => true).wide);
    return {
      shoulders: wide,
      chest: this.slice(p, line(0.3), [0, 1, 0], (i) => this.arm[i] < 0.5).around,
      arm: limb(this.arm, b.sh[0], b.el[0], 0.55),
      thigh: limb(this.leg, b.hj[0], b.kn[0], 0.45),
      calf: limb(this.leg, b.kn[0], b.an[0], 0.3),
    };
  }

  /** Сечение тела плоскостью: длина ленты вокруг и ширина по оси x. */
  private slice(p: Float32Array, o: P3, dir: P3, only: (i: number) => boolean): { around: number; wide: number } {
    const L = Math.hypot(...dir);
    const nx = dir[0] / L;
    const ny = dir[1] / L;
    const nz = dir[2] / L;
    // Две оси в плоскости сечения.
    const e = Math.abs(ny) > 0.9 ? [1, 0, 0] : [ny, -nx, 0];
    const el = Math.hypot(e[0], e[1], e[2]);
    const dot = e[0] * nx + e[1] * ny + e[2] * nz;
    let a = [e[0] / el - dot * nx, e[1] / el - dot * ny, e[2] / el - dot * nz];
    const al = Math.hypot(a[0], a[1], a[2]);
    a = a.map((x) => x / al);
    const c = [ny * a[2] - nz * a[1], nz * a[0] - nx * a[2], nx * a[1] - ny * a[0]];
    const dist = (i: number) => (p[i * 3] - o[0]) * nx + (p[i * 3 + 1] - o[1]) * ny + (p[i * 3 + 2] - o[2]) * nz;
    const pts: [number, number][] = [];
    let x0 = Infinity;
    let x1 = -Infinity;
    const T = this.tri;
    for (let t = 0; t < T.length; t += 3) {
      const d = [dist(T[t]), dist(T[t + 1]), dist(T[t + 2])];
      if ((d[0] > 0 && d[1] > 0 && d[2] > 0) || (d[0] < 0 && d[1] < 0 && d[2] < 0)) continue;
      if (!only(T[t])) continue;
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        if (d[k] * d[j] >= 0) continue;
        const f = d[k] / (d[k] - d[j]);
        const q = [0, 1, 2].map((v) => p[T[t + k] * 3 + v] + f * (p[T[t + j] * 3 + v] - p[T[t + k] * 3 + v]) - o[v]);
        pts.push([q[0] * a[0] + q[1] * a[1] + q[2] * a[2], q[0] * c[0] + q[1] * c[1] + q[2] * c[2]]);
        x0 = Math.min(x0, q[0]);
        x1 = Math.max(x1, q[0]);
      }
    }
    return { around: hull(pts), wide: Math.max(0, x1 - x0) };
  }
}

/** Длина натянутой ленты вокруг точек. */
function hull(pts: [number, number][]): number {
  if (pts.length < 3) return 0;
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (ps: [number, number][]) => {
    const r: [number, number][] = [];
    for (const q of ps) {
      while (r.length > 1) {
        const [a, b] = [r[r.length - 2], r[r.length - 1]];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        r.pop();
      }
      r.push(q);
    }
    r.pop();
    return r;
  };
  const h = [...half(pts), ...half([...pts].reverse())];
  return h.reduce((s, q, i) => s + Math.hypot(q[0] - h[(i + 1) % h.length][0], q[1] - h[(i + 1) % h.length][1]), 0);
}
