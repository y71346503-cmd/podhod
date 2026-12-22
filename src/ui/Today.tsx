// Экран «Сегодня»: одно действие на сегодня.
import { useMemo, useState } from 'react';
import { db, updateSettings, type Settings } from '../db/db';
import { formatDay, formatShort, WEEKDAYS_FULL, type LocalNow } from '../logic/dates';
import { setsLine } from '../logic/summary';
import { exArea, exName, exScheme, HOME, isHome, type ExId } from '../logic/exercises';
import { GYM_INFO } from '../logic/places';
import {
  buildPlan,
  dayStatus,
  deriveState,
  painUntil,
  programWeek,
  stepsOn,
  weekProgress,
  type Version,
} from '../logic/program';
import { VERSION_RU } from '../logic/report';
import type { AppData } from './data';
import { isSick, profileOf } from './data';
import { Athlete } from './Athlete';
import { ExerciseSheet } from './ExerciseSheet';
import { Icon, useLock, useToast } from './kit';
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

function WalkButtons({ today, data }: { today: string; data: AppData }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const lock = useLock();
  const done = data.walks.filter((w) => w.date === today);
  async function add(kind: 'walk' | 'hike') {
    const id = await db.walks.add({ date: today, kind });
    setOpen(false);
    toast({ text: kind === 'hike' ? 'Записал поход. Завтра без ног.' : 'Записал прогулку.', action: { label: 'Отменить', run: () => void db.walks.delete(id) } });
  }
  if (done.length)
    return <p className="small">Записано: {done.map((w) => (w.kind === 'hike' ? 'поход' : 'прогулка')).join(', ')}.</p>;
  if (!open)
    return (
      <button className="btn block" onClick={() => setOpen(true)}>
        Был поход или прогулка
      </button>
    );
  return (
    <div className="row">
      <button className="btn grow" onClick={() => void lock(() => add('walk'))}>Прогулка</button>
      <button className="btn grow" onClick={() => void lock(() => add('hike'))}>Поход</button>
    </div>
  );
}

export function Today({ data, settings, now, onSettings }: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  const toast = useToast();
  const today = now.ymd;
  const profile = profileOf(settings);
  const state = useMemo(() => deriveState(profile, data.workouts, data.plans), [data.workouts, data.plans, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const sick = isSick(settings);
  const status = dayStatus({ days: settings.days, workouts: data.workouts, today, sick, startDate: settings.startDate, pauses: settings.pauses });
  const wp = weekProgress(settings.days, data.workouts, today);
  const week = programWeek(settings.startDate, today, settings.pauses);

  const [energy, setEnergy] = useState<Version | null>(null);
  const [makeUp, setMakeUp] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [info, setInfo] = useState<{ ex: ExId; step: number } | null>(null);

  const plan = useMemo(
    () =>
      energy
        ? buildPlan({ profile, state, workouts: data.workouts, pains: data.pains, walks: data.walks, date: today, version: energy })
        : null,
    [energy, state, data.workouts, data.pains, data.walks, today], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const todays = data.workouts.filter((w) => w.date === today);
  const walkedToday = data.walks.some((w) => w.date === today);
  const showSore = !settings.sorenessShown && data.workouts.length > 0;
  const canTrain = status.kind === 'train' || (status.kind === 'rest' && makeUp);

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
          {showSore && (
            <div className="note">
              <p>{SORE_TEXT}</p>
              <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => void updateSettings({ sorenessShown: true })}>
                Понятно
              </button>
            </div>
          )}
          <WalkButtons today={today} data={data} />
        </div>
      )}

      {status.kind === 'rest' && !makeUp && (
        <div className="card">
          <h2>Сегодня отдых</h2>
          <p>
            {status.reason === 'after-full' ? 'Вчера была тренировка — мышцы растут на отдыхе. ' : ''}
            {walkedToday ? 'Движение на сегодня есть. Дальше отдыхай.' : 'Прогулка 20–30 минут — лучшее, что можно сделать сегодня.'}
          </p>
          <WalkButtons today={today} data={data} />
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

          {plan && (
            <div className="card">
              <div className="row between">
                <h2>{plan.gym ? `Зал, тренировка ${plan.gym}` : PLAN_TITLE[plan.version]}</h2>
              </div>
              {plan.version !== 'full' && <p className="small">Засчитывается как тренировка. Нагрузку повышает только полная.</p>}
              {plan.light && <p className="note">Лёгкая неделя: подходов вдвое меньше. Восстанавливаемся.</p>}
              {plan.brk === 1 && <p className="note">Был перерыв — сегодня на подход меньше.</p>}
              {plan.brk === 2 && <p className="note">Был долгий перерыв — сегодня на ступень легче и на подход меньше.</p>}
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
              {plan.removed.map((r) => {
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

      {status.kind !== 'sick' && (
        <div className="row wrap" style={{ justifyContent: 'center', gap: 4 }}>
          <button className="btn ghost" onClick={() => setTextOpen(true)}>Записать текстом</button>
          <button className="btn ghost" onClick={() => void sickOn()}>Болею</button>
        </div>
      )}

      {textOpen && <TextLog today={today} steps={stepsOn(profile, data.workouts, data.plans, today)} onClose={() => setTextOpen(false)} />}
      {info && <ExerciseSheet ex={info.ex} step={isHome(info.ex) ? info.step : undefined} onClose={() => setInfo(null)} />}
    </div>
  );
}
