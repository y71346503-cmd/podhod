// Готовая модель атлета: читает src/three/athlete.bin (собирает scripts/athlete/build.mjs).
// В файле левая половина тела; правая — зеркало. Здесь нет three.js: только числа.
import type { P3 } from './body';
import { ARM, armBone, fingerBone, LEG, legBone, mirrorBone, PELVIS, STEPS } from './bones';

export interface Anatomy {
  pos: Float32Array<ArrayBuffer>;
  nrm: Int8Array<ArrayBuffer>;
  /** Номер цвета, группа подсветки + 1, мясистость (0 — сухожилие), открытость свету */
  paint: Uint8Array<ArrayBuffer>;
  /** Поперёк волокон × 400, расстояние до края мышцы 0…255 */
  line: Int16Array<ArrayBuffer>;
  bones: Uint8Array<ArrayBuffer>;
  weights: Uint8Array<ArrayBuffer>;
  idx: Uint32Array<ArrayBuffer>;
  /** Суставы пальцев левой кисти */
  fingers: P3[][];
}

interface Head {
  v: number;
  n: number;
  t: number;
  box: { lo: P3; hi: P3 };
  fingers: P3[][];
}

const JOINTS = 15;

/** Кости и веса точки. j — доли суставов: спина, голова, плечо, локоть, поворот, запястье, бедро, колено, щиколотка, носок, лопатка, палец, три фаланги. */
function weigh(j: ArrayLike<number>, o: number, add: (bone: number, w: number) => void) {
  const v = (k: number) => j[o + k] / 255;
  const chain = (c: number, bone: (k: number) => number, w: number) => {
    const k = Math.floor(c);
    const f = c - k;
    if (f < 1 - 1e-4) add(bone(k), w * (1 - f));
    if (f > 1e-4) add(bone(k + 1), w * f);
  };
  const arm = v(10) * STEPS.girdle + v(2) * STEPS.shoulder + v(3) * STEPS.elbow + v(4) * STEPS.twist + v(5) * STEPS.wrist;
  const fing = v(12) + v(13) + v(14);
  const leg = v(6) * STEPS.hip + v(7) * STEPS.knee + v(8) * STEPS.ankle + v(9) * STEPS.toe;
  const torso = (w: number) => {
    if (w < 1e-4) return;
    if (v(1) > v(0)) chain(v(1) * STEPS.head, (k) => (k === 0 ? 0 : PELVIS + k), w);
    else chain(v(0) * STEPS.spine, (k) => k, w);
  };
  if (arm >= leg) {
    if (arm >= 1) {
      if (arm > ARM.hand - 0.02 && fing > 0) chain(fing, (k) => (k === 0 ? armBone(0, ARM.hand) : fingerBone(0, j[o + 11], Math.min(k, 3) - 1)), 1);
      else chain(Math.min(arm, ARM.hand), (k) => armBone(0, k), 1);
    } else {
      add(armBone(0, 1), arm);
      torso(1 - arm);
    }
  } else if (leg >= 1) chain(Math.min(leg, LEG.count), (k) => legBone(0, k), 1);
  else {
    add(legBone(0, 1), leg);
    torso(1 - leg);
  }
}

export function readAthlete(buf: ArrayBuffer): Anatomy {
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as Head;
  if (head.v !== 2) throw new Error('другая версия модели');
  const { n, t, box } = head;
  let at = 4 + Math.ceil(hl / 4) * 4;
  const take = <T>(make: (b: ArrayBuffer, at: number, len: number) => T, len: number, bytes: number): T => {
    const r = make(buf, at, len);
    at += Math.ceil((len * bytes) / 4) * 4;
    return r;
  };
  const pos = take((b, o, l) => new Uint16Array(b, o, l), n * 3, 2);
  const nrm = take((b, o, l) => new Int8Array(b, o, l), n * 3, 1);
  const paint = take((b, o, l) => new Uint8Array(b, o, l), n * 4, 1);
  const fibre = take((b, o, l) => new Int16Array(b, o, l), n, 2);
  const rim = take((b, o, l) => new Uint8Array(b, o, l), n, 1);
  const joint = take((b, o, l) => new Uint8Array(b, o, l), n * JOINTS, 1);
  const idx = n < 65536 ? take((b, o, l) => new Uint16Array(b, o, l), t * 3, 2) : take((b, o, l) => new Uint32Array(b, o, l), t * 3, 4);

  // Точки на середине тела общие для обеих половин.
  const twin = new Uint32Array(n);
  let m = n;
  for (let i = 0; i < n; i++) twin[i] = pos[i * 3] === 0 ? i : m++;
  const A: Anatomy = {
    pos: new Float32Array(m * 3),
    nrm: new Int8Array(m * 4),
    paint: new Uint8Array(m * 4),
    line: new Int16Array(m * 2),
    bones: new Uint8Array(m * 4),
    weights: new Uint8Array(m * 4),
    idx: new Uint32Array(t * 6),
    fingers: head.fingers,
  };
  const size = [0, 1, 2].map((c) => (box.hi[c] - box.lo[c]) / 65535);
  const ws: [number, number][] = [];
  const add = (b: number, w: number) => {
    const s = ws.find((x) => x[0] === b);
    if (s) s[1] += w;
    else ws.push([b, w]);
  };
  for (let i = 0; i < n; i++) {
    ws.length = 0;
    weigh(joint, i * JOINTS, add);
    ws.sort((a, b) => b[1] - a[1]);
    ws.length = Math.min(4, ws.length);
    const sum = ws.reduce((s, x) => s + x[1], 0);
    // Веса — целые, в сумме ровно 255: иначе точка уедет.
    const q = ws.map((x) => Math.round((x[1] / sum) * 255));
    q[0] += 255 - q.reduce((s, x) => s + x, 0);
    for (const side of twin[i] === i ? [0] : [0, 1]) {
      const o = side ? twin[i] : i;
      const s = side ? -1 : 1;
      for (let c = 0; c < 3; c++) {
        A.pos[o * 3 + c] = (box.lo[c] + pos[i * 3 + c] * size[c]) * (c ? 1 : s);
        A.nrm[o * 4 + c] = nrm[i * 3 + c] * (c ? 1 : s);
      }
      for (let c = 0; c < 4; c++) A.paint[o * 4 + c] = paint[i * 4 + c];
      A.line[o * 2] = fibre[i];
      A.line[o * 2 + 1] = rim[i];
      ws.forEach((x, k) => {
        A.bones[o * 4 + k] = side ? mirrorBone(x[0]) : x[0];
        A.weights[o * 4 + k] = q[k];
      });
    }
  }
  for (let k = 0; k < t; k++) {
    const [a, b, c] = [idx[k * 3], idx[k * 3 + 1], idx[k * 3 + 2]];
    A.idx.set([a, b, c, twin[a], twin[c], twin[b]], k * 6);
  }
  return A;
}
