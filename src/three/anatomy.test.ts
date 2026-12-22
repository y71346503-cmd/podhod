import { describe, expect, it } from 'vitest';
import { TECH } from '../logic/technique';
import { GROUPS, buildAnatomy } from './anatomy';

describe('анатомия', () => {
  const A = buildAnatomy();
  const parts = Object.entries(A);

  for (const [part, geo] of parts) {
    it(`${part}: поверхность построена, координаты конечные`, () => {
      const pos = Array.from(geo.getAttribute('position').array as ArrayLike<number>);
      const n = geo.getAttribute('position').count;
      expect(n).toBeGreaterThan(1000);
      expect(pos.every((x) => Number.isFinite(x))).toBe(true);
      for (const a of ['normal', 'color', 'grp', 'mus', 'fib']) expect(geo.getAttribute(a).count).toBe(n);
    });
  }

  it('не перегружает телефон: вся фигура — меньше 150 тысяч вершин', () => {
    const one = new Set(['torso', 'neck', 'head', 'handOpen']);
    const total = parts.reduce((s, [k, g]) => s + g.getAttribute('position').count * (one.has(k) ? 1 : 2), 0);
    expect(total).toBeLessThan(150_000);
  });

  it('каждую мышцу из карточек упражнений есть где подсветить', () => {
    const shown = new Set<number>();
    for (const [, g] of parts) {
      const grp = g.getAttribute('grp');
      const mus = g.getAttribute('mus');
      for (let i = 0; i < grp.count; i++) if (grp.getX(i) >= 0 && mus.getX(i) > 0.9) shown.add(grp.getX(i));
    }
    const need = new Set(Object.values(TECH).flatMap((t) => [...t.main, ...t.also]));
    for (const m of need) expect(shown.has(GROUPS.indexOf(m)), m).toBe(true);
  });
});
