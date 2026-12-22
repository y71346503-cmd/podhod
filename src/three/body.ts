// Скелет атлета в объёме. Берём тот же 2D-скелет (rig.ts) и поднимаем его в 3D:
// плечи и таз разносятся в стороны, а локти и колени заново считаются двухзвенной
// обратной кинематикой, поэтому кости не растягиваются, а сторона сгиба берётся из 2D.
// Без three.js — только простая векторная математика, чтобы это можно было проверять тестами.
import { ANIMS, type AnimId } from '../logic/poses';
import { BALL, BONE, dist, PALM, samplePose, solve, type V } from '../logic/rig';

export type P3 = [number, number, number];
type T2 = [P3, P3];

export const add3 = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul3 = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len3 = (a: P3) => Math.hypot(a[0], a[1], a[2]);
export const dist3 = (a: P3, b: P3) => len3(sub3(a, b));
export const cross3 = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm3 = (a: P3): P3 => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Часть v, перпендикулярная оси axis (единичной), нормированная. */
export function ortho(v: P3, axis: P3): P3 {
  const r = sub3(v, mul3(axis, dot3(v, axis)));
  if (len3(r) > 1e-4) return norm3(r);
  const alt: P3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  return norm3(sub3(alt, mul3(axis, dot3(alt, axis))));
}

/** Двухзвенная обратная кинематика в 3D: сустав уходит в сторону pole. */
export function ik3(root: P3, target: P3, l1: number, l2: number, pole: P3): { mid: P3; end: P3 } {
  const axis = norm3(sub3(target, root));
  const d = Math.min(Math.max(dist3(root, target), Math.abs(l1 - l2) + 0.001), l1 + l2 - 0.001);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = ortho(pole, axis);
  const mid = add3(add3(root, mul3(axis, a)), mul3(p, h));
  return { mid, end: add3(root, mul3(axis, d)) };
}

/** Грудинный конец ключицы: вокруг него поднимается плечо. Вверх от таза, вперёд и вбок от середины. */
export const CLAV = { up: 25.2, fwd: 1.3, out: 1.3 } as const;

const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Плечо не стоит на месте: рука идёт вверх — поднимаются ключица и лопатка, тянется вперёд или назад — плечо идёт за ней.
 * base — плечо с опущенной рукой, du — куда смотрит плечевая кость.
 */
function girdle(base: P3, hip: P3, up: P3, fwd: P3, du: P3): P3 {
  const r0 = sub3(base, hip);
  const out = norm3(sub3(r0, add3(mul3(up, dot3(r0, up)), mul3(fwd, dot3(r0, fwd)))));
  const sc = add3(hip, add3(mul3(up, CLAV.up), add3(mul3(fwd, CLAV.fwd), mul3(out, CLAV.out))));
  const r = sub3(base, sc);
  const lift = (Math.acos(Math.min(1, Math.max(-1, -dot3(du, up)))) * 180) / Math.PI;
  const e = (30 * ramp(40, 165, lift) * Math.PI) / 180;
  const p = (15 * dot3(du, fwd) * Math.PI) / 180;
  // Сначала вверх, потом вперёд.
  let [o, u, f] = [dot3(r, out), dot3(r, up), dot3(r, fwd)];
  [o, u] = [o * Math.cos(e) - u * Math.sin(e), o * Math.sin(e) + u * Math.cos(e)];
  [o, f] = [o * Math.cos(p) - f * Math.sin(p), o * Math.sin(p) + f * Math.cos(p)];
  return add3(sc, add3(mul3(out, o), add3(mul3(up, u), mul3(fwd, f))));
}

/** Полуширина плеч и таза в объёме, единицы скелета. */
export const SH_Z = 9.4;
export const HIP_Z = 4.6;

interface Cfg {
  /** Хват: на каком расстоянии от середины кисти */
  handZ: number;
  /** Стойка: на каком расстоянии от середины щиколотки */
  footZ: number;
  /** Локти разводятся в стороны (жимы, тяги сверху) */
  elbowOut: boolean;
  /** Ракурс камеры по умолчанию, радианы от вида сбоку к виду спереди */
  yaw: number;
  /** Наклон таза в градусах, если он не повторяет корпус */
  pelvis: number | null;
  /** Вид спереди: локоть назад, а кисть на столько впереди корпуса */
  elbowBack: number;
  /** Куда уходит локоть: вперёд, вверх, наружу. Без этого — сторона сгиба из 2D */
  pole?: P3;
  /** Высота камеры, если обычная прячет работающую мышцу */
  el?: number;
  /** Цель кисти — рукоятка или перекладина: запястье ставится под хват */
  grip?: boolean;
  /** Высота опоры под пальцами ног, если атлет стоит на носках */
  tip?: number;
}

const DEF: Cfg = { handZ: 11, footZ: 5.5, elbowOut: false, yaw: 0.6, pelvis: null, elbowBack: 0 };
const CFG: Partial<Record<AnimId, Partial<Cfg>>> = {
  // Лицом вниз грудь и пресс видно только спереди и снизу.
  pushFull: { yaw: 0.95, el: 0.08, tip: 1.2 },
  pushKnee: { yaw: 0.95, el: 0.08 },
  pushIncline: { el: 0.08, tip: 0 },
  pushDecline: { yaw: 0.85, el: 0.06, tip: 25 },
  pike: { tip: 1.2 },
  pikeHigh: { tip: 25 },
  lungeBack: { tip: 0 },
  // Тяги и подтягивания — сзади-сбоку: работает спина.
  rowTwo: { handZ: 5.5, yaw: -0.5 },
  rowOne: { handZ: 13.8 },
  squatGoblet: { handZ: 9.4, footZ: 8.5 },
  pressStand: { handZ: 9.4, footZ: 6.5 },
  squat: { footZ: 8 },
  squatChair: { footZ: 8 },
  rdl: { handZ: 6.5, yaw: -0.5 },
  curl: { handZ: 10.5 },
  benchDb: { pole: [-4.7, -9.2, 6.1] },
  pulldown: { handZ: 15, elbowOut: true, yaw: -0.5, grip: true },
  seatedPress: { pole: [1.6, -12.8, 5.4] },
  pullup: { handZ: 13.5, elbowOut: true, yaw: -0.8, grip: true },
  pullNeg: { handZ: 13.5, elbowOut: true, yaw: -0.8, grip: true },
  sChest: { handZ: 1.1, yaw: -0.8 },
  cableRow: { handZ: 3.5, yaw: -0.65 },
  lateral: { elbowBack: 3.5 },
  stand: { elbowBack: 3, el: 0.04 },
  wSideBend: { pelvis: 90 },
  plank: { handZ: 8.5, yaw: 0.85, el: 0.06, tip: 1.2 },
  sChild: { handZ: 9 },
  wallPush: { yaw: -0.55 },
  sQuad: { yaw: -0.3, handZ: 9.1 },
};

export function cfgOf(id: AnimId): Cfg {
  const front = ANIMS[id].view === 'front';
  return { ...DEF, ...(front ? { yaw: 0.35 } : {}), ...CFG[id] };
}

export interface Body3 {
  hip: P3;
  neck: P3;
  head: P3;
  /** Корпус: вверх по позвоночнику, вперёд (куда смотрит грудь), вбок */
  up: P3;
  fwd: P3;
  lat: P3;
  /** Таз: вверх и вперёд. Обычно как корпус, при наклоне в сторону остаётся ровным */
  pup: P3;
  pfwd: P3;
  /** Голова: вверх и вперёд (лицо) */
  hup: P3;
  hfwd: P3;
  sh: T2;
  el: T2;
  wr: T2;
  hj: T2;
  kn: T2;
  an: T2;
  /** Стопа: от пятки к носку и «верх» стопы */
  fd: T2;
  fn: T2;
  /** На сколько отогнуты пальцы ног, радианы: пятка поднята, пальцы лежат на опоре */
  toe: [number, number];
}

const two = <T>(f: (i: 0 | 1) => T): [T, T] => [f(0), f(1)];
const P = (v: V, z = 0): P3 => [v[0], v[1], z];

/** В 2D дальнюю руку и ногу чуть сдвигали, чтобы их было видно. В объёме это не нужно. */
function sym(p: [V, V]): [V, V] {
  if (dist(p[0], p[1]) >= 3) return p;
  const m: V = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
  return [m, m];
}

/** Пальцы ложатся на опору, когда подушечка стопы рядом с ней; в воздухе стопа прямая. */
function toeBend(fd: P3, ankleY: number, tip: number | undefined): number {
  if (tip === undefined || fd[1] >= 0) return 0;
  const pitch = Math.asin(Math.min(1, -fd[1]));
  const ball = ankleY - BALL.at * Math.sin(pitch) - BALL.down * Math.cos(pitch) - BALL.up - tip;
  return pitch * Math.min(1, Math.max(0, 1 - ball / 4));
}

/** Сторона сгиба s: поперёк линии «плечо — кисть» в плоскости движения. */
function sideOf(from: P3, to: V, s: number): P3 {
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  const l = Math.hypot(x, y) || 1;
  return [(-y / l) * s, (x / l) * s, 0];
}

/** Рука вместе с плечом: плечо сдвигается за рукой, рука заново тянется к цели. */
function reach(base: P3, hip: P3, up: P3, fwd: P3, solveArm: (sh: P3) => { mid: P3; end: P3 }) {
  let sh = base;
  let arm = solveArm(sh);
  for (let n = 0; n < 4; n++) {
    sh = girdle(base, hip, up, fwd, norm3(sub3(arm.mid, sh)));
    arm = solveArm(sh);
  }
  return { sh, ...arm };
}

export function bodyAt(id: AnimId, phase: number): Body3 {
  const a = ANIMS[id];
  const front = a.view === 'front';
  const c = cfgOf(id);
  const pose = samplePose(a.frames, phase, a.mode, a.timing);
  const sk = solve(pose, front);
  const hip = P(sk.hip);
  const neck = P(sk.neck);
  const head = P(sk.head);
  const up = norm3(sub3(neck, hip));
  const fwd = ortho(front ? [0, 0, 1] : [sk.faceDir[0], sk.faceDir[1], 0], up);
  const lat = cross3(up, fwd);
  const hup = norm3(sub3(head, neck));
  const hfwd = ortho(fwd, hup);
  const pup: P3 = c.pelvis === null ? up : norm3([Math.cos((c.pelvis * Math.PI) / 180), Math.sin((c.pelvis * Math.PI) / 180), 0]);
  const base = { hip, neck, head, up, fwd, lat, hup, hfwd, pup, pfwd: ortho(fwd, pup) };

  if (front) {
    // Вид спереди: плечи и таз разнесены во фронтальной плоскости, носки смотрят вперёд.
    // Колени сгибаются вперёд, а не в стороны: иначе ноги выходят колесом.
    // Таз ровный, даже когда корпус наклоняется: ноги стоят на полу.
    const side: P3 = c.pelvis === null ? [0, 0, 0] : [HIP_Z * Math.sin((c.pelvis * Math.PI) / 180), -HIP_Z * Math.cos((c.pelvis * Math.PI) / 180), 0];
    const hj = two((i) => (c.pelvis === null ? P(sk.hipJoint[i]) : add3(hip, mul3(side, sk.hipJoint[i][0] < hip[0] ? -1 : 1))));
    const out = two((i) => ortho(sub3(hj[i], hip), pup));
    const lying = Math.abs(up[1]) < 0.7;
    const fd = two((i) => norm3(add3([0, 0, 1], mul3(out[i], lying ? 0 : 0.3))));
    const legs = two((i) => ik3(hj[i], P(c.pelvis === null ? sk.ankle[i] : pose.foot[i]), BONE.thigh, BONE.shin, add3([0, 0, 1], mul3(out[i], 0.15))));
    // Махи: локоть чуть согнут и смотрит назад, гантель идёт немного впереди корпуса.
    const arms = two((i) => {
      const from = P(sk.shoulder[i]);
      const to = P(pose.hand[i], c.elbowBack);
      const s = pose.elbow?.[i] ?? (i ? -1 : 1);
      return reach(from, hip, up, fwd, (sh) => ik3(sh, to, BONE.upper, BONE.fore, c.elbowBack ? [0, 0, -1] : sideOf(sh, pose.hand[i], s)));
    });
    const sh = two((i) => arms[i].sh);
    return {
      ...base,
      sh,
      el: two((i) => arms[i].mid),
      wr: two((i) => arms[i].end),
      hj,
      kn: two((i) => legs[i].mid),
      an: two((i) => legs[i].end),
      fd,
      // Стоя подошвы лежат на полу, даже когда корпус наклоняется в сторону.
      fn: two((i) => ortho(lying ? up : [0, 1, 0], fd[i])),
      toe: [0, 0],
    };
  }

  // Вид сбоку: индекс 0 — ближняя к зрителю сторона (+z).
  const zs = [1, -1] as const;
  const face = pose.face ?? 1;
  // Цель кисти берётся из позы: плоский скелет укорачивает её до длины руки, а плечо в объёме ещё и поднимается.
  const w2 = sym(pose.hand);
  const a2 = sym(sk.ankle);
  const sh0 = two((i) => P(sk.shoulder[i], zs[i] * SH_Z));
  const hj = two((i) => P(sk.hip, zs[i] * HIP_Z));
  const arms = two((i) => {
    // Куда уходит локоть. У прямой руки точка локтя стороны не подскажет, поэтому берём сторону сгиба из позы,
    // а если её нет — назад, вниз и чуть наружу.
    const poleAt = (from: P3): P3 => {
      if (c.pole) return [c.pole[0], c.pole[1], zs[i] * c.pole[2]];
      const s = pose.elbow?.[i];
      const back: P3 = s ? sideOf(from, w2[i], s) : [-up[0] - fwd[0], -up[1] - fwd[1], zs[i] * 0.4];
      return c.elbowOut ? add3(norm3(back), [0, 0, zs[i] * 1.2]) : back;
    };
    const z = zs[i] * (pose.spread ?? c.handZ);
    return reach(sh0[i], hip, up, fwd, (sh) => {
      const pole = poleAt(sh);
      let arm = ik3(sh, P(w2[i], z), BONE.upper, BONE.fore, pole);
      // Рукоятка лежит в ладони, а не на запястье: отступаем от перекладины вдоль предплечья и от ладони.
      if (c.grip) for (let n = 0; n < 6; n++) {
        const df = norm3(sub3(arm.end, arm.mid));
        const palm = ortho(fwd, df);
        const at = sub3(P(w2[i], z), add3(mul3(df, PALM.grip[0]), mul3(palm, PALM.grip[1])));
        arm = ik3(sh, at, BONE.upper, BONE.fore, pole);
      }
      return arm;
    });
  });
  const sh = two((i) => arms[i].sh);
  const legs = two((i) => {
    // Колено — вперёд относительно ноги: у почти прямой ноги 2D-точка колена стороны не подскажет.
    const an = P(a2[i], zs[i] * c.footZ);
    let pole = cross3(norm3(sub3(an, hj[i])), lat);
    if (c.footZ > 6.5) pole = add3(norm3(pole), [0, 0, zs[i] * 0.35]);
    return ik3(hj[i], an, BONE.thigh, BONE.shin, pole);
  });
  const fd = two((i) => {
    const d = norm3([sk.toe[i][0] - sk.ankle[i][0], sk.toe[i][1] - sk.ankle[i][1], 0]);
    return c.footZ > 6.5 ? norm3([d[0], d[1], zs[i] * 0.25]) : d;
  });
  return {
    ...base,
    sh,
    el: two((i) => arms[i].mid),
    wr: two((i) => arms[i].end),
    hj,
    kn: two((i) => legs[i].mid),
    an: two((i) => legs[i].end),
    fd,
    // Верх стопы — поворот направления стопы на 90° в плоскости движения: стоя это вверх,
    // в «позе ребёнка» подошвы смотрят вверх, как и должно быть.
    fn: two((i) => ortho([-fd[i][1] * face, fd[i][0] * face, 0], fd[i])),
    toe: two((i) => toeBend(fd[i], legs[i].end[1], c.tip)),
  };
}
