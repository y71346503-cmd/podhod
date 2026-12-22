import { describe, expect, it } from 'vitest';
import { TECH } from '../logic/technique';
import { buildAnatomy } from './anatomy';
import { COLORS, GROUPS, codeOf, groupOf } from './parts';

describe('анатомия', () => {
  const A = buildAnatomy();
  const parts = Object.entries(A);

  for (const [part, g] of parts) {
    it(`${part}: поверхность построена без дыр в данных`, () => {
      const n = g.pos.length / 3;
      expect(n).toBeGreaterThan(1000);
      expect(g.pos.every(Number.isFinite)).toBe(true);
      expect(g.nrm.every(Number.isFinite)).toBe(true);
      expect(g.nrm.length).toBe(n * 3);
      expect(g.code.length).toBe(n * 4);
      expect(g.fx.length).toBe(n * 4);
      expect(g.idx.length % 3).toBe(0);
      expect(g.idx.every((i) => i < n)).toBe(true);
      for (let i = 0; i < n; i++) {
        if (Math.floor(g.code[i * 4] % 32) >= COLORS.length || groupOf(g.code[i * 4]) >= GROUPS.length) throw new Error(`код ${g.code[i * 4]}`);
      }
    });
  }

  it('у гибких частей вес костей в каждой точке равен единице', () => {
    for (const k of ['torso', 'arm', 'leg', 'foot'] as const) {
      const w = A[k].weights!;
      expect(A[k].bones!.length).toBe(w.length);
      for (let i = 0; i < w.length; i += 4) if (Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1) > 1e-5) throw new Error(`${k} ${i}`);
    }
  });

  it('не перегружает телефон: вся фигура — меньше 150 тысяч вершин', () => {
    const one = new Set(['torso', 'neck', 'head', 'handOpen']);
    const total = parts.reduce((s, [k, g]) => s + (g.pos.length / 3) * (one.has(k) ? 1 : 2), 0);
    expect(total).toBeLessThan(150_000);
  });

  it('каждую мышцу из карточек упражнений есть где подсветить', () => {
    const shown = new Set<number>();
    for (const [, g] of parts) for (let i = 0; i < g.code.length; i += 4) if (g.fx[i + 2] > 0.9) shown.add(groupOf(g.code[i]));
    const need = new Set(Object.values(TECH).flatMap((t) => [...t.main, ...t.also]));
    for (const m of need) expect(shown.has(GROUPS.indexOf(m)), m).toBe(true);
  });

  it('код мышцы читается обратно', () => {
    for (const g of GROUPS) expect(groupOf(codeOf('rose', g))).toBe(GROUPS.indexOf(g));
    expect(groupOf(codeOf('white'))).toBe(-1);
  });
});
