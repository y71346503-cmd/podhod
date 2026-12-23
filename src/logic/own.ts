// Своё: то, что человек сделал сам, без плана. «Отжимания 100», «бег 20 минут».
// Программу это не трогает: ступени и подходы растут только по полным тренировкам.
import { addDays, mondayOf, type YMD } from './dates';
import type { WorkoutLog } from './program';
import type { MuscleId } from './technique';

export type OwnUnit = 'reps' | 'sec' | 'min';
export type OwnId = 'push' | 'squat' | 'pullup' | 'abs' | 'plank' | 'lunge' | 'dips' | 'burpee' | 'rope' | 'run' | 'bike' | 'swim' | 'other';

export interface OwnLog {
  id?: number;
  date: YMD;
  ts: number;
  ex: OwnId;
  /** Только у «другого»: как назвал и в чём считал */
  name?: string;
  unit?: OwnUnit;
  /** Сколько за каждый заход: 40, 60 */
  sets: number[];
}

interface OwnDef {
  name: string;
  unit: OwnUnit;
  main: MuscleId[];
  also: MuscleId[];
}

export const OWN: Record<OwnId, OwnDef> = {
  push: { name: 'Отжимания', unit: 'reps', main: ['chest', 'triceps'], also: ['frontDelt', 'abs'] },
  squat: { name: 'Приседания', unit: 'reps', main: ['quads', 'glutes'], also: ['hamstrings', 'lowerBack'] },
  pullup: { name: 'Подтягивания', unit: 'reps', main: ['lats', 'biceps'], also: ['rearDelt', 'forearms', 'traps'] },
  abs: { name: 'Пресс', unit: 'reps', main: ['abs'], also: ['obliques'] },
  plank: { name: 'Планка', unit: 'sec', main: ['abs'], also: ['obliques', 'lowerBack'] },
  lunge: { name: 'Выпады', unit: 'reps', main: ['quads', 'glutes'], also: ['hamstrings'] },
  dips: { name: 'Брусья', unit: 'reps', main: ['triceps', 'chest'], also: ['frontDelt'] },
  burpee: { name: 'Бёрпи', unit: 'reps', main: ['quads', 'chest'], also: ['triceps', 'glutes', 'abs'] },
  rope: { name: 'Скакалка', unit: 'reps', main: ['calves'], also: ['quads', 'forearms'] },
  run: { name: 'Бег', unit: 'min', main: ['quads', 'calves'], also: ['hamstrings', 'glutes'] },
  bike: { name: 'Велосипед', unit: 'min', main: ['quads'], also: ['glutes', 'calves'] },
  swim: { name: 'Плавание', unit: 'min', main: ['lats'], also: ['frontDelt', 'triceps', 'abs'] },
  other: { name: 'Другое', unit: 'reps', main: [], also: [] },
};
export const OWN_IDS = Object.keys(OWN) as OwnId[];
export const UNIT_RU: Record<OwnUnit, string> = { reps: 'Повторы', sec: 'Секунды', min: 'Минуты' };
/** Больше за раз не бывает: защита от лишнего нуля. */
export const UNIT_MAX: Record<OwnUnit, number> = { reps: 9999, sec: 7200, min: 1440 };
export const QUICK: Record<OwnUnit, number[]> = { reps: [5, 10, 25, 50], sec: [10, 30, 60], min: [5, 10, 30] };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const ownTotal = (o: Pick<OwnLog, 'sets'>) => sum(o.sets);
export const ownUnit = (o: Pick<OwnLog, 'ex' | 'unit'>): OwnUnit => (o.ex === 'other' ? (o.unit ?? 'reps') : OWN[o.ex].unit);
export const ownName = (o: Pick<OwnLog, 'ex' | 'name'>): string => (o.ex === 'other' ? o.name?.trim() || OWN.other.name : OWN[o.ex].name);

const NB = '\u00a0';
/** «100», «90 с», «20 мин» */
export const amount = (n: number, unit: OwnUnit) => (unit === 'reps' ? `${n}` : `${n}${NB}${unit === 'sec' ? 'с' : 'мин'}`);
/** «100» или «100 (40, 60)» */
export const ownText = (o: OwnLog) => amount(ownTotal(o), ownUnit(o)) + (o.sets.length > 1 ? ` (${o.sets.join(', ')})` : '');
export const ownLine = (o: OwnLog) => `${ownName(o)}: ${ownText(o)}`;

/** Одно и то же занятие: у «другого» ещё и название с единицей. */
export const sameOwn = (a: Pick<OwnLog, 'ex' | 'name' | 'unit'>, b: Pick<OwnLog, 'ex' | 'name' | 'unit'>) =>
  a.ex === b.ex && (a.ex !== 'other' || (ownName(a).toLowerCase() === ownName(b).toLowerCase() && ownUnit(a) === ownUnit(b)));

/** Ещё один заход за тот же день складывается в ту же запись. */
export function addOwn(all: OwnLog[], x: Omit<OwnLog, 'id' | 'sets'> & { n: number }): OwnLog {
  const { n, ...rest } = x;
  const old = all.find((o) => o.date === x.date && sameOwn(o, x));
  return old ? { ...old, sets: [...old.sets, n] } : { ...rest, sets: [n] };
}

/** Сколько это в обычных подходах — только для карты мышц. */
export function ownSets(o: OwnLog): number {
  const per = { reps: o.ex === 'rope' ? 100 : 15, sec: 40, min: 10 }[ownUnit(o)];
  return Math.min(10, sum(o.sets.map((n) => Math.max(1, Math.round(n / per)))));
}

/**
 * Неделя для человека: дни, когда сделал своё, тоже идут в счёт, но не больше плана.
 * «7 из 3» никому не нужно, а «0 из 3» после сотни отжиманий — неправда.
 */
export function weekDone(days: number[], workouts: Pick<WorkoutLog, 'date'>[], own: Pick<OwnLog, 'date'>[], today: YMD) {
  const mon = mondayOf(today);
  const sun = addDays(mon, 6);
  const inWeek = (xs: { date: YMD }[]) => xs.map((x) => x.date).filter((d) => d >= mon && d <= sun);
  const ws = new Set(inWeek(workouts));
  const all = new Set([...ws, ...inWeek(own)]);
  return { done: Math.max(ws.size, Math.min(days.length, all.size)), planned: days.length };
}

export interface OwnStat {
  key: OwnLog;
  total: number;
  days: number;
  best: number;
}
/** По каждому занятию: сколько всего, сколько дней и лучший день. Частые — первыми. */
export function ownStats(own: OwnLog[]): OwnStat[] {
  const out: OwnStat[] = [];
  for (const o of own) {
    const n = ownTotal(o);
    const s = out.find((x) => sameOwn(x.key, o));
    if (s) {
      s.total += n;
      s.days += 1;
      s.best = Math.max(s.best, n);
    } else out.push({ key: o, total: n, days: 1, best: n });
  }
  return out.sort((a, b) => b.days - a.days || b.total - a.total);
}

/** Что показать в выборе: сначала то, что записывал недавно, «Другое» всегда последнее. */
export function ownOrder(own: OwnLog[]): OwnId[] {
  const seen = new Map<OwnId, number>();
  for (const o of own) seen.set(o.ex, Math.max(seen.get(o.ex) ?? 0, o.ts));
  const rest = OWN_IDS.filter((x) => x !== 'other');
  return [...rest.sort((a, b) => (seen.get(b) ?? 0) - (seen.get(a) ?? 0)), 'other'];
}
