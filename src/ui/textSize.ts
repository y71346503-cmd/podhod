// Размер текста берём из настроек телефона: iPhone отдаёт его шрифтом -apple-system-body (обычно 17 px).
// Больше 1,3 не растим: иначе таймер и кнопки не влезут на экран тренировки.
const MIN = 0.95;
const MAX = 1.3;
const SHORT_MAX = 1.08;

/** Во сколько раз текст крупнее обычного. px — сколько телефон хочет для основного текста, base — сколько обычно. */
export const textScale = (px: number, base: number) => (px > 0 && base > 0 ? Math.min(MAX, Math.max(MIN, Math.round((px / base) * 100) / 100)) : 1);

function measure(): number {
  const el = document.createElement('span');
  const apple = CSS.supports('font', '-apple-system-body');
  el.style.cssText = `position:absolute;visibility:hidden;${apple ? 'font:-apple-system-body' : 'font-size:medium'}`;
  document.body.append(el);
  const px = parseFloat(getComputedStyle(el).fontSize);
  el.remove();
  return textScale(px, apple ? 17 : 16);
}

export function followTextSize() {
  const set = () => {
    const fs = measure();
    const root = document.documentElement.style;
    root.setProperty('--fs', String(fs));
    // На низком экране (iPhone SE) цель подхода и кнопка должны быть видны без прокрутки.
    root.setProperty('--fs-workout', String(screen.height < 740 ? Math.min(fs, SHORT_MAX) : fs));
  };
  set();
  // Размер поменяли в настройках и вернулись в приложение.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && set());
}
