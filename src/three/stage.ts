// 3D-атлет: анатомическая фигура с отдельными мышцами, снаряды, свет и мягкая тень. Всё рисуется на телефоне, без сети.
// Один WebGL-контекст на всё приложение: каждая картинка рисуется в общем рендере
// и копируется в свой обычный canvas. Это бережёт батарею и память iPhone.
import {
  Box3,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ANIMS, SAMPLES, type AnimId, type Prop } from '../logic/poses';
import { BONE } from '../logic/rig';
import { TECH, type Technique } from '../logic/technique';
import { GRIP, GROUPS, buildAnatomy } from './anatomy';
import { bodyAt, cfgOf, type Body3, type P3 } from './body';

// ---------- Цвета ----------
// Тело окрашено по вершинам (anatomy.ts), здесь — снаряды.
const LIGHT = {
  prop: '#b9a68e',
  prop2: '#9c8a73',
  iron: '#4a5057',
  iron2: '#8d959d',
  pad: '#39414a',
  pack: '#6f7d5c',
  pack2: '#586447',
  mat: '#c9d3cf',
  wall: '#e7e3da',
};
type Pal = typeof LIGHT;
const DARK: Pal = {
  ...LIGHT,
  prop: '#8b7b66',
  prop2: '#6f6252',
  iron: '#79828b',
  iron2: '#aab2ba',
  pad: '#59626c',
  mat: '#34403c',
  wall: '#2c312e',
};
const ROUGH: Record<keyof Pal, [number, number]> = {
  prop: [0.7, 0],
  prop2: [0.7, 0],
  iron: [0.42, 0.35],
  iron2: [0.35, 0.55],
  pad: [0.6, 0],
  pack: [0.9, 0],
  pack2: [0.9, 0],
  mat: [0.95, 0],
  wall: [1, 0],
};

const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const V3 = (p: P3) => new Vector3(p[0], p[1], p[2]);
const tmp = new Vector3();
const m4 = new Matrix4();

// ---------- Материалы ----------
type Mats = Record<keyof Pal, MeshStandardMaterial>;

function makeMats(): Mats {
  const out = {} as Mats;
  for (const k of Object.keys(LIGHT) as (keyof Pal)[]) {
    const [roughness, metalness] = ROUGH[k];
    out[k] = new MeshStandardMaterial({ color: LIGHT[k], roughness, metalness });
  }
  return out;
}

/** Работающие мышцы: основные — ярко-красные, помощники — светлее. */
const RED = new Color('#e3170f');
const RED2 = new Color('#f4624f');
const hot = { uMain: { value: new Array<number>(GROUPS.length).fill(0) }, uAlso: { value: new Array<number>(GROUPS.length).fill(0) }, uRed: { value: RED }, uRed2: { value: RED2 } };

/** Какие мышцы подсветить в этом упражнении. У разминки и растяжки подсветки нет. */
function setHot(id: AnimId) {
  const t = (TECH as Partial<Record<string, Technique>>)[id];
  GROUPS.forEach((g, i) => {
    hot.uMain.value[i] = t?.main.includes(g) ? 1 : 0;
    hot.uAlso.value[i] = t?.also.includes(g) ? 1 : 0;
  });
}

/** Материал тела: цвет из вершин, красная подсветка по группе мышц и тонкие волокна рельефом. */
function makeBodyMat(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, hot);
    const n = GROUPS.length;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float grp;
attribute float mus;
attribute float fib;
uniform float uMain[${n}];
uniform float uAlso[${n}];
varying float vMain;
varying float vAlso;
varying float vMus;
varying float vFib;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
int gi = int(floor(grp + 0.5));
vMain = gi >= 0 ? uMain[gi] * mus : 0.0;
vAlso = gi >= 0 ? uAlso[gi] * mus : 0.0;
vMus = mus;
vFib = fib;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uRed;
uniform vec3 uRed2;
varying float vMain;
varying float vAlso;
varying float vMus;
varying float vFib;
vec3 fibreNormal(vec3 pos, vec3 n, vec2 dh, float fd) {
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
diffuseColor.rgb = mix(diffuseColor.rgb, uRed2, clamp(vAlso, 0.0, 1.0) * 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, uRed, clamp(vMain, 0.0, 1.0) * 0.95);
// Волокна: полоски вдоль мышцы. На мелкой картинке плавно исчезают, чтобы не рябило.
float fa = vFib * 13.0;
float fFade = (1.0 - smoothstep(0.7, 2.2, fwidth(fa))) * vMus;
float fLine = 0.6 * sin(fa) + 0.4 * sin(fa * 2.3 + 1.7);
diffuseColor.rgb *= 1.0 + 0.075 * fLine * fFade;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRed * vMain * 0.22 + uRed2 * vAlso * 0.08;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float fh = 0.022 * fLine * fFade;
normal = fibreNormal(-vViewPosition, normal, vec2(dFdx(fh), dFdy(fh)), faceDirection);`,
      );
  };
  return m;
}

function mesh(g: BufferGeometry, m: Material): Mesh {
  const me = new Mesh(g, m);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

function basis(o: Object3D, x: P3, y: P3, z: P3) {
  m4.makeBasis(V3(x), V3(y), V3(z));
  o.quaternion.setFromRotationMatrix(m4);
}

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

/** Ставит сегмент: ось +Y по кости, +Z вперёд, +X наружу (для одной из сторон — зеркально). */
function place(o: Object3D, at: Vector3, dir: Vector3, front: Vector3, mirror: boolean) {
  const x = new Vector3().crossVectors(dir, front);
  m4.makeBasis(x, dir, front);
  o.position.copy(at);
  o.quaternion.setFromRotationMatrix(m4);
  o.scale.x = mirror ? -1 : 1;
}

/**
 * Как держит кисть: flat — ладонь на опоре, open — раскрытая у бедра, остальные — хват,
 * слово говорит, куда смотрит ладонь: fwd — вперёд, back — к себе, sup — к плечу, in — друг к другу, feet — к ногам, hip — к тазу.
 */
type Hold = 'flat' | 'wall' | 'open' | 'fwd' | 'back' | 'sup' | 'in' | 'feet' | 'hip';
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
  wallPush: 'wall',
  sQuad: 'wall',
  rowTwo: 'in',
  rowOne: 'in',
  squatGoblet: 'in',
  pressStand: 'in',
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
const REST: Partial<Record<AnimId, number>> = { pushIncline: 42, pushKnee: 1.2, pushFull: 1.2, plank: 1.2, sidePlank: 1.2, sChild: 1.2 };

/** Где сейчас рукоятка в каждой руке и куда она направлена: по ним ставятся снаряды. */
const grips = [0, 1].map(() => ({ at: new Vector3(), axis: new Vector3(0, 0, 1) }));

class Rig {
  root = new Group();
  private torso: Mesh;
  private head: Mesh;
  private neck: Mesh;
  private upper: Mesh[] = [];
  private fore: Mesh[] = [];
  private thigh: Mesh[] = [];
  private shin: Mesh[] = [];
  private foot: Mesh[] = [];
  private open: Mesh[] = [];
  private fist: Mesh[] = [];

  constructor(body: Material) {
    const A = buildAnatomy();
    this.torso = mesh(A.torso, body);
    this.head = mesh(A.head, body);
    this.neck = mesh(A.neck, body);
    for (let i = 0; i < 2; i++) {
      this.upper.push(mesh(A.upper, body));
      this.fore.push(mesh(A.fore, body));
      this.thigh.push(mesh(A.thigh, body));
      this.shin.push(mesh(A.shin, body));
      this.foot.push(mesh(A.foot, body));
      this.open.push(mesh(A.handOpen, body));
      this.fist.push(mesh(A.handFist, body));
    }
    this.root.add(this.torso, this.head, this.neck, ...this.upper, ...this.fore, ...this.thigh, ...this.shin, ...this.foot, ...this.open, ...this.fist);
  }

  pose(b: Body3, id: AnimId) {
    // Вид спереди: там колени в 2D сгибаются вбок, поэтому «перёд» ноги берём только по носку.
    const front = ANIMS[id].view === 'front';
    this.torso.position.copy(V3(b.hip));
    basis(this.torso, b.lat, b.up, b.fwd);
    const hl = [b.hup[1] * b.hfwd[2] - b.hup[2] * b.hfwd[1], b.hup[2] * b.hfwd[0] - b.hup[0] * b.hfwd[2], b.hup[0] * b.hfwd[1] - b.hup[1] * b.hfwd[0]] as P3;
    this.head.position.copy(V3(b.head));
    basis(this.head, hl, b.hup, b.hfwd);
    const up = V3(b.up);
    const fwd = V3(b.fwd);
    const lat = V3(b.lat);
    const n0 = V3(b.neck).addScaledVector(up, -2);
    const dn = V3(b.head).sub(n0).normalize();
    place(this.neck, n0, dn, frontOf(dn, [[V3(b.hfwd), 1], [fwd, 0.3]]), false);
    // Какая рука и нога на какой стороне тела: от этого зависит, где у них «наружу».
    const chi = Math.sign(lat.dot(new Vector3().crossVectors(up, fwd))) || 1;
    for (const i of [0, 1] as const) {
      const j = 1 - i;
      const sh = V3(b.sh[i]);
      const el = V3(b.el[i]);
      const wr = V3(b.wr[i]);
      const inward = V3(b.sh[j]).sub(sh).normalize();
      const armMirror = inward.dot(lat) * chi < 0;
      const du = el.clone().sub(sh).normalize();
      // Бицепс смотрит туда, куда сгибается локоть; у прямой руки — вперёд или к голове.
      place(this.upper[i], sh, du, frontOf(du, [[wr.clone().sub(el), 1 / BONE.fore], [fwd, 0.4], [up, 0.4]]), armMirror);
      const df = wr.clone().sub(el).normalize();
      const foreFront = frontOf(df, [[sh.clone().sub(el), 1 / BONE.upper], [fwd, 0.4], [up, 0.4]]);
      place(this.fore[i], el, df, foreFront, armMirror);
      this.placeHand(i, id, b, wr, df, foreFront, inward, up, fwd);

      const hj = V3(b.hj[i]);
      const kn = V3(b.kn[i]);
      const an = V3(b.an[i]);
      const fd = V3(b.fd[i]);
      const fn = V3(b.fn[i]);
      const legMirror = hj.clone().sub(V3(b.hj[j])).dot(lat) * chi > 0;
      const dt = kn.clone().sub(hj).normalize();
      // Квадрицепс — с той стороны, куда выгибается колено; у прямой ноги — туда же, куда носок.
      place(this.thigh[i], hj, dt, frontOf(dt, front ? [[fd, 1]] : [[kn.clone().sub(an), 1 / BONE.shin], [fd, 0.5]]), legMirror);
      const ds = an.clone().sub(kn).normalize();
      place(this.shin[i], kn, ds, frontOf(ds, front ? [[fd, 1], [fwd, 0.2]] : [[fd, 1], [kn.clone().sub(hj), 0.5 / BONE.thigh], [fwd, 0.2]]), legMirror);
      place(this.foot[i], an.addScaledVector(fn, -1.1), fd, fn, legMirror);
    }
  }

  private placeHand(i: 0 | 1, id: AnimId, b: Body3, wr: Vector3, df: Vector3, foreFront: Vector3, inward: Vector3, up: Vector3, fwd: Vector3) {
    let hold = HOLD[id] ?? 'open';
    // Свободная рука рядом с той, что на опоре: боковая планка, растяжка у стены.
    if ((hold === 'flat' && wr.y > (REST[id] ?? 0) + 9) || (hold === 'wall' && wr.x < 18)) hold = 'open';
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
        hip: V3(b.hip).sub(wr),
        fwd,
        back: fwd.clone().negate(),
        sup: foreFront,
        in: inward,
        feet: up.clone().negate(),
      };
      palm = frontOf(df, [[hint[hold].clone().normalize(), 1], [foreFront, 0.05]]);
    }
    // Большой палец: при ладони на опоре — внутрь, при хвате — вперёд или вверх.
    const x = new Vector3().crossVectors(y, palm);
    const thumb = hold === 'flat' || hold === 'wall' || hold === 'fwd' || hold === 'feet' || hold === 'back' ? inward : hold === 'sup' ? inward.clone().negate() : fwd.clone().addScaledVector(up, 0.6);
    const mirror = x.dot(thumb) < 0;
    const fist = hold !== 'flat' && hold !== 'wall' && hold !== 'open';
    this.fist[i].visible = fist;
    this.open[i].visible = !fist;
    const at = wr.clone();
    if (hold === 'flat') {
      at.y = (REST[id] ?? 0) + 0.75;
      at.addScaledVector(y, -1.1);
    } else if (hold === 'wall') at.addScaledVector(y, -1.2);
    else if (fist) at.addScaledVector(y, 1.9 - GRIP[1]).addScaledVector(palm, -GRIP[2] * 0.7);
    else at.addScaledVector(y, -0.6);
    place(fist ? this.fist[i] : this.open[i], at, y, palm, mirror);
    grips[i].at.copy(at).addScaledVector(y, GRIP[1]).addScaledVector(palm, GRIP[2]);
    grips[i].axis.copy(x);
  }
}

// ---------- Снаряды ----------
function rbox(w: number, h: number, d: number, m: Material, r = 0.8): Mesh {
  const rr = Math.max(0.05, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
  return mesh(new RoundedBoxGeometry(w, h, d, 2, rr), m);
}
function put<T extends Object3D>(o: T, x: number, y: number, z = 0): T {
  o.position.set(x, y, z);
  return o;
}
const ROD = new CylinderGeometry(1, 1, 1, 14);
/** Цилиндр радиуса r между точками a и b. */
function rod(a: Vector3, b: Vector3, r: number, m: Material): Mesh {
  const me = mesh(ROD, m);
  placeRod(me, a, b, r);
  return me;
}
function placeRod(me: Object3D, a: Vector3, b: Vector3, r: number) {
  me.position.copy(a).add(b).multiplyScalar(0.5);
  me.scale.set(r, Math.max(0.01, a.distanceTo(b)), r);
  me.quaternion.setFromUnitVectors(Y, tmp.subVectors(b, a).normalize());
}
const zRod = (x: number, y: number, half: number, r: number, m: Material) => rod(new Vector3(x, y, -half), new Vector3(x, y, half), r, m);

const handCenter = (_: Body3, i: 0 | 1) => grips[i].at.clone();

interface Built {
  group: Group;
  dyn: ((b: Body3) => void)[];
}

function buildProps(id: AnimId, m: Mats): Built {
  const group = new Group();
  const dyn: ((b: Body3) => void)[] = [];
  const front = ANIMS[id].view === 'front';
  for (const p of ANIMS[id].props ?? []) buildProp(p, m, group, dyn, front);
  return { group, dyn };
}

function buildProp(p: Prop, m: Mats, g: Group, dyn: ((b: Body3) => void)[], front: boolean) {
  switch (p.k) {
    case 'mat':
      g.add(put(rbox(p.x1 - p.x0, 1.2, front ? 30 : 34, m.mat, 0.5), (p.x0 + p.x1) / 2, 0.6));
      return;
    case 'wall': {
      const w = put(rbox(4, 150, 50, m.wall, 0.4), p.x + 2, 75);
      w.castShadow = false;
      w.userData.noFrame = true;
      g.add(w);
      return;
    }
    case 'chair': {
      const hw = p.back === 0 ? 14 : 12.5;
      g.add(put(rbox(hw * 2, 2.8, 26, m.prop, 1), p.x, 23.6));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(rod(new Vector3(p.x + sx * (hw - 2.2), 0, sz * 10.5), new Vector3(p.x + sx * (hw - 2.2), 22.4, sz * 10.5), 1, m.prop2));
      if (p.back !== 0) {
        const bx = p.x + p.back * 10.5;
        for (const sz of [-1, 1]) g.add(rod(new Vector3(bx, 22.4, sz * 10.5), new Vector3(bx, 52, sz * 10.5), 1, m.prop2));
        g.add(put(rbox(2.4, 12, 23, m.prop, 1), bx, 46));
      }
      return;
    }
    case 'table': {
      g.add(put(rbox(p.x1 - p.x0, 3, 52, m.prop, 0.8), (p.x0 + p.x1) / 2, p.h - 1.5));
      for (const x of [p.x0 + 4, p.x1 - 4]) for (const z of [-22, 22]) g.add(rod(new Vector3(x, 0, z), new Vector3(x, p.h - 3, z), 1.2, m.prop2));
      return;
    }
    case 'bar': {
      g.add(zRod(p.x, p.y, 34, 1.4, m.iron2));
      for (const z of [-28, 28]) g.add(rod(new Vector3(p.x, p.y, z), new Vector3(p.x, p.y + 10, z), 0.9, m.iron));
      g.add(put(rbox(9, 3.5, 74, m.prop, 0.6), p.x, p.y + 10.75));
      return;
    }
    case 'bench': {
      const mid = (p.x0 + p.x1) / 2;
      g.add(put(rbox(p.x1 - p.x0, 4, 13, m.pad, 1.6), mid, p.h - 2));
      g.add(rod(new Vector3(mid, 0, 0), new Vector3(mid, p.h - 4, 0), 1.5, m.iron));
      g.add(put(rbox(22, 1.8, 14, m.iron, 0.6), mid, 0.9));
      if (p.back != null) {
        g.add(rod(new Vector3(p.back, p.h - 4, 0), new Vector3(p.back, p.h + 22, 0), 1.1, m.iron));
        g.add(put(rbox(4, 38, 13, m.pad, 1.6), p.back - 0.8, p.h + 21));
      }
      return;
    }
    case 'pulldown': {
      g.add(put(rbox(3.6, 128, 6, m.iron, 0.6), -27.3, 64));
      g.add(put(rbox(33, 3.4, 6, m.iron, 0.6), -12.5, 126.3));
      g.add(put(rbox(18, 2, 30, m.iron, 0.6), -27, 1));
      g.add(zRod(-4, 122, 1.4, 3, m.iron2));
      g.add(put(rbox(20, 1.8, 16, m.iron, 0.6), -4, 0.9));
      g.add(rod(new Vector3(-3, 0, 0), new Vector3(-3, 22, 0), 1.6, m.iron));
      g.add(put(rbox(23, 3.8, 18, m.pad, 1.4), -3.5, 23.7));
      g.add(rod(new Vector3(-3, 22, 0), new Vector3(14, 40, 0), 1.1, m.iron));
      g.add(zRod(14, 40, 10, 3.8, m.pad));
      const cable = mesh(ROD, m.iron2);
      const bar = mesh(ROD, m.iron);
      g.add(cable, bar);
      dyn.push((b) => {
        const c = handCenter(b, 0).add(handCenter(b, 1)).multiplyScalar(0.5);
        placeRod(cable, new Vector3(-4, 122, 0), c, 0.35);
        placeRod(bar, new Vector3(c.x, c.y, -22), new Vector3(c.x, c.y, 22), 1.1);
      });
      return;
    }
    case 'cableRow': {
      g.add(put(rbox(4, 60, 8, m.iron, 0.6), 43, 30));
      g.add(put(rbox(14, 2, 26, m.iron, 0.6), 43, 1));
      g.add(zRod(40, 17, 1.4, 3, m.iron2));
      g.add(put(rbox(2.8, 24, 18, m.iron, 0.6), 30, 14));
      g.add(put(rbox(33, 3.4, 12, m.pad, 1.2), -10.5, 10.3));
      for (const x of [-22.5, 1.5]) g.add(put(rbox(3, 8.6, 10, m.iron, 0.5), x, 4.3));
      const cable = mesh(ROD, m.iron2);
      const handle = rbox(2.8, 7, 8, m.iron, 1);
      g.add(cable, handle);
      dyn.push((b) => {
        const c = handCenter(b, 0).add(handCenter(b, 1)).multiplyScalar(0.5);
        placeRod(cable, new Vector3(40, 17, 0), c, 0.35);
        handle.position.copy(c);
      });
      return;
    }
    case 'db': {
      const hand = p.hand;
      const db = new Group();
      db.add(zRod(0, 0, 4.6, 0.9, m.iron2));
      const hex = new CylinderGeometry(3.4, 3.4, 2.6, 6);
      for (const z of [-4.6, 4.6]) {
        const plate = mesh(hex, m.iron);
        plate.rotation.x = Math.PI / 2;
        plate.position.z = z;
        db.add(plate);
      }
      g.add(db);
      dyn.push((b) => {
        db.position.copy(handCenter(b, hand));
        db.quaternion.setFromUnitVectors(Z, grips[hand].axis);
      });
      return;
    }
    case 'pack': {
      const both = p.hand === 'both';
      const i = both ? 0 : (p.hand as 0 | 1);
      const pack = new Group();
      pack.add(rbox(13.6, 16, 8, m.pack, 3));
      pack.add(put(rbox(9.2, 6, 2.4, m.pack2, 1), 0, -3.2, 4.2));
      pack.add(put(rbox(5, 2.4, 2, m.pack2, 0.9), 0, 8.6));
      g.add(pack);
      dyn.push((b) => {
        const hc = both ? handCenter(b, 0).add(handCenter(b, 1)).multiplyScalar(0.5) : handCenter(b, i);
        const fd = V3(b.wr[i]).sub(V3(b.el[i])).normalize();
        pack.position.copy(hc).addScaledVector(fd, 7.5);
        const yv = fd.clone().negate();
        // Двумя руками рюкзак держат широкой стороной поперёк тела, одной — вдоль.
        const xv = both ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
        xv.addScaledVector(yv, -xv.dot(yv)).normalize();
        const zv = new Vector3().crossVectors(xv, yv);
        m4.makeBasis(xv, yv, zv);
        pack.quaternion.setFromRotationMatrix(m4);
      });
      return;
    }
  }
}

// ---------- Кадр ----------
interface Info {
  built: Built;
  center: Vector3;
  /** Точки, которые должны попасть в кадр: суставы во всех фазах (с радиусом) и углы снарядов */
  pts: [Vector3, number][];
  radius: number;
  el: number;
  yaw: number;
}

function frameInfo(id: AnimId, built: Built): Omit<Info, 'built'> {
  const box = new Box3();
  const has = (k: Prop['k']) => (ANIMS[id].props ?? []).some((p) => p.k === k);
  const handR = has('pack') ? 13 : has('db') ? 6 : 4;
  const s = new Vector3();
  const frame: [Vector3, number][] = [];
  for (let k = 0; k < SAMPLES; k++) {
    const b = bodyAt(id, k / SAMPLES);
    const pts: [P3, number][] = [
      [b.head, 8.5],
      [b.hip, 9],
      [b.neck, 7],
      ...[0, 1].flatMap((i): [P3, number][] => [
        [b.sh[i], 5],
        [b.el[i], 4],
        [b.wr[i], handR],
        [b.kn[i], 5.5],
        [b.an[i], 5],
      ]),
    ];
    for (const [p, r] of pts) {
      box.expandByPoint(s.set(p[0] - r, p[1] - r, p[2] - r));
      box.expandByPoint(s.set(p[0] + r, p[1] + r, p[2] + r));
      frame.push([new Vector3(p[0], p[1], p[2]), r]);
    }
  }
  built.group.updateMatrixWorld(true);
  const pb = new Box3();
  for (const c of built.group.children) {
    if (c.userData.noFrame) continue;
    pb.setFromObject(c);
    box.union(pb);
    for (const x of [pb.min.x, pb.max.x]) for (const y of [pb.min.y, pb.max.y]) for (const z of [pb.min.z, pb.max.z]) frame.push([new Vector3(x, y, z), 0]);
  }
  // Пол под ногами тоже в кадре.
  for (const [p] of frame.slice()) if (p.y < 8) frame.push([new Vector3(p.x, -1.5, p.z), 0]);
  const size = box.getSize(new Vector3());
  return {
    center: box.getCenter(new Vector3()),
    pts: frame,
    radius: size.length() / 2,
    el: size.y < 55 ? 0.3 : 0.15,
    yaw: cfgOf(id).yaw,
  };
}

// ---------- Общий рендер ----------
interface View {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  id: AnimId;
  animate: boolean;
  yaw: number;
  t0: number;
  visible: boolean;
  w: number;
  h: number;
  dirty: boolean;
  onFail: () => void;
}

const FOV = 26;
let failed = false;
let ready = false;
let renderer: WebGLRenderer;
let scene: Scene;
let camera: PerspectiveCamera;
let rig: Rig;
let mats: Mats;
let key: DirectionalLight;
let rim: DirectionalLight;
let hemi: HemisphereLight;
let shadowMat: ShadowMaterial;
let disc: Mesh;
let discMat: MeshBasicMaterial;
let theme = '';
let shownId: AnimId | null = null;
let rw = 0;
let rh = 0;
const infos = new Map<AnimId, Info>();
const views = new Set<View>();
let raf = 0;

const darkQuery = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;

function init(): boolean {
  if (ready) return true;
  if (failed) return false;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  } catch {
    failed = true;
    return false;
  }
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    failed = true;
    for (const v of views) v.onFail();
  });
  scene = new Scene();
  camera = new PerspectiveCamera(FOV, 1.5, 1, 2000);
  mats = makeMats();
  rig = new Rig(makeBodyMat());
  scene.add(rig.root);

  hemi = new HemisphereLight(0xffffff, 0xa39a8c, 2.0);
  key = new DirectionalLight(0xffffff, 2.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.6;
  rim = new DirectionalLight(0xffffff, 0.9);
  scene.add(hemi, key, key.target, rim, rim.target);

  // Пол: только мягкая тень и лёгкое пятно под атлетом — фон берётся из темы приложения.
  shadowMat = new ShadowMaterial({ opacity: 0.2, depthWrite: false });
  const floor = new Mesh(new PlaneGeometry(1200, 1200), shadowMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = 1;
  const tc = document.createElement('canvas');
  tc.width = tc.height = 128;
  const t2 = tc.getContext('2d');
  if (t2) {
    const gr = t2.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.5)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    t2.fillStyle = gr;
    t2.fillRect(0, 0, 128, 128);
  }
  discMat = new MeshBasicMaterial({ map: new CanvasTexture(tc), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.06 });
  disc = new Mesh(new PlaneGeometry(1, 1), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.02;
  scene.add(disc, floor);

  darkQuery?.addEventListener('change', () => {
    for (const v of views) v.dirty = true;
    kick();
  });
  ready = true;
  return true;
}

function applyTheme() {
  const t = darkQuery?.matches ? 'dark' : 'light';
  if (t === theme) return;
  theme = t;
  const p = t === 'dark' ? DARK : LIGHT;
  for (const k of Object.keys(p) as (keyof Pal)[]) mats[k].color.set(p[k]);
  shadowMat.opacity = t === 'dark' ? 0.42 : 0.2;
  discMat.color.set(t === 'dark' ? 0xffffff : 0x000000);
  discMat.opacity = t === 'dark' ? 0.05 : 0.06;
  hemi.intensity = t === 'dark' ? 1.6 : 2.0;
}

function infoOf(id: AnimId): Info {
  let info = infos.get(id);
  if (!info) {
    const built = buildProps(id, mats);
    info = { built, ...frameInfo(id, built) };
    built.group.visible = false;
    scene.add(built.group);
    infos.set(id, info);
  }
  return info;
}

function show(id: AnimId, info: Info) {
  if (shownId === id) return;
  if (shownId) {
    const prev = infos.get(shownId);
    if (prev) prev.built.group.visible = false;
  }
  info.built.group.visible = true;
  shownId = id;
  const c = info.center;
  const R = info.radius + 12;
  key.position.set(c.x + 50, c.y + 160, c.z + 85);
  key.target.position.copy(c);
  key.shadow.camera.left = -R;
  key.shadow.camera.right = R;
  key.shadow.camera.top = R;
  key.shadow.camera.bottom = -R;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 500;
  key.shadow.camera.updateProjectionMatrix();
  rim.position.set(c.x - 90, c.y + 60, c.z - 100);
  rim.target.position.copy(c);
  disc.position.set(c.x, 0.02, c.z);
  disc.scale.setScalar(R * 2.2);
}

function aim(info: Info, yaw: number, aspect: number) {
  const el = info.el;
  const f = new Vector3(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el));
  const r = new Vector3().crossVectors(Y, f).normalize();
  const u = new Vector3().crossVectors(f, r);
  // Сначала центрируем кадр по реальным краям фигуры, потом подбираем расстояние.
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  const d = new Vector3();
  for (const [p, rad] of info.pts) {
    d.subVectors(p, info.center);
    const x = d.dot(r);
    const y = d.dot(u);
    x0 = Math.min(x0, x - rad);
    x1 = Math.max(x1, x + rad);
    y0 = Math.min(y0, y - rad);
    y1 = Math.max(y1, y + rad);
  }
  const target = info.center.clone().addScaledVector(r, (x0 + x1) / 2).addScaledVector(u, (y0 + y1) / 2);
  const ty = Math.tan(((FOV / 2) * Math.PI) / 180);
  const tx = ty * aspect;
  let D = 0;
  for (const [p, rad] of info.pts) {
    d.subVectors(p, target);
    const z = d.dot(f);
    D = Math.max(D, z + (Math.abs(d.dot(r)) + rad) / tx, z + (Math.abs(d.dot(u)) + rad) / ty);
  }
  D *= 1.04;
  camera.position.copy(target).addScaledVector(f, D);
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.aspect = aspect;
  camera.near = Math.max(1, D * 0.2);
  camera.far = D * 4;
  camera.updateProjectionMatrix();
}

function draw(v: View, now: number) {
  const anim = ANIMS[v.id];
  const phase = v.animate ? (((now - v.t0) / 1000) % anim.sec) / anim.sec : anim.mode === 'loop' ? 0 : 0.5;
  const info = infoOf(v.id);
  applyTheme();
  const b = bodyAt(v.id, phase);
  rig.pose(b, v.id);
  setHot(v.id);
  for (const f of info.built.dyn) f(b);
  show(v.id, info);
  aim(info, v.yaw, v.w / v.h);
  if (v.w > rw || v.h > rh) {
    rw = Math.max(rw, v.w);
    rh = Math.max(rh, v.h);
    renderer.setSize(rw, rh, false);
  }
  renderer.setViewport(0, 0, v.w, v.h);
  renderer.setScissor(0, 0, v.w, v.h);
  renderer.setScissorTest(true);
  renderer.render(scene, camera);
  v.ctx.clearRect(0, 0, v.w, v.h);
  v.ctx.drawImage(renderer.domElement, 0, rh - v.h, v.w, v.h, 0, 0, v.w, v.h);
}

function loop(now: number) {
  raf = 0;
  if (failed) return;
  let again = false;
  for (const v of views) {
    if (!v.visible || v.w < 2 || v.h < 2) continue;
    if (v.animate) {
      draw(v, now);
      again = true;
    } else if (v.dirty) {
      draw(v, now);
      v.dirty = false;
    }
  }
  if (again) raf = requestAnimationFrame(loop);
}

function kick() {
  if (!raf) raf = requestAnimationFrame(loop);
}

export interface MountOpts {
  id: AnimId;
  /** Двигаться по кругу; иначе пиковая поза */
  animate: boolean;
  /** Можно повернуть пальцем */
  interactive: boolean;
  onFail: () => void;
}

/** Подключить canvas к общему рендеру. null — 3D на этом устройстве недоступно. */
export function mount(canvas: HTMLCanvasElement, o: MountOpts): { dispose(): void } | null {
  if (!init()) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const info = infoOf(o.id);
  const v: View = { canvas, ctx, id: o.id, animate: o.animate, yaw: info.yaw, t0: performance.now(), visible: true, w: 0, h: 0, dirty: true, onFail: o.onFail };
  views.add(v);

  const size = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.min(1600, Math.round(r.width * dpr));
    const h = Math.min(1100, Math.round(r.height * dpr));
    if (w !== v.w || h !== v.h) {
      v.w = w;
      v.h = h;
      canvas.width = Math.max(1, w);
      canvas.height = Math.max(1, h);
      v.dirty = true;
      kick();
    }
  };
  const ro = new ResizeObserver(size);
  ro.observe(canvas);
  size();
  const io = new IntersectionObserver((es) => {
    for (const e of es) v.visible = e.isIntersecting;
    if (v.visible) {
      v.dirty = true;
      kick();
    }
  });
  io.observe(canvas);

  // Поворот пальцем: тянешь в сторону — атлет поворачивается. Вертикальная прокрутка не мешает.
  let drag: { id: number; x: number; yaw: number; moved: boolean } | null = null;
  const stopClick = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  const down = (e: PointerEvent) => {
    if (!o.interactive) return;
    drag = { id: e.pointerId, x: e.clientX, yaw: v.yaw, moved: false };
  };
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* не страшно */
      }
    }
    if (drag.moved) {
      v.yaw = drag.yaw + dx * 0.012;
      v.dirty = true;
      kick();
    }
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      // Это был поворот, а не нажатие — не открываем карточку под пальцем.
      canvas.addEventListener('click', stopClick, { capture: true, once: true });
      setTimeout(() => canvas.removeEventListener('click', stopClick, { capture: true }), 400);
    }
    drag = null;
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  kick();

  return {
    dispose() {
      views.delete(v);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    },
  };
}
