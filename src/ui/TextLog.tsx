// Запись текстом: диктуешь через микрофон клавиатуры, приложение разбирает правилами.
import { useState } from 'react';
import { db } from '../db/db';
import type { YMD } from '../logic/dates';
import { GYM, HOME, HOME_CODES, isGym, isHome, type ExId, type HomeCode } from '../logic/exercises';
import { overallFeel, parseWorkoutText, type ParsedEntry } from '../logic/parse';
import type { Feel, Version } from '../logic/program';
import { Icon, NumberInput, Seg, Sheet, useLock, useToast } from './kit';

const EX_OPTIONS: { value: ExId; label: string }[] = [
  ...HOME_CODES.map((c) => ({ value: c as ExId, label: HOME[c].area })),
  ...Object.values(GYM).map((g) => ({ value: g.id as ExId, label: `Зал: ${g.name}` })),
];

const FEEL_OPTS: { value: Feel; label: string }[] = [
  { value: 'easy', label: 'Легко' },
  { value: 'ok', label: 'Норм' },
  { value: 'hard', label: 'Тяжело' },
];

function guessVersion(entries: ParsedEntry[]): Version {
  const n = entries.length;
  return n >= 4 ? 'full' : n === 3 ? 'short' : 'min';
}

export function TextLog({ today, days, stepsOn, onClose }: {
  today: YMD;
  days: { value: YMD; label: string }[];
  /** Ступени на тот день, за который запись */
  stepsOn: (date: YMD) => Record<HomeCode, number>;
  onClose: () => void;
}) {
  const toast = useToast();
  const lock = useLock();
  const [date, setDate] = useState(today);
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<ParsedEntry[] | null>(null);
  const [note, setNote] = useState('');
  const [version, setVersion] = useState<Version>('full');

  function parse() {
    const r = parseWorkoutText(text);
    setEntries(r.entries);
    setNote(r.notes.join('; '));
    setVersion(guessVersion(r.entries));
  }

  const upd = (i: number, e: ParsedEntry) => setEntries((cur) => cur?.map((x, j) => (j === i ? e : x)) ?? null);

  // Пустые подходы не записываем; вес — только у упражнений зала.
  const ready = (entries ?? [])
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.reps > 0).map(({ kg, ...s }) => (isGym(e.ex) && kg ? { ...s, kg } : s)) }))
    .filter((e) => e.sets.length);

  async function save() {
    if (!ready.length) return;
    const steps = stepsOn(date);
    await db.workouts.add({
      date,
      ts: date === today ? Date.now() : Date.parse(`${date}T12:00:00+04:00`),
      version,
      source: 'text',
      note: note.trim() || undefined,
      entries: ready.map((e) => ({ ex: e.ex, sets: e.sets, ...(isHome(e.ex) ? { step: steps[e.ex] } : {}) })),
    });
    toast({ text: date === today ? 'Записал. День засчитан.' : 'Записал. Тот день засчитан.' });
    onClose();
  }

  return (
    <Sheet title="Записать текстом" onClose={onClose}>
      {days.length > 1 && <Seg value={date} label="Когда" onChange={setDate} options={days} />}
      <p className="small">Нажми микрофон на клавиатуре и надиктуй. Можно и напечатать.</p>
      <textarea
        className="input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Например: отжимания 12 10, присед 15 15, планка 40"
        aria-label="Что сделал"
      />
      <button className="btn primary block" disabled={!text.trim()} onClick={parse}>
        Разобрать
      </button>

      {entries && (
        <div className="stack">
          <h3 className="h3-big">{entries.length ? 'Вот что я понял. Поправь, если надо:' : 'Не нашёл упражнений. Попробуй иначе.'}</h3>
          {entries.map((e, i) => (
            <div className="card" key={i}>
              <div className="row">
                <select
                  className="input grow"
                  value={e.ex}
                  aria-label="Упражнение"
                  onChange={(ev) => upd(i, { ...e, ex: ev.target.value as ExId })}
                >
                  {EX_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <button className="icon-btn" aria-label="Убрать упражнение" onClick={() => setEntries(entries.filter((_, j) => j !== i))}>
                  <Icon name="close" />
                </button>
              </div>
              <div className="row wrap">
                {e.sets.map((s, k) => (
                  <div key={k} style={{ width: 86 }}>
                    <NumberInput
                      max={999}
                      value={s.reps}
                      ariaLabel={`Подход ${k + 1}`}
                      onChange={(v) => upd(i, { ...e, sets: e.sets.map((x, m) => (m === k ? { ...x, reps: v ?? 0 } : x)) })}
                    />
                  </div>
                ))}
                <button className="btn" style={{ minHeight: 52 }} onClick={() => upd(i, { ...e, sets: [...e.sets, { ...(e.sets.at(-1) ?? { reps: 10 }) }] })}>
                  + подход
                </button>
                {e.sets.length > 1 && (
                  <button className="btn quiet" onClick={() => upd(i, { ...e, sets: e.sets.slice(0, -1) })}>− подход</button>
                )}
              </div>
              {isGym(e.ex) && (
                <div className="row">
                  <span className="label grow">Вес, кг</span>
                  <div style={{ width: 120 }}>
                    <NumberInput
                      decimal
                      max={500}
                      value={e.sets.find((s) => s.kg != null)?.kg ?? null}
                      ariaLabel="Вес, кг"
                      placeholder="—"
                      onChange={(v) => upd(i, { ...e, sets: e.sets.map((x) => ({ ...x, kg: v ?? undefined })) })}
                    />
                  </div>
                </div>
              )}
              <Seg
                value={overallFeel(e.sets) ?? null}
                label="Ощущение"
                options={FEEL_OPTS}
                onChange={(f) => upd(i, { ...e, sets: e.sets.map((x) => ({ ...x, feel: f })) })}
              />
            </div>
          ))}
          <div className="field">
            <label htmlFor="tl-note">Заметка {note ? '(это я не понял — сохраню как есть)' : ''}</label>
            <textarea id="tl-note" className="input" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {!!entries.length && (
            <>
              <span className="label">Какая это была тренировка?</span>
              <Seg
                value={version}
                onChange={setVersion}
                label="Версия"
                options={[
                  { value: 'full', label: 'Полная' },
                  { value: 'short', label: 'Короткая' },
                  { value: 'min', label: 'Минимум' },
                ]}
              />
              <button className="btn primary block" disabled={!ready.length} onClick={() => void lock(save)}>Сохранить</button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
