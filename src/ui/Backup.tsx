// Календарь и копии данных — этап 5.
import type { Settings } from '../db/db';
import type { LocalNow } from '../logic/dates';

export function CalendarBlock(_: { settings: Settings; now: LocalNow }) {
  return null;
}

export function BackupBlock(_: { settings: Settings; now: LocalNow }) {
  return null;
}
