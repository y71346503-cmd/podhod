// Итоги тренировки, сравнение с прошлым разом, календарь месяца и фразы для голоса.
import { addDays, isoWeekday, type YMD } from './dates';
import { exName, isGym, isHome, stepDef, type ExId } from './exercises';
import { realSets, type EntryLog, type WorkoutLog } from './program';

/** 1 повтор, 2 повтора, 5 повторов. */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}
export const REPS: [string, string, string] = ['повтор', 'повтора', 'повторов'];
export const SECS: [string, string, string] = ['секунда', 'секунды', 'секунд'];
export const SECS_ACC: [string, string, string] = ['секунду', 'секунды', 'секунд'];
export const SETS: [string, string, string] = ['подход', 'подхода', 'подходов'];
export const MINS: [string, string, string] = ['минута', 'минуты', 'минут'];
export const WORKOUTS: [string, string, string] = ['тренировка', 'тренировки', 'тренировок'];

export const isHold = (ex: ExId, step?: number) => isHome(ex) && !!stepDef(ex, step ?? 1).hold;

/** Неразрывный пробел: число не отрывается от «с» и «кг» при переносе строки. */
const NB = '\u00a0';
const kgText = (kg: number) => `${String(kg).replace('.', ',')}${NB}кг`;

/** «12, 10» · «25, 20 с» · «8, 8, 8 по 12,5 кг», а с разным весом «8 × 10 кг, 8 × 12,5 кг» */
export function setsText(e: EntryLog): string {
  if (!e.sets.length) return '—';
  const reps = e.sets.map((s) => s.reps).join(', ');
  if (isHold(e.ex, e.step)) return `${reps}${NB}с`;
  const kg = e.sets[0].kg;
  if (e.sets.every((s) => s.kg === kg)) return kg ? `${reps} по${NB}${kgText(kg)}` : reps;
  return e.sets.map((s) => (s.kg ? `${s.reps}${NB}×${NB}${kgText(s.kg)}` : `${s.reps}`)).join(', ');
}

/** «Отжимания: 12, 10» */
export const setsLine = (e: EntryLog) => `${exName(e.ex, e.step)}: ${setsText(e)}`;

export interface SummaryLine {
  ex: ExId;
  name: string;
  text: string;
  /** Подпись сравнения; null — сравнивать не с чем или стало меньше (без упрёков) */
  vs: string | null;
}

export interface Summary {
  minutes: number;
  exercises: number;
  sets: number;
  reps: number;
  holdSec: number;
  lines: SummaryLine[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
function compare(e: EntryLog, prev: EntryLog | undefined): string | null {
  if (!prev) return 'первый раз';
  const hold = isHold(e.ex, e.step);
  if (isGym(e.ex)) {
    const kg = Math.max(0, ...e.sets.map((s) => s.kg ?? 0));
    const pkg = Math.max(0, ...prev.sets.map((s) => s.kg ?? 0));
    if (kg > pkg && pkg > 0) return `+${kgText(Math.round((kg - pkg) * 10) / 10)} к прошлому разу`;
    if (kg < pkg) return null; // вес меньше — повторы сравнивать нечестно
  }
  if (isHome(e.ex) && (e.step ?? 1) > (prev.step ?? 1)) return 'новая ступень';
  if (isHome(e.ex) && (e.step ?? 1) < (prev.step ?? 1)) return null;
  const d = sum(e.sets.map((s) => s.reps)) - sum(prev.sets.map((s) => s.reps));
  if (d > 0) return `+${d} ${plural(d, hold ? SECS_ACC : REPS)} к прошлому разу`;
  if (d === 0) return 'как в прошлый раз';
  return null;
}

/** «12, 10»: что вышло в прошлый раз на этой же ступени. null — ещё не делал. */
export function lastTime(ex: ExId, step: number | undefined, startedAt: number, history: WorkoutLog[]): string | null {
  const before = history.filter((w) => w.ts < startedAt).sort((a, b) => b.ts - a.ts);
  const e = before.flatMap((w) => w.entries).find((x) => x.ex === ex && realSets(x) > 0 && (!isHome(ex) || (x.step ?? 1) === (step ?? 1)));
  return e ? setsText(e) : null;
}

/** history — все сохранённые тренировки; сравниваем с последней до startedAt. */
export function summarize(entries: EntryLog[], startedAt: number, minutes: number, history: WorkoutLog[]): Summary {
  const done = entries.filter((e) => realSets(e) > 0);
  const before = history.filter((w) => w.ts < startedAt).sort((a, b) => b.ts - a.ts);
  const lines = done.map((e): SummaryLine => {
    const prev = before.flatMap((w) => w.entries).find((x) => x.ex === e.ex && realSets(x) > 0);
    return {
      ex: e.ex,
      name: exName(e.ex, e.step),
      text: setsText(e),
      vs: compare(e, prev),
    };
  });
  const amount = (hold: boolean) => sum(done.filter((e) => isHold(e.ex, e.step) === hold).flatMap((e) => e.sets.map((s) => s.reps)));
  return {
    minutes,
    exercises: done.length,
    sets: sum(done.map(realSets)),
    reps: amount(false),
    holdSec: amount(true),
    lines,
  };
}

// ---------- Календарь ----------
export const MONTHS_RU = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

/** Недели месяца с понедельника; дни чужого месяца — null. month: 1–12. */
export function monthGrid(year: number, month: number): (YMD | null)[][] {
  const first: YMD = `${year}-${String(month).padStart(2, '0')}-01`;
  const weeks: (YMD | null)[][] = [];
  let week: (YMD | null)[] = Array<YMD | null>(isoWeekday(first) - 1).fill(null);
  let d = first;
  while (Number(d.slice(5, 7)) === month) {
    week.push(d);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
    d = addDays(d, 1);
  }
  if (week.length) weeks.push([...week, ...Array<YMD | null>(7 - week.length).fill(null)]);
  return weeks;
}

export const shiftMonth = (y: number, m: number, by: number): [number, number] => {
  const i = y * 12 + (m - 1) + by;
  return [Math.floor(i / 12), (i % 12) + 1];
};

export interface Totals {
  workouts: number;
  sets: number;
  reps: number;
  minutes: number;
}

export function totals(ws: WorkoutLog[]): Totals {
  let sets = 0;
  let reps = 0;
  let minutes = 0;
  for (const w of ws) {
    minutes += w.min ?? 0;
    for (const e of w.entries) {
      sets += realSets(e);
      if (!isHold(e.ex, e.step)) reps += sum(e.sets.map((s) => s.reps));
    }
  }
  return { workouts: ws.length, sets, reps, minutes };
}

// ---------- Голос ----------
export function sayTarget(name: string, target: number, hold: boolean, sets: number, setNo: number, perSide = false): string {
  const what = `${target} ${plural(target, hold ? SECS_ACC : REPS)}${perSide ? ' на каждую сторону' : ''}`;
  if (setNo === 0) return `${name}. ${sets} ${plural(sets, SETS)} по ${what}.`;
  return `Подход ${setNo + 1}. ${what}.`;
}
