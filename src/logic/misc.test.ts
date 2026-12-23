import { describe, expect, it } from 'vitest';
import { backupDue, checkBackup, makeBackup } from './backup';
import { googleCalendarUrl, icsFile } from './calendar';
import { yerevanNow } from './dates';
import { checkPlanCode, extractJson } from './planCode';
import { isOpenAt, mapsUrl, openStatus, SEED_PLACES, SEED_PRODUCTS, suggest, suggestNow } from './places';
import { averageProtein, eveningHint, proteinHeadline, proteinRange } from './protein';
import type { Scan } from './pose/scan';
import { buildReport, CLAUDE_REQUEST, scanPair, type Measure } from './report';
import { initialState } from './program';
import { extend, formatClock, remainingMs } from './timer';

describe('белок', () => {
  it('60 кг, до 18 лет → 72–90 г', () => {
    expect(proteinRange(60, false)).toEqual([72, 90]);
  });
  it('70 кг, с 18 лет → 98–140 г', () => {
    expect(proteinRange(70, true)).toEqual([98, 140]);
  });
  it('сколько осталось до нижней границы', () => {
    expect(proteinHeadline([72, 90], 50)).toBe('Осталось примерно 22 г');
    expect(proteinHeadline([72, 90], 72)).toBe('На сегодня хватает');
  });
  it('мягкая подсказка только вечером и только при недоборе', () => {
    expect(eveningHint([72, 90], 40, 21 * 60)).toBe('Добавь завтра на завтрак что-нибудь белковое.');
    expect(eveningHint([72, 90], 40, 12 * 60)).toBeNull();
    expect(eveningHint([72, 90], 80, 21 * 60)).toBeNull();
  });
  it('средний белок по дням с записями', () => {
    const foods = [
      { date: '2026-12-20', ts: 1, name: 'a', protein: 60 },
      { date: '2026-12-20', ts: 2, name: 'b', protein: 20 },
      { date: '2026-12-21', ts: 3, name: 'c', protein: 40 },
    ];
    expect(averageProtein(foods, '2026-12-01', '2026-12-21')).toEqual({ avg: 60, days: 2 });
  });
});

describe('места и время в Ереване', () => {
  it('часы считаются по Asia/Yerevan', () => {
    // 20:30 UTC = 00:30 следующего дня в Ереване
    expect(yerevanNow(new Date(Date.UTC(2026, 11, 21, 20, 30)))).toEqual({ ymd: '2026-12-22', minutes: 30, weekday: 2 });
  });
  it('08:00–24:00 открыто до полуночи', () => {
    expect(isOpenAt({ open: '08:00', close: '24:00' }, 23 * 60 + 59)).toBe(true);
    expect(isOpenAt({ open: '08:00', close: '24:00' }, 10)).toBe(false);
    expect(isOpenAt({ open: '22:00', close: '02:00' }, 60)).toBe(true);
  });
  it('днём: два кафе и продукт из магазина', () => {
    const s = suggest({ places: SEED_PLACES, products: SEED_PRODUCTS, minutes: 12 * 60, dayIndex: 0 });
    expect(s).toHaveLength(3);
    expect(s.filter((x) => x.place).length).toBe(2);
    expect(s[2].where).toContain('Tsiran');
  });
  it('в 08:30 кафе закрыты — только продукты', () => {
    const s = suggest({ places: SEED_PLACES, products: SEED_PRODUCTS, minutes: 8 * 60 + 30, dayIndex: 0 });
    expect(s).toHaveLength(3);
    expect(s.every((x) => !x.place)).toBe(true);
  });
  it('ночью всё закрыто', () => {
    expect(suggest({ places: SEED_PLACES, products: SEED_PRODUCTS, minutes: 3 * 60, dayIndex: 0 })).toEqual([]);
  });
  it('ночью предлагает продукты, если есть дома', () => {
    const s = suggestNow({ places: SEED_PLACES, products: SEED_PRODUCTS, minutes: 3 * 60, dayIndex: 0 });
    expect(s).toHaveLength(3);
    expect(s.every((x) => x.where === 'если есть дома')).toBe(true);
    expect(s[0].protein).toBe(34);
  });
  it('статус места по часам', () => {
    expect(openStatus({ open: '11:00', close: '22:00' }, 12 * 60).text).toBe('открыто до 22:00');
    expect(openStatus({ open: '11:00', close: '22:00' }, 23 * 60)).toEqual({ open: false, text: 'закрыто, откроется в 11:00' });
    expect(openStatus({ open: '', close: '22:00' }, 600).text).toBe('часы не указаны');
  });
  it('бюджет убирает то, что дороже остатка', () => {
    const places = SEED_PLACES.map((p) =>
      p.id === 'hamadam' ? { ...p, dishes: p.dishes.map((d) => ({ ...d, price: 5000 })) } : p,
    );
    const s = suggest({ places, products: SEED_PRODUCTS, minutes: 12 * 60, dayIndex: 0, budgetLeft: 3000 });
    expect(s.some((x) => x.where === 'Hamadam')).toBe(false);
  });
  it('ссылка на карты по названию и адресу', () => {
    const url = mapsUrl(SEED_PLACES[0]);
    expect(url.startsWith('https://www.google.com/maps/search/?api=1&query=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Shaurmyan, Мясникяна 32/2');
  });
});

describe('код изменений от Claude', () => {
  const cur = {
    push: { step: 2, sets: 2 },
    pull: { step: 1, sets: 2 },
    legs: { step: 2, sets: 2 },
    shoulders: { step: 1, sets: 2 },
    core: { step: 2, sets: 2 },
  };
  it('правильный код → было и станет', () => {
    const r = checkPlanCode('{"v":1,"changes":[{"ex":"push","step":3,"sets":3}],"note":"готов"}', cur, false);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.diff).toEqual([{ ex: 'push', area: 'Грудь', stepFrom: 2, stepTo: 3, setsFrom: 2, setsTo: 3 }]);
      expect(r.note).toBe('готов');
    }
  });
  it('код внутри всего ответа Claude находится', () => {
    const text = 'Вот что поменять:\n```json\n{"v":1,"changes":[{"ex":"legs","sets":3}],"note":"ок"}\n```\nУдачи!';
    expect(extractJson(text)).toBe('{"v":1,"changes":[{"ex":"legs","sets":3}],"note":"ок"}');
    expect(checkPlanCode(text, cur, false).ok).toBe(true);
  });
  const bad = (code: string, hasBar = false) => {
    const r = checkPlanCode(code, cur, hasBar);
    return r.ok ? '' : r.error;
  };
  it('понятные ошибки вместо поломки', () => {
    expect(bad('привет')).toContain('Не нашёл код');
    expect(bad('{"v":1,"changes":[{"ex":"push",}]}')).toContain('повреждён');
    expect(bad('{"v":2,"changes":[{"ex":"push","step":3}]}')).toContain('версия');
    expect(bad('{"v":1,"changes":[]}')).toContain('нет изменений');
    expect(bad('{"v":1,"changes":[{"ex":"arms","step":1}]}')).toContain('Неизвестное упражнение');
    expect(bad('{"v":1,"changes":[{"ex":"push","step":4}]}')).toContain('максимум на одну ступень');
    expect(bad('{"v":1,"changes":[{"ex":"push","sets":5}]}')).toContain('от 1 до 4');
    expect(bad('{"v":1,"changes":[{"ex":"push","sets":0}]}')).toContain('от 1 до 4');
    expect(bad('{"v":1,"changes":[{"ex":"push","step":1.5}]}')).toContain('целым');
    expect(bad('{"v":1,"changes":[{"ex":"push"}]}')).toContain('step');
    expect(bad('{"v":1,"changes":[{"ex":"push","step":3},{"ex":"push","sets":3}]}')).toContain('дважды');
    expect(bad('{"v":1,"changes":[{"ex":"push","step":2,"sets":2}]}')).toContain('ничего не меняет');
  });
  it('спина 4–5 только с турником', () => {
    const c = { ...cur, pull: { step: 3, sets: 2 } };
    const r = checkPlanCode('{"v":1,"changes":[{"ex":"pull","step":4}]}', c, false);
    expect(r.ok).toBe(false);
    expect(checkPlanCode('{"v":1,"changes":[{"ex":"pull","step":4}]}', c, true).ok).toBe(true);
  });
  it('вниз можно на несколько ступеней', () => {
    const c = { ...cur, push: { step: 4, sets: 3 } };
    expect(checkPlanCode('{"v":1,"changes":[{"ex":"push","step":1}]}', c, false).ok).toBe(true);
  });
});

describe('таймер по времени окончания', () => {
  it('после сна телефона остаток верный', () => {
    const start = 1_000_000;
    const end = start + 90_000;
    expect(remainingMs(end, start + 60_000)).toBe(30_000);
    expect(remainingMs(end, start + 200_000)).toBe(0);
  });
  it('+30 секунд', () => {
    expect(extend(100_000, 50_000, 30_000)).toBe(130_000);
    expect(extend(100_000, 120_000, 30_000)).toBe(150_000);
  });
  it('формат', () => {
    expect(formatClock(90_000)).toBe('1:30');
    expect(formatClock(4_200)).toBe('0:05');
    expect(formatClock(0)).toBe('0:00');
  });
});

describe('календарь', () => {
  it('ссылка Google с повтором по дням', () => {
    const url = googleCalendarUrl({ days: [1, 3, 5], time: '17:00', from: '2026-12-22' });
    const q = new URL(url).searchParams;
    expect(q.get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
    expect(q.get('dates')).toBe('20261223T170000/20261223T174000');
    expect(q.get('ctz')).toBe('Asia/Yerevan');
  });
  it('файл .ics', () => {
    const ics = icsFile({ days: [2, 4], time: '18:30', from: '2026-12-21', now: new Date(Date.UTC(2026, 11, 21)) });
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH\r\n');
    expect(ics).toContain('DTSTART;TZID=Asia/Yerevan:20261222T183000');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
  });
});

describe('отчёт для Claude', () => {
  it('содержит ступени, белок и просьбу в конце', () => {
    const text = buildReport({
      today: '2026-12-31',
      adult: false,
      weightKg: 60,
      days: [1, 3, 5],
      week: 2,
      gym: null,
      hasBar: false,
      state: initialState({ push: 2, pull: 1, legs: 2, shoulders: 1, core: 2 }),
      workouts: [
        { date: '2026-12-28', ts: 1, version: 'full', entries: [{ ex: 'push', step: 2, sets: [{ reps: 12, feel: 'hard' }] }] },
      ],
      pains: [{ date: '2026-12-29', ex: 'legs' }],
      walks: [],
      foods: [{ date: '2026-12-28', ts: 1, name: 'x', protein: 70 }],
      tests: [{ date: '2026-12-21', push: 8, squat: 20, plank: 35 }],
      measures: [],
    });
    expect(text).toContain('push (Грудь): 2 «Отжимания с колен», подходов 2');
    expect(text).toContain('push ст.2: 12 (тяжело)');
    expect(text).toContain('Болело: legs');
    expect(text).toContain('в среднем 70 г');
    expect(text.trim().endsWith(CLAUDE_REQUEST)).toBe(true);
  });
});

describe('скан камерой в отчёте и копии', () => {
  const scan = { shoulders: 54.5, chest: 99.5, arm: 30.5, thigh: 47, calf: 36 };
  const settings = {
    key: 'me', weightKg: 60, adult: false, startDate: '2026-12-21', days: [1, 3, 5], pauses: [], hasBar: false, gym: null,
    initialSteps: { push: 2, pull: 1, legs: 2, shoulders: 1, core: 2 },
  };
  const check = (measures: unknown[]) => checkBackup(JSON.stringify(makeBackup({ settings: [settings], measures })));

  it('отчёт называет погрешность и не путает скан с лентой', () => {
    const text = buildReport({
      today: '2026-12-31', adult: false, weightKg: 60, days: [1], week: 2, gym: null, hasBar: false,
      state: initialState({ push: 2, pull: 1, legs: 2, shoulders: 1, core: 2 }),
      workouts: [], pains: [], walks: [], foods: [], tests: [],
      measures: [{ date: '2026-12-28', chest: 95, arm: null }, { date: '2026-12-30', chest: null, arm: null, scan }],
    });
    expect(text).toContain('погрешность 2–3 см');
    expect(text).toContain('плечи, ширина 54.5');
    expect(text).not.toContain('NaN');
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('null');
  });

  it('скан переживает копию, а битый не принимается', () => {
    expect(check([{ id: 1, date: '2026-12-30', chest: null, arm: null, scan }]).ok).toBe(true);
    expect(check([{ id: 1, date: '2026-12-30', chest: 95, arm: 30 }]).ok).toBe(true);
    expect(check([{ id: 1, date: '2026-12-30', chest: 95, arm: 30, scan: null }]).ok).toBe(true);
    expect(check([{ id: 1, date: '2026-12-30', chest: null, arm: null, scan: { chest: 99 } }]).ok).toBe(false);
    expect(check([{ id: 1, date: '2026-12-30', chest: null, arm: null, scan: 'x' }]).ok).toBe(false);
    expect(check([{ id: 1, date: '2026-12-30', chest: null, arm: null, scan: { ...scan, rough: ['arm'] } }]).ok).toBe(true);
    expect(check([{ id: 1, date: '2026-12-30', chest: null, arm: null, scan: { ...scan, rough: ['нос'] } }]).ok).toBe(false);
  });
});

describe('копия данных', () => {
  it('сохраняется и проверяется', () => {
    const b = makeBackup({
      settings: [{
        key: 'me', weightKg: 60, adult: false, days: [1, 3], hasBar: false, gym: null, startDate: '2026-12-21', pauses: [],
        initialSteps: { push: 1, pull: 1, legs: 1, shoulders: 1, core: 1 },
      }],
      workouts: [],
    });
    const r = checkBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
  });
  it('чужой или битый файл не принимается', () => {
    expect(checkBackup('{').ok).toBe(false);
    expect(checkBackup('{"app":"other"}').ok).toBe(false);
    expect(checkBackup(JSON.stringify({ app: 'podhod', v: 1, tables: { settings: [] } })).ok).toBe(false);
  });
  it('напоминание о копии раз в месяц, «позже» откладывает', () => {
    expect(backupDue({ startDate: '2026-12-01' }, '2026-12-21')).toBe(false);
    expect(backupDue({ startDate: '2026-11-01' }, '2026-12-21')).toBe(true);
    expect(backupDue({ startDate: '2026-01-01', lastBackupAt: '2026-12-01' }, '2026-12-21')).toBe(false);
    expect(backupDue({ startDate: '2026-11-01', backupNagAfter: '2026-12-25' }, '2026-12-21')).toBe(false);
  });
});

it('примерный размер скана не сравнивается с точным', () => {
  const scan = { shoulders: 54, chest: 99, arm: 30, thigh: 47, calf: 36 };
  const m = (date: string, s: Partial<Scan>): Measure => ({ date, chest: null, arm: null, scan: { ...scan, ...s } });
  const a = m('2026-11-01', {});
  const loose = m('2026-12-01', { arm: 46, rough: ['arm'] });
  const c = m('2026-12-23', { arm: 31, chest: 100 });
  expect(scanPair([a, loose], 'arm')).toEqual({ was: null, now: 46, rough: true });
  expect(scanPair([a, loose], 'chest')).toEqual({ was: 99, now: 99 });
  expect(scanPair([a, loose, c], 'arm')).toEqual({ was: 30, now: 31 });
  expect(scanPair([loose, c], 'arm')).toEqual({ was: null, now: 31 });
  expect(scanPair([], 'arm')).toBeNull();
});
