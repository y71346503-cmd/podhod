// Карточка упражнения: анимация, мышцы, техника, ошибки, дыхание и лестница ступеней.
import { useState } from 'react';
import { GYM, HOME, exArea, exName, isGym, stepDef, type ExId } from '../logic/exercises';
import { exLoad } from '../logic/muscles';
import { MUSCLE_RU, TECH } from '../logic/technique';
import { Athlete } from './Athlete';
import { Sheet } from './kit';
import { MuscleMap } from './MuscleMap';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ExerciseSheet({ ex, step, onClose }: { ex: ExId; step?: number; onClose: () => void }) {
  const [view, setView] = useState(step ?? 1);
  const gym = isGym(ex);
  const def = gym ? null : stepDef(ex, view);
  const scheme = gym ? GYM[ex].scheme : def!.scheme;
  const name = exName(ex, gym ? undefined : view);
  const t = scheme === 'warmup' ? null : TECH[scheme];
  return (
    <Sheet title={name} onClose={onClose}>
      <Athlete id={scheme} label={name} />
      <p className="small turn-hint">Потяни в сторону, чтобы повернуть</p>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="badge">{exArea(ex)}</span>
        {def?.perSide && <span className="badge quiet">на каждую сторону</span>}
        {def?.hold && <span className="badge quiet">держать {def.hold} секунд</span>}
      </div>
      {t && (
        <>
          <div className="card tight">
            <h3 className="section-title">Мышцы</h3>
            <div className="muscles">
              <MuscleMap load={exLoad(scheme)} />
              <div className="stack" style={{ gap: 6 }}>
                <p className="small">
                  <span className="mm-dot main" />
                  <strong>{cap(t.main.map((m) => MUSCLE_RU[m]).join(', '))}</strong>
                </p>
                {t.also.length > 0 && (
                  <p className="small">
                    <span className="mm-dot also" />
                    {cap(t.also.map((m) => MUSCLE_RU[m]).join(', '))}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="card tight">
            <h3 className="section-title">Как делать</h3>
            <ol className="how">
              {t.how.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
          </div>
          <div className="card tight">
            <h3 className="section-title">Частые ошибки</h3>
            <ul className="mistakes">
              {t.mistakes.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            <p className="small" style={{ marginTop: 6 }}>
              <strong>Дыхание:</strong> {t.breath.charAt(0).toLowerCase() + t.breath.slice(1)}
            </p>
          </div>
        </>
      )}
      {!gym && (
        <div className="card tight">
          <h3 className="section-title">Ступени</h3>
          <p className="small">Когда станет легко, программа сама переведёт на следующую.</p>
          <div className="list">
            {HOME[ex].steps.map((s, i) => (
              <button
                key={s.name}
                className={`list-item plain ladder${view === i + 1 ? ' sel' : ''}`}
                onClick={(e) => {
                  setView(i + 1);
                  // Анимация новой ступени наверху — показываем её сразу.
                  e.currentTarget.closest('.sheet-body')?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                aria-pressed={view === i + 1}
              >
                <span className="ladder-n num">{i + 1}</span>
                <span className="grow">{s.name}</span>
                {step === i + 1 && <span className="small">сейчас</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
