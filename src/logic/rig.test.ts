import { describe, expect, it } from 'vitest';
import { BONE, dist, ik, lerpPose, samplePose, solve, straightBody, type Pose } from './rig';

const stand: Pose = { hip: [0, 49], spine: 90, hand: [[2, 46], [1, 46]], foot: [[3, 3.5], [1, 3.5]] };
const squat: Pose = { hip: [-14, 26], spine: 55, hand: [[28, 50], [27, 50]], foot: [[3, 3.5], [1, 3.5]] };

describe('скелет атлета', () => {
  it('кость не меняет длину, даже если цель далеко', () => {
    const r = ik([0, 0], [100, 0], 16, 15, -1);
    expect(dist([0, 0], r.mid)).toBeCloseTo(16, 5);
    expect(dist(r.mid, r.end)).toBeCloseTo(15, 5);
  });
  it('сторона сгиба меняет положение локтя', () => {
    const a = ik([0, 0], [0, -20], 16, 15, 1);
    const b = ik([0, 0], [0, -20], 16, 15, -1);
    expect(a.mid[0]).toBeGreaterThan(0);
    expect(b.mid[0]).toBeLessThan(0);
  });
  it('в любой момент присяда длины рук и ног постоянны', () => {
    for (const ph of [0, 0.13, 0.37, 0.5, 0.81]) {
      const s = solve(samplePose([stand, squat], ph));
      for (const i of [0, 1]) {
        expect(dist(s.shoulder[i], s.elbow[i])).toBeCloseTo(BONE.upper, 4);
        expect(dist(s.elbow[i], s.wrist[i])).toBeCloseTo(BONE.fore, 4);
        expect(dist(s.hipJoint[i], s.knee[i])).toBeCloseTo(BONE.thigh, 4);
        expect(dist(s.knee[i], s.ankle[i])).toBeCloseTo(BONE.shin, 4);
      }
    }
  });
  it('ping-pong возвращается в начало, середина — второй кадр', () => {
    expect(samplePose([stand, squat], 0).hip).toEqual(stand.hip);
    expect(samplePose([stand, squat], 0.5).hip[1]).toBeCloseTo(26, 5);
    expect(samplePose([stand, squat], 0.999).hip[1]).toBeCloseTo(49, 1);
  });
  it('угол идёт по короткому пути', () => {
    const a = { ...stand, spine: 170 };
    const b = { ...stand, spine: -170 };
    expect(lerpPose(a, b, 0.5).spine).toBeCloseTo(180, 5);
  });
  it('прямое тело: плечо на нужном месте', () => {
    const { hip, spine } = straightBody([-58, 4], [8, 34]);
    const s = solve({ ...stand, hip, spine });
    expect(s.shoulder[0][0]).toBeCloseTo(8, 4);
    expect(s.shoulder[0][1]).toBeCloseTo(34, 4);
  });
});

describe('темп', () => {
  const a: Pose = { hip: [0, 0], spine: 90, hand: [[0, 0], [0, 0]], foot: [[0, 0], [0, 0]] };
  const b: Pose = { ...a, hip: [0, 10] };
  it('медленно вниз, быстро вверх', () => {
    // 80 % цикла — первый отрезок
    expect(samplePose([a, b], 0.4, 'pingpong', [0.8, 0.2]).hip[1]).toBeCloseTo(5, 5);
    expect(samplePose([a, b], 0.9, 'pingpong', [0.8, 0.2]).hip[1]).toBeCloseTo(5, 5);
  });
});

import { ALL_ANIMS, ANIMS, SAMPLES } from './poses';

describe('все анимации', () => {
  it('ничего не проваливается под пол, ноги не растягиваются', () => {
    for (const id of ALL_ANIMS) {
      const a = ANIMS[id];
      for (let k = 0; k < SAMPLES; k++) {
        const s = solve(samplePose(a.frames, k / SAMPLES, a.mode, a.timing), a.view === 'front');
        const pts = [s.head, s.neck, s.hip, ...s.knee, ...s.ankle, ...s.elbow, ...s.wrist];
        for (const p of pts) expect(p[1], `${id} @${k}`).toBeGreaterThan(0.5);
        for (const t of s.toe) expect(t[1], `${id} носок @${k}`).toBeGreaterThan(-1);
        for (const i of [0, 1]) expect(dist(s.knee[i], s.ankle[i]), id).toBeCloseTo(BONE.shin, 3);
      }
    }
  });
});
