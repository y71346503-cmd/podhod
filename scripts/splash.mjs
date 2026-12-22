// Заставка при запуске с экрана «Домой». iPhone берёт картинку, только если её размер точно совпал с экраном,
// поэтому на каждую модель своя. Картинки рисует make-icons.mjs, ссылки в страницу вставляет vite.config.ts.

/** Ширина и высота экрана в точках и плотность: все iPhone с iOS 16 и новее. */
export const SCREENS = [
  [440, 956, 3],
  [430, 932, 3],
  [428, 926, 3],
  [420, 912, 3],
  [414, 896, 3],
  [414, 896, 2],
  [414, 736, 3],
  [402, 874, 3],
  [393, 852, 3],
  [390, 844, 3],
  [375, 812, 3],
  [375, 667, 2],
];
export const THEMES = { light: [0xf4, 0xf3, 0xef], dark: [0x12, 0x14, 0x13] };
export const splashName = (w, h, k, theme) => `splash/${w * k}x${h * k}-${theme}.png`;

/** Теги <link> для страницы. */
export const splashTags = (base) =>
  SCREENS.flatMap(([w, h, k]) =>
    Object.keys(THEMES).map((theme) => ({
      tag: 'link',
      attrs: {
        rel: 'apple-touch-startup-image',
        href: base + splashName(w, h, k, theme),
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${k}) and (orientation: portrait) and (prefers-color-scheme: ${theme})`,
      },
      injectTo: 'head',
    })),
  );
