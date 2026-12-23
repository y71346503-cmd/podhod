// «Сделал сам»: отжимания 100, бег 20 минут — всё, что было без плана.
import { useEffect, useState } from 'react';
import { poseSupported } from '../camera/engine';
import { db } from '../db/db';
import { addDays, formatDay, type YMD } from '../logic/dates';
import { addOwn, amount, OWN, ownLine, ownName, ownOrder, ownStats, ownText, ownTotal, ownUnit, QUICK, sameOwn, UNIT_MAX, UNIT_RU, type OwnId, type OwnLog, type OwnUnit } from '../logic/own';
import type { SchemeId } from '../logic/exercises';
import { plural } from '../logic/summary';
import { CameraSet } from './CameraSet';
import { keepAwake, letSleep, unlockAudio, unlockVoice } from './device';
import { Icon, NumberInput, Seg, Sheet, useLock, useToast } from './kit';

const DAYS: [string, string, string] = ['день', 'дня', 'дней'];
/** Что камера умеет считать. Турник, брусья и скакалку — нет. */
const CAM: Partial<Record<OwnId, SchemeId>> = { push: 'pushFull', squat: 'squat', lunge: 'lungeBack', plank: 'plank' };
const UNITS = (['reps', 'sec', 'min'] as OwnUnit[]).map((value) => ({ value, label: UNIT_RU[value] }));

export function OwnSheet({ today, days, own, initial, onClose }: {
  today: YMD;
  days: { value: YMD; label: string }[];
  own: OwnLog[];
  /** Правка старой записи */
  initial?: OwnLog;
  onClose: () => void;
}) {
  const toast = useToast();
  const lock = useLock();
  const [date, setDate] = useState(initial?.date ?? today);
  const [ex, setEx] = useState<OwnId | null>(initial?.ex ?? null);
  const [name, setName] = useState(initial?.name ?? '');
  const [other, setOther] = useState<OwnUnit>(initial?.unit ?? 'reps');
  const [n, setN] = useState<number | null>(initial ? ownTotal(initial) : null);
  const [order] = useState(() => ownOrder(own));
  const [cam, setCam] = useState(false);
  /** Что насчитала камера за последний подход */
  const [counted, setCounted] = useState<number | null>(null);
  useEffect(() => {
    if (cam) return () => letSleep();
  }, [cam]);

  const pick = ex && { ex, ...(ex === 'other' ? { name: name.trim(), unit: other } : {}) };
  const unit = pick ? ownUnit(pick) : 'reps';
  const max = UNIT_MAX[unit];
  const old = pick && !initial ? own.find((o) => o.date === date && sameOwn(o, pick)) : undefined;
  const ok = pick && n != null && n > 0 && n <= max && (ex !== 'other' || !!name.trim());

  function choose(id: OwnId) {
    // Сто повторов — это не сто минут: при смене единицы число начинаем заново.
    if (!initial && (ex == null || ownUnit({ ex: id, unit: other }) !== unit)) setN(null);
    if (id !== ex) setCounted(null);
    setEx(id);
  }

  async function save() {
    if (!ok) return;
    if (initial) {
      await db.own.put({ ...initial, ...pick, sets: n === ownTotal(initial) ? initial.sets : [n] });
      toast({ text: 'Исправил' });
      return onClose();
    }
    const row = addOwn(own, { date, ts: Date.now(), ...pick, n });
    const id = await db.own.put(row);
    toast({
      text: `Записал. ${ownLine(row)}`,
      action: { label: 'Отменить', run: () => void (old ? db.own.put(old) : db.own.delete(id)) },
    });
    onClose();
  }

  async function remove() {
    if (initial?.id == null) return;
    await db.own.delete(initial.id);
    toast({ text: 'Удалил', action: { label: 'Вернуть', run: () => void db.own.put(initial) } });
    onClose();
  }

  // За вчера камера уже ничего не посчитает.
  const scheme = ex && !initial && date === today && poseSupported() ? CAM[ex] : undefined;
  if (cam && ex && scheme)
    return (
      <Sheet full title="Подход с камерой" onClose={() => setCam(false)}>
        <CameraSet
          id={scheme}
          name={OWN[ex].name}
          target={null}
          perSide={false}
          onCancel={() => setCam(false)}
          onDone={({ n: got }) => {
            // Подходы складываются: отдохнул, снова включил камеру — и число растёт.
            setN((v) => Math.min(max, (v ?? 0) + got));
            setCounted(got);
            setCam(false);
          }}
        />
      </Sheet>
    );

  return (
    <Sheet title={initial ? formatDay(initial.date) : 'Что сделал сам'} onClose={onClose}>
      {!initial && days.length > 1 && <Seg value={date} label="Когда" onChange={setDate} options={days} />}
      <div className="row wrap own-pick" role="group" aria-label="Что сделал">
        {order.map((id) => (
          <button key={id} type="button" className="btn outline chip" aria-pressed={ex === id} onClick={() => choose(id)}>
            {OWN[id].name}
          </button>
        ))}
      </div>
      {ex === 'other' && (
        <>
          <div className="field">
            <label htmlFor="own-name">Название</label>
            <input id="own-name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: гантели" />
          </div>
          <Seg value={other} label="В чём считать" onChange={setOther} options={UNITS} />
        </>
      )}
      {ex && (
        <>
          <div className="field">
            <label htmlFor="own-n">{unit === 'reps' ? 'Сколько всего раз' : unit === 'sec' ? 'Сколько секунд' : 'Сколько минут'}</label>
            <NumberInput id="own-n" big max={max} value={n} onChange={setN} placeholder="0" />
          </div>
          {counted != null && <p className="note">Камера насчитала {amount(counted, unit)}. Если ошиблась, поправь.</p>}
          <div className="row own-quick">
            {QUICK[unit].map((q) => (
              <button key={q} type="button" className="btn grow" onClick={() => setN((v) => Math.min(max, (v ?? 0) + q))}>
                +{q}
              </button>
            ))}
          </div>
          {scheme && (
            <button
              type="button"
              className="btn block nowrap"
              onClick={() => {
                unlockAudio();
                unlockVoice();
                void keepAwake();
                setCam(true);
              }}
            >
              <Icon name="camera" size={22} /> {counted == null ? 'Считать камерой' : 'Ещё подход с камерой'}
            </button>
          )}
          {old && <p className="small">За этот день уже есть {ownText(old)}. Станет {amount(ownTotal(old) + (n ?? 0), unit)}.</p>}
        </>
      )}
      <button className="btn primary big block" disabled={!ok} onClick={() => void lock(save)}>
        {initial ? 'Сохранить' : 'Записать'}
      </button>
      {initial ? (
        <button className="btn quiet" onClick={() => void lock(remove)}>Удалить</button>
      ) : (
        <p className="small">Идёт в календарь, в неделю и на карту мышц. Если сделал много, тренировка сегодня и завтра побережёт эти мышцы.</p>
      )}
    </Sheet>
  );
}

/** Строки за день: нажал — исправил. */
export function OwnRows({ rows, onPick }: { rows: OwnLog[]; onPick: (o: OwnLog) => void }) {
  return (
    <div className="list">
      {rows.map((o) => (
        <button className="list-item plain own-row" key={o.id} onClick={() => onPick(o)}>
          <span className="grow">{ownName(o)}</span>
          <span className="num">{ownText(o)}</span>
          <Icon name="edit" size={18} />
        </button>
      ))}
    </div>
  );
}

/** «Прогресс»: сколько сделано сверх плана за 30 дней. */
export function OwnCard({ own, today, days }: { own: OwnLog[]; today: YMD; days: { value: YMD; label: string }[] }) {
  const [sheet, setSheet] = useState<OwnLog | 'new' | null>(null);
  const [all, setAll] = useState(false);
  const month = own.filter((o) => o.date > addDays(today, -30) && o.date <= today);
  const stats = ownStats(month);
  const dates = [...new Set(own.map((o) => o.date))].sort().reverse();
  const shown = all ? dates : dates.slice(0, 3);
  return (
    <div className="card">
      <h2>Сделал сам</h2>
      {own.length === 0 && <p className="small">Всё, что делаешь без плана: отжимания, пробежка, турник во дворе.</p>}
      {stats.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <p className="label">За 30 дней</p>
          {stats.slice(0, 5).map((s) => (
            <div className="row between" key={ownLine(s.key)}>
              <span>{ownName(s.key)}</span>
              <span className="num right">
                {amount(s.total, ownUnit(s.key))}
                <span className="small"> за {s.days} {plural(s.days, DAYS)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {shown.map((d) => (
        <div key={d} className="stack" style={{ gap: 0 }}>
          <p className="label">{formatDay(d)}</p>
          <OwnRows rows={own.filter((o) => o.date === d)} onPick={setSheet} />
        </div>
      ))}
      {dates.length > shown.length && (
        <button className="btn ghost" onClick={() => setAll(true)}>Показать все дни ({dates.length})</button>
      )}
      <button className="btn block" onClick={() => setSheet('new')}>Записать своё</button>
      {sheet && <OwnSheet today={today} days={days} own={own} initial={sheet === 'new' ? undefined : sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}
