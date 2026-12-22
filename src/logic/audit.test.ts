// Случаи, найденные при строгой проверке приложения.
import { describe, expect, it } from 'vitest';
import { parseWorkoutText } from './parse';
import { checkPlanCode } from './planCode';
import { suggest, SEED_PLACES, SEED_PRODUCTS } from './places';
import { checkBackup } from './backup';
import { dayStatus, stepsOn, type Profile, type WorkoutLog } from './program';
import { measurePair } from './report';
import { activeMinutes, isStale, touch } from './session';
import type { ActiveSession } from '../db/db';

const START = '2026-12-22'; // вторник
const profile: Profile = {
  startDate: START,
  hasBar: false,
  pauses: [],
  initialSteps: { push: 2, pull: 1, legs: 2, shoulders: 1, core: 2 },
  days: [1, 3, 5],
  gym: null,
};
const full = (date: string, reps: number[], step = 2): WorkoutLog => ({
  date,
  ts: Date.parse(date),
  version: 'full',
  entries: [{ ex: 'push', step, sets: reps.map((r) => ({ reps: r, feel: 'ok' as const })) }],
});

describe('день и расписание', () => {
  const st = (today: string, workouts: WorkoutLog[], over = {}) =>
    dayStatus({ days: [1, 3, 5], workouts, today, sick: false, startDate: START, pauses: [], ...over });

  it('дни до начала программы не считаются пропущенными', () => {
    // Начал во вторник, в среду сделал, в четверг — просто отдых.
    expect(st('2026-12-24', [{ ...full('2026-12-23', [10]), version: 'short' }]).canMakeUp).toBe(false);
  });
  it('первую тренировку можно начать в любой день', () => {
    expect(st('2026-12-22', []).canMakeUp).toBe(true);
  });
  it('пропущенный день после начала можно перенести', () => {
    expect(st('2026-12-26', [full('2026-12-23', [10])]).canMakeUp).toBe(true);
  });
  it('дни болезни не считаются пропущенными', () => {
    const pauses = [{ from: '2026-12-25', to: '2026-12-26' }];
    expect(st('2026-12-26', [full('2026-12-23', [10])], { pauses }).canMakeUp).toBe(false);
  });
});

describe('запись текстом', () => {
  const sets = (t: string) => parseWorkoutText(t).entries.flatMap((e) => e.sets.map((s) => s.reps));

  it('ступень берётся с учётом положенного повышения', () => {
    const ws = [full('2026-12-23', [15, 15])];
    expect(stepsOn(profile, ws, [], '2026-12-25').push).toBe(3);
    expect(stepsOn(profile, [full('2026-12-23', [10, 9])], [], '2026-12-25').push).toBe(2);
  });

  it('запись за вчера берёт ступень того дня, а не сегодняшнюю', () => {
    const ws = [full('2026-12-23', [15, 15])];
    expect(stepsOn(profile, ws, [], '2026-12-22').push).toBe(2);
    expect(stepsOn(profile, ws, [], '2026-12-24').push).toBe(3);
  });
  it('время планки: 1:30, минута тридцать, 1 минута 30', () => {
    expect(sets('планка 1:30')).toEqual([90]);
    expect(sets('планка минута тридцать')).toEqual([90]);
    expect(sets('планка 1 минута 30')).toEqual([90]);
    expect(sets('планка минута минута')).toEqual([60, 60]);
    expect(sets('планка минута, 45')).toEqual([60, 45]);
  });
  it('килограммы — это вес, а не повторы', () => {
    const r = parseWorkoutText('жим лёжа 20 кг 10 10, тяга верхнего блока 12 12 по 30 килограмм');
    expect(r.entries.map((e) => e.sets)).toEqual([
      [{ reps: 10, kg: 20 }, { reps: 10, kg: 20 }],
      [{ reps: 12, kg: 30 }, { reps: 12, kg: 30 }],
    ]);
    expect(sets('тяга рюкзака 12 12 5 кг')).toEqual([12, 12]);
    expect(parseWorkoutText('жим лёжа 3 по 10 с весом 22,5 кг').entries[0].sets).toEqual([
      { reps: 10, kg: 22.5 }, { reps: 10, kg: 22.5 }, { reps: 10, kg: 22.5 },
    ]);
  });
  it('«не тяжело» и «не очень тяжело» — это нормально', () => {
    const f = (t: string) => parseWorkoutText(t).entries[0].sets.map((s) => s.feel);
    expect(f('отжимания 10 10 не тяжело')).toEqual(['ok', 'ok']);
    expect(f('отжимания 10 не очень тяжело')).toEqual(['ok']);
    expect(f('отжимания 10 нелегко')).toEqual(['hard']);
    expect(parseWorkoutText('отжимания 10 не тяжело').notes).toEqual([]);
  });
});

describe('код от Claude', () => {
  const cur = {
    push: { step: 2, sets: 2 }, pull: { step: 1, sets: 2 }, legs: { step: 2, sets: 2 },
    shoulders: { step: 1, sets: 2 }, core: { step: 2, sets: 2 },
  };
  it('кавычки-ёлочки и “лапки” внутри пояснения не ломают код', () => {
    const r = checkPlanCode('Вот код: {"v":1,"changes":[{"ex":"push","step":3}],"note":"ступень «Отжимания», это “норма”"}', cur, false);
    expect(r.ok && r.note).toBe('ступень «Отжимания», это “норма”');
  });
  it('кавычки, которые испортил телефон, чинятся', () => {
    const r = checkPlanCode('{“v”:1,“changes”:[{“ex”:“push”,“step”:3}],\u00a0“note”:“дальше”}', cur, false);
    expect(r.ok && r.changes).toEqual([{ ex: 'push', step: 3 }]);
  });
  it('перенос строки внутри пояснения', () => {
    const r = checkPlanCode('{"v":1,"changes":[{"ex":"push","step":3}],"note":"первая\nвторая"}', cur, false);
    expect(r.ok && r.note).toBe('первая вторая');
  });
});

describe('что поесть', () => {
  it('не предлагает место, которое вот-вот закроется, и показывает время', () => {
    const at = (minutes: number) => suggest({ places: SEED_PLACES, products: SEED_PRODUCTS, minutes, dayIndex: 0 });
    const late = at(21 * 60 + 45); // часть кафе до 22:00
    expect(late.filter((o) => o.place).every((o) => o.place!.close === '23:00')).toBe(true);
    expect(at(13 * 60)[0].until).toMatch(/^\d\d:\d\d$/);
  });
});

describe('замеры', () => {
  it('«было» — первый замер именно этого места', () => {
    const ms = [
      { date: '2026-12-22', chest: 90, arm: null },
      { date: '2027-01-20', chest: null, arm: 28 },
      { date: '2027-02-20', chest: 93, arm: 29 },
      { date: '2027-03-20', chest: 94, arm: null },
    ];
    expect(measurePair(ms, 'chest')).toEqual({ was: 90, now: 94 });
    expect(measurePair(ms, 'arm')).toEqual({ was: 28, now: 29 });
    expect(measurePair(ms.slice(0, 1), 'chest')).toEqual({ was: null, now: 90 });
    expect(measurePair(ms.slice(0, 1), 'arm')).toBeNull();
  });
});

describe('копия данных', () => {
  const settings = {
    key: 'me', weightKg: 60, adult: false, days: [1, 3, 5], hasBar: false, gym: null, startDate: START,
    initialSteps: profile.initialSteps, pauses: [],
  };
  const file = (tables: object) => JSON.stringify({ app: 'podhod', v: 1, exportedAt: '2026-12-22T10:00:00Z', tables });

  it('хорошая копия проходит', () => {
    expect(checkBackup(file({ settings: [settings], workouts: [{ id: 1, ...full('2026-12-23', [10]) }] })).ok).toBe(true);
  });
  it('испорченные записи не принимаются — иначе приложение не откроется', () => {
    expect(checkBackup(file({ settings: [{ key: 'me', weightKg: 60 }] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [{ ...settings, startDate: 'вчера' }] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [settings], workouts: [{ date: '2026-12-23' }] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [settings], workouts: [{ ...full('2026-12-23', [10]), entries: [{ ex: 'нет', sets: [] }] }] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [settings], foods: ['x'] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [settings], places: [{ id: 'a', name: 'A' }] })).ok).toBe(false);
    expect(checkBackup(file({ settings: [settings], exportedAt: 5 })).ok).toBe(false);
  });
});

describe('идущая тренировка', () => {
  const MIN = 60_000;
  const t0 = Date.parse('2026-12-23T19:40:00Z'); // 23:40 в Ереване
  const s = { date: '2026-12-23', startedAt: t0, touchedAt: t0, activeMs: 0, entries: [] } as unknown as ActiveSession;

  it('в полночь не обрывается, если ей занимаются', () => {
    const later = touch(s, t0 + 4 * MIN);
    expect(isStale(later, '2026-12-24', t0 + 25 * MIN)).toBe(false);
  });
  it('забытая до утра закрывается', () => {
    expect(isStale(s, '2026-12-24', t0 + 10 * 60 * MIN)).toBe(true);
  });
  it('в тот же день её можно продолжить и через несколько часов', () => {
    expect(isStale(s, '2026-12-23', t0 + 5 * 60 * MIN)).toBe(false);
  });
  it('долгая пауза не раздувает длительность', () => {
    let x = touch(s, t0 + 3 * MIN);
    x = touch(x, t0 + 6 * MIN);
    x = touch(x, t0 + 306 * MIN);
    expect(activeMinutes(x)).toBe(11);
  });
});
