import { describe, expect, it } from 'vitest';
import { overallFeel, parseWorkoutText, wordsToNumbers } from './parse';

const reps = (text: string) =>
  Object.fromEntries(parseWorkoutText(text).entries.map((e) => [e.ex, e.sets.map((s) => s.reps)]));

describe('разбор текста', () => {
  it('1. пример из задачи: отжимания, присед, планка', () => {
    expect(reps('отжимания 12 10, присед 15 15, планка 40')).toEqual({
      push: [12, 10],
      legs: [15, 15],
      core: [40],
    });
  });

  it('2. «отжался 3 по 12, последний еле-еле» → 3×12 и тяжело', () => {
    const r = parseWorkoutText('отжался 3 по 12, последний еле-еле');
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].ex).toBe('push');
    expect(r.entries[0].sets.map((s) => s.reps)).toEqual([12, 12, 12]);
    expect(r.entries[0].sets[2].feel).toBe('hard');
    expect(overallFeel(r.entries[0].sets)).toBe('hard');
    expect(r.notes).toEqual([]);
  });

  it('3. числа словами', () => {
    expect(reps('отжимания двенадцать десять')).toEqual({ push: [12, 10] });
  });

  it('4. составные числа словами', () => {
    expect(reps('присед двадцать пять, планка сорок')).toEqual({ legs: [25], core: [40] });
  });

  it('5. «отжимался»', () => {
    expect(reps('отжимался 10')).toEqual({ push: [10] });
  });

  it('6. «присел»', () => {
    expect(reps('присел 20')).toEqual({ legs: [20] });
  });

  it('7. «3х15» с русской буквой х', () => {
    expect(reps('приседания 3х15')).toEqual({ legs: [15, 15, 15] });
  });

  it('8. «2 подхода по 15»', () => {
    expect(reps('приседал 2 подхода по 15')).toEqual({ legs: [15, 15] });
  });

  it('9. «три подхода по двенадцать»', () => {
    expect(reps('отжимания три подхода по двенадцать')).toEqual({ push: [12, 12, 12] });
  });

  it('10. «по 12 три подхода»', () => {
    expect(reps('отжимания по 12 три подхода')).toEqual({ push: [12, 12, 12] });
  });

  it('11. подтягивания и «подтянулся 3 раза»', () => {
    expect(reps('подтягивания 5 4')).toEqual({ pull: [5, 4] });
    expect(reps('подтянулся 3 раза')).toEqual({ pull: [3] });
  });

  it('12. тяга рюкзака', () => {
    expect(reps('тяга рюкзака 12 12')).toEqual({ pull: [12, 12] });
  });

  it('13. планка минута и полторы минуты', () => {
    expect(reps('планка минута')).toEqual({ core: [60] });
    expect(reps('планка полторы минуты')).toEqual({ core: [90] });
  });

  it('14. планка 2 по 30 секунд', () => {
    expect(reps('планка 2 по 30 секунд')).toEqual({ core: [30, 30] });
  });

  it('15. планка 1 минута 10 секунд', () => {
    expect(reps('планка 1 минута 10 секунд')).toEqual({ core: [70] });
  });

  it('16. число перед упражнением: «сделал 20 приседаний»', () => {
    expect(reps('сделал 20 приседаний')).toEqual({ legs: [20] });
  });

  it('17. «25 приседаний и 10 отжиманий»', () => {
    expect(reps('25 приседаний и 10 отжиманий')).toEqual({ legs: [25], push: [10] });
  });

  it('18. «3 по 12 отжиманий»', () => {
    expect(reps('3 по 12 отжиманий')).toEqual({ push: [12, 12, 12] });
  });

  it('19. подход через запятую продолжает упражнение', () => {
    expect(reps('Отжимания: 12, 10')).toEqual({ push: [12, 10] });
  });

  it('20. ощущение на всё упражнение', () => {
    const r = parseWorkoutText('присед 15 15 легко, отжимания 12 10 тяжело');
    const legs = r.entries.find((e) => e.ex === 'legs');
    const push = r.entries.find((e) => e.ex === 'push');
    expect(legs?.sets.every((s) => s.feel === 'easy')).toBe(true);
    expect(push?.sets.every((s) => s.feel === 'hard')).toBe(true);
  });

  it('21. нераспознанный кусок сохраняется заметкой', () => {
    const r = parseWorkoutText('отжимания 12, сегодня жарко');
    expect(r.entries[0].sets.map((s) => s.reps)).toEqual([12]);
    expect(r.notes).toEqual(['сегодня жарко']);
  });

  it('22. совсем непонятный текст — только заметка', () => {
    expect(parseWorkoutText('болит плечо')).toEqual({ entries: [], notes: ['болит плечо'] });
  });

  it('23. выпады, уголок, жим рюкзака', () => {
    expect(reps('выпады 10 10, уголок 8 8')).toEqual({ legs: [10, 10], shoulders: [8, 8] });
    expect(reps('жим рюкзака 12 12')).toEqual({ shoulders: [12, 12] });
  });

  it('24. без запятых: несколько упражнений подряд', () => {
    expect(reps('отжимания 12 10 присед 15 15 планка 40')).toEqual({
      push: [12, 10],
      legs: [15, 15],
      core: [40],
    });
  });

  it('25. одно упражнение два раза — подходы складываются', () => {
    expect(reps('отжимания 10, присед 15, отжимания 8')).toEqual({ push: [10, 8], legs: [15] });
  });

  it('26. точка как разделитель и буква ё', () => {
    expect(reps('Отжимания 12 10. Приседания ещё 15')).toEqual({ push: [12, 10], legs: [15] });
  });

  it('27. упражнения зала', () => {
    expect(reps('жим лёжа 10 10, тяга верхнего блока 12 12')).toEqual({ g_bench: [10, 10], g_pulldown: [12, 12] });
  });

  it('28. «12 раз» и пустой текст', () => {
    expect(reps('приседания 15 раз')).toEqual({ legs: [15] });
    expect(parseWorkoutText('')).toEqual({ entries: [], notes: [] });
  });

  it('29. упражнение без чисел не теряется', () => {
    expect(parseWorkoutText('сделал планку')).toEqual({ entries: [], notes: ['сделал планку'] });
  });

  it('30. числа словами в токенах', () => {
    expect(wordsToNumbers(['двадцать', 'пять', 'сорок', 'двенадцать', 'десять', 'сто', 'двадцать'])).toEqual([
      '25', '40', '12', '10', '120',
    ]);
  });
});
