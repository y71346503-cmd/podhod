// Экран «Прогресс»: неделя, тест силы до/после, замеры, история, обмен с Claude.
import { useMemo, useState } from 'react';
import { db, type Settings } from '../db/db';
import { addDays, diffDays, formatDay, formatShort, type LocalNow } from '../logic/dates';
import { exArea, exName, HOME_CODES, type HomeCode } from '../logic/exercises';
import { checkPlanCode, type PlanCheck } from '../logic/planCode';
import {
  deriveState,
  gymMode,
  holdTarget,
  isLightWeek,
  programWeek,
  retestDue,
  weekProgress,
  type EntryLog,
  type StrengthTest,
  type Version,
  type WorkoutLog,
} from '../logic/program';
import { buildReport, VERSION_RU, type Measure } from '../logic/report';
import { BackupNag } from './Backup';
import { MonthCard } from './MonthCard';
import type { AppData } from './data';
import { profileOf } from './data';
import { copyText, Icon, NumberInput, Seg, Sheet, useToast } from './kit';
import { TestFields, type TestValues } from './Onboarding';

export const MEASURE_HINT = 'Меряй утром, в одном и том же месте. Внешне разница обычно видна через 2–3 месяца.';

const isHold = (e: EntryLog) => holdTarget(e.ex, e.step ?? 1) != null;
const setsText = (e: EntryLog) =>
  e.sets.map((s) => `${s.reps}${isHold(e) ? ' с' : ''}${s.kg != null ? ` × ${String(s.kg).replace('.', ',')} кг` : ''}`).join(', ') || '—';

type SheetKind = null | 'test' | 'measure' | 'plan' | { edit: WorkoutLog };

export function Progress({ data, settings, now, onSettings }: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  const toast = useToast();
  const today = now.ymd;
  const profile = profileOf(settings);
  const state = useMemo(() => deriveState(profile, data.workouts, data.plans), [data.workouts, data.plans, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const wp = weekProgress(settings.days, data.workouts, today);
  const week = programWeek(settings.startDate, today, settings.pauses);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [showAll, setShowAll] = useState(false);

  const tests = data.tests;
  const first = tests[0];
  const last = tests[tests.length - 1];
  const testDue = retestDue(tests, today);
  const nextTest = last ? addDays(last.date, 28) : null;

  const measures = data.measures;
  const lastMeasure = measures[measures.length - 1];
  const firstMeasure = measures[0];
  const measureDue = !lastMeasure || diffDays(lastMeasure.date, today) >= 28;

  const history = [...data.workouts].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  const shown = showAll ? history : history.slice(0, 8);
  const plans = [...data.plans].sort((a, b) => b.ts - a.ts);

  async function report() {
    const text = buildReport({
      today,
      adult: settings.adult,
      weightKg: settings.weightKg,
      days: settings.days,
      week,
      gym: gymMode(profile, today),
      hasBar: settings.hasBar,
      state,
      workouts: data.workouts,
      pains: data.pains,
      walks: data.walks,
      foods: data.foods,
      tests: data.tests,
      measures: data.measures,
    });
    const ok = await copyText(text);
    toast({ text: ok ? 'Скопировал отчёт. Вставь его в чат с Claude.' : 'Не вышло скопировать. Попробуй ещё раз.' });
  }

  return (
    <div className="screen">
      <div className="topbar">
        <h1>Прогресс</h1>
        <button className="icon-btn" onClick={onSettings} aria-label="Настройки">
          <Icon name="gear" />
        </button>
      </div>

      <div className="card">
        <p className="sub">На этой неделе</p>
        <div className="week-big num">
          {wp.done} из {wp.planned}
        </div>
        <p className="small">
          Неделя программы {week}
          {isLightWeek(week) ? ', лёгкая' : ''}. Короткая и минимум тоже считаются.
        </p>
      </div>

      <BackupNag settings={settings} today={today} />

      <MonthCard workouts={data.workouts} walks={data.walks} today={today} />

      <div className="card">
        <div className="row between">
          <h2>Тест силы</h2>
          {last && <span className="small">{formatShort(last.date)}</span>}
        </div>
        {testDue ? (
          <>
            <p>Прошло 4 недели. Пора повторить тест, чтобы увидеть, что изменилось.</p>
            <button className="btn primary block" onClick={() => setSheet('test')}>
              Пройти тест
            </button>
          </>
        ) : null}
        {first && last && <TestBars first={first} last={last} />}
        {tests.length < 2 && <p className="small">После второго теста здесь будет «было → стало».</p>}
        {!testDue && nextTest && (
          <p className="small">
            Следующий тест: {formatDay(nextTest)}.{' '}
            <button className="btn ghost" style={{ padding: 0, minHeight: 0 }} onClick={() => setSheet('test')}>
              Пройти раньше
            </button>
          </p>
        )}
      </div>

      <div className="card">
        <h2>Замеры</h2>
        <p className="small">По желанию, раз в 4 недели. {MEASURE_HINT}</p>
        {lastMeasure && (
          <div className="stack">
            {(['chest', 'arm'] as const).map((k) => {
              const a = firstMeasure?.[k];
              const b = lastMeasure[k];
              if (b == null && a == null) return null;
              return (
                <div className="row between" key={k}>
                  <span>{k === 'chest' ? 'Грудь' : 'Рука'}</span>
                  <span className="num">
                    {a != null && firstMeasure !== lastMeasure ? `${cm(a)} → ` : ''}
                    {b != null ? cm(b) : '—'} см
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <button className={`btn block${measureDue ? '' : ' outline'}`} onClick={() => setSheet('measure')}>
          Записать замеры
        </button>
      </div>

      <div className="card">
        <h2>Claude</h2>
        <p className="small">Отчёт за 4 недели без имени. Вставь его в чат с Claude, а ответ с кодом вставь обратно сюда.</p>
        <button className="btn block" onClick={() => void report()}>
          Отчёт для Claude
        </button>
        <button className="btn block" onClick={() => setSheet('plan')}>
          Вставить план от Claude
        </button>
        {plans.length > 0 && (
          <div className="list">
            {plans.slice(0, 3).map((p) => (
              <div className="list-item" key={p.id}>
                <div className="grow">
                  <div className="small">{formatDay(p.date)}, план от Claude</div>
                  <div>{p.changes.map((c) => [exArea(c.ex), c.step ? `ступень ${c.step}` : '', c.sets ? `подходов ${c.sets}` : ''].filter(Boolean).join(', ')).join('; ')}</div>
                </div>
                <button
                  className="btn quiet"
                  onClick={() => {
                    if (p.id == null) return;
                    void db.plans.delete(p.id);
                    toast({ text: 'Отменил этот план', action: { label: 'Вернуть', run: () => void db.plans.add({ ...p, id: undefined }) } });
                  }}
                >
                  Отменить
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2>История</h2>
        {history.length === 0 && <p className="small">Пока пусто. Первая тренировка появится здесь.</p>}
        <div className="list">
          {shown.map((w) => (
            <button className="list-item plain" key={w.id} onClick={() => setSheet({ edit: w })}>
              <div className="row between" style={{ width: '100%' }}>
                <span className="title">{formatDay(w.date)}</span>
                <span className="badge">{VERSION_RU[w.version]}{w.gym ? ` · зал ${w.gym}` : ''}</span>
              </div>
              <div className="small num">{w.entries.map((e) => `${exName(e.ex, e.step)}: ${setsText(e)}`).join(' · ') || 'без упражнений'}</div>
              {w.note && <div className="small">Заметка: {w.note}</div>}
            </button>
          ))}
        </div>
        {history.length > shown.length && (
          <button className="btn ghost" onClick={() => setShowAll(true)}>
            Показать все ({history.length})
          </button>
        )}
      </div>

      {sheet === 'test' && <RetestSheet today={today} hasBar={settings.hasBar} onClose={() => setSheet(null)} />}
      {sheet === 'measure' && <MeasureSheet today={today} last={lastMeasure} onClose={() => setSheet(null)} />}
      {sheet === 'plan' && (
        <PlanSheet
          today={today}
          hasBar={settings.hasBar}
          current={Object.fromEntries(HOME_CODES.map((c) => [c, { step: state[c]?.step ?? 1, sets: state[c]?.sets ?? 2 }])) as Record<HomeCode, { step: number; sets: number }>}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet && typeof sheet === 'object' && <EditWorkoutSheet initial={sheet.edit} onClose={() => setSheet(null)} />}
    </div>
  );
}

const cm = (n: number) => String(n).replace('.', ',');

// ---------- До / после ----------
function TestBars({ first, last }: { first: StrengthTest; last: StrengthTest }) {
  const same = first === last;
  const rows: { label: string; a: number | null | undefined; b: number | null | undefined; unit: string }[] = [
    { label: 'Отжимания', a: first.push, b: last.push, unit: '' },
    { label: 'Приседания', a: first.squat, b: last.squat, unit: '' },
    { label: 'Планка', a: first.plank, b: last.plank, unit: ' с' },
    { label: 'Подтягивания', a: first.pullups, b: last.pullups, unit: '' },
  ];
  return (
    <div className="bars">
      {!same && (
        <div className="legend">
          <span>
            <i style={{ background: 'var(--line)' }} />
            было, {formatShort(first.date)}
          </span>
          <span>
            <i style={{ background: 'var(--text)' }} />
            стало, {formatShort(last.date)}
          </span>
        </div>
      )}
      {rows
        .filter((r) => r.b != null || r.a != null)
        .map((r) => {
          const a = r.a ?? 0;
          const b = r.b ?? 0;
          const max = Math.max(a, b, 1);
          return (
            <div className="bar-row" key={r.label}>
              <div className="bar-label">
                <span>{r.label}</span>
                <span className="num">
                  {same ? `${b}${r.unit}` : `${a} → ${b}${r.unit}`}
                </span>
              </div>
              {!same && (
                <div className="bar-track">
                  <div className="bar" style={{ width: `${(a / max) * 100}%` }} />
                  <div className="bar now" style={{ width: `${(b / max) * 100}%` }} />
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}

// ---------- Повторный тест ----------
function RetestSheet({ today, hasBar, onClose }: { today: string; hasBar: boolean; onClose: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<TestValues>({ push: null, squat: null, plank: null, pullups: null });
  const ok = v.push != null && v.squat != null && v.plank != null;
  return (
    <Sheet title="Тест силы" onClose={onClose}>
      <TestFields v={v} set={setV} hasBar={hasBar} />
      <button
        className="btn primary block"
        disabled={!ok}
        onClick={() => {
          if (!ok) return;
          void db.tests
            .add({ date: today, push: Math.round(v.push!), squat: Math.round(v.squat!), plank: Math.round(v.plank!), pullups: hasBar && v.pullups != null ? Math.round(v.pullups) : null })
            .then(() => {
              toast({ text: 'Записал тест' });
              onClose();
            });
        }}
      >
        Сохранить
      </button>
    </Sheet>
  );
}

// ---------- Замеры ----------
function MeasureSheet({ today, last, onClose }: { today: string; last?: Measure; onClose: () => void }) {
  const [chest, setChest] = useState<number | null>(null);
  const [arm, setArm] = useState<number | null>(null);
  const ok = (chest != null && chest > 30 && chest < 200) || (arm != null && arm > 10 && arm < 80);
  return (
    <Sheet title="Замеры" onClose={onClose}>
      <div className="stack">
        <p className="note">{MEASURE_HINT}</p>
        <div className="field">
          <label htmlFor="m-chest">Грудь, см</label>
          <NumberInput id="m-chest" decimal value={chest} onChange={setChest} placeholder={last?.chest != null ? `в прошлый раз ${cm(last.chest)}` : 'по желанию'} />
        </div>
        <div className="field">
          <label htmlFor="m-arm">Рука в напряжении, см</label>
          <NumberInput id="m-arm" decimal value={arm} onChange={setArm} placeholder={last?.arm != null ? `в прошлый раз ${cm(last.arm)}` : 'по желанию'} />
        </div>
        <button
          className="btn primary block"
          disabled={!ok}
          onClick={() => void db.measures.add({ date: today, chest: chest ?? null, arm: arm ?? null }).then(onClose)}
        >
          Сохранить
        </button>
      </div>
    </Sheet>
  );
}

// ---------- План от Claude ----------
function PlanSheet(props: { today: string; hasBar: boolean; current: Record<HomeCode, { step: number; sets: number }>; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [check, setCheck] = useState<PlanCheck | null>(null);

  async function apply() {
    if (!check?.ok) return;
    await db.plans.add({ date: props.today, ts: Date.now(), changes: check.changes, note: check.note || undefined });
    toast({ text: 'План применён' });
    props.onClose();
  }

  return (
    <Sheet title="План от Claude" onClose={props.onClose}>
      <div className="stack">
        <p className="small">Вставь ответ Claude целиком. Я найду в нём код и покажу, что поменяется.</p>
        <textarea
          className="input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setCheck(null);
          }}
          placeholder='{"v":1,"changes":[…]}'
          aria-label="Ответ Claude"
        />
        {!check?.ok && (
          <button className="btn block" disabled={!text.trim()} onClick={() => setCheck(checkPlanCode(text, props.current, props.hasBar))}>
            Проверить
          </button>
        )}
        {check && !check.ok && <p className="note">{check.error}</p>}
        {check?.ok && (
          <>
            <h3 className="section-title">Было → станет</h3>
            <div className="list">
              {check.diff.map((d) => (
                <div className="list-item" key={d.ex}>
                  <div className="grow">
                    <div className="title">{d.area}</div>
                    {d.stepFrom !== d.stepTo && (
                      <div className="small">
                        {exName(d.ex, d.stepFrom)} → {exName(d.ex, d.stepTo)}
                      </div>
                    )}
                  </div>
                  <div className="num right">
                    {d.stepFrom !== d.stepTo && <div>ступень {d.stepFrom} → {d.stepTo}</div>}
                    {d.setsFrom !== d.setsTo && <div>подходов {d.setsFrom} → {d.setsTo}</div>}
                  </div>
                </div>
              ))}
            </div>
            {check.note && <p className="note">{check.note}</p>}
            <div className="row">
              <button className="btn grow" onClick={() => setCheck(null)}>
                Отмена
              </button>
              <button className="btn primary grow" onClick={() => void apply()}>
                Применить
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

// ---------- Правка тренировки ----------
function EditWorkoutSheet({ initial, onClose }: { initial: WorkoutLog; onClose: () => void }) {
  const toast = useToast();
  const [w, setW] = useState<WorkoutLog>(() => structuredClone(initial));
  const [confirmDel, setConfirmDel] = useState(false);

  const setEntry = (i: number, e: EntryLog) => setW({ ...w, entries: w.entries.map((x, k) => (k === i ? e : x)) });

  async function save() {
    if (initial.id == null) return;
    const entries = w.entries
      .map((e) => ({ ...e, sets: e.sets.filter((s) => Number.isFinite(s.reps) && s.reps > 0) }))
      .filter((e) => e.sets.length > 0);
    await db.workouts.put({ ...w, entries, note: w.note?.trim() || undefined, id: initial.id });
    toast({ text: 'Сохранил' });
    onClose();
  }

  async function remove() {
    if (initial.id == null) return;
    await db.workouts.delete(initial.id);
    const { id: _id, ...rest } = initial;
    toast({ text: 'Удалил тренировку', action: { label: 'Вернуть', run: () => void db.workouts.add(rest) } });
    onClose();
  }

  return (
    <Sheet title={formatDay(initial.date)} onClose={onClose}>
      <div className="stack">
        <Seg<Version>
          value={w.version}
          label="Версия"
          onChange={(v) => setW({ ...w, version: v })}
          options={[
            { value: 'full', label: 'Полная' },
            { value: 'short', label: 'Короткая' },
            { value: 'min', label: 'Минимум' },
          ]}
        />
        {w.entries.map((e, i) => (
          <div className="dish" key={`${e.ex}-${i}`}>
            <div className="row between">
              <span className="title">{exName(e.ex, e.step)}</span>
              <button className="icon-btn" aria-label="Убрать упражнение" onClick={() => setW({ ...w, entries: w.entries.filter((_, k) => k !== i) })}>
                <Icon name="close" size={20} />
              </button>
            </div>
            <div className="row wrap">
              {e.sets.map((s, k) => (
                <div key={k} style={{ width: 72 }}>
                  <NumberInput
                    ariaLabel={`Подход ${k + 1}${isHold(e) ? ', секунды' : ', повторения'}`}
                    value={s.reps}
                    onChange={(v) => setEntry(i, { ...e, sets: e.sets.map((x, j) => (j === k ? { ...x, reps: v ?? 0 } : x)) })}
                  />
                </div>
              ))}
            </div>
            <div className="row">
              <button className="btn grow" onClick={() => setEntry(i, { ...e, sets: [...e.sets, { ...(e.sets[e.sets.length - 1] ?? { reps: 8 }) }] })}>
                + подход
              </button>
              <button className="btn grow quiet" disabled={e.sets.length <= 1} onClick={() => setEntry(i, { ...e, sets: e.sets.slice(0, -1) })}>
                − подход
              </button>
            </div>
          </div>
        ))}
        <div className="field">
          <label htmlFor="w-note">Заметка</label>
          <input id="w-note" className="input" value={w.note ?? ''} onChange={(ev) => setW({ ...w, note: ev.target.value })} />
        </div>
        <button className="btn primary block" onClick={() => void save()}>
          Сохранить
        </button>
        {confirmDel ? (
          <div className="row">
            <button className="btn grow" onClick={() => setConfirmDel(false)}>
              Оставить
            </button>
            <button className="btn grow outline" onClick={() => void remove()}>
              Удалить
            </button>
          </div>
        ) : (
          <button className="btn quiet" onClick={() => setConfirmDel(true)}>
            Удалить тренировку
          </button>
        )}
      </div>
    </Sheet>
  );
}
