// Точки тела, которые видит камера, и простая геометрия по ним.

export interface Point {
  x: number;
  y: number;
  z: number;
  /** Насколько точка видна, 0…1 */
  v: number;
}

/** Что распознаватель увидел в одном кадре. */
export interface Seen {
  /** На картинке: x и y от 0 до 1 */
  points: Point[];
  /** В метрах вокруг таза: углы почти не зависят от ракурса */
  world: Point[];
}

type Pair = readonly [number, number];

/** Номера точек в ответе распознавателя: [левая, правая]. */
export const P = {
  nose: 0,
  ear: [7, 8],
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  toe: [31, 32],
} as const;

const DEG = 180 / Math.PI;

/** Угол в точке b между лучами к a и c, градусы. */
export function angle(a: Point, b: Point, c: Point): number {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z];
  const w = [c.x - b.x, c.y - b.y, c.z - b.z];
  const n = Math.hypot(...u) * Math.hypot(...w);
  if (n < 1e-9) return 180;
  return Math.acos(Math.min(1, Math.max(-1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / n))) * DEG;
}

export const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, v: Math.max(a.v, b.v) });
export const midOf = (ps: Point[], [l, r]: Pair) => mid(ps[l], ps[r]);
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Точка видна и лежит внутри кадра. */
export const inFrame = (p: Point) => p.v > 0.5 && p.x > 0.005 && p.x < 0.995 && p.y > 0.005 && p.y < 0.995;
/** Видно хотя бы с одной стороны: сбоку дальняя рука и нога закрыты телом. */
export const anyInFrame = (ps: Point[], [l, r]: Pair) => inFrame(ps[l]) || inFrame(ps[r]);

/** Угол сустава: среднее по двум сторонам, где лучше видимая сторона весит больше. */
export function joint(s: Seen, a: Pair, b: Pair, c: Pair): number {
  let sum = 0;
  let all = 0;
  for (const i of [0, 1] as const) {
    const w = Math.min(s.points[a[i]].v, s.points[b[i]].v, s.points[c[i]].v) ** 2 + 0.02;
    sum += w * angle(s.world[a[i]], s.world[b[i]], s.world[c[i]]);
    all += w;
  }
  return sum / all;
}
