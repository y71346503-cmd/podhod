// Экран «Прогресс»: неделя, тест силы до/после, замеры, история, обмен с Claude.
import { useEffect, useMemo, useState } from 'react';
import type { Table } from 'dexie';
import { db, type Settings } from '../db/db';
import { addDays, diffDays, formatDay, formatShort, type LocalNow } from '../logic/dates';
import { exArea, exName, HOME_CODES, isGym, type HomeCode, type SchemeId } from '../logic/exercises';
import { believed } from '../logic/future';
import { topMuscles, workLoad } from '../logic/muscles';
import { weekDone } from '../logic/own';
import { checkPlanCode, type PlanCheck } from '../logic/planCode';
import {
  deriveState,
  gymMode,
  holdTarget,
  isLightWeek,
  programWeek,
  retestDue,
  type EntryLog,
  type Feel,
  type StrengthTest,
  type Version,
  type WorkoutLog,
} from '../logic/program';
import { setsLine } from '../logic/summary';
import { overallFeel } from '../logic/parse';
import { buildReport, measurePair, VERSION_RU, type Measure } from '../logic/report';
import { BackupNag } from './Backup';
import { MonthCard } from './MonthCard';
import type { AppData } from './data';
import { profileOf } from './data';
import { OwnCard } from './Own';
import { DAY_OPTS } from './Today';
import { copyText, Icon, NumberInput, Seg, Sheet, useLock, useToast } from './kit';
import { CameraSet } from './CameraSet';
import { keepAwake, letSleep, unlockAudio, unlockVoice } from './device';
import { MuscleMap } from './MuscleMap';
import { TestFields, type CameraTest, type TestValues } from './Onboarding';
import { Body3D, BodySheet, bodyShape } from './Body';
import { SCAN_NOTE, ScanRows, ScanSheet } from './ScanSheet';
import { poseSupported } from '../camera/engine';

export const MEASURE_HINT = 'Меряй утром, в одном и том же месте. Внешне разница обычно видна через 2–3 месяца.';

const isHold = (e: EntryLog) => holdTarget(e.ex, e.step ?? 1) != null;

type SheetKind = null | 'plan' | 'scan' | 'body' | { test: StrengthTest | null } | { measure: Measure | null } | { edit: WorkoutLog };

export function Progress({ data, settings, now, onSettings }: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  const toast = useToast();
  const today = now.ymd;
  const profile = profileOf(settings);
  const state = useMemo(() => deriveState(profile, data.workouts, data.plans), [data.workouts, data.plans, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const wp = weekDone(settings.days, data.workouts, data.own, today);
  const week = programWeek(settings.startDate, today, settings.pauses);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [showAll, setShowAll] = useState(false);

  const tests = data.tests;
  const last = tests[tests.length - 1];
  // Два теста за один день — это ещё не «было → стало».
  const first = tests[0]?.date === last?.date ? last : tests[0];
  const testDue = retestDue(tests, today);
  const nextTest = last ? addDays(last.date, 28) : null;

  const measures = data.measures;
  const taped = measures.some((m) => m.chest != null || m.arm != null);
  const lastScan = measures.filter((m) => m.scan).at(-1);
  const scanDue = !lastScan || diffDays(lastScan.date, today) >= 28;
  const lastTape = measures.filter((m) => m.chest != null || m.arm != null).at(-1);
  const measureDue = !lastTape || diffDays(lastTape.date, today) >= 28;

  const week7 = data.workouts.filter((w) => w.date > addDays(today, -7) && w.date <= today).flatMap((w) => w.entries.filter((e) => e.sets.length));

  const own7 = data.own.filter((o) => o.date > addDays(today, -7) && o.date <= today);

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
      own: data.own,
      foods: data.foods,
      tests: data.tests,
      measures: believed(data.measures, settings),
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
          {isLightWeek(week) ? ', лёгкая' : ''}. Короткая, минимум и своё тоже считаются.
        </p>
      </div>

      <BackupNag data={data} settings={settings} today={today} />

      {week7.length + own7.length > 0 && Object.keys(workLoad(week7, own7)).length > 0 && (
        <div className="card">
          <h2>Мышцы за 7 дней</h2>
          <MuscleMap load={workLoad(week7, own7)} />
          <p className="small">Больше всего: {topMuscles(week7, 3, own7).toLowerCase()}. Чем ярче, тем больше подходов.</p>
        </div>
      )}

      <MonthCard workouts={data.workouts} walks={data.walks} own={data.own} today={today} />

      <OwnCard own={data.own} today={today} days={DAY_OPTS(today, settings.startDate)} />

      <div className="card">
        <div className="row between">
          <h2>Тест силы</h2>
          {last && <span className="small">{formatShort(last.date)}</span>}
        </div>
        {testDue ? (
          <>
            <p>Прошло 4 недели. Пора повторить тест, чтобы увидеть, что изменилось.</p>
            <button className="btn primary block" onClick={() => setSheet({ test: null })}>
              Пройти тест
            </button>
          </>
        ) : null}
        {first && last && <TestBars first={first} last={last} />}
        {first === last && <p className="small">После второго теста здесь будет «было → стало».</p>}
        {!testDue && (
          <div className="row between">
            <span className="small">{nextTest ? `Следующий тест: ${formatDay(nextTest)}` : 'Тестов пока нет'}</span>
            <button className="btn ghost" onClick={() => setSheet({ test: null })}>
              {nextTest ? 'Пройти раньше' : 'Пройти тест'}
            </button>
          </div>
        )}
        <Fix rows={tests} onPick={(t) => setSheet({ test: t })} />
      </div>

      <div className="card">
        <h2>Твоё тело</h2>
        {lastScan?.scan ? (
          <>
            <button className="body-open" onClick={() => setSheet('body')} aria-label="Открыть фигуру и прогноз">
              <Body3D still shape={bodyShape(lastScan.scan, settings)} label={`Твоя фигура, скан ${formatDay(lastScan.date)}`} />
            </button>
            <button className="btn block" onClick={() => setSheet('body')}>
              Что изменят тренировки
            </button>
            <ScanRows settings={settings} measures={measures} />
            <p className="small">{SCAN_NOTE}</p>
          </>
        ) : (
          <>
            <p className="small">
              {poseSupported() ? 'Камера снимет размеры секунд за десять и соберёт 3D-фигуру. ' : ''}На фигуре видно, что изменится через месяцы разных упражнений.
            </p>
            <button className="btn block outline" onClick={() => setSheet('body')}>
              Посмотреть на примере
            </button>
          </>
        )}
        {poseSupported() && (
          <button className={`btn block nowrap${scanDue ? '' : ' outline'}`} onClick={() => setSheet('scan')}>
            <Icon name="camera" size={22} /> {lastScan ? 'Сканировать заново' : 'Сканировать'}
          </button>
        )}
      </div>

      <div className="card">
        <h2>Замеры лентой</h2>
        <p className="small">По желанию, раз в 4 недели. {MEASURE_HINT}</p>
        {taped && (
          <div className="stack">
            {(['chest', 'arm'] as const).map((k) => {
              const p = measurePair(measures, k);
              if (!p) return null;
              return (
                <div className="row between" key={k}>
                  <span>{k === 'chest' ? 'Грудь' : 'Рука в напряжении'}</span>
                  <span className="num">
                    {p.was != null ? `${cm(p.was)} → ` : ''}
                    {cm(p.now)} см
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <button className={`btn block${measureDue ? '' : ' outline'}`} onClick={() => setSheet({ measure: null })}>
          Записать
        </button>
        <Fix rows={measures} onPick={(m) => setSheet({ measure: m })} />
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
              {w.entries.map((e, k) => (
                <div key={k} className="small num">{setsLine(e)}</div>
              ))}
              {!w.entries.length && <div className="small">Без упражнений</div>}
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

      {sheet && typeof sheet === 'object' && 'test' in sheet && (
        <TestSheet initial={sheet.test} today={today} hasBar={settings.hasBar} onClose={() => setSheet(null)} />
      )}
      {sheet && typeof sheet === 'object' && 'measure' in sheet && (
        <MeasureSheet settings={settings} initial={sheet.measure} today={today} all={measures} onClose={() => setSheet(null)} />
      )}
      {sheet === 'scan' && <ScanSheet settings={settings} measures={measures} today={today} onSaved={() => setSheet('body')} onClose={() => setSheet(null)} />}
      {sheet === 'body' && <BodySheet settings={settings} measures={measures} onScan={() => setSheet('scan')} onClose={() => setSheet(null)} />}
      {sheet === 'plan' && (
        <PlanSheet
          today={today}
          hasBar={settings.hasBar}
          current={Object.fromEntries(HOME_CODES.map((c) => [c, { step: state[c]?.step ?? 1, sets: state[c]?.sets ?? 2 }])) as Record<HomeCode, { step: number; sets: number }>}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet && typeof sheet === 'object' && 'edit' in sheet && <EditWorkoutSheet initial={sheet.edit} onClose={() => setSheet(null)} />}
    </div>
  );
}

const cm = (n: number) => String(n).replace('.', ',');

/** Исправить или удалить старую запись: последние шесть дат. */
function Fix<T extends { id?: number; date: string }>({ rows, onPick }: { rows: T[]; onPick: (r: T) => void }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  if (!open)
    return (
      <button className="btn quiet" onClick={() => setOpen(true)}>
        Исправить запись
      </button>
    );
  return (
    <div className="row wrap">
      <span className="small">Какую?</span>
      {rows.slice(-6).map((r) => (
        <button className="btn outline chip num" key={r.id} onClick={() => onPick(r)}>
          {formatShort(r.date)}
        </button>
      ))}
    </div>
  );
}

/** «Удалить» с возвратом: переспрашивать не нужно, запись можно вернуть. */
function useRemove<T extends { id?: number }>(table: Table<T, number>, onClose: () => void) {
  const toast = useToast();
  return async (row: T) => {
    if (row.id == null) return;
    await table.delete(row.id);
    toast({ text: 'Удалил', action: { label: 'Вернуть', run: () => void table.put(row) } });
    onClose();
  };
}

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

// ---------- Тест силы: новый или правка старого ----------
const CAM_TEST: Record<CameraTest, { id: SchemeId; name: string }> = {
  push: { id: 'pushFull', name: 'Отжимания' },
  squat: { id: 'squat', name: 'Приседания' },
  plank: { id: 'plank', name: 'Планка' },
};

function TestSheet({ initial, today, hasBar, onClose }: { initial: StrengthTest | null; today: string; hasBar: boolean; onClose: () => void }) {
  const toast = useToast();
  const lock = useLock();
  const remove = useRemove(db.tests, onClose);
  const [v, setV] = useState<TestValues>({
    push: initial?.push ?? null,
    squat: initial?.squat ?? null,
    plank: initial?.plank ?? null,
    pullups: initial?.pullups ?? null,
  });
  const bar = hasBar || initial?.pullups != null;
  const [cam, setCam] = useState<CameraTest | null>(null);
  useEffect(() => {
    if (!cam) return;
    return () => {
      letSleep();
    };
  }, [cam]);

  async function save() {
    if (v.push == null || v.squat == null || v.plank == null) return;
    const row = { push: v.push, squat: v.squat, plank: v.plank, pullups: bar ? v.pullups : null };
    // Второй тест за день заменяет первый: одна дата — одна запись.
    const old = initial ?? (await db.tests.where('date').equals(today).last());
    await db.tests.put({ date: today, ...old, ...row });
    toast({ text: initial ? 'Исправил' : 'Записал тест' });
    onClose();
  }

  if (cam)
    return (
      <Sheet full title="Тест с камерой" onClose={() => setCam(null)}>
        <CameraSet
          id={CAM_TEST[cam].id}
          name={CAM_TEST[cam].name}
          target={null}
          perSide={false}
          onCancel={() => setCam(null)}
          onDone={({ n }) => {
            setV((x) => ({ ...x, [cam]: n }));
            setCam(null);
          }}
        />
      </Sheet>
    );

  return (
    <Sheet title={initial ? `Тест силы, ${formatShort(initial.date)}` : 'Тест силы'} onClose={onClose}>
      <TestFields
        v={v}
        set={setV}
        hasBar={bar}
        onCamera={
          !initial && poseSupported()
            ? (t) => {
                unlockAudio();
                unlockVoice();
                void keepAwake();
                setCam(t);
              }
            : undefined
        }
      />
      <button className="btn primary block" disabled={v.push == null || v.squat == null || v.plank == null} onClick={() => void lock(save)}>
        Сохранить
      </button>
      {initial && (
        <button className="btn quiet" onClick={() => void lock(() => remove(initial))}>
          Удалить тест
        </button>
      )}
    </Sheet>
  );
}

// ---------- Замеры ----------
function MeasureSheet({ settings, initial, today, all, onClose }: { settings: Settings; initial: Measure | null; today: string; all: Measure[]; onClose: () => void }) {
  const toast = useToast();
  const lock = useLock();
  const remove = useRemove(db.measures, onClose);
  const last = { chest: measurePair(all, 'chest')?.now, arm: measurePair(all, 'arm')?.now };
  const [chest, setChest] = useState<number | null>(initial?.chest ?? null);
  const [arm, setArm] = useState<number | null>(initial?.arm ?? null);
  const badChest = chest != null && (chest < 40 || chest > 200);
  const badArm = arm != null && (arm < 10 || arm > 80);
  const ok = (chest != null || arm != null) && !badChest && !badArm;

  async function save() {
    // Замеры за день — одна запись: что не измерил сейчас, берём из утренней.
    const old = initial ? null : await db.measures.where('date').equals(today).last();
    await db.measures.put(initial ? { ...initial, chest, arm } : { ...old, date: today, chest: chest ?? old?.chest ?? null, arm: arm ?? old?.arm ?? null });
    toast({ text: initial ? 'Исправил' : 'Записал замеры' });
    onClose();
  }

  async function dropScan() {
    if (!initial) return;
    await db.measures.put({ ...initial, scan: null });
    toast({ text: 'Удалил скан', action: { label: 'Вернуть', run: () => void db.measures.put(initial) } });
    onClose();
  }

  return (
    <Sheet title={initial ? `Замеры, ${formatShort(initial.date)}` : 'Замеры'} onClose={onClose}>
      <div className="stack">
        <p className="note">{MEASURE_HINT}</p>
        <div className="field">
          <label htmlFor="m-chest">Грудь, см</label>
          <NumberInput id="m-chest" decimal max={999} value={chest} onChange={setChest} placeholder={!initial && last.chest != null ? `в прошлый раз ${cm(last.chest)}` : 'по желанию'} />
          {badChest && <span className="small" role="alert">Напиши от 40 до 200 см.</span>}
        </div>
        <div className="field">
          <label htmlFor="m-arm">Рука в напряжении, см</label>
          <NumberInput id="m-arm" decimal max={999} value={arm} onChange={setArm} placeholder={!initial && last.arm != null ? `в прошлый раз ${cm(last.arm)}` : 'по желанию'} />
          {badArm && <span className="small" role="alert">Напиши от 10 до 80 см.</span>}
        </div>
        <button className="btn primary block" disabled={!ok} onClick={() => void lock(save)}>
          Сохранить
        </button>
        {initial?.scan && (
          <div className="card">
            <p className="label">Скан камерой в этот день</p>
            <ScanRows settings={settings} measures={[initial]} />
            {initial.chest != null || initial.arm != null ? (
              <button className="btn quiet" onClick={() => void lock(dropScan)}>Удалить только скан</button>
            ) : null}
          </div>
        )}
        {initial && (
          <button className="btn quiet" onClick={() => void lock(() => remove(initial))}>
            {initial.scan && (initial.chest != null || initial.arm != null) ? 'Удалить всё за этот день' : 'Удалить замер'}
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ---------- План от Claude ----------
function PlanSheet(props: { today: string; hasBar: boolean; current: Record<HomeCode, { step: number; sets: number }>; onClose: () => void }) {
  const toast = useToast();
  const lock = useLock();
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
              <button className="btn primary grow" onClick={() => void lock(apply)}>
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
  const lock = useLock();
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
                    max={999}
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
            {isGym(e.ex) && (
              <div className="row">
                <span className="label grow">Вес, кг</span>
                <div style={{ width: 120 }}>
                  <NumberInput
                    decimal
                    max={500}
                    ariaLabel="Вес, кг"
                    placeholder="—"
                    value={e.sets.find((s) => s.kg != null)?.kg ?? null}
                    onChange={(v) => setEntry(i, { ...e, sets: e.sets.map((x) => ({ ...x, kg: v ?? undefined })) })}
                  />
                </div>
              </div>
            )}
            <Seg<Feel>
              value={overallFeel(e.sets) ?? null}
              label="Как было"
              onChange={(f) => setEntry(i, { ...e, sets: e.sets.map((x) => ({ ...x, feel: f })) })}
              options={[
                { value: 'easy', label: 'Легко' },
                { value: 'ok', label: 'Норм' },
                { value: 'hard', label: 'Тяжело' },
              ]}
            />
          </div>
        ))}
        <div className="field">
          <label htmlFor="w-note">Заметка</label>
          <input id="w-note" className="input" value={w.note ?? ''} onChange={(ev) => setW({ ...w, note: ev.target.value })} />
        </div>
        <button className="btn primary block" onClick={() => void lock(save)}>
          Сохранить
        </button>
        {confirmDel ? (
          <div className="row">
            <button className="btn grow" onClick={() => setConfirmDel(false)}>
              Оставить
            </button>
            <button className="btn grow outline" onClick={() => void lock(remove)}>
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
