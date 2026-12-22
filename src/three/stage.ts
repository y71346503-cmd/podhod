// 3D-атлет: анатомическая фигура с отдельными мышцами, снаряды, свет и мягкая тень. Всё рисуется на телефоне, без сети.
// Один WebGL-контекст на всё приложение: каждая картинка рисуется в общем рендере
// и копируется в свой обычный canvas. Это бережёт батарею и память iPhone.
import {
  Box3,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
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
import { bodyAt, cfgOf, type Body3, type P3 } from './body';
import { Figure, grips, makeBodyMat, setHot } from './figure';
import { loadAnatomy } from './load';
import type { Anatomy } from './parts';

// ---------- Цвета ----------
// Цвета тела — в parts.ts, здесь снаряды.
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

function mesh(g: BufferGeometry, m: Material): Mesh {
  const me = new Mesh(g, m);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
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
      // Балка выше макушки в верхней точке подтягивания.
      for (const z of [-28, 28]) g.add(rod(new Vector3(p.x, p.y, z), new Vector3(p.x, p.y + 20, z), 0.9, m.iron));
      g.add(put(rbox(9, 3.5, 74, m.prop, 0.6), p.x, p.y + 21.75));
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
      cable.castShadow = false; // тонкая тень рассыпается на точки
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
      cable.castShadow = false; // тонкая тень рассыпается на точки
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
      db.userData.held = true;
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
      pack.userData.held = true;
      pack.add(rbox(13.6, 16, 8, m.pack, 3));
      pack.add(put(rbox(9.2, 6, 2.4, m.pack2, 1), 0, -3.2, 4.2));
      pack.add(put(rbox(5, 2.4, 2, m.pack2, 0.9), 0, 8.6));
      g.add(pack);
      // Рюкзак всегда висит отвесно: на лямке под рукой, а двумя ладонями — между ними.
      const drop = p.hold === 'chest' ? 1 : p.hold === 'press' ? 3.5 : -10.5;
      if (both) pack.rotation.y = Math.PI / 2;
      dyn.push((b) => {
        const hc = both ? handCenter(b, 0).add(handCenter(b, 1)).multiplyScalar(0.5) : handCenter(b, i);
        pack.position.copy(hc);
        pack.position.y += drop;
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

/** Суставы с радиусом — всё, что занимает тело. */
const jointsOf = (b: Body3): [P3, number][] => [
  [b.head, 8.5],
  [b.hip, 9],
  [b.neck, 7],
  ...[0, 1].flatMap((i): [P3, number][] => [
    [b.sh[i], 5],
    [b.el[i], 4],
    [b.wr[i], 5.5],
    [b.kn[i], 5.5],
    [b.an[i], 5],
  ]),
];

/** Миниатюра: самая узнаваемая поза. У отжиманий — верхняя, иначе видно только лежащего человека. */
const THUMB_PHASE: Partial<Record<AnimId, number>> = { pushIncline: 0, pushKnee: 0, pushFull: 0, pushDecline: 0, pike: 0, pikeHigh: 0, lungeBack: 0.5 };
const thumbs = new Map<AnimId, [Vector3, number][]>();
/** Кадр миниатюры: только тело и то, что в руках, без пустого места вокруг. */
function thumbPts(id: AnimId, b: Body3, built: Built): [Vector3, number][] {
  let pts = thumbs.get(id);
  if (!pts) {
    pts = jointsOf(b).map(([p, r]): [Vector3, number] => [V3(p), r]);
    const box = new Box3();
    built.group.updateMatrixWorld(true);
    for (const c of built.group.children) {
      if (!c.userData.held) continue;
      box.setFromObject(c);
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push([new Vector3(x, y, z), 0]);
    }
    thumbs.set(id, pts);
  }
  return pts;
}

function frameInfo(id: AnimId, built: Built): Omit<Info, 'built'> {
  const box = new Box3();
  const s = new Vector3();
  const frame: [Vector3, number][] = [];
  for (let k = 0; k < SAMPLES; k++) {
    const b = bodyAt(id, k / SAMPLES);
    for (const [p, r] of jointsOf(b)) {
      box.expandByPoint(s.set(p[0] - r, p[1] - r, p[2] - r));
      box.expandByPoint(s.set(p[0] + r, p[1] + r, p[2] + r));
      frame.push([new Vector3(p[0], p[1], p[2]), r]);
    }
  }
  // Снаряды: неподвижные — один раз, а рюкзак и гантели — на всём пути, чтобы их не обрезало.
  const pb = new Box3();
  const steps = built.dyn.length ? 8 : 1;
  for (let k = 0; k < steps; k++) {
    if (built.dyn.length) {
      const b = bodyAt(id, k / steps);
      rig.pose(b, id);
      for (const f of built.dyn) f(b);
    }
    built.group.updateMatrixWorld(true);
    for (const c of built.group.children) {
      if (c.userData.noFrame) continue;
      pb.setFromObject(c);
      box.union(pb);
      for (const x of [pb.min.x, pb.max.x]) for (const y of [pb.min.y, pb.max.y]) for (const z of [pb.min.z, pb.max.z]) frame.push([new Vector3(x, y, z), 0]);
    }
  }
  // Пол под ногами тоже в кадре.
  for (const [p] of frame.slice()) if (p.y < 8) frame.push([new Vector3(p.x, -1.5, p.z), 0]);
  const size = box.getSize(new Vector3());
  return {
    center: box.getCenter(new Vector3()),
    pts: frame,
    radius: size.length() / 2,
    el: cfgOf(id).el ?? (size.y < 55 ? 0.3 : 0.15),
    yaw: cfgOf(id).yaw,
  };
}

// ---------- Общий рендер ----------
interface View {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  id: AnimId;
  /** Чьи мышцы красные: обычно самого движения */
  hot: AnimId;
  animate: boolean;
  thumb: boolean;
  yaw: number;
  t0: number;
  visible: boolean;
  w: number;
  h: number;
  dirty: boolean;
  resize: () => void;
  onFail: () => void;
}

const FOV = 26;
let failed = false;
let ready = false;
/** Система забрала память видеокарты (приложение долго было в фоне): ждём, вернёт ли. */
let lost = 0;
let renderer: WebGLRenderer;
let scene: Scene;
let camera: PerspectiveCamera;
let rig: Figure;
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

let opening: Promise<boolean> | null = null;
/** Собрать тело и сцену. false — 3D на этом устройстве недоступно. */
export function open(): Promise<boolean> {
  opening ??= loadAnatomy().then(init, () => false);
  return opening;
}

function init(body: Anatomy): boolean {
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
    clearTimeout(lost);
    lost = window.setTimeout(() => {
      failed = true;
      for (const v of views) v.onFail();
    }, 4000);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    clearTimeout(lost);
    lost = 0;
    for (const v of views) v.dirty = true;
    kick();
  });
  scene = new Scene();
  camera = new PerspectiveCamera(FOV, 1.5, 1, 2000);
  mats = makeMats();
  rig = new Figure(body, makeBodyMat());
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
  // Свет со стороны камеры: освещена видимая сторона, а тень уходит за атлета.
  const side = info.yaw < 0 ? -1 : 1;
  key.position.set(c.x + side * 50, c.y + 160, c.z + 85);
  key.target.position.copy(c);
  key.shadow.camera.left = -R;
  key.shadow.camera.right = R;
  key.shadow.camera.top = R;
  key.shadow.camera.bottom = -R;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 500;
  key.shadow.camera.updateProjectionMatrix();
  rim.position.set(c.x - side * 90, c.y + 60, c.z - 100);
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
  const peak = anim.mode === 'loop' ? 0 : 0.5;
  const phase = v.animate ? (((now - v.t0) / 1000) % anim.sec) / anim.sec : v.thumb ? (THUMB_PHASE[v.id] ?? peak) : peak;
  const info = infoOf(v.id);
  applyTheme();
  const b = bodyAt(v.id, phase);
  rig.pose(b, v.id);
  setHot(v.hot, v.id === 'stand');
  for (const f of info.built.dyn) f(b);
  show(v.id, info);
  aim(v.thumb ? { ...info, pts: thumbPts(v.id, b, info.built) } : info, v.yaw, v.w / v.h);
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
  // Первый кадр готов: стили плавно проявляют атлета.
  v.canvas.dataset.on = '1';
}

// ---------- Бережный режим ----------
// Если телефон не успевает рисовать, картинка становится проще и реже, зато движение ровное.
let last = 0;
let pace = 16;
let counted = 0;
let light = false;

function watchPace(now: number) {
  const dt = now - last;
  last = now;
  // Длинные паузы — это свёрнутое приложение или прокрутка, а не слабый телефон.
  if (light || dt <= 0 || dt > 200) return;
  pace += (dt - pace) * 0.05;
  if (++counted < 90 || pace < 26) return;
  light = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.map?.dispose();
  key.shadow.map = null;
  for (const v of views) v.resize();
}

function loop(now: number) {
  raf = 0;
  if (failed || lost) return;
  let again = false;
  if (light && now - last < 30) {
    raf = requestAnimationFrame(loop);
    return;
  }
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
  if (!again) {
    last = 0;
    return;
  }
  if (last) watchPace(now);
  last = now;
  raf = requestAnimationFrame(loop);
}

function kick() {
  if (!raf) raf = requestAnimationFrame(loop);
}

if (import.meta.env.DEV) {
  // Осмотр при разработке: один кадр в любой фазе, с любой стороны, с приближением к точке.
  (window as unknown as Record<string, unknown>).__shot = (id: AnimId, phase: number, yaw: number | null, w: number, h: number, o: { el?: number; at?: P3; zoom?: number } = {}) => {
    if (!ready) return null;
    const info = infoOf(id);
    applyTheme();
    const b = bodyAt(id, phase);
    rig.pose(b, id);
    setHot(id);
    for (const f of info.built.dyn) f(b);
    show(id, info);
    aim({ ...info, el: o.el ?? info.el }, yaw ?? info.yaw, w / h);
    if (o.at) {
      const dir = camera.position.clone();
      const t = V3(o.at);
      const D = dir.sub(info.center).normalize();
      camera.position.copy(t).addScaledVector(D, (o.zoom ?? 40) / (2 * Math.tan((FOV * Math.PI) / 360)));
      camera.lookAt(t);
      camera.near = 1;
      camera.updateProjectionMatrix();
    }
    if (w > rw || h > rh) renderer.setSize((rw = Math.max(rw, w)), (rh = Math.max(rh, h)), false);
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(renderer.domElement, 0, rh - h, w, h, 0, 0, w, h);
    return c;
  };
}

export interface MountOpts {
  id: AnimId;
  /** Показать мышцы другого упражнения и с нужной стороны (вид спереди и сзади) */
  hot?: AnimId;
  yaw?: number;
  /** Двигаться по кругу; иначе пиковая поза */
  animate: boolean;
  /** Миниатюра в списке: крупно, без окружения */
  thumb?: boolean;
  /** Можно повернуть пальцем */
  interactive: boolean;
  onFail: () => void;
}

/** Подключить canvas к общему рендеру (после open). null — 3D на этом устройстве недоступно. */
export function mount(canvas: HTMLCanvasElement, o: MountOpts): { dispose(): void } | null {
  if (!ready || failed) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const info = infoOf(o.id);
  const v: View = { canvas, ctx, id: o.id, hot: o.hot ?? o.id, animate: o.animate, thumb: !!o.thumb, yaw: o.yaw ?? info.yaw, t0: performance.now(), visible: true, w: 0, h: 0, dirty: true, resize: () => size(), onFail: o.onFail };
  views.add(v);

  const size = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, light ? 1.4 : 2);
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
