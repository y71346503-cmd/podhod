// Как тело крепится к скелету: номера костей, исходная поза сетки и матрицы костей для любой позы.
// Каждый сустав гнётся в несколько приёмов: промежуточные кости берут долю поворота, поэтому сгиб круглый, без складки.
// Этим же файлом пользуется сборка модели (scripts/athlete), поэтому исходная поза описана в одном месте.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { BALL, BONE } from '../logic/rig';
import { CLAV, type Body3, type P3 } from './body';
import { ARM, armBone, BONES, LEG, legBone, PELVIS, STEPS } from './bones';

export const V3 = (p: P3) => new Vector3(p[0], p[1], p[2]);

// ---------- Повороты ----------
/** Часть v поперёк единичной оси axis, умноженная на k. */
export function across(v: Vector3, axis: Vector3, k = 1): Vector3 {
  return v.clone().addScaledVector(axis, -v.dot(axis)).multiplyScalar(k);
}

/** «Перёд» сегмента: сумма подсказок поперёк кости. Плавно меняется, не перескакивает. */
export function frontOf(dir: Vector3, hints: [Vector3, number][]): Vector3 {
  const f = new Vector3();
  for (const [v, k] of hints) f.add(across(v, dir, k));
  if (f.lengthSq() < 1e-8) f.copy(across(Math.abs(dir.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1), dir));
  return f.normalize();
}

const m4 = new Matrix4();
/** Поворот сегмента: ось +Y по кости, +Z вперёд. */
export function frame(dir: Vector3, front: Vector3): Quaternion {
  const y = dir.clone().normalize();
  const x = new Vector3().crossVectors(y, front).normalize();
  const z = new Vector3().crossVectors(x, y);
  return new Quaternion().setFromRotationMatrix(m4.makeBasis(x, y, z));
}

const ID = new Quaternion();
/** Доля t поворота q. Знак q важен: он говорит, с какой стороны идти, если поворот около половины оборота. */
function part(q: Quaternion, t: number): Quaternion {
  const s = Math.hypot(q.x, q.y, q.z);
  if (s < 1e-7) return ID.clone();
  const a = Math.atan2(s, q.w) * t;
  const k = Math.sin(a) / s;
  return new Quaternion(q.x * k, q.y * k, q.z * k, Math.cos(a));
}

// ---------- Исходная поза сетки ----------
// Таз в начале координат, лицо к +z, левая сторона — +x. Руки разведены, чтобы подмышка и бок не слипались.
const D = Math.PI / 180;
const ABD = 35 * D;
const FLEX = 14 * D;
const LEGOUT = 7 * D;
export const TOEOUT = 12 * D;

const Z = new Vector3(0, 0, 1);

/** Левая сторона исходной позы. Правая — зеркало. */
export const BIND = (() => {
  const du = new Vector3(Math.sin(ABD), -Math.cos(ABD), 0);
  const df = du.clone().multiplyScalar(Math.cos(FLEX)).addScaledVector(Z, Math.sin(FLEX));
  const dt = new Vector3(Math.sin(LEGOUT), -Math.cos(LEGOUT), 0);
  const fd = new Vector3(Math.sin(TOEOUT + LEGOUT), 0, Math.cos(TOEOUT + LEGOUT));
  const sh = new Vector3(BONE.shoulderHalf, BONE.shoulderAt, 0);
  const el = sh.clone().addScaledVector(du, BONE.upper);
  const wr = el.clone().addScaledVector(df, BONE.fore);
  const hj = new Vector3(4.6, 0, 0);
  const kn = hj.clone().addScaledVector(dt, BONE.thigh);
  const an = kn.clone().addScaledVector(dt, BONE.shin);
  // Стопа повёрнута вместе с ногой: подошва перпендикулярна голени.
  const fn = dt.clone().negate();
  const fdir = across(fd, fn).normalize();
  const palm = across(Z, df).normalize();
  return {
    clav: new Vector3(CLAV.out, CLAV.up, CLAV.fwd),
    neck: new Vector3(0, BONE.spine, 0),
    head: new Vector3(0, BONE.spine + BONE.neck, 0),
    sh,
    el,
    wr,
    hj,
    kn,
    an,
    du,
    df,
    dt,
    fd: fdir,
    fn,
    palm,
    ball: an.clone().addScaledVector(fdir, BALL.at).addScaledVector(fn, -BALL.down),
  };
})();

const flip = (v: Vector3, side: number) => new Vector3(side ? -v.x : v.x, v.y, v.z);

interface SideBind {
  clav: Vector3;
  sh: Vector3;
  el: Vector3;
  wr: Vector3;
  hj: Vector3;
  kn: Vector3;
  an: Vector3;
  ball: Vector3;
  /** Обратные повороты сегментов в исходной позе */
  iu: Quaternion;
  if: Quaternion;
  ih: Quaternion;
  it: Quaternion;
  ifoot: Quaternion;
  hand: Quaternion;
  /** Куда смотрят плечо и бедро в исходной позе */
  du: Vector3;
  dt: Vector3;
}

const SIDES: [SideBind, SideBind] = [0, 1].map((s): SideBind => {
  const f = (v: Vector3) => flip(v, s);
  const hand = frame(f(BIND.df), f(BIND.palm));
  const iu = frame(f(BIND.du), Z).invert();
  const it = frame(f(BIND.dt), Z).invert();
  return {
    clav: f(BIND.clav),
    sh: f(BIND.sh),
    el: f(BIND.el),
    wr: f(BIND.wr),
    hj: f(BIND.hj),
    kn: f(BIND.kn),
    an: f(BIND.an),
    ball: f(BIND.ball),
    iu,
    if: frame(f(BIND.df), Z).invert(),
    ih: hand.clone().invert(),
    it,
    ifoot: frame(f(BIND.fd), f(BIND.fn)).invert(),
    hand,
    du: f(BIND.du),
    dt: f(BIND.dt),
  };
}) as [SideBind, SideBind];

// ---------- Пальцы ----------
/** Суставы пальцев левой кисти в исходной позе: [палец][сустав], потом кончик. Приходят вместе с сеткой. */
export type Fingers = P3[][];
export type Grasp = 'flat' | 'open' | 'fist' | 'cup';
interface Curl {
  /** Сгиб трёх суставов каждого пальца в градусах, от ладони к кончику */
  f: [number, number, number][];
  /** Большой палец: сгиб трёх суставов, поворот к ладони, отведение в сторону */
  thumb: [number, number, number, number, number];
}
/** Подобрано по сетке кисти: пальцы лежат на полу, плотно держат рукоятку (fist) или обхватывают стопу и другую руку (cup). */
export const CURL: Record<Grasp, Curl> = {
  flat: { f: [[-2, -22, -9], [0, -31, 3], [0, -29, -6], [5, -20, -9]], thumb: [-36, 8, 0, -15, -7] },
  open: { f: [[4, 8, 5], [8, 10, 6], [11, 12, 7], [14, 14, 8]], thumb: [0, 4, 4, 6, 0] },
  fist: { f: [[64, 45, 18], [61, 64, 21], [51, 55, 21], [33, 44, 11]], thumb: [44, -5, 0, 13, -12] },
  cup: { f: [[58, 42, 18], [60, 44, 18], [60, 44, 18], [56, 42, 16]], thumb: [22, 6, 0, 8, 0] },
};

// ---------- Матрицы ----------
/** Поза кисти в мире: куда смотрят пальцы и ладонь, где запястье, как сжаты пальцы. */
export interface HandAt {
  y: Vector3;
  palm: Vector3;
  grasp: Grasp;
}

const qa = new Quaternion();
const va = new Vector3();
const ONE = new Vector3(1, 1, 1);

/** Считает матрицы всех костей. out — по 16 чисел на кость. */
export class Skin {
  out = new Float32Array(BONES * 16);
  private grip: Record<Grasp, { q: Quaternion; at: Vector3; to: Vector3 }[]>[] = [];
  /** Где сейчас суставы пальцев обеих рук — чтобы кадр не обрезал кисти. */
  readonly knuckles: Vector3[] = [];

  constructor(fingers: Fingers) {
    for (const side of [0, 1]) this.grip.push({ flat: this.curl(side, fingers, 'flat'), open: this.curl(side, fingers, 'open'), fist: this.curl(side, fingers, 'fist'), cup: this.curl(side, fingers, 'cup') });
  }

  /** Повороты фаланг относительно кисти: заранее, поза пальцев в упражнении не меняется. */
  private curl(side: number, fingers: Fingers, g: Grasp) {
    const res: { q: Quaternion; at: Vector3; to: Vector3 }[] = [];
    const s = side ? -1 : 1;
    const y = flip(BIND.df, side);
    const palm = flip(BIND.palm, side);
    // Ось сгиба: поперёк ладони, пальцы идут к ладони.
    const bend = new Vector3().crossVectors(y, palm).normalize();
    for (let f = 0; f < 5; f++) {
      const js = fingers[f].map((p) => flip(V3(p), side));
      let q = new Quaternion();
      let to = js[0].clone();
      for (let j = 0; j < 3; j++) {
        if (j) to = to.clone().add(js[j].clone().sub(js[j - 1]).applyQuaternion(q));
        const c = CURL[g];
        const step = new Quaternion();
        if (f === 0) {
          const along = js[3].clone().sub(js[0]).normalize();
          if (j === 0) step.setFromAxisAngle(y, -s * c.thumb[3] * D).multiply(qa.setFromAxisAngle(palm, s * c.thumb[4] * D));
          const ax = new Vector3().crossVectors(along, palm.clone().multiplyScalar(0.6).addScaledVector(bend, s * 0.8)).normalize();
          step.multiply(qa.setFromAxisAngle(ax, c.thumb[j] * D));
        } else step.setFromAxisAngle(bend, c.f[f - 1][j] * D);
        q = q.clone().multiply(step);
        res.push({ q: q.clone(), at: js[j], to });
      }
    }
    return res;
  }

  /** Кость b: поворот r вокруг сустава, который был в точке from, а стал в точке to. */
  private set(b: number, r: Quaternion, from: Vector3, to: Vector3) {
    va.copy(from).applyQuaternion(r);
    m4.compose(new Vector3().subVectors(to, va), r, ONE);
    m4.toArray(this.out, b * 16);
  }

  /**
   * Цепочка промежуточных костей от поворота a к повороту z.
   * axis — кость в исходной позе: сустав сначала поднимает её кратчайшим путём, потом крутит вокруг себя
   * не больше чем на пол-оборота. Так видно, с какой стороны идти, даже когда рука поднята над головой.
   */
  private joint(bone: (k: number) => number, k0: number, n: number, a: Quaternion, z: Quaternion, from: Vector3, to: Vector3, axis?: Vector3) {
    const rel = a.clone().invert().multiply(z);
    let w = rel.w;
    if (axis) w = qa.setFromUnitVectors(axis, va.copy(axis).applyQuaternion(rel)).invert().multiply(rel).w;
    if (w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    for (let k = 1; k <= n; k++) this.set(bone(k0 + k), k === n ? z : a.clone().multiply(part(rel, k / n)), from, to);
  }

  /** hand(i, df, foreFront) говорит, как держать кисть; сюда же вернутся повороты кистей. */
  pose(b: Body3, front: boolean, hand: (i: 0 | 1, df: Vector3, foreFront: Vector3) => HandAt): [Quaternion, Quaternion] {
    const up = V3(b.up);
    const fwd = V3(b.fwd);
    const lat = V3(b.lat);
    const hip = V3(b.hip);
    const O = new Vector3();
    const chest = frame(up, fwd);
    const pelvis = frame(V3(b.pup), V3(b.pfwd));
    this.set(0, chest, O, hip);
    this.joint((k) => k, 0, STEPS.spine, chest, pelvis, O, hip);
    this.joint((k) => PELVIS + k, 0, STEPS.head, chest, frame(V3(b.hup), V3(b.hfwd)), BIND.neck, V3(b.neck));
    const qs: [Quaternion, Quaternion] = [ID, ID];
    this.knuckles.length = 0;
    for (const i of [0, 1] as const) {
      const sh = V3(b.sh[i]);
      const el = V3(b.el[i]);
      const wr = V3(b.wr[i]);
      const side = V3(b.sh[1 - i]).sub(sh).dot(lat) < 0 ? 0 : 1;
      const B = SIDES[side];
      const arm = (k: number) => armBone(side, k);
      const du = el.clone().sub(sh).normalize();
      const df = wr.clone().sub(el).normalize();
      // Бицепс смотрит туда, куда сгибается локоть; у прямой руки — вперёд или к голове.
      const upper = frame(du, frontOf(du, [[wr.clone().sub(el), 1 / BONE.fore], [fwd, 0.25], [up, 0.25]])).multiply(B.iu);
      const foreFront = frontOf(df, [[sh.clone().sub(el), 1 / BONE.upper], [fwd, 0.25], [up, 0.25]]);
      const fore = frame(df, foreFront).multiply(B.if);
      // Ключица и лопатка: поворот вокруг грудины, который переносит плечо на его место.
      const clav = B.clav.clone().applyQuaternion(chest).add(hip);
      const blade = new Quaternion().setFromUnitVectors(B.sh.clone().sub(B.clav).applyQuaternion(chest).normalize(), sh.clone().sub(clav).normalize()).multiply(chest);
      this.joint(arm, 0, STEPS.girdle, chest, blade, B.clav, clav);
      this.joint(arm, ARM.girdle, STEPS.shoulder, blade, upper, B.sh, sh, B.du);
      this.joint(arm, ARM.upper, STEPS.elbow, upper, fore, B.el, el);
      // Поворот кисти разносим по предплечью, сгиб — в запястье.
      const at = hand(i, df, foreFront);
      const h = frame(at.y, at.palm).multiply(B.ih);
      const rel = h.clone().multiply(fore.clone().invert());
      let tw = 2 * Math.atan2(rel.x * df.x + rel.y * df.y + rel.z * df.z, rel.w);
      // Ладонь поворачивается внутрь (пронация) почти на пол-оборота, наружу — чуть-чуть.
      const s = side ? -1 : 1;
      tw *= s;
      while (tw > Math.PI * 1.15) tw -= 2 * Math.PI;
      while (tw < -Math.PI * 0.85) tw += 2 * Math.PI;
      tw *= s;
      let last = fore;
      for (let k = 1; k <= STEPS.twist; k++) {
        last = new Quaternion().setFromAxisAngle(df, (tw * k) / STEPS.twist).multiply(fore);
        this.set(arm(ARM.fore + k), last, B.wr, wr);
      }
      this.joint(arm, ARM.twist, STEPS.wrist, last, h, B.wr, wr);
      qs[i] = h;
      this.grip[side][at.grasp].forEach((g, n) => {
        const to = g.to.clone().sub(B.wr).applyQuaternion(h).add(wr);
        this.set(arm(ARM.hand + 1 + n), h.clone().multiply(g.q), g.at, to);
        this.knuckles.push(to);
      });

      const hj = V3(b.hj[i]);
      const kn = V3(b.kn[i]);
      const an = V3(b.an[i]);
      const fd = V3(b.fd[i]);
      const fn = V3(b.fn[i]);
      const lside = V3(b.hj[1 - i]).sub(hj).dot(lat) < 0 ? 0 : 1;
      const L = SIDES[lside];
      const leg = (k: number) => legBone(lside, k);
      const dt = kn.clone().sub(hj).normalize();
      const ds = an.clone().sub(kn).normalize();
      // Квадрицепс — с той стороны, куда выгибается колено; у прямой ноги — туда же, куда носок.
      const thigh = frame(dt, frontOf(dt, [[kn.clone().sub(an), 1 / BONE.shin], [fd, front ? 1 : 0.4]])).multiply(L.it);
      const shin = frame(ds, frontOf(ds, [[kn.clone().sub(hj), 1 / BONE.thigh], [fd, front ? 1 : 0.4]])).multiply(L.it);
      const foot = frame(fd, fn).multiply(L.ifoot);
      this.joint(leg, 0, STEPS.hip, pelvis, thigh, L.hj, hj, L.dt);
      this.joint(leg, LEG.thigh, STEPS.knee, thigh, shin, L.kn, kn);
      this.joint(leg, LEG.shin, STEPS.ankle, shin, foot, L.an, an);
      const ball = L.ball.clone().sub(L.an).applyQuaternion(foot).add(an);
      const x = new Vector3().crossVectors(fd, fn).normalize();
      const toe = new Quaternion().setFromAxisAngle(x, b.toe[i]).multiply(foot);
      this.joint(leg, LEG.foot, STEPS.toe, foot, toe, L.ball, ball);
    }
    return qs;
  }
}
