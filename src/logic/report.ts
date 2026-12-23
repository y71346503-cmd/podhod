// Отчёт для Claude за последние 4 недели. Без имени и без лишнего.
import { addDays, formatDay, formatShort, WEEKDAYS, type YMD } from './dates';
import { HOME, HOME_CODES, exName, isHome, type ExId } from './exercises';
import { ownLine, type OwnLog } from './own';
import { averageProtein, proteinRange, type FoodEntry } from './protein';
import { PART_RU, PARTS, type Part, type Scan } from './pose/scan';
import type { Feel, Pain, ProgramState, StrengthTest, Walk, WorkoutLog } from './program';

export const CLAUDE_REQUEST =
  'Разбери отчёт и скажи, что поменять. Верни также код изменений в формате: ' +
  '{"v":1,"changes":[{"ex":"push","step":3,"sets":3}],"note":"почему"}. ' +
  'Коды: push, pull, legs, shoulders, core. Ступени с 1, подходов от 1 до 4, не больше чем на одну ступень вверх.';

export const FEEL_RU: Record<Feel, string> = { easy: 'легко', ok: 'нормально', hard: 'тяжело' };
export const VERSION_RU = { full: 'полная', short: 'короткая', min: 'минимум' } as const;

export interface Measure {
  id?: number;
  date: YMD;
  chest?: number | null;
  arm?: number | null;
  /** Замер камерой: хранится отдельно, с лентой его не сравниваем */
  scan?: Scan | null;
}

const pair = (xs: (number | null | undefined)[]) => {
  const ns = xs.filter((x): x is number => x != null);
  if (!ns.length) return null;
  return { was: ns.length > 1 ? ns[0] : null, now: ns[ns.length - 1] };
};

/** Первый и последний замер одного места. null — ещё не меряли; was: null — замер пока один. */
export function measurePair(ms: Measure[], key: 'chest' | 'arm'): { was: number | null; now: number } | null {
  return pair(ms.map((m) => m[key]));
}
/** То же по замерам камерой. */
export function scanPair(ms: Measure[], key: Part): { was: number | null; now: number; rough?: boolean } | null {
  const vague = (m: Measure) => !!m.scan?.rough?.includes(key);
  const last = ms.filter((m) => m.scan).at(-1);
  // Примерное число с точным не сравниваем: разница была бы про одежду, а не про мышцы.
  if (last?.scan && vague(last)) return { was: null, now: last.scan[key], rough: true };
  return pair(ms.map((m) => (vague(m) ? null : m.scan?.[key])));
}

export interface ReportInput {
  today: YMD;
  adult: boolean;
  weightKg: number;
  days: number[];
  week: number;
  gym: boolean | null;
  hasBar: boolean;
  state: ProgramState;
  workouts: WorkoutLog[];
  pains: Pain[];
  walks: Walk[];
  own?: OwnLog[];
  foods: FoodEntry[];
  tests: StrengthTest[];
  measures: Measure[];
}

function testLine(t: StrengthTest): string {
  const parts = [`отжимания ${t.push}`, `приседания ${t.squat}`, `планка ${t.plank} с`];
  if (t.pullups != null) parts.push(`подтягивания ${t.pullups}`);
  return `${formatShort(t.date)}: ${parts.join(', ')}`;
}

function entryLine(e: WorkoutLog['entries'][number]): string {
  const name = isHome(e.ex) ? `${e.ex} ст.${e.step ?? '?'}` : exName(e.ex);
  const reps = e.sets
    .map((s) => `${s.reps}${s.kg != null ? `×${s.kg}кг` : ''}${s.feel ? ` (${FEEL_RU[s.feel]})` : ''}`)
    .join(', ');
  return `${name}: ${reps || '—'}`;
}

export function buildReport(r: ReportInput): string {
  const from = addDays(r.today, -27);
  const ws = r.workouts.filter((w) => w.date >= from && w.date <= r.today).sort((a, b) => a.date.localeCompare(b.date));
  const count = (v: string) => ws.filter((w) => w.version === v).length;
  const range = proteinRange(r.weightKg, r.adult);
  const prot = averageProtein(r.foods, from, r.today);
  const out: string[] = [];

  out.push(`Отчёт из приложения «Подход» за 4 недели (${formatShort(from)}–${formatShort(r.today)})`);
  out.push('');
  out.push('Цель: выглядеть накачаннее и стать сильнее. Новичок, травм и запретов врача нет.');
  out.push(`Возраст: ${r.adult ? '18 или больше' : 'до 18'}. Вес: ${r.weightKg} кг.`);
  out.push(`Дни тренировок: ${r.days.map((d) => WEEKDAYS[d - 1]).join(', ')}. Неделя программы: ${r.week}.`);
  out.push(`Где: ${r.gym ? 'зал (тренировки А и Б по очереди)' : 'дома'}. Турник: ${r.hasBar ? 'есть' : 'нет'}.`);
  out.push('');
  out.push('Текущие ступени (код: ступень, подходы):');
  for (const c of HOME_CODES) {
    const s = r.state[c];
    if (!s) continue;
    out.push(`- ${c} (${HOME[c].area}): ${s.step} «${HOME[c].steps[s.step - 1]?.name ?? '?'}», подходов ${s.sets}`);
  }
  const gymStates = Object.entries(r.state).filter(([id]) => !isHome(id as ExId));
  if (gymStates.length) {
    out.push('Зал (рабочий вес):');
    for (const [id, s] of gymStates) out.push(`- ${exName(id as ExId)}: ${s?.kg ?? '?'} кг, подходов ${s?.sets}`);
  }
  out.push('');
  out.push(`Тренировок: ${ws.length} (полных ${count('full')}, коротких ${count('short')}, минимум ${count('min')}).`);
  for (const w of ws) {
    out.push(`- ${formatDay(w.date)}, ${VERSION_RU[w.version]}${w.gym ? ` (зал ${w.gym})` : ''}: ${w.entries.map(entryLine).join('; ')}`);
    if (w.note) out.push(`  заметка: ${w.note}`);
  }
  out.push('');
  const pains = r.pains.filter((p) => p.date >= from);
  out.push(
    pains.length
      ? `Болело: ${pains.map((p) => `${isHome(p.ex) ? p.ex : exName(p.ex)} (${formatShort(p.date)})`).join(', ')}.`
      : 'Болело: ничего не отмечено.',
  );
  const own = (r.own ?? []).filter((o) => o.date >= from && o.date <= r.today).sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts);
  if (own.length) {
    out.push('Сделано сверх плана:');
    for (const d of new Set(own.map((o) => o.date))) out.push(`- ${formatDay(d)}: ${own.filter((o) => o.date === d).map(ownLine).join('; ')}`);
  }
  const walks = r.walks.filter((w) => w.date >= from);
  out.push(`Прогулки: ${walks.filter((w) => w.kind === 'walk').length}, походы: ${walks.filter((w) => w.kind === 'hike').length}.`);
  out.push(
    prot.days
      ? `Белок: в среднем ${prot.avg} г в день (норма ${range[0]}–${range[1]} г), дней с записями: ${prot.days}.`
      : `Белок: записей нет (норма ${range[0]}–${range[1]} г).`,
  );
  out.push('');
  out.push(r.tests.length ? 'Тесты силы (до техники, без отказа):' : 'Тестов силы нет.');
  for (const t of [...r.tests].sort((a, b) => a.date.localeCompare(b.date))) out.push(`- ${testLine(t)}`);
  const ms = r.measures.filter((m) => m.chest != null || m.arm != null);
  if (ms.length) {
    out.push('Обхваты:');
    for (const m of ms) out.push(`- ${formatShort(m.date)}: грудь ${m.chest ?? '—'} см, рука ${m.arm ?? '—'} см`);
  }
  const scans = r.measures.filter((m) => m.scan);
  if (scans.length) {
    out.push('Замеры камерой телефона (погрешность 2–3 см, рука расслаблена):');
    for (const m of scans) out.push(`- ${formatShort(m.date)}: ${PARTS.map((k) => `${PART_RU[k].toLowerCase()} ${m.scan!.rough?.includes(k) ? 'примерно ' : ''}${m.scan![k]}`).join(', ')} см`);
  }
  out.push('');
  out.push('Ступени по кодам:');
  for (const c of HOME_CODES) out.push(`- ${c}: ${HOME[c].steps.map((s, i) => `${i + 1} ${s.name}`).join('; ')}`);
  out.push('');
  out.push(CLAUDE_REQUEST);
  return out.join('\n');
}
