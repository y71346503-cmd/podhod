import { describe, expect, it } from 'vitest';
import { checkBackup, makeBackup } from './backup';
import { setsPerMuscle, workLoad } from './muscles';
import type { HomeCode } from './exercises';
import { buildPlan, deriveState, type Profile, type WorkoutLog } from './program';
import { addOwn, ownLine, ownNote, ownOrder, ownSets, ownStats, OWN_IDS, weekDone, type OwnLog } from './own';

const log = (over: Partial<OwnLog> = {}): OwnLog => ({ date: '2026-12-23', ts: 1, ex: 'push', sets: [100], ...over });

describe('своё', () => {
  it('«отжимания 100» — одна строка', () => {
    expect(ownLine(log())).toBe('Отжимания: 100');
    expect(ownLine(log({ ex: 'plank', sets: [60, 45] }))).toBe('Планка: 105\u00a0с (60, 45)');
    expect(ownLine(log({ ex: 'other', name: ' Турник, вис ', unit: 'min', sets: [3] }))).toBe('Турник, вис: 3\u00a0мин');
  });
  it('второй заход за день складывается, а другой день — новая запись', () => {
    const a = { ...addOwn([], { date: '2026-12-23', ts: 1, ex: 'push', n: 40 }), id: 7 };
    const b = addOwn([a], { date: '2026-12-23', ts: 2, ex: 'push', n: 60 });
    expect(b).toMatchObject({ id: 7, sets: [40, 60] });
    expect(addOwn([a], { date: '2026-12-24', ts: 3, ex: 'push', n: 5 })).toEqual({ date: '2026-12-24', ts: 3, ex: 'push', sets: [5] });
  });
  it('у «другого» разные названия не смешиваются', () => {
    const a = log({ ex: 'other', name: 'Йога', unit: 'min', sets: [20] });
    expect(addOwn([a], { date: a.date, ts: 2, ex: 'other', name: 'йога', unit: 'min', n: 10 }).sets).toEqual([20, 10]);
    expect(addOwn([a], { date: a.date, ts: 2, ex: 'other', name: 'Бокс', unit: 'min', n: 10 }).sets).toEqual([10]);
  });
  it('неделя: свои дни идут в счёт, но не больше плана', () => {
    const w = (date: string) => ({ date });
    const days = [1, 3, 5];
    expect(weekDone(days, [], [w('2026-12-22')], '2026-12-23')).toEqual({ done: 1, planned: 3 });
    expect(weekDone(days, [w('2026-12-22')], [w('2026-12-22')], '2026-12-23').done).toBe(1);
    expect(weekDone(days, [], ['21', '22', '23', '24', '25', '26'].map((d) => w(`2026-12-${d}`)), '2026-12-23').done).toBe(3);
    expect(weekDone(days, ['21', '22', '23', '25'].map((d) => w(`2026-12-${d}`)), [w('2026-12-26')], '2026-12-23').done).toBe(4);
    expect(weekDone(days, [], [w('2026-12-20')], '2026-12-23').done).toBe(0);
  });
  it('итоги и порядок выбора', () => {
    const xs = [log(), log({ date: '2026-12-22', sets: [30, 20] }), log({ ex: 'run', sets: [20], ts: 9 })];
    expect(ownStats(xs)[0]).toMatchObject({ total: 150, days: 2, best: 100 });
    const order = ownOrder(xs);
    expect(order.slice(0, 2)).toEqual(['run', 'push']);
    expect(order.at(-1)).toBe('other');
    expect([...order].sort()).toEqual([...OWN_IDS].sort());
  });
  it('карта мышц видит своё, но сотня повторов её не забивает', () => {
    expect(ownSets(log())).toBe(7);
    expect(ownSets(log({ sets: [5000] }))).toBe(10);
    expect(setsPerMuscle([], [log({ sets: [15] })])).toMatchObject({ chest: 1, frontDelt: 0.5 });
    expect(workLoad([], [log({ ex: 'other', name: 'Йога', unit: 'min' })])).toEqual({});
  });
  it('копия данных хранит своё и не пускает битое', () => {
    const settings = { key: 'me', weightKg: 60, adult: true, startDate: '2026-12-01', days: [1, 3], initialSteps: { push: 1, pull: 1, legs: 1, shoulders: 1, core: 1 } };
    const file = (own: unknown[]) => JSON.stringify(makeBackup({ settings: [settings], own }));
    expect(checkBackup(file([log()])).ok).toBe(true);
    for (const bad of [{ ...log(), ex: 'нет' }, { ...log(), sets: [] }, { ...log(), sets: ['5'] }, { ...log(), date: 'вчера' }, { ...log(), unit: 'км' }]) expect(checkBackup(file([bad])).ok).toBe(false);
  });
});

describe('план бережёт то, что уже поработало само', () => {
  const profile: Profile = { startDate: '2026-12-07', hasBar: false, pauses: [], initialSteps: { push: 2, pull: 1, legs: 2, shoulders: 1, core: 1 }, days: [1, 3, 5], gym: null };
  const day = '2026-12-23';
  const plan = (own: OwnLog[], over: Partial<Parameters<typeof buildPlan>[0]> = {}) =>
    buildPlan({ profile, state: deriveState(profile, over.workouts ?? []), workouts: [], pains: [], walks: [], date: day, version: 'full', own, ...over });
  const ids = (p: ReturnType<typeof plan>) => p.items.map((i) => i.ex);
  const sets = (p: ReturnType<typeof plan>, ex: string) => p.items.find((i) => i.ex === ex)?.sets;
  const full = (date: string, exs: HomeCode[]): WorkoutLog => ({ date, ts: 1, version: 'full', entries: exs.map((ex) => ({ ex, planned: 2, sets: [{ reps: 9 }, { reps: 9 }] })) });

  it('вчера 100 отжиманий: грудь отдыхает, плечам на подход меньше, остальное как обычно', () => {
    const p = plan([log({ date: '2026-12-22' })]);
    expect(ids(p)).toEqual(['pull', 'legs', 'shoulders', 'core']);
    expect([sets(p, 'pull'), sets(p, 'legs'), sets(p, 'shoulders')]).toEqual([2, 2, 1]);
    expect(ownNote(p, day)).toBe('Вчера сам: отжимания 100. Даём отдых: грудь. На подход меньше: плечи.');
  });
  it('30 — на подход меньше, а 15 плана не меняют', () => {
    expect(sets(plan([log({ sets: [30] })]), 'push')).toBe(1);
    const p = plan([log({ sets: [15] })]);
    expect(sets(p, 'push')).toBe(2);
    expect(ownNote(p, day)).toBeNull();
  });
  it('сегодня и вчера складываются, позавчера уже не считается', () => {
    expect(ids(plan([log({ sets: [30] }), log({ date: '2026-12-22', sets: [30] })]))).not.toContain('push');
    expect(sets(plan([log({ date: '2026-12-21' })]), 'push')).toBe(2);
    expect(sets(plan([log({ date: '2026-12-24' })]), 'push')).toBe(2);
  });
  it('короткий день: много — убираем, немного — один подход остаётся', () => {
    expect(ids(plan([log()], { version: 'short' }))).toEqual(['pull', 'legs']);
    const p = plan([log({ sets: [30] })], { version: 'short' });
    expect(sets(p, 'push')).toBe(1);
    expect(p.own).toEqual([]);
  });
  it('дважды подряд не убираем: кто отжимается каждый день, всё равно растёт', () => {
    const p = plan([log({ date: '2026-12-22' })], { workouts: [full('2026-12-21', ['pull', 'legs', 'core'])] });
    expect(sets(p, 'push')).toBe(1);
    expect(ids(plan([log({ date: '2026-12-22' })], { workouts: [full('2026-12-21', ['push', 'pull'])] }))).not.toContain('push');
  });
  it('облегчённый подход ступень не двигает', () => {
    const top = (eased?: boolean): WorkoutLog => ({ date: '2026-12-21', ts: 1, version: 'full', entries: [{ ex: 'push', planned: 1, sets: [{ reps: 15 }], ...(eased ? { eased } : {}) }] });
    expect(deriveState(profile, [top()]).push?.pend).toBe(1);
    expect(deriveState(profile, [top(true)]).push?.pend).toBe(0);
  });
  it('«другое» план не трогает, а незнакомых мышц в нём нет', () => {
    const p = plan([log({ ex: 'other', name: 'Йога', unit: 'min', sets: [90] })]);
    expect(ids(p)).toEqual(['push', 'pull', 'legs', 'shoulders', 'core']);
    expect(p.own).toEqual([]);
  });
});
