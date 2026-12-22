// Фигура атлета: ставит части тела по скелету (body.ts), гнёт руки и ноги без швов
// и подсвечивает работающие мышцы красным.
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { ANIMS, type AnimId } from '../logic/poses';
import { BALL, BONE } from '../logic/rig';
import { TECH, type Technique } from '../logic/technique';
import type { Body3, P3 } from './body';
import { COLORS, GRIP, GROUPS, TWIST, type Anatomy, type Geo } from './parts';

const V3 = (p: P3) => new Vector3(p[0], p[1], p[2]);
const m4 = new Matrix4();

const PALETTE = COLORS.map((c) => new Color(c));

function toGeometry(s: Geo): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(s.pos, 3));
  g.setAttribute('normal', new BufferAttribute(s.nrm, 3));
  g.setAttribute('aCode', new BufferAttribute(s.code, 4));
  g.setAttribute('aFx', new BufferAttribute(s.fx, 4));
  if (s.bones && s.weights) {
    g.setAttribute('skinIndex', new BufferAttribute(s.bones, 4));
    g.setAttribute('skinWeight', new BufferAttribute(s.weights, 4));
  }
  g.setIndex(new BufferAttribute(s.idx, 1));
  return g;
}

// ---------- Материал ----------
/** Работающие мышцы: основные — ярко-красные, помощники — светлее. */
const RED = new Color('#e01a10');
const RED2 = new Color('#f2705c');
const flags = () => ({ value: new Array<number>(GROUPS.length).fill(0) });
const hot = { uMain: flags(), uAlso: flags(), uRed: { value: RED }, uRed2: { value: RED2 }, uPal: { value: PALETTE }, uCalm: { value: 0 } };

/**
 * Какие мышцы подсветить в этом упражнении. У разминки и растяжки подсветки нет.
 * calm — остальные мышцы почти без цвета: на схеме спереди и сзади важны только красные.
 */
export function setHot(id: AnimId, calm = false) {
  hot.uCalm.value = calm ? 1 : 0;
  const t = (TECH as Partial<Record<string, Technique>>)[id];
  GROUPS.forEach((g, i) => {
    hot.uMain.value[i] = t?.main.includes(g) ? 1 : 0;
    hot.uAlso.value[i] = t?.also.includes(g) ? 1 : 0;
  });
}

/**
 * Материал тела. В вершинах лежит пара мышц (своя и соседняя) и расстояние до границы между ними:
 * по нему каждая точка экрана получает точный цвет, поэтому границы ровные при любом приближении.
 */
export function makeBodyMat(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.52, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, hot);
    const n = GROUPS.length;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aCode;
attribute vec4 aFx;
uniform float uMain[${n}];
uniform float uAlso[${n}];
uniform vec3 uRed;
uniform vec3 uRed2;
uniform vec3 uPal[${PALETTE.length}];
uniform float uCalm;
varying vec3 vColA;
varying vec3 vColB;
varying vec4 vFx;
varying vec4 vEdge;
vec4 paint(float code, float belly) {
  int c = int(mod(code + 0.5, 32.0));
  int g = int(floor((code + 0.5) / 32.0)) - 1;
  float a = g >= 0 ? uMain[g] : 0.0;
  float b = g >= 0 ? uAlso[g] : 0.0;
  vec3 rest = mix(uPal[c], uPal[0] * 0.8, c > 0 ? uCalm * 0.86 : 0.0);
  vec3 k = mix(mix(rest, uRed2, b * 0.92), uRed, a * 0.96);
  return vec4(mix(uPal[0], k, belly), (a + b * 0.35) * belly);
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 pa = paint(aCode.x, aFx.z);
vec4 pb = paint(aCode.y, aFx.w);
vColA = pa.rgb;
vColB = pb.rgb;
vFx = aFx;
vEdge = vec4(aCode.z, abs(aCode.x - aCode.y) < 0.5 ? 0.55 : 1.0, pa.a, pb.a);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uRed;
varying vec3 vColA;
varying vec3 vColB;
varying vec4 vFx;
varying vec4 vEdge;
vec3 bumpNormal(vec3 pos, vec3 n, vec2 dh, float fd) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - gr);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float px = max(fwidth(vEdge.x), 1e-4);
float sideA = clamp(vEdge.x / px + 0.5, 0.0, 1.0);
vec3 body = mix(vColB, vColA, sideA);
// Бороздка: тонкая тёмная линия по границе. Вдали становится шире, но бледнее — не рябит.
float cw = max(0.13, px * 0.8);
float crease = exp(-vEdge.x * vEdge.x / (cw * cw)) * (0.13 / cw) * vEdge.y;
body *= 1.0 - 0.42 * crease * vec3(0.8, 1.0, 1.0);
// Волокна вдоль мышцы.
float useA = step(0.0, vEdge.x);
float fa = mix(vFx.y, vFx.x, useA) * 12.0;
float belly = mix(vFx.w, vFx.z, useA);
float fFade = (1.0 - smoothstep(0.6, 1.9, fwidth(fa))) * belly * smoothstep(0.0, 0.25, abs(vEdge.x));
float fLine = 0.6 * sin(fa) + 0.4 * sin(fa * 2.3 + 1.7);
body *= 1.0 + 0.05 * fLine * fFade;
diffuseColor.rgb = body;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRed * mix(vEdge.w, vEdge.z, sideA) * 0.2;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float fh = 0.013 * fLine * fFade - 0.05 * crease;
normal = bumpNormal(-vViewPosition, normal, vec2(dFdx(fh), dFdy(fh)), faceDirection);`,
      );
  };
  return m;
}

// ---------- Кости ----------
/** Часть v поперёк единичной оси axis, умноженная на k. */
function across(v: Vector3, axis: Vector3, k = 1): Vector3 {
  return v.clone().addScaledVector(axis, -v.dot(axis)).multiplyScalar(k);
}

/** «Перёд» сегмента: сумма подсказок поперёк кости. Плавно меняется, не перескакивает. */
function frontOf(dir: Vector3, hints: [Vector3, number][]): Vector3 {
  const f = new Vector3();
  for (const [v, k] of hints) f.add(across(v, dir, k));
  if (f.lengthSq() < 1e-8) f.copy(across(Math.abs(dir.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1), dir));
  return f.normalize();
}

/** Поворот сегмента: ось +Y по кости, +Z вперёд, +X наружу. */
function frame(dir: Vector3, front: Vector3): Quaternion {
  const x = new Vector3().crossVectors(dir, front).normalize();
  const z = new Vector3().crossVectors(x, dir);
  return new Quaternion().setFromRotationMatrix(m4.makeBasis(x, dir, z));
}

function put(o: Object3D, at: Vector3, q: Quaternion, mirror: boolean) {
  o.position.copy(at);
  o.quaternion.copy(q);
  o.scale.x = mirror ? -1 : 1;
}

/** Поворот от сегмента a к сегменту b в координатах a. Зеркальная сторона — в своих отражённых координатах. */
function local(a: Quaternion, b: Quaternion, mirror: boolean): Quaternion {
  const q = a.clone().invert().multiply(b);
  if (mirror) q.set(q.x, -q.y, -q.z, q.w);
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  return q;
}

const ID = new Quaternion();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
/** Насколько ниже щиколотки начинается сетка стопы: подошва касается пола. */
const SINK = 1.5;

/** Сетка с цепочкой костей: сустав гнётся в несколько приёмов, поэтому сгиб круглый, без складки. */
class Limb {
  mesh: SkinnedMesh;
  bones: Bone[] = [];

  /** joints: [высота сустава на сетке, номер кости-родителя, сколько костей, глубина сустава] */
  constructor(g: BufferGeometry, mat: Material, joints: [number, number, number, number?][]) {
    this.mesh = new SkinnedMesh(g, mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const inv: Matrix4[] = [];
    const base: number[] = [];
    const deep: number[] = [];
    const root = new Bone();
    this.mesh.add(root);
    this.bones.push(root);
    inv.push(new Matrix4());
    base.push(0);
    deep.push(0);
    for (const [y, parent, count, z = 0] of joints) {
      for (let k = 0; k < count; k++) {
        const b = new Bone();
        this.bones[parent].add(b);
        b.position.set(0, y - base[parent], z - deep[parent]);
        this.bones.push(b);
        base.push(y);
        deep.push(z);
        inv.push(new Matrix4().makeTranslation(0, -y, -z));
      }
    }
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new Skeleton(this.bones, inv), this.mesh.matrixWorld);
  }

  /** Согнуть сустав: кости from … from + n − 1 получают доли поворота q. */
  bend(from: number, n: number, q: Quaternion) {
    for (let k = 0; k < n; k++) this.bones[from + k].quaternion.slerpQuaternions(ID, q, (k + 1) / n);
  }
}

// ---------- Кисти ----------
/**
 * Как держит кисть: flat — ладонь на опоре, open — раскрытая у бедра, остальные — хват,
 * слово говорит, куда смотрит ладонь: fwd — вперёд, back — к себе, sup — к плечу, in — друг к другу, feet — к ногам, hip — к тазу. sides — раскрытые ладони по бокам рюкзака.
 */
type Hold = 'flat' | 'wall' | 'open' | 'fwd' | 'back' | 'sup' | 'in' | 'feet' | 'hip' | 'sides';
const HOLD: Partial<Record<AnimId, Hold>> = {
  pushIncline: 'flat',
  pushKnee: 'flat',
  pushFull: 'flat',
  pushDecline: 'flat',
  pike: 'flat',
  pikeHigh: 'flat',
  plank: 'flat',
  sidePlank: 'flat',
  sChild: 'flat',
  rowOne: 'in',
  wallPush: 'wall',
  sQuad: 'wall',
  rowTwo: 'in',
  squatGoblet: 'sides',
  pressStand: 'sides',
  cableRow: 'in',
  pullup: 'fwd',
  pullNeg: 'fwd',
  pulldown: 'fwd',
  seatedPress: 'fwd',
  benchDb: 'feet',
  lateral: 'hip',
  rdl: 'back',
  curl: 'sup',
};
/** Высота опоры под ладонью. */
const REST: Partial<Record<AnimId, number>> = { pushIncline: 42, pushKnee: 1.2, pushFull: 1.2, pike: 1.2, plank: 1.2, sidePlank: 1.2, sChild: 1.2, rowOne: 25 };

/** Где сейчас рукоятка в каждой руке и куда она направлена: по ним ставятся снаряды. */
export const grips = [0, 1].map(() => ({ at: new Vector3(), axis: new Vector3(0, 0, 1) }));

const pair = <T>(f: () => T): [T, T] => [f(), f()];

export class Figure {
  root = new Group();
  private torso: Limb;
  private head: Mesh;
  private neck: Mesh;
  private arm: [Limb, Limb];
  private leg: [Limb, Limb];
  private foot: [Limb, Limb];
  private open: [Mesh, Mesh];
  private fist: [Mesh, Mesh];

  constructor(body: Anatomy, mat: Material) {
    const A = Object.fromEntries(Object.entries(body).map(([k, g]) => [k, toGeometry(g)])) as Record<keyof Anatomy, BufferGeometry>;
    const mesh = (g: BufferGeometry) => {
      const me = new Mesh(g, mat);
      me.castShadow = true;
      me.receiveShadow = true;
      return me;
    };
    this.torso = new Limb(A.torso, mat, [[0, 0, 4]]);
    this.head = mesh(A.head);
    this.neck = mesh(A.neck);
    this.arm = pair(() => new Limb(A.arm, mat, [[BONE.upper, 0, 4], [BONE.upper, 4, TWIST], [BONE.upper + BONE.fore, 4 + TWIST, 2]]));
    this.leg = pair(() => new Limb(A.leg, mat, [[0, 0, 4], [BONE.thigh, 4, 4]]));
    this.foot = pair(() => new Limb(A.foot, mat, [[BALL.at, 0, 3, SINK - BALL.down]]));
    this.open = pair(() => mesh(A.handOpen));
    this.fist = pair(() => mesh(A.handFist));
    this.root.add(this.torso.mesh, this.head, this.neck, ...this.arm.map((x) => x.mesh), ...this.leg.map((x) => x.mesh), ...this.foot.map((x) => x.mesh), ...this.open, ...this.fist);
  }

  pose(b: Body3, id: AnimId) {
    const front = ANIMS[id].view === 'front';
    const up = V3(b.up);
    const fwd = V3(b.fwd);
    const lat = V3(b.lat);
    // Корпус: грудь по позвоночнику, таз может остаться ровнее (наклоны в стороны).
    const qChest = frame(up, fwd);
    const pup = V3(b.pup);
    const pfwd = V3(b.pfwd);
    put(this.torso.mesh, V3(b.hip), qChest, false);
    this.torso.bend(1, 4, local(qChest, frame(pup, pfwd), false));
    const hup = V3(b.hup);
    const hfwd = V3(b.hfwd);
    put(this.head, V3(b.head), frame(hup, hfwd), false);
    const n0 = V3(b.neck).addScaledVector(up, -2);
    const dn = V3(b.head).sub(n0).normalize();
    put(this.neck, n0, frame(dn, frontOf(dn, [[hfwd, 1], [fwd, 0.3]])), false);
    // Какая рука и нога на какой стороне тела: от этого зависит, где у них «наружу».
    const chi = Math.sign(lat.dot(new Vector3().crossVectors(up, fwd))) || 1;
    const down = pup.clone().negate();
    const qPelvis = frame(down, pfwd);
    for (const i of [0, 1] as const) {
      const j = 1 - i;
      const sh = V3(b.sh[i]);
      const el = V3(b.el[i]);
      const wr = V3(b.wr[i]);
      const inward = V3(b.sh[j]).sub(sh).normalize();
      const mirror = inward.dot(lat) * chi < 0;
      const du = el.clone().sub(sh).normalize();
      const df = wr.clone().sub(el).normalize();
      // Бицепс смотрит туда, куда сгибается локоть; у прямой руки — вперёд или к голове.
      const qu = frame(du, frontOf(du, [[wr.clone().sub(el), 1 / BONE.fore], [fwd, 0.25], [up, 0.25]]));
      const foreFront = frontOf(df, [[sh.clone().sub(el), 1 / BONE.upper], [fwd, 0.25], [up, 0.25]]);
      const qf = frame(df, foreFront);
      const arm = this.arm[i];
      put(arm.mesh, sh, qu, mirror);
      arm.bend(1, 4, local(qu, qf, mirror));
      const qh = this.placeHand(i, id, b, wr, df, foreFront, inward, up, fwd, mirror);
      // Кисть относительно предплечья: поворот вокруг оси разносим по предплечью, сгиб — в запястье.
      const q = local(qf, qh, mirror);
      let twist = 2 * Math.atan2(q.y, q.w);
      if (twist > 0.9) twist -= 2 * Math.PI;
      if (twist < -2 * Math.PI + 0.9) twist += 2 * Math.PI;
      const qt = new Quaternion().setFromAxisAngle(Y, twist);
      for (let k = 0; k < TWIST; k++) arm.bones[5 + k].quaternion.setFromAxisAngle(Y, (twist * (k + 1)) / TWIST);
      const qs = qt.invert().multiply(q);
      if (qs.w < 0) qs.set(-qs.x, -qs.y, -qs.z, -qs.w);
      arm.bend(5 + TWIST, 2, qs);

      const hj = V3(b.hj[i]);
      const kn = V3(b.kn[i]);
      const an = V3(b.an[i]);
      const fd = V3(b.fd[i]);
      const fn = V3(b.fn[i]);
      const legMirror = hj.clone().sub(V3(b.hj[j])).dot(lat) * chi > 0;
      const dt = kn.clone().sub(hj).normalize();
      const ds = an.clone().sub(kn).normalize();
      // Квадрицепс — с той стороны, куда выгибается колено; у прямой ноги — туда же, куда носок.
      const qT = frame(dt, frontOf(dt, [[kn.clone().sub(an), 1 / BONE.shin], [fd, front ? 1 : 0.4]]));
      const qS = frame(ds, frontOf(ds, [[kn.clone().sub(hj), 1 / BONE.thigh], [fd, front ? 1 : 0.4]]));
      const leg = this.leg[i];
      put(leg.mesh, hj, qPelvis, legMirror);
      leg.bend(1, 4, local(qPelvis, qT, legMirror));
      leg.bend(5, 4, local(qT, qS, legMirror));
      put(this.foot[i].mesh, an.addScaledVector(fn, -SINK), frame(fd, fn), legMirror);
      this.foot[i].bend(1, 3, new Quaternion().setFromAxisAngle(X, b.toe[i]));
    }
  }

  /** Ставит кисть и возвращает её поворот. */
  private placeHand(i: 0 | 1, id: AnimId, b: Body3, wr: Vector3, df: Vector3, foreFront: Vector3, inward: Vector3, up: Vector3, fwd: Vector3, mirror: boolean): Quaternion {
    let hold = HOLD[id] ?? 'open';
    // У каждой руки своё дело: боковая планка, растяжка у стены, тяга с опорой на стул.
    if ((hold === 'flat' && wr.y > (REST[id] ?? 0) + 9) || (hold === 'wall' && wr.x < 18)) hold = 'open';
    if (id === 'rowOne' && i === 1) hold = 'flat';
    const y = df.clone();
    let palm: Vector3;
    if (hold === 'flat') {
      palm = new Vector3(0, -1, 0);
      // Ладонь лежит: пальцы вдоль предплечья, а если оно стоит отвесно — в сторону головы.
      y.y = 0;
      const u = up.clone().setY(0);
      y.addScaledVector(u, 1.2).normalize();
    } else if (hold === 'wall') {
      palm = new Vector3(1, 0, 0);
      y.set(0, 1, 0);
    } else {
      const hint: Record<Exclude<Hold, 'flat' | 'wall'>, Vector3> = {
        open: V3(b.hip).sub(wr).normalize().addScaledVector(inward, 0.6),
        hip: inward.clone().addScaledVector(up, -0.6),
        fwd,
        back: fwd.clone().negate(),
        sup: foreFront,
        in: inward,
        sides: inward,
        feet: up.clone().negate(),
      };
      palm = frontOf(df, [[hint[hold].clone().normalize(), 1], [foreFront, 0.05]]);
    }
    const fist = hold !== 'flat' && hold !== 'wall' && hold !== 'open' && hold !== 'sides';
    this.fist[i].visible = fist;
    this.open[i].visible = !fist;
    const at = wr.clone();
    if (hold === 'flat') {
      at.y = (REST[id] ?? 0) + 0.85;
      at.addScaledVector(y, -0.6);
    } else if (hold === 'wall') at.addScaledVector(y, -0.8);
    const q = frame(y, palm);
    put(fist ? this.fist[i] : this.open[i], at, q, mirror);
    const x = new Vector3().crossVectors(y, palm);
    if (hold === 'sides') grips[i].at.copy(at).addScaledVector(y, 2.4);
    else grips[i].at.copy(at).addScaledVector(y, GRIP[1]).addScaledVector(palm, GRIP[2]);
    grips[i].axis.copy(x);
    return q;
  }
}
