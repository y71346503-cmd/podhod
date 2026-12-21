// Даты в формате 'YYYY-MM-DD'. Всё «сегодня» считается по Еревану (UTC+4, без перехода на летнее время).
export type YMD = string;
export const TZ = 'Asia/Yerevan';
const DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

export function toMs(ymd: YMD): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fromMs(ms: number): YMD {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const addDays = (ymd: YMD, n: number): YMD => fromMs(toMs(ymd) + n * DAY);

/** Сколько дней от a до b (b − a). */
export const diffDays = (a: YMD, b: YMD): number => Math.round((toMs(b) - toMs(a)) / DAY);

/** 1 = понедельник … 7 = воскресенье. */
export function isoWeekday(ymd: YMD): number {
  const d = new Date(toMs(ymd)).getUTCDay();
  return d === 0 ? 7 : d;
}

export const mondayOf = (ymd: YMD): YMD => addDays(ymd, 1 - isoWeekday(ymd));

export interface LocalNow {
  ymd: YMD;
  /** минуты с полуночи */
  minutes: number;
  weekday: number;
}

/** Текущие дата и время в Ереване. */
export function yerevanNow(now: Date = new Date()): LocalNow {
  let ymd: string;
  let minutes: number;
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const p: Record<string, string> = {};
    for (const part of fmt.formatToParts(now)) p[part.type] = part.value;
    ymd = `${p.year}-${p.month}-${p.day}`;
    minutes = (Number(p.hour) % 24) * 60 + Number(p.minute);
  } catch {
    const shifted = new Date(now.getTime() + 4 * 3_600_000);
    ymd = fromMs(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
    minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  }
  return { ymd, minutes, weekday: isoWeekday(ymd) };
}

export const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
export const WEEKDAYS_FULL = [
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
  'воскресенье',
];

/** «пн 15.12» */
export function formatDay(ymd: YMD): string {
  const [, m, d] = ymd.split('-');
  return `${WEEKDAYS[isoWeekday(ymd) - 1]} ${d}.${m}`;
}

/** «15.12» */
export function formatShort(ymd: YMD): string {
  const [, m, d] = ymd.split('-');
  return `${d}.${m}`;
}
