// Фигура человека на настоящей сетке: размеры слушаются скана, мышцы растут только там, где их тренируют.
import { readFileSync } from 'node:fs';
import { MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { MOVE_IDS, PROGRAM, progress, yearGrowth, type Shape } from '../../src/logic/future';
import { readAthlete } from '../../src/three/athlete';
import { bodyAt } from '../../src/three/body';
import { Figure } from '../../src/three/figure';
import { SAME, Sculptor, type BodyMesh, type Girths } from '../../src/three/shape';

const file = readFileSync('src/three/athlete.bin');
const A = readAthlete(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
const fig = new Figure(A, new MeshBasicMaterial());
const pose = bodyAt('stand', 0);
fig.pose(pose, 'stand');
const S = new Sculptor(A);
const make = (shape = SAME, grow = {}) => S.sculpt(fig.skin.out, pose, shape, grow);
const size = (m: BodyMesh, k = 0) => S.girths(m, pose, k);
const PARTS = ['shoulders', 'chest', 'arm', 'thigh', 'calf'] as (keyof Girths)[];
const same = size(make());

describe('фигура по размерам', () => {
  it('все точки и нормали — настоящие числа, в том числе у худого и широкого', () => {
    const thin = { sh: 0.85, w: [0.8, 0.8, 0.8, 0.8, 0.8], d: [0.8, 0.8, 0.8, 0.8, 0.8], arm: 0.75, fore: 0.8, thigh: 0.8, calf: 0.8 };
    const wide = { sh: 1.15, w: [1.2, 1.3, 1.4, 1.35, 1.25], d: [1.25, 1.4, 1.5, 1.4, 1.25], arm: 1.3, fore: 1.2, thigh: 1.3, calf: 1.25 };
    for (const shape of [SAME, thin, wide]) {
      const m = make(shape, yearGrowth(MOVE_IDS, 5));
      for (const x of [m.pos, m.nrm, m.grow, m.heat, m.cloth]) expect(x.every(Number.isFinite)).toBe(true);
    }
  });

  it('больше размер — больше обхват, остальное почти на месте', () => {
    const arm = size(make({ ...SAME, arm: 1.2 }));
    expect(arm.arm / same.arm).toBeGreaterThan(1.1);
    expect(Math.abs(arm.thigh / same.thigh - 1)).toBeLessThan(0.02);
    const leg = size(make({ ...SAME, thigh: 0.85 }));
    expect(leg.thigh / same.thigh).toBeLessThan(0.93);
    expect(Math.abs(leg.arm / same.arm - 1)).toBeLessThan(0.02);
  });
});

describe('фигура похожа на человека', () => {
  /** Доля поверхности, которую вывернуло: складка на складке. Сравниваем с самой моделью. */
  const folds = (m: BodyMesh, base: BodyMesh) => {
    const T = A.idx;
    const n = (p: Float32Array, t: number) => {
      const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3];
      const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]);
      const v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    };
    let bad = 0;
    let all = 0;
    for (let t = 0; t < T.length; t += 3) {
      const [x, y] = [n(m.pos, t), n(base.pos, t)];
      const area = Math.hypot(...y);
      all += area;
      if (x[0] * y[0] + x[1] * y[1] + x[2] * y[2] < 0) bad += area;
    }
    return bad / all;
  };
  const base = make();
  const men: Record<string, Shape> = {
    худой: { sh: 0.89, w: [0.85, 0.89, 0.89, 0.88, 0.86], d: [0.79, 0.82, 0.86, 0.88, 0.94], arm: 0.8, fore: 0.85, thigh: 0.9, calf: 0.94 },
    крупный: { sh: 0.96, w: [1.06, 1.2, 1.26, 1.22, 1.14], d: [1.12, 1.28, 1.41, 1.44, 1.41], arm: 1.2, fore: 1.1, thigh: 1.22, calf: 1.15 },
    'грудь шире плеч': { ...SAME, sh: 0.9, w: [1.14, 1.12, 1.08, 1.05, 1.03] },
  };
  for (const [name, shape] of Object.entries(men))
    it(`${name}: поверхность не складывается`, () => {
      expect(folds(make(shape), base)).toBeLessThan(0.004);
    });

  it('кожа сглаживает мышцы, но не делает тело тоньше', () => {
    const raw = size(S.sculpt(fig.skin.out, pose, SAME, {}, 0));
    for (const p of PARTS) {
      expect(same[p] / raw[p]).toBeGreaterThan(0.88);
      expect(same[p] / raw[p]).toBeLessThan(1.03);
    }
  });
});

describe('прогноз на фигуре', () => {
  it('без упражнений ничего не меняется', () => {
    const m = make(SAME, yearGrowth([], 3));
    for (const p of PARTS) expect(size(m, 1)[p] / size(m, 0)[p]).toBeCloseTo(1, 5);
  });

  it('приседания растят ноги, а не руки', () => {
    const m = make(SAME, yearGrowth(['squat'], 3));
    const now = size(m, 0);
    const then = size(m, 1);
    expect(then.thigh / now.thigh).toBeGreaterThan(1.01);
    expect(then.arm / now.arm).toBeLessThan(1.005);
  });

  it('за год по программе прирост скромный и не убывает со временем', () => {
    const m = make(SAME, yearGrowth(PROGRAM, 3));
    const now = size(m, 0);
    for (const p of PARTS) {
      let last = now[p];
      for (let month = 1; month <= 12; month++) {
        const x = size(m, progress(month))[p];
        expect(x).toBeGreaterThanOrEqual(last - 1e-3);
        last = x;
      }
      expect(last / now[p]).toBeLessThan(1.15);
    }
    expect(size(m, 1).arm / now.arm).toBeGreaterThan(1.02);
  });
});
