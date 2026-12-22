// Обновление приложения: новая версия скачивается сама и включается, когда это ничему не мешает.
// Во время тренировки или открытой шторки продолжает работать старая, со всеми своими файлами.
import { registerSW } from 'virtual:pwa-register';
import { getActive } from './db/db';
import { sheetOpen } from './ui/kit';

const HOUR = 3_600_000;
let waiting = false;
let touched = false;

export function startUpdates() {
  window.addEventListener('pointerdown', () => (touched = true), { once: true, capture: true });

  const switchOver = registerSW({
    immediate: true,
    // Новая версия скачана. Открыл и ещё ничего не нажал — включаем сразу, иначе ждём, пока приложение свернут.
    onNeedRefresh() {
      waiting = true;
      if (!touched) void applyIfIdle();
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

  async function applyIfIdle() {
    if (!waiting || sheetOpen()) return;
    const active = await getActive().catch(() => null);
    if (!waiting || active || sheetOpen()) return;
    waiting = false;
    // Новая версия берёт управление, и страница перезагружается сама.
    void switchOver();
  }

  document.addEventListener('visibilitychange', () => void applyIfIdle());
}
