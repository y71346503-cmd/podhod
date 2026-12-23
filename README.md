# Подход

Бесплатный офлайн-тренер для новичка: одно действие на сегодня, белок без калорий, прогресс без серий.
Все данные хранятся только на телефоне (IndexedDB), ничего никуда не отправляется.

## Запуск

```
npm install
npm run dev      # http://localhost:5173/podhod/
npm test         # логика нагрузки, белка и разбора текста
npm run build    # сборка в dist/
npm run icons    # перерисовать иконки
```

## 3D-тело

`src/three/athlete.bin` собран из анатомической модели Écorché: `node scripts/athlete/build.mjs путь/к/ecorche.glb`.
Модель — под лицензией CC BY-SA 4.0, авторы и изменения: [src/three/athlete.LICENSE.md](src/three/athlete.LICENSE.md).

## Камера

Счёт повторов, таймер планки и замеры в сантиметрах. Позу находит MediaPipe Pose Landmarker прямо на телефоне;
видео и снимки не сохраняются и никуда не отправляются. Файлы камеры (около 20 МБ) скачиваются один раз и только тому, кто её включил.
Из библиотеки при сборке вырезается отправка статистики: [scripts/camera/private.ts](scripts/camera/private.ts).
Лицензия Apache 2.0, что изменено: [src/camera/LICENSE.md](src/camera/LICENSE.md).

Скан — две позы. По его размерам `src/three/shape.ts` лепит 3D-фигуру человека, а `src/logic/future.ts` осторожно прикидывает,
как изменятся мышцы за месяцы выбранных упражнений: это примерная картинка, а не обещание.

Счёт — `src/logic/pose/counter.ts`, замеры — `src/logic/pose/scan.ts`. Тесты гоняют их по записям точек тела
3D-атлета (`scripts/camera/poses.json`): фотографий и видео людей в проекте нет.

Публикация: при каждом push в `main` GitHub Actions собирает сайт и выкладывает на GitHub Pages.
