// Белок: норма в день и сколько осталось. Без калорий и без целей по весу.
import { addDays, type YMD } from './dates';

export interface FoodEntry {
  id?: number;
  date: YMD;
  ts: number;
  name: string;
  protein: number;
  price?: number | null;
}

/** До 18 лет 1,2–1,5 г/кг, с 18 лет 1,4–2,0 г/кг. */
export function proteinRange(weightKg: number, adult: boolean): [number, number] {
  const [lo, hi] = adult ? [1.4, 2.0] : [1.2, 1.5];
  return [Math.round(weightKg * lo), Math.round(weightKg * hi)];
}

export const eatenOn = (foods: FoodEntry[], date: YMD) =>
  foods.filter((f) => f.date === date).reduce((s, f) => s + f.protein, 0);

export const spentOn = (foods: FoodEntry[], date: YMD) =>
  foods.filter((f) => f.date === date).reduce((s, f) => s + (f.price ?? 0), 0);

/** Сколько осталось до нижней границы. */
export const proteinLeft = (range: [number, number], eaten: number) => Math.max(0, range[0] - eaten);

export function proteinHeadline(range: [number, number], eaten: number): string {
  const left = proteinLeft(range, eaten);
  return left > 0 ? `Осталось примерно ${left} г` : 'На сегодня хватает';
}

/** Мягкая подсказка вечером, если не добрал. Никакой тревоги. */
export function eveningHint(range: [number, number], eaten: number, minutes: number): string | null {
  if (minutes < 20 * 60) return null;
  return eaten < range[0] ? 'Добавь завтра на завтрак что-нибудь белковое.' : null;
}

/** Средний белок за дни, где есть записи, в отрезке [from, to]. */
export function averageProtein(foods: FoodEntry[], from: YMD, to: YMD): { avg: number; days: number } {
  const byDay = new Map<YMD, number>();
  for (const f of foods) {
    if (f.date < from || f.date > to) continue;
    byDay.set(f.date, (byDay.get(f.date) ?? 0) + f.protein);
  }
  if (!byDay.size) return { avg: 0, days: 0 };
  let sum = 0;
  for (const v of byDay.values()) sum += v;
  return { avg: Math.round(sum / byDay.size), days: byDay.size };
}

export const last28 = (today: YMD) => ({ from: addDays(today, -27), to: today });

export const PHOTO_PROMPT =
  'Оцени примерно, сколько белка на этом фото, ответь одним числом в граммах и коротко почему';
export const PHOTO_HINT = 'Вставь в Claude и приложи фото';
