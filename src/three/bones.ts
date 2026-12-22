// Номера костей тела. Без three.js: этим пользуются и чтение модели, и поза, и проверки.

/** На сколько приёмов делится поворот в каждом суставе. */
export const STEPS = { spine: 4, head: 3, girdle: 2, shoulder: 6, elbow: 4, twist: 8, wrist: 2, hip: 6, knee: 5, ankle: 3, toe: 2 } as const;
/** Номера в цепочке руки: где кончается ключица с лопаткой, плечо, предплечье, поворот предплечья, кисть. Дальше — пальцы по три кости. */
export const ARM = { girdle: 2, upper: 8, fore: 12, twist: 20, hand: 22, count: 37 } as const;
export const LEG = { thigh: 6, shin: 11, foot: 14, toe: 16, count: 16 } as const;
export const PELVIS = STEPS.spine;
export const HEAD = PELVIS + STEPS.head;
const ARM0 = HEAD + 1;
const LEG0 = ARM0 + 2 * ARM.count;
export const BONES = LEG0 + 2 * LEG.count;

/** Кость руки: сторона 0 — левая, 1 — правая; k = 0 — грудь. */
export const armBone = (side: number, k: number) => (k === 0 ? 0 : ARM0 + side * ARM.count + k - 1);
/** Кость ноги: k = 0 — таз. */
export const legBone = (side: number, k: number) => (k === 0 ? PELVIS : LEG0 + side * LEG.count + k - 1);
/** Фаланга: палец 0 — большой … 4 — мизинец, сустав 0 — у ладони. */
export const fingerBone = (side: number, f: number, j: number) => armBone(side, ARM.hand + 1 + f * 3 + j);
/** Та же кость на другой стороне тела. */
export function mirrorBone(b: number): number {
  if (b < ARM0) return b;
  const [from, n] = b < LEG0 ? [ARM0, ARM.count] : [LEG0, LEG.count];
  return from + ((b - from + n) % (2 * n));
}
