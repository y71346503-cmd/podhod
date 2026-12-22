// Разбор надиктованного текста правилами, без ИИ.
// «отжимания 12 10, присед 15 15, планка 40» → упражнения и подходы.
import { isGym, type ExId } from './exercises';
import type { Feel } from './program';

export interface ParsedSet {
  reps: number;
  feel?: Feel;
  /** Только для упражнений зала */
  kg?: number;
}
export interface ParsedEntry {
  ex: ExId;
  sets: ParsedSet[];
}
export interface ParseResult {
  entries: ParsedEntry[];
  notes: string[];
}

// ---------- Числа словами ----------

const UNITS: Record<string, number> = {
  ноль: 0, один: 1, одна: 1, одно: 1, одну: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3,
  четыре: 4, четырех: 4, пять: 5, пяти: 5, шесть: 6, шести: 6, семь: 7, семи: 7,
  восемь: 8, восьми: 8, девять: 9, девяти: 9, десять: 10, десяти: 10,
};
const TEENS: [string, number][] = [
  ['одиннадцат', 11], ['двенадцат', 12], ['тринадцат', 13], ['четырнадцат', 14],
  ['пятнадцат', 15], ['шестнадцат', 16], ['семнадцат', 17], ['восемнадцат', 18], ['девятнадцат', 19],
];
const TENS: [string, number][] = [
  ['двадцат', 20], ['тридцат', 30], ['сорок', 40], ['пятьдесят', 50], ['пятидесят', 50],
  ['шестьдесят', 60], ['шестидесят', 60], ['семьдесят', 70], ['семидесят', 70],
  ['восемьдесят', 80], ['восьмидесят', 80], ['девяност', 90],
];
const HUNDREDS: [string, number][] = [['сто', 100], ['двест', 200]];

function wordValue(w: string): { v: number; kind: 'unit' | 'teen' | 'ten' | 'hundred' } | null {
  if (w in UNITS) return { v: UNITS[w], kind: 'unit' };
  for (const [s, v] of TEENS) if (w.startsWith(s)) return { v, kind: 'teen' };
  for (const [s, v] of TENS) if (w.startsWith(s)) return { v, kind: 'ten' };
  for (const [s, v] of HUNDREDS) if (w === s || (s === 'двест' && w.startsWith(s))) return { v, kind: 'hundred' };
  return null;
}

/** «двадцать пять» → «25», «полторы» → «1.5». */
export function wordsToNumbers(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'полторы' || t === 'полтора') {
      out.push('1.5');
      continue;
    }
    if (t === 'полминуты' || t === 'полминутки') {
      out.push('30', 'сек');
      continue;
    }
    const first = wordValue(t);
    if (!first) {
      out.push(t);
      continue;
    }
    let total = first.v;
    let last = first.kind;
    while (i + 1 < tokens.length) {
      const nx = wordValue(tokens[i + 1]);
      if (!nx) break;
      const ok =
        (last === 'hundred' && nx.kind !== 'hundred') ||
        (last === 'ten' && nx.kind === 'unit' && nx.v > 0);
      if (!ok) break;
      total += nx.v;
      last = nx.kind;
      i++;
    }
    out.push(String(total));
  }
  return out;
}

// ---------- Упражнения ----------

function matchEx(toks: string[], i: number): { ex: ExId; len: number } | null {
  const t = toks[i];
  const n1 = toks[i + 1] ?? '';
  const n2 = toks[i + 2] ?? '';
  if (t.startsWith('жим')) {
    if (n1.startsWith('леж')) return { ex: 'g_bench', len: 2 };
    if (n1.startsWith('сид')) return { ex: 'g_seated_press', len: 2 };
    return { ex: 'shoulders', len: 1 };
  }
  if (t.startsWith('тяг')) {
    if (n1.startsWith('верхн')) return { ex: 'g_pulldown', len: n2.startsWith('блок') ? 3 : 2 };
    if (n1.startsWith('горизонт')) return { ex: 'g_row', len: 2 };
    return { ex: 'pull', len: 1 };
  }
  if (t.startsWith('горизонт') && n1.startsWith('тяг')) return { ex: 'g_row', len: 2 };
  if (t.startsWith('румын') && n1.startsWith('тяг')) return { ex: 'g_rdl', len: 2 };
  if (t.startsWith('сгибан') || t.startsWith('бицепс')) return { ex: 'g_curl', len: 1 };
  if (t.startsWith('гоблет')) return { ex: 'g_goblet', len: 1 };
  if (t === 'махи' || t.startsWith('разведен')) return { ex: 'g_lateral', len: 1 };
  if (t.startsWith('отж')) return { ex: 'push', len: 1 };
  if (t.startsWith('подтя') || t.startsWith('тянул')) return { ex: 'pull', len: 1 };
  if (t.startsWith('прис') || t.startsWith('выпад') || t.startsWith('сплит')) return { ex: 'legs', len: 1 };
  if (t.startsWith('планк') || t.startsWith('планоч') || t.startsWith('пресс')) return { ex: 'core', len: 1 };
  if (t.startsWith('уголок') || t.startsWith('уголк') || t.startsWith('плеч')) return { ex: 'shoulders', len: 1 };
  return null;
}

// ---------- Мелкие слова ----------

type Tok =
  | { k: 'num'; n: number }
  | { k: 'po' }
  | { k: 'sets' }
  | { k: 'reps' }
  | { k: 'min' }
  | { k: 'sec' }
  | { k: 'kg' }
  | { k: 'not' }
  | { k: 'last' }
  | { k: 'feel'; f: Feel }
  | { k: 'filler' }
  | { k: 'word'; w: string };

const HARD = ['еле', 'тяжел', 'тяжк', 'трудн', 'сложн', 'устал', 'предел', 'отказ', 'трудом', 'тяжко'];
const EASY = ['легк', 'изи', 'easy'];
const OK = ['норм', 'ок', 'окей', 'средне', 'нормас'];
const FILLER = [
  'и', 'а', 'по', 'на', 'с', 'в', 'у', 'к', 'до', 'от', 'за', 'из', 'же', 'ну', 'вот', 'так', 'еще', 'ещё',
  'потом', 'затем', 'сегодня', 'сделал', 'сделала', 'сделали', 'выполнил', 'было', 'был', 'была', 'всего',
  'итого', 'получилось', 'смог', 'штук', 'рюкзак', 'обычн', 'медленн', 'колен', 'стол', 'стул', 'груди',
  'гантел', 'блок', 'верхн', 'леж', 'сид', 'ногой', 'ноги', 'руки', 'рукой', 'каждой', 'каждую', 'сторону',
  'стороны', 'бок', 'без', 'проблем', 'это', 'мой', 'мои', 'первый', 'второй', 'третий', 'тоже',
  'вес', 'весом', 'очень', 'слишком', 'особо', 'совсем', 'сильно', 'довольно', 'немного', 'чуть',
];

function classify(t: string): Tok {
  if (/^\d+(\.\d+)?$/.test(t)) return { k: 'num', n: Number(t) };
  if (t === 'по') return { k: 'po' };
  if (t.startsWith('подход') || t === 'сет' || t.startsWith('сета') || t.startsWith('сетов')) return { k: 'sets' };
  if (t === 'раз' || t === 'раза' || t.startsWith('повтор')) return { k: 'reps' };
  if (t.startsWith('мин')) return { k: 'min' };
  if (t === 'с' || t === 'сек' || t.startsWith('секунд')) return { k: 'sec' };
  if (t === 'кг' || t.startsWith('кило')) return { k: 'kg' };
  if (t.startsWith('последн')) return { k: 'last' };
  if (t === 'не') return { k: 'not' };
  if (t.startsWith('нелегк')) return { k: 'feel', f: 'hard' };
  if (t.startsWith('не') && HARD.some((s) => t.startsWith(s, 2))) return { k: 'feel', f: 'ok' };
  if (HARD.some((s) => t.startsWith(s))) return { k: 'feel', f: 'hard' };
  if (EASY.some((s) => t.startsWith(s))) return { k: 'feel', f: 'easy' };
  if (OK.some((s) => t === s || (s.length > 2 && t.startsWith(s)))) return { k: 'feel', f: 'ok' };
  if (FILLER.some((s) => t === s || (s.length > 3 && t.startsWith(s)))) return { k: 'filler' };
  return { k: 'word', w: t };
}

/** Вынимает вес: «20 кг», «по 20 кг» → 20. Остальное — подходы и повторы. */
function takeKg(toks: Tok[]): { toks: Tok[]; kg?: number } {
  const out: Tok[] = [];
  let kg: number | undefined;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'num' && toks[i + 1]?.k === 'kg') {
      if (t.n > 0 && t.n < 500) kg = t.n;
      if (out.at(-1)?.k === 'po') out.pop();
      i++;
    } else if (t.k !== 'kg') out.push(t);
  }
  return { toks: out, kg };
}

/** Минуты в секунды: «1 минута 10 секунд» → 70, «минута тридцать» → 90, «минуту» → 60. */
function foldTime(toks: Tok[]): Tok[] {
  const out: Tok[] = [];
  /** Секунды сразу после минут. «Минута два раза» и «минута минута» — это не секунды. */
  const tail = (i: number): { sec: number; len: number } => {
    const a = toks[i];
    const b = toks[i + 1]?.k;
    if (a?.k !== 'num' || a.n >= 60) return { sec: 0, len: 0 };
    if (b === 'sec') return { sec: a.n, len: 2 };
    if (a.n < 5 || b === 'min' || b === 'po' || b === 'sets' || b === 'reps') return { sec: 0, len: 0 };
    return { sec: a.n, len: 1 };
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'num' && toks[i + 1]?.k === 'min') {
      const s = tail(i + 2);
      out.push({ k: 'num', n: t.n * 60 + s.sec });
      i += 1 + s.len;
      continue;
    }
    if (t.k === 'min') {
      const s = tail(i + 1);
      out.push({ k: 'num', n: 60 + s.sec });
      i += s.len;
      continue;
    }
    if (t.k === 'sec') continue;
    out.push(t);
  }
  return out;
}

interface GroupResult {
  reps: number[];
  feel?: Feel;
  kg?: number;
  last: boolean;
  unknown: boolean;
}

function readGroup(raw: Tok[]): GroupResult {
  const { toks: noKg, kg } = takeKg(raw);
  const toks = foldTime(noKg);
  const reps: number[] = [];
  let feel: Feel | undefined;
  let last = false;
  let unknown = false;
  // «не тяжело», «не очень тяжело» → нормально; «не легко» → тяжело.
  let not = false;
  for (const t of toks) {
    if (t.k === 'not') {
      not = true;
      continue;
    }
    if (t.k === 'filler') continue;
    if (t.k === 'feel') {
      const f: Feel = !not ? t.f : t.f === 'hard' ? 'ok' : 'hard';
      feel = feel === 'hard' ? 'hard' : f;
    } else if (t.k === 'last') last = true;
    else if (t.k === 'word' || not) unknown = true;
    not = false;
  }
  if (not) unknown = true;
  const meaningful = toks.filter((t) => t.k === 'num' || t.k === 'po' || t.k === 'sets' || t.k === 'reps');
  const repeat = (r: number, times: number) => {
    for (let j = 0; j < Math.min(times, 10); j++) reps.push(r);
  };
  let pendingCount = 0;
  let i = 0;
  while (i < meaningful.length) {
    const t = meaningful[i];
    if (t.k === 'num') {
      let j = i + 1;
      if (meaningful[j]?.k === 'sets' || meaningful[j]?.k === 'reps') j++;
      const po = meaningful[j];
      const after = meaningful[j + 1];
      if (po?.k === 'po' && after?.k === 'num') {
        repeat(after.n, t.n);
        i = j + 2;
        continue;
      }
      if (meaningful[i + 1]?.k === 'sets') {
        const list: number[] = [];
        let k = i + 2;
        while (meaningful[k]?.k === 'num' || meaningful[k]?.k === 'reps') {
          const m = meaningful[k];
          if (m.k === 'num') list.push(m.n);
          k++;
        }
        if (list.length === 0) pendingCount = t.n;
        else if (list.length === 1) repeat(list[0], t.n);
        else reps.push(...list);
        i = k;
        continue;
      }
      reps.push(t.n);
      i++;
      continue;
    }
    if (t.k === 'po' && meaningful[i + 1]?.k === 'num') {
      const r = (meaningful[i + 1] as { n: number }).n;
      const c = meaningful[i + 2];
      if (c?.k === 'num' && meaningful[i + 3]?.k === 'sets') {
        repeat(r, c.n);
        i += 4;
        continue;
      }
      if (pendingCount) {
        repeat(r, pendingCount);
        pendingCount = 0;
      } else reps.push(r);
      i += 2;
      continue;
    }
    i++;
  }
  return {
    reps: reps.map((r) => Math.round(r)).filter((r) => r > 0 && r < 1000),
    feel,
    kg,
    last,
    unknown,
  };
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/(\d{1,2}):([0-5]\d)(?!\d)/g, '$1 мин $2 сек')
    .replace(/(\d)\s*[xх×*]\s*(\d)/g, '$1 по $2')
    .replace(/(\d)([а-яa-z])/g, '$1 $2')
    .replace(/([а-яa-z])(\d)/g, '$1 $2')
    .replace(/[:\-–—()«»"'+/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Вес ставим подходам без веса. Для домашних упражнений веса в записи нет — вернём false, уйдёт в заметку. */
function applyKg(ex: ExId, sets: ParsedSet[], kg: number | undefined): boolean {
  if (kg == null) return true;
  if (!isGym(ex)) return false;
  for (const s of sets) if (s.kg == null) s.kg = kg;
  return true;
}

function applyFeel(sets: ParsedSet[], feel: Feel | undefined, lastOnly: boolean) {
  if (!feel || !sets.length) return;
  if (lastOnly) sets[sets.length - 1].feel = feel;
  else for (const s of sets) s.feel = feel;
}

export function parseWorkoutText(text: string): ParseResult {
  const entries: ParsedEntry[] = [];
  const notes: string[] = [];
  let lastEntry: ParsedEntry | null = null;

  const entryFor = (ex: ExId): ParsedEntry => {
    let e = entries.find((x) => x.ex === ex);
    if (!e) {
      e = { ex, sets: [] };
      entries.push(e);
    }
    return e;
  };

  // «22,5 кг» — одно число, а не два куска.
  const joined = text.replace(/(\d),(\d{1,2})(?=\s*(?:кг|кило))/gi, '$1.$2');
  const segments = joined.split(/[,;\n!?]+|\.(?!\d)/).map((s) => s.trim()).filter(Boolean);

  for (const original of segments) {
    const words = wordsToNumbers(normalize(original).split(' ').filter(Boolean));
    // Найти упражнения в куске
    const marks: { at: number; len: number; ex: ExId }[] = [];
    for (let i = 0; i < words.length; i++) {
      const m = matchEx(words, i);
      if (m) {
        marks.push({ at: i, len: m.len, ex: m.ex });
        i += m.len - 1;
      }
    }
    const toks = (from: number, to: number) => words.slice(from, to).map(classify);

    let produced = false;
    let unknown = false;

    if (!marks.length) {
      const g = readGroup(toks(0, words.length));
      unknown = g.unknown;
      if (lastEntry && (g.reps.length || g.feel || g.kg != null)) {
        const added: ParsedSet[] = g.reps.map((reps) => ({ reps }));
        lastEntry.sets.push(...added);
        if (g.last) applyFeel(lastEntry.sets, g.feel, true);
        else applyFeel(added.length ? added : lastEntry.sets, g.feel, false);
        if (!applyKg(lastEntry.ex, lastEntry.sets, g.kg)) unknown = true;
        produced = true;
      }
    } else {
      const pre = toks(0, marks[0].at);
      const numberFirst = pre.some((t) => t.k === 'num');
      const groups: { ex: ExId; toks: Tok[] }[] = marks.map((m, idx) => {
        if (numberFirst) {
          const from = idx === 0 ? 0 : marks[idx - 1].at + marks[idx - 1].len;
          const tail = idx === marks.length - 1 ? toks(m.at + m.len, words.length) : [];
          return { ex: m.ex, toks: [...toks(from, m.at), ...tail] };
        }
        const end = idx + 1 < marks.length ? marks[idx + 1].at : words.length;
        return { ex: m.ex, toks: toks(m.at + m.len, end) };
      });
      if (!numberFirst && pre.length) {
        const g = readGroup(pre);
        if (g.unknown) unknown = true;
        if (lastEntry && g.reps.length) {
          lastEntry.sets.push(...g.reps.map((reps) => ({ reps })));
          produced = true;
        }
      }
      for (const grp of groups) {
        const g = readGroup(grp.toks);
        if (g.unknown) unknown = true;
        if (!g.reps.length) continue;
        const e = entryFor(grp.ex);
        const added = g.reps.map((reps) => ({ reps }) as ParsedSet);
        e.sets.push(...added);
        applyFeel(added, g.feel, g.last);
        if (!applyKg(grp.ex, added, g.kg)) unknown = true;
        lastEntry = e;
        produced = true;
      }
    }

    if (unknown || !produced) notes.push(original);
  }

  return { entries: entries.filter((e) => e.sets.length), notes };
}

/** Итоговое ощущение по подходам: «тяжело», если хоть один тяжёлый. */
export function overallFeel(sets: { feel?: Feel }[]): Feel | undefined {
  if (sets.some((s) => s.feel === 'hard')) return 'hard';
  if (sets.some((s) => s.feel === 'ok')) return 'ok';
  if (sets.some((s) => s.feel === 'easy')) return 'easy';
  return undefined;
}
