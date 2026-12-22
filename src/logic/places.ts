// Места в Дилижане и продукты. Белок примерный, часы по данным Google на 21.12.2026.

export interface Dish {
  id: string;
  name: string;
  protein: number;
  price?: number | null;
}

export interface Place {
  id: string;
  name: string;
  address: string;
  open: string;
  close: string;
  kind: 'cafe' | 'store';
  dishes: Dish[];
}

export interface Product {
  id: string;
  name: string;
  protein: number;
  price?: number | null;
}

const cafe = (id: string, name: string, address: string, open: string, close: string, dishes: [string, number][]): Place => ({
  id,
  name,
  address,
  open,
  close,
  kind: 'cafe',
  dishes: dishes.map(([n, p], i) => ({ id: `${id}-${i + 1}`, name: n, protein: p })),
});

const store = (id: string, name: string, address: string): Place => ({
  id,
  name,
  address,
  open: '08:00',
  close: '24:00',
  kind: 'store',
  dishes: [],
});

export const SEED_PLACES: Place[] = [
  cafe('shaurmyan', 'Shaurmyan', 'Мясникяна 32/2', '11:00', '22:00', [['Шаурма с курицей', 30]]),
  cafe('cafe-no2', 'Cafe No.2', 'Горького 17/1', '09:00', '22:00', [['Сырники', 20]]),
  cafe('conservatory', 'Conservatory', 'Шарамбеяна 10', '09:00', '23:00', [['Шакшука', 15]]),
  cafe('carahunge', 'Carahunge Cafe', 'Калинина 25', '10:00', '22:00', [
    ['Грибы с яйцом', 15],
    ['Наггетсы', 20],
  ]),
  cafe('hovk', 'Hovk', 'Мясникяна 38', '10:00', '23:00', [['Хариса', 25]]),
  cafe('hamadam', 'Hamadam', 'Саят-Новы 2/1', '10:30', '23:00', [['Хоровац из курицы', 40]]),
  cafe('kchuch', 'Kchuch', 'Саят-Новы 6', '10:00', '22:00', [['Мясо в горшочке', 30]]),
  store('tsiran', 'Tsiran', 'Мясникяна 57'),
  store('sky', 'SKY', 'Горького 50'),
  store('new-city', 'New City', 'Мясникяна 76'),
];

export const SEED_PRODUCTS: Product[] = [
  { id: 'p-tvorog', name: 'Творог 200 г', protein: 34 },
  { id: 'p-chicken', name: 'Куриная грудка готовая 100 г', protein: 30 },
  { id: 'p-tuna', name: 'Тунец в банке 100 г', protein: 25 },
  { id: 'p-eggs', name: 'Два яйца', protein: 12 },
  { id: 'p-matsun', name: 'Мацун 250 мл', protein: 8 },
  { id: 'p-milk', name: 'Молоко 250 мл', protein: 8 },
  { id: 'p-cheese', name: 'Сыр 30 г', protein: 7 },
  { id: 'p-lentils', name: 'Чечевица варёная 200 г', protein: 18 },
  { id: 'p-tofu', name: 'Тофу 100 г', protein: 12 },
  { id: 'p-nuts', name: 'Орехи 30 г', protein: 6 },
];

export const GYM_INFO = {
  name: 'DilijanGYM',
  hours: 'Мужские часы: пн, ср, пт 16:00–20:00 (по отзыву)',
  check: 'Уточни часы в Facebook, страница Dilijan Gym',
  bars: 'Рядом бесплатные турники',
};

/** '09:00' → 540, '24:00' → 1440 */
export function hm(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export const validHM = (s: string) => {
  const v = hm(s);
  return Number.isFinite(v) && v >= 0 && v <= 1440 && Number(s.split(':')[1]) < 60;
};

export function isOpenAt(p: Pick<Place, 'open' | 'close'>, minutes: number): boolean {
  const o = hm(p.open);
  const c = hm(p.close);
  if (!Number.isFinite(o) || !Number.isFinite(c)) return false;
  if (o === c) return true;
  return o < c ? minutes >= o && minutes < c : minutes >= o || minutes < c;
}

export function mapsUrl(p: Pick<Place, 'name' | 'address'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name}, ${p.address}, Dilijan`)}`;
}

export interface Suggestion {
  key: string;
  name: string;
  protein: number;
  price?: number | null;
  where: string;
  place?: Place;
  /** До скольки открыто */
  until?: string;
}

/** Столько минут нужно, чтобы дойти и успеть взять. */
const TIME_TO_GET = { cafe: 30, store: 15 } as const;
const openLongEnough = (p: Place, minutes: number) =>
  isOpenAt(p, minutes) && isOpenAt(p, (minutes + TIME_TO_GET[p.kind]) % 1440);

/** Три варианта «что взять сейчас» из открытых мест и магазинов. */
export function suggest(inp: {
  places: Place[];
  products: Product[];
  minutes: number;
  dayIndex: number;
  budgetLeft?: number | null;
}): Suggestion[] {
  const fits = (price?: number | null) => inp.budgetLeft == null || price == null || price <= inp.budgetLeft;
  const rotate = <T,>(arr: T[], k: number) => (arr.length ? [...arr.slice(k % arr.length), ...arr.slice(0, k % arr.length)] : arr);

  const open = inp.places.filter((p) => openLongEnough(p, inp.minutes));
  const cafeOptions = open
    .filter((p) => p.kind === 'cafe')
    .map((p) => {
      const best = [...p.dishes].filter((d) => fits(d.price)).sort((a, b) => b.protein - a.protein)[0];
      return best ? { key: `${p.id}:${best.id}`, name: best.name, protein: best.protein, price: best.price, where: p.name, place: p, until: hm(p.open) === hm(p.close) ? undefined : p.close } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.protein - a.protein || a.where.localeCompare(b.where));

  const stores = open.filter((p) => p.kind === 'store');
  const storeWhere = stores.map((s) => s.name).join(', ');
  const productOptions: Suggestion[] = stores.length
    ? [...inp.products]
        .filter((p) => fits(p.price))
        .sort((a, b) => b.protein - a.protein)
        .slice(0, 6)
        .map((p) => ({ key: `prod:${p.id}`, name: p.name, protein: p.protein, price: p.price, where: `магазин: ${storeWhere}` }))
    : [];

  const cafes = rotate(cafeOptions.slice(0, 4), inp.dayIndex).concat(cafeOptions.slice(4));
  const prods = rotate(productOptions, inp.dayIndex);

  const out: Suggestion[] = [];
  out.push(...cafes.slice(0, 2));
  for (const p of prods) if (out.length < 3) out.push(p);
  for (const c of cafes.slice(2)) if (out.length < 3) out.push(c);
  return out.slice(0, 3);
}

/** «до 22:00» или «закрыто, с 11:00». */
export function openStatus(p: Pick<Place, 'open' | 'close'>, minutes: number): { open: boolean; text: string } {
  if (!validHM(p.open) || !validHM(p.close)) return { open: false, text: 'часы не указаны' };
  if (hm(p.open) === hm(p.close)) return { open: true, text: 'круглосуточно' };
  return isOpenAt(p, minutes) ? { open: true, text: `открыто до ${p.close}` } : { open: false, text: `закрыто, откроется в ${p.open}` };
}

/** Ночью, когда всё закрыто: что-то из продуктов, если есть дома. */
export function suggestNow(inp: Parameters<typeof suggest>[0]): Suggestion[] {
  const out = suggest(inp);
  if (out.length) return out;
  return [...inp.products]
    .sort((a, b) => b.protein - a.protein)
    .slice(0, 3)
    .map((p) => ({ key: `home:${p.id}`, name: p.name, protein: p.protein, price: p.price, where: 'если есть дома' }));
}
