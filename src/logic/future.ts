// Как тело может измениться от тренировок: только мышцы, без веса и жира. Это осторожная оценка, а не обещание.
import type { Load } from './muscles';
import { OWN } from './own';
import { PARTS, type Part, type Scan } from './pose/scan';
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

/** Сколько весила бы модель при своём росте, кг. */
const REF_KG = 58;
/** Из скольких уровней корпуса сделана форма. */
const N = REF.w.length;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Мягкий предел: небольшие отличия остаются как есть, а чем дальше, тем труднее уйти. */
const soft = (x: number, lim: number) => lim * Math.tanh(x / lim);
/** То же, но совсем невозможному не верим: это ошибка камеры, а не человек. */
const sane = (x: number, lim: number) => soft(x, lim) / (1 + (x / (2.2 * lim)) ** 6);

/** Плавная линия, ближайшая к точкам: у тела нет ступенек между уровнями, а у ошибок камеры есть. k — насколько важна плавность. */
export function smoothLine(v: number[], k: number): number[] {
  // Минимум Σ(x − v)² + k·Σ(вторая разность x)²: система с положительной матрицей, хватает простого спуска Гаусса.
  const n = v.length;
  const M = v.map((_, i) => v.map((_, j) => (i === j ? 1 : 0)));
  for (let i = 1; i < n - 1; i++)
    for (const [a, x] of [[i - 1, 1], [i, -2], [i + 1, 1]] as const) for (const [b, y] of [[i - 1, 1], [i, -2], [i + 1, 1]] as const) M[a][b] += k * x * y;
  const r = v.slice();
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const f = M[j][i] / M[i][i];
      for (let c = i; c < n; c++) M[j][c] -= f * M[i][c];
      r[j] -= f * r[i];
    }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) r[i] -= M[i][c] * r[c];
    r[i] /= M[i][i];
  }
  return r;
}

/** Рост нужен старым сканам: в них нет очертаний. Вес подсказывает общее сложение. */
interface Me {
  heightCm?: number | null;
  weightKg?: number;
}

/** Что закрыла одежда. Рукав — это футболка: под ней и грудь, и плечи. */
const hidden = (s: Scan): Part[] => (s.rough?.includes('arm') ? [...new Set<Part>([...s.rough, 'shoulders', 'chest'])] : (s.rough ?? []));

/** Размеры, которым фигура не поверила, и сколько вышло по росту и весу, см. Их закрыла одежда или ошиблась камера. */
export function guessed(s: Scan, me: Me = {}): Partial<Record<Part, number>> {
  const f = shapeOf(s, me);
  const k = REF.h / (s.body?.h ?? me.heightCm ?? REF.h);
  const used: Record<Part, number> = { shoulders: JOINTS * f.sh + (1 - JOINTS) * f.arm, chest: (f.w[0] + f.d[0]) / 2, arm: f.arm, thigh: f.thigh, calf: f.calf };
  const out: Partial<Record<Part, number>> = {};
  const under = hidden(s);
  for (const p of PARTS) {
    const cm = (used[p] * REF[p]) / k;
    const off = Math.abs(Math.log(s[p] / cm)) > 0.13;
    // Одежда только прибавляет: если камера увидела меньше, чем вышло, правда — у камеры.
    if (off || under.includes(p)) out[p] = Math.round((off ? cm : Math.min(cm, s[p])) * 2) / 2;
  }
  return out;
}

/** Скан, который не стыдно показать: невозможные размеры заменены оценкой и помечены как примерные. */
export function believable(s: Scan, me: Me = {}): Scan {
  const g = guessed(s, me);
  const rough = PARTS.filter((p) => g[p] != null);
  return { ...s, ...g, ...(rough.length ? { rough } : {}) };
}

/** То же для всех замеров: и на экране, и в отчёте должны быть одни и те же числа. */
export const believed = <M extends { scan?: Scan | null }>(ms: M[], me: Me): M[] => ms.map((m) => (m.scan ? { ...m, scan: believable(m.scan, me) } : m));

/**
 * Размеры → форма. Камера ошибается, а одежда прибавляет, поэтому верим размерам не поровну:
 * точным — почти полностью, тем, что закрыла одежда, — слегка. Недостающее берём из общего сложения:
 * его задают рост с весом и точные размеры. Так фигура остаётся человеком при любом скане.
 */
export function shapeOf(s: Scan, me: Me = {}): Shape {
  const h = s.body?.h ?? me.heightCm ?? REF.h;
  const k = REF.h / h;
  const ln = (cm: number, ref: number) => Math.log(clamp((cm * k) / ref, 0.4, 2.5));
  const rough = (p: Part) => !!s.rough?.includes(p);
  const dressed = !!s.rough?.length;

  // Общее сложение: во сколько раз человек толще модели, логарифм.
  const byKg = me.weightKg ? clamp(Math.log((me.weightKg / REF_KG) * k ** 3) / 2, -0.25, 0.4) : 0;
  const votes: [number, number][] = [[byKg, me.weightKg ? 4 : 1]];
  for (const p of ['chest', 'arm', 'thigh', 'calf'] as const) if (!rough(p)) votes.push([byKg + sane(ln(s[p], REF[p]) - byKg, me.weightKg ? 0.2 : 0.35), dressed ? 0.4 : 1]);
  const build = votes.reduce((a, [x, w]) => a + x * w, 0) / votes.reduce((a, [, w]) => a + w, 0);

  /** Размер, которому верим на trust, но не дальше lim от общего сложения. Одежда только прибавляет: если вышло меньше сложения, это правда. */
  const near = (x: number, trust: number, lim: number) => build + sane((x - build) * (x < build ? Math.max(trust, 0.6) : trust), lim);
  const limb = (p: 'arm' | 'thigh' | 'calf') => near(ln(s[p], REF[p]), rough(p) ? 0.12 : dressed ? 0.35 : 1, rough(p) ? 0.06 : dressed ? 0.12 : 0.24);
  const arm = limb('arm');
  const thigh = limb('thigh');
  const calf = limb('calf');

  const trust = dressed ? 0.35 : 1;
  const level = (xs: number[] | undefined, ref: number[], lim: number) =>
    smoothLine(ref.map((r, i) => near(xs ? ln(xs[i], r) : ln(s.chest, REF.chest) * (i < 2 ? 1 : 0.8), trust, lim)), dressed ? 3 : 0.6);
  const w = level(s.body?.w, REF.w, dressed ? 0.12 : 0.24);
  const d = level(s.body?.d, REF.d, dressed ? 0.16 : 0.34);

  const joints = Math.log(clamp(((s.shoulders * k) / REF.shoulders - (1 - JOINTS) * Math.exp(arm)) / JOINTS, 0.6, 1.6));
  // Плечи — это кости: от сложения зависят слабо.
  const sh = build * 0.35 + sane(joints - build * 0.35, dressed ? 0.1 : 0.16);
  // Грудная клетка не бывает шире плеч: иначе она врезалась бы в руки.
  const over = Math.max(0, w[0] - sh - 0.1);
  const W = w.map((x, i) => x - over * (1 - i / N) ** 2);

  const fore = s.body && !dressed ? near(ln(s.body.fore, REF.fore), 1, 0.25) : build + (arm - build) * 0.6;
  const e = Math.exp;
  return { sh: e(sh), w: W.map(e), d: d.map(e), arm: e(arm), fore: e(fore), thigh: e(thigh), calf: e(calf) };
}
