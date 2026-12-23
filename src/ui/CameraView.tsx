// Окно камеры: видео, линии суставов поверх него и экраны «скачать», «разрешить», «не вышло».
import { useRef, type ReactNode, type Ref } from 'react';
import { CAMERA_MB } from '../camera/files';
import type { CameraState, Facing } from '../camera/useCamera';
import { BONES } from '../logic/pose/counter';
import type { Seen } from '../logic/pose/points';
import { Icon } from './kit';

/** Линии суставов. Точки, в которых распознаватель не уверен, не рисуем. */
export function drawBody(c: HTMLCanvasElement | null, s: Seen | null, good: boolean) {
  const g = c?.getContext('2d');
  if (!c || !g) return;
  const k = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(c.clientWidth * k);
  const h = Math.round(c.clientHeight * k);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  g.clearRect(0, 0, w, h);
  if (!s) return;
  const p = s.points;
  const ok = (i: number) => p[i].v > 0.45;
  g.lineCap = 'round';
  // Тёмная подложка: линии видно и на светлой стене, и на тёмной.
  for (const [color, width] of [['rgb(0 0 0 / 0.35)', 7], [good ? '#ffffff' : 'rgb(255 255 255 / 0.6)', 4]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width * k;
    g.beginPath();
    for (const [a, b] of BONES) {
      if (!ok(a) || !ok(b)) continue;
      g.moveTo(p[a].x * w, p[a].y * h);
      g.lineTo(p[b].x * w, p[b].y * h);
    }
    g.stroke();
  }
}

/** Линии, по которым меряет скан: видно, где именно. Координаты в долях кадра. */
export function drawRulers(c: HTMLCanvasElement | null, lines: [number, number, number, number][]) {
  const g = c?.getContext('2d');
  if (!c || !g) return;
  const k = Math.min(2, devicePixelRatio || 1);
  g.lineCap = 'round';
  for (const [color, width] of [['rgb(0 0 0 / 0.45)', 9], ['#ff8a50', 5]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width * k;
    g.beginPath();
    for (const [x1, y1, x2, y2] of lines) {
      g.moveTo(x1 * c.width, y1 * c.height);
      g.lineTo(x2 * c.width, y2 * c.height);
    }
    g.stroke();
  }
}

export function CameraBox(props: {
  video: Ref<HTMLVideoElement>;
  canvas: Ref<HTMLCanvasElement>;
  state: CameraState;
  /** Видео встало */
  stuck: boolean;
  aspect: number;
  facing: Facing;
  onFlip: () => void;
  onStart: () => void;
  /** Кнопка включения: своя надпись и «пока нельзя» */
  startLabel?: string;
  startOff?: boolean;
  /** Что показать до первого включения */
  intro: ReactNode;
  children?: ReactNode;
}) {
  const { state } = props;
  const live = state.s === 'live';
  const box = useRef<HTMLDivElement>(null);
  return (
    <div className={`cam${live ? ' live' : ''}`} ref={box} style={live ? { aspectRatio: props.aspect, maxWidth: `calc(var(--cam-h) * ${props.aspect})` } : undefined}>
      <video ref={props.video} className={props.facing === 'user' ? 'mirror' : ''} playsInline muted autoPlay hidden={!live} />
      <canvas ref={props.canvas} className={props.facing === 'user' ? 'mirror' : ''} hidden={!live} aria-hidden="true" />
      {live ? (
        <>
          <button className="cam-flip" onClick={props.onFlip} aria-label="Другая камера">
            <Icon name="flip" />
          </button>
          {props.stuck ? <p className="cam-say" role="alert">Видео остановилось. Нажми на экран</p> : props.children}
        </>
      ) : (
        <div className="cam-off">
          {state.s === 'off' && (
            <>
              {props.intro}
              <button className="btn primary big block" disabled={props.startOff} onClick={props.onStart}>{props.startLabel ?? 'Включить камеру'}</button>
            </>
          )}
          {state.s === 'loading' && (
            <>
              <p className="title">{state.p < 1 ? 'Скачиваю камеру' : 'Запускаю'}</p>
              <div className="cam-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.p * 100)} aria-label="Загрузка камеры">
                <i style={{ transform: `scaleX(${state.p})` }} />
              </div>
              <p className="small num">{state.p < 1 ? `${Math.round(state.p * CAMERA_MB)} из ${CAMERA_MB} МБ, только в первый раз` : 'Пара секунд'}</p>
            </>
          )}
          {state.s === 'asking' && <p className="title">Нажми «Разрешить», чтобы включить камеру</p>}
          {state.s === 'error' && (
            <>
              <p role="alert">{state.text}</p>
              <button className="btn primary big block" onClick={props.onStart}>Попробовать ещё раз</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
