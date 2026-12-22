// Общее для сборки модели (scripts/athlete) и показа (figure.ts): цвета и группы мышц.
import type { MuscleId } from '../logic/technique';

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
/** Цвета палитры по порядку номеров. */
export const COLORS = Object.values(COL);
