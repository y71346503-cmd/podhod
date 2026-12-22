// Модель тела: скачивается один раз, дальше лежит в кэше приложения и работает без сети.
import { readAthlete, type Anatomy } from './athlete';
import url from './athlete.bin?url';

let body: Promise<Anatomy> | null = null;
export function loadAnatomy(): Promise<Anatomy> {
  body ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`athlete ${r.status}`);
      return r.arrayBuffer();
    })
    .then(readAthlete);
  // Не скачалось — в следующий раз попробуем снова.
  body.catch(() => {
    body = null;
  });
  return body;
}
