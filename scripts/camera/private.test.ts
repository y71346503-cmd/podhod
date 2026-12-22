// Камера обещает: ничего не уходит с телефона. Здесь это проверяется по самим файлам.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ONLY_SELF, withoutTelemetry } from './private';

const LIB = 'node_modules/@mediapipe/tasks-vision';
const bundle = readFileSync(`${LIB}/vision_bundle.mjs`, 'utf8');

it('из распознавателя вырезана отправка статистики', () => {
  expect(bundle.includes('https://odml.pa.googleapis.com')).toBe(true);
  const out = withoutTelemetry(bundle);
  // «type.googleapis.com/…» без https — это имя типа данных внутри библиотеки, а не адрес.
  expect(/https?:\/\/[^"'`]*(googleapis|gstatic|google-analytics)/.test(out)).toBe(false);
  expect(out.includes('flush(t,e){this.j=[];t?.();return;')).toBe(true);
});

it('если библиотека изменится, сборка остановится', () => {
  expect(() => withoutTelemetry(bundle.replace('flush(t,e)', 'send(t,e)'))).toThrow(/изменился/);
});

it('странице разрешено обращаться только к своему сайту', () => {
  expect(ONLY_SELF).toContain("connect-src 'self' blob: data:");
});

it('размеры файлов камеры в коде совпадают с настоящими', () => {
  const code = readFileSync('src/camera/files.ts', 'utf8');
  const sizes = [...code.matchAll(/size: ([\d_]+)/g)].map((m) => Number(m[1].replaceAll('_', '')));
  expect(sizes).toEqual([`${LIB}/wasm/vision_wasm_internal.js`, `${LIB}/wasm/vision_wasm_internal.wasm`, 'src/camera/pose_landmarker_lite.task'].map((f) => statSync(f).size));
});

it.runIf(existsSync('dist/assets'))('в готовой сборке нет чужих адресов статистики', () => {
  for (const f of readdirSync('dist/assets').filter((f) => f.endsWith('.js'))) expect([f, /odml\.pa|google-analytics|gstatic\.com/.test(readFileSync(`dist/assets/${f}`, 'utf8'))]).toEqual([f, false]);
});
