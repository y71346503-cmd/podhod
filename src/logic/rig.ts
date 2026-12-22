// Скелет атлета для анимаций. Координаты «по-человечески»: пол y = 0, ось y вверх.
// Рост стоя ≈ 95 единиц (1 единица ≈ 1,8 см). Длины костей постоянны: локти и колени
// считаются обратной кинематикой, поэтому руки и ноги не растягиваются в движении.

export type V = [number, number];

export const BONE = {
  spine: 30, // таз → основание шеи
  shoulderAt: 26, // плечевой сустав на позвоночнике
  neck: 9, // основание шеи → центр головы
  head: 7, // радиус головы
  upper: 16, // плечо
  fore: 15, // предплечье до запястья
  thigh: 24,
  shin: 23,
  foot: 9,
  shoulderHalf: 9.4, // полуширина плеч (вид спереди)
  hipHalf: 4.5, // полуширина таза (вид спереди)
} as const;

/** Подушечка стопы: сколько от щиколотки вдоль стопы и вниз от неё, и её радиус. Здесь гнутся пальцы. */
export const BALL = { at: 7.5, down: 2.7, up: 0.7 } as const;

export interface Pose {
  /** Центр таза */
  hip: V;
  /** Направление позвоночника, градусы (90 — стоя) */
  spine: number;
  /** Направление шеи; по умолчанию как позвоночник */
  head?: number;
  /** Цели запястий: [ближняя, дальняя] (вид спереди: [нижняя/правая, верхняя/левая]) */
  hand: [V, V];
  /** Цели щиколоток */
  foot: [V, V];
  /** В какую сторону сгибается локоть: 1 или −1 */
  elbow?: [number, number];
  knee?: [number, number];
  /** Направление стопы от щиколотки к носку, градусы */
  toe?: [number, number];
  /** Куда смотрит грудь относительно позвоночника: 1 — как стоя лицом вправо, −1 — зеркально (лёжа на спине) */
  face?: number;
  /** Ракурс: плечо уходит к зрителю и выглядит короче (жим лёжа) */
  upperK?: number;
  /** На каком расстоянии от середины тела кисти (объёмный вид), если оно меняется в движении */
  spread?: number;
}

export interface Skeleton {
  hip: V;
  neck: V;
  head: V;
  shoulder: [V, V];
  elbow: [V, V];
  wrist: [V, V];
  hipJoint: [V, V];
  knee: [V, V];
  ankle: [V, V];
  toe: [V, V];
  /** Куда смотрит лицо: единичный вектор */
  faceDir: V;
}

const rad = (d: number) => (d * Math.PI) / 180;
export const dir = (deg: number): V => [Math.cos(rad(deg)), Math.sin(rad(deg))];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k];
export const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** Двухзвенная обратная кинематика: где будет локоть/колено и куда дотянется кисть/стопа. */
export function ik(root: V, target: V, l1: number, l2: number, bend: number): { mid: V; end: V } {
  const d0 = dist(root, target);
  const d = Math.min(Math.max(d0, Math.abs(l1 - l2) + 0.001), l1 + l2 - 0.001);
  const base = Math.atan2(target[1] - root[1], target[0] - root[0]);
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const a = Math.acos(Math.min(1, Math.max(-1, cosA)));
  const ang = base + (bend >= 0 ? a : -a);
  const mid: V = [root[0] + l1 * Math.cos(ang), root[1] + l1 * Math.sin(ang)];
  const toT = Math.atan2(target[1] - mid[1], target[0] - mid[0]);
  // Если цель дальше, чем достаёт конечность, кисть остаётся на вытянутой руке.
  const end: V = [mid[0] + l2 * Math.cos(toT), mid[1] + l2 * Math.sin(toT)];
  return { mid, end };
}

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];

/** Сустав с явной стороной сгиба или та сторона, что ближе к pref (анатомически естественная). */
function limb(root: V, target: V, l1: number, l2: number, sign: number | undefined, pref: V) {
  if (sign) return ik(root, target, l1, l2, sign);
  const a = ik(root, target, l1, l2, 1);
  const b = ik(root, target, l1, l2, -1);
  const m: V = [(root[0] + target[0]) / 2, (root[1] + target[1]) / 2];
  return dot(sub(a.mid, m), pref) >= dot(sub(b.mid, m), pref) ? a : b;
}

/** Позиция скелета из позы. front — вид спереди (плечи и таз разнесены в стороны). */
export function solve(p: Pose, front = false): Skeleton {
  const sd = dir(p.spine);
  const perp: V = [-sd[1], sd[0]]; // влево от позвоночника
  const neck = add(p.hip, mul(sd, BONE.spine));
  const head = add(neck, mul(dir(p.head ?? p.spine), BONE.neck));
  const sh = add(p.hip, mul(sd, BONE.shoulderAt));
  const shoulder: [V, V] = front ? [add(sh, mul(perp, -BONE.shoulderHalf)), add(sh, mul(perp, BONE.shoulderHalf))] : [sh, sh];
  const hipJoint: [V, V] = front ? [add(p.hip, mul(perp, -BONE.hipHalf)), add(p.hip, mul(perp, BONE.hipHalf))] : [p.hip, p.hip];
  const face = p.face ?? 1;
  const faceDir = dir(p.spine - 90 * face);
  // Локоть сгибается назад и вниз по корпусу. Колено — вперёд относительно самой ноги:
  // при наклоне грудь смотрит в пол, и по ней сторону не определить.
  const elbowPref: V = [-sd[0] - faceDir[0], -sd[1] - faceDir[1]];
  const upper = BONE.upper * (p.upperK ?? 1);
  const arms = [0, 1].map((i) => limb(shoulder[i], p.hand[i], upper, BONE.fore, p.elbow?.[i], elbowPref));
  const legs = [0, 1].map((i) => limb(hipJoint[i], p.foot[i], BONE.thigh, BONE.shin, p.knee?.[i] ?? face, faceDir));
  // По умолчанию стопа стоит на полу носком вперёд: куда смотрело бы лицо, если выпрямиться.
  const flat = face > 0 ? 0 : 180;
  const toeAng = p.toe ?? [flat, flat];
  const ankle: [V, V] = [legs[0].end, legs[1].end];
  return {
    hip: p.hip,
    neck,
    head,
    shoulder,
    elbow: [arms[0].mid, arms[1].mid],
    wrist: [arms[0].end, arms[1].end],
    hipJoint,
    knee: [legs[0].mid, legs[1].mid],
    ankle,
    toe: [add(ankle[0], mul(dir(toeAng[0]), BONE.foot)), add(ankle[1], mul(dir(toeAng[1]), BONE.foot))],
    faceDir,
  };
}

/** Угол по кратчайшему пути. */
function lerpAngle(a: number, b: number, t: number): number {
  let d = ((b - a) % 360 + 540) % 360 - 180;
  if (d === -180) d = 180;
  return a + d * t;
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const pair = (x: [number, number] | undefined, y: [number, number] | undefined, dflt: [number, number]): [number, number] => {
    const xa = x ?? dflt;
    const ya = y ?? dflt;
    return [lerpAngle(xa[0], ya[0], t), lerpAngle(xa[1], ya[1], t)];
  };
  return {
    hip: lerpV(a.hip, b.hip, t),
    spine: lerpAngle(a.spine, b.spine, t),
    head: lerpAngle(a.head ?? a.spine, b.head ?? b.spine, t),
    hand: [lerpV(a.hand[0], b.hand[0], t), lerpV(a.hand[1], b.hand[1], t)],
    foot: [lerpV(a.foot[0], b.foot[0], t), lerpV(a.foot[1], b.foot[1], t)],
    // Сторону сгиба не смешиваем: берём из ближайшего кадра.
    elbow: t < 0.5 ? a.elbow : b.elbow,
    knee: t < 0.5 ? a.knee : b.knee,
    toe: a.toe || b.toe ? pair(a.toe, b.toe, [0, 0]) : undefined,
    face: a.face,
    upperK: lerp(a.upperK ?? 1, b.upperK ?? 1, t),
    spread: a.spread !== undefined && b.spread !== undefined ? lerp(a.spread, b.spread, t) : undefined,
  };
}

/** Плавный разгон и торможение. */
export const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

/**
 * Поза в момент phase ∈ [0, 1) цикла.
 * pingpong: кадры туда и обратно (повтор упражнения); loop: по кругу (круги руками).
 * timing — относительная длительность каждого отрезка (например, медленно вниз и быстро вверх).
 */
export function samplePose(frames: Pose[], phase: number, mode: 'pingpong' | 'loop' = 'pingpong', timing?: number[]): Pose {
  if (frames.length === 1) return frames[0];
  const ph = ((phase % 1) + 1) % 1;
  let seq: number[];
  if (mode === 'loop') seq = [...frames.keys(), 0];
  else seq = [...frames.keys(), ...[...frames.keys()].reverse().slice(1)];
  const segs = seq.length - 1;
  const w = timing && timing.length === segs ? timing : Array<number>(segs).fill(1);
  const total = w.reduce((a, b) => a + b, 0);
  let x = ph * total;
  let i = 0;
  while (i < segs - 1 && x >= w[i]) {
    x -= w[i];
    i++;
  }
  const local = Math.min(1, x / w[i]);
  return lerpPose(frames[seq[i]], frames[seq[i + 1]], mode === 'loop' ? local : ease(local));
}

/** Точка на дуге радиуса r вокруг pivot на высоте y (правее pivot). Для тела, которое качается на носках или коленях. */
export function onArc(pivot: V, r: number, y: number): V {
  const dy = y - pivot[1];
  return [pivot[0] + Math.sqrt(Math.max(0, r * r - dy * dy)), y];
}

/** Прямое тело от щиколотки до плеча: таз и угол позвоночника. */
export function straightBody(ankle: V, shoulder: V): { hip: V; spine: number } {
  const d = sub(shoulder, ankle);
  const ang = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
  return { hip: sub(shoulder, mul(dir(ang), BONE.shoulderAt)), spine: ang };
}

/** Какую сторону сгиба выбрать, чтобы сустав оказался ближе к нужной точке (колено на полу и т. п.). */
export function bendToward(root: V, target: V, l1: number, l2: number, want: V): 1 | -1 {
  const a = ik(root, target, l1, l2, 1).mid;
  const b = ik(root, target, l1, l2, -1).mid;
  return dist(a, want) <= dist(b, want) ? 1 : -1;
}
