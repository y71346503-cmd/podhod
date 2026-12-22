// Карточка упражнения: техника, частые ошибки, дыхание и какие мышцы работают.
import type { SchemeId } from './exercises';
import type { AnimId } from './poses';

export type MuscleId =
  | 'chest'
  | 'frontDelt'
  | 'sideDelt'
  | 'rearDelt'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'traps'
  | 'lats'
  | 'lowerBack'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export const MUSCLE_RU: Record<MuscleId, string> = {
  chest: 'грудь',
  frontDelt: 'передние дельты',
  sideDelt: 'средние дельты',
  rearDelt: 'задние дельты',
  biceps: 'бицепс',
  triceps: 'трицепс',
  forearms: 'предплечья',
  abs: 'пресс',
  obliques: 'косые мышцы',
  traps: 'трапеция',
  lats: 'широчайшие',
  lowerBack: 'поясница',
  glutes: 'ягодицы',
  quads: 'передняя поверхность бедра',
  hamstrings: 'задняя поверхность бедра',
  calves: 'икры',
};

export interface Technique {
  how: string[];
  mistakes: string[];
  breath: string;
  main: MuscleId[];
  also: MuscleId[];
}

const PUSH_BREATH = 'Вниз — вдох, вверх — выдох';
const PULL_BREATH = 'Тянешь — выдох, отпускаешь — вдох';
const LEG_BREATH = 'Вниз — вдох, вверх — выдох';

export const TECH: Record<Exclude<SchemeId, 'warmup'>, Technique> = {
  pushIncline: {
    how: ['Руки на край стола чуть шире плеч', 'Отойди ногами назад, тело прямое', 'Опусти грудь к краю стола', 'Выжми себя обратно'],
    mistakes: ['Таз провисает или торчит вверх', 'Локти разведены в стороны'],
    breath: PUSH_BREATH,
    main: ['chest', 'triceps'],
    also: ['frontDelt', 'abs'],
  },
  pushKnee: {
    how: ['Колени на коврике, руки под плечами', 'Колени, таз и плечи на одной линии', 'Опусти грудь почти до пола', 'Выжми себя вверх'],
    mistakes: ['Таз задран вверх', 'Локти разведены в стороны'],
    breath: PUSH_BREATH,
    main: ['chest', 'triceps'],
    also: ['frontDelt', 'abs'],
  },
  pushFull: {
    how: ['Руки под плечами, ноги вместе', 'Тело прямое от пяток до макушки', 'Опусти грудь почти до пола', 'Выжми себя вверх'],
    mistakes: ['Провисает поясница', 'Голова тянется к полу раньше груди'],
    breath: PUSH_BREATH,
    main: ['chest', 'triceps'],
    also: ['frontDelt', 'abs'],
  },
  pushDecline: {
    how: ['Ноги на стул, руки на пол под плечами', 'Тело прямое, пресс напряжён', 'Опусти грудь к полу', 'Выжми себя вверх'],
    mistakes: ['Прогиб в пояснице', 'Стул не прижат к стене и уезжает'],
    breath: PUSH_BREATH,
    main: ['chest', 'frontDelt', 'triceps'],
    also: ['abs'],
  },
  rowTwo: {
    how: ['Стопы на ширине плеч, колени мягкие', 'Наклонись вперёд с прямой спиной', 'Тяни рюкзак к животу', 'Сведи лопатки и медленно опусти'],
    mistakes: ['Круглая спина', 'Рывок корпусом вместо рук'],
    breath: PULL_BREATH,
    main: ['lats', 'rearDelt', 'biceps'],
    also: ['traps', 'lowerBack', 'forearms'],
  },
  rowOne: {
    how: ['Колено и рука на стуле, спина ровная', 'Рюкзак в свободной руке', 'Тяни локоть вдоль тела к поясу', 'Медленно опусти до прямой руки'],
    mistakes: ['Корпус разворачивается за рукой', 'Тянешь к плечу, а не к поясу'],
    breath: PULL_BREATH,
    main: ['lats', 'rearDelt', 'biceps'],
    also: ['traps', 'forearms'],
  },
  pullNeg: {
    how: ['Встань на стул, возьмись сверху', 'Подбородок над перекладиной', 'Убери ноги и опускайся 3–5 секунд', 'Внизу встань на стул и повтори'],
    mistakes: ['Падаешь вниз за секунду', 'Внизу бросаешь плечи — держи их собранными'],
    breath: 'Опускаешься — плавный выдох',
    main: ['lats', 'biceps'],
    also: ['rearDelt', 'forearms', 'abs'],
  },
  pullup: {
    how: ['Хват сверху чуть шире плеч', 'Повисни на прямых руках', 'Тяни грудь к перекладине', 'Опустись до прямых рук'],
    mistakes: ['Раскачка ногами', 'Половина движения'],
    breath: 'Вверх — выдох, вниз — вдох',
    main: ['lats', 'biceps'],
    also: ['rearDelt', 'forearms', 'abs'],
  },
  squatChair: {
    how: ['Стул сзади, стопы на ширине плеч', 'Таз назад и вниз, руки вперёд', 'Коснись стула, не садись', 'Встань, толкаясь пятками'],
    mistakes: ['Колени заваливаются внутрь', 'Пятки отрываются от пола'],
    breath: LEG_BREATH,
    main: ['quads', 'glutes'],
    also: ['hamstrings', 'abs'],
  },
  squat: {
    how: ['Стопы на ширине плеч, носки чуть в стороны', 'Таз назад и вниз, как на стул', 'Бёдра до параллели с полом', 'Встань, толкаясь пятками'],
    mistakes: ['Колени заваливаются внутрь', 'Пятки отрываются от пола'],
    breath: LEG_BREATH,
    main: ['quads', 'glutes'],
    also: ['hamstrings', 'abs'],
  },
  squatGoblet: {
    how: ['Рюкзак у груди, локти вниз', 'Садись глубоко, спина прямая', 'Колени по линии носков', 'Встань, толкаясь пятками'],
    mistakes: ['Рюкзак тянет вперёд, спина круглая', 'Пятки отрываются от пола'],
    breath: LEG_BREATH,
    main: ['quads', 'glutes'],
    also: ['hamstrings', 'abs', 'lowerBack'],
  },
  lungeBack: {
    how: ['Встань ровно', 'Шагни назад одной ногой', 'Опустись: заднее колено почти до пола', 'Вернись и смени ногу'],
    mistakes: ['Переднее колено уходит за носок', 'Корпус падает вперёд'],
    breath: LEG_BREATH,
    main: ['quads', 'glutes'],
    also: ['hamstrings', 'calves'],
  },
  splitSquat: {
    how: ['Задняя нога носком на стуле', 'Передняя стопа далеко впереди', 'Опускайся прямо вниз', 'Встань через переднюю пятку'],
    mistakes: ['Стоишь слишком близко к стулу', 'Переднее колено валится внутрь'],
    breath: LEG_BREATH,
    main: ['quads', 'glutes'],
    also: ['hamstrings', 'calves'],
  },
  pressStand: {
    how: ['Стопы на ширине плеч, пресс напряжён', 'Рюкзак у груди двумя руками', 'Выжми вверх над головой', 'Медленно верни к груди'],
    mistakes: ['Прогиб в пояснице', 'Жмёшь вперёд, а не вверх'],
    breath: 'Вверх — выдох, вниз — вдох',
    main: ['frontDelt', 'sideDelt', 'triceps'],
    also: ['traps', 'abs'],
  },
  pike: {
    how: ['Руки и ноги на полу, таз вверх', 'Тело — перевёрнутая «V»', 'Сгибай локти, голова вниз между рук', 'Выжми себя обратно'],
    mistakes: ['Локти уходят в стороны', 'Таз опускается — получается обычное отжимание'],
    breath: PUSH_BREATH,
    main: ['frontDelt', 'triceps'],
    also: ['sideDelt', 'chest', 'traps'],
  },
  pikeHigh: {
    how: ['Ноги на стул, руки на полу', 'Таз над плечами', 'Голова вниз между рук', 'Выжми себя вверх'],
    mistakes: ['Руки слишком близко к стулу', 'Стул не прижат к стене'],
    breath: PUSH_BREATH,
    main: ['frontDelt', 'triceps'],
    also: ['sideDelt', 'chest', 'traps'],
  },
  plank: {
    how: ['Локти под плечами', 'Тело прямое от пяток до макушки', 'Напряги пресс и ягодицы', 'Держи и дыши'],
    mistakes: ['Провисает поясница', 'Таз задран вверх'],
    breath: 'Дыши спокойно, не задерживай дыхание',
    main: ['abs'],
    also: ['obliques', 'frontDelt', 'glutes'],
  },
  sidePlank: {
    how: ['Ляг на бок, локоть под плечом', 'Подними таз — тело в линию', 'Держи', 'Смени сторону'],
    mistakes: ['Таз опускается', 'Плечо тянется к уху'],
    breath: 'Дыши спокойно, не задерживай дыхание',
    main: ['obliques'],
    also: ['abs', 'sideDelt', 'glutes'],
  },
  benchDb: {
    how: ['Ляг на скамью, стопы на полу', 'Гантели у груди', 'Выжми вверх над грудью', 'Медленно опусти'],
    mistakes: ['Отрываешь таз от скамьи', 'Опускаешь слишком быстро'],
    breath: PUSH_BREATH,
    main: ['chest', 'triceps'],
    also: ['frontDelt'],
  },
  pulldown: {
    how: ['Сядь, бёдра под валик', 'Хват чуть шире плеч', 'Тяни гриф к верху груди', 'Медленно отпусти вверх'],
    mistakes: ['Тянешь за голову', 'Откидываешься всем корпусом'],
    breath: PULL_BREATH,
    main: ['lats', 'biceps'],
    also: ['rearDelt', 'traps'],
  },
  lateral: {
    how: ['Гантели у бёдер, локти чуть согнуты', 'Подними руки в стороны до плеч', 'Задержись на секунду', 'Медленно опусти'],
    mistakes: ['Поднимаешь выше плеч', 'Раскачиваешь корпус'],
    breath: 'Вверх — выдох, вниз — вдох',
    main: ['sideDelt'],
    also: ['traps', 'frontDelt'],
  },
  seatedPress: {
    how: ['Сядь, спина прижата к спинке', 'Гантели у плеч', 'Выжми вверх', 'Медленно опусти к плечам'],
    mistakes: ['Прогиб в пояснице', 'Гантели уходят далеко вперёд'],
    breath: 'Вверх — выдох, вниз — вдох',
    main: ['frontDelt', 'sideDelt', 'triceps'],
    also: ['traps'],
  },
  cableRow: {
    how: ['Сядь, стопы на упор, колени мягкие', 'Спина прямая', 'Тяни рукоять к животу, сведи лопатки', 'Медленно отпусти вперёд'],
    mistakes: ['Раскачка корпусом', 'Круглая спина'],
    breath: PULL_BREATH,
    main: ['lats', 'rearDelt'],
    also: ['biceps', 'traps', 'lowerBack'],
  },
  rdl: {
    how: ['Гантели у бёдер, колени мягкие', 'Таз назад, спина прямая', 'Гантели скользят вдоль ног до середины голени', 'Встань, сжимая ягодицы'],
    mistakes: ['Круглая спина', 'Приседаешь вместо наклона'],
    breath: LEG_BREATH,
    main: ['hamstrings', 'glutes'],
    also: ['lowerBack', 'forearms'],
  },
  curl: {
    how: ['Гантели в опущенных руках, ладони вперёд', 'Локти прижаты к телу', 'Согни руки к плечам', 'Медленно опусти'],
    mistakes: ['Раскачиваешь корпус', 'Локти уходят вперёд'],
    breath: 'Вверх — выдох, вниз — вдох',
    main: ['biceps'],
    also: ['forearms'],
  },
};

// ---------- Разминка и заминка: по одному движению на экран ----------
export interface Move {
  name: string;
  anim: AnimId;
  /** Секунды; если нет — повторы и кнопка «Дальше» */
  sec?: number;
  reps?: number;
  hint: string;
  /** Что сказать на середине: сменить ногу или направление */
  half?: string;
}

export const WARM_MOVES: Move[] = [
  { name: 'Шаги на месте', anim: 'wMarch', sec: 60, hint: 'Колени повыше, руки работают' },
  { name: 'Круги руками', anim: 'wArmCircles', sec: 60, hint: 'Полминуты вперёд, полминуты назад', half: 'Теперь назад' },
  { name: 'Наклоны в стороны', anim: 'wSideBend', sec: 60, hint: 'Руки на поясе, плавно, без рывков' },
  { name: 'Приседания без веса', anim: 'squat', reps: 10, hint: 'Спокойно, вполсилы' },
  { name: 'Отжимания от стены', anim: 'wallPush', reps: 10, hint: 'Тело прямое, грудь к стене' },
];

export const COOL_MOVES: Move[] = [
  { name: 'Растяжка бедра стоя', anim: 'sQuad', sec: 30, hint: 'По 15 секунд на каждую ногу, держись за стену', half: 'Теперь другая нога' },
  { name: 'Наклон к ногам', anim: 'sHam', sec: 30, hint: 'Колени чуть согнуты, тянись без боли' },
  { name: 'Растяжка груди', anim: 'sChest', sec: 30, hint: 'Сцепи руки за спиной, плечи назад' },
  { name: 'Поза ребёнка', anim: 'sChild', sec: 30, hint: 'Таз к пяткам, руки вперёд, дыши' },
];

export const movesMinutes = (moves: Move[]) =>
  Math.round(moves.reduce((s, m) => s + (m.sec ?? (m.reps ?? 10) * 3), 0) / 60);
