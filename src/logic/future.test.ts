import { describe, expect, it } from 'vitest';
import { PARTS, type Scan } from './pose/scan';
import { scanPair } from './report';
import { believable, believed, dose, guessed, MONTHS, type MoveId, MOVES, PROGRAM, progress, range, shapeOf, smoothLine, yearGrowth } from './future';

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
    const s = shapeOf({ ...scan, body });
    for (const v of [s.sh, ...s.w, ...s.d, s.arm, s.fore, s.thigh, s.calf]) expect(v).toBeCloseTo(1, 2);
  });
  it('тот же обхват при большем росте — тоньше', () => {
    expect(shapeOf(scan, { heightCm: 190 }).arm).toBeLessThan(0.95);
  });
  it('старый скан без очертаний тоже даёт фигуру', () => {
    const s = shapeOf({ ...scan, chest: 85, arm: 26 }, { heightCm: 169.8 });
    expect(s.w[0]).toBeGreaterThan(0.82);
    expect(s.w[0]).toBeLessThan(0.92);
    expect(s.w).toHaveLength(5);
    expect(s.arm).toBeLessThan(0.9);
  });
  it('ошибка камеры не превращает фигуру в чудовище', () => {
    const s = shapeOf({ shoulders: 200, chest: 300, arm: 5, thigh: 200, calf: 1 }, { heightCm: 169.8 });
    for (const v of [s.sh, ...s.w, ...s.d, s.arm, s.fore, s.thigh, s.calf]) {
      expect(v).toBeGreaterThan(0.75);
      expect(v).toBeLessThan(1.35);
    }
  });
  const me = { heightCm: 169.8, weightKg: 58 };
  const all = (s: ReturnType<typeof shapeOf>) => [s.sh, ...s.w, ...s.d, s.arm, s.fore, s.thigh, s.calf];
  it('одежда не раздувает фигуру: руки и голени под тканью берём по росту и весу', () => {
    // Настоящий результат скана в футболке и широких штанах.
    const s = shapeOf({ shoulders: 51, chest: 110.5, arm: 45, thigh: 50.5, calf: 57, rough: ['arm', 'thigh', 'calf'], body: { h: 169.8, w: [40.6, 34.3, 34.3, 35.5, 40.8], d: [28.9, 27.2, 26.3, 26.7, 23.8], fore: 7.6 } }, me);
    for (const v of all(s)) {
      expect(v).toBeGreaterThan(0.85);
      expect(v).toBeLessThan(1.16);
    }
  });
  it('между уровнями корпуса нет ступенек, даже если камера шумит', () => {
    const noisy = { ...body, w: body.w.map((x, i) => x * (i % 2 ? 1.2 : 0.85)), d: body.d.map((x, i) => x * (i % 2 ? 0.85 : 1.25)) };
    const s = shapeOf({ ...scan, body: noisy }, me);
    for (const v of [s.w, s.d]) for (let i = 1; i < v.length; i++) expect(Math.abs(v[i] / v[i - 1] - 1)).toBeLessThan(0.17);
  });
  it('настоящие отличия видны: худой, крупный, с животом', () => {
    const thin = shapeOf({ shoulders: 47, chest: 84, arm: 24.5, thigh: 42, calf: 33 }, { heightCm: 169.8, weightKg: 48 });
    expect(thin.arm).toBeLessThan(0.86);
    expect(thin.w[0]).toBeLessThan(0.92);
    const belly = shapeOf({ ...scan, chest: 112, arm: 35, thigh: 54, body: { ...body, w: [38, 36, 38, 40, 43], d: [31, 31, 30, 32, 25] } }, { heightCm: 169.8, weightKg: 84 });
    expect(belly.d[2]).toBeGreaterThan(1.3);
    expect(belly.arm).toBeGreaterThan(1.1);
  });
  it('грудь не шире плеч, иначе она врезалась бы в руки', () => {
    const s = shapeOf({ ...scan, shoulders: 46, body: { ...body, w: [48, 40, 36, 38, 40] } }, me);
    expect(s.w[0] / s.sh).toBeLessThan(1.14);
  });
  it('говорит, каким размерам не поверила', () => {
    expect(guessed({ ...scan, body }, me)).toEqual({});
    const g = guessed({ ...scan, arm: 45, calf: 57, rough: ['arm', 'calf'], body }, me);
    expect(Object.keys(g)).toEqual(['shoulders', 'chest', 'arm', 'calf']); // рукав — значит, и грудь под футболкой
    expect(Object.keys(guessed({ ...scan, calf: 57, rough: ['calf'], body }, me))).toEqual(['calf']);
    expect(Math.abs(g.arm! - 30.5)).toBeLessThan(2.5);
    expect(Math.abs(g.calf! - 35.5)).toBeLessThan(2.5);
    expect(Object.keys(guessed({ ...scan, thigh: 90, body }, me))).toEqual(['thigh']);
  });
  it('в список идёт правдоподобное число с пометкой, а сам скан не меняется', () => {
    const raw = { ...scan, arm: 45, thigh: 48, rough: ['arm', 'thigh'] as ('arm' | 'thigh')[], body };
    const b = believable(raw, me);
    expect(b.arm).toBeLessThan(33);
    expect(b.thigh).toBeLessThanOrEqual(48);
    expect(b.thigh).toBeGreaterThan(44);
    expect(b.rough).toEqual(['shoulders', 'chest', 'arm', 'thigh']);
    expect(raw.arm).toBe(45);
    expect(believable({ ...scan, body }, me)).toEqual({ ...scan, body });
    expect(believable({ ...scan, calf: 70, body }, me).rough).toEqual(['calf']);
    expect(believable({ ...scan, shoulders: 95, body }, me).shoulders).toBeLessThan(65);
    const [tape, cam] = believed([{ date: '2026-12-01' }, { date: '2026-12-20', scan: raw }], me);
    expect(tape).toEqual({ date: '2026-12-01' });
    expect(cam.scan).toEqual(b);
  });
  it('скан в футболке, потом без неё: приложение не говорит, что грудь похудела', () => {
    const shirt: Scan = { shoulders: 51, chest: 110.5, arm: 45, thigh: 50.5, calf: 57, rough: ['arm', 'thigh', 'calf'], body: { h: 169.8, w: [40.6, 34.3, 34.3, 35.5, 40.8], d: [28.9, 27.2, 26.3, 26.7, 23.8], fore: 7.6 } };
    const bare: Scan = { shoulders: 49.5, chest: 90, arm: 27, thigh: 47, calf: 35, body: { h: 170, w: [31.5, 29, 29.5, 32.5, 37], d: [24.5, 22.5, 21, 23.5, 20], fore: 7.3 } };
    const ms = believed([{ date: '2026-12-10', chest: null, arm: null, scan: shirt }, { date: '2026-12-20', chest: null, arm: null, scan: bare }], { heightCm: 170, weightKg: 58 });
    for (const p of PARTS) expect(scanPair(ms, p)).toEqual({ was: null, now: bare[p] });
    expect(scanPair(ms.slice(0, 1), 'chest')).toMatchObject({ was: null, rough: true });
    expect(ms[0].scan!.chest).toBeLessThan(106);
  });
  it('сглаживание не трогает прямую и убирает зубцы', () => {
    smoothLine([1, 2, 3, 4], 3).forEach((v, i) => expect(v).toBeCloseTo(i + 1, 6));
    const v = smoothLine([0, 1, 0, 1, 0], 3);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.3);
  });
  it('упражнения названы', () => {
    for (const id of Object.keys(MOVES) as MoveId[]) expect(MOVES[id].name.length).toBeGreaterThan(3);
  });
});
