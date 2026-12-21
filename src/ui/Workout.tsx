// Тренировка по шагам: одно упражнение на экране, «Сделал», повторы и ощущение, отдых 90 секунд.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db, setActive, type ActiveSession } from '../db/db';
import type { YMD } from '../logic/dates';
import { GYM, WARMUP, exArea, exName, isGym, isHome, stepDef, type ExId, type SchemeId } from '../logic/exercises';
import { REPS_MAX, REPS_MIN, REST_SEC, type DayPlan, type Feel, type WorkoutLog } from '../logic/program';
import { elapsedSec, extend, formatClock, remainingMs } from '../logic/timer';
import { beep, keepAwake, letSleep, unlockAudio, useNow } from './device';
import { Icon, NumberInput, Sheet, Stepper } from './kit';
import { Scheme } from './Scheme';

export const PAIN_TEXT = 'Острая боль, головокружение или боль в груди: остановись и скажи взрослому или врачу.';

/** Вызывается прямо из нажатия «Начать»: разблокирует звук и не даёт экрану гаснуть. */
export function startSession(plan: DayPlan, date: YMD) {
  unlockAudio();
  void keepAwake();
  const now = Date.now();
  const s: ActiveSession = {
    date,
    startedAt: now,
    version: plan.version,
    plan,
    idx: plan.warmup ? -1 : 0,
    setNo: 0,
    phase: plan.warmup ? 'warmup' : 'set',
    warmEnd: plan.warmup ? now + 5 * 60_000 : undefined,
    entries: [],
    skipped: [],
  };
  return setActive(s);
}

/** Сохранить сделанное и закрыть. Пустую тренировку не сохраняем. */
export async function finishSession(s: ActiveSession): Promise<boolean> {
  const entries = s.entries.filter((e) => e.sets.length);
  letSleep();
  if (entries.length) {
    const w: WorkoutLog = { date: s.date, ts: Date.now(), version: s.version, entries, source: 'app' };
    if (s.plan.gym) w.gym = s.plan.gym;
    await db.transaction('rw', db.workouts, db.meta, async () => {
      await db.workouts.add(w);
      await setActive(null);
    });
    return true;
  }
  await setActive(null);
  return false;
}

const FEELS: { v: Feel; label: string }[] = [
  { v: 'easy', label: 'Легко' },
  { v: 'ok', label: 'Нормально' },
  { v: 'hard', label: 'Тяжело' },
];

function schemeOf(ex: ExId, step: number): SchemeId {
  return isGym(ex) ? GYM[ex].scheme : stepDef(ex, step).scheme;
}
function cuesOf(ex: ExId, step: number): string[] {
  return isGym(ex) ? GYM[ex].cues : stepDef(ex, step).cues;
}

export function Workout({ session }: { session: ActiveSession }) {
  const [s, setS] = useState<ActiveSession>(session);
  const [confirmExit, setConfirmExit] = useState(false);
  const [painFor, setPainFor] = useState<ExId | null>(null);
  const now = useNow(250);
  const beeped = useRef<number | null>(null);

  useEffect(() => {
    void keepAwake();
  }, []);

  const save = (next: ActiveSession) => {
    setS(next);
    void setActive(next);
  };

  const items = s.plan.items;
  const item = s.idx >= 0 ? items[s.idx] : null;

  // Сигнал: конец отдыха, конец разминки, планка дотянута до цели.
  const restLeft = s.phase === 'rest' && s.restEnd ? remainingMs(s.restEnd, now) : null;
  const warmLeft = s.phase === 'warmup' && s.warmEnd ? remainingMs(s.warmEnd, now) : null;
  const held = s.phase === 'hold' && s.holdStart ? elapsedSec(s.holdStart, now) : 0;
  const holdReached = s.phase === 'hold' && !!item && held >= item.target;
  const signal = restLeft === 0 || holdReached;

  useEffect(() => {
    const key =
      restLeft === 0 ? s.restEnd : warmLeft === 0 ? s.warmEnd : holdReached ? s.holdStart : null;
    if (key != null && beeped.current !== key) {
      beeped.current = key;
      beep();
    }
  }, [restLeft, warmLeft, holdReached, s.restEnd, s.warmEnd, s.holdStart]);

  const goSet = (patch: Partial<ActiveSession> = {}) =>
    save({ ...s, phase: 'set', restEnd: undefined, holdStart: undefined, ...patch });

  async function end(next: ActiveSession) {
    await finishSession(next);
  }

  function nextExercise(base: ActiveSession, withRest: boolean) {
    const idx = base.idx + 1;
    if (idx >= items.length) return void end(base);
    save({
      ...base,
      idx,
      setNo: 0,
      phase: withRest ? 'rest' : 'set',
      restEnd: withRest ? Date.now() + REST_SEC * 1000 : undefined,
      holdStart: undefined,
    });
  }

  function logSet(feel: Feel) {
    if (!item) return;
    const reps = s.draftReps ?? item.target;
    const entries = s.entries.map((e) => ({ ...e, sets: [...e.sets] }));
    let e = entries.find((x) => x.ex === item.ex);
    if (!e) {
      e = { ex: item.ex, sets: [], planned: item.sets };
      if (isHome(item.ex)) e.step = item.step;
      entries.push(e);
    }
    e.sets.push({ reps, feel, ...(isGym(item.ex) && s.draftKg != null ? { kg: s.draftKg } : {}) });
    const base = { ...s, entries, draftReps: undefined };
    if (s.setNo + 1 < item.sets) {
      save({ ...base, setNo: s.setNo + 1, phase: 'rest', restEnd: Date.now() + REST_SEC * 1000 });
    } else {
      nextExercise(base, true);
    }
  }

  async function confirmPain(ex: ExId) {
    await db.pains.add({ date: s.date, ex });
    setPainFor(null);
    nextExercise({ ...s, skipped: [...s.skipped, ex] }, false);
  }

  const logged = s.entries.some((e) => e.sets.length);
  const dots = (
    <div className="progress-dots" aria-hidden="true">
      {items.map((it, i) => (
        <i key={it.ex} className={i < s.idx ? 'on' : i === s.idx ? 'cur' : ''} />
      ))}
    </div>
  );

  const header = (
    <div className="row between">
      <button className="icon-btn" onClick={() => setConfirmExit(true)} aria-label="Закончить тренировку">
        <Icon name="close" />
      </button>
      {dots}
      <span className="small num" style={{ minWidth: 44, textAlign: 'right' }}>
        {s.idx >= 0 ? `${Math.min(s.idx + 1, items.length)}/${items.length}` : ''}
      </span>
    </div>
  );

  let body: ReactNode = null;

  if (s.phase === 'warmup') {
    body = (
      <>
        <h1 className="ex-title">{WARMUP.name}</h1>
        <Scheme id="warmup" />
        <ul className="cues">
          {WARMUP.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="big-num num center">{formatClock(warmLeft ?? 0)}</p>
        <div className="bottom-actions">
          <button className="btn primary big block" onClick={() => goSet({ idx: 0, setNo: 0 })}>
            Разминка готова
          </button>
        </div>
      </>
    );
  } else if (s.phase === 'rest' && item) {
    const nextLabel =
      s.setNo === 0 ? `Дальше: ${exName(item.ex, item.step)}` : `Дальше: подход ${s.setNo + 1} из ${item.sets}`;
    body = (
      <>
        <p className="sub center" style={{ marginTop: 24 }}>{restLeft === 0 ? 'Отдых окончен' : 'Отдых'}</p>
        <p className="huge num">{formatClock(restLeft ?? 0)}</p>
        <p className="center" style={{ fontWeight: 600 }}>{nextLabel}</p>
        <div className="bottom-actions">
          {restLeft === 0 ? (
            <button className="btn primary big block" onClick={() => goSet()}>Поехали</button>
          ) : (
            <>
              <div className="row">
                <button className="btn grow" onClick={() => save({ ...s, restEnd: extend(s.restEnd ?? Date.now(), Date.now(), 30_000) })}>
                  +30 секунд
                </button>
                <button className="btn grow" onClick={() => goSet()}>Пропустить</button>
              </div>
            </>
          )}
        </div>
      </>
    );
  } else if (s.phase === 'hold' && item) {
    body = (
      <>
        <p className="sub center" style={{ marginTop: 16 }}>{exName(item.ex, item.step)}</p>
        <p className="huge num">{held}</p>
        <p className="center" style={{ fontWeight: 600, fontSize: 20 }}>
          {holdReached ? 'Есть! Можно опускаться' : `из ${item.target} секунд`}
        </p>
        <div className="bottom-actions">
          <button className="btn primary big block" onClick={() => save({ ...s, phase: 'log', draftReps: held, holdStart: undefined })}>
            Стоп
          </button>
        </div>
      </>
    );
  } else if (s.phase === 'log' && item) {
    const reps = s.draftReps ?? item.target;
    body = (
      <>
        <h1 className="ex-title">{item.hold ? 'Сколько продержался?' : 'Сколько получилось?'}</h1>
        <p className="sub">
          {exName(item.ex, item.step)} · подход {s.setNo + 1} из {item.sets}
        </p>
        <Stepper
          value={reps}
          onChange={(v) => save({ ...s, draftReps: v })}
          step={item.hold ? 5 : 1}
          max={item.hold ? 600 : 100}
          unit={item.hold ? 'секунд' : 'повторов'}
          label="Повторы"
        />
        {isGym(item.ex) && (
          <div className="field">
            <span className="label">Вес, кг</span>
            {s.draftKg != null ? (
              <Stepper compact value={s.draftKg} step={0.5} max={300} onChange={(v) => save({ ...s, draftKg: v })} label="Вес" />
            ) : (
              <NumberInput decimal value={null} onChange={(v) => v != null && save({ ...s, draftKg: v })} placeholder="сколько кг" ariaLabel="Вес, кг" />
            )}
          </div>
        )}
        <p className="label" style={{ marginTop: 8 }}>Как было?</p>
        <div className="stack">
          {FEELS.map((f) => (
            <button key={f.v} className="btn block" style={{ minHeight: 60, fontSize: 19 }} onClick={() => logSet(f.v)}>
              {f.label}
            </button>
          ))}
        </div>
      </>
    );
  } else if (item) {
    const isNewStep = item.changed === 'step' && isHome(item.ex);
    body = (
      <>
        <div className="row between">
          <span className="badge">{exArea(item.ex)}</span>
          <span className="small num">
            Подход {s.setNo + 1} из {item.sets}
          </span>
        </div>
        <h1 className="ex-title">{exName(item.ex, item.step)}</h1>
        <Scheme id={schemeOf(item.ex, item.step)} />
        <ul className="cues">
          {cuesOf(item.ex, item.step).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        {s.plan.firstGym && s.idx === 0 && s.setNo === 0 && (
          <p className="note"><strong>Первый раз в зале:</strong> попроси тренера показать технику.</p>
        )}
        {isNewStep && s.setNo === 0 && <p className="note">Новая ступень — начни с {REPS_MIN} повторов.</p>}
        {isGym(item.ex) && (
          <p className="note">
            {item.kg != null
              ? `Вес: ${String(item.kg).replace('.', ',')} кг.${item.kgMax ? ` Нет такого — возьми ближайший, но не больше ${String(item.kgMax).replace('.', ',')} кг.` : ''}`
              : `Подбери вес: чтобы сделать ${REPS_MIN + 2}–${REPS_MAX} повторов и осталось 2–3 в запасе.`}
          </p>
        )}
        <div className="row" style={{ alignItems: 'baseline', gap: 12 }}>
          <span className="big-num num">{item.target}</span>
          <span className="sub">
            {item.hold ? 'секунд' : 'повторов'}
            {isHome(item.ex) && stepDef(item.ex, item.step).perSide ? ' на каждую сторону' : ''}
            {!item.hold && <><br />можно {REPS_MIN}–{REPS_MAX}, в запасе 2–3</>}
          </span>
        </div>
        <div className="bottom-actions">
          {item.hold ? (
            <button className="btn primary big block" onClick={() => save({ ...s, phase: 'hold', holdStart: Date.now() })}>
              Старт
            </button>
          ) : (
            <button
              className="btn primary big block"
              onClick={() => {
                const lastKg = s.entries.find((e) => e.ex === item.ex)?.sets.at(-1)?.kg;
                save({ ...s, phase: 'log', draftReps: item.target, draftKg: lastKg ?? item.kg ?? null });
              }}
            >
              Сделал
            </button>
          )}
          <button className="btn quiet" onClick={() => setPainFor(item.ex)}>Болит</button>
        </div>
      </>
    );
  }

  return (
    <div className={`workout${signal ? ' signal' : ''}`}>
      <div className="workout-inner">
        {header}
        {body}
      </div>

      {confirmExit && (
        <Sheet title="Закончить тренировку?" onClose={() => setConfirmExit(false)}>
          <p>{logged ? 'Сделанное сохранится, день засчитается.' : 'Пока ничего не записано — тренировка не сохранится.'}</p>
          <button className="btn block" onClick={() => void end(s)}>
            {logged ? 'Закончить и сохранить' : 'Выйти'}
          </button>
          <button className="btn primary block" onClick={() => setConfirmExit(false)}>Продолжить</button>
        </Sheet>
      )}

      {painFor && (
        <Sheet title="Болит?" onClose={() => setPainFor(null)}>
          <p className="warn-text"><strong>{PAIN_TEXT}</strong></p>
          <p className="sub">
            Уберу «{exName(painFor, item?.step)}» сегодня и на 7 дней. Если боль не проходит — покажись врачу.
          </p>
          <button className="btn block" onClick={() => void confirmPain(painFor)}>Убрать на 7 дней</button>
          <button className="btn quiet block" onClick={() => setPainFor(null)}>Отмена</button>
        </Sheet>
      )}
    </div>
  );
}
