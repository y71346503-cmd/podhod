// Замеры по силуэту: рисуем «человека» из простых фигур, размеры которых известны, и проверяем, что вышли они же.
import { describe, expect, it } from 'vitest';
import type { Point } from './points';
import { cmPerPx, measure, median, oval, poseHint, STAGE_SAY, STAGES, Upright, widthsOf, type Shot, type Widths } from './scan';

const W = 360;
const H = 480;
/** Сантиметров в пикселе у нарисованного человека */
const CM = 0.5;
const TALL = 180;
const FLOOR = 440;
const Y = (cm: number) => FLOOR - cm / CM;
const X = (cm: number) => W / 2 + cm / CM;

interface Body {
  chest: number;
  shoulders: number;
  arm: number;
  thigh: number;
  calf: number;
}
type Seg = [number, number, number, number, number];

function draw(b: Body, stage: 'open' | 'down' | 'side'): Shot {
  const data = new Float32Array(W * H);
  const out = stage === 'open' ? 45 : 0;
  const leg = stage === 'side' ? 0 : stage === 'open' ? 24 : 11;
  const segs: Seg[] = [
    [0, 90, 0, 144, stage === 'down' ? b.shoulders : b.chest],
    [0, 150, 0, 171, 18],
  ];
  if (stage !== 'side')
    for (const s of [-1, 1]) {
      if (stage === 'open') segs.push([s * 19, 146, s * (19 + out), 100, b.arm]);
      segs.push([s * 11, 92, s * leg, 50, b.thigh], [s * leg, 50, s * leg, 6, b.calf]);
    }
  else segs.push([0, 92, 0, 6, 14]);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const px = (i + 0.5 - W / 2) * CM;
      const py = (FLOOR - j - 0.5) * CM;
      let best = -1e9;
      for (const [x1, y1, x2, y2, w] of segs) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const t = Math.min(1, Math.max(0, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
        best = Math.max(best, w / 2 - Math.hypot(px - x1 - dx * t, py - y1 - dy * t));
      }
      data[j * W + i] = Math.min(1, Math.max(0, 0.5 + best / CM));
    }
  const none: Point = { x: 0, y: 0, z: 0, v: 0 };
  const points = Array.from({ length: 33 }, () => none);
  const at = (k: number, x: number, y: number) => (points[k] = { x: X(x) / W, y: Y(y) / H, z: 0, v: 1 });
  const s = stage === 'side' ? 0 : 1;
  for (const [k, side] of [[0, -1], [1, 1]] as const) {
    at(7 + k, side * 6 * s, 166);
    at(11 + k, side * 19 * s, 146);
    at(13 + k, side * (19 + out * 0.6) * s, 146 - 46 * 0.6);
    at(15 + k, side * (19 + out) * s, 100);
    at(23 + k, side * 11 * s, 92);
    at(25 + k, side * leg, 50);
    at(27 + k, side * leg, TALL * 0.046);
  }
  return { mask: { data, w: W, h: H }, points };
}

const BODY: Body = { chest: 32, shoulders: 46, arm: 10, thigh: 18, calf: 12 };

describe('ширина по силуэту', () => {
  it('масштаб берётся из роста', () => {
    expect(cmPerPx(new Upright(draw(BODY, 'open')), TALL)).toBeCloseTo(CM, 2);
  });
  it('каждая часть измерена с ошибкой меньше сантиметра', () => {
    const open = widthsOf(draw(BODY, 'open'), 'open', TALL)!;
    expect(open.chest!.cm).toBeCloseTo(BODY.chest, 0);
    expect(Math.abs(open.arm!.cm - BODY.arm)).toBeLessThan(0.6);
    expect(Math.abs(open.thigh!.cm - BODY.thigh)).toBeLessThan(0.8);
    expect(Math.abs(open.calf!.cm - BODY.calf)).toBeLessThan(0.6);
    expect(Math.abs(widthsOf(draw(BODY, 'down'), 'down', TALL)!.shoulders!.cm - BODY.shoulders)).toBeLessThan(1);
  });
  it('человек вдвое выше ростом — все размеры вдвое больше', () => {
    const a = widthsOf(draw(BODY, 'open'), 'open', TALL)!;
    const b = widthsOf(draw(BODY, 'open'), 'open', TALL * 2)!;
    expect(b.chest!.cm / a.chest!.cm).toBeCloseTo(2, 5);
  });
  it('пустой кадр ничего не измеряет', () => {
    const shot = draw(BODY, 'open');
    shot.mask.data.fill(0);
    expect(widthsOf(shot, 'open', TALL)).toBeNull();
  });
});

describe('итог замера', () => {
  const shots = (b: Body, side = 22) => {
    const r = (st: 'open' | 'down' | 'side', x: Body): Widths[] => Array.from({ length: 5 }, () => widthsOf(draw(x, st), st, TALL)!);
    return { open: r('open', b), down: r('down', b), side: r('side', { ...b, chest: side }) };
  };
  it('рука толще — цифра руки больше, остальное на месте', () => {
    const a = measure(shots(BODY))!;
    const b = measure(shots({ ...BODY, arm: 11.5 }))!;
    expect(b.arm).toBeGreaterThan(a.arm + 2);
    expect(Math.abs(b.chest - a.chest)).toBeLessThanOrEqual(0.5);
    expect(b.calf).toBe(a.calf);
  });
  it('один плохой кадр не портит число', () => {
    const s = shots(BODY);
    const good = measure(s)!;
    s.open[2] = { ...s.open[2], chest: { ...s.open[2].chest!, cm: 90 } };
    expect(measure(s)).toEqual(good);
  });
  it('если снимков мало, числа нет, а не выдумка', () => {
    const s = shots(BODY);
    expect(measure({ ...s, side: s.side.slice(0, 2) })).toBeNull();
  });
  it('числа округлены до половины сантиметра', () => {
    for (const v of Object.values(measure(shots(BODY))!)) expect(v * 2).toBe(Math.round(v * 2));
  });
});

it('медиана и овал', () => {
  expect(median([5, 1, 100])).toBe(5);
  expect(median([1, 3])).toBe(2);
  expect(oval(10, 10)).toBeCloseTo(Math.PI * 10, 6);
  expect(oval(36, 24)).toBeCloseTo(95.2, 0);
});

describe('поза перед снимком', () => {
  const seen = (stage: 'open' | 'down' | 'side') => {
    const { points } = draw(BODY, stage);
    return { points, world: points };
  };
  const A = W / H;
  it('каждая поза подходит своему снимку', () => {
    for (const st of STAGES) expect([st, poseHint(seen(st), st, A)]).toEqual([st, null]);
  });
  it('чужая поза — понятная подсказка', () => {
    expect(poseHint(null, 'open', A)).toMatch(/Не вижу/);
    expect(poseHint(seen('side'), 'open', A)).toMatch(/лицом/);
    expect(poseHint(seen('down'), 'open', A)).toMatch(/в стороны/);
    expect(poseHint(seen('open'), 'down', A)).toMatch(/Опусти руки/);
    expect(poseHint(seen('down'), 'side', A)).toMatch(/боком/);
  });
  it('стопы за краем кадра — отойти дальше', () => {
    const s = seen('open');
    s.points[27] = { ...s.points[27], y: 1.02 };
    expect(poseHint(s, 'open', A)).toMatch(/дальше/);
  });
  it('на каждую позу есть слова', () => {
    for (const st of STAGES) expect(STAGE_SAY[st].length).toBeGreaterThan(10);
  });
});
