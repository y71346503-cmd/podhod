// Как тело может измениться от тренировок: только мышцы, без веса и жира. Это осторожная оценка, а не обещание.
import type { Load } from './muscles';
import { OWN } from './own';
import type { Scan } from './pose/scan';
import type { MuscleId } from './technique';

export type MoveId = 'push' | 'pullup' | 'row' | 'squat' | 'lunge' | 'press' | 'abs';
interface Move {
  name: string;
  main: MuscleId[];
  also: MuscleId[];
}
export const MOVES: Record<MoveId, Move> = {
  push: OWN.push,
  row: { name: 'Тяга рюкзака', main: ['lats', 'rearDelt', 'biceps'], also: ['traps', 'forearms'] },
  squat: OWN.squat,
  press: { name: 'Жим рюкзака', main: ['frontDelt', 'sideDelt', 'triceps'], also: ['traps'] },
  abs: { name: 'Планка и пресс', main: ['abs', 'obliques'], also: ['lowerBack'] },
  pullup: OWN.pullup,
  lunge: OWN.lunge,
};
export const MOVE_IDS = Object.keys(MOVES) as MoveId[];
/** То, из чего состоит программа приложения. */
export const PROGRAM: MoveId[] = ['push', 'row', 'squat', 'press', 'abs'];

export const MONTHS = 12;
/** Подходов каждого упражнения за тренировку. */
const SETS = 3;

/**
 * Сколько мышца прибавит в толщину за год при хорошей нагрузке.
 * За 12 недель занятий до утомления у новичков выходило 12–21 % сверху и 7–9 % снизу (Abe, 2000, PMID 10638374).
 * Здесь дом, рюкзак и запас сил в подходах, поэтому берём примерно половину; дальше рост замедляется (Counts, 2017, PMID 28543604).
 */
const YEAR: Record<'up' | 'low', number> = { up: 0.17, low: 0.11 };
const LOW: MuscleId[] = ['quads', 'hamstrings', 'glutes', 'calves'];
/** За это время пройдено две трети пути, месяцы. */
const PACE = 5;

const rise = (m: number) => 1 - Math.exp(-m / PACE);
/** Доля годового прироста к этому месяцу, 0…1: сначала быстрее, потом медленнее. */
export const progress = (month: number) => rise(Math.min(MONTHS, Math.max(0, month))) / rise(MONTHS);

/** Насколько хватает нагрузки: от десяти подходов в неделю на мышцу — полностью, меньше — слабее (Schoenfeld, 2017, PMID 27433992). */
export function dose(sets: number): number {
  if (sets <= 0) return 0;
  return sets < 3 ? (sets / 3) * 0.55 : Math.min(1, 0.55 + ((sets - 3) / 7) * 0.45);
}

/** Прирост толщины каждой мышцы за год: 0,1 — на десятую часть. */
export function yearGrowth(moves: MoveId[], perWeek: number): Load {
  const sets: Load = {};
  for (const id of moves) {
    for (const m of MOVES[id].main) sets[m] = (sets[m] ?? 0) + SETS * perWeek;
    for (const m of MOVES[id].also) sets[m] = (sets[m] ?? 0) + (SETS * perWeek) / 2;
  }
  const out: Load = {};
  for (const m of Object.keys(sets) as MuscleId[]) out[m] = YEAR[LOW.includes(m) ? 'low' : 'up'] * dose(sets[m] ?? 0);
  return out;
}

/** Люди отвечают на тренировки по-разному: от половины до полутора средних. */
const SPREAD = [0.5, 1.4] as const;
/** Меньше этого лентой не заметить, см. */
const TINY = 0.4;

/** «31 → 31,5–33»: было, и от скольких до скольких может стать. null — почти не изменится. ratio — во сколько раз больше станет обхват в среднем за год. */
export function range(now: number, ratio: number, month: number): [number, number] | null {
  const add = now * (ratio - 1) * progress(month);
  if (add < TINY) return null;
  const half = (x: number) => Math.round(x * 2) / 2;
  const lo = half(now + add * SPREAD[0]);
  return [lo, Math.max(lo + 0.5, half(now + add * SPREAD[1]))];
}

// ---------- Форма тела по скану ----------

/** Во сколько раз толще анатомической модели того же роста: корпус по уровням, руки, ноги. То же, что Shape в src/three/shape.ts. */
export interface Shape {
  sh: number;
  w: number[];
  d: number[];
  arm: number;
  fore: number;
  thigh: number;
  calf: number;
}

/** Та же модель, измеренная тем же сканом: ошибки камеры в отношении сокращаются. */
const REF = { h: 169.8, shoulders: 54, chest: 100, arm: 30.5, thigh: 46.5, calf: 35.5, w: [34.5, 29, 29, 33.2, 38.2], d: [28, 25, 19.8, 23, 18.6], fore: 7.8 };
/** Из ширины плеч у модели на суставы приходится столько, остальное — дельты. */
const JOINTS = 0.705;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** heightCm нужен старым сканам: в них нет очертаний, только пять размеров. */
export function shapeOf(s: Scan, heightCm: number): Shape {
  const k = REF.h / (s.body?.h ?? heightCm);
  const arm = clamp((s.arm * k) / REF.arm, 0.65, 1.5);
  const chest = clamp((s.chest * k) / REF.chest, 0.7, 1.6);
  const calf = clamp((s.calf * k) / REF.calf, 0.7, 1.4);
  const body = s.body;
  const level = (xs: number[] | undefined, ref: number[]) => ref.map((r, i) => (xs ? clamp((xs[i] * k) / r, 0.65, 1.8) : 1 + (chest - 1) * (i < 2 ? 1 : 0.8)));
  return {
    sh: clamp(((s.shoulders * k) / REF.shoulders - (1 - JOINTS) * arm) / JOINTS, 0.82, 1.25),
    w: level(body?.w, REF.w),
    d: level(body?.d, REF.d),
    arm,
    fore: body ? clamp((body.fore * k) / REF.fore, 0.7, 1.4) : 1 + (arm - 1) * 0.6,
    thigh: clamp((s.thigh * k) / REF.thigh, 0.65, 1.5),
    calf,
  };
}
