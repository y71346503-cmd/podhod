// Твоё тело: 3D-фигура по скану и осторожный прогноз, как изменятся мышцы от выбранных упражнений.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Settings } from '../db/db';
import { formatShort } from '../logic/dates';
import { believable, MONTHS, MOVE_IDS, MOVES, PROGRAM, progress, range, shapeOf, yearGrowth, type MoveId, type Shape } from '../logic/future';
import type { Load } from '../logic/muscles';
import { PART_RU, PARTS, type Part, type Scan } from '../logic/pose/scan';
import type { Measure } from '../logic/report';
import { plural } from '../logic/summary';
import { poseSupported } from '../camera/engine';
import { has3D } from './Athlete';
import { Icon, Seg, Sheet } from './kit';

/** Во сколько раз больше станет обхват за год. */
export type Ratios = Record<Part, number>;

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const cm = (n: number) => String(n).replace('.', ',');
export const bodyShape = (scan: Scan, settings: Settings) => shapeOf(scan, settings);

/** Фигура человека: поворачивается пальцем. k — доля годового прироста мышц. */
type Focus = 'all' | 'top' | 'legs';

export function Body3D({ shape, grow, k = 0, focus = 'all', label, still, onReady, onFail }: { shape?: Shape; grow?: Load; k?: number; /** Что показать крупно */ focus?: Focus; label: string; still?: boolean; onReady?: (r: Ratios) => void; onFail?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(() => !has3D());
  const [built, setBuilt] = useState(false);
  const live = useRef<{ mesh: unknown; look: (k: number, part: Focus) => void; dispose: () => void } | null>(null);
  const at = useRef({ k, focus });
  const ready = useRef(onReady);
  ready.current = onReady;
  const lost = useRef(onFail);
  lost.current = onFail;
  const shapeKey = shape ? JSON.stringify(shape) : '';
  const growKey = grow ? JSON.stringify(grow) : '';

  useEffect(
    () => () => {
      live.current?.dispose();
      live.current = null;
    },
    [],
  );

  useEffect(() => {
    if (failed) lost.current?.();
  }, [failed]);

  useEffect(() => {
    if (failed) return;
    let dead = false;
    void (async () => {
      const m = await import('../three/stage');
      if (!(await m.open())) throw new Error('3D');
      // Лепка занимает доли секунды: сначала пусть нарисуется экран.
      await new Promise((r) => setTimeout(r, 30));
      if (dead || !ref.current) return;
      const b = m.buildBody(shapeKey ? (JSON.parse(shapeKey) as Shape) : undefined, growKey ? (JSON.parse(growKey) as Load) : undefined);
      if (!b) throw new Error('3D');
      const look = { mesh: b.mesh, k: at.current.k, part: at.current.focus };
      let handle = live.current;
      if (!handle) {
        const v = m.mount(ref.current, { id: 'stand', hot: {}, yaw: 0.45, body: look, animate: false, interactive: !still, onFail: () => setFailed(true) });
        if (!v) throw new Error('3D');
        handle = live.current = { mesh: b.mesh, look: () => {}, dispose: () => v.dispose() };
        handle.look = (x, part) => v.look({ mesh: (live.current?.mesh ?? b.mesh) as typeof b.mesh, k: x, part });
      }
      handle.mesh = b.mesh;
      handle.look(at.current.k, at.current.focus);
      setBuilt(true);
      ready.current?.(Object.fromEntries(PARTS.map((p) => [p, b.then[p] / b.now[p]])) as Ratios);
    })().catch(() => {
      if (!dead) setFailed(true);
    });
    return () => {
      dead = true;
    };
  }, [shapeKey, growKey, still, failed]);

  useEffect(() => {
    at.current = { k, focus };
    live.current?.look(k, focus);
  }, [k, focus]);

  if (failed) return <p className="note">3D сейчас не запустилось, поэтому фигуры нет. Размеры на месте.</p>;
  return (
    <span className="body-wrap">
      <canvas ref={ref} className={`athlete a3d body3d${still ? '' : ' turn'}`} role="img" aria-label={label} />
      {!built && <span className="body-wait small">Собираю фигуру…</span>}
    </span>
  );
}

const when = (m: number) => (m === 0 ? 'Сейчас' : m === 1 ? 'Через месяц' : m === 12 ? 'Через год' : `Через ${m} ${plural(m, ['месяц', 'месяца', 'месяцев'])}`);

/** «Рука и бедро», «Рука, бедро и голень» */
const partList = (ks: Part[]) => {
  const xs = ks.map((k) => PART_RU[k].split(',')[0]).map((x, i) => (i ? x.toLowerCase() : x));
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} и ${xs.at(-1)}`;
};
/** Почему у части размеров стоит «≈». */
export function RoughNote({ scan }: { scan: Scan }) {
  if (!scan.rough?.length) return null;
  return <p className="note">{scan.rough.length === PARTS.length ? 'Все размеры примерные' : `${partList(scan.rough)}: примерно`}. Помешала одежда или ошиблась камера, поэтому я учёл твои рост и вес. Точнее будет скан в облегающей одежде.</p>;
}

const FOCUS: [Focus, string][] = [['all', 'Всё'], ['top', 'Верх'], ['legs', 'Ноги']];

export function BodySheet({ settings, measures, onScan, onClose }: { settings: Settings; measures: Measure[]; onScan: () => void; onClose: () => void }) {
  const scans = useMemo(() => measures.filter((m): m is Measure & { scan: Scan } => m.scan != null), [measures]);
  /** null — самый новый скан: сразу после сохранения он доезжает из базы уже при открытом экране. */
  const [pick, setPick] = useState<string | null>(null);
  const shown = scans.find((s) => s.date === pick) ?? scans.at(-1);
  const scan = shown?.scan;
  const newest = shown === scans.at(-1);
  const [moves, setMoves] = useState<MoveId[]>(PROGRAM);
  const [perWeek, setPerWeek] = useState(() => Math.min(5, Math.max(1, settings.days.length || 3)));
  const [month, setMonth] = useState(0);
  const [triple, setTriple] = useState(false);
  const [focus, setFocus] = useState<Focus>('all');
  const [ratio, setRatio] = useState<Ratios | null>(null);
  /** Прогноз считается по самой фигуре: нет 3D — нет и прогноза. */
  const [flat, setFlat] = useState(false);
  const raf = useRef(0);
  const played = useRef(false);

  const shape = useMemo(() => (scan ? bodyShape(scan, settings) : undefined), [scan, settings]);
  /** Размеры для списка: рукав вместо руки здесь уже поправлен. */
  const sizes = useMemo(() => (scan ? believable(scan, settings) : undefined), [scan, settings]);
  const grow = useMemo(() => yearGrowth(moves, perWeek), [moves, perWeek]);
  const m = Math.round(month);
  const latest = newest && !flat;

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /** Первый раз фигура сама показывает полгода вперёд. */
  function ready(r: Ratios) {
    setRatio(r);
    if (played.current) return;
    played.current = true;
    if (reduceMotion()) return setMonth(6);
    const from = performance.now() + 500;
    const tick = (t: number) => {
      const x = Math.min(1, Math.max(0, (t - from) / 1600));
      setMonth(6 * x * x * (3 - 2 * x));
      if (x < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  function toggle(id: MoveId) {
    setMoves((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));
  }

  const about = (p: Part) => (sizes?.rough?.includes(p) ? '≈ ' : '');
  const rows = sizes && ratio ? PARTS.map((p) => ({ p, now: sizes[p], next: range(sizes[p], ratio[p], m) })) : [];
  const same = rows.filter((r) => !r.next).map((r) => PART_RU[r.p].split(',')[0].toLowerCase());
  const isProgram = moves.length === PROGRAM.length && PROGRAM.every((x) => moves.includes(x));

  return (
    <Sheet title="Твоё тело" onClose={onClose} full>
      <div className="body-top">
        <Body3D shape={shape} grow={grow} focus={focus} k={latest ? progress(month) * (triple ? 3 : 1) : 0} onReady={ready} onFail={() => setFlat(true)} label={scan ? `Твоя фигура: ${newest ? when(m).toLowerCase() : 'прошлый скан'}` : 'Пример фигуры'} />
        {!flat && (
          <div className="body-side" role="group" aria-label="Что показать">
            {FOCUS.map(([id, name]) => (
              <button key={id} className="btn chip" aria-pressed={focus === id} onClick={() => setFocus(id)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {latest && (
          <>
            <div className="row between">
              <span className="title" aria-live="polite">{when(m)}</span>
              <button className="btn chip" aria-pressed={triple} onClick={() => setTriple((v) => !v)}>
                Разница ×3
              </button>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={MONTHS}
              step={1}
              value={m}
              aria-label="Сколько месяцев тренироваться"
              aria-valuetext={when(m)}
              style={{ '--at': `${(month / MONTHS) * 100}%` } as React.CSSProperties}
              onChange={(e) => {
                cancelAnimationFrame(raf.current);
                setMonth(Number(e.target.value));
              }}
            />
          </>
        )}
      </div>

      {scans.length > 1 && (
        <div className="row wrap own-pick" role="group" aria-label="Какой скан показать">
          {scans.slice(-4).map((s) => (
            <button key={s.date} className="btn chip" aria-pressed={s === shown} onClick={() => setPick(s.date)}>
              {formatShort(s.date)}
            </button>
          ))}
        </div>
      )}

      {!scan && (
        <div className="card">
          <p>Это пример, а не ты. Камера снимет размеры секунд за десять, и здесь будет твоя фигура.</p>
          {poseSupported() && (
            <button className="btn primary block nowrap" onClick={onScan}>
              <Icon name="camera" size={22} /> Сканировать
            </button>
          )}
        </div>
      )}

      {sizes && (
        <div className="card">
          {rows.length === 0 || !latest || m === 0
            ? PARTS.map((p) => (
                <div className="row between" key={p}>
                  <span>{PART_RU[p]}</span>
                  <span className="num nowrap">{about(p)}{cm(sizes[p])} см</span>
                </div>
              ))
            : rows
                .filter((r) => r.next)
                .map(({ p, now, next }) => (
                  <div className="row between wrap grow-row" key={p}>
                    <span>{PART_RU[p]}</span>
                    <span className="num nowrap">
                      {about(p)}{cm(now)} → <b>{cm(next![0])}–{cm(next![1])}</b> см
                    </span>
                  </div>
                ))}
          {latest && m > 0 && same.length > 0 && <p className="small">Почти не изменится: {same.join(', ')}.</p>}
          <RoughNote scan={sizes} />
        </div>
      )}
      {latest && (
        <p className="small">
          {moves.length === 0 ? 'Выбери упражнения ниже, и фигура покажет, что изменится.' : 'Красным — мышцы, которые вырастут. Настоящая разница небольшая: «Разница ×3» увеличит её, чтобы рассмотреть.'}
        </p>
      )}

      {latest && (
        <>
          <div className="card">
            <div className="row between wrap">
              <h2>Что делать</h2>
              {!isProgram && (
                <button className="btn ghost" onClick={() => setMoves(PROGRAM)}>
                  Как в программе
                </button>
              )}
            </div>
            <div className="row wrap own-pick" role="group" aria-label="Упражнения">
              {MOVE_IDS.map((id) => (
                <button key={id} className="btn chip" aria-pressed={moves.includes(id)} onClick={() => toggle(id)}>
                  {MOVES[id].name}
                </button>
              ))}
            </div>
            <p className="label">Раз в неделю, по 3 подхода</p>
            <Seg label="Раз в неделю" value={perWeek} onChange={setPerWeek} options={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} />
          </div>
          <p className="small">
            Это примерная картинка, а не обещание. Она считает, что ты занимаешься без долгих перерывов и понемногу усложняешь упражнения. Показаны только мышцы, без веса. Многое решают сон, еда и возраст: если ты ещё растёшь, размеры
            изменятся и сами.
          </p>
        </>
      )}
    </Sheet>
  );
}
