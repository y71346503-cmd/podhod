// Обновление приложения: новая версия ставится сама, но никогда не прерывает тренировку или ввод.
import { registerSW } from 'virtual:pwa-register';
import { getActive } from './db/db';
import { sheetOpen } from './ui/kit';

const HOUR = 3_600_000;
let ready = false;
let touched = false;

async function reloadIfIdle() {
  if (!ready || sheetOpen()) return;
  const active = await getActive().catch(() => null);
  if (active || sheetOpen()) return;
  ready = false;
  window.location.reload();
}

export function startUpdates() {
  window.addEventListener('pointerdown', () => (touched = true), { once: true, capture: true });

  registerSW({
    immediate: true,
    // Открыл и ещё ничего не нажал — обновляем сразу. Иначе ждём, пока приложение свернут.
    onNeedReload() {
      ready = true;
      if (!touched) void reloadIfIdle();
    },
    onRegisteredSW(_url, reg) {
      let checked = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - checked < HOUR) return;
        checked = Date.now();
        reg?.update().catch(() => {});
      });
    },
  });

  document.addEventListener('visibilitychange', () => void reloadIfIdle());
}
