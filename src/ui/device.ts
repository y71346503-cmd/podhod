// Звук, экран без сна и «сейчас». Вибрации нет: на iPhone в веб-приложениях она не работает.
import { useEffect, useState } from 'react';
import { yerevanNow } from '../logic/dates';

let ctx: AudioContext | null = null;

/** Вызывать из нажатия «Начать»: iPhone разрешает звук только после касания. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state !== 'running') void ctx.resume();
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* без звука тоже работаем */
  }
}

let voiceReady = false;

/** На каждом нажатии: вернуть звук, если страница открылась заново или его прервал звонок. */
export function wakeSound() {
  if (!ctx || ctx.state !== 'running') unlockAudio();
  if (!voiceReady) unlockVoice();
}

export function beep() {
  if (!ctx) return;
  try {
    if (ctx.state !== 'running') void ctx.resume();
    const t0 = ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = t0 + i * 0.28;
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.25);
    }
  } catch {
    /* ничего */
  }
}

// ---------- Голос тренера ----------
// Голос встроен в телефон и работает без интернета, если в системе есть русский голос.
let voiceOn = true;
let ruVoice: SpeechSynthesisVoice | null | undefined;
const synth = () => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);

export function setVoice(on: boolean) {
  voiceOn = on;
  if (!on) synth()?.cancel();
}

function pickVoice(): SpeechSynthesisVoice | null | undefined {
  const vs = synth()?.getVoices() ?? [];
  if (!vs.length) return undefined; // список ещё не загрузился
  return vs.find((v) => v.lang?.toLowerCase().startsWith('ru')) ?? null;
}

/** Есть ли русский голос: true, false или null — пока неизвестно. */
export function hasRussianVoice(): boolean | null {
  const v = pickVoice();
  return v === undefined ? null : v !== null;
}

/** Вызывать из нажатия: iPhone разрешает речь только после касания. */
export function unlockVoice() {
  const s = synth();
  if (!s) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    s.speak(u);
    voiceReady = true;
  } catch {
    /* без голоса тоже работаем */
  }
}

export const hush = () => synth()?.cancel();

export function speak(text: string) {
  const s = synth();
  if (!voiceOn || !s) return;
  try {
    if (!ruVoice) ruVoice = pickVoice();
    if (ruVoice === null) return; // нет русского голоса — молчим, чем читать с акцентом
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU';
    if (ruVoice) u.voice = ruVoice;
    u.rate = 1.02;
    s.speak(u);
  } catch {
    /* ничего */
  }
}

// ---------- Экран не гаснет во время тренировки ----------
interface Lock {
  released: boolean;
  release: () => Promise<void>;
}
let lock: Lock | null = null;
let asking = false;
let wanted = false;

export async function keepAwake() {
  wanted = true;
  if (asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
  const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } }).wakeLock;
  if (!wl) return;
  asking = true;
  try {
    lock = await wl.request('screen');
    if (!wanted) letSleep(); // тренировку закрыли, пока телефон отвечал
  } catch {
    lock = null;
  } finally {
    asking = false;
  }
}

export function letSleep() {
  wanted = false;
  lock?.release().catch(() => {});
  lock = null;
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (wanted && document.visibilityState === 'visible') void keepAwake();
  });
}

// ---------- Время ----------
/** Перерисовка каждые ms и сразу после возвращения в приложение. */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [ms]);
  return now;
}

export function useYerevan() {
  const now = useNow(30_000);
  return yerevanNow(new Date(now));
}

// ---------- Наклон телефона ----------
type TiltAPI = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Вызывать из нажатия. На iPhone телефон спросит разрешение; откажет — меряем без поправки на наклон. */
export async function watchTilt(cb: (frontUp: number | null) => void): Promise<() => void> {
  const api = (window as unknown as { DeviceOrientationEvent?: TiltAPI }).DeviceOrientationEvent;
  if (!api) return () => {};
  try {
    if (api.requestPermission && (await api.requestPermission()) !== 'granted') return () => {};
  } catch {
    return () => {};
  }
  const on = (e: DeviceOrientationEvent) => {
    // Прямо стоящий телефон — 90°. Отклонён назад — передняя камера смотрит вверх.
    const flat = (screen.orientation?.angle ?? 0) % 180 !== 0;
    cb(e.beta == null || flat ? null : 90 - e.beta);
  };
  window.addEventListener('deviceorientation', on);
  return () => window.removeEventListener('deviceorientation', on);
}
