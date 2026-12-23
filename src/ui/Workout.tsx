// Тренировка по шагам: разминка по движениям, одно упражнение на экране, отдых с кругом,
// голос тренера, итоги и заминка.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db, setActive, updateSettings, type ActiveSession } from '../db/db';
import type { YMD } from '../logic/dates';
import { exArea, exName, exScheme, GYM, isGym, isHome, stepDef, type ExId } from '../logic/exercises';
import { activeMinutes, touch } from '../logic/session';
import { realSets, REPS_MAX, REPS_MIN, REST_SEC, type DayPlan, type Feel, type WorkoutLog } from '../logic/program';
import { lastTime, plural, REPS, SECS, SECS_ACC, SETS, sayTarget, summarize } from '../logic/summary';
import { topMuscles, workLoad } from '../logic/muscles';
import { cameraKnows } from '../logic/pose/counter';
import { COOL_MOVES, movesMinutes, WARM_MOVES } from '../logic/technique';
import { elapsedSec, extend, formatClock, remainingMs } from '../logic/timer';
import { Athlete } from './Athlete';
import { CameraSet } from './CameraSet';
import { beep, keepAwake, letSleep, setVoice, speak, unlockAudio, unlockVoice, useNow, wakeSound } from './device';
import { ExerciseSheet } from './ExerciseSheet';
import { MuscleMap } from './MuscleMap';
import { Icon, Sheet, Stepper, useLock, WeightInput } from './kit';

export const PAIN_TEXT = 'Острая боль, головокружение или боль в груди: остановись и скажи взрослому или врачу.';
const EXERCISES: [string, string, string] = ['упражнение', 'упражнения', 'упражнений'];
const COUNTDOWN_MS = 3000;
/** Сколько даём, чтобы перевернуться на другой бок */
const TURN_MS = 8000;
/** Нажатия сразу после смены экрана — случайные: палец ещё на старой кнопке */
const TAP_GUARD_MS = 350;
const screenOf = (s: ActiveSession) => [s.phase, s.idx, s.setNo, s.moveIdx, s.side].join();

/** Вызывается прямо из нажатия «Начать»: разблокирует звук и голос и не даёт экрану гаснуть. */
export function startSession(plan: DayPlan, date: YMD) {
  unlockAudio();
  unlockVoice();
  void keepAwake();
  const now = Date.now();
  const first = WARM_MOVES[0];
  const s: ActiveSession = {
    date,
    startedAt: now,
    touchedAt: now,
    activeMs: 0,
    version: plan.version,
    plan,
    idx: plan.warmup ? -1 : 0,
    setNo: 0,
    phase: plan.warmup ? 'warmup' : 'set',
    moveIdx: plan.warmup ? 0 : undefined,
    warmEnd: plan.warmup && first.sec ? now + first.sec * 1000 : undefined,
    entries: [],
    skipped: [],
  };
  return setActive(s);
}

function workoutLog(s: ActiveSession, endedAt: number): WorkoutLog | null {
  const entries = s.entries.filter((e) => e.sets.length);
  if (!entries.some((e) => realSets(e) > 0)) return null; // одни нули — это ещё не тренировка
  const w: WorkoutLog = {
    date: s.date,
    ts: endedAt,
    version: s.version,
    entries,
    source: 'app',
    min: activeMinutes(touch(s, endedAt)),
  };
  if (s.plan.gym) w.gym = s.plan.gym;
  return w;
}

/** Сохранить сделанное (если ещё не сохранено) и закрыть. Пустую тренировку не сохраняем. */
export async function finishSession(s: ActiveSession): Promise<boolean> {
  letSleep();
  if (s.endedAt) {
    await setActive(null);
    return true;
  }
  // Забытую тренировку записываем временем последнего действия, а не временем закрытия.
  const w = workoutLog(s, s.touchedAt ?? Date.now());
  if (w) {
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

function cuesOf(ex: ExId, step: number): string[] {
  return isGym(ex) ? GYM[ex].cues : stepDef(ex, step).cues;
}

function Ring({ frac, size, children }: { frac: number; size?: number; children: ReactNode }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, frac));
  return (
    <div className={`ring${size ? '' : ' far'}`} style={size ? { width: size, height: size } : undefined}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ring-bg" cx={50} cy={50} r={r} />
        <circle className="ring-fg" cx={50} cy={50} r={r} strokeDasharray={c} strokeDashoffset={c * (1 - f)} transform="rotate(-90 50 50)" />
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}

export function Workout({ session }: { session: ActiveSession }) {
  const [s, setS] = useState<ActiveSession>(session);
  const [confirmExit, setConfirmExit] = useState(false);
  const [painFor, setPainFor] = useState<ExId | null>(null);
  const [info, setInfo] = useState<{ ex: ExId; step: number } | null>(null);
  /** Подход с камерой; число — сколько она насчитала, чтобы показать на экране записи */
  const [camera, setCamera] = useState(false);
  const [counted, setCounted] = useState<number | null>(null);
  const now = useNow(250);
  const beeped = useRef<number | null>(null);
  const spoken = useRef(new Set<string>());
  const guard = useRef(0);
  const lock = useLock();
  const settings = useLiveQuery(() => db.settings.get('me'));
  const history = useLiveQuery(() => db.workouts.toArray(), []);
  const voiceOn = settings?.voice !== false;

  useEffect(() => {
    void keepAwake();
  }, []);
  useEffect(() => setVoice(voiceOn), [voiceOn]);

  const save = (changed: ActiveSession) => {
    const next = touch(changed, Date.now());
    if (screenOf(next) !== screenOf(s)) {
      guard.current = Date.now() + TAP_GUARD_MS;
      setCamera(false);
      if (next.phase !== 'log') setCounted(null);
    }
    setS(next);
    void setActive(next);
  };

  const items = s.plan.items;
  const item = s.idx >= 0 && s.idx < items.length ? items[s.idx] : null;
  const was = item && lastTime(item.ex, item.step, s.startedAt, history ?? []);
  const moves = s.phase === 'cool' ? COOL_MOVES : WARM_MOVES;
  const move = s.phase === 'warmup' || s.phase === 'cool' ? moves[Math.min(s.moveIdx ?? 0, moves.length - 1)] : null;

  // Таймеры считаются от времени окончания — после сна телефона остаток верный.
  const restLeft = s.phase === 'rest' && s.restEnd ? remainingMs(s.restEnd, now) : null;
  const moveLeft = move && s.warmEnd ? remainingMs(s.warmEnd, now) : null;
  // Вторая половина движения: круги назад, другая нога.
  const second = !!move?.half && !!move.sec && moveLeft != null && moveLeft <= move.sec * 500;
  const countdown = s.phase === 'hold' && s.holdStart && now < s.holdStart ? Math.ceil((s.holdStart - now) / 1000) : 0;
  const held = s.phase === 'hold' && s.holdStart ? elapsedSec(s.holdStart, now) : 0;
  const holdReached = s.phase === 'hold' && !!item && !countdown && held >= item.target;
  // Боковая планка: сначала один бок, потом сам начинается другой.
  const perSide = !!item && isHome(item.ex) && !!stepDef(item.ex, item.step).perSide;
  const side = s.side ?? 1;
  const turning = s.phase === 'hold' && side === 2 && countdown > 0;
  const signal = restLeft === 0 || holdReached || turning;

  useEffect(() => {
    const key = restLeft === 0 ? s.restEnd : moveLeft === 0 ? s.warmEnd : holdReached ? s.holdStart : second && s.warmEnd ? -s.warmEnd : null;
    if (key != null && beeped.current !== key) {
      beeped.current = key;
      beep();
    }
  }, [restLeft, moveLeft, holdReached, second, s.restEnd, s.warmEnd, s.holdStart]);

  // Движение разминки по таймеру закончилось — следующее.
  useEffect(() => {
    if (moveLeft === 0) nextMove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveLeft]);

  // Голос: каждая фраза один раз.
  useEffect(() => {
    const once = (key: string, text: string) => {
      if (spoken.current.has(key)) return;
      spoken.current.add(key);
      speak(text);
    };
    if (move) {
      once(`mv-${s.phase}-${s.moveIdx ?? 0}`, `${move.name}. ${move.sec ? `${move.sec} ${plural(move.sec, SECS_ACC)}` : `${move.reps} раз`}.`);
      if (second && moveLeft) once(`mv-${s.phase}-${s.moveIdx ?? 0}-half`, `${move.half}.`);
    } else if (s.phase === 'set' && item) {
      once(`set-${s.idx}-${s.setNo}`, sayTarget(exName(item.ex, item.step), item.target, item.hold, item.sets, s.setNo, perSide));
    } else if (s.phase === 'hold' && item && s.holdStart) {
      if (countdown && side === 1) once(`ready-${s.holdStart}`, 'Приготовься. Три. Два. Один.');
      else if (countdown > 3) once(`turn-${s.holdStart}`, 'Время! Теперь другой бок.');
      else if (countdown) once(`ready-${s.holdStart}`, 'Три. Два. Один.');
      else if (holdReached) once(`time-${s.holdStart}`, perSide && side === 1 ? 'Время! Теперь другой бок.' : 'Время! Можно опускаться.');
      else if (item.target >= 20 && held >= Math.floor(item.target / 2)) once(`half-${s.holdStart}`, 'Половина.');
      else once(`go-${s.holdStart}`, 'Старт!');
    } else if (s.phase === 'rest' && item && restLeft != null) {
      if (restLeft === 0) once(`go-${s.restEnd}`, 'Поехали!');
      else if (restLeft <= 10_000) once(`ten-${s.restEnd}`, 'Ещё десять секунд.');
      else once(`rest-${s.idx}-${s.setNo}`, s.setNo === 0 ? `Отдых. Дальше: ${exName(item.ex, item.step)}.` : 'Отдых.');
    } else if (s.phase === 'done' && s.endedAt) {
      once(`done-${s.endedAt}`, s.coolDone ? 'Заминка готова. До следующей тренировки!' : 'Тренировка готова. Отличная работа!');
    }
  }, [s.phase, s.idx, s.setNo, s.moveIdx, s.holdStart, s.restEnd, s.endedAt, s.coolDone, move, moveLeft, second, item, countdown, holdReached, held, restLeft, side, perSide]);

  function otherSide() {
    save({ ...s, side: 2, firstSide: held, holdStart: Date.now() + TURN_MS });
  }
  useEffect(() => {
    if (holdReached && perSide && side === 1) otherSide();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdReached]);

  function stopHold() {
    if (countdown && side === 1) return goSet(); // передумал ещё до старта
    if (perSide && side === 1) return otherSide();
    const reps = side === 2 ? Math.min(s.firstSide ?? held, held || Infinity) : held;
    save({ ...s, phase: 'log', draftReps: reps, holdStart: undefined, side: undefined, firstSide: undefined });
  }

  function goSet(base: ActiveSession = s) {
    save({ ...base, phase: 'set', moveIdx: undefined, warmEnd: undefined, restEnd: undefined, holdStart: undefined, side: undefined, firstSide: undefined });
  }

  function nextMove(base: ActiveSession = s) {
    if (base.phase !== 'warmup' && base.phase !== 'cool') return;
    const list = base.phase === 'cool' ? COOL_MOVES : WARM_MOVES;
    const i = (base.moveIdx ?? 0) + 1;
    if (i >= list.length) {
      if (base.phase === 'cool') save({ ...base, phase: 'done', moveIdx: undefined, warmEnd: undefined, coolDone: true });
      else goSet({ ...base, idx: 0, setNo: 0 });
      return;
    }
    const mv = list[i];
    save({ ...base, moveIdx: i, warmEnd: mv.sec ? Date.now() + mv.sec * 1000 : undefined });
  }

  /** Конец: сохранить и показать итоги. Пустую — просто закрыть. */
  async function complete(base: ActiveSession) {
    const endedAt = Date.now();
    base = touch(base, endedAt);
    const w = workoutLog(base, endedAt);
    if (!w) {
      await finishSession(base);
      return;
    }
    const next: ActiveSession = { ...base, phase: 'done', endedAt, restEnd: undefined, holdStart: undefined, moveIdx: undefined, warmEnd: undefined };
    await db.transaction('rw', db.workouts, db.meta, async () => {
      await db.workouts.add(w);
      await setActive(next);
    });
    guard.current = Date.now() + TAP_GUARD_MS;
    setS(next);
    setConfirmExit(false);
  }

  function startRest(base: ActiveSession, patch: Partial<ActiveSession>) {
    save({ ...base, ...patch, phase: 'rest', restEnd: Date.now() + REST_SEC * 1000, restTotal: REST_SEC * 1000, holdStart: undefined });
  }

  function nextExercise(base: ActiveSession, withRest: boolean) {
    const idx = base.idx + 1;
    if (idx >= items.length) return void lock(() => complete(base));
    if (withRest) startRest(base, { idx, setNo: 0 });
    else save({ ...base, idx, setNo: 0, phase: 'set', restEnd: undefined, holdStart: undefined });
  }

  function logSet(feel: Feel) {
    if (!item) return;
    const reps = s.draftReps ?? item.target;
    const entries = s.entries.map((e) => ({ ...e, sets: [...e.sets] }));
    let e = entries.find((x) => x.ex === item.ex);
    if (!e) {
      e = { ex: item.ex, sets: [], planned: item.sets };
      if (item.eased) e.eased = true;
      if (isHome(item.ex)) e.step = item.step;
      entries.push(e);
    }
    e.sets.push({ reps, feel, ...(isGym(item.ex) && s.draftKg ? { kg: s.draftKg } : {}) });
    const base = { ...s, entries, draftReps: undefined };
    if (s.setNo + 1 < item.sets) startRest(base, { setNo: s.setNo + 1 });
    else nextExercise(base, true);
  }

  async function confirmPain(ex: ExId) {
    await db.pains.add({ date: s.date, ex });
    setPainFor(null);
    nextExercise({ ...s, skipped: [...s.skipped, ex] }, false);
  }

  async function close() {
    await finishSession(s);
  }

  const logged = s.entries.some((e) => realSets(e) > 0);
  const inMain = s.phase !== 'done' && s.phase !== 'cool';
  const dots = inMain && (
    <div className="progress-dots" aria-hidden="true">
      {items.map((it, i) => (
        <i key={it.ex} className={i < s.idx ? 'on' : i === s.idx ? 'cur' : ''} />
      ))}
    </div>
  );

  const header = (
    <div className="row between">
      <button
        className="icon-btn"
        onClick={() => (s.phase === 'done' ? void close() : s.phase === 'cool' ? save({ ...s, phase: 'done', moveIdx: undefined, warmEnd: undefined }) : setConfirmExit(true))}
        aria-label={s.phase === 'done' ? 'Закрыть' : 'Закончить тренировку'}
      >
        <Icon name="close" />
      </button>
      {dots || <span />}
      <div className="row" style={{ gap: 0 }}>
        {inMain && s.idx >= 0 && (
          <span className="small num" style={{ minWidth: 30, textAlign: 'right' }}>
            {Math.min(s.idx + 1, items.length)}/{items.length}
          </span>
        )}
        <button
          className="icon-btn"
          onClick={() => void updateSettings({ voice: !voiceOn })}
          aria-label={voiceOn ? 'Выключить голос' : 'Включить голос'}
          aria-pressed={voiceOn}
        >
          <Icon name={voiceOn ? 'sound' : 'mute'} />
        </button>
      </div>
    </div>
  );

  let body: ReactNode = null;

  if (move) {
    const i = Math.min(s.moveIdx ?? 0, moves.length - 1);
    const total = (move.sec ?? 1) * 1000;
    const cool = s.phase === 'cool';
    body = (
      <>
        <p className="small center" style={{ marginTop: 4 }}>
          {cool ? 'Заминка' : 'Разминка'} · <span className="num">{i + 1} из {moves.length}</span>
        </p>
        <h1 className="ex-title center">{move.name}</h1>
        <Athlete id={move.anim} label={move.name} back={second && move.anim === 'wArmCircles'} flip={second && move.anim === 'sQuad'} />
        <p className="sub center" aria-live="polite">{second ? <strong>{move.half}</strong> : move.hint}</p>
        {move.sec ? (
          <div className="center-row">
            <Ring frac={(moveLeft ?? 0) / total} size={150}>
              <span className="ring-num num">{formatClock(moveLeft ?? 0)}</span>
            </Ring>
          </div>
        ) : (
          <p className="big-num num center">{move.reps} раз</p>
        )}
        <div className="bottom-actions">
          <button className={`btn ${move.sec ? '' : 'primary big '}block`} onClick={() => nextMove()}>
            {move.sec ? 'Дальше' : 'Сделал'}
          </button>
          <button
            className="btn quiet"
            onClick={() => (cool ? save({ ...s, phase: 'done', moveIdx: undefined, warmEnd: undefined, coolDone: true }) : goSet({ ...s, idx: 0, setNo: 0 }))}
          >
            {cool ? 'Закончить заминку' : 'Пропустить разминку'}
          </button>
        </div>
      </>
    );
  } else if (s.phase === 'rest' && item) {
    const total = s.restTotal ?? REST_SEC * 1000;
    const newEx = s.setNo === 0;
    body = (
      <>
        <p className="sub center" style={{ marginTop: 8 }}>{restLeft === 0 ? 'Отдых окончен' : 'Отдых'}</p>
        <div className="center-row">
          <Ring frac={(restLeft ?? 0) / total} size={210}>
            <span className="ring-num big num">{formatClock(restLeft ?? 0)}</span>
          </Ring>
        </div>
        {restLeft !== 0 && (
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              className="btn"
              onClick={() => {
                const end = extend(s.restEnd ?? Date.now(), Date.now(), 30_000);
                save({ ...s, restEnd: end, restTotal: total + (end - (s.restEnd ?? Date.now())) });
              }}
            >
              +30 секунд
            </button>
            <button className="btn" onClick={() => goSet()}>Пропустить</button>
          </div>
        )}
        <button className="card next-card plain" onClick={() => setInfo({ ex: item.ex, step: item.step })}>
          <span className="small">Дальше</span>
          <Athlete id={exScheme(item.ex, item.step)} className="next-anim" label={exName(item.ex, item.step)} />
          <span className="stack" style={{ gap: 2, textAlign: 'left' }}>
            <strong>{exName(item.ex, item.step)}</strong>
            <span className="small num">
              {newEx
                ? `${item.sets} ${plural(item.sets, SETS)} × ${item.target}${item.hold ? ' с' : ''}`
                : `Подход ${s.setNo + 1} из ${item.sets} · ${item.target}${item.hold ? ' с' : ` ${plural(item.target, REPS)}`}`}
            </span>
          </span>
        </button>
        {restLeft === 0 && (
          <div className="bottom-actions">
            <button className="btn primary big block" onClick={() => goSet()}>Поехали</button>
          </div>
        )}
      </>
    );
  } else if (s.phase === 'hold' && item) {
    const name = exName(item.ex, item.step);
    body = (
      <>
        <h1 className="ex-title center h2-big">{name}</h1>
        <Athlete id={exScheme(item.ex, item.step)} className="hold-anim" label={name} flip={side === 2} />
        <div className="center-row">
          <Ring frac={countdown ? 1 - countdown / ((turning ? TURN_MS : COUNTDOWN_MS) / 1000) : held / item.target}>
            <span className={`ring-num num${!countdown && held > 99 ? ' long' : ''}`}>{countdown || held}</span>
            <span className="ring-sub num">{countdown ? 'приготовься' : `из ${item.target} секунд`}</span>
          </Ring>
        </div>
        <p className="hold-line" aria-live="polite">
          {turning ? 'Перевернись на другой бок' : holdReached ? 'Есть! Можно опускаться' : perSide ? `Бок ${side} из 2` : ''}
        </p>
        <div className="bottom-actions">
          <button className={`btn big block${countdown && side === 1 ? '' : ' primary'}`} onClick={stopHold}>
            {countdown && side === 1 ? 'Отмена' : perSide && side === 1 ? 'Другой бок' : 'Стоп'}
          </button>
        </div>
      </>
    );
  } else if (s.phase === 'set' && item && camera) {
    body = (
      <CameraSet
        key={`${s.idx}-${s.setNo}`}
        id={exScheme(item.ex, item.step)}
        name={exName(item.ex, item.step)}
        target={item.target}
        perSide={perSide}
        onCancel={() => setCamera(false)}
        onDone={({ n }) => {
          setCounted(n);
          save({ ...s, phase: 'log', draftReps: n, holdStart: undefined });
        }}
      />
    );
  } else if (s.phase === 'log' && item) {
    const reps = s.draftReps ?? item.target;
    body = (
      <>
        <h1 className="ex-title">{item.hold ? 'Сколько продержался?' : 'Сколько получилось?'}</h1>
        <p className="sub">
          {exName(item.ex, item.step)} · подход {s.setNo + 1} из {item.sets}
        </p>
        {counted != null && (
          <p className="note">
            Камера насчитала {counted}{item.hold ? ' с' : perSide ? ' на каждую сторону' : ''}. Если ошиблась, поправь.
          </p>
        )}
        {was && <p className="sub">В прошлый раз: {was}</p>}
        <div className="log-mid">
          <Stepper
            value={reps}
            onChange={(v) => save({ ...s, draftReps: v })}
            step={item.hold ? 5 : 1}
            max={item.hold ? 600 : 100}
            unit={plural(reps, item.hold ? SECS : REPS)}
            label="Повторы"
          />
          {isGym(item.ex) && (
            <div className="field">
              <span className="label">Вес, кг</span>
              <WeightInput value={s.draftKg ?? null} onChange={(v) => save({ ...s, draftKg: v })} />
            </div>
          )}
        </div>
        <div className="bottom-actions">
          {item.hold && reps === 0 && (
            <button className="btn quiet" onClick={() => goSet({ ...s, draftReps: undefined })}>
              Засечь заново
            </button>
          )}
          <p className="label">Как было?</p>
          {FEELS.map((f) => (
            <button key={f.v} className="btn block h3-big" style={{ minHeight: 60 }} onClick={() => logSet(f.v)}>
              {f.label}
            </button>
          ))}
        </div>
      </>
    );
  } else if (s.phase === 'done' && s.endedAt) {
    const sum = summarize(s.entries, s.startedAt, activeMinutes(s), history ?? []);
    body = (
      <>
        <div className="done-head">
          <span className="done-mark" aria-hidden="true">
            <Icon name="check" size={34} />
          </span>
          <h1 className="ex-title">{s.coolDone ? 'Всё, отдыхай' : 'Тренировка готова'}</h1>
          <p className="sub">День засчитан. Мышцы растут на отдыхе.</p>
        </div>
        <div className="stats">
          <div>
            <b className="num">{sum.minutes}</b>
            <span>мин</span>
          </div>
          <div>
            <b className="num">{sum.exercises}</b>
            <span>{plural(sum.exercises, EXERCISES)}</span>
          </div>
          <div>
            <b className="num">{sum.sets}</b>
            <span>{plural(sum.sets, SETS)}</span>
          </div>
          <div>
            <b className="num">{sum.reps || sum.holdSec}</b>
            <span>{sum.reps ? plural(sum.reps, REPS) : plural(sum.holdSec, SECS)}</span>
          </div>
        </div>
        {sum.lines.length > 0 && (
          <div className="card tight">
            <h2 className="section-title" style={{ margin: 0 }}>Поработали</h2>
            <MuscleMap load={workLoad(s.entries)} />
            <p className="small center">{topMuscles(s.entries, 4)}</p>
          </div>
        )}
        <div className="card tight">
          {sum.lines.map((l) => (
            <div key={l.ex} className="sum-line">
              <span className="grow stack" style={{ gap: 2 }}>
                <span className="title">{l.name}</span>
                <span className="small num">{l.text}</span>
              </span>
              {l.vs && <span className="vs">{l.vs}</span>}
            </div>
          ))}
        </div>
        <div className="bottom-actions stick">
          {!s.coolDone && (
            <button
              className="btn two"
              onClick={() => save({ ...s, phase: 'cool', moveIdx: 0, warmEnd: Date.now() + (COOL_MOVES[0].sec ?? 30) * 1000 })}
            >
              Заминка
              <span>{movesMinutes(COOL_MOVES)} мин</span>
            </button>
          )}
          <button className="btn primary big grow" onClick={() => void lock(close)}>Готово</button>
        </div>
      </>
    );
  } else if (item) {
    const isNewStep = item.changed === 'step' && isHome(item.ex);
    const name = exName(item.ex, item.step);
    body = (
      <>
        <div className="row between">
          <span className="badge">{exArea(item.ex)}</span>
          <span className="small num">
            Подход {s.setNo + 1} из {item.sets}
          </span>
        </div>
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <h1 className="ex-title">{name}</h1>
          <button className="icon-btn" onClick={() => setInfo({ ex: item.ex, step: item.step })} aria-label="Как делать">
            <Icon name="info" />
          </button>
        </div>
        <button className="plain anim-btn" onClick={() => setInfo({ ex: item.ex, step: item.step })} aria-label="Подробнее о технике">
          <Athlete id={exScheme(item.ex, item.step)} label={name} />
        </button>
        {cuesOf(item.ex, item.step).length > 0 && (
          <ul className="cues">
            {cuesOf(item.ex, item.step).map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        {s.plan.firstGym && s.idx === 0 && s.setNo === 0 && (
          <p className="note"><strong>Первый раз в зале:</strong> попроси тренера показать технику.</p>
        )}
        {isNewStep && s.setNo === 0 && <p className="note">Новая ступень — начни с {REPS_MIN} повторов.</p>}
        {isGym(item.ex) && (
          <p className="note">
            {item.kg != null
              ? `Вес: ${String(item.kg).replace('.', ',')} кг${item.kgMax ? ` или ближайший, до ${String(item.kgMax).replace('.', ',')} кг` : ''}.`
              : `Возьми вес на ${REPS_MIN + 2}–${REPS_MAX} повторов.`}
          </p>
        )}
        <div className="row" style={{ alignItems: 'baseline', gap: 12 }}>
          <span className="big-num num">{item.target}</span>
          <span className="sub">
            {plural(item.target, item.hold ? SECS : REPS)}
            {perSide ? ' на каждую сторону' : ''}
            {!item.hold && <><br />можно {REPS_MIN}–{REPS_MAX}, в запасе 2–3</>}
            {was && <><br />в прошлый раз {was}</>}
          </span>
        </div>
        <div className="bottom-actions">
          {item.hold ? (
            <button className="btn primary big block" onClick={() => save({ ...s, phase: 'hold', holdStart: Date.now() + COUNTDOWN_MS })}>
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
          <div className="row">
            {isHome(item.ex) && cameraKnows(exScheme(item.ex, item.step)) && (
              <button className="btn grow nowrap" onClick={() => setCamera(true)}>
                <Icon name="camera" size={22} /> {item.hold ? 'Засечь камерой' : 'Считать камерой'}
              </button>
            )}
            <button className="btn quiet grow" style={{ flexBasis: 0 }} onClick={() => setPainFor(item.ex)}>Болит</button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div
      className={`workout${signal ? ' signal' : ''}`}
      onClickCapture={(e) => {
        wakeSound();
        if (Date.now() < guard.current) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div className="workout-inner">
        {header}
        {body}
      </div>

      {info && <ExerciseSheet ex={info.ex} step={isHome(info.ex) ? info.step : undefined} onClose={() => setInfo(null)} />}

      {confirmExit && (
        <Sheet title="Закончить тренировку?" onClose={() => setConfirmExit(false)}>
          <p>{logged ? 'Сделанное сохранится, день засчитается.' : 'Пока ничего не записано — тренировка не сохранится.'}</p>
          <button className="btn block" onClick={() => void lock(() => (logged ? complete(s) : close()))}>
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
          <button className="btn block" onClick={() => void lock(() => confirmPain(painFor))}>Убрать на 7 дней</button>
          <button className="btn quiet block" onClick={() => setPainFor(null)}>Отмена</button>
        </Sheet>
      )}
    </div>
  );
}
