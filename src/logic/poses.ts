// Анимации упражнений: ключевые позы, темп и снаряды. Атлет смотрит вправо, пол y = 0.
import type { SchemeId } from './exercises';
import { BALL, BONE, bendToward, onArc, straightBody, type Pose, type V } from './rig';

export type WarmId = 'wMarch' | 'wArmCircles' | 'wSideBend' | 'wallPush';
export type StretchId = 'sQuad' | 'sHam' | 'sChest' | 'sChild';
export type AnimId = SchemeId | WarmId | StretchId | 'stand';

export type Prop =
  | { k: 'mat'; x0: number; x1: number }
  /** Стул: x — центр сиденья, back — где спинка (−1 слева, 1 справа, 0 табурет) */
  | { k: 'chair'; x: number; back: -1 | 0 | 1 }
  | { k: 'table'; x0: number; x1: number; h: number }
  | { k: 'wall'; x: number }
  | { k: 'bar'; x: number; y: number }
  /** Скамья зала; back — x спинки, если есть */
  | { k: 'bench'; x0: number; x1: number; h: number; back?: number }
  | { k: 'db'; hand: 0 | 1 }
  /** Рюкзак: на лямке под рукой, у груди или над головой между ладонями */
  | { k: 'pack'; hand: 0 | 1 | 'both'; hold?: 'chest' | 'press' }
  | { k: 'pulldown' }
  | { k: 'cableRow' };

export interface Anim {
  frames: Pose[];
  /** Секунд на один повтор */
  sec: number;
  mode?: 'pingpong' | 'loop';
  timing?: number[];
  view?: 'side' | 'front';
  props?: Prop[];
}

// ---------- Мерки ----------
const ANK = 3.5; // щиколотка над полом, стопа на полу
const MAT = 1.2; // толщина коврика
const SEAT = 25; // высота сиденья стула
const H = 50.2; // таз стоя
const SH = H + BONE.shoulderAt; // плечо стоя
/** От щиколотки до плеча, тело прямое */
const BODY = BONE.thigh + BONE.shin + BONE.shoulderAt - 0.08;
const KNEE_BODY = BONE.thigh + BONE.shoulderAt - 0.4;
/** Щиколотка над опорой, когда стоишь на пальцах: пятка поднята, стопа наклонена на p градусов. */
export const tipToe = (p: number) => BALL.up + BALL.at * Math.sin((p * Math.PI) / 180) + BALL.down * Math.cos((p * Math.PI) / 180);

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
/** Дальняя рука или нога чуть позади ближней — так видно, что их две. */
const both = (v: V, dx = -1.5, dy = 0): [V, V] => [v, [v[0] + dx, v[1] + dy]];
const shoulderOf = (hip: V, spine: number): V => add(hip, [BONE.shoulderAt * Math.cos((spine * Math.PI) / 180), BONE.shoulderAt * Math.sin((spine * Math.PI) / 180)]);
const hang = (hip: V, spine: number, dx = 3): V => add(shoulderOf(hip, spine), [dx, -30]);

const stand = (over: Partial<Pose> = {}): Pose => ({
  hip: [0, H],
  spine: 90,
  hand: both([3, SH - 30]),
  foot: both([3, ANK], -2.5),
  ...over,
});

/** Тело прямое, опора на стопы (или колени) pivot, плечо на высоте shY. */
function lean(pivot: V, shY: number, hand: V, over: Partial<Pose> = {}, r = BODY): Pose {
  const sh = onArc(pivot, r, shY);
  const { hip, spine } = straightBody(pivot, sh);
  return { hip, spine, hand: both(hand), foot: both(pivot, -1.5), ...over };
}

/** Колено сгибается так, чтобы оказаться рядом с want. */
function kneeAt(hip: V, ankle: V, want: V) {
  return bendToward(hip, ankle, BONE.thigh, BONE.shin, want);
}
function elbowAt(shoulder: V, wrist: V, want: V, upperK = 1) {
  return bendToward(shoulder, wrist, BONE.upper * upperK, BONE.fore, want);
}

// ---------- Отжимания ----------
const pushIncline: Anim = {
  sec: 2.4,
  props: [{ k: 'table', x0: 30, x1: 66, h: 42 }],
  frames: [
    lean([-30, tipToe(38)], 64, [33, 44.5], { toe: [-38, -38] }),
    lean([-30, tipToe(38)], 53, [33, 44.5], { toe: [-38, -38] }),
  ],
};

function kneel(shY: number, hand: V): Pose {
  const K: V = [-20, 3.8];
  const sh = onArc(K, KNEE_BODY, shY);
  const { hip, spine } = straightBody(K, sh);
  const ankle: V = [-43, 5];
  const kb = kneeAt(hip, ankle, K);
  return { hip, spine, hand: both(hand), foot: both(ankle, -1.5), knee: [kb, kb], toe: [180, 180] };
}
const pushKnee: Anim = {
  sec: 2.4,
  props: [{ k: 'mat', x0: -54, x1: 34 }],
  frames: [kneel(31, [24, 2.5]), kneel(15, [24, 2.5])],
};

const pushFull: Anim = {
  sec: 2.4,
  props: [{ k: 'mat', x0: -62, x1: 30 }],
  frames: [lean([-52, MAT + tipToe(65)], 33, [18, 2.5], { toe: [-65, -65] }), lean([-52, MAT + tipToe(65)], 16, [18, 2.5], { toe: [-65, -65] })],
};

const pushDecline: Anim = {
  sec: 2.6,
  props: [{ k: 'chair', x: -50, back: -1 }],
  frames: [lean([-50, SEAT + tipToe(72)], 33, [22, 2.5], { toe: [-72, -72] }), lean([-50, SEAT + tipToe(72)], 17, [22, 2.5], { toe: [-72, -72] })],
};

// ---------- Спина ----------
const hingeHip: V = [-8, 44];
const rowTwo: Anim = {
  sec: 2.6,
  props: [{ k: 'pack', hand: 'both' }],
  frames: [
    { hip: hingeHip, spine: 35, head: 48, hand: both([14, 30]), foot: both([3, ANK], -2.5) },
    { hip: hingeHip, spine: 35, head: 48, hand: both([4, 44]), foot: both([3, ANK], -2.5) },
  ],
};

function rowOnePose(hand: V): Pose {
  const hip: V = [2, 50];
  const sh = shoulderOf(hip, 0);
  const farKnee: V = [3, 28.3];
  const farAnkle: V = [-19, 30.5];
  const farHand: V = [20.5, 27.5];
  return {
    hip,
    spine: 0,
    head: -8,
    hand: [hand, farHand],
    foot: [[-2, ANK], farAnkle],
    knee: [1, kneeAt(hip, farAnkle, farKnee)],
    elbow: [elbowAt(sh, hand, add(sh, [-12, 6])), elbowAt(sh, farHand, add(sh, [-4, -14]))],
    toe: [0, 185],
  };
}
const rowOne: Anim = {
  sec: 2.6,
  props: [{ k: 'chair', x: 9, back: 0 }, { k: 'pack', hand: 0 }],
  frames: [rowOnePose([27, 22]), rowOnePose([10, 40])],
};

const BAR: V = [0, 122];
function hangPose(hip: V, spine: number, upperK: number): Pose {
  const hand: V = [1, 121];
  return {
    hip,
    spine,
    hand: both(hand, -1.5, 0),
    foot: both(add(hip, [-12, -40]), -2),
    elbow: [-1, -1],
    upperK,
    toe: [-60, -60],
  };
}
const pullBottom = hangPose([-1, 64.5], 90, 1);
const pullTop = hangPose([-3, 89], 88, 0.55);
const pullup: Anim = { sec: 3, props: [{ k: 'bar', x: BAR[0], y: BAR[1] }], frames: [pullBottom, pullTop] };
const pullNeg: Anim = {
  sec: 5,
  timing: [0.78, 0.22],
  props: [{ k: 'bar', x: BAR[0], y: BAR[1] }],
  frames: [pullTop, pullBottom],
};

// ---------- Ноги ----------
const squatTop = stand({ hand: both([6, 48]), elbow: [-1, -1] });
const squatChair: Anim = {
  sec: 2.8,
  props: [{ k: 'chair', x: -17, back: -1 }],
  frames: [squatTop, { hip: [-13, 31.5], spine: 54, head: 74, hand: both([32, 53]), foot: both([3, ANK], -2.5), elbow: [-1, -1] }],
};
const squat: Anim = {
  sec: 2.8,
  frames: [squatTop, { hip: [-14.5, 28], spine: 52, head: 74, hand: both([31.5, 49]), foot: both([3, ANK], -2.5), elbow: [-1, -1] }],
};
const squatGoblet: Anim = {
  sec: 3,
  props: [{ k: 'pack', hand: 'both', hold: 'chest' }],
  frames: [
    stand({ hand: both([12, 61], -1) }),
    { hip: [-13, 28.5], spine: 60, head: 75, hand: both(add(shoulderOf([-13, 28.5], 60), [13, -11]), -1), foot: both([3, ANK], -2.5) },
  ],
};

function lungePose(hip: V, back: V, toe: number): Pose {
  return {
    hip,
    spine: 88,
    hand: both(hang(hip, 88, 3)),
    foot: [back, [8, ANK]],
    toe: [toe, 0],
  };
}
const lungeBack: Anim = {
  sec: 3.4,
  frames: [
    lungePose([0, H], [1, ANK], 0),
    lungePose([-4, 44], [-20, 13], -45),
    lungePose([-9, 28.5], [-34, tipToe(70)], -70),
  ],
};
// Сдвигаем переднюю ногу в первой позе к стойке
lungeBack.frames[0].foot = both([3, ANK], -2.5);

function splitPose(hip: V): Pose {
  return {
    hip,
    spine: 87,
    hand: both(hang(hip, 87, 3)),
    foot: [[-31, 29.5], [10, ANK]],
    knee: [1, 1],
    toe: [185, 0],
  };
}
const splitSquat: Anim = {
  sec: 3,
  props: [{ k: 'chair', x: -39, back: -1 }],
  frames: [splitPose([-6, 46.5]), splitPose([-9, 26])],
};

// ---------- Плечи ----------
const pressStand: Anim = {
  sec: 2.6,
  props: [{ k: 'pack', hand: 'both', hold: 'press' }],
  frames: [stand({ hand: both([12, 68], -1) }), stand({ hand: both([3.5, 105], -1), head: 92 })],
};
const pike: Anim = {
  sec: 2.8,
  props: [{ k: 'mat', x0: -46, x1: 28 }],
  frames: [
    { hip: [-8, 47.5], spine: -36.9, hand: both([16, 2.5]), foot: both([-33, MAT + tipToe(40)]), toe: [-40, -40] },
    { hip: [-2, 42], spine: -58.7, hand: both([16, 2.5]), foot: both([-33, MAT + tipToe(40)]), toe: [-40, -40] },
  ],
};
const pikeHigh: Anim = {
  sec: 2.8,
  props: [{ k: 'chair', x: -34, back: -1 }],
  frames: [
    { hip: [8, 56], spine: -81.2, hand: both([15, 2.5]), foot: both([-32, SEAT + tipToe(60)]), toe: [-60, -60] },
    { hip: [12.8, 46.8], spine: -82, hand: both([15, 2.5]), foot: both([-32, SEAT + tipToe(60)]), toe: [-60, -60] },
  ],
};

// ---------- Пресс ----------
function plankPose(shY: number): Pose {
  const p = lean([-52, MAT + tipToe(65)], shY, [34.5, 3], { toe: [-65, -65], elbow: [-1, -1] });
  p.hand = [[34.5, 3], [33, 3]];
  return p;
}
const plank: Anim = {
  sec: 3.6,
  props: [{ k: 'mat', x0: -62, x1: 42 }],
  frames: [plankPose(19), plankPose(19.6)],
};

function sidePlankPose(shY: number): Pose {
  const sh = onArc([-52, 6], BODY, shY);
  const { hip, spine } = straightBody([-52, 6], sh);
  return {
    hip,
    spine,
    hand: [[35, 3.2], add(hip, [1.5, 7])],
    foot: [[-52, 4], [-53, 9]],
    elbow: [-1, -1],
    knee: [1, 1],
    toe: [0, 0],
  };
}
const sidePlank: Anim = {
  sec: 3.6,
  view: 'front',
  props: [{ k: 'mat', x0: -62, x1: 44 }],
  frames: [sidePlankPose(28), sidePlankPose(29)],
};

// ---------- Зал ----------
function benchPose(hand: V, upperK: number, spread: number): Pose {
  return {
    spread,
    hip: [-18, 31],
    spine: 0,
    head: 0,
    face: -1,
    hand: both(hand, -1.5, 0),
    foot: both([-40, ANK], -2.5),
    elbow: [1, 1],
    upperK,
  };
}
const benchDb: Anim = {
  sec: 2.8,
  props: [{ k: 'bench', x0: -34, x1: 30, h: 25 }, { k: 'db', hand: 1 }, { k: 'db', hand: 0 }],
  // Внизу предплечья отвесные, локти под гантелями.
  frames: [benchPose([8, 61.6], 1, 11), benchPose([-0.5, 43.5], 0.55, 21)],
};

function pulldownPose(hand: V, upperK: number): Pose {
  return { hip: [-4, 31], spine: 100, hand: both(hand, -1.5, 0), foot: both([16, ANK], -2.5), elbow: [-1, -1], upperK };
}
const pulldown: Anim = {
  sec: 2.8,
  props: [{ k: 'pulldown' }],
  frames: [pulldownPose([-5, 87], 1), pulldownPose([0, 64], 0.5)],
};

function lateralPose(up: boolean): Pose {
  return {
    hip: [0, H],
    spine: 90,
    hand: up ? [[38.5, 73], [-38.5, 73]] : [[13, 46.5], [-13, 46.5]],
    foot: [[7, ANK], [-7, ANK]],
    elbow: [1, -1],
    knee: [1, -1],
    toe: [-20, 200],
  };
}
const lateral: Anim = {
  sec: 2.8,
  view: 'front',
  props: [{ k: 'db', hand: 1 }, { k: 'db', hand: 0 }],
  frames: [lateralPose(false), lateralPose(true)],
};

/** Стойка без снарядов: вид спереди и сзади в карточке упражнения. */
const standPose: Pose = { ...lateralPose(false), hand: [[16.5, 47.5], [-16.5, 47.5]], foot: [[8, ANK], [-8, ANK]] };
const standing: Anim = { sec: 4, view: 'front', frames: [standPose, standPose] };

function seatedPressPose(hand: V, upperK: number, spread: number): Pose {
  return { spread, hip: [-8, 30], spine: 92, hand: both(hand, -1, 0), foot: both([16, ANK], -2.5), elbow: [-1, -1], upperK };
}
const seatedPress: Anim = {
  sec: 2.6,
  props: [{ k: 'bench', x0: -18, x1: 6, h: 25, back: -17 }, { k: 'db', hand: 1 }, { k: 'db', hand: 0 }],
  frames: [seatedPressPose([-5, 61.5], 0.62, 20.5), seatedPressPose([-7, 86.5], 1, 11)],
};

function cablePose(spine: number, hand: V): Pose {
  return { hip: [-12, 17], spine, hand: both(hand, -1, 0), foot: both([26, 14], -1.5), knee: [1, 1], toe: [80, 80] };
}
const cableRow: Anim = {
  sec: 2.8,
  props: [{ k: 'cableRow' }],
  frames: [cablePose(72, [24, 34]), cablePose(98, [-5, 31])],
};

const rdl: Anim = {
  sec: 3.2,
  props: [{ k: 'db', hand: 1 }, { k: 'db', hand: 0 }],
  frames: [stand(), { hip: [-12.3, 45.4], spine: 14, head: 25, hand: both([15.5, 21]), foot: both([3, ANK], -2.5) }],
};

function curlPose(theta: number): Pose {
  const sh: V = [0, SH];
  const E: V = [1.5, SH - 15.9];
  const hand = add(E, [15 * Math.cos((theta * Math.PI) / 180), 15 * Math.sin((theta * Math.PI) / 180)]);
  const farHand: V = [hand[0] - 1.5, hand[1]];
  return {
    ...stand(),
    hand: [hand, farHand],
    elbow: [elbowAt(sh, hand, E), elbowAt(sh, farHand, [E[0] - 1.5, E[1]])],
  };
}
const curl: Anim = {
  sec: 2.6,
  props: [{ k: 'db', hand: 1 }, { k: 'db', hand: 0 }],
  frames: [curlPose(-84), curlPose(0), curlPose(72)],
};

// ---------- Разминка ----------
function marchPose(knee: 0 | 1 | null): Pose {
  const up: V = [11, 27];
  const down: V = [3, ANK];
  const fwd: V = [13, 58];
  const back: V = [-7, 51];
  const mid: V = [3, 47];
  return {
    hip: [0, H + (knee === null ? 0 : 0.6)],
    spine: 90,
    head: 90,
    hand: knee === 0 ? [back, fwd] : knee === 1 ? [fwd, back] : [mid, add(mid, [-1.5, 0])],
    foot: knee === 0 ? [up, add(down, [-2.5, 0])] : knee === 1 ? [down, add(up, [-2, 0])] : both(down, -2.5),
    toe: knee === 0 ? [-25, 0] : knee === 1 ? [0, -25] : [0, 0],
  };
}
const wMarch: Anim = { sec: 1.5, mode: 'loop', frames: [marchPose(0), marchPose(null), marchPose(1), marchPose(null)] };

const wArmCircles: Anim = {
  sec: 2.4,
  mode: 'loop',
  frames: [-90, -45, 0, 45, 90, 135, 180, 225].map((a) => {
    const h = add([0, SH], [29.5 * Math.cos((a * Math.PI) / 180), 29.5 * Math.sin((a * Math.PI) / 180)]);
    return stand({ hand: [h, add(h, [-1.5, 0])], elbow: [-1, -1] });
  }),
};

function sideBendPose(spine: number): Pose {
  return {
    hip: [0, H],
    spine,
    head: spine + (spine - 90) * 0.3,
    hand: [[10.5, 51], [-10.5, 51]],
    foot: [[9, ANK], [-9, ANK]],
    elbow: [1, -1],
    knee: [1, -1],
    toe: [-20, 200],
  };
}
const wSideBend: Anim = { sec: 4, view: 'front', frames: [sideBendPose(106), sideBendPose(74)] };

const wallPush: Anim = {
  sec: 2.2,
  props: [{ k: 'wall', x: 34 }],
  frames: [lean([-14, ANK], 74, [32.5, 75], { toe: [0, 0] }), lean([-14, ANK], 70, [32.5, 75], { toe: [0, 0] })],
};

// ---------- Заминка ----------
function quadPose(bob: number): Pose {
  const hip: V = [0, H + bob];
  const ankle: V = [-12.5, 42 + bob];
  const knee: V = [3, 25.5 + bob];
  return {
    hip,
    spine: 90,
    hand: [add(ankle, [0.5, 1]), [25, 70]],
    foot: [ankle, [1, ANK]],
    knee: [kneeAt(hip, ankle, knee), 1],
    toe: [175, 0],
  };
}
const sQuad: Anim = { sec: 4, props: [{ k: 'wall', x: 28 }], frames: [quadPose(0), quadPose(-0.4)] };

function hamPose(spine: number, hand: V): Pose {
  return { hip: [-8, 48.5], spine, head: spine - 8, hand: both(hand), foot: both([3, ANK], -2.5) };
}
const sHam: Anim = { sec: 4.4, frames: [hamPose(-34, [17, 6]), hamPose(-40, [15.5, 4])] };

const sChest: Anim = {
  sec: 4.4,
  frames: [stand({ spine: 92, head: 98, hand: both([-14, 48], 1) }), stand({ spine: 94, head: 101, hand: both([-16, 49], 1) })],
};

function childPose(spine: number): Pose {
  const hip: V = [-9.5, 16];
  const sh = shoulderOf(hip, spine);
  const hand: V = [44, 3];
  return {
    hip,
    spine,
    head: spine - 18,
    hand: both(hand),
    foot: both([-11, 3]),
    knee: [kneeAt(hip, [-11, 3], [12, 3.5]), kneeAt(hip, [-12.5, 3], [10.5, 3.5])],
    elbow: [elbowAt(sh, hand, [31, 13]), elbowAt(sh, add(hand, [-1.5, 0]), [31, 13])],
    toe: [180, 180],
  };
}
const sChild: Anim = {
  sec: 4.4,
  props: [{ k: 'mat', x0: -26, x1: 56 }],
  frames: [childPose(-2), childPose(0)],
};

export const ANIMS: Record<AnimId, Anim> = {
  pushIncline,
  pushKnee,
  pushFull,
  pushDecline,
  rowTwo,
  rowOne,
  pullNeg,
  pullup,
  squatChair,
  squat,
  squatGoblet,
  lungeBack,
  splitSquat,
  pressStand,
  pike,
  pikeHigh,
  plank,
  sidePlank,
  benchDb,
  pulldown,
  lateral,
  seatedPress,
  cableRow,
  rdl,
  curl,
  warmup: wMarch,
  wMarch,
  wArmCircles,
  wSideBend,
  wallPush,
  sQuad,
  sHam,
  sChest,
  sChild,
  stand: standing,
};

export const ALL_ANIMS = Object.keys(ANIMS) as AnimId[];

/** Сколько точек цикла проверять для рамки кадра и в тестах. */
export const SAMPLES = 16;
