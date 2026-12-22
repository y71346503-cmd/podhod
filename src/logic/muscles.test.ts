import { describe, expect, it } from 'vitest';
import { exLoad, setsPerMuscle, topMuscles, workLoad } from './muscles';
import { nextWorkout } from './program';
import { TECH } from './technique';

const sets = (n: number) => Array.from({ length: n }, () => ({ reps: 10 }));

describe('мышцы за тренировку', () => {
  it('в упражнении главные ярче помощников', () => {
    const l = exLoad('pushFull');
    for (const m of TECH.pushFull.main) expect(l[m]).toBe(1);
    for (const m of TECH.pushFull.also) expect(l[m]).toBe(0.5);
    expect(l.quads).toBeUndefined();
    expect(exLoad('warmup')).toEqual({});
  });
  it('подходы складываются по всем упражнениям', () => {
    const s = setsPerMuscle([
      { ex: 'push', step: 3, sets: sets(2) },
      { ex: 'push', step: 3, sets: sets(1) },
      { ex: 'legs', step: 2, sets: [] },
    ]);
    expect(s.chest).toBe(3);
    expect(s.quads).toBeUndefined();
  });
  it('яркость от 0,5 до 1, без тренировок пусто', () => {
    const l = workLoad([{ ex: 'push', step: 3, sets: sets(2) }, { ex: 'legs', step: 2, sets: sets(4) }]);
    expect(Math.max(...Object.values(l))).toBe(1);
    expect(Math.min(...Object.values(l))).toBeGreaterThan(0.5);
    expect(l.chest).toBeLessThan(l.quads!);
    expect(workLoad([])).toEqual({});
    expect(topMuscles([])).toBe('');
    expect(topMuscles([{ ex: 'push', step: 3, sets: sets(2) }], 1)).toMatch(/^[А-Я]/);
  });
});

describe('когда следующая тренировка', () => {
  // 21.12.2026 — понедельник
  it('ближайший день из плана', () => {
    expect(nextWorkout([1, 3, 5], [], '2026-12-22')).toBe('2026-12-23');
    expect(nextWorkout([1, 3, 5], [], '2026-12-25')).toBe('2026-12-28');
  });
  it('после полной тренировки завтра всегда отдых', () => {
    const w = [{ date: '2026-12-22', ts: 1, version: 'full' as const, entries: [] }];
    expect(nextWorkout([1, 3, 5], w, '2026-12-22')).toBe('2026-12-25');
    expect(nextWorkout([1, 3, 5], [{ ...w[0], version: 'min' as const }], '2026-12-22')).toBe('2026-12-23');
  });
  it('нет дней — нет ответа', () => expect(nextWorkout([], [], '2026-12-22')).toBeNull());
});
