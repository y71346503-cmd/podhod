// 3D-атлет: анатомическая фигура с отдельными мышцами, снаряды, свет и мягкая тень. Всё рисуется на телефоне, без сети.
// Один WebGL-контекст на всё приложение: каждая картинка рисуется в общем рендере
// и копируется в свой обычный canvas. Это бережёт батарею и память iPhone.
import {
  Box3,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { exLoad, type Load } from '../logic/muscles';
import { ANIMS, SAMPLES, type AnimId } from '../logic/poses';
import { bodyAt, cfgOf, type Body3, type P3 } from './body';
import { Figure, makeBodyMat, OwnBody, setHot } from './figure';
import { loadAnatomy } from './load';
import { buildProps, makeMats, paint, type Built, type Mats } from './props';
import type { Anatomy } from './athlete';
import type { Shape } from '../logic/future';
import { SAME, Sculptor, type BodyMesh, type Girths } from './shape';

const Y = new Vector3(0, 1, 0);
const V3 = (p: P3) => new Vector3(p[0], p[1], p[2]);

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
    [[b.an[i][0] + b.fd[i][0] * TOE, b.an[i][1] + b.fd[i][1] * TOE, b.an[i][2] + b.fd[i][2] * TOE], 2.5],
  ]),
];
/** От лодыжки до кончиков пальцев ноги */
const TOE = 12;
/** Самый дальний от запястья сустав пальцев каждой руки: рукам над головой нужно место и для кистей. */
const fingersOf = (b: Body3): [P3, number][] =>
  [0, 1].flatMap((i): [P3, number][] => {
    const wr = V3(b.wr[i]);
    const own = rig.skin.knuckles.filter((p) => p.distanceTo(wr) < p.distanceTo(V3(b.wr[1 - i])));
    const far = own.sort((p, q) => q.distanceTo(wr) - p.distanceTo(wr))[0];
    return far ? [[[far.x, far.y, far.z], 3]] : [];
  });

/** Миниатюра: самая узнаваемая поза. У отжиманий — верхняя, иначе видно только лежащего человека. */
const THUMB_PHASE: Partial<Record<AnimId, number>> = { pushIncline: 0, pushKnee: 0, pushFull: 0, pushDecline: 0, pike: 0, pikeHigh: 0, lungeBack: 0.5 };
const thumbs = new Map<AnimId, [Vector3, number][]>();
/** Кадр миниатюры: только тело и то, что в руках, без пустого места вокруг. */
function thumbPts(id: AnimId, b: Body3, built: Built): [Vector3, number][] {
  let pts = thumbs.get(id);
  if (!pts) {
    pts = jointsOf(b).map(([p, r]): [Vector3, number] => [V3(p), r]);
    for (const p of rig.skin.knuckles) pts.push([p, 3]);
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
    rig.pose(b, id);
    for (const [p, r] of [...jointsOf(b), ...fingersOf(b)]) {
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
  hot: Load;
  /** Схема мышц: одна поза, спокойные цвета, без длинной тени */
  map: boolean;
  /** Тело самого человека вместо атлета */
  body: OwnLook | null;
  animate: boolean;
  back: boolean;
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
let anatomy: Anatomy;
let own: OwnBody | null = null;
let sculptor: Sculptor | null = null;
let mats: Mats;
let key: DirectionalLight;
let rim: DirectionalLight;
let hemi: HemisphereLight;
let shadowMat: ShadowMaterial;
let disc: Mesh;
let discMat: MeshBasicMaterial;
let floor: Mesh;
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
  renderer.shadowMap.type = PCFShadowMap;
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
  anatomy = body;
  rig = new Figure(body, makeBodyMat());
  scene.add(rig.root);

  hemi = new HemisphereLight(0xffffff, 0xa39a8c, 2.0);
  key = new DirectionalLight(0xffffff, 2.3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.6;
  key.shadow.radius = 3.5;
  rim = new DirectionalLight(0xffffff, 0.9);
  scene.add(hemi, key, key.target, rim, rim.target);

  // Пол: только мягкая тень и лёгкое пятно под атлетом — фон берётся из темы приложения.
  shadowMat = new ShadowMaterial({ opacity: 0.2, depthWrite: false });
  floor = new Mesh(new PlaneGeometry(1200, 1200), shadowMat);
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
  paint(mats, t === 'dark');
  shadowMat.opacity = t === 'dark' ? 0.42 : 0.14;
  discMat.color.set(t === 'dark' ? 0xffffff : 0x000000);
  discMat.opacity = t === 'dark' ? 0.05 : 0.06;
  hemi.intensity = t === 'dark' ? 1.8 : 2.3;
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
  key.target.position.copy(c);
  key.shadow.camera.left = -R;
  key.shadow.camera.right = R;
  key.shadow.camera.top = R;
  key.shadow.camera.bottom = -R;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 500;
  key.shadow.camera.updateProjectionMatrix();
  rim.target.position.copy(c);
  disc.position.set(c.x, 0.02, c.z);
  disc.scale.setScalar(R * 2.2);
}

/** Свет стоит со стороны камеры и поворачивается вместе с ней: видимая сторона всегда освещена, а тень уходит за атлета. */
function lightFrom(info: Info, yaw: number) {
  const c = info.center;
  const side = info.yaw < 0 ? -1 : 1;
  const a = yaw - info.yaw;
  const put = (l: DirectionalLight, x: number, y: number, z: number) =>
    l.position.set(c.x + x * Math.cos(a) + z * Math.sin(a), c.y + y, c.z + z * Math.cos(a) - x * Math.sin(a));
  put(key, side * 50, 160, 85);
  put(rim, -side * 90, 60, -100);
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

/** Тело человека и насколько в нём выросли мышцы: 0 — сейчас, 1 — весь прирост из build. */
export interface OwnLook {
  mesh: BodyMesh;
  k: number;
  part?: Focus;
}
/** Что показать крупно */
export type Focus = 'all' | 'top' | 'legs';

/** Вылепить тело по размерам. grow — прирост каждой мышцы при k = 1. Обхваты — в единицах скелета. */
export function buildBody(shape: Shape = SAME, grow: Load = {}): { mesh: BodyMesh; now: Girths; then: Girths } | null {
  if (!ready || failed) return null;
  sculptor ??= new Sculptor(anatomy);
  const b = bodyAt('stand', 0);
  rig.pose(b, 'stand');
  const mesh = sculptor.sculpt(rig.skin.out, b, shape, grow);
  return { mesh, now: sculptor.girths(mesh, b), then: sculptor.girths(mesh, b, 1) };
}

/** Показать или спрятать тело человека вместо атлета. */
function showOwn(look: OwnLook | null) {
  if (look && !own) {
    own = new OwnBody(anatomy);
    scene.add(own.mesh);
  }
  if (own) own.mesh.visible = !!look;
  rig.mesh.visible = !look;
  if (look) own?.show(look.mesh, look.k);
}

/** Точки самого тела — чтобы в кадр попал и худой, и широкий человек. Крупно — только верх или только ноги. */
const framed = new WeakMap<BodyMesh, Partial<Record<Focus, [Vector3, number][]>>>();
function ownPts(m: BodyMesh, part: Focus): [Vector3, number][] {
  const all = framed.get(m) ?? {};
  framed.set(m, all);
  let pts = all[part];
  if (!pts) {
    pts = [];
    for (let i = 0; i < m.pos.length; i += 3 * 97) {
      const y = m.pos[i + 1];
      if (part === 'all' || (part === 'top' ? y > 47 : y < 50 && Math.abs(m.pos[i]) < (y < 10 ? 30 : 15))) pts.push([new Vector3(m.pos[i], y, m.pos[i + 2]), 1.6]);
    }
    all[part] = pts;
  }
  return pts;
}

function draw(v: View, now: number) {
  const anim = ANIMS[v.id];
  const peak = anim.mode === 'loop' ? 0 : 0.5;
  const at = (((now - v.t0) / 1000) % anim.sec) / anim.sec;
  const phase = v.animate ? (v.back ? 1 - at : at) : v.thumb ? (THUMB_PHASE[v.id] ?? peak) : peak;
  const info = infoOf(v.id);
  applyTheme();
  const b = bodyAt(v.id, phase);
  rig.pose(b, v.id);
  setHot(v.hot, v.map);
  showOwn(v.body);
  for (const f of info.built.dyn) f(b);
  show(v.id, info);
  lightFrom(info, v.yaw);
  // На схеме мышц длинная тень только мешает.
  floor.visible = !v.map;
  aim(v.body ? { ...info, el: 0.06, pts: ownPts(v.body.mesh, v.body.part ?? 'all') } : v.thumb ? { ...info, pts: thumbPts(v.id, b, info.built) } : info, v.yaw, v.w / v.h);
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
  (window as unknown as Record<string, unknown>).__shot = (id: AnimId, phase: number, yaw: number | null, w: number, h: number, o: { el?: number; at?: P3; zoom?: number; cam?: { pos: P3; at: P3; fov: number }; body?: OwnLook; hot?: Load; calm?: boolean } = {}) => {
    if (!ready) return null;
    const info = infoOf(id);
    applyTheme();
    const b = bodyAt(id, phase);
    rig.pose(b, id);
    setHot(o.hot ?? exLoad(id), o.calm);
    showOwn(o.body ?? null);
    for (const f of info.built.dyn) f(b);
    show(id, info);
    lightFrom(info, yaw ?? info.yaw);
    floor.visible = true;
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
    if (o.cam) {
      camera.fov = o.cam.fov;
      camera.aspect = w / h;
      camera.position.copy(V3(o.cam.pos));
      camera.lookAt(V3(o.cam.at));
      camera.near = 5;
      camera.far = 1000;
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
    camera.fov = FOV;
    return c;
  };
}

export interface MountOpts {
  id: AnimId;
  /** Схема: показать эти мышцы с нужной стороны (вид спереди и сзади) */
  hot?: Load;
  yaw?: number;
  /** Тело самого человека вместо атлета */
  body?: OwnLook;
  /** Движение в обратную сторону */
  back?: boolean;
  /** Двигаться по кругу; иначе пиковая поза */
  animate: boolean;
  /** Миниатюра в списке: крупно, без окружения */
  thumb?: boolean;
  /** Можно повернуть пальцем */
  interactive: boolean;
  onFail: () => void;
}

/** Подключить canvas к общему рендеру (после open). null — 3D на этом устройстве недоступно. */
export function mount(canvas: HTMLCanvasElement, o: MountOpts): { dispose(): void; look(body: OwnLook): void } | null {
  if (!ready || failed) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const info = infoOf(o.id);
  const v: View = { canvas, ctx, id: o.id, hot: o.hot ?? exLoad(o.id), map: !!o.hot, body: o.body ?? null, animate: o.animate, back: !!o.back, thumb: !!o.thumb, yaw: o.yaw ?? info.yaw, t0: performance.now(), visible: true, w: 0, h: 0, dirty: true, resize: () => size(), onFail: o.onFail };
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
      // У зеркальной картинки (другой бок) стороны поменяны местами.
      v.yaw = drag.yaw + dx * (canvas.classList.contains('flip') ? -0.012 : 0.012);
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
    look(body) {
      v.body = body;
      v.dirty = true;
      kick();
    },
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
