// MediaPipe по умолчанию отправляет в Google статистику о работе (тип телефона, скорость). Видео он не отправляет,
// но в приложении не должно быть никакой аналитики, поэтому при сборке отправку вырезаем.
// Если новая версия библиотеки устроена иначе, сборка остановится, а не выпустит приложение со статистикой.
import type { Plugin } from 'vite';

const LOG_HOST = 'odml.pa.googleapis.com';
/** Начало метода, который отправляет накопленные записи */
const FLUSH = 'flush(t,e){if(this.error)';
/** Куда библиотека пошла бы за своими файлами, если их не дать: нам это не нужно */
const CDN = 'https://www.gstatic.com/mediapipe/tasks-{task}/';

export function withoutTelemetry(code: string): string {
  for (const part of [FLUSH, `https://${LOG_HOST}/v1/log`, CDN]) {
    if (code.split(part).length !== 2) throw new Error(`MediaPipe изменился: не нашёл «${part}». Проверь, как теперь отправляется статистика.`);
  }
  const out = code
    .replace(FLUSH, 'flush(t,e){this.j=[];t?.();return;if(this.error)')
    .replace(`https://${LOG_HOST}/v1/log`, '')
    .replace(CDN, '');
  if (/https?:\/\/[^"'`]*(googleapis|gstatic|google-analytics)/.test(out)) throw new Error('В MediaPipe остался адрес Google.');
  return out;
}

/** Страница может обращаться только к своему сайту: даже по ошибке ничего не уйдёт наружу. */
export const ONLY_SELF = `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' blob: data:" />`;

export function privateCamera(): Plugin[] {
  return [
    {
      name: 'podhod-no-telemetry',
      enforce: 'pre',
      transform(code, id) {
        return /tasks-vision[\\/]vision_bundle\.(mjs|js)/.test(id) ? { code: withoutTelemetry(code), map: null } : null;
      },
    },
    {
      name: 'podhod-only-self',
      apply: 'build',
      transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    ${ONLY_SELF}`),
    },
  ];
}
