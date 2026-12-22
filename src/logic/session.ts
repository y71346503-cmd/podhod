// Идущая тренировка: сколько она длится на самом деле и когда считать её забытой.
import type { ActiveSession } from '../db/db';
import type { YMD } from './dates';

const GAP_MAX = 5 * 60_000;
const STALE_MS = 2 * 3_600_000;

/** Отметить действие. Перерыв длиннее пяти минут в длительность не идёт целиком. */
export function touch(s: ActiveSession, now: number): ActiveSession {
  if (s.endedAt != null) return { ...s, touchedAt: now }; // заминка после конца в длительность не идёт
  const last = s.touchedAt ?? s.startedAt;
  const gap = Math.min(GAP_MAX, Math.max(0, now - last));
  return { ...s, touchedAt: now, activeMs: (s.activeMs ?? 0) + gap };
}

export const activeMinutes = (s: ActiveSession) => Math.max(1, Math.round((s.activeMs ?? 0) / 60_000));

/** Наступил другой день, и к тренировке давно не притрагивались. */
export const isStale = (s: ActiveSession, today: YMD, now: number) =>
  s.date !== today && now - (s.touchedAt ?? s.startedAt) > STALE_MS;
