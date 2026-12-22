// Проверка тела на настоящей сетке: во всех упражнениях ничего не рвётся, не дёргается и не проходит сквозь пол и снаряды.
import { readFileSync } from 'node:fs';
import { Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ANIMS, type AnimId } from '../../src/logic/poses';
import { TECH } from '../../src/logic/technique';
import { readAthlete } from '../../src/three/athlete';
import { bodyAt } from '../../src/three/body';
import { ARM, armBone, BONES, HEAD, LEG, legBone, PELVIS } from '../../src/three/bones';
import { Figure } from '../../src/three/figure';
import { GROUPS } from '../../src/three/parts';
import { buildProps } from '../../src/three/props';

const file = readFileSync('src/three/athlete.bin');
const A = readAthlete(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
const n = A.pos.length / 3;
const fig = new Figure(A, new MeshBasicMaterial());
const IDS = Object.keys(ANIMS) as AnimId[];

/** Где окажется каждая точка тела в этой фазе. */
function skinned(id: AnimId, phase: number, out: Float32Array): Float32Array {
  fig.pose(bodyAt(id, phase), id);
  const M = fig.skin.out;
  for (let i = 0; i < n; i++) {
    const a = A.pos[i * 3];
    const b = A.pos[i * 3 + 1];
    const c = A.pos[i * 3 + 2];
    let x = 0;
    let y = 0;
    let z = 0;
    for (let k = 0; k < 4; k++) {
      const w = A.weights[i * 4 + k] / 255;
      if (!w) continue;
      const o = A.bones[i * 4 + k] * 16;
      x += w * (M[o] * a + M[o + 4] * b + M[o + 8] * c + M[o + 12]);
      y += w * (M[o + 1] * a + M[o + 5] * b + M[o + 9] * c + M[o + 13]);
      z += w * (M[o + 2] * a + M[o + 6] * b + M[o + 10] * c + M[o + 14]);
    }
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }
  return out;
}

type Zone = 'кисть' | 'стопа' | 'тело';
const zone: Zone[] = Array.from({ length: n }, (_, i) => {
  const b = A.bones[i * 4];
  for (const s of [0, 1] as const) {
    if (b >= armBone(s, ARM.hand) && b <= armBone(s, ARM.count)) return 'кисть';
    if (b >= legBone(s, LEG.foot - 1) && b <= legBone(s, LEG.count)) return 'стопа';
  }
  return 'тело';
});

const len = (P: Float32Array, a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);

describe('модель тела', () => {
  it('небольшая и целая', () => {
    expect(file.length).toBeLessThan(1.6e6);
    expect(n).toBeLessThan(75_000);
    expect(Math.max(...[0, PELVIS, HEAD])).toBeLessThan(BONES);
    for (let i = 0; i < A.bones.length; i++) if (A.bones[i] >= BONES) throw new Error(`кость ${A.bones[i]}`);
    for (let i = 0; i < n; i++) {
      const s = A.weights[i * 4] + A.weights[i * 4 + 1] + A.weights[i * 4 + 2] + A.weights[i * 4 + 3];
      if (s !== 255) throw new Error(`точка ${i}: сумма весов ${s}`);
    }
    for (let i = 0; i < A.idx.length; i++) if (A.idx[i] >= n) throw new Error('номер точки вне сетки');
  });
});

describe('движения', () => {
  it.each(IDS)('%s: без разрывов и рывков, ничего не проходит сквозь пол и снаряды', (id) => {
    const steps = 48;
    let P = new Float32Array(n * 3);
    let Q = new Float32Array(n * 3);
    let edge = 0;
    let jump = 0;
    let low = Infinity;
    const clash = new Map<string, number>();
    const props = buildProps(id);
    const inv = new Matrix4();
    const v = new Vector3();
    for (let q = 0; q <= steps; q++) {
      skinned(id, q / steps, P);
      // Рывок: за 1/48 повтора точка не должна улетать далеко.
      if (q) for (let i = 0; i < n; i += 7) jump = Math.max(jump, Math.hypot(P[i * 3] - Q[i * 3], P[i * 3 + 1] - Q[i * 3 + 1], P[i * 3 + 2] - Q[i * 3 + 2]));
      if (q % 4 === 0) {
        // Разрыв: рёбра сетки вытягиваются в длинные иглы.
        for (let t = 0; t < A.idx.length; t += 3) edge = Math.max(edge, len(P, A.idx[t], A.idx[t + 1]), len(P, A.idx[t + 1], A.idx[t + 2]));
        for (let i = 0; i < n; i++) low = Math.min(low, P[i * 3 + 1]);
        const b = bodyAt(id, q / steps);
        props.dyn.forEach((f) => f(b));
        props.group.updateMatrixWorld(true);
        props.group.traverse((o) => {
          if (!(o instanceof Mesh)) return;
          const g = o.geometry;
          g.computeBoundingBox();
          const { min, max } = g.boundingBox!;
          const round = g.type === 'CylinderGeometry';
          const s = new Vector3().setFromMatrixScale(o.matrixWorld);
          inv.copy(o.matrixWorld).invert();
          for (let i = 0; i < n; i++) {
            v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(inv);
            if (v.y <= min.y || v.y >= max.y || v.x <= min.x || v.x >= max.x || v.z <= min.z || v.z >= max.z) continue;
            const side = round ? (max.x - Math.hypot(v.x, v.z)) * s.x : Math.min((v.x - min.x) * s.x, (max.x - v.x) * s.x, (v.z - min.z) * s.z, (max.z - v.z) * s.z);
            const d = Math.min(side, (v.y - min.y) * s.y, (max.y - v.y) * s.y);
            if (d > (clash.get(zone[i]) ?? 0)) clash.set(zone[i], d);
          }
        });
      }
      [P, Q] = [Q, P];
    }
    expect(edge, 'разрыв').toBeLessThan(6);
    expect(jump, 'рывок').toBeLessThan(id === 'wArmCircles' ? 8 : 6);
    expect(low, 'сквозь пол').toBeGreaterThan(-0.1);
    // Мягкое сиденье и ладонь на рукоятке чуть продавливаются — это нормально.
    for (const [z, d] of clash) expect(d, `${z} сквозь снаряд`).toBeLessThan(1.3);
  });

  it('у каждого упражнения есть что подсветить', () => {
    const groups = new Set<number>();
    for (let i = 0; i < n; i++) if (A.paint[i * 4 + 1]) groups.add(A.paint[i * 4 + 1] - 1);
    for (const [id, t] of Object.entries(TECH)) {
      for (const m of [...t.main, ...t.also]) {
        const g = GROUPS.indexOf(m);
        expect(g, `${id}: ${m}`).toBeGreaterThanOrEqual(0);
        expect(groups.has(g), `${id}: мышцы ${m} нет на теле`).toBe(true);
      }
    }
  });
});
