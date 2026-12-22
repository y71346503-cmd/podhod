// Файлы камеры: распознаватель позы и его модель. Скачиваются один раз и только когда камеру включают,
// дальше лежат на телефоне и работают без интернета.
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import modelUrl from './pose_landmarker_lite.task?url';

const CACHE = 'podhod-camera';

/** Размеры в байтах — для полоски загрузки: сервер отдаёт файлы сжатыми и размер не говорит. */
export const CAMERA_FILES = [
  { url: loaderUrl, size: 345_233, type: 'text/javascript' },
  { url: wasmUrl, size: 13_793_926, type: 'application/wasm' },
  { url: modelUrl, size: 5_777_746, type: 'application/octet-stream' },
] as const;
export const CAMERA_BYTES = CAMERA_FILES.reduce((a, f) => a + f.size, 0);
export const CAMERA_MB = Math.round(CAMERA_BYTES / 1_000_000);

const store = async () => (typeof caches === 'undefined' ? null : caches.open(CACHE).catch(() => null));

/** Всё ли уже на телефоне. */
export async function cameraSaved(): Promise<boolean> {
  const c = await store();
  if (!c) return false;
  const found = await Promise.all(CAMERA_FILES.map((f) => c.match(f.url)));
  return found.every(Boolean);
}

/** Файл пришёл целиком. Сервер разработки дописывает в скрипты своё, поэтому там размер скрипта другой. */
const whole = (f: (typeof CAMERA_FILES)[number], size: number) => size === f.size || (import.meta.env.DEV && f.type === 'text/javascript');

async function download(f: (typeof CAMERA_FILES)[number], signal: AbortSignal | undefined, onBytes: (n: number) => void): Promise<Blob> {
  const r = await fetch(f.url, { signal });
  if (!r.ok || !r.body) throw new Error(`camera ${r.status}`);
  const reader = r.body.getReader();
  const parts: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as Uint8Array<ArrayBuffer>);
    got += value.length;
    onBytes(value.length);
  }
  // Вместо файла могла прийти страница ошибки или обрывок: такое сохранять нельзя.
  if (!whole(f, got)) throw new Error(`camera size ${got}`);
  return new Blob(parts, { type: f.type });
}

export interface CameraFiles {
  loader: Blob;
  wasm: Blob;
  model: Blob;
}

/** Взять файлы с телефона, а чего нет — скачать. progress от 0 до 1. */
export async function cameraFiles(progress?: (p: number) => void, signal?: AbortSignal): Promise<CameraFiles> {
  const c = await store();
  let got = 0;
  const add = (n: number) => {
    got += n;
    progress?.(Math.min(1, got / CAMERA_BYTES));
  };
  const blobs = await Promise.all(
    CAMERA_FILES.map(async (f) => {
      const hit = await c?.match(f.url);
      if (hit) {
        const b = await hit.blob();
        if (whole(f, b.size)) {
          add(f.size);
          return new Blob([b], { type: f.type });
        }
        await c?.delete(f.url);
      }
      const b = await download(f, signal, add);
      // Нет места или режим без хранения: сегодня поработает и так.
      await c?.put(f.url, new Response(b, { headers: { 'Content-Type': f.type } })).catch(() => {});
      return b;
    }),
  );
  if (c) {
    // Старые версии файлов после обновления больше не нужны.
    const keep = new Set(CAMERA_FILES.map((f) => new URL(f.url, location.href).href));
    for (const k of await c.keys()) if (!keep.has(k.url)) await c.delete(k);
  }
  return { loader: blobs[0], wasm: blobs[1], model: blobs[2] };
}

/** Освободить место: камера снова скачается, если понадобится. */
export const forgetCamera = () => (typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(CACHE));
