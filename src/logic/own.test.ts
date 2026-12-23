import { describe, expect, it } from 'vitest';
import { checkBackup, makeBackup } from './backup';
import { setsPerMuscle, workLoad } from './muscles';
import { addOwn, ownLine, ownOrder, ownSets, ownStats, OWN_IDS, weekDone, type OwnLog } from './own';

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
