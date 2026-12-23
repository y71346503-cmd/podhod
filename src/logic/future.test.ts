import { describe, expect, it } from 'vitest';
import { dose, MONTHS, MOVES, PROGRAM, progress, range, shapeOf, yearGrowth, type MoveId } from './future';

describe('прогноз мышц', () => {
  it('растут только мышцы выбранных упражнений', () => {
    const g = yearGrowth(['push'], 3);
    expect(Object.keys(g).sort()).toEqual([...MOVES.push.main, ...MOVES.push.also].sort());
    expect(g.quads).toBeUndefined();
    expect(yearGrowth([], 3)).toEqual({});
  });
  it('чаще — больше, но не бесконечно', () => {
    const at = (n: number) => yearGrowth(['push'], n).chest!;
    expect(at(1)).toBeLessThan(at(2));
    expect(at(2)).toBeLessThan(at(3));
    expect(at(7)).toBeLessThanOrEqual(0.17);
    for (let s = 0; s < 40; s++) expect(dose(s + 1)).toBeGreaterThanOrEqual(dose(s));
  });
  it('главная мышца растёт сильнее помощника', () => {
    const g = yearGrowth(['push'], 3);
    expect(g.chest!).toBeGreaterThan(g.frontDelt!);
  });
  it('сначала быстрее, потом медленнее', () => {
    expect(progress(0)).toBe(0);
    expect(progress(MONTHS)).toBe(1);
    expect(progress(3) - progress(0)).toBeGreaterThan(progress(6) - progress(3));
    expect(progress(99)).toBe(1);
  });
  it('за 12 недель обещаем меньше, чем вышло в исследованиях', () => {
    const g = yearGrowth(PROGRAM, 3);
    expect(g.chest! * progress(3)).toBeLessThan(0.12);
    expect(g.quads! * progress(3)).toBeLessThan(0.07);
  });
});

describe('сантиметры', () => {
  it('мелочь не показываем', () => {
    expect(range(31, 1.05, 0)).toBeNull();
    expect(range(31, 1.005, 12)).toBeNull();
  });
  it('всегда промежуток, и он больше нынешнего размера', () => {
    for (const m of [1, 3, 6, 12]) {
      const r = range(31, 1.06, m);
      if (!r) continue;
      expect(r[0]).toBeGreaterThanOrEqual(31);
      expect(r[1]).toBeGreaterThan(r[0]);
    }
    expect(range(31, 1.06, 12)).toEqual([32, 33.5]);
  });
});

describe('форма по скану', () => {
  const scan = { shoulders: 54, chest: 100, arm: 30.5, thigh: 46.5, calf: 35.5 };
  const body = { h: 169.8, w: [34.5, 29, 29, 33.2, 38.2], d: [28, 25, 19.8, 23, 18.6], fore: 7.8 };
  it('скан самой модели даёт саму модель', () => {
    const s = shapeOf({ ...scan, body }, 169.8);
    for (const v of [s.sh, ...s.w, ...s.d, s.arm, s.fore, s.thigh, s.calf]) expect(v).toBeCloseTo(1, 2);
  });
  it('тот же обхват при большем росте — тоньше', () => {
    expect(shapeOf(scan, 190).arm).toBeLessThan(0.95);
  });
  it('старый скан без очертаний тоже даёт фигуру', () => {
    const s = shapeOf({ ...scan, chest: 85, arm: 26 }, 169.8);
    expect(s.w[0]).toBeCloseTo(0.85, 2);
    expect(s.w).toHaveLength(5);
    expect(s.arm).toBeLessThan(0.9);
  });
  it('ошибка камеры не превращает фигуру в чудовище', () => {
    const s = shapeOf({ shoulders: 200, chest: 300, arm: 5, thigh: 200, calf: 1 }, 169.8);
    for (const v of [s.sh, ...s.w, ...s.d, s.arm, s.fore, s.thigh, s.calf]) {
      expect(v).toBeGreaterThan(0.6);
      expect(v).toBeLessThan(1.85);
    }
  });
  it('упражнения названы', () => {
    for (const id of Object.keys(MOVES) as MoveId[]) expect(MOVES[id].name.length).toBeGreaterThan(3);
  });
});
