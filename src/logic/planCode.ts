// Код изменений от Claude: {"v":1,"changes":[{"ex":"push","step":3,"sets":3}],"note":"почему"}
import { HOME, HOME_CODES, maxStep, type HomeCode } from './exercises';
import { MAX_SETS, type PlanChange } from './program';

export interface DiffRow {
  ex: HomeCode;
  area: string;
  stepFrom: number;
  stepTo: number;
  setsFrom: number;
  setsTo: number;
}

export type PlanCheck =
  | { ok: true; changes: PlanChange[]; note: string; diff: DiffRow[] }
  | { ok: false; error: string };

/** Достаёт первый JSON-объект с "changes" из любого текста (можно вставить весь ответ). */
export function extractJson(s: string): string | null {
  let from = s.indexOf('{');
  while (from !== -1) {
    let depth = 0;
    let inStr = false;
    for (let i = from; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (c === '\\') i++;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          const chunk = s.slice(from, i + 1);
          if (chunk.includes('"changes"')) return chunk;
          break;
        }
      }
    }
    from = s.indexOf('{', from + 1);
  }
  return null;
}

/** Читает код как есть; если не вышло — чинит кавычки и переносы, которые портит телефон. */
function readCode(text: string): { found: boolean; data?: unknown } {
  let found = false;
  for (const fix of [(s: string) => s, (s: string) => s.replace(/[“”„‟]/g, '"')]) {
    const raw = extractJson(fix(text));
    if (!raw) continue;
    found = true;
    for (const chunk of [raw, raw.replace(/[\u0000-\u001f\u00a0\u2028\u2029]+/g, ' ')]) {
      try {
        return { found, data: JSON.parse(chunk) };
      } catch {
        /* пробуем следующий способ */
      }
    }
  }
  return { found };
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

export function checkPlanCode(
  text: string,
  current: Record<HomeCode, { step: number; sets: number }>,
  hasBar: boolean,
): PlanCheck {
  const { found, data } = readCode(text);
  if (!found) return { ok: false, error: 'Не нашёл код. Вставь ответ Claude целиком или только часть в фигурных скобках { }.' };
  if (!data || typeof data !== 'object')
    return { ok: false, error: 'Код повреждён: не получается прочитать. Скопируй его ещё раз целиком.' };
  const obj = data as { v?: unknown; changes?: unknown; note?: unknown };
  if (obj.v !== 1) return { ok: false, error: 'Нужна версия кода 1 ("v":1).' };
  if (!Array.isArray(obj.changes) || obj.changes.length === 0)
    return { ok: false, error: 'В коде нет изменений (список "changes" пустой).' };
  if (obj.changes.length > HOME_CODES.length) return { ok: false, error: 'Слишком много изменений: максимум 5.' };

  const seen = new Set<string>();
  const changes: PlanChange[] = [];
  const diff: DiffRow[] = [];
  for (const c of obj.changes as Record<string, unknown>[]) {
    if (!c || typeof c !== 'object') return { ok: false, error: 'Изменение записано неправильно.' };
    const ex = c.ex as HomeCode;
    if (!HOME_CODES.includes(ex))
      return { ok: false, error: `Неизвестное упражнение «${String(c.ex)}». Коды: push, pull, legs, shoulders, core.` };
    if (seen.has(ex)) return { ok: false, error: `${ex} встречается дважды.` };
    seen.add(ex);
    const cur = current[ex];
    const change: PlanChange = { ex };
    if (c.step !== undefined) {
      const top = HOME[ex].steps.length;
      if (!isInt(c.step) || c.step < 1 || c.step > top)
        return { ok: false, error: `${ex}: ступень должна быть целым числом от 1 до ${top}.` };
      if (c.step > cur.step + 1)
        return {
          ok: false,
          error: `${ex}: вверх можно максимум на одну ступень (сейчас ${cur.step}, в коде ${c.step}).`,
        };
      if (c.step > maxStep(ex, hasBar))
        return { ok: false, error: `${ex}: ступени 4–5 нужны с турником. Отметь турник в настройках.` };
      change.step = c.step;
    }
    if (c.sets !== undefined) {
      if (!isInt(c.sets) || c.sets < 1 || c.sets > MAX_SETS)
        return { ok: false, error: `${ex}: подходов должно быть от 1 до ${MAX_SETS}.` };
      change.sets = c.sets;
    }
    if (change.step === undefined && change.sets === undefined)
      return { ok: false, error: `${ex}: нужно указать "step" или "sets".` };
    changes.push(change);
    diff.push({
      ex,
      area: HOME[ex].area,
      stepFrom: cur.step,
      stepTo: change.step ?? cur.step,
      setsFrom: cur.sets,
      setsTo: change.sets ?? cur.sets,
    });
  }
  if (diff.every((d) => d.stepFrom === d.stepTo && d.setsFrom === d.setsTo))
    return { ok: false, error: 'Код ничего не меняет: всё уже так.' };
  const note = typeof obj.note === 'string' ? obj.note.slice(0, 600) : '';
  return { ok: true, changes, note, diff };
}
