// 3D-атлет: анатомическая фигура с отдельными мышцами, снаряды, свет и мягкая тень. Всё рисуется на телефоне, без сети.
// Один WebGL-контекст на всё приложение: каждая картинка рисуется в общем рендере
// и копируется в свой обычный canvas. Это бережёт батарею и память iPhone.
import {
  Box3,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ANIMS, SAMPLES, type AnimId, type Prop } from '../logic/poses';
import { BONE } from '../logic/rig';
import { LIMB, NECK_LEN, TB, TF, TORSO_GROW, TW, buildAnatomy, interp, type Prof } from './anatomy';
import { bodyAt, cfgOf, type Body3, type P3 } from './body';

// ---------- Цвета ----------
// Мышцы окрашены по вершинам (anatomy.ts), здесь — основа под ними, голова и снаряды.
const LIGHT = {
  cream: '#ece4cf',
  skull: '#bab3dc',
  face: '#dea3a5',
  jaw: '#a9d2a4',
  nose: '#e3a9a0',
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
  cream: '#e2d9c2',
  prop: '#8b7b66',
  prop2: '#6f6252',
  iron: '#79828b',
  iron2: '#aab2ba',
  pad: '#59626c',
  mat: '#34403c',
  wall: '#2c312e',
};
const ROUGH: Record<keyof Pal, [number, number]> = {
  cream: [0.45, 0],
  skull: [0.55, 0],
  face: [0.6, 0],
  jaw: [0.6, 0],
  nose: [0.6, 0],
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
const V3 = (p: P3) => new Vector3(p[0], p[1], p[2]);
const tmp = new Vector3();
const m4 = new Matrix4();

// ---------- Геометрия тела ----------
/** Тело вращения вдоль +Y от 0 до len с круглыми концами: основа руки, ноги, шеи, стопа. */
function limbGeo(len: number, prof: Prof, capStart = true, capEnd = true, seg = 22): LatheGeometry {
  const pts: Vector2[] = [];
  const r0 = prof[0][1];
  const r1 = prof[prof.length - 1][1];
  const N = 7;
  if (capStart) for (let k = 0; k < N; k++) pts.push(new Vector2(r0 * Math.sin((k / N) * Math.PI * 0.5), -r0 * Math.cos((k / N) * Math.PI * 0.5)));
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    pts.push(new Vector2(interp(prof, t), t * len));
  }
  if (capEnd) for (let k = 1; k <= N; k++) pts.push(new Vector2(r1 * Math.cos((k / N) * Math.PI * 0.5), len + r1 * Math.sin((k / N) * Math.PI * 0.5)));
  return new LatheGeometry(pts, seg);
}

/** Корпус (или его часть от t0 до t1) с эллиптическим сечением и куполом на закрытом конце. */
function torsoGeo(t0: number, t1: number, grow: number, closeBottom: boolean, closeTop: boolean): BufferGeometry {
  const SEG = 30;
  const rings: { y: number; w: number; f: number; b: number }[] = [];
  const at = (t: number, k = 1, dy = 0) => ({
    y: t * BONE.spine + dy,
    w: (interp(TW, t) + grow) * k,
    f: (interp(TF, t) + grow) * k,
    b: (interp(TB, t) + grow) * k,
  });
  if (closeBottom) for (const a of [1, 0.85, 0.6, 0.3]) rings.push(at(t0, Math.cos(a * Math.PI * 0.5), -Math.sin(a * Math.PI * 0.5) * 3.2));
  const STEPS = 28;
  for (let k = 0; k <= STEPS; k++) rings.push(at(t0 + ((t1 - t0) * k) / STEPS));
  if (closeTop) for (const a of [0.3, 0.6, 0.85, 1]) rings.push(at(t1, Math.cos(a * Math.PI * 0.5), Math.sin(a * Math.PI * 0.5) * 1.6));
  const pos: number[] = [];
  for (const r of rings) {
    for (let j = 0; j < SEG; j++) {
      const th = (j / SEG) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const x = r.w * Math.sign(c) * Math.abs(c) ** 0.88;
      const z = (s >= 0 ? r.f : r.b) * s;
      pos.push(x, r.y, z);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * SEG + j;
      const b = (i + 1) * SEG + j;
      const c = i * SEG + ((j + 1) % SEG);
      const d = (i + 1) * SEG + ((j + 1) % SEG);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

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

/** Тонкие волокна на мышцах: светлые и тёмные полоски вдоль мышцы, бесшовно повторяются. */
function fiberTexture(): CanvasTexture | null {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(S, S);
  const T = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wob = 0.9 * Math.sin((T * 2 * y) / S + (T * 3 * x) / S);
      const line = 0.5 + 0.5 * Math.sin((T * 18 * x) / S + wob);
      const v = 255 * (0.25 + 0.6 * line ** 1.5 * (0.85 + 0.15 * Math.sin((T * 7 * y) / S + (T * 5 * x) / S)));
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Материал мышц: цвет из вершин, тонкие волокна рельефом. */
function makeMuscleMat(bump: CanvasTexture | null): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0, bumpMap: bump, bumpScale: 0.9 });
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

class Rig {
  root = new Group();
  private torso = new Group();
  private head = new Group();
  private neck = new Group();
  private upper: Group[] = [];
  private fore: Group[] = [];
  private thigh: Group[] = [];
  private shin: Group[] = [];
  private hand: Mesh[] = [];
  private foot: Mesh[] = [];

  constructor(m: Mats, muscle: Material) {
    const A = buildAnatomy();
    const seg = (base: BufferGeometry, muscles: BufferGeometry) => {
      const g = new Group();
      g.add(mesh(base, m.cream), mesh(muscles, muscle));
      return g;
    };
    this.torso.add(mesh(torsoGeo(-0.16, 1, TORSO_GROW, true, true), m.cream), mesh(A.torso, muscle));
    const neck = seg(limbGeo(NECK_LEN, LIMB.neck), A.neck);
    this.neck.add(...neck.children);
    const gUpper = limbGeo(BONE.upper, LIMB.upper);
    const gFore = limbGeo(BONE.fore, LIMB.fore);
    const gThigh = limbGeo(BONE.thigh, LIMB.thigh);
    const gShin = limbGeo(BONE.shin, LIMB.shin);
    const gFoot = limbGeo(10.5, [[0, 2.5], [0.3, 2.75], [0.75, 2.85], [1, 2.35]]);
    const gBall = new SphereGeometry(1, 24, 16);
    for (let i = 0; i < 2; i++) {
      this.upper.push(seg(gUpper, A.upper));
      this.fore.push(seg(gFore, A.fore));
      this.thigh.push(seg(gThigh, A.thigh));
      this.shin.push(seg(gShin, A.shin));
      const h = mesh(gBall, m.cream);
      h.scale.set(1.8, 2.5, 1.45);
      this.hand.push(h);
      const f = mesh(gFoot, m.cream);
      f.scale.set(0.8, 0.95, 0.7);
      this.foot.push(f);
    }
    // Голова как у учебной модели: гладкий череп, лицо, жевательные мышцы, без волос.
    const part = (mat: Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
      const p = mesh(gBall, mat);
      p.scale.set(sx, sy, sz);
      p.position.set(x, y, z);
      return p;
    };
    this.head.add(
      part(m.skull, 5.6, 6.5, 6.2, 0, 0.3, -0.3),
      part(m.face, 4.5, 5.2, 4.3, 0, -1.4, 2.2),
      part(m.cream, 3.4, 0.75, 1.6, 0, 1.15, 4.75),
      ...[-1, 1].flatMap((s) => [
        part(m.jaw, 0.9, 2.0, 1.8, s * 3.6, -3.3, 2.6),
        part(m.cream, 0.85, 0.7, 0.55, s * 1.75, 0.15, 5.65),
        part(m.cream, 0.65, 1.45, 1.05, s * 5.5, -0.6, -0.4),
      ]),
      part(m.nose, 0.85, 1.35, 1.0, 0, -0.9, 6.2),
      part(m.nose, 1.5, 0.45, 0.6, 0, -3.3, 5.75),
    );
    this.root.add(this.torso, this.head, this.neck, ...this.upper, ...this.fore, ...this.hand, ...this.thigh, ...this.shin, ...this.foot);
  }

  /** front — вид спереди: там колени в 2D сгибаются вбок, поэтому «перёд» ноги берём только по носку. */
  pose(b: Body3, front = false) {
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
      const armMirror = sh.clone().sub(V3(b.sh[j])).dot(lat) * chi > 0;
      const du = el.clone().sub(sh).normalize();
      // Бицепс смотрит туда, куда сгибается локоть; у прямой руки — вперёд или к голове.
      place(this.upper[i], sh, du, frontOf(du, [[wr.clone().sub(el), 1 / BONE.fore], [fwd, 0.4], [up, 0.4]]), armMirror);
      const df = wr.clone().sub(el).normalize();
      place(this.fore[i], el, df, frontOf(df, [[sh.clone().sub(el), 1 / BONE.upper], [fwd, 0.4], [up, 0.4]]), armMirror);
      this.hand[i].position.copy(wr).addScaledVector(df, 1.7);
      this.hand[i].quaternion.setFromUnitVectors(Y, df);

      const hj = V3(b.hj[i]);
      const kn = V3(b.kn[i]);
      const an = V3(b.an[i]);
      const fd = V3(b.fd[i]);
      const legMirror = hj.clone().sub(V3(b.hj[j])).dot(lat) * chi > 0;
      const dt = kn.clone().sub(hj).normalize();
      // Квадрицепс — с той стороны, куда выгибается колено; у прямой ноги — туда же, куда носок.
      place(this.thigh[i], hj, dt, frontOf(dt, front ? [[fd, 1]] : [[kn.clone().sub(an), 1 / BONE.shin], [fd, 0.5]]), legMirror);
      const ds = an.clone().sub(kn).normalize();
      place(this.shin[i], kn, ds, frontOf(ds, front ? [[fd, 1], [fwd, 0.2]] : [[fd, 1], [kn.clone().sub(hj), 0.5 / BONE.thigh], [fwd, 0.2]]), legMirror);

      const f = b.fd[i];
      const n = b.fn[i];
      const x: P3 = [f[1] * n[2] - f[2] * n[1], f[2] * n[0] - f[0] * n[2], f[0] * n[1] - f[1] * n[0]];
      this.foot[i].position.copy(an).addScaledVector(V3(f), -2.4).addScaledVector(V3(n), -1.1);
      basis(this.foot[i], x, f, n);
    }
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

function handCenter(b: Body3, i: 0 | 1): Vector3 {
  const wr = V3(b.wr[i]);
  const fd = wr.clone().sub(V3(b.el[i])).normalize();
  return wr.addScaledVector(fd, 1.7);
}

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
      dyn.push((b) => db.position.copy(handCenter(b, hand)));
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
  rig = new Rig(mats, makeMuscleMat(fiberTexture()));
  scene.add(rig.root);

  hemi = new HemisphereLight(0xffffff, 0x7a7266, 1.7);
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
  hemi.intensity = t === 'dark' ? 1.4 : 1.7;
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
  rig.pose(b, anim.view === 'front');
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
