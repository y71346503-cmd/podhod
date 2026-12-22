// Экран «Поесть»: сколько белка осталось и что взять прямо сейчас.
import { useMemo, useState } from 'react';
import { db, updateSettings, type Settings } from '../db/db';
import { toMs, type LocalNow } from '../logic/dates';
import {
  mapsUrl,
  openStatus,
  suggestNow,
  validHM,
  type Dish,
  type Place,
  type Product,
  type Suggestion,
} from '../logic/places';
import {
  eatenOn,
  eveningHint,
  PHOTO_HINT,
  PHOTO_PROMPT,
  proteinHeadline,
  proteinRange,
  spentOn,
  type FoodEntry,
} from '../logic/protein';
import type { AppData } from './data';
import { copyText, Icon, NumberInput, Seg, Sheet, useToast } from './kit';

const price = (n?: number | null) => (n == null ? '' : `${n.toLocaleString('ru-RU')} драм`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function Eat({ data, settings, now, onSettings }: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  const toast = useToast();
  const [sheet, setSheet] = useState<null | 'own' | 'places'>(null);

  const range = proteinRange(settings.weightKg, settings.adult);
  const todayFoods = data.foods.filter((f) => f.date === now.ymd).sort((a, b) => a.ts - b.ts);
  const eaten = eatenOn(data.foods, now.ymd);
  const spent = spentOn(data.foods, now.ymd);
  const budget = settings.budget ?? null;
  const budgetLeft = budget ? Math.max(0, budget - spent) : null;
  const dayIndex = Math.floor(toMs(now.ymd) / 86_400_000);
  const options = useMemo(
    () => suggestNow({ places: data.places, products: data.products, minutes: now.minutes, dayIndex, budgetLeft }),
    [data.places, data.products, now.minutes, dayIndex, budgetLeft],
  );
  const hint = eveningHint(range, eaten, now.minutes);

  async function ate(o: { name: string; protein: number; price?: number | null }) {
    const id = await db.foods.add({ date: now.ymd, ts: Date.now(), name: o.name, protein: o.protein, price: o.price ?? null });
    toast({ text: `Записал: +${o.protein} г`, action: { label: 'Отменить', run: () => void db.foods.delete(id) } });
  }

  async function remove(f: FoodEntry) {
    if (f.id == null) return;
    await db.foods.delete(f.id);
    const { id: _id, ...rest } = f;
    toast({ text: 'Убрал', action: { label: 'Вернуть', run: () => void db.foods.add(rest) } });
  }

  async function photo() {
    const ok = await copyText(PHOTO_PROMPT);
    toast({ text: ok ? `Скопировал. ${PHOTO_HINT}.` : 'Не вышло скопировать. Попробуй ещё раз.' });
  }

  return (
    <div className="screen">
      <div className="topbar">
        <h1>Поесть</h1>
        <button className="icon-btn" onClick={onSettings} aria-label="Настройки">
          <Icon name="gear" />
        </button>
      </div>

      <div className="card">
        <div className="eat-head">{proteinHeadline(range, eaten)}</div>
        <p className="sub num">
          Белок: примерно {range[0]}–{range[1]} г в день. Сегодня: {eaten} г.
        </p>
        {budget ? (
          <p className="small num">
            На еду сегодня осталось {(budgetLeft ?? 0).toLocaleString('ru-RU')} из {price(budget)}.
          </p>
        ) : null}
        {hint && <p className="note">{hint}</p>}
      </div>

      <div className="card">
        <h2>Что взять сейчас</h2>
        {options.length ? (
          <div className="list">
            {options.map((o) => (
              <SuggestionRow key={o.key} o={o} onAte={() => void ate(o)} />
            ))}
          </div>
        ) : (
          <p className="small">Пока нечего предложить. Добавь места или продукты ниже.</p>
        )}
        <div className="row" style={{ alignItems: 'stretch' }}>
          <button className="btn grow" onClick={() => setSheet('own')}>
            <Icon name="plus" size={20} /> Своё
          </button>
          <button className="btn grow" onClick={() => void photo()}>
            Оценить по фото
          </button>
        </div>
        <p className="small">«Оценить по фото» копирует вопрос. {PHOTO_HINT}, а число добавь через «Своё».</p>
      </div>

      {todayFoods.length > 0 && (
        <div className="card">
          <h2>Сегодня съел</h2>
          <div className="list">
            {todayFoods.map((f) => (
              <div className="list-item" key={f.id}>
                <div className="grow">
                  <div>{f.name}</div>
                  <div className="small num">
                    ≈{f.protein} г{f.price ? ` · ${price(f.price)}` : ''}
                  </div>
                </div>
                <button className="icon-btn" aria-label={`Убрать ${f.name}`} onClick={() => void remove(f)}>
                  <Icon name="close" size={20} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2>Места и продукты</h2>
        <p className="small">Белок и часы примерные. В праздники часы могут отличаться.</p>
        <button className="btn block" onClick={() => setSheet('places')}>
          Места, блюда, продукты
        </button>
        <div className="field">
          <label htmlFor="eat-budget">Бюджет на еду в день, драмы</label>
          <NumberInput
            id="eat-budget"
            value={budget}
            placeholder="Необязательно"
            onChange={(v) => void updateSettings({ budget: v && v > 0 ? Math.round(v) : null })}
          />
        </div>
      </div>

      {sheet === 'own' && <OwnSheet onClose={() => setSheet(null)} onAdd={(o) => void ate(o)} />}
      {sheet === 'places' && <PlacesSheet data={data} minutes={now.minutes} onClose={() => setSheet(null)} />}
    </div>
  );
}

function SuggestionRow({ o, onAte }: { o: Suggestion; onAte: () => void }) {
  return (
    <div className="list-item">
      <div className="grow">
        <div className="title">{o.name}</div>
        <div className="small num">
          ≈{o.protein} г · {o.where}
          {o.until ? ` до ${o.until}` : ''}
          {o.price ? ` · ${price(o.price)}` : ''}
        </div>
      </div>
      {o.place && (
        <a className="icon-btn" href={mapsUrl(o.place)} target="_blank" rel="noopener noreferrer" aria-label={`${o.where} на карте`}>
          <Icon name="map" size={22} />
        </a>
      )}
      <button className="btn" onClick={onAte}>
        Съел
      </button>
    </div>
  );
}

// ---------- Своё блюдо ----------
function OwnSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (o: { name: string; protein: number; price: number | null }) => void }) {
  const [name, setName] = useState('');
  const [protein, setProtein] = useState<number | null>(null);
  const [cost, setCost] = useState<number | null>(null);
  const ok = protein != null && protein > 0 && protein <= 300;
  return (
    <Sheet title="Своё" onClose={onClose}>
      <div className="stack">
        <div className="field">
          <label htmlFor="own-g">Белок, граммов</label>
          <NumberInput id="own-g" big max={300} value={protein} onChange={setProtein} placeholder="0" />
        </div>
        <div className="field">
          <label htmlFor="own-n">Что это (можно не писать)</label>
          <input id="own-n" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Например, по фото" />
        </div>
        <div className="field">
          <label htmlFor="own-p">Цена, драмы (можно не писать)</label>
          <NumberInput id="own-p" value={cost} onChange={setCost} />
        </div>
        <button
          className="btn primary block"
          disabled={!ok}
          onClick={() => {
            if (!ok) return;
            onAdd({ name: name.trim() || 'Своё', protein: Math.round(protein), price: cost && cost > 0 ? Math.round(cost) : null });
            onClose();
          }}
        >
          Съел
        </button>
      </div>
    </Sheet>
  );
}

// ---------- Места и продукты ----------
type Editing = { kind: 'place'; p: Place; isNew: boolean } | { kind: 'product'; p: Product; isNew: boolean } | null;

function PlacesSheet({ data, minutes, onClose }: { data: AppData; minutes: number; onClose: () => void }) {
  const [edit, setEdit] = useState<Editing>(null);
  const places = [...data.places].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'cafe' ? -1 : 1));
  const products = [...data.products].sort((a, b) => b.protein - a.protein);

  if (edit?.kind === 'place')
    return <PlaceEditor initial={edit.p} isNew={edit.isNew} onDone={() => setEdit(null)} onClose={onClose} />;
  if (edit?.kind === 'product')
    return <ProductEditor initial={edit.p} isNew={edit.isNew} onDone={() => setEdit(null)} onClose={onClose} />;

  return (
    <Sheet title="Места и продукты" onClose={onClose}>
      <p className="small">Белок и часы примерные. В праздники часы могут отличаться. Нажми, чтобы поправить.</p>
      <div className="list">
        {places.map((p) => {
          const st = openStatus(p, minutes);
          return (
            <div className="list-item" key={p.id}>
              <button className="plain grow" onClick={() => setEdit({ kind: 'place', p, isNew: false })}>
                <div className="title">{p.name}</div>
                <div className="small">
                  {p.kind === 'store' ? 'магазин · ' : ''}
                  {p.address} · {st.text}
                </div>
                {p.dishes.length > 0 && (
                  <div className="small num">{p.dishes.map((d) => `${d.name} ≈${d.protein} г${d.price ? `, ${price(d.price)}` : ''}`).join('; ')}</div>
                )}
              </button>
              <a className="icon-btn" href={mapsUrl(p)} target="_blank" rel="noopener noreferrer" aria-label={`${p.name} на карте`}>
                <Icon name="map" size={22} />
              </a>
            </div>
          );
        })}
      </div>
      <button
        className="btn block"
        onClick={() =>
          setEdit({ kind: 'place', isNew: true, p: { id: `own-${uid()}`, name: '', address: '', open: '10:00', close: '22:00', kind: 'cafe', dishes: [] } })
        }
      >
        <Icon name="plus" size={20} /> Добавить место
      </button>

      <h3 className="section-title">Продукты из магазина</h3>
      <div className="list">
        {products.map((p) => (
          <div className="list-item" key={p.id}>
            <button className="plain grow" onClick={() => setEdit({ kind: 'product', p, isNew: false })}>
              <div className="title">{p.name}</div>
              <div className="small num">
                ≈{p.protein} г{p.price ? ` · ${price(p.price)}` : ''}
              </div>
            </button>
            <Icon name="edit" size={20} />
          </div>
        ))}
      </div>
      <button className="btn block" onClick={() => setEdit({ kind: 'product', isNew: true, p: { id: `own-${uid()}`, name: '', protein: 0 } })}>
        <Icon name="plus" size={20} /> Добавить продукт
      </button>
    </Sheet>
  );
}

/** «24:00» в поле времени показываем как «00:00»: смысл тот же, до полуночи. */
const toInput = (t: string) => (t === '24:00' ? '00:00' : t);

function PlaceEditor({ initial, isNew, onDone, onClose }: { initial: Place; isNew: boolean; onDone: () => void; onClose: () => void }) {
  const [p, setP] = useState<Place>(initial);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (patch: Partial<Place>) => setP((x) => ({ ...x, ...patch }));
  const setDish = (i: number, patch: Partial<Dish>) => set({ dishes: p.dishes.map((d, k) => (k === i ? { ...d, ...patch } : d)) });
  const timesOk = validHM(p.open) && validHM(p.close);
  const ok = p.name.trim() !== '' && timesOk;

  async function save() {
    if (!ok) return;
    const dishes = p.kind === 'cafe' ? p.dishes.filter((d) => d.name.trim()).map((d) => ({ ...d, name: d.name.trim(), protein: Math.round(d.protein || 0) })) : [];
    await db.places.put({ ...p, name: p.name.trim(), address: p.address.trim(), dishes });
    onDone();
  }

  return (
    <Sheet title={isNew ? 'Новое место' : p.name || 'Место'} onClose={onClose}>
      <div className="stack">
        <button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={onDone}>
          <Icon name="back" size={20} /> Назад
        </button>
        <div className="field">
          <label htmlFor="pl-n">Название</label>
          <input id="pl-n" className="input" value={p.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pl-a">Адрес</label>
          <input id="pl-a" className="input" value={p.address} onChange={(e) => set({ address: e.target.value })} />
        </div>
        <Seg
          value={p.kind}
          label="Тип"
          onChange={(v) => set({ kind: v })}
          options={[
            { value: 'cafe', label: 'Кафе' },
            { value: 'store', label: 'Магазин' },
          ]}
        />
        <div className="row">
          <div className="field grow">
            <label htmlFor="pl-o">Открывается</label>
            <input id="pl-o" className="input" type="time" value={toInput(p.open)} onChange={(e) => set({ open: e.target.value })} />
          </div>
          <div className="field grow">
            <label htmlFor="pl-c">Закрывается</label>
            <input id="pl-c" className="input" type="time" value={toInput(p.close)} onChange={(e) => set({ close: e.target.value })} />
          </div>
        </div>
        {!timesOk && <p className="small">Укажи часы работы.</p>}

        {p.kind === 'cafe' && (
          <>
            <h3 className="section-title">Блюда</h3>
            {p.dishes.map((d, i) => (
              <div className="dish" key={d.id}>
                <div className="row">
                  <input
                    className="input grow"
                    aria-label="Блюдо"
                    placeholder="Блюдо"
                    value={d.name}
                    onChange={(e) => setDish(i, { name: e.target.value })}
                  />
                  <button className="icon-btn" aria-label="Убрать блюдо" onClick={() => set({ dishes: p.dishes.filter((_, k) => k !== i) })}>
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <div className="row">
                  <div className="field grow">
                    <label htmlFor={`d-p-${d.id}`}>Белок, г</label>
                    <NumberInput id={`d-p-${d.id}`} value={d.protein} onChange={(v) => setDish(i, { protein: v ?? 0 })} />
                  </div>
                  <div className="field grow">
                    <label htmlFor={`d-c-${d.id}`}>Цена, драмы</label>
                    <NumberInput id={`d-c-${d.id}`} value={d.price ?? null} placeholder="—" onChange={(v) => setDish(i, { price: v && v > 0 ? Math.round(v) : null })} />
                  </div>
                </div>
              </div>
            ))}
            <button className="btn block" onClick={() => set({ dishes: [...p.dishes, { id: `${p.id}-${uid()}`, name: '', protein: 0 }] })}>
              <Icon name="plus" size={20} /> Блюдо
            </button>
          </>
        )}

        <button className="btn primary block" disabled={!ok} onClick={() => void save()}>
          Сохранить
        </button>
        {!isNew &&
          (confirmDel ? (
            <div className="row">
              <button className="btn grow" onClick={() => setConfirmDel(false)}>
                Оставить
              </button>
              <button
                className="btn grow outline"
                onClick={() => {
                  void db.places.delete(p.id).then(onDone);
                }}
              >
                Удалить
              </button>
            </div>
          ) : (
            <button className="btn quiet" onClick={() => setConfirmDel(true)}>
              Удалить место
            </button>
          ))}
      </div>
    </Sheet>
  );
}

function ProductEditor({ initial, isNew, onDone, onClose }: { initial: Product; isNew: boolean; onDone: () => void; onClose: () => void }) {
  const [p, setP] = useState<Product>(initial);
  const [confirmDel, setConfirmDel] = useState(false);
  const ok = p.name.trim() !== '' && p.protein > 0;
  return (
    <Sheet title={isNew ? 'Новый продукт' : p.name || 'Продукт'} onClose={onClose}>
      <div className="stack">
        <button className="btn quiet" style={{ alignSelf: 'flex-start' }} onClick={onDone}>
          <Icon name="back" size={20} /> Назад
        </button>
        <div className="field">
          <label htmlFor="pr-n">Название и порция</label>
          <input id="pr-n" className="input" value={p.name} placeholder="Например, йогурт 150 г" onChange={(e) => setP({ ...p, name: e.target.value })} />
        </div>
        <div className="row">
          <div className="field grow">
            <label htmlFor="pr-p">Белок, г</label>
            <NumberInput id="pr-p" value={p.protein || null} onChange={(v) => setP({ ...p, protein: v ?? 0 })} />
          </div>
          <div className="field grow">
            <label htmlFor="pr-c">Цена, драмы</label>
            <NumberInput id="pr-c" value={p.price ?? null} placeholder="—" onChange={(v) => setP({ ...p, price: v && v > 0 ? Math.round(v) : null })} />
          </div>
        </div>
        <button
          className="btn primary block"
          disabled={!ok}
          onClick={() => void db.products.put({ ...p, name: p.name.trim(), protein: Math.round(p.protein) }).then(onDone)}
        >
          Сохранить
        </button>
        {!isNew &&
          (confirmDel ? (
            <div className="row">
              <button className="btn grow" onClick={() => setConfirmDel(false)}>
                Оставить
              </button>
              <button className="btn grow outline" onClick={() => void db.products.delete(p.id).then(onDone)}>
                Удалить
              </button>
            </div>
          ) : (
            <button className="btn quiet" onClick={() => setConfirmDel(true)}>
              Удалить продукт
            </button>
          ))}
      </div>
    </Sheet>
  );
}
