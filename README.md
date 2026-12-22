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

Публикация: при каждом push в `main` GitHub Actions собирает сайт и выкладывает на GitHub Pages.
