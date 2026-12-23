// Копия данных в JSON и проверка перед восстановлением.
import { GYM, HOME, HOME_CODES, type HomeCode } from './exercises';
import { OWN, type OwnId } from './own';
import { LEVELS, PARTS } from './pose/scan';

export const BACKUP_APP = 'podhod';
export const TABLES = [
  'settings',
  'workouts',
  'plans',
  'foods',
  'places',
  'products',
  'walks',
  'own',
  'pains',
  'tests',
  'measures',
  'meta',
] as const;
export type TableName = (typeof TABLES)[number];

export interface Backup {
  app: typeof BACKUP_APP;
  v: 1;
  exportedAt: string;
  tables: Partial<Record<TableName, unknown[]>>;
}

export function makeBackup(tables: Partial<Record<TableName, unknown[]>>, now = new Date()): Backup {
  return { app: BACKUP_APP, v: 1, exportedAt: now.toISOString(), tables };
}

// Проверяем каждую запись: одна битая — и приложение могло бы больше не открыться.
type Row = Record<string, unknown>;
const isRow = (x: unknown): x is Row => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): x is string => typeof x === 'string';
const optNum = (x: unknown) => x == null || num(x);
const day = (x: unknown) => str(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
/** Скан: пять размеров и, если есть, очертания для 3D-фигуры. */
const scan = (x: unknown) => {
  if (!isRow(x) || !PARTS.every((k) => num(x[k]) && (x[k] as number) > 0)) return false;
  if (x.rough != null && !(Array.isArray(x.rough) && x.rough.every((k) => (PARTS as unknown[]).includes(k)))) return false;
  const b = x.body;
  const levels = (v: unknown) => Array.isArray(v) && v.length === LEVELS.length && v.every((n) => num(n) && n > 0);
  return b == null || (isRow(b) && num(b.h) && b.h > 0 && num(b.fore) && b.fore > 0 && levels(b.w) && levels(b.d));
};
const list = (x: unknown, ok: (r: Row) => boolean) => Array.isArray(x) && x.every((r) => isRow(r) && ok(r));
const homeStep = (ex: unknown, step: unknown) =>
  str(ex) && ex in HOME && num(step) && Number.isInteger(step) && step >= 1 && step <= HOME[ex as HomeCode].steps.length;
const exId = (x: unknown) => str(x) && (x in HOME || x in GYM);
const version = (x: unknown) => x === 'full' || x === 'short' || x === 'min';

const VALID: Record<TableName, (r: Row) => boolean> = {
  settings: (r) =>
    r.key === 'me' &&
    num(r.weightKg) &&
    typeof r.adult === 'boolean' &&
    day(r.startDate) &&
    Array.isArray(r.days) &&
    r.days.every((d) => num(d) && Number.isInteger(d) && d >= 1 && d <= 7) &&
    (r.pauses == null || list(r.pauses, (p) => day(p.from) && (p.to == null || day(p.to)))) &&
    isRow(r.initialSteps) &&
    HOME_CODES.every((c) => homeStep(c, (r.initialSteps as Row)[c])),
  workouts: (r) =>
    day(r.date) &&
    num(r.ts) &&
    version(r.version) &&
    list(
      r.entries,
      (e) =>
        exId(e.ex) &&
        (e.step == null || homeStep(e.ex, e.step)) &&
        list(e.sets, (s) => num(s.reps) && optNum(s.kg)),
    ),
  plans: (r) => day(r.date) && num(r.ts) && list(r.changes, (c) => str(c.ex) && c.ex in HOME && optNum(c.sets) && (c.step == null || homeStep(c.ex, c.step))),
  foods: (r) => day(r.date) && num(r.ts) && str(r.name) && num(r.protein) && optNum(r.price),
  places: (r) =>
    str(r.id) && str(r.name) && str(r.address) && str(r.open) && str(r.close) && (r.kind === 'cafe' || r.kind === 'store') &&
    list(r.dishes, (d) => str(d.id) && str(d.name) && num(d.protein) && optNum(d.price)),
  products: (r) => str(r.id) && str(r.name) && num(r.protein) && optNum(r.price),
  walks: (r) => day(r.date) && (r.kind === 'walk' || r.kind === 'hike'),
  own: (r) =>
    day(r.date) && num(r.ts) && str(r.ex) && Object.hasOwn(OWN, r.ex as OwnId) &&
    (r.name == null || str(r.name)) && (r.unit == null || r.unit === 'reps' || r.unit === 'sec' || r.unit === 'min') &&
    Array.isArray(r.sets) && r.sets.length > 0 && r.sets.every(num),
  pains: (r) => day(r.date) && exId(r.ex),
  tests: (r) => day(r.date) && num(r.push) && num(r.squat) && num(r.plank) && optNum(r.pullups),
  measures: (r) => day(r.date) && optNum(r.chest) && optNum(r.arm) && (r.scan == null || scan(r.scan)),
  meta: (r) => str(r.key),
};

const NAMES: Record<TableName, string> = {
  settings: 'настройки',
  workouts: 'тренировки',
  plans: 'планы',
  foods: 'еда',
  places: 'места',
  products: 'продукты',
  walks: 'прогулки',
  own: 'своё',
  pains: 'отметки «Болит»',
  tests: 'тесты силы',
  measures: 'замеры',
  meta: 'служебные записи',
};

export type BackupCheck = { ok: true; backup: Backup } | { ok: false; error: string };

export function checkBackup(text: string): BackupCheck {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Это не файл копии: не получается прочитать.' };
  }
  const b = data as Partial<Backup>;
  if (!b || b.app !== BACKUP_APP) return { ok: false, error: 'Это не копия «Подхода».' };
  if (b.v !== 1) return { ok: false, error: 'Копия из другой версии приложения.' };
  if (!b.tables || typeof b.tables !== 'object') return { ok: false, error: 'В копии нет данных.' };
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!(TABLES as readonly string[]).includes(name)) return { ok: false, error: `Незнакомая таблица «${name}».` };
    if (!Array.isArray(rows) || !rows.every((r) => isRow(r) && VALID[name as TableName](r)))
      return { ok: false, error: `Копия повреждена: ${NAMES[name as TableName]}. Попробуй другой файл.` };
  }
  if (!str(b.exportedAt) || Number.isNaN(Date.parse(b.exportedAt))) return { ok: false, error: 'Копия повреждена: нет даты.' };
  if (!b.tables.settings?.length)
    return { ok: false, error: 'В копии нет настроек — восстановить нельзя.' };
  return { ok: true, backup: b as Backup };
}

export const backupFileName = (ymd: string) => `podhod-${ymd}.json`;

/** Мягкое напоминание раз в месяц: копии давно не было и «позже» уже прошло. */
export function backupDue(
  s: { startDate: string; lastBackupAt?: string | null; backupNagAfter?: string | null },
  today: string,
): boolean {
  if (s.backupNagAfter && s.backupNagAfter > today) return false;
  const since = s.lastBackupAt ?? s.startDate;
  const days = Math.round((Date.parse(today) - Date.parse(since)) / 86_400_000);
  return days >= 30;
}
