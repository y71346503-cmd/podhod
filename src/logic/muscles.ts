// Какие мышцы поработали: в одном упражнении, за тренировку или за неделю.
import { exScheme } from './exercises';
import { OWN, ownSets, type OwnLog } from './own';
import { realSets, type EntryLog } from './program';
import { MUSCLE_RU, TECH, type MuscleId, type Technique } from './technique';

/** Насколько ярко светится мышца: 0,5 — помогала, 1 — главная. Чего здесь нет, то не работало. */
export type Load = Partial<Record<MuscleId, number>>;

const techOf = (scheme: string): Technique | undefined => (TECH as Partial<Record<string, Technique>>)[scheme];

export function exLoad(scheme: string): Load {
  const t = techOf(scheme);
  const out: Load = {};
  t?.also.forEach((m) => (out[m] = 0.5));
  t?.main.forEach((m) => (out[m] = 1));
  return out;
}

/** Сколько подходов досталось каждой мышце. Помощникам — половина. own — то, что сделано сверх плана. */
export function setsPerMuscle(entries: EntryLog[], own: OwnLog[] = []): Load {
  const out: Load = {};
  for (const o of own) {
    const n = ownSets(o);
    for (const m of OWN[o.ex].main) out[m] = (out[m] ?? 0) + n;
    for (const m of OWN[o.ex].also) out[m] = (out[m] ?? 0) + n / 2;
  }
  for (const e of entries) {
    const n = realSets(e);
    if (!n) continue;
    const x = exLoad(exScheme(e.ex, e.step ?? 1));
    for (const m of Object.keys(x) as MuscleId[]) out[m] = (out[m] ?? 0) + (x[m] ?? 0) * n;
  }
  return out;
}

/** Яркость по числу подходов: у самой нагруженной мышцы 1, у едва задетой чуть больше 0,5. */
export function workLoad(entries: EntryLog[], own: OwnLog[] = []): Load {
  const sets = setsPerMuscle(entries, own);
  const max = Math.max(0, ...Object.values(sets));
  const out: Load = {};
  if (max > 0) for (const m of Object.keys(sets) as MuscleId[]) out[m] = 0.5 + (0.5 * (sets[m] ?? 0)) / max;
  return out;
}

/** «Грудь, пресс, ягодицы»: самые нагруженные, не больше n. */
export function topMuscles(entries: EntryLog[], n = 3, own: OwnLog[] = []): string {
  const sets = setsPerMuscle(entries, own);
  const s = (Object.keys(sets) as MuscleId[])
    .sort((a, b) => (sets[b] ?? 0) - (sets[a] ?? 0))
    .slice(0, n)
    .map((m) => MUSCLE_RU[m])
    .join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
