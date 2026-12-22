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
/** Кисть: запястье над опорой, когда ладонь лежит; наклон ладони в градусах; ось рукоятки от запястья: вдоль пальцев и к ладони. */
export const PALM = { flat: 1.65, tilt: 4.5, grip: [4.14, 1.88] } as const;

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

/** Угол to по кратчайшему пути от from. */
function nearAngle(from: number, to: number): number {
  const d = ((to - from) % 360 + 540) % 360 - 180;
  return from + (d === -180 ? 180 : d);
}

/**
 * Плавная кривая от b к c, соседние кадры a и d задают скорость на концах. Соседа нет — скорость ровная.
 * Где соседний отрезок неподвижен, скорость нулевая: стопа, вставшая на пол, не проваливается и не скользит.
 */
function curve(a: number | null, b: number, c: number, d: number | null, t: number): number {
  const slope = (l: number, r: number) => {
    const v = (l + r) / 2;
    const lim = 3 * Math.min(Math.abs(l), Math.abs(r));
    return Math.max(-lim, Math.min(lim, v));
  };
  const m = c - b;
  const v0 = a === null ? m : slope(b - a, m);
  const v1 = d === null ? m : slope(m, d - c);
  const t2 = t * t;
  const t3 = t2 * t;
  return b + (t3 - 2 * t2 + t) * v0 + (3 * t2 - 2 * t3) * m + (t3 - t2) * v1;
}

/** Поза между кадрами b и c. */
function between(a: Pose | null, b: Pose, c: Pose, d: Pose | null, t: number): Pose {
  const num = (f: (p: Pose) => number) => curve(a && f(a), f(b), f(c), d && f(d), t);
  const vec = (f: (p: Pose) => V): V => [num((p) => f(p)[0]), num((p) => f(p)[1])];
  // Углы ведём по кратчайшему пути от кадра b.
  const ang = (f: (p: Pose) => number) => {
    const b0 = f(b);
    const c0 = nearAngle(b0, f(c));
    return curve(a && nearAngle(b0, f(a)), b0, c0, d && nearAngle(c0, f(d)), t);
  };
  const spreads = [a, b, c, d].every((p) => !p || p.spread !== undefined);
  const side = t < 0.5 ? b : c;
  return {
    hip: vec((p) => p.hip),
    spine: ang((p) => p.spine),
    head: ang((p) => p.head ?? p.spine),
    hand: [vec((p) => p.hand[0]), vec((p) => p.hand[1])],
    foot: [vec((p) => p.foot[0]), vec((p) => p.foot[1])],
    // Сторону сгиба не смешиваем: берём из ближайшего кадра.
    elbow: side.elbow,
    knee: side.knee,
    toe: b.toe || c.toe ? [ang((p) => p.toe?.[0] ?? 0), ang((p) => p.toe?.[1] ?? 0)] : undefined,
    face: b.face,
    upperK: num((p) => p.upperK ?? 1),
    spread: spreads ? num((p) => p.spread!) : undefined,
  };
}

/** Плавный разгон и торможение. */
export const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

/**
 * Поза в момент phase ∈ [0, 1) цикла.
 * pingpong: кадры туда и обратно (повтор упражнения); loop: по кругу (круги руками).
 * Разгон и торможение — только в крайних точках повтора: промежуточные кадры атлет проходит без остановки.
 * timing — относительная длительность каждого отрезка (например, медленно вниз и быстро вверх).
 */
export function samplePose(frames: Pose[], phase: number, mode: 'pingpong' | 'loop' = 'pingpong', timing?: number[]): Pose {
  const n = frames.length;
  if (n === 1) return frames[0];
  const ph = ((phase % 1) + 1) % 1;
  if (mode === 'loop') {
    const x = ph * n;
    const i = Math.floor(x) % n;
    const at = (k: number) => frames[(i + k + n) % n];
    return between(at(-1), at(0), at(1), at(2), x - Math.floor(x));
  }
  const segs = 2 * (n - 1);
  const w = timing && timing.length === segs ? timing : Array<number>(segs).fill(1);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const there = sum(w.slice(0, n - 1));
  const x = ph * sum(w);
  const back = x >= there;
  // Ход туда или обратно целиком: доля пути с разгоном в начале и торможением в конце.
  const ws = back ? w.slice(n - 1) : w.slice(0, n - 1);
  let left = ease((back ? x - there : x) / sum(ws)) * sum(ws);
  let i = 0;
  while (i < n - 2 && left >= ws[i]) left -= ws[i++];
  const at = (k: number) => frames[back ? n - 1 - i - k : i + k];
  return between(i > 0 ? at(-1) : null, at(0), at(1), i < n - 2 ? at(2) : null, Math.min(1, left / ws[i]));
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
