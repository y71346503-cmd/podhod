// Общий язык лепки (sculpt.ts, anatomy.ts) и показа (figure.ts): размеры, цвета, группы мышц и формат сеток.
// Здесь нет three.js, поэтому тело можно собирать в фоновом потоке.
import { BONE } from '../logic/rig';
import type { MuscleId } from '../logic/technique';
import type { P3 } from './body';

/** Готовая сетка: точки, нормали, данные о мышцах, треугольники и кости. */
export interface Geo {
  pos: Float32Array<ArrayBuffer>;
  nrm: Float32Array<ArrayBuffer>;
  /** Код своей мышцы, код соседней, расстояние до границы между ними, запас */
  code: Float32Array<ArrayBuffer>;
  /** Поперёк волокон своей и соседней, мясистость своей и соседней (0 — сухожилие) */
  fx: Float32Array<ArrayBuffer>;
  idx: Uint32Array<ArrayBuffer>;
  /** Кости и веса, если часть гнётся */
  bones?: Uint16Array<ArrayBuffer>;
  weights?: Float32Array<ArrayBuffer>;
}

export type Part = 'torso' | 'neck' | 'head' | 'arm' | 'leg' | 'foot' | 'handOpen' | 'handFist';
export type Anatomy = Record<Part, Geo>;

export const NECK_LEN = BONE.neck + 2;
/** Сколько костей делят поворот предплечья: чем больше, тем ровнее закручиваются мышцы. */
export const TWIST = 9;
/** Точка хвата в системе кисти: сюда ложится рукоятка. */
export const GRIP: P3 = [0, 3.55, 1.15];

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

/** Палитра учебной модели. Ярко-красного здесь нет: он только для работающих мышц. */
export const COL = {
  tendon: '#efe5cf',
  white: '#fbf6ea',
  salmon: '#e9ab9a',
  mauve: '#d8a0c3',
  purple: '#ae90d2',
  peri: '#9f9fde',
  blue: '#9ab6e4',
  steel: '#8fb3c6',
  green: '#9dd293',
  lime: '#c9da8c',
  rose: '#dd96a8',
  peach: '#f0b38c',
  sand: '#ecce94',
  lips: '#c78d9c',
  eye: '#fcfcf8',
  iris: '#54788f',
  pupil: '#20262b',
};
export type Col = keyof typeof COL;
const COL_ID = Object.keys(COL) as Col[];
/** Цвета палитры по порядку номеров. */
export const COLORS = COL_ID.map((k) => COL[k]);
/** Номер цвета и группа мышцы одним числом. */
export const codeOf = (c: Col, g?: MuscleId) => COL_ID.indexOf(c) + 32 * (g ? GROUPS.indexOf(g) + 1 : 0);
export const groupOf = (code: number) => Math.floor(code / 32) - 1;
