// Таймер считает по времени окончания, а не по тикам: iPhone может усыпить страницу,
// но после пробуждения остаток всё равно будет верным.

export const remainingMs = (endAt: number, now: number) => Math.max(0, endAt - now);

/** +30 секунд: если время уже вышло, считаем от «сейчас». */
export const extend = (endAt: number, now: number, ms: number) => Math.max(endAt, now) + ms;

export const isDone = (endAt: number, now: number) => now >= endAt;

/** 90000 → «1:30», 5000 → «0:05». Округляем вверх, чтобы 0:00 было только в конце. */
export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Прошло секунд с начала (для удержания планки). */
export const elapsedSec = (startAt: number, now: number) => Math.max(0, Math.floor((now - startAt) / 1000));
