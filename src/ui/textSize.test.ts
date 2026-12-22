import { expect, it } from 'vitest';
import { textScale } from './textSize';

it('размер текста идёт за телефоном, но в разумных границах', () => {
  expect(textScale(17, 17)).toBe(1);
  expect(textScale(20, 17)).toBe(1.18);
  expect(textScale(53, 17)).toBe(1.3);
  expect(textScale(14, 17)).toBe(0.95);
  // Поля ввода не мельче 16 px, иначе Safari приближает страницу.
  expect(textScale(14, 17) * 17).toBeGreaterThanOrEqual(16);
  expect(textScale(NaN, 17)).toBe(1);
});
