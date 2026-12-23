// Прогон правил на полутора сотнях случайных «жизней»: пропуски, болезнь, боль, походы, зал, план от Claude.
import { describe, expect, it } from 'vitest';
import { addDays, isoWeekday, type YMD } from './dates';
import { OWN_IDS, type OwnLog } from './own';
import { HOME_CODES, isGym, isHome, maxStep, type HomeCode } from './exercises';
import {
  activePains,
  buildPlan,
  dayStatus,
  deriveState,
  gymUpLimit,
  isLightWeek,
  stepsOn,
  type EntryLog,
  type Feel,
  type Pain,
  type Pause,
  type PlanEvent,
  type Profile,
  type Version,
  type Walk,
  type WorkoutLog,
} from './program';

/** Случайные числа с зерном: ошибку всегда можно повторить. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const START: YMD = '2026-12-21';

function life(seed: number) {
  const r = rng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T,>(xs: T[]) => xs[int(0, xs.length - 1)];
  const hasBar = r() < 0.4;
  const strength = r(); // насколько человеку легко
  const profile: Profile = {
    startDate: START,
    hasBar,
    pauses: [],
    initialSteps: Object.fromEntries(HOME_CODES.map((c) => [c, int(1, Math.min(3, maxStep(c, hasBar)))])) as Record<HomeCode, number>,
    days: pick([[1, 3, 5], [2, 4, 6], [1, 4], [3, 6], [2, 5, 7]]),
    gym: r() < 0.4 ? true : null,
  };
  const workouts: WorkoutLog[] = [];
  const pains: Pain[] = [];
  const walks: Walk[] = [];
  // Своё — со своими случайными числами. Кто-то отжимается по сотне каждый день, кто-то никогда.
  const r2 = rng(seed + 1_000_000);
  const own: OwnLog[] = [];
  const daily = r2() < 0.2;
  const often = r2() * 0.5;
  const plans: PlanEvent[] = [];
  const pauses: Pause[] = profile.pauses;
  let ts = 1;
  let lastFull: YMD | null = null;

  for (let d = 0; d < 7 * 30; d++) {
    const today = addDays(START, d);
    const open = pauses.find((p) => !p.to);
    if (open && r() < 0.25) open.to = today;
    else if (!open && r() < 0.01) pauses.push({ from: today });
    const sick = pauses.some((p) => !p.to);
    if (daily) own.push({ date: today, ts: ts++, ex: 'push', sets: [100] });
    if (r2() < often) own.push({ date: today, ts: ts++, ex: OWN_IDS[Math.floor(r2() * OWN_IDS.length)], sets: [1 + Math.floor(r2() * 120)] });
    if (r() < 0.03) walks.push({ date: today, kind: 'hike' });
    if (r() < 0.004) d += int(8, 25); // уехал, тренировок нет

    const st = dayStatus({ days: profile.days, workouts, today, sick, startDate: START, pauses });
    if (sick) expect(st.kind).toBe('sick');
    if (lastFull === addDays(today, -1) && !sick) expect(st.kind, `${seed} ${today}`).toBe('rest');
    if (st.kind === 'train') expect(profile.days).toContain(isoWeekday(today));
    if (st.kind !== 'train' && !(st.kind === 'rest' && st.canMakeUp && r() < 0.5)) continue;
    if (r() < 0.12) continue; // пропустил

    if (r() < 0.05) {
      const ex = pick([...HOME_CODES]);
      const now = stepsOn(profile, workouts, plans, today)[ex];
      plans.push({ date: today, ts: ts++, changes: [{ ex, step: Math.min(maxStep(ex, hasBar), now + int(-1, 1)) || 1, ...(r() < 0.4 ? { sets: int(1, 4) } : {}) }] });
    }

    const version: Version = r() < 0.75 ? 'full' : pick<Version>(['short', 'min']);
    const state = deriveState(profile, workouts, plans);
    const plan = buildPlan({ profile, state, workouts, pains, walks, own, date: today, version });
    const where = `жизнь ${seed}, ${today}, ${version}`;

    // --- то, что человек видит ---
    const hurt = activePains(pains, today);
    const steps = stepsOn(profile, workouts, plans, today);
    for (const it of plan.items) {
      const at = `${where}, ${it.ex}`;
      expect(hurt, at).not.toContain(it.ex);
      expect(Number.isInteger(it.sets) && it.sets >= 1 && it.sets <= 4, at).toBe(true);
      if (version !== 'full') expect(it.sets, at).toBe(1);
      if (it.eased) expect(plan.own.length, at).toBeGreaterThan(0);
      if (isHome(it.ex)) {
        expect(it.step, at).toBeGreaterThanOrEqual(1);
        expect(it.step, at).toBeLessThanOrEqual(maxStep(it.ex, hasBar));
        expect(it.step, at).toBe(steps[it.ex as HomeCode]);
      }
      if (it.hold) expect(it.target, at).toBeGreaterThan(0);
      else expect(it.target >= 8 && it.target <= 15, at).toBe(true);
      // Правило 4: за раз меняется что-то одно (если не было долгого перерыва).
      const prev = state[it.ex];
      if (prev && plan.brk !== 2) {
        const stepMoved = isHome(it.ex) ? it.step !== prev.step : it.kg !== (prev.kg ?? null);
        if (stepMoved) expect(it.changed, at).toBe('step');
        if (isHome(it.ex)) expect(Math.abs(it.step - prev.step), at).toBeLessThanOrEqual(1);
        if (version === 'full' && !plan.light && plan.brk === 0 && !it.eased) {
          const setsMoved = it.sets !== prev.sets;
          expect(stepMoved && setsMoved, at).toBe(false);
          expect(Math.abs(it.sets - prev.sets), at).toBeLessThanOrEqual(1);
          if (prev.locked) expect(it.sets, at).toBe(prev.sets);
        }
        if (it.kg != null && prev.kg != null) {
          expect(it.kg, at).toBeLessThanOrEqual(gymUpLimit(prev.kg));
          expect(it.kg, at).toBeGreaterThan(0);
        }
      }
      // Ступень вверх — только если прошлый раз всё получилось до верха и без «тяжело».
      if (prev && prev.pend > 0) {
        const past = workouts.filter((w) => w.version === 'full' && w.entries.some((e) => e.ex === it.ex));
        const e = past[past.length - 1].entries.find((x) => x.ex === it.ex)!;
        expect(e.sets.every((s) => s.feel !== 'hard'), at).toBe(true);
      }
    }
    if (version === 'full' && plan.gym) expect(plan.week, where).toBeGreaterThanOrEqual(5);
    // Из-за своего упражнение не пропадает из полной тренировки дважды подряд.
    if (version === 'full') {
      const last = workouts.filter((w) => w.version === 'full' && w.gym === plan.gym).at(-1);
      for (const x of plan.removed) if (x.reason === 'own' && last) expect(last.entries.map((e) => e.ex), where).toContain(x.ex);
    }
    expect(plan.light, where).toBe(version === 'full' && isLightWeek(plan.week));

    // --- тренировка ---
    const entries: EntryLog[] = [];
    for (const it of plan.items) {
      if (r() < 0.02) {
        pains.push({ date: today, ex: it.ex });
        continue;
      }
      if (r() < 0.03) continue; // пропустил упражнение
      const n = r() < 0.05 ? Math.max(1, it.sets - 1) : it.sets;
      const kg = isGym(it.ex) ? (it.kg ?? int(5, 30)) : undefined;
      entries.push({
        ex: it.ex,
        ...(isHome(it.ex) ? { step: it.step } : {}),
        planned: it.sets,
        ...(it.eased ? { eased: true } : {}),
        sets: Array.from({ length: n }, () => {
          const lucky = r() < 0.3 + strength * 0.6;
          const reps = it.hold ? (lucky ? it.target : int(1, it.target)) : lucky ? int(it.target, 15) : int(3, 12);
          const feel: Feel = r() < 0.15 ? 'hard' : r() < 0.5 ? 'ok' : 'easy';
          return { reps, feel, ...(kg != null ? { kg } : {}) };
        }),
      });
    }
    if (!entries.length) continue;
    const w: WorkoutLog = { date: today, ts: ts++, version, entries, ...(plan.gym ? { gym: plan.gym } : {}) };
    const before = deriveState(profile, workouts, plans);
    workouts.push(w);
    if (version === 'full') lastFull = today;
    else if (plan.brk !== 2) expect(deriveState(profile, workouts, plans), where).toEqual(before);
  }

  // Состояние зависит от дат, а не от порядка записей в базе.
  const end = deriveState(profile, workouts, plans);
  expect(deriveState(profile, [...workouts].reverse(), [...plans].reverse())).toEqual(end);
  return { workouts, end };
}

describe('правила на случайных историях', () => {
  it('150 жизней по 30 недель: ни одно правило не нарушено', () => {
    let total = 0;
    let top = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const { workouts, end } = life(seed);
      total += workouts.length;
      if ((end.push?.step ?? 0) >= 5) top++;
    }
    // Проверка самой проверки: тренировок много, и часть людей доходит до верхних ступеней.
    expect(total).toBeGreaterThan(5000);
    expect(top).toBeGreaterThan(5);
  }, 30_000);
});
