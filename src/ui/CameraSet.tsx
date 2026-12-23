// Подход с камерой: считает повторы или секунды планки, подсказывает голосом и сам заканчивает, когда ты закончил.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MB, cameraSaved } from '../camera/files';
import { useCamera, type Facing, type Shown } from '../camera/useCamera';
import type { SchemeId } from '../logic/exercises';
import { cameraHolds, cameraPlace, cameraPose, PlankTimer, RepCounter, whole, type Tick } from '../logic/pose/counter';
import type { Seen } from '../logic/pose/points';
import { plural, REPS, SECS } from '../logic/summary';
import { CameraBox, drawBody } from './CameraView';
import { beep, speak } from './device';

/** Столько без движения — значит, подход закончен */
const REST_MS = 12_000;
/** Столько не видно человека — значит, он ушёл */
const GONE_MS = 6000;
const HINT_SHOW_MS = 3500;

export interface CameraResult {
  /** Повторы (на одну сторону, если упражнение на каждую) или секунды */
  n: number;
}

export function CameraSet({ id, name, target, perSide, onDone, onCancel }: { id: SchemeId; name: string; /** null — без цели: считаем, сколько получится */ target: number | null; perSide: boolean; onDone: (r: CameraResult) => void; onCancel: () => void }) {
  const hold = cameraHolds(id);
  // Сплит-присед делают сначала одной ногой, потом другой; выпады назад — по очереди.
  const legs = id === 'splitSquat';
  const goal = target == null ? null : perSide && !legs ? target * 2 : target;

  const [facing, setFacing] = useState<Facing>('user');
  const [view, setView] = useState<{ count: number; stage: Tick['stage']; seen: 'no' | 'part' | 'yes' }>({ count: 0, stage: 'look', seen: 'no' });
  const [hint, setHint] = useState<string | null>(null);
  const [leg, setLeg] = useState<1 | 2>(1);

  const make = useCallback(() => (hold ? new PlankTimer() : new RepCounter(id)), [hold, id]);
  const counter = useRef<RepCounter | PlankTimer | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLElement>(null);
  const moved = useRef(0);
  const seenAt = useRef(0);
  const hintAt = useRef(0);
  const said = useRef({ half: false, goal: false });
  const first = useRef<number | null>(null);
  const over = useRef(false);
  const tens = useRef(0);

  /** Сколько записать: на каждую сторону, как в плане. */
  const total = (count: number) => (hold ? count : legs ? (first.current == null ? count : Math.min(first.current, count) || Math.max(first.current, count)) : perSide ? Math.floor(count / 2) : count);

  function finish(count: number, byItself: boolean) {
    if (over.current) return;
    const n = total(count);
    over.current = true;
    cam.stop();
    if (!n) return onCancel();
    if (byItself) {
      beep();
      speak(`Подход закончен. ${n}.`);
    }
    onDone({ n });
  }

  function otherLeg(count: number) {
    first.current = count;
    counter.current = make();
    said.current = { half: false, goal: false };
    setLeg(2);
    setView((v) => ({ ...v, count: 0, stage: 'look' }));
    speak('Теперь другая нога.');
  }

  function onFrame(s: Seen | null, at: number, shown: Shown) {
    if (over.current) return;
    counter.current ??= make();
    const c = counter.current;
    c.aspect = shown.aspect;
    const k = c.push(s, at);
    const full = !!s && whole(s, id);
    if (full) seenAt.current = at;
    if (k.stage === 'ready') {
      moved.current = at;
      speak(hold ? 'Старт!' : 'Вижу тебя. Начинай.');
    }
    if (k.rep || k.depth > 0.35) moved.current = at;

    // Голос: счёт важнее подсказки, поэтому подсказка идёт вместо числа, а не поверх него.
    if (k.hint) {
      setHint(k.hint);
      hintAt.current = at;
      speak(k.hint);
    } else if (hintAt.current && at - hintAt.current > HINT_SHOW_MS) {
      hintAt.current = 0;
      setHint(null);
    }
    if (hold) {
      if (target == null) {
        // Тест: называем каждые десять секунд.
        const ten = Math.floor(k.count / 10) * 10;
        if (ten > tens.current) {
          tens.current = ten;
          speak(String(ten));
        }
      } else if (!said.current.half && target >= 20 && k.count >= Math.floor(target / 2)) {
        said.current.half = true;
        speak('Половина.');
      }
      if (target != null && !said.current.goal && k.count >= target) {
        said.current.goal = true;
        beep();
        speak('Время! Можно опускаться.');
      }
    } else if (k.rep) {
      if (k.count === goal) {
        beep();
        if (legs && leg === 1) return otherLeg(k.count);
        speak(`${k.count}. Цель!`);
      } else if (!k.hint) speak(String(k.count));
    }

    drawBody(canvas.current, s, k.stage === 'go' || k.stage === 'ready');
    if (bar.current) bar.current.style.transform = `scaleY(${k.depth.toFixed(3)})`;
    const stage = k.stage === 'ready' ? 'go' : k.stage;
    const seen = full ? 'yes' : s ? 'part' : 'no';
    setView((v) => (v.count === k.count && v.stage === stage && v.seen === seen ? v : { count: k.count, stage, seen }));

    if (hold) {
      if ((c as PlankTimer).ended) finish(k.count, true);
    } else if (k.count && ((k.stage === 'go' && at - moved.current > REST_MS) || at - seenAt.current > GONE_MS)) {
      if (legs && first.current == null) otherLeg(k.count);
      else finish(k.count, true);
    } else if (first.current != null && !k.count && at - Math.max(seenAt.current, moved.current) > 30_000) finish(0, true);
  }

  const cam = useCamera(onFrame, { facing });
  const { start } = cam;

  // Камера уже скачана — включаем сразу: человек только что нажал «Считать камерой».
  useEffect(() => {
    let on = true;
    void cameraSaved().then((ok) => on && ok && void start('user'));
    return () => {
      on = false;
    };
  }, [start]);

  function flip() {
    const next = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    void start(next);
  }

  const { count, stage, seen } = view;
  const going = stage === 'go';
  const status = going ? null : seen === 'no' ? 'Не вижу тебя. Отойди на 2–3 метра' : seen === 'part' ? 'Отойди дальше: видно не целиком' : cameraPose(id);
  const live = cam.state.s === 'live';

  return (
    <>
      <h1 className="ex-title center h2-big">{name}</h1>
      <CameraBox
        video={cam.video}
        canvas={canvas}
        state={cam.state} stuck={cam.stuck}
        aspect={cam.aspect}
        facing={facing}
        onFlip={flip}
        onStart={() => void start(facing)}
        intro={
          <>
            <p className="title">Камера {hold ? 'засечёт время' : 'посчитает повторы'} и подскажет по технике</p>
            <ul className="cues">
              <li>{cameraPlace(id)}</li>
              <li>Видео не сохраняется и никуда не уходит с телефона</li>
              <li>Один раз скачает {CAMERA_MB} МБ, лучше через Wi-Fi</li>
            </ul>
          </>
        }
      >
        <div className="cam-count" aria-live="polite">
          <b className="num">{count}</b>
          <span className="num">{hold ? (target == null ? plural(count, SECS) : `из ${target} секунд`) : goal == null ? plural(count, REPS) : `из ${goal}`}</span>
          {legs && <span className="num">нога {leg} из 2</span>}
        </div>
        {!hold && (
          <div className="cam-depth" aria-hidden="true">
            <i ref={bar} style={{ transform: 'scaleY(0)' }} />
          </div>
        )}
        {(status || hint) && (
          <p className={`cam-say${hint && going ? ' hint' : ''}`} role="status">
            {going ? hint : status}
          </p>
        )}
      </CameraBox>
      {live && !going && !count && <p className="small center">{cameraPlace(id)}</p>}
      <div className="bottom-actions">
        {live && (
          <button className="btn primary big block" onClick={() => (legs && leg === 1 && count > 0 ? otherLeg(count) : finish(count, false))} disabled={!count && !first.current}>
            {legs && leg === 1 ? 'Другая нога' : 'Закончить подход'}
          </button>
        )}
        <button
          className="btn quiet"
          onClick={() => {
            over.current = true;
            cam.stop();
            onCancel();
          }}
        >
          Без камеры
        </button>
      </div>
    </>
  );
}
