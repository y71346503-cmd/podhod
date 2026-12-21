import { describe, expect, it } from 'vitest';
import { buildAnatomy } from './anatomy';

describe('анатомия', () => {
  const A = buildAnatomy();
  for (const [part, geo] of Object.entries(A)) {
    it(`${part}: мышцы построены, координаты конечные`, () => {
      const pos = geo.getAttribute('position').array;
      expect(pos.length).toBeGreaterThan(300);
      expect(Array.from(pos as ArrayLike<number>).every((x) => Number.isFinite(x))).toBe(true);
      expect(geo.getAttribute('color').count).toBe(geo.getAttribute('position').count);
      // Не перегружаем телефон: вся часть тела — не больше 6000 вершин.
      expect(geo.getAttribute('position').count).toBeLessThan(6000);
    });
  }
});
