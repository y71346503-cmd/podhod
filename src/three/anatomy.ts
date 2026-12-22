// Анатомический атлет, как учебная модель: корпус, цельные рука и нога, голова, кисти и стопы.
// Здесь только форма и расположение мышц; сама лепка — в sculpt.ts, «глина» для головы и кистей — в field.ts.
// Рука и нога — одна сетка от плеча до запястья и от таза до щиколотки: суставы гнутся без швов (figure.ts).
import { BALL, BONE } from '../logic/rig';
import type { P3 } from './body';
import { NECK_LEN, TWIST, type Anatomy, type Geo } from './parts';
import { cone, cut, ell, shell, smin, type Field, type Shell } from './field';
import { interp, merge, sculpt, smooth, solid, tube, type Base, type Mus, type Prof, type TubeRow } from './sculpt';

const PI = Math.PI;
const D = PI / 180;
/** Общий шаг сетки, единицы тела. Меньше — глаже, но тяжелее для телефона. */
const STEP = 0.36;

// ---------- Кости для сгибания ----------
/** Рука: 0 — плечо, 1–3 — сгиб локтя, 4 — предплечье, дальше TWIST костей поворота и две в запястье. */
export const armSkin = (y: number) => 4 * smooth(BONE.upper - 3, BONE.upper + 3, y) + TWIST * Math.min(1, Math.max(0, (y - 18.5) / 11.5)) + 2 * smooth(29.4, 32.6, y);
/** Нога: 0 — таз, 1–3 — сгиб в тазу, 4 — бедро, 5–7 — сгиб колена, 8 — голень. */
export const legSkin = (y: number) => 4 * smooth(-5.5, 5.5, y) + 4 * smooth(BONE.thigh - 3.6, BONE.thigh + 3.6, y);
/** Стопа: 0 — сама стопа, 3 — пальцы. */
export const footSkin = (y: number) => 3 * smooth(BALL.at - 1.3, BALL.at + 1.3, y);
/** Корпус: 0 — грудь, 4 — таз. */
export const torsoSkin = (y: number) => 4 * (1 - smooth(-1, 12, y));

/** Готовый контур минус толщина мышц: так форму легко сверять с настоящими мерками. */
function shape(p: { w: Prof; wi?: Prof; f: Prof; b: Prof; cx?: Prof; cz?: Prof; rel: Prof }) {
  return (y: number): TubeRow => {
    const r = interp(p.rel, y);
    const w = interp(p.w, y) - r;
    return { y, w, wi: p.wi ? interp(p.wi, y) - r : w, f: interp(p.f, y) - r, b: interp(p.b, y) - r, cx: p.cx ? interp(p.cx, y) : 0, cz: p.cz ? interp(p.cz, y) : 0 };
  };
}

const deg = (ms: Mus[]): Mus[] =>
  ms.map((m) => ({
    ...m,
    pts: m.pts?.map(([y, a]): [number, number] => [y, a * D]),
    at: m.at ? ([m.at[0], m.at[1] * D] as [number, number]) : undefined,
  }));

// ---------- Корпус ----------
const torsoShape = shape({
  w: [[-6, 2.6], [-4.2, 4.6], [-2.4, 7.0], [0, 8.1], [3, 8.0], [7, 7.0], [10, 6.95], [14, 7.6], [18, 8.5], [22, 9.0], [25, 8.5], [27, 7.0], [28.6, 4.9], [30, 3.6]],
  f: [[-6, 1.7], [-3, 3.5], [0, 4.6], [4, 4.75], [8, 4.7], [13, 5.0], [17, 6.0], [21, 6.7], [24, 6.1], [26.5, 4.6], [28.6, 3.3], [30, 2.8]],
  b: [[-6, 2.6], [-3, 3.8], [0, 4.5], [4, 4.2], [8, 4.1], [13, 4.8], [18, 5.7], [23, 5.9], [26, 5.4], [28.6, 4.2], [30, 3.3]],
  rel: [[-6, 0.3], [0, 0.6], [6, 0.8], [20, 1.0], [27, 0.8], [30, 0.3]],
});

/** [высота от таза, градусы от середины груди; 90 — бок, 180 — спина], ширины в единицах тела. */
function torsoMuscles(): Mus[] {
  const out: Mus[] = [];
  for (const s of [1, -1]) {
    const T = (pts: [number, number][]): [number, number][] => pts.map(([y, a]) => [y, (90 - s * a) * D]);
    const at = (y: number, a: number): [number, number] => [y, (90 - s * a) * D];
    const add = (m: Omit<Mus, 'pts'> & { pts?: [number, number][] }) => out.push({ ...m, pts: m.pts && T(m.pts) });
    // Большая грудная веером сходится к плечу.
    add({ g: 'chest', c: 'salmon', h: 1.5, ends: [false, false], pts: [[18.9, 9], [20.2, 42], [23.4, 82]], w: [1.7, 2.2, 1.1] });
    add({ g: 'chest', c: 'salmon', h: 1.5, ends: [false, false], pts: [[21.7, 7.5], [22.6, 44], [24.2, 84]], w: [1.5, 1.85, 1.1] });
    add({ g: 'chest', c: 'salmon', h: 1.4, ends: [false, false], pts: [[24.2, 7.5], [24.5, 44], [24.9, 84]], w: [1.35, 1.55, 1.1] });
    add({ g: 'chest', c: 'salmon', h: 1.05, ends: [false, false], pts: [[26.0, 14], [25.9, 44], [25.5, 82]], w: [0.85, 1.1, 1.0] });
    // Прямая мышца живота: кубики и нижняя часть.
    for (const [y, hy] of [[15.6, 1.62], [12.2, 1.6], [8.8, 1.62]] as const) out.push({ g: 'abs', c: 'rose', h: 0.95, at: at(y, 15.8), hx: 2.05, hy, p: 3.6 });
    add({ g: 'abs', c: 'rose', h: 0.9, ends: [false, true], pts: [[6.1, 14.6], [2.4, 13.4], [-3.4, 6]], w: [1.95, 1.85, 0.8] });
    // Наружная косая: зубцы спускаются вперёд и вниз.
    const eo = { g: 'obliques' as const, c: 'peri' as const, h: 0.95, ends: [false, false] as [boolean, boolean] };
    add({ ...eo, h: 0.72, pts: [[14.5, 96], [8.5, 82], [3.6, 66]], w: [2.0, 3.3, 2.2] });
    add({ ...eo, pts: [[17.6, 74], [15.0, 52], [13.6, 36]], w: [0.8, 1.35, 0.7] });
    add({ ...eo, pts: [[16.0, 90], [12.8, 64], [10.6, 40]], w: [0.95, 1.5, 0.8] });
    add({ ...eo, pts: [[13.9, 101], [10.2, 76], [7.6, 44]], w: [1.05, 1.55, 0.9] });
    add({ ...eo, pts: [[11.4, 111], [7.4, 88], [4.6, 54]], w: [1.1, 1.6, 0.9] });
    add({ ...eo, pts: [[8.4, 118], [4.6, 98], [2.4, 68]], w: [1.1, 1.5, 0.8] });
    // Передняя зубчатая: пальцы между грудной и широчайшей.
    for (const [y, a] of [[21.2, 86], [19.3, 86], [17.4, 88], [15.6, 92]] as const) {
      add({ c: 'peach', h: 0.95, ends: [false, false], pts: [[y + 1.1, a + 20], [y, a + 4], [y - 0.9, a - 11]], w: [0.75, 0.95, 0.5] });
    }
    // Широчайшая: от поясницы веером к подмышке.
    add({ g: 'lats', c: 'steel', h: 1.3, ends: [true, false], pts: [[3, 146], [9, 134], [15.5, 117], [22, 98]], w: [1.2, 2.6, 2.7, 1.5] });
    add({ g: 'lats', c: 'steel', h: 1.2, ends: [false, false], pts: [[9.5, 158], [14.5, 143], [19.5, 118]], w: [1.3, 2.3, 1.7] });
    // Трапеция ромбом: верх — к плечу, середина — поперёк, низ — клином вдоль позвоночника.
    add({ g: 'traps', c: 'salmon', h: 1.25, ends: [false, false], pts: [[29.2, 166], [28.6, 126], [27.2, 90]], w: [2.0, 1.7, 0.9] });
    add({ g: 'traps', c: 'salmon', h: 1.2, ends: [false, true], pts: [[25.9, 175], [26.0, 142], [26.4, 104]], w: [1.7, 1.7, 0.9] });
    add({ g: 'traps', c: 'salmon', h: 1.15, ends: [true, false], pts: [[11.5, 176.5], [17.5, 171], [23, 163]], w: [0.45, 1.45, 2.1] });
    // Лопатка: подостная, круглые.
    add({ c: 'mauve', h: 1.2, ends: [false, false], pts: [[21.4, 148], [22.8, 126], [24.2, 100]], w: [1.2, 1.35, 0.9] });
    add({ c: 'green', h: 1.15, ends: [false, false], pts: [[19.4, 142], [20.7, 120], [22.6, 98]], w: [0.8, 1.0, 0.8] });
    // Разгибатели спины.
    add({ g: 'lowerBack', c: 'sand', h: 1.1, ends: [false, true], pts: [[-0.5, 170], [6, 166.5], [13, 170]], w: [1.5, 1.75, 0.7] });
    // Дно таза: приводящие закрывают просвет между бёдрами.
    add({ c: 'blue', h: 0.4, ends: [false, false], pts: [[-3.6, 20], [-5.6, 40]], w: [1.6, 2.6] });
    add({ c: 'mauve', h: 0.4, ends: [false, false], pts: [[-3.2, 172], [-5.6, 130]], w: [1.8, 2.6] });
    // Ключица — светлая косточка.
    add({ c: 'white', h: 0.6, bone: true, tight: true, pts: [[27.6, 10], [27.5, 42], [27.2, 80]], w: [0.62, 0.5, 0.55] });
    // Лестничные мышцы — между ключицей и трапецией.
    add({ c: 'peri', h: 0.6, ends: [false, false], pts: [[28.7, 30], [28.7, 82]], w: [1.0, 1.25] });
  }
  return out;
}

// ---------- Рука: 0 — плечо, 16 — локоть, 31 — запястье ----------
const armShape = shape({
  w: [[0, 3.55], [3, 3.7], [6, 3.35], [9, 2.95], [12, 2.95], [15, 2.5], [16.5, 2.5], [19, 2.75], [21.5, 2.6], [25, 2.05], [28, 1.62], [31, 1.5]],
  wi: [[0, 3.0], [3, 3.0], [6, 2.85], [9, 2.8], [12, 2.7], [15, 2.4], [16.5, 2.45], [19, 2.55], [21.5, 2.4], [25, 1.9], [28, 1.55], [31, 1.45]],
  f: [[0, 3.2], [3, 3.3], [6, 3.1], [9, 3.25], [11, 3.25], [14, 2.5], [16, 1.95], [18.5, 2.2], [21.5, 2.1], [25, 1.65], [28, 1.25], [31, 1.12]],
  b: [[0, 3.2], [3, 3.25], [6, 3.3], [9, 3.2], [12, 2.6], [14.5, 2.1], [16, 2.2], [18.5, 2.1], [21.5, 1.95], [25, 1.6], [28, 1.2], [31, 1.08]],
  rel: [[0, 0.85], [6, 0.85], [11, 0.9], [15, 0.5], [16.5, 0.45], [20, 0.75], [26, 0.45], [31, 0.15]],
});
const ARM = deg([
  // Дельта: три пучка сходятся к середине плеча.
  { g: 'frontDelt', c: 'mauve', h: 1.15, ends: [false, true], pts: [[-2.6, 112], [1.6, 84], [5.6, 50], [9.8, 14]], w: [1.6, 1.8, 1.4, 0.4] },
  { g: 'sideDelt', c: 'mauve', h: 1.25, ends: [false, true], pts: [[-2.9, 0], [2, 0], [6, 2], [10.2, 6]], w: [1.7, 1.85, 1.25, 0.4] },
  { g: 'rearDelt', c: 'mauve', h: 1.15, ends: [false, true], pts: [[-2.6, -112], [1.6, -84], [5.6, -48], [9.8, -2]], w: [1.6, 1.8, 1.4, 0.4] },
  // Бицепс: две головки, сухожилие уходит в предплечье.
  { g: 'biceps', c: 'purple', h: 1.2, ends: [false, true], pts: [[3.6, 88], [10.2, 72], [14.8, 84], [17.8, 98]], w: [0.8, 1.35, 0.75, 0.22] },
  { g: 'biceps', c: 'purple', h: 1.2, ends: [false, true], pts: [[3.6, 122], [10.2, 113], [14.8, 102], [17.8, 100]], w: [0.8, 1.35, 0.75, 0.22] },
  // Плечевая — по бокам, под бицепсом.
  { g: 'biceps', c: 'blue', h: 0.85, pts: [[8.4, 26], [12.2, 30], [16, 58]], w: [0.55, 1.0, 0.5] },
  { g: 'biceps', c: 'blue', h: 0.7, pts: [[10.6, 152], [13.4, 146], [15.8, 122]], w: [0.4, 0.65, 0.4] },
  { c: 'steel', h: 0.8, ends: [false, true], pts: [[0.6, 154], [7.5, 150]], w: [0.95, 0.5] },
  // Трицепс: наружная, длинная и внутренняя головки, плоское сухожилие над локтем.
  { g: 'triceps', c: 'blue', h: 1.15, pts: [[3.8, -38], [8.4, -46], [12.9, -66]], w: [0.8, 1.5, 0.7] },
  { g: 'triceps', c: 'green', h: 1.2, ends: [false, true], pts: [[0.6, -152], [7, -128], [13, -112]], w: [1.1, 1.65, 0.7] },
  { g: 'triceps', c: 'sand', h: 0.75, pts: [[9, 180], [12.4, 188], [15.4, 214]], w: [0.55, 0.9, 0.45] },
  { c: 'white', h: 0.8, bone: true, pts: [[9.8, -88], [13, -90], [16.4, -90]], w: [0.35, 0.65, 0.8] },
  // Предплечье: сгибатели и разгибатели.
  { g: 'forearms', c: 'green', h: 1.0, pts: [[11.6, 32], [17, 44], [22, 56], [29.6, 34]], w: [0.55, 1.12, 0.8, 0.22] },
  { g: 'forearms', c: 'blue', h: 0.95, pts: [[13.4, 4], [18.6, 12], [23.6, 12], [30.2, -8]], w: [0.55, 0.92, 0.6, 0.22] },
  { g: 'forearms', c: 'salmon', h: 0.95, pts: [[15.4, -30], [20.5, -36], [25.6, -46], [30.6, -62]], w: [0.55, 1.0, 0.65, 0.35] },
  { g: 'forearms', c: 'lime', h: 0.9, pts: [[15.8, -64], [21, -76], [26.6, -92], [30.6, -104]], w: [0.5, 0.85, 0.5, 0.25] },
  { g: 'forearms', c: 'purple', h: 0.95, pts: [[15.2, 142], [20.4, 112], [25.6, 92], [30.6, 82]], w: [0.6, 0.98, 0.52, 0.22] },
  { g: 'forearms', c: 'blue', h: 0.9, pts: [[15.2, 158], [21, 140], [26.6, 114], [30.6, 100]], w: [0.55, 0.88, 0.55, 0.25] },
  { g: 'forearms', c: 'salmon', h: 0.95, pts: [[15.3, 188], [21, 176], [26.6, 154], [30.6, 136]], w: [0.6, 0.98, 0.6, 0.28] },
  { g: 'forearms', c: 'sand', h: 0.8, pts: [[17.2, -156], [22.6, -160], [28.4, -174]], w: [0.6, 0.9, 0.35] },
  { g: 'forearms', c: 'rose', h: 0.75, ends: [false, true], pts: [[14.8, 130], [19.4, 92]], w: [0.55, 0.5] },
  { g: 'forearms', c: 'peri', h: 0.6, pts: [[24.4, -28], [27.4, -2], [30.8, 26]], w: [0.35, 0.52, 0.28] },
  // Локтевая кость — светлая линия сзади.
  { c: 'white', h: 0.45, bone: true, tight: true, pts: [[15.6, -92], [19, -122], [25, -134], [31, -128]], w: [0.85, 0.35, 0.28, 0.45] },
]);

// ---------- Нога: 0 — тазобедренный сустав, 24 — колено, 47 — щиколотка ----------
const legShape = shape({
  w: [[-7, 2.6], [-4, 3.7], [0, 4.25], [4, 4.45], [8, 4.3], [12, 4.0], [16, 3.5], [20, 2.95], [22.5, 2.68], [24.5, 2.65], [26.5, 2.65], [30, 3.05], [33, 2.95], [37, 2.35], [41, 1.72], [44.5, 1.45], [47, 1.6]],
  wi: [[-7, 2.6], [-4, 3.8], [0, 4.5], [4, 4.5], [8, 4.05], [12, 3.7], [16, 3.4], [20, 3.1], [22.5, 2.75], [24.5, 2.6], [26.5, 2.65], [30, 3.2], [33, 3.1], [37, 2.3], [41, 1.62], [44.5, 1.42], [47, 1.65]],
  f: [[-7, 1.0], [-4, 2.2], [0, 3.9], [4, 4.7], [8, 4.9], [12, 4.7], [16, 4.2], [20, 3.4], [22.5, 3.0], [24.5, 2.95], [26.5, 2.45], [30, 2.25], [33, 2.1], [37, 1.85], [41, 1.6], [44.5, 1.45], [47, 1.5]],
  b: [[-7, 3.4], [-4.5, 5.2], [-1, 6.2], [2, 5.7], [5, 4.6], [8, 4.4], [12, 4.3], [16, 3.8], [20, 2.9], [24, 2.35], [26.5, 2.75], [30, 3.6], [33, 3.45], [37, 2.5], [41, 1.75], [44.5, 1.55], [47, 1.75]],
  rel: [[-7, 0.5], [-3, 1.0], [6, 1.0], [15, 0.95], [21, 0.6], [24, 0.35], [27, 0.55], [32, 0.8], [38, 0.45], [43, 0.15], [47, 0.1]],
  cz: [[-7, 0], [4, 0.1], [12, 0.45], [20, 0.25], [24, 0], [32, -0.45], [41, -0.35], [47, 0]],
});
const LEG = deg([
  // Ягодичные.
  { g: 'glutes', c: 'rose', h: 1.35, ends: [false, true], pts: [[-6.2, -116], [-1.6, -96], [2.8, -66], [7.5, -30]], w: [1.7, 3.3, 2.7, 0.6] },
  { g: 'glutes', c: 'peri', h: 1.1, ends: [false, true], pts: [[-7.6, -34], [-4, -26], [0.5, -10]], w: [1.9, 2.3, 0.9] },
  // Край косой мышцы у гребня таза: здесь бедро переходит в корпус.
  { g: 'obliques', c: 'peri', h: 0.5, tight: true, at: [-7, 52], hx: 2.4, hy: 2.6 },
  // Напрягатель широкой фасции и светлая лента снаружи бедра.
  { c: 'green', h: 1.1, ends: [false, true], pts: [[-7, 34], [-2, 26], [5, 6]], w: [1.0, 1.35, 0.7] },
  { c: 'white', h: 0.95, bone: true, ends: [false, false], pts: [[3.6, -2], [12, -9], [20, -6], [25.2, 14]], w: [0.75, 0.75, 0.62, 0.5] },
  // Квадрицепс.
  { g: 'quads', c: 'lime', h: 1.3, ends: [false, true], pts: [[-2.5, 72], [6, 80], [13.5, 84], [21.2, 88]], w: [0.8, 1.65, 1.6, 0.7] },
  { g: 'quads', c: 'peach', h: 1.3, ends: [false, true], pts: [[1.5, 32], [8.5, 34], [15.5, 38], [22.2, 60]], w: [1.3, 2.25, 1.95, 0.7] },
  { g: 'quads', c: 'mauve', h: 1.3, pts: [[8.8, 130], [15.6, 130], [19.6, 128], [22.8, 114]], w: [0.7, 1.6, 1.75, 0.95] },
  // Приводящие и сгибатели бедра.
  { c: 'green', h: 0.95, ends: [false, true], pts: [[-5, 88], [-0.5, 108], [4, 130]], w: [1.2, 1.35, 0.6] },
  { c: 'purple', h: 1.05, ends: [false, true], pts: [[-1.5, 134], [4, 146], [11.5, 158]], w: [1.2, 1.55, 0.6] },
  { c: 'blue', h: 1.0, ends: [false, true], pts: [[-2, 160], [6, 172], [15, 178], [24.5, 176]], w: [1.1, 1.35, 0.8, 0.3] },
  { c: 'mauve', h: 1.0, ends: [false, true], pts: [[0, 200], [7, 200], [16, 196]], w: [1.5, 1.5, 0.5] },
  // Портняжная — лентой наискосок к внутренней стороне колена.
  { c: 'salmon', h: 0.75, layer: true, ends: [false, true], pts: [[-1.8, 66], [1, 82], [6, 112], [13, 146], [20, 166], [25, 164], [28.4, 132]], w: [0.72, 0.85, 0.88, 0.85, 0.72, 0.55, 0.42] },
  // Задняя поверхность бедра.
  { g: 'hamstrings', c: 'steel', h: 1.2, ends: [false, true], pts: [[3, -86], [11, -66], [18, -42], [25, -26]], w: [1.0, 1.75, 1.1, 0.35] },
  { g: 'hamstrings', c: 'green', h: 1.2, ends: [false, true], pts: [[3, -108], [11, -112], [18, -134], [26.5, -172]], w: [0.95, 1.5, 0.8, 0.3] },
  { g: 'hamstrings', c: 'sand', h: 1.1, pts: [[7, -146], [14.5, -148], [20.5, -150], [25, -164]], w: [0.7, 1.25, 1.0, 0.4] },
  // Коленная чашечка и связка под ней.
  { c: 'white', h: 0.55, bone: true, at: [23.7, 90], hx: 1.45, hy: 1.55, p: 2.4 },
  { c: 'white', h: 0.4, bone: true, pts: [[24.8, 90], [28.4, 96]], w: [0.85, 0.6] },
  // Икры.
  { g: 'calves', c: 'salmon', h: 1.25, ends: [false, true], pts: [[22.8, -128], [29.5, -142], [34.6, -132], [38.4, -104]], w: [0.8, 2.0, 1.6, 0.5] },
  { g: 'calves', c: 'salmon', h: 1.2, ends: [false, true], pts: [[22.8, -58], [28.6, -54], [33.6, -64], [37, -80]], w: [0.75, 1.6, 1.3, 0.5] },
  { g: 'calves', c: 'blue', h: 0.85, pts: [[27.6, -18], [34, -30], [41, -66]], w: [0.55, 1.05, 0.4] },
  { g: 'calves', c: 'blue', h: 0.85, pts: [[28, 172], [35, 176], [42, 226]], w: [0.75, 1.3, 0.5] },
  { c: 'white', h: 0.55, pts: [[35.8, -90], [41.5, -90], [47.6, -90]], w: [1.05, 0.5, 0.75] },
  // Голень спереди и снаружи.
  { c: 'green', h: 0.95, ends: [false, true], pts: [[25.8, 70], [32, 74], [39, 88], [46, 112]], w: [0.8, 1.25, 0.72, 0.3] },
  { c: 'sand', h: 0.8, ends: [false, true], pts: [[26.2, 38], [33, 38], [40, 52], [46.2, 78]], w: [0.5, 0.78, 0.5, 0.26] },
  { c: 'purple', h: 0.85, ends: [false, true], pts: [[26, 8], [33, 4], [40, -12], [46.4, -32]], w: [0.6, 0.92, 0.6, 0.3] },
  // Большеберцовая кость и лодыжки.
  { c: 'white', h: 0.4, bone: true, pts: [[26, 110], [34, 116], [42, 126], [46.6, 148]], w: [0.75, 0.5, 0.45, 0.6] },
  { c: 'white', h: 0.45, bone: true, at: [46.8, -4], hx: 0.85, hy: 1.1 },
  { c: 'white', h: 0.45, bone: true, at: [46.2, 184], hx: 0.85, hy: 1.1 },
]);

// ---------- Шея ----------
const neckShape = shape({
  w: [[0, 3.7], [3, 3.35], [7, 3.2], [NECK_LEN, 3.3]],
  f: [[0, 3.4], [3, 3.15], [7, 3.1], [NECK_LEN, 3.0]],
  b: [[0, 3.6], [3, 3.35], [7, 3.3], [NECK_LEN, 3.4]],
  rel: [[0, 0.6], [NECK_LEN, 0.6]],
});
function neckMuscles(): Mus[] {
  const out: Mus[] = [];
  for (const s of [1, -1]) {
    const A = (a: number) => (s > 0 ? a : 180 - a);
    out.push({ c: 'steel', h: 0.95, ends: [true, false], pts: [[0.6, A(80)], [4, A(52)], [9, A(2)]], w: [0.45, 0.95, 1.1] });
    out.push({ c: 'peri', h: 0.6, ends: [false, false], pts: [[0.4, A(26)], [4, A(12)], [8, A(-24)]], w: [1.1, 0.9, 0.7] });
    out.push({ c: 'rose', h: 0.55, ends: [false, false], pts: [[0.6, A(84)], [5, A(82)], [8, A(76)]], w: [0.4, 0.55, 0.7] });
    out.push({ c: 'green', h: 0.5, ends: [false, false], pts: [[2, A(60)], [7, A(64)]], w: [0.5, 0.7] });
    out.push({ g: 'traps', c: 'salmon', h: 0.95, ends: [false, false], pts: [[-1, A(-38)], [4, A(-60)], [10, A(-72)]], w: [1.7, 1.5, 1.2] });
  }
  out.push({ c: 'white', h: 0.45, bone: true, at: [5.6, 90], hx: 0.62, hy: 0.9 });
  return deg(out);
}

// ---------- Голова ----------
const EYE: P3 = [1.62, 0.12, 3.5];
const EYE_R = 0.98;
const headField: Field = (x0, y, z) => {
  const x = Math.abs(x0);
  // Череп, лицо, челюсть.
  let d = ell(x, y - 1.75, z + 0.7, 4.25, 4.75, 5.35);
  d = smin(d, ell(x, y + 1.3, z - 1.2, 3.35, 4.3, 3.65), 1.6);
  d = smin(d, cone(x, y, z, [2.9, -3.5, 0.2], [0.85, -5.35, 3.55], 0.85, 0.8), 1.5);
  d = smin(d, ell(x, y + 3.9, z - 2.0, 2.6, 1.9, 2.4), 1.2);
  // Скулы, надбровные дуги, височная линия.
  d = smin(d, ell(x - 2.55, y + 0.95, z - 2.95, 1.05, 0.7, 1.15), 1.1);
  d = smin(d, cone(x, y, z, [0.45, 1.32, 4.35], [2.35, 1.5, 3.35], 0.5, 0.42), 0.7);
  // Глазницы.
  d = cut(d, ell(x - 1.6, y - 0.12, z - 5.1, 0.95, 0.62, 1.15), 0.7);
  // Нос.
  d = smin(d, cone(x, y, z, [0, 1.0, 4.35], [0, -1.6, 5.7], 0.34, 0.48), 0.55);
  d = smin(d, ell(x, y + 1.78, z - 5.72, 0.6, 0.52, 0.6), 0.3);
  d = smin(d, ell(x - 0.62, y + 1.98, z - 5.1, 0.42, 0.42, 0.62), 0.28);
  d = cut(d, ell(x - 0.34, y + 2.36, z - 5.35, 0.2, 0.22, 0.34), 0.14);
  // Губы и подбородок.
  d = smin(d, ell(x, y + 3.35, z - 3.35, 1.7, 1.25, 1.35), 0.9);
  d = smin(d, ell(x, y + 3.06, z - 4.52, 1.22, 0.32, 0.46), 0.3);
  d = smin(d, ell(x, y + 3.72, z - 4.42, 1.05, 0.36, 0.5), 0.3);
  d = cut(d, ell(x, y + 3.39, z - 5.0, 1.3, 0.13, 0.62), 0.12);
  d = smin(d, ell(x, y + 5.0, z - 3.75, 0.95, 0.72, 0.75), 0.8);
  // Веки: шар чуть больше глаза с разрезом.
  const lid = cut(ell(x - EYE[0], y - EYE[1], z - EYE[2], 1.16, 1.16, 1.16), ell(x - EYE[0] - 0.02, y - EYE[1] + 0.02, z - 4.75, 0.84, 0.31, 0.95), 0.1);
  d = smin(d, lid, 0.22);
  // Ухо: раковина с валиком и углублением.
  if (x > 3) {
    const c = Math.cos(0.32);
    const s = Math.sin(0.32);
    const ey = y + 0.45;
    const ez = z + 0.55;
    const lx = (x - 4.42) * c + ez * s;
    const lz = -(x - 4.42) * s + ez * c;
    const lt = lz + ey * 0.12;
    let e = ell(lx, ey, lt, 0.4, 1.6, 1.0);
    // Ладья под завитком, глубокая раковина у слухового прохода, козелок и мочка.
    e = cut(e, ell(lx - 0.42, ey - 0.22, lt + 0.05, 0.34, 1.02, 0.66), 0.1);
    e = smin(e, ell(lx - 0.08, ey - 0.1, lt + 0.12, 0.26, 0.8, 0.36), 0.1);
    e = cut(e, ell(lx - 0.38, ey + 0.38, lt - 0.22, 0.42, 0.46, 0.36), 0.1);
    e = smin(e, ell(lx + 0.02, ey + 0.38, lt - 0.72, 0.3, 0.32, 0.2), 0.12);
    e = smin(e, ell(lx, ey + 1.3, lt - 0.1, 0.32, 0.46, 0.44), 0.22);
    d = smin(d, e, 0.35);
  }
  return d;
};

/** Координаты на голове: наклон вверх и поворот от лица (радианы). */
function headBase(res: number): Base {
  const S = shell(headField, [-5.6, -6.8, -6.8], [5.6, 7.2, 7.2], res, true);
  const n = S.pos.length / 3;
  const pa = new Float32Array(n);
  const pb = new Float32Array(n);
  const sa = new Float32Array(n);
  const sb = new Float32Array(n);
  const bare = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const x = S.pos[v * 3];
    const y = S.pos[v * 3 + 1];
    const z = S.pos[v * 3 + 2];
    const r = Math.hypot(x, y, z);
    pa[v] = Math.asin(y / r);
    pb[v] = Math.atan2(x, z);
    sa[v] = r;
    sb[v] = Math.max(0.4, Math.hypot(x, z));
    // Вокруг уха мышц нет: сколько ещё до его края.
    bare[v] = Math.abs(x) > 2.6 ? (Math.hypot((y + 0.55) / 2.0, (z + 0.62) / 1.32) - 1) * 0.5 : 9;
  }
  return { n, pos: S.pos, nrm: S.nrm, idx: S.idx, pa, pb, sa, sb, bare };
}

function headMuscles(): Mus[] {
  const out: Mus[] = [
    { c: 'mauve', h: 0.09, at: [-0.63, 0], hx: 1.95, hy: 1.0, p: 2.2 },
    { c: 'lips', h: 0.05, layer: true, bone: true, at: [-0.645, 0], hx: 1.12, hy: 0.5, p: 1.8 },
    { c: 'rose', h: 0.09, at: [-0.93, 0], hx: 0.95, hy: 0.75, p: 2.6 },
    { c: 'green', h: 0.09, at: [-0.08, 0], hx: 0.62, hy: 1.5, p: 2.4 },
  ];
  for (const s of [1, -1]) {
    const T = (pts: [number, number][]): [number, number][] => pts.map(([v, u]) => [v, s * u]);
    const add = (m: Omit<Mus, 'pts'> & { pts: [number, number][] }) => out.push({ ...m, pts: T(m.pts) });
    add({ c: 'peri', h: 0.12, ends: [false, false], pts: [[0.33, 0.33], [0.62, 0.34], [0.95, 0.4]], w: [1.5, 1.62, 1.35] });
    add({ c: 'green', h: 0.15, ends: [false, false], pts: [[0.0, 1.02], [0.32, 1.2], [0.6, 1.45]], w: [0.85, 1.9, 1.6] });
    out.push({ c: 'rose', h: 0.13, at: [0.045, s * 0.41], hx: 1.5, hy: 1.12, p: 2.2 });
    add({ c: 'salmon', h: 0.12, ends: [false, false], pts: [[-0.16, 0.86], [-0.52, 0.44]], w: [0.55, 0.42] });
    add({ c: 'rose', h: 0.1, ends: [false, false], pts: [[-0.16, 0.36], [-0.46, 0.27]], w: [0.55, 0.45] });
    add({ c: 'peach', h: 0.1, ends: [false, false], pts: [[-0.18, 0.62], [-0.48, 0.36]], w: [0.5, 0.35] });
    add({ c: 'steel', h: 0.16, ends: [false, false], pts: [[-0.2, 1.12], [-0.5, 1.05], [-0.8, 0.98]], w: [0.75, 1.15, 0.85] });
    add({ c: 'green', h: 0.08, ends: [false, false], pts: [[-0.4, 0.82], [-0.66, 0.6]], w: [0.75, 0.7] });
    add({ c: 'sand', h: 0.09, ends: [false, false], pts: [[-0.72, 0.42], [-1.0, 0.62]], w: [0.5, 0.75] });
    add({ c: 'peri', h: 0.1, ends: [false, false], pts: [[-0.05, PI - 0.42], [0.3, PI - 0.38]], w: [1.5, 1.2] });
    add({ c: 'salmon', h: 0.12, ends: [false, false], pts: [[-0.95, PI - 0.5], [-0.35, PI - 0.36]], w: [1.7, 1.4] });
    add({ c: 'steel', h: 0.12, ends: [false, false], pts: [[-0.7, 1.75], [-0.3, 1.95]], w: [0.9, 0.9] });
  }
  return out;
}

/** Глаз: белок, радужка, зрачок; взгляд прямо. */
function eye(s: number): Geo[] {
  const band = (a0: number, a1: number, r: number, rows: number, c: 'eye' | 'iris' | 'pupil') => {
    const pos: number[] = [];
    const idx: number[] = [];
    const A = 20;
    for (let i = 0; i <= rows; i++) {
      const a = a0 + ((a1 - a0) * i) / rows;
      for (let j = 0; j < A; j++) {
        const p = (2 * PI * j) / A;
        pos.push(s * EYE[0] + r * Math.sin(a) * Math.cos(p), EYE[1] + r * Math.sin(a) * Math.sin(p), EYE[2] + r * Math.cos(a));
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < A; j++) {
        const q = i * A + j;
        const n = i * A + ((j + 1) % A);
        idx.push(q, q + A, n, n, q + A, n + A);
      }
    }
    return solid(pos, idx, c);
  };
  return [band(0, 0.17, EYE_R + 0.015, 2, 'pupil'), band(0.17, 0.42, EYE_R + 0.01, 2, 'iris'), band(0.42, 1.35, EYE_R, 6, 'eye')];
}

// ---------- Кисть и стопа ----------
type Cone = [P3, P3, number, number];

/** Валики сухожилий: веером от x·spread у запястья (y0) к пальцам (y1). 1 — на гребне. */
function cords(x: number, y: number, to: number[], y0: number, y1: number, spread: number): number {
  if (y < y0 || y > y1) return 0;
  const t = (y - y0) / (y1 - y0);
  let best = 9;
  for (const e of to) best = Math.min(best, Math.abs(x - e * (spread + (1 - spread) * t)));
  return Math.exp(-((best / 0.2) ** 2)) * smooth(0, 0.15, t) * smooth(1, 0.8, t);
}

function fingers(curl: number): Cone[][] {
  const X = [1.32, 0.45, -0.42, -1.24];
  const BY = [3.75, 4.0, 3.85, 3.5];
  const L = [3.2, 3.6, 3.3, 2.6];
  const R = [0.45, 0.46, 0.44, 0.39];
  const bend = [12 + 70 * curl, 14 + 80 * curl, 10 + 60 * curl];
  const out: Cone[][] = [];
  for (let f = 0; f < 4; f++) {
    let p: P3 = [X[f], BY[f] - 0.2, 0];
    let a = 0;
    const spread = (1 - curl) * X[f] * 0.075;
    const one: Cone[] = [];
    [0.46, 0.31, 0.23].forEach((k, j) => {
      a += bend[j] * D;
      const l = L[f] * k;
      const q: P3 = [p[0] + spread * l, p[1] + Math.cos(a) * l, p[2] + Math.sin(a) * l];
      one.push([p, q, R[f] * (1 - j * 0.08), R[f] * (0.92 - j * 0.08)]);
      p = q;
    });
    out.push(one);
  }
  const mix = (a: P3, b: P3): P3 => [a[0] + (b[0] - a[0]) * curl, a[1] + (b[1] - a[1]) * curl, a[2] + (b[2] - a[2]) * curl];
  const t0 = mix([1.0, 0.9, 0.3], [1.0, 1.0, 0.5]);
  const t1 = mix([2.0, 2.4, 0.65], [1.85, 2.4, 1.45]);
  const t2 = mix([2.55, 3.65, 0.8], [1.45, 3.4, 2.3]);
  const t3 = mix([2.75, 4.5, 0.85], [0.45, 3.8, 2.5]);
  out.push([[t0, t1, 0.62, 0.52], [t1, t2, 0.5, 0.45], [t2, t3, 0.44, 0.36]]);
  return out;
}

/** Оболочка с координатами «вдоль и поперёк»: для кисти и стопы. */
function flat(S: Shell): Base {
  const n = S.pos.length / 3;
  const pa = new Float32Array(n);
  const pb = new Float32Array(n);
  const one = new Float32Array(n).fill(1);
  const side = new Int8Array(n);
  for (let v = 0; v < n; v++) {
    pa[v] = S.pos[v * 3 + 1];
    pb[v] = S.pos[v * 3];
    side[v] = S.nrm[v * 3 + 2] >= 0 ? 1 : -1;
  }
  return { n, pos: S.pos, nrm: S.nrm, idx: S.idx, pa, pb, sa: one, sb: one, side };
}

/** Кисть: +Y к пальцам, +Z — ладонь, +X — большой палец. curl 0 — раскрыта, 1 — кулак. */
function handGeo(curl: number): Geo {
  const F = fingers(curl);
  const f: Field = (x, y, z) => {
    let d = cone(x, y, z, [0, -0.9, 0], [0, 0.6, 0], 1.12, 1.1);
    d = Math.max(d, -(y + 0.9));
    d = smin(d, ell(x, y - 2.2, z, 1.85, 2.4, 0.86), 0.9);
    d = smin(d, ell(x - 1.05, y - 1.55, z - 0.5, 0.78, 1.35, 0.66), 0.5);
    d = smin(d, ell(x + 1.05, y - 1.7, z - 0.36, 0.7, 1.5, 0.6), 0.5);
    let g = 9;
    for (const one of F) {
      let q = 9;
      for (const [a, b, ra, rb] of one) q = smin(q, cone(x, y, z, a, b, ra, rb), 0.12);
      g = smin(g, q, 0.05);
    }
    d = smin(d, g, 0.42);
    // Сухожилия разгибателей на тыле кисти.
    return z < 0.1 ? d - cords(x, y, [1.3, 0.45, -0.42, -1.22], -0.4, 3.9, 0.3) * 0.1 * smooth(0.1, -0.35, z) : d;
  };
  const S = shell(f, [-2.4, -1.4, -1.6], [3.6, 8.2, 3.6], 0.2);
  return sculpt(
    flat(S),
    [
      { c: 'salmon', h: 0.1, side: 1, pts: [[0.5, 0.75], [2.4, 1.4]], w: [0.55, 0.6] },
      { c: 'purple', h: 0.1, side: 1, pts: [[0.5, -0.95], [2.8, -1.15]], w: [0.5, 0.5] },
      { c: 'green', h: 0.08, side: -1, pts: [[1.2, 0.95], [3, 1.45]], w: [0.35, 0.4] },
    ],
    { bare: 0.03, groove: 0.1 },
  );
}

/** Стопа: +Y к носку, +Z — подъём, +X — наружу. Начало — под щиколоткой. */
function footGeo(): Geo {
  const toes: [number, number, number][] = [[-1.35, 11.0, 0.68], [-0.38, 11.0, 0.47], [0.42, 10.6, 0.45], [1.12, 10.1, 0.43], [1.72, 9.4, 0.41]];
  const f: Field = (x, y, z) => {
    let d = ell(x, y + 0.7, z + 0.55, 1.5, 1.75, 1.75);
    d = smin(d, cone(x, y, z, [0, 0.1, 1.6], [0, 0.1, 0.2], 1.42, 1.5), 0.8);
    d = smin(d, cone(x, y, z, [-0.1, 1.2, 0.35], [-0.35, 6.2, -0.75], 1.45, 1.0), 1.1);
    d = smin(d, cone(x, y, z, [0.55, 0.6, -0.7], [1.05, 6.6, -1.1], 1.15, 0.85), 1.0);
    d = smin(d, ell(x - 0.1, y - 7.2, z + 1.0, 2.15, 1.7, 0.95), 1.0);
    let g = 9;
    for (const [tx, end, r] of toes) {
      const m: P3 = [tx, 8.0 + (end - 8.0) * 0.5, -0.95 + r * 0.25];
      let q = cone(x, y, z, [tx * 0.9, 7.2, -1.0], m, r * 1.05, r);
      q = smin(q, cone(x, y, z, m, [tx * 1.02, end - r, -1.85 + r], r, r * 0.95), 0.12);
      g = smin(g, q, 0.05);
    }
    d = smin(d, g, 0.4);
    // Подошва плоская, свод с внутренней стороны.
    d = cut(d, z + 1.88, 0.25);
    d = cut(d, ell(x + 2.1, y - 2.9, z + 2.1, 1.2, 2.6, 0.8), 0.5);
    // Сухожилия разгибателей идут веером от щиколотки к пальцам.
    return z > -1 ? d - cords(x, y, [-1.3, -0.4, 0.4, 1.1, 1.7], 0.6, 8.4, 0.34) * 0.15 * smooth(-1, -0.4, z) : d;
  };
  const S = shell(f, [-2.6, -3, -2.4], [2.8, 11.6, 3.4], 0.25);
  return sculpt(
    flat(S),
    [
      { c: 'green', h: 0.14, side: 1, pts: [[1.6, 0.75], [4.4, 1.35]], w: [0.55, 0.45] },
      { c: 'peri', h: 0.14, side: -1, pts: [[-1, 0], [3, 0], [6.4, 0]], w: [0.8, 1.1, 0.9] },
    ],
    { bare: 0.03, groove: 0.1, skin: footSkin },
  );
}

/** Всё тело по частям, каждая часть в своей системе координат. */
export function buildAnatomy(): Anatomy {
  const head = sculpt(headBase(0.23), headMuscles(), { bare: 0.02, groove: 0.35 });
  return {
    torso: sculpt(tube(torsoShape, -4.8, BONE.spine, 1.2, 0.8, 148, STEP, 0.88), torsoMuscles(), { wide: 1.22, skin: torsoSkin }),
    neck: sculpt(tube(neckShape, 0, NECK_LEN, 0.6, 0.6, 64, 0.4), neckMuscles(), { wide: 1.2 }),
    head: merge([head, ...eye(1), ...eye(-1)]),
    arm: sculpt(tube(armShape, 0, BONE.upper + BONE.fore, 3.1, 1.0, 72, STEP, 0.96), ARM, { wide: 1.25, skin: armSkin }),
    leg: sculpt(tube(legShape, -6.5, BONE.thigh + BONE.shin, 1.6, 1.3, 92, STEP, 0.96), LEG, { wide: 1.25, skin: legSkin }),
    foot: footGeo(),
    handOpen: handGeo(0),
    handFist: handGeo(1),
  };
}
