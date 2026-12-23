// Первый запуск: вес и возраст → дни → тест силы → стартовые ступени. Меньше двух минут.
import { useEffect, useState } from 'react';
import { askPersist, db } from '../db/db';
import { WEEKDAYS, yerevanNow } from '../logic/dates';
import { HOME, HOME_CODES, type HomeCode } from '../logic/exercises';
import { placeFromTest, toggleDay } from '../logic/program';
import { elapsedSec } from '../logic/timer';
import { Icon, NumberInput, Seg } from './kit';
import { useNow } from './device';

export const TEST_HINT = 'Остановись, когда техника начала ломаться. До отказа не надо.';

export function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  const [err, setErr] = useState('');
  return (
    <div className="stack">
      <div className="days" role="group" aria-label="Дни тренировок">
        {WEEKDAYS.map((w, i) => (
          <button
            key={w}
            type="button"
            aria-pressed={days.includes(i + 1)}
            onClick={() => {
              const r = toggleDay(days, i + 1);
              setErr(r.error ?? '');
              onChange(r.days);
            }}
          >
            {w}
          </button>
        ))}
      </div>
      <p className="small" aria-live="polite">{err || 'Между тренировками всегда день отдыха.'}</p>
    </div>
  );
}

/** Секундомер для планки: «Засечь» → «Стоп» записывает секунды. */
export function PlankTimer({ onStop, short }: { onStop: (sec: number) => void; /** Рядом ещё одна кнопка: надпись короче */ short?: boolean }) {
  const [start, setStart] = useState<number | null>(null);
  const now = useNow(250);
  if (start == null)
    return (
      <button type="button" className="btn outline" onClick={() => setStart(Date.now())}>
        {short ? 'Засечь' : 'Засечь время'}
      </button>
    );
  return (
    <button
      type="button"
      className="btn outline"
      onClick={() => {
        onStop(elapsedSec(start, Date.now()));
        setStart(null);
      }}
    >
      Стоп · <span className="num">{elapsedSec(start, now)} с</span>
    </button>
  );
}

export interface TestValues {
  push: number | null;
  squat: number | null;
  plank: number | null;
  pullups: number | null;
}

export type CameraTest = 'push' | 'squat' | 'plank';

/** onCamera — рядом с полем появляется кнопка «посчитать камерой». При первом запуске её нет: там важнее скорость. */
export function TestFields({ v, set, hasBar, onCamera }: { v: TestValues; set: (v: TestValues) => void; hasBar: boolean; onCamera?: (t: CameraTest) => void }) {
  const cam = (t: CameraTest, label: string) =>
    onCamera && (
      <button type="button" className="btn outline cam-btn" onClick={() => onCamera(t)} aria-label={label}>
        <Icon name="camera" />
      </button>
    );
  return (
    <div className="stack">
      <p className="note">{TEST_HINT}</p>
      <div className="field">
        <label htmlFor="t-push">Отжимания, сколько раз</label>
        <div className="row">
          <div className="grow">
            <NumberInput id="t-push" max={200} value={v.push} onChange={(x) => set({ ...v, push: x })} placeholder="например, 8" />
          </div>
          {cam('push', 'Посчитать отжимания камерой')}
        </div>
        <span className="small">Обычные, от пола. Ни одного — ставь 0.</span>
      </div>
      <div className="field">
        <label htmlFor="t-squat">Приседания, сколько раз</label>
        <div className="row">
          <div className="grow">
            <NumberInput id="t-squat" max={500} value={v.squat} onChange={(x) => set({ ...v, squat: x })} placeholder="например, 20" />
          </div>
          {cam('squat', 'Посчитать приседания камерой')}
        </div>
      </div>
      <div className="field">
        <label htmlFor="t-plank">Планка, секунды</label>
        <div className="row">
          <div className="grow">
            <NumberInput id="t-plank" max={1200} value={v.plank} onChange={(x) => set({ ...v, plank: x })} placeholder="секунд" />
          </div>
          <PlankTimer short={!!onCamera} onStop={(s) => set({ ...v, plank: s })} />
          {cam('plank', 'Засечь планку камерой')}
        </div>
      </div>
      {hasBar && (
        <div className="field">
          <label htmlFor="t-pull">Подтягивания (можно пропустить)</label>
          <NumberInput id="t-pull" max={100} value={v.pullups} onChange={(x) => set({ ...v, pullups: x })} placeholder="пусто — пропустить" />
        </div>
      )}
    </div>
  );
}

interface Draft {
  step: number;
  weight: number | null;
  adult: boolean | null;
  days: number[];
  hasBar: boolean;
  test: TestValues;
}
const EMPTY: Draft = {
  step: 0,
  weight: null,
  adult: null,
  days: [1, 3, 5],
  hasBar: false,
  test: { push: null, squat: null, plank: null, pullups: null },
};

/** Ответы сохраняются по ходу: тест силы занимает время, и телефон может закрыть приложение. */
export function Onboarding() {
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    void db.meta
      .get('draft')
      .then((m) => setDraft({ ...EMPTY, ...(m?.value as Partial<Draft> | undefined) }))
      .catch(() => setDraft(EMPTY));
  }, []);
  return draft && <Steps initial={draft} />;
}

function Steps({ initial }: { initial: Draft }) {
  const [step, setStep] = useState(initial.step);
  const [weight, setWeight] = useState(initial.weight);
  const [adult, setAdult] = useState(initial.adult);
  const [days, setDays] = useState(initial.days);
  const [hasBar, setHasBar] = useState(initial.hasBar);
  const [test, setTest] = useState(initial.test);
  useEffect(() => {
    void db.meta.put({ key: 'draft', value: { step, weight, adult, days, hasBar, test } satisfies Draft });
  }, [step, weight, adult, days, hasBar, test]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);
  const [busy, setBusy] = useState(false);

  const today = yerevanNow().ymd;
  const testDone = test.push != null && test.squat != null && test.plank != null;
  const steps = testDone
    ? placeFromTest(
        { date: today, push: test.push ?? 0, squat: test.squat ?? 0, plank: test.plank ?? 0, pullups: test.pullups },
        hasBar,
      )
    : null;

  async function finish() {
    if (!steps || weight == null || adult == null) return;
    setBusy(true);
    await db.transaction('rw', db.settings, db.tests, db.meta, async () => {
      await db.meta.delete('draft');
      await db.settings.put({
        key: 'me',
        weightKg: weight,
        adult,
        days,
        hasBar,
        gym: null,
        startDate: today,
        initialSteps: steps,
        pauses: [],
        budget: null,
        calTime: '17:00',
        lastBackupAt: null,
        backupNagAfter: null,
        sorenessShown: false,
      });
      await db.tests.add({
        date: today,
        push: test.push ?? 0,
        squat: test.squat ?? 0,
        plank: test.plank ?? 0,
        pullups: hasBar ? test.pullups : null,
      });
    });
    void askPersist();
  }

  const okWeight = weight != null && weight >= 25 && weight <= 250;

  return (
    <div className="screen" style={{ paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}>
      <div className="topbar">
        <h1>Подход</h1>
        <span className="small num">{step + 1} из 4</span>
      </div>

      {step === 0 && (
        <>
          <p className="sub">Личный тренер. Каждый день — одно действие. Данные остаются только на этом телефоне.</p>
          <div className="card">
            <div className="field">
              <label htmlFor="w">Вес, кг</label>
              <NumberInput id="w" decimal max={999} value={weight} onChange={setWeight} placeholder="например, 60" big />
              <span className="small">
                {weight != null && weight >= 10 && !okWeight ? 'Напиши от 25 до 250 кг.' : 'Нужен для нормы белка и для 3D-фигуры после скана.'}
              </span>
            </div>
            <div className="field">
              <span className="label">Мне уже 18</span>
              <Seg value={adult} onChange={setAdult} label="Мне уже 18" options={[{ value: true, label: 'Да' }, { value: false, label: 'Нет' }]} />
            </div>
          </div>
          <button className="btn primary block" disabled={!okWeight || adult == null} onClick={() => setStep(1)}>
            Дальше
          </button>
        </>
      )}

      {step === 1 && (
        <>
          <h2 className="h2-big">В какие дни тренируемся?</h2>
          <div className="card">
            <DayPicker days={days} onChange={setDays} />
          </div>
          <button className="btn primary block" disabled={!days.length} onClick={() => setStep(2)}>
            Дальше
          </button>
          <button className="btn quiet" onClick={() => setStep(0)}>Назад</button>
        </>
      )}

      {step === 2 && (
        <>
          <h2 className="h2-big">Короткий тест силы</h2>
          <div className="card">
            <div className="switch-row">
              <span>Есть турник дома или рядом?</span>
              <div style={{ width: 150 }}>
                <Seg value={hasBar} onChange={setHasBar} label="Турник" options={[{ value: true, label: 'Да' }, { value: false, label: 'Нет' }]} />
              </div>
            </div>
            <TestFields v={test} set={setTest} hasBar={hasBar} />
          </div>
          <button className="btn primary block" disabled={!testDone} onClick={() => setStep(3)}>
            Дальше
          </button>
          <button className="btn quiet" onClick={() => setStep(1)}>Назад</button>
        </>
      )}

      {step === 3 && steps && (
        <>
          <h2 className="h2-big">Твои стартовые ступени</h2>
          <div className="card">
            <div className="list">
              {HOME_CODES.map((c: HomeCode) => (
                <div className="list-item" key={c}>
                  <span className="badge" style={{ minWidth: 'calc(62px * var(--fs))', textAlign: 'center' }}>{HOME[c].area}</span>
                  <span className="grow title">{HOME[c].steps[steps[c] - 1].name}</span>
                  <span className="small num">{steps[c]}/{HOME[c].steps.length}</span>
                </div>
              ))}
            </div>
            <p className="small">Первый месяц — одни и те же 5 упражнений, по 2 подхода. Учим технику.</p>
          </div>
          <button className="btn primary block" disabled={busy} onClick={finish}>
            Поехали
          </button>
          <button className="btn quiet" onClick={() => setStep(2)}>Назад</button>
        </>
      )}
    </div>
  );
}
