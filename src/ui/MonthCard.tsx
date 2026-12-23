// Календарь месяца: дни с тренировкой и прогулкой. Пропуски ничем не отмечаются.
import { useState } from 'react';
import type { YMD } from '../logic/dates';
import { ownUnit, ownTotal, type OwnLog } from '../logic/own';
import type { Walk, WorkoutLog } from '../logic/program';
import { MONTHS_RU, monthGrid, plural, REPS, SETS, shiftMonth, totals, WORKOUTS } from '../logic/summary';
import { Icon } from './kit';

const WD = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

/** Для экранного диктора: «Тренировки: 21, 23.» */
function daysText(title: string, days: Set<YMD>, prefix: string): string {
  const xs = [...days].filter((d) => d.startsWith(prefix)).sort().map((d) => Number(d.slice(8)));
  return xs.length ? `${title}: ${xs.join(', ')}.` : '';
}

export function MonthCard({ workouts, walks, own, today }: { workouts: WorkoutLog[]; walks: Walk[]; own: OwnLog[]; today: YMD }) {
  const [ym, setYm] = useState<[number, number]>(() => [Number(today.slice(0, 4)), Number(today.slice(5, 7))]);
  const [y, m] = ym;
  const prefix = `${y}-${String(m).padStart(2, '0')}`;
  const trained = new Set(workouts.map((w) => w.date));
  const walked = new Set(walks.map((w) => w.date));
  const self = new Set(own.map((o) => o.date));
  const ownReps = own.filter((o) => o.date.startsWith(prefix) && ownUnit(o) === 'reps').reduce((s, o) => s + ownTotal(o), 0);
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
      <p className="sr-only">
        {daysText('Тренировки', trained, prefix)} {daysText('Сделал сам', self, prefix)} {daysText('Прогулки', walked, prefix)}
      </p>
      <div className="month" aria-hidden="true">
        {WD.map((d) => (
          <span key={d} className="month-wd">{d}</span>
        ))}
        {monthGrid(y, m).flat().map((d, i) =>
          d ? (
            <span
              key={d}
              className={`month-day num${trained.has(d) ? ' on' : self.has(d) ? ' own' : ''}${d === today ? ' today' : ''}`}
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
        {self.size > 0 && <span><i className="legend-dot own" /> своё</span>}
        <span><i className="legend-dot walk" /> прогулка</span>
      </div>
      <p className="small num">
        {t.workouts
          ? `За месяц: ${t.workouts} ${plural(t.workouts, WORKOUTS)}, ${t.sets} ${plural(t.sets, SETS)}, ${t.reps} ${plural(t.reps, REPS)}${t.minutes ? `, ${t.minutes} мин` : ''}.`
          : 'В этом месяце тренировок пока нет.'}
        {ownReps ? ` Сам: ${ownReps} ${plural(ownReps, REPS)}.` : ''}
        {all.workouts > t.workouts ? ` Всего: ${all.workouts} ${plural(all.workouts, WORKOUTS)}.` : ''}
      </p>
    </div>
  );
}
