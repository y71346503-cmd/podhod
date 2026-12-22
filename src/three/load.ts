// Сетки тела: считаются один раз в фоновом потоке. Если потока нет — прямо здесь.
import type { Anatomy } from './parts';

const here = () => import('./anatomy').then((m) => m.buildAnatomy());

function inWorker(): Promise<Anatomy> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./anatomy.worker.ts', import.meta.url), { type: 'module' });
    // Поток мог не запуститься молча: ждём не вечно.
    const late = setTimeout(() => done(() => no(new Error('timeout'))), 12_000);
    const done = (f: () => void) => {
      clearTimeout(late);
      w.terminate();
      f();
    };
    w.onmessage = (e: MessageEvent<Anatomy>) => done(() => ok(e.data));
    w.onerror = () => done(() => no(new Error('worker')));
  });
}

let body: Promise<Anatomy> | null = null;
export function loadAnatomy(): Promise<Anatomy> {
  body ??= typeof Worker === 'undefined' ? here() : inWorker().catch(here);
  return body;
}
