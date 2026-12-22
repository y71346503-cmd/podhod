// Снаряды: коврик, стул, стол, перекладина, тренажёры, гантели, рюкзак. То, что в руках, едет за кистями.
import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ANIMS, type AnimId, type Prop } from '../logic/poses';
import type { Body3 } from './body';
import { grips } from './figure';

// ---------- Цвета ----------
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
  iron: [0.55, 0.2],
  iron2: [0.35, 0.55],
  pad: [0.75, 0],
  pack: [0.9, 0],
  pack2: [0.9, 0],
  mat: [0.95, 0],
  wall: [1, 0],
};

const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const tmp = new Vector3();

// ---------- Материалы ----------
export type Mats = Record<keyof Pal, MeshStandardMaterial>;

/** Цвета снарядов под тему. */
export function paint(mats: Mats, dark: boolean) {
  const p = dark ? DARK : LIGHT;
  for (const k of Object.keys(p) as (keyof Pal)[]) mats[k].color.set(p[k]);
}

export function makeMats(): Mats {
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

export interface Built {
  group: Group;
  dyn: ((b: Body3) => void)[];
}

export function buildProps(id: AnimId, m: Mats = makeMats()): Built {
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
      const z = p.z ?? 0;
      g.add(put(rbox(hw * 2, 2.8, 26, m.prop, 1), p.x, 23.6, z));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(rod(new Vector3(p.x + sx * (hw - 2.2), 0, z + sz * 10.5), new Vector3(p.x + sx * (hw - 2.2), 22.4, z + sz * 10.5), 1, m.prop2));
      if (p.back !== 0) {
        const bx = p.x + p.back * 10.5;
        for (const sz of [-1, 1]) g.add(rod(new Vector3(bx, 22.4, z + sz * 10.5), new Vector3(bx, 52, z + sz * 10.5), 1, m.prop2));
        g.add(put(rbox(2.4, 12, 23, m.prop, 1), bx, 46, z));
      }
      return;
    }
    case 'table': {
      g.add(put(rbox(p.x1 - p.x0, 3, 52, m.prop, 0.8), (p.x0 + p.x1) / 2, p.h - 1.5));
      for (const x of [p.x0 + 4, p.x1 - 4]) for (const z of [-22, 22]) g.add(rod(new Vector3(x, 0, z), new Vector3(x, p.h - 3, z), 1.2, m.prop2));
      return;
    }
    case 'bar': {
      g.add(zRod(p.x, p.y, 34, 0.9, m.iron2));
      // Балка выше макушки в верхней точке подтягивания.
      for (const z of [-28, 28]) g.add(rod(new Vector3(p.x, p.y, z), new Vector3(p.x, p.y + 20, z), 0.9, m.iron));
      g.add(put(rbox(9, 3.5, 74, m.prop, 0.6), p.x, p.y + 21.75));
      return;
    }
    case 'bench': {
      const mid = (p.x0 + p.x1) / 2;
      g.add(put(rbox(p.x1 - p.x0, 4, 13, m.pad, 1.6), mid, p.h - 2));
      g.add(rod(new Vector3(mid, 0, 0), new Vector3(mid, p.h - 4, 0), 1.5, m.iron));
      g.add(put(rbox(22, 1.8, 14, m.pad, 0.6), mid, 0.9));
      if (p.back != null) {
        g.add(rod(new Vector3(p.back, p.h - 4, 0), new Vector3(p.back, p.h + 22, 0), 1.1, m.iron));
        g.add(put(rbox(4, 38, 13, m.pad, 1.6), p.back - 0.8, p.h + 21));
      }
      return;
    }
    case 'pulldown': {
      g.add(put(rbox(3.6, 128, 6, m.iron, 0.6), -27.3, 64));
      g.add(put(rbox(33, 3.4, 6, m.iron, 0.6), -12.5, 126.3));
      g.add(put(rbox(18, 2, 30, m.pad, 0.6), -27, 1));
      g.add(zRod(-4, 122, 1.4, 3, m.iron2));
      g.add(put(rbox(20, 1.8, 16, m.pad, 0.6), -4, 0.9));
      g.add(rod(new Vector3(-3, 0, 0), new Vector3(-3, 22, 0), 1.6, m.iron));
      g.add(put(rbox(23, 3.8, 18, m.pad, 1.4), -3.5, 23.3));
      g.add(rod(new Vector3(-3, 22, 0), new Vector3(14, 40, 0), 1.1, m.iron));
      g.add(zRod(14, 40, 10, 3.8, m.pad));
      const cable = mesh(ROD, m.iron2);
      cable.castShadow = false; // тонкая тень рассыпается на точки
      const bar = mesh(ROD, m.iron);
      g.add(cable, bar);
      dyn.push((b) => {
        const c = handCenter(b, 0).add(handCenter(b, 1)).multiplyScalar(0.5);
        placeRod(cable, new Vector3(-4, 122, 0), c, 0.35);
        placeRod(bar, new Vector3(c.x, c.y, -22), new Vector3(c.x, c.y, 22), 0.9);
      });
      return;
    }
    case 'cableRow': {
      g.add(put(rbox(4, 60, 8, m.iron, 0.6), 43, 30));
      g.add(put(rbox(14, 2, 26, m.pad, 0.6), 43, 1));
      g.add(zRod(40, 17, 1.4, 3, m.iron2));
      g.add(put(rbox(2.8, 24, 18, m.iron, 0.6), 31.4, 14));
      g.add(put(rbox(33, 3.4, 12, m.pad, 1.2), -10.5, 9.9));
      for (const x of [-22.5, 1.5]) g.add(put(rbox(3, 8.6, 10, m.iron, 0.5), x, 4.3));
      const cable = mesh(ROD, m.iron2);
      cable.castShadow = false; // тонкая тень рассыпается на точки
      // Две ручки под ладони сходятся к тросу треугольником.
      const parts = Array.from({ length: 6 }, () => mesh(ROD, m.iron));
      g.add(cable, ...parts);
      dyn.push((b) => {
        const c = [handCenter(b, 0), handCenter(b, 1)];
        const hub = c[0].clone().add(c[1]).multiplyScalar(0.5);
        hub.x += 9;
        placeRod(cable, new Vector3(40, 17, 0), hub, 0.35);
        c.forEach((q, i) => {
          const a = grips[i].axis;
          const top = q.clone().addScaledVector(a, 3.4);
          const low = q.clone().addScaledVector(a, -3.4);
          placeRod(parts[i * 3], low, top, 0.9);
          placeRod(parts[i * 3 + 1], top, hub, 0.45);
          placeRod(parts[i * 3 + 2], low, hub, 0.45);
        });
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
