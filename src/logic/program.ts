// Программа и правила нагрузки. Только чистые функции: состояние каждого упражнения
// выводится заново из истории (тренировки + планы от Claude), поэтому правка или
// удаление записи в истории сразу честно пересчитывает ступени.
import { addDays, diffDays, isoWeekday, mondayOf, type YMD } from './dates';
import {
  GYM,
  GYM_A,
  GYM_B,
  HOME_CODES,
  LEG_IDS,
  isGym,
  isHome,
  maxStep,
  stepDef,
  type ExId,
  type GymId,
  type HomeCode,
} from './exercises';
import { ownHits, type OwnLog } from './own';

export type Feel = 'easy' | 'ok' | 'hard';
export type Version = 'full' | 'short' | 'min';

export interface SetLog {
  /** Повторы; для планки — секунды */
  reps: number;
  feel?: Feel;
  kg?: number;
}

export interface EntryLog {
  ex: ExId;
  step?: number;
  sets: SetLog[];
  /** Сколько подходов было в плане */
  planned?: number;
  /** Мышцы устали от своего, подход был убран: по такому дню ступень не меняем */
  eased?: boolean;
}

/** Сделанные подходы. Ноль остаётся в записи, чтобы план дал ступень полегче, но подходом и нагрузкой не считается. */
export const realSets = (e: EntryLog) => e.sets.filter((x) => x.reps > 0).length;

export interface WorkoutLog {
  id?: number;
  date: YMD;
  ts: number;
  version: Version;
  gym?: 'A' | 'B';
  entries: EntryLog[];
  note?: string;
  source?: 'app' | 'text';
  /** Сколько минут длилась (только из приложения) */
  min?: number;
}

export interface PlanChange {
  ex: HomeCode;
  step?: number;
  sets?: number;
}

export interface PlanEvent {
  id?: number;
  date: YMD;
  ts: number;
  changes: PlanChange[];
  note?: string;
}

export interface Pause {
  from: YMD;
  to?: YMD;
}

export interface ExState {
  step: number;
  sets: number;
  /** Сколько полных тренировок подряд первый подход был слабым */
  low: number;
  /** Отложенное изменение ступени (или веса в зале) к следующей тренировке */
  pend: -1 | 0 | 1;
  /** Подходы задал Claude — автоматически не трогаем */
  locked?: boolean;
  /** Рабочий вес в зале */
  kg?: number;
}

export type ProgramState = { [K in ExId]?: ExState };

export interface StrengthTest {
  id?: number;
  date: YMD;
  push: number;
  squat: number;
  plank: number;
  pullups?: number | null;
}

export interface Profile {
  startDate: YMD;
  hasBar: boolean;
  pauses: Pause[];
  initialSteps: Record<HomeCode, number>;
  days: number[];
  gym: boolean | null;
}

export interface Pain {
  id?: number;
  date: YMD;
  ex: ExId;
}

export interface Walk {
  id?: number;
  date: YMD;
  kind: 'walk' | 'hike';
}

export const REPS_MIN = 8;
export const REPS_MAX = 15;
export const MAX_SETS = 4;
export const REST_SEC = 90;
export const PAIN_DAYS = 7;
/** Столько обычных подходов своего за сегодня и вчера — и упражнение отдыхает (60 отжиманий) */
export const OWN_REST = 4;
/** А после стольких — на подход меньше (30 отжиманий) */
export const OWN_EASE = 2;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

// ---------- Стартовые ступени по тесту ----------

export function placeFromTest(t: StrengthTest, hasBar: boolean): Record<HomeCode, number> {
  const push = t.push <= 2 ? 1 : t.push <= 7 ? 2 : t.push <= 20 ? 3 : 4;
  const legs = t.squat < 10 ? 1 : t.squat < 30 ? 2 : 3;
  const core = t.plank >= 90 ? 5 : t.plank >= 75 ? 4 : t.plank >= 56 ? 3 : t.plank >= 38 ? 2 : 1;
  const p = hasBar ? (t.pullups ?? 0) : 0;
  const pull = Math.min(p >= 8 ? 5 : p >= 4 ? 4 : p >= 1 ? 2 : 1, maxStep('pull', hasBar));
  const shoulders = t.push >= 15 ? 2 : 1;
  return { push, pull, legs, shoulders, core };
}

// ---------- Недели ----------

/** Дни паузы («Болею») внутри отрезка [from, to). */
export function pausedDays(pauses: Pause[], from: YMD, to: YMD): number {
  let total = 0;
  for (const p of pauses) {
    const a = p.from > from ? p.from : from;
    const end = p.to ?? to;
    const b = end < to ? end : to;
    const d = diffDays(a, b);
    if (d > 0) total += d;
  }
  return total;
}

/** Неделя программы, с 1. Дни болезни не считаются. */
export function programWeek(start: YMD, date: YMD, pauses: Pause[] = []): number {
  const days = diffDays(start, date) - pausedDays(pauses, start, date);
  return Math.max(1, Math.floor(days / 7) + 1);
}

/** Правило 3: недели 1–4 по 2 подхода, дальше по 3. */
export const baseSets = (week: number) => (week <= 4 ? 2 : 3);

/** Правило 6: каждая 7-я неделя лёгкая. */
export const isLightWeek = (week: number) => week % 7 === 0;
export const halveSets = (n: number) => Math.max(1, Math.round(n / 2));

/** Правило 7: 0 — без перерыва, 1 — больше 7 дней, 2 — больше 14 дней. */
export function breakLevel(last: YMD | null, date: YMD): 0 | 1 | 2 {
  if (!last) return 0;
  const gap = diffDays(last, date);
  return gap > 14 ? 2 : gap > 7 ? 1 : 0;
}

export function lastWorkoutDate(workouts: WorkoutLog[], before: YMD): YMD | null {
  let last: YMD | null = null;
  for (const w of workouts) if (w.date < before && (!last || w.date > last)) last = w.date;
  return last;
}

// ---------- Вес в зале ----------

const roundHalf = (x: number) => Math.round(x * 2) / 2;

/** Самый маленький шаг вверх: около 5%, не меньше 0,5 кг. */
export function gymUp(kg: number): number {
  const inc = Math.max(0.5, roundHalf(kg * 0.05));
  return roundHalf(kg + inc);
}

/** Потолок прибавки: +10%, вниз до 0,5 кг. */
export const gymUpLimit = (kg: number) => Math.max(gymUp(kg), Math.floor(kg * 1.1 * 2) / 2);

export const gymDown = (kg: number) => Math.max(0.5, roundHalf(kg * 0.9));

// ---------- Одно упражнение ----------

export function holdTarget(id: ExId, step: number): number | null {
  return id === 'core' ? (stepDef('core', step).hold ?? null) : null;
}

export function newGymState(week: number): ExState {
  return { step: 1, sets: baseSets(week), low: 0, pend: 0 };
}

export function initialState(steps: Record<HomeCode, number>): ProgramState {
  const st: ProgramState = {};
  for (const c of HOME_CODES) st[c] = { step: steps[c], sets: 2, low: 0, pend: 0 };
  return st;
}

/**
 * Что меняется перед тренировкой. Правило 4: за раз меняется что-то одно —
 * или ступень (вес), или число подходов.
 */
export function transition(
  prev: ExState,
  id: ExId,
  ctx: { week: number; hasBar: boolean },
): { s: ExState; changed: 'step' | 'sets' | null } {
  const s = { ...prev };
  let changed: 'step' | 'sets' | null = null;
  if (s.pend !== 0) {
    if (isHome(id)) s.step += s.pend;
    else if (s.kg != null) s.kg = s.pend > 0 ? gymUp(s.kg) : gymDown(s.kg);
    s.pend = 0;
    changed = 'step';
  } else if (!s.locked && s.sets < Math.min(MAX_SETS, baseSets(ctx.week))) {
    s.sets += 1;
    changed = 'sets';
  }
  if (isHome(id)) s.step = clamp(s.step, 1, maxStep(id, ctx.hasBar));
  s.sets = clamp(s.sets, 1, MAX_SETS);
  return { s, changed };
}

/** Правила 1 и 2: оценка после обычной полной тренировки. */
export function evaluate(
  prev: ExState,
  id: ExId,
  sets: SetLog[],
  planned: number,
  hasBar: boolean,
): ExState {
  const s = { ...prev };
  const reps = sets.map((x) => x.reps);
  if (reps.length === 0) return s;
  const hold = holdTarget(id, s.step);
  const top = hold ?? REPS_MAX;
  const weak = hold ? Math.ceil(hold * 0.6) : REPS_MIN;
  const allTop = reps.length >= planned && reps.every((r) => r >= top);
  const anyHard = sets.some((x) => x.feel === 'hard');
  if (allTop && !anyHard) {
    const atMax = isHome(id) ? s.step >= maxStep(id, hasBar) : s.kg == null;
    s.pend = atMax ? 0 : 1;
    s.low = 0;
  } else if (reps[0] < weak) {
    s.low += 1;
    if (s.low >= 2) {
      const atMin = isHome(id) ? s.step <= 1 : s.kg == null || s.kg <= 0.5;
      s.pend = atMin ? 0 : -1;
      s.low = 0;
    }
  } else {
    s.low = 0;
  }
  return s;
}

/** Правило 7, вторая часть: после перерыва больше 14 дней всё на ступень легче. */
export function afterLongBreak(st: ProgramState): ProgramState {
  const out: ProgramState = {};
  for (const [id, s] of Object.entries(st) as [ExId, ExState][]) {
    out[id] = {
      ...s,
      step: isHome(id) ? Math.max(1, s.step - 1) : s.step,
      kg: s.kg != null ? gymDown(s.kg) : s.kg,
      pend: 0,
      low: 0,
    };
  }
  return out;
}

export function applyPlan(st: ProgramState, changes: PlanChange[]): ProgramState {
  const out: ProgramState = { ...st };
  for (const c of changes) {
    const s = { ...(out[c.ex] as ExState) };
    if (c.step != null) s.step = c.step;
    if (c.sets != null) {
      s.sets = c.sets;
      s.locked = true;
    }
    s.pend = 0;
    s.low = 0;
    out[c.ex] = s;
    if (c.sets != null) {
      for (const id of Object.keys(out) as ExId[]) {
        if (isGym(id) && GYM[id].code === c.ex) out[id] = { ...(out[id] as ExState), sets: c.sets, locked: true };
      }
    }
  }
  return out;
}

const lastKg = (sets: SetLog[]): number | undefined => {
  for (let i = sets.length - 1; i >= 0; i--) if (sets[i].kg != null) return sets[i].kg;
  return undefined;
};

export function plannedSetsFor(sets: number, week: number, brk: number): number {
  let n = sets;
  if (isLightWeek(week)) n = halveSets(n);
  if (brk > 0) n = Math.max(1, n - 1);
  return n;
}

/** Ступени, которые положены в этот день: с учётом отложенного повышения и перерыва. */
export function stepsOn(
  profile: Pick<Profile, 'startDate' | 'hasBar' | 'pauses' | 'initialSteps'>,
  workouts: WorkoutLog[],
  plans: PlanEvent[],
  date: YMD,
): Record<HomeCode, number> {
  // Запись за вчера не должна видеть то, чего вчера ещё не было.
  const st0 = deriveState(profile, workouts.filter((w) => w.date <= date), plans.filter((p) => p.date <= date));
  const st = breakLevel(lastWorkoutDate(workouts, date), date) === 2 ? afterLongBreak(st0) : st0;
  const week = programWeek(profile.startDate, date, profile.pauses);
  const step = (c: HomeCode) => transition(st[c] ?? newGymState(week), c, { week, hasBar: profile.hasBar }).s.step;
  return Object.fromEntries(HOME_CODES.map((c) => [c, step(c)])) as Record<HomeCode, number>;
}

/** Текущее состояние программы: проигрываем историю по порядку. */
export function deriveState(
  profile: Pick<Profile, 'startDate' | 'hasBar' | 'pauses' | 'initialSteps'>,
  workouts: WorkoutLog[],
  plans: PlanEvent[] = [],
): ProgramState {
  let st = initialState(profile.initialSteps);
  type Ev = { date: YMD; ts: number; w?: WorkoutLog; p?: PlanEvent };
  const evs: Ev[] = [
    ...workouts.map((w) => ({ date: w.date, ts: w.ts, w })),
    ...plans.map((p) => ({ date: p.date, ts: p.ts, p })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts);

  let last: YMD | null = null;
  for (const ev of evs) {
    if (ev.p) {
      st = applyPlan(st, ev.p.changes);
      continue;
    }
    const w = ev.w as WorkoutLog;
    const brk = breakLevel(last, w.date);
    if (brk === 2) st = afterLongBreak(st);
    if (w.version === 'full') {
      const week = programWeek(profile.startDate, w.date, profile.pauses);
      const light = isLightWeek(week) || brk > 0;
      for (const e of w.entries) {
        const prev = st[e.ex] ?? newGymState(week);
        let { s } = transition(prev, e.ex, { week, hasBar: profile.hasBar });
        if (isHome(e.ex) && e.step) s.step = clamp(e.step, 1, maxStep(e.ex, true));
        const kg = lastKg(e.sets);
        if (isGym(e.ex) && kg != null) s.kg = kg;
        const planned = e.planned ?? plannedSetsFor(s.sets, week, brk);
        if (!light && !e.eased) s = evaluate(s, e.ex, e.sets, planned, profile.hasBar);
        st = { ...st, [e.ex]: s };
      }
    }
    if (!last || w.date > last) last = w.date;
  }
  return st;
}

// ---------- План на день ----------

export interface PlanItem {
  ex: ExId;
  step: number;
  sets: number;
  /** Цель: повторы или секунды */
  target: number;
  hold: boolean;
  kg?: number | null;
  kgMax?: number;
  changed: 'step' | 'sets' | null;
  /** На подход меньше: эти мышцы уже поработали */
  eased?: boolean;
}

export interface DayPlan {
  version: Version;
  week: number;
  light: boolean;
  brk: 0 | 1 | 2;
  gym?: 'A' | 'B';
  firstGym: boolean;
  warmup: boolean;
  items: PlanItem[];
  removed: { ex: ExId; reason: 'pain' | 'hike' | 'own' }[];
  /** Своё, из-за которого план стал легче */
  own: OwnLog[];
}

export function activePains(pains: Pain[], date: YMD): ExId[] {
  return pains
    .filter((p) => {
      const d = diffDays(p.date, date);
      return d >= 0 && d <= PAIN_DAYS;
    })
    .map((p) => p.ex);
}

export const painUntil = (p: Pain): YMD => addDays(p.date, PAIN_DAYS);

function suggestReps(
  id: ExId,
  s: ExState,
  workouts: WorkoutLog[],
  date: YMD,
  changed: 'step' | 'sets' | null,
): number {
  if (changed === 'step') return REPS_MIN;
  const past = workouts
    .filter((w) => w.version === 'full' && w.date < date)
    .sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  for (const w of past) {
    const e = w.entries.find((x) => x.ex === id && (isGym(id) || x.step == null || x.step === s.step));
    if (e && e.sets.length) return clamp(e.sets[0].reps + 1, REPS_MIN, REPS_MAX);
  }
  return REPS_MIN;
}

export function gymSession(workouts: WorkoutLog[], date: YMD): 'A' | 'B' {
  const n = workouts.filter((w) => w.gym && w.date < date).length;
  return n % 2 === 0 ? 'A' : 'B';
}

export function gymMode(profile: Pick<Profile, 'gym' | 'startDate' | 'pauses'>, date: YMD): boolean {
  return profile.gym === true && programWeek(profile.startDate, date, profile.pauses) >= 5;
}

export function buildPlan(inp: {
  profile: Profile;
  state: ProgramState;
  workouts: WorkoutLog[];
  pains: Pain[];
  walks: Walk[];
  /** Сделанное сверх плана */
  own?: OwnLog[];
  date: YMD;
  version: Version;
}): DayPlan {
  const { profile, workouts, date, version } = inp;
  const week = programWeek(profile.startDate, date, profile.pauses);
  const brk = breakLevel(lastWorkoutDate(workouts, date), date);
  const light = version === 'full' && isLightWeek(week);
  const st = brk === 2 ? afterLongBreak(inp.state) : inp.state;

  let ids: ExId[];
  let gym: 'A' | 'B' | undefined;
  if (version === 'full') {
    if (gymMode(profile, date)) {
      gym = gymSession(workouts, date);
      ids = gym === 'A' ? GYM_A : GYM_B;
    } else ids = [...HOME_CODES];
  } else if (version === 'short') ids = ['push', 'pull', 'legs'];
  else ids = ['push', 'legs'];

  const removed: DayPlan['removed'] = [];
  const pained = activePains(inp.pains, date);
  const hits = ownHits(inp.own ?? [], date);
  const hitOf = (id: ExId) => hits[isGym(id) ? GYM[id].code : id];
  const because = new Set<OwnLog>();
  // Дважды подряд упражнение из-за своего не убираем: иначе у того, кто отжимается каждый день, оно не росло бы никогда.
  const prevSame = workouts
    .filter((w) => w.version === 'full' && w.gym === gym && w.date < date)
    .reduce<WorkoutLog | null>((a, w) => (!a || w.date > a.date || (w.date === a.date && w.ts > a.ts) ? w : a), null);
  const hikeYesterday = inp.walks.some((w) => w.kind === 'hike' && w.date === addDays(date, -1));
  ids = ids.filter((id) => {
    if (pained.includes(id)) {
      removed.push({ ex: id, reason: 'pain' });
      return false;
    }
    if (hikeYesterday && LEG_IDS.includes(id)) {
      removed.push({ ex: id, reason: 'hike' });
      return false;
    }
    const hit = hitOf(id);
    if (hit && hit.n >= OWN_REST && (!prevSame || prevSame.entries.some((e) => e.ex === id))) {
      removed.push({ ex: id, reason: 'own' });
      hit.by.forEach((o) => because.add(o));
      return false;
    }
    return true;
  });

  const items: PlanItem[] = ids.map((id) => {
    const prev = st[id] ?? newGymState(week);
    const { s, changed } = transition(prev, id, { week, hasBar: profile.hasBar });
    let sets = 1;
    if (version === 'full') sets = plannedSetsFor(s.sets, week, brk);
    const hit = hitOf(id);
    const eased = !!hit && hit.n >= OWN_EASE && sets > 1;
    if (eased) {
      sets -= 1;
      hit.by.forEach((o) => because.add(o));
    }
    const hold = holdTarget(id, s.step);
    const item: PlanItem = {
      ex: id,
      step: s.step,
      sets,
      target: hold ?? suggestReps(id, s, workouts, date, changed),
      hold: hold != null,
      changed,
    };
    if (eased) item.eased = true;
    if (isGym(id)) {
      item.kg = s.kg ?? null;
      if (changed === 'step' && prev.kg != null && prev.pend > 0) item.kgMax = gymUpLimit(prev.kg);
    }
    return item;
  });

  return {
    version,
    week,
    light,
    brk,
    gym,
    firstGym: !!gym && !workouts.some((w) => w.gym),
    warmup: version === 'full',
    items,
    removed,
    own: [...because].sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts),
  };
}

// ---------- Расписание ----------

export function weekProgress(days: number[], workouts: WorkoutLog[], today: YMD) {
  const mon = mondayOf(today);
  const sun = addDays(mon, 6);
  const dates = new Set(workouts.filter((w) => w.date >= mon && w.date <= sun).map((w) => w.date));
  return { done: dates.size, planned: days.length };
}

export interface DayStatus {
  kind: 'sick' | 'done' | 'rest' | 'train';
  reason?: 'after-full' | 'not-scheduled';
  /** Сегодня не по плану, но потренироваться можно: пропущен день или это самая первая тренировка */
  canMakeUp?: boolean;
}

export function dayStatus(inp: {
  days: number[];
  workouts: WorkoutLog[];
  today: YMD;
  sick: boolean;
  startDate?: YMD;
  pauses?: Pause[];
}): DayStatus {
  const { days, workouts, today } = inp;
  if (inp.sick) return { kind: 'sick' };
  if (workouts.some((w) => w.date === today)) return { kind: 'done' };
  const y = addDays(today, -1);
  // Правило 5: между полными тренировками минимум день отдыха.
  if (workouts.some((w) => w.date === y && w.version === 'full')) return { kind: 'rest', reason: 'after-full' };
  if (days.includes(isoWeekday(today))) return { kind: 'train' };
  const wp = weekProgress(days, workouts, today);
  const mon = mondayOf(today);
  const missed = days.some((d) => {
    const dt = addDays(mon, d - 1);
    if (dt >= today || (inp.startDate && dt < inp.startDate)) return false;
    if (inp.pauses?.some((p) => p.from <= dt && (!p.to || dt < p.to))) return false;
    return !workouts.some((w) => w.date === dt);
  });
  return {
    kind: 'rest',
    reason: 'not-scheduled',
    canMakeUp: !workouts.length || (missed && wp.done < wp.planned),
  };
}

/** Ближайший день тренировки после сегодняшнего. */
export function nextWorkout(days: number[], workouts: WorkoutLog[], today: YMD): YMD | null {
  const full = workouts.some((w) => w.date === today && w.version === 'full');
  for (let i = full ? 2 : 1; i <= 9; i++) {
    const d = addDays(today, i);
    if (days.includes(isoWeekday(d))) return d;
  }
  return null;
}

const nextDay = (d: number) => (d === 7 ? 1 : d + 1);
const prevDay = (d: number) => (d === 1 ? 7 : d - 1);

export function hasAdjacentDays(days: number[]): boolean {
  return days.some((d) => days.includes(nextDay(d)));
}

export function toggleDay(days: number[], d: number): { days: number[]; error?: string } {
  if (days.includes(d)) return { days: days.filter((x) => x !== d) };
  if (days.includes(prevDay(d)) || days.includes(nextDay(d)))
    return { days, error: 'Между тренировками нужен день отдыха' };
  return { days: [...days, d].sort((a, b) => a - b) };
}

export function retestDue(tests: StrengthTest[], today: YMD): boolean {
  if (!tests.length) return false;
  const last = tests.reduce((a, b) => (a.date > b.date ? a : b));
  return diffDays(last.date, today) >= 28;
}

export const isGymId = (id: ExId): id is GymId => isGym(id);
