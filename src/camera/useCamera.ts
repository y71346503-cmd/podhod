// Камера телефона и распознаватель вместе: разрешение, загрузка файлов, кадры, понятные ошибки.
// Видео живёт только на экране: ни один кадр не сохраняется и не отправляется.
import { useCallback, useEffect, useRef, useState } from 'react';
import { forgetPose, openPose, poseSupported, type Frame, type PoseEngine } from './engine';

export type CameraState = { s: 'off' } | { s: 'loading'; p: number } | { s: 'asking' } | { s: 'live' } | { s: 'error'; text: string };
export type Facing = 'user' | 'environment';

export const OLD_PHONE = 'Камере нужна iOS 16.4 или новее. Остальное в приложении работает как обычно.';

function why(e: unknown): string {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Телефон не дал доступ к камере. Попробуй ещё раз и нажми «Разрешить». Если вопрос не появляется: Настройки → Приложения → Safari → Камера → Спрашивать.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Не нашёл камеру на этом устройстве.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Камера занята другим приложением. Закрой его и попробуй ещё раз.';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Нет интернета. Он нужен один раз, чтобы скачать камеру, дальше она работает и без него.';
  return 'Камера не запустилась. Проверь интернет и попробуй ещё раз.';
}

/** Высота картинки, которую смотрит распознаватель: крупнее ему не нужно, а телефон греется меньше. */
const SIDE = 480;
/** Столько ошибок распознавания подряд — это уже не случайность. */
const FAILS = 8;
/** Столько миллисекунд без новых кадров — видео встало. */
const STUCK_MS = 4000;

export interface Shown {
  /** Ширина кадра к высоте */
  aspect: number;
}

export function useCamera(onFrame: (f: Frame | null, at: number, shown: Shown) => void, opts: { facing: Facing; mask?: boolean }) {
  const [state, setState] = useState<CameraState>({ s: 'off' });
  const [aspect, setAspect] = useState(3 / 4);
  /** Камера включена, а кадры не идут: iPhone иногда ждёт касания, чтобы запустить видео. */
  const [stuck, setStuck] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onFrame);
  const mask = useRef(!!opts.mask);
  useEffect(() => {
    cb.current = onFrame;
    mask.current = !!opts.mask;
  });
  const stream = useRef<MediaStream | null>(null);
  const engine = useRef<PoseEngine | null>(null);
  const run = useRef(0);
  const abort = useRef<AbortController | null>(null);

  const drop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    run.current++;
    abort.current?.abort();
    drop();
    setState({ s: 'off' });
  }, [drop]);

  const start = useCallback(
    async (facing: Facing) => {
      const me = ++run.current;
      const alive = () => run.current === me;
      drop();
      if (!poseSupported()) return setState({ s: 'error', text: OLD_PHONE });
      try {
        if (!engine.current) {
          abort.current?.abort();
          abort.current = new AbortController();
          setState({ s: 'loading', p: 0 });
          engine.current = await openPose((p) => alive() && setState({ s: 'loading', p }), abort.current.signal);
          if (!alive()) return;
        }
        setState({ s: 'asking' });
        const st = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        });
        if (!alive()) return st.getTracks().forEach((t) => t.stop());
        stream.current = st;
        // Звонок или другое приложение забрали камеру — берём её снова.
        st.getVideoTracks()[0]?.addEventListener('ended', () => alive() && void start(facing));
        setState({ s: 'live' });
      } catch (e) {
        if (!alive()) return;
        drop();
        setState({ s: 'error', text: why(e) });
      }
    },
    [drop],
  );

  // Экран закрыли — камера гаснет сразу.
  useEffect(
    () => () => {
      run.current++;
      abort.current?.abort();
      drop();
    },
    [drop],
  );

  const live = state.s === 'live';
  useEffect(() => {
    const v = video.current;
    const eng = engine.current;
    if (!live || !v || !stream.current || !eng) return;
    v.srcObject = stream.current;
    const play = () => void v.play().catch(() => {});
    play();
    let fresh = performance.now();
    let fails = 0;
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      fresh = performance.now();
      play();
    };
    document.addEventListener('visibilitychange', wake);
    document.addEventListener('pointerdown', play);
    const watch = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const late = performance.now() - fresh > STUCK_MS;
      setStuck(late);
      if (late) play();
    }, 1000);
    const grab = document.createElement('canvas');
    const g = grab.getContext('2d', { alpha: false });
    let raf = 0;
    let next = 0;
    let seen = -1;
    let cost = 30;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (!g || now < next || v.readyState < 2 || !v.videoWidth || v.currentTime === seen) return;
      seen = v.currentTime;
      const k = SIDE / Math.max(v.videoWidth, v.videoHeight);
      const w = Math.round(v.videoWidth * k);
      const h = Math.round(v.videoHeight * k);
      if (grab.width !== w || grab.height !== h) {
        grab.width = w;
        grab.height = h;
        setAspect(w / h);
      }
      g.drawImage(v, 0, 0, w, h);
      let f: Frame | null;
      try {
        f = eng.detect(grab, now, mask.current);
        fails = 0;
      } catch {
        // Раньше такая ошибка просто повторялась на каждом кадре, а человек стоял и ждал.
        if (++fails < FAILS) return;
        engine.current = null;
        forgetPose();
        run.current++;
        drop();
        setState({ s: 'error', text: 'Распознавание сбилось. Попробуй ещё раз, а если не поможет, закрой приложение свайпом и открой снова.' });
        return;
      }
      fresh = performance.now();
      // Редкая заминка видеокарты не должна замедлять весь счёт.
      cost += (Math.min(performance.now() - now, cost * 2 + 10) - cost) * 0.1;
      // Не чаще 15 раз в секунду и с передышкой: иначе кнопки начнут залипать, а телефон греться.
      next = now + Math.min(250, Math.max(66, cost * 1.7));
      cb.current(f, now, { aspect: w / h });
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(watch);
      setStuck(false);
      document.removeEventListener('visibilitychange', wake);
      document.removeEventListener('pointerdown', play);
    };
  }, [live, drop]);

  return { video, state, start, stop, aspect, stuck };
}
