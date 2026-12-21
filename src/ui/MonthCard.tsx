// Календарь месяца: дни с тренировкой и прогулкой. Пропуски ничем не отмечаются.
import { useState } from 'react';
import type { YMD } from '../logic/dates';
import type { Walk, WorkoutLog } from '../logic/program';
import { MONTHS_RU, monthGrid, plural, REPS, SETS, shiftMonth, totals, WORKOUTS } from '../logic/summary';
import { Icon } from './kit';

const WD = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

export function MonthCard({ workouts, walks, today }: { workouts: WorkoutLog[]; walks: Walk[]; today: YMD }) {
  const [ym, setYm] = useState<[number, number]>(() => [Number(today.slice(0, 4)), Number(today.slice(5, 7))]);
  const [y, m] = ym;
  const prefix = `${y}-${String(m).padStart(2, '0')}`;
  const trained = new Set(workouts.map((w) => w.date));
  const walked = new Set(walks.map((w) => w.date));
  const inMonth = workouts.filter((w) => w.date.startsWith(prefix));
  const t = totals(inMonth);
  const all = totals(workouts);
  const isNow = prefix === today.slice(0, 7);
  return (
    <div className="card">
      <div className="row between">
        <button className="icon-btn" onClick={() => setYm(shiftMonth(y, m, -1))} aria-label="Прошлый месяц">
          <Icon name="back" />
        </button>
        <h2>
          {MONTHS_RU[m - 1]} {y}
        </h2>
        <button className="icon-btn" onClick={() => setYm(shiftMonth(y, m, 1))} aria-label="Следующий месяц" disabled={isNow}>
          <Icon name="next" />
        </button>
      </div>
      <div className="month" role="grid" aria-label="Дни с тренировками">
        {WD.map((d) => (
          <span key={d} className="month-wd">{d}</span>
        ))}
        {monthGrid(y, m).flat().map((d, i) =>
          d ? (
            <span
              key={d}
              className={`month-day num${trained.has(d) ? ' on' : ''}${d === today ? ' today' : ''}`}
              aria-label={`${Number(d.slice(8))}${trained.has(d) ? ', тренировка' : ''}${walked.has(d) ? ', прогулка' : ''}`}
            >
              {Number(d.slice(8))}
              {walked.has(d) && <i className="walk-dot" />}
            </span>
          ) : (
            <span key={`e${i}`} />
          ),
        )}
      </div>
      <div className="row wrap small" style={{ gap: 14 }}>
        <span><i className="legend-dot on" /> тренировка</span>
        <span><i className="legend-dot walk" /> прогулка</span>
      </div>
      <p className="small num">
        {t.workouts
          ? `За месяц: ${t.workouts} ${plural(t.workouts, WORKOUTS)}, ${t.sets} ${plural(t.sets, SETS)}, ${t.reps} ${plural(t.reps, REPS)}${t.minutes ? `, ${t.minutes} мин` : ''}.`
          : 'В этом месяце тренировок пока нет.'}
        {all.workouts > t.workouts ? ` Всего: ${all.workouts} ${plural(all.workouts, WORKOUTS)}.` : ''}
      </p>
    </div>
  );
}
