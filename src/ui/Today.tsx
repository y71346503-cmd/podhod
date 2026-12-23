// Экран «Сегодня»: одно действие на сегодня.
import { useMemo, useState } from 'react';
import { db, updateSettings, type Settings } from '../db/db';
import { addDays, formatDay, formatShort, isoWeekday, WEEKDAYS_FULL, type LocalNow, type YMD } from '../logic/dates';
import { setsLine } from '../logic/summary';
import { exArea, exName, exScheme, HOME, isHome, type ExId } from '../logic/exercises';
import { topMuscles, workLoad } from '../logic/muscles';
import { ownNote, weekDone, type OwnLog } from '../logic/own';
import { GYM_INFO } from '../logic/places';
import {
  buildPlan,
  dayStatus,
  deriveState,
  nextWorkout,
  painUntil,
  programWeek,
  stepsOn,
  type DayPlan,
  type Version,
  type Walk,
} from '../logic/program';
import { VERSION_RU } from '../logic/report';
import type { AppData } from './data';
import { isSick, profileOf } from './data';
import { Athlete } from './Athlete';
import { ExerciseSheet } from './ExerciseSheet';
import { Icon, Seg, Sheet, useLock, useToast } from './kit';
import { MuscleMap } from './MuscleMap';
import { OwnRows, OwnSheet } from './Own';
import { TextLog } from './TextLog';
import { startSession } from './Workout';

const ENERGY: { v: Version; label: string; hint: string }[] = [
  { v: 'full', label: 'Нормально', hint: '30–40 мин' },
  { v: 'short', label: 'Мало', hint: '10 мин' },
  { v: 'min', label: 'Совсем нет', hint: '2 мин' },
];

const PLAN_TITLE: Record<Version, string> = {
  full: 'Полная тренировка',
  short: 'Короткая, 10 минут',
  min: 'Минимум, 2 минуты',
};

export const SORE_TEXT = 'Через 1–2 дня мышцы могут ныть. Это нормально и проходит само.';

export const DAY_OPTS = (today: YMD, from: YMD) =>
  [0, 1, 2]
    .map((n) => ({ value: addDays(today, -n), label: n === 0 ? 'Сегодня' : n === 1 ? 'Вчера' : 'Позавчера' }))
    .filter((d) => d.value === today || d.value >= from);

/** Прогулка или поход: за сегодня, вчера или позавчера. */
function WalkSheet({ today, startDate, walks, onClose }: { today: YMD; startDate: YMD; walks: Walk[]; onClose: () => void }) {
  const toast = useToast();
  const lock = useLock();
  const [date, setDate] = useState(today);
  const done = walks.filter((w) => w.date === date);
  // Одно и то же за день второй раз не пишем.
  const has = (kind: Walk['kind']) => done.some((w) => w.kind === kind);
  async function add(kind: Walk['kind']) {
    const id = await db.walks.add({ date, kind });
    const legs = kind === 'hike' && date === today ? ' Завтра без ног.' : kind === 'hike' && date === addDays(today, -1) ? ' Сегодня без ног.' : '';
    toast({ text: (kind === 'hike' ? 'Записал поход.' : 'Записал прогулку.') + legs, action: { label: 'Отменить', run: () => void db.walks.delete(id) } });
    onClose();
  }
  return (
    <Sheet title="Прогулка или поход" onClose={onClose}>
      <Seg value={date} label="Когда" onChange={setDate} options={DAY_OPTS(today, startDate)} />
      {done.length > 0 && <p className="note">Уже записано: {done.map((w) => WALK_RU[w.kind]).join(', ')}.</p>}
      <button className="btn block" disabled={has('walk')} onClick={() => void lock(() => add('walk'))}>Прогулка</button>
      <button className="btn block" disabled={has('hike')} onClick={() => void lock(() => add('hike'))}>Поход</button>
      <p className="small">После похода ноги день отдыхают: упражнений на них в тренировке не будет.</p>
    </Sheet>
  );
}
const NONE: OwnLog[] = [];
const WALK_RU: Record<Walk['kind'], string> = { walk: 'прогулка', hike: 'поход' };

export function Today({ data, settings, now, onSettings }: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  const toast = useToast();
  const today = now.ymd;
  const profile = profileOf(settings);
  const state = useMemo(() => deriveState(profile, data.workouts, data.plans), [data.workouts, data.plans, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const sick = isSick(settings);
  const status = dayStatus({ days: settings.days, workouts: data.workouts, today, sick, startDate: settings.startDate, pauses: settings.pauses });
  const wp = weekDone(settings.days, data.workouts, data.own, today);
  const week = programWeek(settings.startDate, today, settings.pauses);

  const [energy, setEnergy] = useState<Version | null>(null);
  const [makeUp, setMakeUp] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [walkOpen, setWalkOpen] = useState(false);
  const [ownOpen, setOwnOpen] = useState<OwnLog | 'new' | null>(null);
  const [info, setInfo] = useState<{ ex: ExId; step: number } | null>(null);
  /** Человек решил: всё равно по плану, хотя мышцы уже поработали. */
  const [asPlanned, setAsPlanned] = useState(false);
  const own = asPlanned ? NONE : data.own;

  const plan = useMemo(
    () =>
      energy
        ? buildPlan({ profile, state, workouts: data.workouts, pains: data.pains, walks: data.walks, own, date: today, version: energy })
        : null,
    [energy, state, data.workouts, data.pains, data.walks, own, today], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const todays = data.workouts.filter((w) => w.date === today);
  const worked = todays.flatMap((w) => w.entries.filter((e) => e.sets.length));
  const ownToday = data.own.filter((o) => o.date === today);
  const walkedToday = data.walks.some((w) => w.date === today);
  const showSore = !settings.sorenessShown && data.workouts.length > 0;
  const nextDay = nextWorkout(settings.days, data.workouts, today);
  const next = nextDay && (nextDay === addDays(today, 1) ? 'завтра' : `${WEEKDAYS_FULL[isoWeekday(nextDay) - 1]}, ${formatShort(nextDay)}`);
  // Вчерашняя полная тренировка: показываем, какие мышцы сейчас восстанавливаются.
  const resting = data.workouts.filter((w) => w.date === addDays(today, -1) && w.version === 'full').flatMap((w) => w.entries.filter((e) => e.sets.length));
  const canTrain = status.kind === 'train' || (status.kind === 'rest' && makeUp);
  // Пока силы не выбраны, показываем, что поработает на полной тренировке.
  const full = useMemo(
    () =>
      canTrain && !energy
        ? buildPlan({ profile, state, workouts: data.workouts, pains: data.pains, walks: data.walks, own, date: today, version: 'full' })
        : null,
    [canTrain, energy, state, data.workouts, data.pains, data.walks, own, today], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const ahead = (full?.items ?? []).map((i) => ({ ex: i.ex, step: i.step, sets: Array.from({ length: i.sets }, () => ({ reps: i.target })) }));
  const spared = (p: DayPlan) => {
    const text = ownNote(p, today);
    return (
      text && (
        <div className="note">
          <p>{text}</p>
          <button
            className="btn ghost"
            style={{ paddingLeft: 0 }}
            onClick={() => {
              setAsPlanned(true);
              toast({ text: 'Вернул всё по плану', action: { label: 'Отменить', run: () => setAsPlanned(false) } });
            }}
          >
            Всё равно по плану
          </button>
        </div>
      )
    );
  };

  async function sickOn() {
    await updateSettings({ pauses: [...settings.pauses, { from: today }] });
    toast({ text: 'Пауза. Прогресс сохранён.' });
  }
  async function sickOff() {
    const pauses = settings.pauses
      .map((p) => (p.to ? p : { ...p, to: today }))
      .filter((p) => p.from !== p.to);
    await updateSettings({ pauses });
    toast({ text: 'С возвращением!' });
  }

  return (
    <div className="screen">
      <div className="topbar">
        <h1>Сегодня</h1>
        <button className="icon-btn" onClick={onSettings} aria-label="Настройки">
          <Icon name="gear" />
        </button>
      </div>
      <p className="sub" style={{ marginTop: -12 }}>
        {WEEKDAYS_FULL[now.weekday - 1]}, {formatShort(today)} · на этой неделе <span className="num">{wp.done} из {wp.planned}</span>
      </p>

      {week >= 5 && settings.gym === null && !sick && (
        <div className="card">
          <h2>Второй месяц. Есть доступ в зал?</h2>
          <p className="small">Если да — тренировки А и Б по очереди. Если нет — продолжаем дома по ступеням.</p>
          <div className="row">
            <button className="btn grow" onClick={() => void updateSettings({ gym: true })}>Да</button>
            <button className="btn grow" onClick={() => void updateSettings({ gym: false })}>Нет</button>
          </div>
        </div>
      )}

      {status.kind === 'sick' && (
        <div className="card">
          <h2>Выздоравливай</h2>
          <p>Тренировки на паузе, прогресс сохранён. После перерыва начнём чуть легче.</p>
          <button className="btn primary block" onClick={() => void sickOff()}>Я здоров</button>
        </div>
      )}

      {status.kind === 'done' && (
        <div className="card">
          <h2>Сегодня готово</h2>
          {todays.map((w, i) => (
            <div key={i} className="stack" style={{ gap: 4 }}>
              <span className="badge" style={{ alignSelf: 'flex-start' }}>{VERSION_RU[w.version]}</span>
              {w.entries.map((e, k) => (
                <p key={k} className="small num">{setsLine(e)}</p>
              ))}
            </div>
          ))}
          {worked.length + ownToday.length > 0 && <MuscleMap load={workLoad(worked, ownToday)} />}
          {showSore && (
            <div className="note">
              <p>{SORE_TEXT}</p>
              <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => void updateSettings({ sorenessShown: true })}>
                Понятно
              </button>
            </div>
          )}
          {walkedToday && <p className="small">Записано: {data.walks.filter((w) => w.date === today).map((w) => WALK_RU[w.kind]).join(', ')}.</p>}
          {!walkedToday && <button className="btn block" onClick={() => setWalkOpen(true)}>Был поход или прогулка</button>}
          {next && <p className="small">Следующая тренировка: {next}.</p>}
        </div>
      )}

      {status.kind === 'rest' && !makeUp && (
        <div className="card">
          <h2>Сегодня отдых</h2>
          <p>
            {status.reason === 'after-full' ? 'Вчера была тренировка — мышцы растут на отдыхе. ' : ''}
            {walkedToday ? 'Движение на сегодня есть. Дальше отдыхай.' : 'Прогулка 20–30 минут — лучшее, что можно сделать сегодня.'}
          </p>
          {resting.length > 0 && (
            <>
              <MuscleMap load={workLoad(resting)} />
              <p className="small center">Красным — что сейчас отдыхает</p>
            </>
          )}
          {walkedToday && <p className="small">Записано: {data.walks.filter((w) => w.date === today).map((w) => WALK_RU[w.kind]).join(', ')}.</p>}
          {!walkedToday && <button className="btn block" onClick={() => setWalkOpen(true)}>Был поход или прогулка</button>}
          {next && <p className="small">Следующая тренировка: {next}.</p>}
          {status.canMakeUp && (
            <button className="btn ghost" onClick={() => setMakeUp(true)}>Потренироваться сегодня</button>
          )}
        </div>
      )}

      {canTrain && (
        <>
          <div className="card">
            <h2>Как силы?</h2>
            <div className="energy" role="group" aria-label="Как силы">
              {ENERGY.map((e) => (
                <button key={e.v} aria-pressed={energy === e.v} onClick={() => setEnergy(e.v)}>
                  {e.label}
                  <span>{e.hint}</span>
                </button>
              ))}
            </div>
          </div>

          {!plan && full && ahead.length > 0 && (
            <div className="card">
              <h2>Сегодня в работе</h2>
              <MuscleMap load={workLoad(ahead)} />
              <p className="small center">{topMuscles(ahead, 4)}</p>
              {spared(full)}
            </div>
          )}

          {plan && (
            <div className="card">
              <div className="row between">
                <h2>{plan.gym ? `Зал, тренировка ${plan.gym}` : PLAN_TITLE[plan.version]}</h2>
              </div>
              {plan.version !== 'full' && <p className="small">Засчитывается как тренировка. Нагрузку повышает только полная.</p>}
              {plan.light && <p className="note">Лёгкая неделя: подходов вдвое меньше. Восстанавливаемся.</p>}
              {plan.brk === 1 && <p className="note">Был перерыв — сегодня на подход меньше.</p>}
              {plan.brk === 2 && <p className="note">Был долгий перерыв — сегодня на ступень легче и на подход меньше.</p>}
              {spared(plan)}
              {plan.firstGym && <p className="note"><strong>Первый раз в зале:</strong> попроси тренера показать технику.</p>}
              {plan.gym && (
                <p className="small">
                  {GYM_INFO.name}. {GYM_INFO.hours}. {GYM_INFO.check}. {GYM_INFO.bars}.
                </p>
              )}
              {plan.items.length ? (
                <button className="btn primary big block" onClick={() => void startSession(plan, today)}>
                  Начать
                </button>
              ) : (
                <p>Сегодня всё убрано. Отдохни или погуляй.</p>
              )}
              <div className="list">
                {plan.warmup && (
                  <div className="list-item">
                    <span className="grow">Разминка</span>
                    <span className="small num">5 мин</span>
                  </div>
                )}
                {plan.items.map((it) => (
                  <button className="list-item plain ex-row" key={it.ex} onClick={() => setInfo({ ex: it.ex, step: it.step })}>
                    <Athlete id={exScheme(it.ex, it.step)} still className="thumb" />
                    <span className="grow stack" style={{ gap: 2 }}>
                      <span className="title">{exName(it.ex, it.step)}</span>
                      <span className="small">{exArea(it.ex)}</span>
                    </span>
                    <span className="small num" style={{ whiteSpace: 'nowrap' }}>
                      {it.sets} × {it.target}{it.hold ? ' с' : ''}
                    </span>
                  </button>
                ))}
              </div>
              {plan.removed.filter((r) => r.reason !== 'own').map((r) => {
                const pain = data.pains.find((p) => p.ex === r.ex && painUntil(p) >= today);
                return (
                  <p className="small" key={r.ex}>
                    Без: {isHome(r.ex) ? HOME[r.ex].area.toLowerCase() : exName(r.ex)} —{' '}
                    {r.reason === 'hike' ? 'вчера был поход, ноги отдыхают' : `болело, вернётся после ${pain ? formatDay(painUntil(pain)) : 'недели'}`}
                  </p>
                );
              })}
            </div>
          )}
        </>
      )}

      {ownToday.length > 0 && (
        <div className="card">
          <h2>Сделал сам</h2>
          <OwnRows rows={ownToday} onPick={setOwnOpen} />
          {canTrain && <p className="small">День засчитан. Есть силы — сделай и тренировку по плану.</p>}
        </div>
      )}

      {status.kind !== 'sick' && (
        <button className="btn outline block" onClick={() => setOwnOpen('new')}>
          <Icon name="plus" size={20} /> {ownToday.length ? 'Записать ещё' : 'Записать своё'}
        </button>
      )}

      {status.kind !== 'sick' && (
        <div className="row wrap" style={{ justifyContent: 'center', gap: 4 }}>
          <button className="btn ghost" onClick={() => setTextOpen(true)}>Записать текстом</button>
          {(canTrain || walkedToday) && <button className="btn ghost" onClick={() => setWalkOpen(true)}>Был поход</button>}
          <button className="btn ghost" onClick={() => void sickOn()}>Болею</button>
        </div>
      )}

      {textOpen && (
        <TextLog
          today={today}
          days={DAY_OPTS(today, settings.startDate)}
          stepsOn={(d) => stepsOn(profile, data.workouts, data.plans, d)}
          onClose={() => setTextOpen(false)}
        />
      )}
      {ownOpen && (
        <OwnSheet today={today} days={DAY_OPTS(today, settings.startDate)} own={data.own} initial={ownOpen === 'new' ? undefined : ownOpen} onClose={() => setOwnOpen(null)} />
      )}
      {walkOpen && <WalkSheet today={today} startDate={settings.startDate} walks={data.walks} onClose={() => setWalkOpen(false)} />}
      {info && <ExerciseSheet ex={info.ex} step={isHome(info.ex) ? info.step : undefined} onClose={() => setInfo(null)} />}
    </div>
  );
}
