// Копия данных в JSON и проверка перед восстановлением.

export const BACKUP_APP = 'podhod';
export const TABLES = [
  'settings',
  'workouts',
  'plans',
  'foods',
  'places',
  'products',
  'walks',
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
    if (!Array.isArray(rows)) return { ok: false, error: `Таблица «${name}» повреждена.` };
  }
  const settings = b.tables.settings as { weightKg?: unknown }[] | undefined;
  if (!settings?.length || typeof settings[0].weightKg !== 'number')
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
