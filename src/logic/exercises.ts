// Каталог упражнений: домашние ступени и упражнения в зале.

export type HomeCode = 'push' | 'pull' | 'legs' | 'shoulders' | 'core';
export type GymId =
  | 'g_bench'
  | 'g_pulldown'
  | 'g_goblet'
  | 'g_lateral'
  | 'g_seated_press'
  | 'g_row'
  | 'g_rdl'
  | 'g_curl';
export type ExId = HomeCode | GymId;

export const HOME_CODES: HomeCode[] = ['push', 'pull', 'legs', 'shoulders', 'core'];

export type SchemeId =
  | 'pushIncline'
  | 'pushKnee'
  | 'pushFull'
  | 'pushDecline'
  | 'rowTwo'
  | 'rowOne'
  | 'pullNeg'
  | 'pullup'
  | 'squatChair'
  | 'squat'
  | 'squatGoblet'
  | 'lungeBack'
  | 'splitSquat'
  | 'pressStand'
  | 'pike'
  | 'pikeHigh'
  | 'plank'
  | 'sidePlank'
  | 'benchDb'
  | 'pulldown'
  | 'lateral'
  | 'seatedPress'
  | 'cableRow'
  | 'rdl'
  | 'curl'
  | 'warmup';

export const WALL = 'Прижми к стене, чтобы не уехал';

export interface StepDef {
  name: string;
  cues: string[];
  scheme: SchemeId;
  /** Удержание в секундах (планка). Тогда «повторы» = секунды. */
  hold?: number;
  needsBar?: boolean;
  perSide?: boolean;
}

export interface HomeExercise {
  code: HomeCode;
  /** Что тренирует: «Грудь» */
  area: string;
  steps: StepDef[];
}

const plankCues = ['Локти под плечами', 'Тело прямое, не провисай', 'Дыши спокойно'];

export const HOME: Record<HomeCode, HomeExercise> = {
  push: {
    code: 'push',
    area: 'Грудь',
    steps: [
      {
        name: 'Отжимания от стола',
        scheme: 'pushIncline',
        cues: ['Тело прямое, как доска', 'Грудь к краю стола', 'Стол: ' + WALL.toLowerCase()],
      },
      {
        name: 'Отжимания с колен',
        scheme: 'pushKnee',
        cues: ['Колени, таз и плечи на одной линии', 'Локти назад, не в стороны', 'Грудь почти до пола'],
      },
      {
        name: 'Отжимания',
        scheme: 'pushFull',
        cues: ['Тело прямое, пресс напряжён', 'Локти назад, не в стороны', 'Грудь почти до пола'],
      },
      {
        name: 'Медленные отжимания',
        scheme: 'pushFull',
        cues: ['Вниз 3 секунды, вверх обычно', 'Тело прямое', 'Локти назад, не в стороны'],
      },
      {
        name: 'Отжимания, ноги на возвышении',
        scheme: 'pushDecline',
        cues: ['Ноги на стул или ступеньку', WALL, 'Не прогибайся в пояснице'],
      },
    ],
  },
  pull: {
    code: 'pull',
    area: 'Спина',
    steps: [
      {
        name: 'Тяга рюкзака двумя руками',
        scheme: 'rowTwo',
        cues: ['В рюкзак 3–5 кг: книги или бутылки', 'Наклонись, спина прямая', 'Тяни к животу, сведи лопатки'],
      },
      {
        name: 'Тяга рюкзака одной рукой с опорой',
        scheme: 'rowOne',
        perSide: true,
        cues: ['Рука и колено на стуле', 'Стул: ' + WALL.toLowerCase(), 'Локоть вдоль тела к поясу'],
      },
      {
        name: 'Тяга одной рукой, рюкзак тяжелее на 1–2 кг',
        scheme: 'rowOne',
        perSide: true,
        cues: ['Добавь в рюкзак 1–2 кг', 'Стул: ' + WALL.toLowerCase(), 'Локоть вдоль тела к поясу'],
      },
      {
        name: 'Медленные подтягивания вниз',
        scheme: 'pullNeg',
        needsBar: true,
        cues: ['Встань на стул, возьмись сверху', 'Стул: ' + WALL.toLowerCase(), 'Опускайся 3–5 секунд до прямых рук'],
      },
      {
        name: 'Подтягивания',
        scheme: 'pullup',
        needsBar: true,
        cues: ['Начинай с прямых рук', 'Подбородок выше перекладины', 'Без раскачки'],
      },
    ],
  },
  legs: {
    code: 'legs',
    area: 'Ноги',
    steps: [
      {
        name: 'Присед до стула',
        scheme: 'squatChair',
        cues: ['Коснись стула и встань', 'Колени туда же, куда носки', 'Стул: ' + WALL.toLowerCase()],
      },
      {
        name: 'Присед',
        scheme: 'squat',
        cues: ['Пятки на полу', 'Таз назад, как на стул', 'Колени по линии носков'],
      },
      {
        name: 'Присед с рюкзаком у груди',
        scheme: 'squatGoblet',
        cues: ['Обними рюкзак у груди', 'Спина прямая', 'Пятки на полу'],
      },
      {
        name: 'Выпады назад',
        scheme: 'lungeBack',
        perSide: true,
        cues: ['Шаг назад, колено почти до пола', 'Переднее колено над стопой', 'Каждой ногой'],
      },
      {
        name: 'Сплит-присед, нога на стуле',
        scheme: 'splitSquat',
        perSide: true,
        cues: ['Задняя нога на стуле', 'Стул: ' + WALL.toLowerCase(), 'Опускайся вниз, не вперёд'],
      },
    ],
  },
  shoulders: {
    code: 'shoulders',
    area: 'Плечи',
    steps: [
      {
        name: 'Жим рюкзака стоя',
        scheme: 'pressStand',
        cues: ['Рюкзак у груди, двумя руками', 'Выжми вверх над головой', 'Не прогибай поясницу'],
      },
      {
        name: '«Уголок», таз вверх',
        scheme: 'pike',
        cues: ['Руки и ноги на полу, таз вверх', 'Голова идёт вниз между рук', 'Локти назад, не в стороны'],
      },
      {
        name: '«Уголок», ноги на возвышении',
        scheme: 'pikeHigh',
        cues: ['Ноги на стул', 'Стул: ' + WALL.toLowerCase(), 'Голова идёт вниз между рук'],
      },
    ],
  },
  core: {
    code: 'core',
    area: 'Пресс',
    steps: [
      { name: 'Планка 20 секунд', scheme: 'plank', hold: 20, cues: plankCues },
      { name: 'Планка 30 секунд', scheme: 'plank', hold: 30, cues: plankCues },
      { name: 'Планка 45 секунд', scheme: 'plank', hold: 45, cues: plankCues },
      { name: 'Планка 60 секунд', scheme: 'plank', hold: 60, cues: plankCues },
      {
        name: 'Боковая планка',
        scheme: 'sidePlank',
        hold: 30,
        perSide: true,
        cues: ['Локоть под плечом', 'Таз не опускай', 'По 30 секунд на каждый бок'],
      },
    ],
  },
};

export interface GymExercise {
  id: GymId;
  name: string;
  /** Группа, к которой относится (для кода изменений и подходов) */
  code: HomeCode;
  cues: string[];
  scheme: SchemeId;
}

export const GYM: Record<GymId, GymExercise> = {
  g_bench: {
    id: 'g_bench',
    name: 'Жим гантелей лёжа',
    code: 'push',
    scheme: 'benchDb',
    cues: ['Лопатки сведены, ступни на полу', 'Гантели опускай к груди', 'Выжимай вверх без рывка'],
  },
  g_pulldown: {
    id: 'g_pulldown',
    name: 'Тяга верхнего блока',
    code: 'pull',
    scheme: 'pulldown',
    cues: ['Грудь вперёд, не раскачивайся', 'Тяни к верху груди', 'Плавно отпускай вверх'],
  },
  g_goblet: {
    id: 'g_goblet',
    name: 'Присед с гантелью',
    code: 'legs',
    scheme: 'squatGoblet',
    cues: ['Гантель у груди', 'Пятки на полу', 'Колени по линии носков'],
  },
  g_lateral: {
    id: 'g_lateral',
    name: 'Подъём гантелей в стороны',
    code: 'shoulders',
    scheme: 'lateral',
    cues: ['Руки чуть согнуты', 'Поднимай до уровня плеч', 'Лёгкий вес, без рывков'],
  },
  g_seated_press: {
    id: 'g_seated_press',
    name: 'Жим гантелей сидя',
    code: 'shoulders',
    scheme: 'seatedPress',
    cues: ['Спина прижата к спинке', 'Гантели от плеч вверх', 'Не прогибай поясницу'],
  },
  g_row: {
    id: 'g_row',
    name: 'Горизонтальная тяга',
    code: 'pull',
    scheme: 'cableRow',
    cues: ['Спина прямая, не раскачивайся', 'Тяни к животу', 'Сведи лопатки'],
  },
  g_rdl: {
    id: 'g_rdl',
    name: 'Румынская тяга с гантелями',
    code: 'legs',
    scheme: 'rdl',
    cues: ['Спина прямая всё время', 'Таз назад, гантели вдоль ног', 'Колени чуть согнуты'],
  },
  g_curl: {
    id: 'g_curl',
    name: 'Сгибание рук с гантелями',
    code: 'pull',
    scheme: 'curl',
    cues: ['Локти прижаты к телу', 'Без раскачки', 'Вниз медленно'],
  },
};

export const GYM_A: ExId[] = ['g_bench', 'g_pulldown', 'g_goblet', 'g_lateral', 'core'];
export const GYM_B: ExId[] = ['g_seated_press', 'g_row', 'g_rdl', 'push', 'g_curl'];

export const isHome = (id: ExId): id is HomeCode => (HOME_CODES as string[]).includes(id);
export const isGym = (id: ExId): id is GymId => id in GYM;

/** Последняя доступная ступень. Без турника спина заканчивается на 3-й. */
export function maxStep(code: HomeCode, hasBar: boolean): number {
  if (code === 'pull' && !hasBar) return 3;
  return HOME[code].steps.length;
}

export function stepDef(code: HomeCode, step: number): StepDef {
  const steps = HOME[code].steps;
  return steps[Math.min(Math.max(step, 1), steps.length) - 1];
}

/** Название упражнения для экрана. */
/** Какая анимация у упражнения на этой ступени. */
export function exScheme(id: ExId, step = 1): SchemeId {
  return isGym(id) ? GYM[id].scheme : stepDef(id, step).scheme;
}

export function exName(id: ExId, step?: number): string {
  if (isGym(id)) return GYM[id].name;
  return stepDef(id, step ?? 1).name;
}

/** Группа «Грудь/Спина/…» */
export function exArea(id: ExId): string {
  // Для расчётов сгибание рук считается вместе со спиной, но работают в нём руки.
  if (id === 'g_curl') return 'Руки';
  return HOME[isGym(id) ? GYM[id].code : id].area;
}

export const LEG_IDS: ExId[] = ['legs', 'g_goblet', 'g_rdl'];
