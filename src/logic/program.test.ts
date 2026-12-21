import { describe, expect, it } from 'vitest';
import type { ExId } from './exercises';
import {
  buildPlan,
  dayStatus,
  deriveState,
  gymUp,
  gymUpLimit,
  placeFromTest,
  programWeek,
  retestDue,
  toggleDay,
  weekProgress,
  type Feel,
  type PlanEvent,
  type Profile,
  type SetLog,
  type Version,
  type WorkoutLog,
} from './program';

// 21.12.2026 — понедельник, начало программы.
const START = '2026-12-21';

const profile = (over: Partial<Profile> = {}): Profile => ({
  startDate: START,
  hasBar: false,
  pauses: [],
  initialSteps: { push: 2, pull: 1, legs: 2, shoulders: 1, core: 2 },
  days: [1, 3, 5],
  gym: null,
  ...over,
});

const S = (reps: number[], feel: Feel = 'ok', kg?: number): SetLog[] =>
  reps.map((r) => ({ reps: r, feel, ...(kg != null ? { kg } : {}) }));

let ts = 1;
function W(
  date: string,
  entries: Partial<Record<ExId, SetLog[]>>,
  version: Version = 'full',
  extra: Partial<WorkoutLog> = {},
): WorkoutLog {
  return {
    date,
    ts: ts++,
    version,
    entries: Object.entries(entries).map(([ex, sets]) => ({ ex: ex as ExId, sets: sets as SetLog[] })),
    ...extra,
  };
}

function plan(
  p: Profile,
  workouts: WorkoutLog[],
  date: string,
  version: Version = 'full',
  extra: { plans?: PlanEvent[]; pains?: { date: string; ex: ExId }[]; walks?: { date: string; kind: 'walk' | 'hike' }[] } = {},
) {
  return buildPlan({
    profile: p,
    state: deriveState(p, workouts, extra.plans ?? []),
    workouts,
    pains: extra.pains ?? [],
    walks: extra.walks ?? [],
    date,
    version,
  });
}
const item = (pl: ReturnType<typeof plan>, ex: ExId) => pl.items.find((i) => i.ex === ex);

describe('стартовые ступени по тесту', () => {
  it('слабый тест — всё с первой ступени', () => {
    expect(placeFromTest({ date: START, push: 0, squat: 5, plank: 10 }, false)).toEqual({
      push: 1, pull: 1, legs: 1, shoulders: 1, core: 1,
    });
  });
  it('средний тест', () => {
    expect(placeFromTest({ date: START, push: 12, squat: 25, plank: 40 }, false)).toEqual({
      push: 3, pull: 1, legs: 2, shoulders: 1, core: 2,
    });
  });
  it('подтягивания учитываются только с турником', () => {
    expect(placeFromTest({ date: START, push: 20, squat: 40, plank: 90, pullups: 5 }, true).pull).toBe(4);
    expect(placeFromTest({ date: START, push: 20, squat: 40, plank: 90, pullups: 9 }, false).pull).toBe(1);
  });
});

describe('план: состав версий', () => {
  it('полная: разминка и 5 упражнений, по 2 подхода', () => {
    const pl = plan(profile(), [], START);
    expect(pl.warmup).toBe(true);
    expect(pl.items.map((i) => i.ex)).toEqual(['push', 'pull', 'legs', 'shoulders', 'core']);
    expect(pl.items.every((i) => i.sets === 2)).toBe(true);
  });
  it('короткая: отжимания, тяга, приседания по 1 подходу', () => {
    const pl = plan(profile(), [], START, 'short');
    expect(pl.warmup).toBe(false);
    expect(pl.items.map((i) => [i.ex, i.sets])).toEqual([['push', 1], ['pull', 1], ['legs', 1]]);
  });
  it('минимум: 1 подход отжиманий и 1 подход приседаний', () => {
    const pl = plan(profile(), [], START, 'min');
    expect(pl.items.map((i) => [i.ex, i.sets])).toEqual([['push', 1], ['legs', 1]]);
  });
  it('короткая и минимум засчитывают день, но не двигают ступень', () => {
    const ws = [W('2026-12-21', { push: S([15]), legs: S([15]) }, 'short')];
    expect(item(plan(profile(), ws, '2026-12-23'), 'push')?.step).toBe(2);
    expect(weekProgress([1, 3, 5], ws, '2026-12-23')).toEqual({ done: 1, planned: 3 });
  });
  it('планка: цель в секундах по ступени', () => {
    const it2 = item(plan(profile(), [], START), 'core');
    expect(it2?.hold).toBe(true);
    expect(it2?.target).toBe(30);
  });
});

describe('правило 1: 15 во всех подходах и не тяжело → следующая ступень', () => {
  it('ступень вверх, цель снова 8', () => {
    const ws = [W('2026-12-21', { push: S([15, 15]) })];
    const pi = item(plan(profile(), ws, '2026-12-23'), 'push');
    expect(pi?.step).toBe(3);
    expect(pi?.target).toBe(8);
  });
  it('если хоть один подход тяжело — остаёмся', () => {
    const ws = [W('2026-12-21', { push: [{ reps: 15, feel: 'ok' }, { reps: 15, feel: 'hard' }] })];
    expect(item(plan(profile(), ws, '2026-12-23'), 'push')?.step).toBe(2);
  });
  it('14 повторов — остаёмся, цель на повтор больше', () => {
    const ws = [W('2026-12-21', { push: S([14, 12]) })];
    const pi = item(plan(profile(), ws, '2026-12-23'), 'push');
    expect(pi?.step).toBe(2);
    expect(pi?.target).toBe(15);
  });
  it('планка: удержал цель во всех подходах — дольше', () => {
    const ws = [W('2026-12-21', { core: S([30, 31]) })];
    const ci = item(plan(profile(), ws, '2026-12-23'), 'core');
    expect(ci?.step).toBe(3);
    expect(ci?.target).toBe(45);
  });
  it('в зале: вес вверх на маленький шаг, не больше 10%', () => {
    const p = profile({ gym: true });
    const ws = [
      W('2027-01-18', { g_bench: S([15, 15, 15], 'ok', 20) }, 'full', { gym: 'A' }),
      W('2027-01-20', { g_row: S([12, 12, 12], 'ok', 30) }, 'full', { gym: 'B' }),
    ];
    const pl = plan(p, ws, '2027-01-22');
    expect(pl.gym).toBe('A');
    const b = item(pl, 'g_bench');
    expect(b?.kg).toBe(21);
    expect(b?.kgMax).toBe(22);
    for (const kg of [5, 6, 8, 12.5, 20, 33, 60]) expect(gymUp(kg)).toBeLessThanOrEqual(kg * 1.1);
    expect(gymUpLimit(20)).toBe(22);
  });
  it('на последней ступени выше не идём', () => {
    const p = profile({ initialSteps: { push: 5, pull: 3, legs: 5, shoulders: 3, core: 5 } });
    const ws = [W('2026-12-21', { push: S([15, 15]), pull: S([15, 15]) })];
    const pl = plan(p, ws, '2026-12-23');
    expect(item(pl, 'push')?.step).toBe(5);
    expect(item(pl, 'pull')?.step).toBe(3); // без турника спина заканчивается на 3-й
  });
});

describe('правило 2: меньше 8 в первом подходе две тренировки подряд → ступень назад', () => {
  it('два раза подряд — назад', () => {
    const ws = [W('2026-12-21', { push: S([6, 5]) }), W('2026-12-23', { push: S([7, 6]) })];
    expect(item(plan(profile(), ws, '2026-12-25'), 'push')?.step).toBe(1);
  });
  it('один раз — остаёмся', () => {
    const ws = [W('2026-12-21', { push: S([6, 5]) })];
    expect(item(plan(profile(), ws, '2026-12-23'), 'push')?.step).toBe(2);
  });
  it('если между ними была нормальная тренировка — остаёмся', () => {
    const ws = [
      W('2026-12-21', { push: S([6, 5]) }),
      W('2026-12-23', { push: S([10, 9]) }),
      W('2026-12-25', { push: S([7, 6]) }),
    ];
    expect(item(plan(profile(), ws, '2026-12-28'), 'push')?.step).toBe(2);
  });
});

describe('правило 3: недели 1–4 по 2 подхода, дальше по 3, больше 4 не бывает', () => {
  const month1 = ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((d) => W(d, { push: S([10, 10]) }));
  it('месяц 1 — по 2', () => {
    expect(item(plan(profile(), month1.slice(0, 2), '2027-01-04'), 'push')?.sets).toBe(2);
  });
  it('с 5-й недели — по 3', () => {
    expect(programWeek(START, '2027-01-18')).toBe(5);
    expect(item(plan(profile(), month1, '2027-01-18'), 'push')?.sets).toBe(3);
  });
  it('даже после плана на 4 подхода больше 4 не становится', () => {
    const plans: PlanEvent[] = [{ date: '2027-01-12', ts: 999, changes: [{ ex: 'push', sets: 4 }] }];
    const ws = [...month1, W('2027-01-18', { push: S([10, 10, 10, 10]) })];
    expect(item(plan(profile(), ws, '2027-01-20', 'full', { plans }), 'push')?.sets).toBe(4);
  });
});

describe('правило 4: за раз меняется что-то одно', () => {
  it('ступень вверх на 5-й неделе — подходы прибавятся только в следующий раз', () => {
    const ws = [
      ...['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((d) => W(d, { push: S([10, 10]) })),
      W('2027-01-15', { push: S([15, 15]) }),
    ];
    const first = item(plan(profile(), ws, '2027-01-18'), 'push');
    expect(first).toMatchObject({ step: 3, sets: 2, changed: 'step' });
    const ws2 = [...ws, W('2027-01-18', { push: S([9, 9]) })];
    const second = item(plan(profile(), ws2, '2027-01-20'), 'push');
    expect(second).toMatchObject({ step: 3, sets: 3, changed: 'sets' });
  });
});

describe('правило 5: между полными тренировками минимум день отдыха', () => {
  const days = [1, 3, 5];
  it('после полной тренировки вчера сегодня отдых, даже если день по плану', () => {
    const ws = [W('2026-12-22', { push: S([10, 10]) })]; // перенёс на вторник
    expect(dayStatus({ days, workouts: ws, today: '2026-12-23', sick: false })).toEqual({
      kind: 'rest',
      reason: 'after-full',
    });
  });
  it('после короткой вчера можно тренироваться', () => {
    const ws = [W('2026-12-22', { push: S([10]) }, 'short')];
    expect(dayStatus({ days, workouts: ws, today: '2026-12-23', sick: false }).kind).toBe('train');
  });
  it('в день не по плану — отдых, но пропущенную можно перенести', () => {
    expect(dayStatus({ days, workouts: [], today: '2026-12-22', sick: false })).toEqual({
      kind: 'rest',
      reason: 'not-scheduled',
      canMakeUp: true,
    });
    const ws = [W('2026-12-21', { push: S([10, 10]) })];
    expect(dayStatus({ days, workouts: ws, today: '2026-12-23', sick: false }).kind).toBe('train');
    const all = [...ws, W('2026-12-23', { push: S([10, 10]) }), W('2026-12-25', { push: S([10, 10]) })];
    expect(dayStatus({ days, workouts: all, today: '2026-12-27', sick: false }).canMakeUp).toBe(false);
  });
  it('выбрать два дня подряд нельзя', () => {
    expect(toggleDay([1, 3, 5], 2).error).toBeTruthy();
    expect(toggleDay([1, 3, 5], 7).error).toBeTruthy(); // вс и пн рядом
    expect(toggleDay([1, 3], 5).days).toEqual([1, 3, 5]);
    expect(toggleDay([1, 3, 5], 3).days).toEqual([1, 5]);
  });
});

describe('правило 6: каждая 7-я неделя лёгкая', () => {
  const ws = [
    ...['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'].map((d) => W(d, { push: S([10, 10]) })),
    W('2027-01-18', { push: S([10, 10, 10]) }),
    W('2027-01-25', { push: S([10, 10, 10]) }),
    W('2027-01-29', { push: S([10, 10, 10]) }),
  ];
  it('подходов вдвое меньше', () => {
    const pl = plan(profile(), ws, '2027-02-01');
    expect(pl.week).toBe(7);
    expect(pl.light).toBe(true);
    expect(item(pl, 'push')?.sets).toBe(2); // 3 → 2
  });
  it('лёгкая неделя не двигает ступень', () => {
    const ws2 = [...ws, W('2027-02-01', { push: S([15, 15]) })];
    expect(item(plan(profile(), ws2, '2027-02-03'), 'push')?.step).toBe(2);
  });
});

describe('правило 7: перерыв', () => {
  const base = [W('2026-12-21', { push: S([10, 10]) })];
  it('7 дней — без изменений', () => {
    const pl = plan(profile(), base, '2026-12-28');
    expect(pl.brk).toBe(0);
    expect(item(pl, 'push')).toMatchObject({ step: 2, sets: 2 });
  });
  it('больше 7 дней — на подход меньше', () => {
    const pl = plan(profile(), base, '2026-12-30');
    expect(pl.brk).toBe(1);
    expect(item(pl, 'push')).toMatchObject({ step: 2, sets: 1 });
  });
  it('больше 14 дней — ещё и на ступень легче', () => {
    const pl = plan(profile(), base, '2027-01-06');
    expect(pl.brk).toBe(2);
    expect(item(pl, 'push')).toMatchObject({ step: 1, sets: 1 });
  });
  it('после перерыва ступень остаётся легче и дальше', () => {
    const ws = [...base, W('2027-01-06', { push: S([12]) })];
    expect(item(plan(profile(), ws, '2027-01-08'), 'push')?.step).toBe(1);
  });
});

describe('правило 8: «Болею» — пауза без потери прогресса', () => {
  const ws = [W('2026-12-21', { push: S([15, 15]) }), W('2026-12-23', { legs: S([12, 12]) })];
  const sick = profile({ pauses: [{ from: '2026-12-24', to: '2027-01-03' }] });
  it('недели программы на паузе не идут', () => {
    expect(programWeek(START, '2027-01-04', sick.pauses)).toBe(1);
    expect(programWeek(START, '2027-01-04')).toBe(3);
  });
  it('ступени сохраняются', () => {
    expect(deriveState(sick, ws)).toEqual(deriveState(profile(), ws));
  });
  it('после болезни работает правило 7', () => {
    const pl = plan(sick, ws, '2027-01-04');
    expect(pl.brk).toBe(1);
    expect(item(pl, 'legs')).toMatchObject({ step: 2, sets: 1 });
    expect(item(pl, 'push')?.step).toBe(3); // прогресс до болезни на месте
    expect(dayStatus({ days: [1, 3, 5], workouts: ws, today: '2027-01-04', sick: true }).kind).toBe('sick');
  });
});

describe('«Болит» и поход', () => {
  it('«Болит» убирает упражнение сегодня и на 7 дней', () => {
    const pains = [{ date: '2026-12-21', ex: 'push' as ExId }];
    expect(item(plan(profile(), [], '2026-12-21', 'full', { pains }), 'push')).toBeUndefined();
    expect(item(plan(profile(), [], '2026-12-28', 'full', { pains }), 'push')).toBeUndefined();
    expect(item(plan(profile(), [], '2026-12-30', 'full', { pains }), 'push')).toBeDefined();
  });
  it('после похода вчера — сегодня без ног', () => {
    const walks = [{ date: '2026-12-22', kind: 'hike' as const }];
    const pl = plan(profile(), [], '2026-12-23', 'full', { walks });
    expect(item(pl, 'legs')).toBeUndefined();
    expect(pl.removed).toEqual([{ ex: 'legs', reason: 'hike' }]);
    const walkOnly = plan(profile(), [], '2026-12-23', 'full', { walks: [{ date: '2026-12-22', kind: 'walk' }] });
    expect(item(walkOnly, 'legs')).toBeDefined();
  });
});

describe('зал', () => {
  it('с 5-й недели при доступе в зал тренировки А и Б по очереди', () => {
    const p = profile({ gym: true });
    expect(plan(p, [], '2027-01-11').gym).toBeUndefined(); // ещё месяц 1
    const a = plan(p, [], '2027-01-18');
    expect(a.gym).toBe('A');
    expect(a.firstGym).toBe(true);
    expect(a.items.map((i) => i.ex)).toEqual(['g_bench', 'g_pulldown', 'g_goblet', 'g_lateral', 'core']);
    const ws = [W('2027-01-18', { g_bench: S([12, 12, 12], 'ok', 10) }, 'full', { gym: 'A' })];
    const b = plan(p, ws, '2027-01-20');
    expect(b.gym).toBe('B');
    expect(b.items.map((i) => i.ex)).toEqual(['g_seated_press', 'g_row', 'g_rdl', 'push', 'g_curl']);
    expect(item(b, 'g_row')?.kg).toBeNull(); // вес подбирается в первый раз
  });
  it('без зала продолжаем домашние ступени', () => {
    expect(plan(profile({ gym: false }), [], '2027-01-18').gym).toBeUndefined();
  });
});

describe('правка истории пересчитывает ступени', () => {
  it('удалили тренировку — ступень вернулась', () => {
    const ws = [W('2026-12-21', { push: S([15, 15]) })];
    expect(deriveState(profile(), ws).push?.pend).toBe(1);
    expect(deriveState(profile(), []).push?.pend).toBe(0);
  });
});

describe('повтор теста раз в 4 недели', () => {
  it('через 28 дней пора', () => {
    const tests = [{ date: START, push: 5, squat: 10, plank: 20 }];
    expect(retestDue(tests, '2027-01-17')).toBe(false);
    expect(retestDue(tests, '2027-01-18')).toBe(true);
  });
});
