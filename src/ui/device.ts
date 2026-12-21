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

// ---------- Экран не гаснет во время тренировки ----------
let lock: { release: () => Promise<void> } | null = null;
let wanted = false;

export async function keepAwake() {
  wanted = true;
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (wl && document.visibilityState === 'visible') lock = await wl.request('screen');
  } catch {
    lock = null;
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
