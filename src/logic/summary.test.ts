import { describe, expect, it } from 'vitest';
import { deriveState, type WorkoutLog } from './program';
import { setsPerMuscle } from './muscles';
import { monthGrid, plural, REPS, sayTarget, setsText, shiftMonth, summarize, totals, lastTime } from './summary';

const w = (ts: number, entries: WorkoutLog['entries'], min?: number): WorkoutLog => ({ date: '2026-12-01', ts, version: 'full', entries, min });

describe('итоги', () => {
  it('склонение', () => {
    expect([1, 2, 5, 11, 21, 22, 112].map((n) => `${n} ${plural(n, REPS)}`)).toEqual([
      '1 повтор', '2 повтора', '5 повторов', '11 повторов', '21 повтор', '22 повтора', '112 повторов',
    ]);
  });
  it('считает повторы, подходы и сравнивает с прошлым разом', () => {
    const hist = [
      w(1000, [{ ex: 'push', step: 2, sets: [{ reps: 10 }, { reps: 10 }] }, { ex: 'legs', step: 2, sets: [{ reps: 15 }] }]),
    ];
    const s = summarize(
      [
        { ex: 'push', step: 2, sets: [{ reps: 12 }, { reps: 10 }] },
        { ex: 'legs', step: 3, sets: [{ reps: 12 }] },
        { ex: 'core', step: 1, sets: [{ reps: 25 }] },
        { ex: 'pull', step: 1, sets: [] },
      ],
      5000,
      14,
      hist,
    );
    expect(s.minutes).toBe(14);
    expect(s.exercises).toBe(3);
    expect(s.sets).toBe(4);
    expect(s.reps).toBe(34);
    expect(s.holdSec).toBe(25);
    expect(s.lines.map((l) => l.vs)).toEqual(['+2 повтора к прошлому разу', 'новая ступень', 'первый раз']);
  });
  it('меньше, чем в прошлый раз, — без подписи', () => {
    const s = summarize([{ ex: 'push', step: 2, sets: [{ reps: 8 }] }], 5000, 1, [w(1000, [{ ex: 'push', step: 2, sets: [{ reps: 10 }] }])]);
    expect(s.lines[0].vs).toBeNull();
  });
  it('зал: прибавка веса', () => {
    const s = summarize([{ ex: 'g_bench', sets: [{ reps: 10, kg: 12.5 }] }], 5000, 1, [w(1000, [{ ex: 'g_bench', sets: [{ reps: 10, kg: 10 }] }])]);
    expect(s.lines[0].vs).toBe('+2,5\u00a0кг к прошлому разу');
  });
  it('зал: вес меньше — повторы не сравниваем', () => {
    const s = summarize([{ ex: 'g_bench', sets: [{ reps: 15, kg: 10 }] }], 5000, 1, [w(1000, [{ ex: 'g_bench', sets: [{ reps: 8, kg: 12.5 }] }])]);
    expect(s.lines[0].vs).toBeNull();
  });
  it('подходы одной строкой', () => {
    const plain = (e: Parameters<typeof setsText>[0]) => setsText(e).replaceAll('\u00a0', ' ');
    expect(setsText({ ex: 'push', step: 3, sets: [{ reps: 12 }, { reps: 10 }] })).toBe('12, 10');
    expect(plain({ ex: 'core', step: 2, sets: [{ reps: 30 }, { reps: 25 }] })).toBe('30, 25 с');
    expect(plain({ ex: 'g_bench', sets: [{ reps: 8, kg: 12.5 }, { reps: 8, kg: 12.5 }] })).toBe('8, 8 по 12,5 кг');
    expect(plain({ ex: 'g_bench', sets: [{ reps: 8, kg: 10 }, { reps: 8, kg: 12.5 }, { reps: 7 }] })).toBe('8 × 10 кг, 8 × 12,5 кг, 7');
    expect(setsText({ ex: 'g_bench', sets: [] })).toBe('—');
  });
});

describe('календарь', () => {
  it('декабрь 2026 начинается со вторника', () => {
    const g = monthGrid(2026, 12);
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
    expect(g.length).toBe(5);
  });
  it('листание через год', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual([2027, 1]);
    expect(shiftMonth(2027, 1, -1)).toEqual([2026, 12]);
  });
  it('итоги за всё время', () => {
    expect(totals([w(1, [{ ex: 'push', step: 1, sets: [{ reps: 10 }, { reps: 8 }] }, { ex: 'core', step: 1, sets: [{ reps: 30 }] }], 20)])).toEqual({
      workouts: 1, sets: 3, reps: 18, minutes: 20,
    });
  });
});

describe('голос', () => {
  it('первый подход и следующий', () => {
    expect(sayTarget('Присед', 12, false, 3, 0)).toBe('Присед. 3 подхода по 12 повторов.');
    expect(sayTarget('Планка 30 секунд', 30, true, 2, 1)).toBe('Подход 2. 30 секунд.');
  });
});

describe('прошлый раз', () => {
  const log = (ts: number, entries: WorkoutLog['entries']): WorkoutLog => ({ date: '2026-12-01', ts, version: 'full', entries });
  const h = [
    log(1000, [{ ex: 'push', step: 2, sets: [{ reps: 8 }, { reps: 7 }] }]),
    log(3000, [{ ex: 'push', step: 3, sets: [{ reps: 6 }] }]),
    log(2000, [{ ex: 'push', step: 2, sets: [{ reps: 12 }, { reps: 10 }] }, { ex: 'g_bench', sets: [{ reps: 10, kg: 12.5 }] }]),
    log(9000, [{ ex: 'push', step: 2, sets: [{ reps: 99 }] }]),
  ];
  it('берёт последний раз на этой же ступени и не заглядывает вперёд', () => {
    expect(lastTime('push', 2, 5000, h)).toBe('12, 10');
    expect(lastTime('push', 3, 5000, h)).toBe('6');
  });
  it('в зале показывает вес, а если не делал — ничего', () => {
    expect(lastTime('g_bench', undefined, 5000, h)).toBe('10 по\u00a012,5\u00a0кг');
    expect(lastTime('push', 4, 5000, h)).toBeNull();
  });
});

describe('ноль повторов', () => {
  const zero = (date: string, ts: number): WorkoutLog => ({
    date, ts, version: 'full', min: 5,
    entries: [
      { ex: 'legs', step: 2, planned: 2, sets: [{ reps: 8, feel: 'ok' }, { reps: 0, feel: 'hard' }] },
      { ex: 'core', step: 3, planned: 2, sets: [{ reps: 0, feel: 'hard' }, { reps: 0, feel: 'hard' }] },
    ],
  });
  it('не считается подходом, не красит мышцы и не попадает в итоги', () => {
    const w = zero('2026-12-07', 1);
    const s = summarize(w.entries, 2, 5, []);
    expect([s.exercises, s.sets, s.reps, s.holdSec]).toEqual([1, 1, 8, 0]);
    expect(s.lines.map((l) => l.ex)).toEqual(['legs']);
    expect(setsPerMuscle([w.entries[1]])).toEqual({});
    expect(totals([w]).sets).toBe(1);
    expect(lastTime('core', 3, 5, [w])).toBeNull();
  });
  it('но план его видит: два раза не вышло — ступень полегче', () => {
    const p = { startDate: '2026-12-01', hasBar: true, pauses: [], initialSteps: { push: 1, pull: 1, legs: 2, shoulders: 1, core: 3 } };
    const st = deriveState(p, [zero('2026-12-07', 1), zero('2026-12-09', 2)], []);
    expect(st.core!.pend).toBe(-1);
  });
});
