// Напоминания без сервера: ссылка-шаблон Google Calendar и файл .ics с повтором по дням.
import { addDays, isoWeekday, type YMD } from './dates';

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const TITLE = 'Тренировка — Подход';
const DETAILS = 'Открой «Подход» и нажми «Как силы?»';

export function firstTrainingDate(days: number[], from: YMD): YMD {
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    if (days.includes(isoWeekday(d))) return d;
  }
  return from;
}

const stamp = (ymd: YMD, time: string) => `${ymd.replace(/-/g, '')}T${time.replace(':', '')}00`;

function endTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const t = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export const rrule = (days: number[]) =>
  `RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort((a, b) => a - b).map((d) => BYDAY[d - 1]).join(',')}`;

export function googleCalendarUrl(opt: { days: number[]; time: string; from: YMD; minutes?: number }): string {
  const day = firstTrainingDate(opt.days, opt.from);
  const end = endTime(opt.time, opt.minutes ?? 40);
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: TITLE,
    details: DETAILS,
    dates: `${stamp(day, opt.time)}/${stamp(day, end)}`,
    ctz: 'Asia/Yerevan',
    recur: rrule(opt.days),
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export function icsFile(opt: { days: number[]; time: string; from: YMD; minutes?: number; now?: Date }): string {
  const day = firstTrainingDate(opt.days, opt.from);
  const end = endTime(opt.time, opt.minutes ?? 40);
  const now = (opt.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Podhod//RU',
    'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Yerevan',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0400',
    'TZOFFSETTO:+0400',
    'TZNAME:+04',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:podhod-${day}-${opt.days.join('')}@podhod.local`,
    `DTSTAMP:${now}`,
    `DTSTART;TZID=Asia/Yerevan:${stamp(day, opt.time)}`,
    `DTEND;TZID=Asia/Yerevan:${stamp(day, end)}`,
    rrule(opt.days),
    `SUMMARY:${TITLE}`,
    `DESCRIPTION:${DETAILS}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${TITLE}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}
