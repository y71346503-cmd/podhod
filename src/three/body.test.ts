import { describe, expect, it } from 'vitest';
import { ALL_ANIMS, SAMPLES } from '../logic/poses';
import { BALL, BONE } from '../logic/rig';
import { bodyAt, cfgOf, cross3, dist3, norm3, sub3, type P3 } from './body';

describe('скелет в объёме', () => {
  it('колени сгибаются вперёд относительно ноги, голова не уходит в пол', () => {
    const low: string[] = [];
    for (const id of ALL_ANIMS) {
      for (let k = 0; k < SAMPLES; k++) {
        const b = bodyAt(id, k / SAMPLES);
        if (b.head[1] < BONE.head) low.push(`${id} @${k}: ${b.head[1].toFixed(1)}`);
        for (const i of [0, 1] as const) {
          const leg = sub3(b.an[i], b.hj[i]);
          const bend = cross3(leg, sub3(b.kn[i], b.hj[i]));
          const ahead = -(bend[0] * b.lat[0] + bend[1] * b.lat[1] + bend[2] * b.lat[2]) / Math.hypot(...leg);
          expect(ahead, `${id} колено @${k}`).toBeGreaterThan(-0.05);
        }
      }
    }
    expect(low).toEqual([]);
  });
  it('стопы смотрят вперёд, голеностоп гнётся в пределах человека, пальцы не уходят в опору', () => {
    const bad: string[] = [];
    for (const id of ALL_ANIMS) {
      const tip = cfgOf(id).tip;
      for (let k = 0; k < SAMPLES; k++) {
        const b = bodyAt(id, k / SAMPLES);
        for (const i of [0, 1] as const) {
          const shin = norm3(sub3(b.an[i], b.kn[i]));
          const ahead = norm3(cross3(shin, b.lat));
          const fd = b.fd[i];
          const dot = (p: P3, q: P3) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
          if (dot(fd, ahead) < -0.1) bad.push(`${id} @${k}: стопа назад`);
          // Угол стопы к голени: 90 — стоя, меньше — носок на себя. Дальше 55 живая нога не согнётся.
          const ankle = (Math.acos(Math.max(-1, Math.min(1, -dot(shin, fd)))) * 180) / Math.PI;
          if (ankle < 55) bad.push(`${id} @${k}: голеностоп ${ankle.toFixed(0)}`);
          const pitch = Math.asin(Math.max(-1, Math.min(1, -fd[1])));
          const ball = b.an[i][1] - BALL.at * Math.sin(pitch) - BALL.down * Math.cos(pitch) - BALL.up - (tip ?? 0);
          if (tip !== undefined && ball < -0.3) bad.push(`${id} @${k}: пальцы ниже опоры на ${(-ball).toFixed(1)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
  it('кости не растягиваются, суставы над полом', () => {
    for (const id of ALL_ANIMS) {
      for (let k = 0; k < SAMPLES; k++) {
        const b = bodyAt(id, k / SAMPLES);
        for (const i of [0, 1] as const) {
          expect(dist3(b.sh[i], b.el[i]), `${id} плечо`).toBeCloseTo(BONE.upper, 2);
          expect(dist3(b.el[i], b.wr[i]), `${id} предплечье`).toBeCloseTo(BONE.fore, 2);
          expect(dist3(b.hj[i], b.kn[i]), `${id} бедро`).toBeCloseTo(BONE.thigh, 2);
          expect(dist3(b.kn[i], b.an[i]), `${id} голень`).toBeCloseTo(BONE.shin, 2);
          for (const p of [b.el[i], b.wr[i], b.kn[i], b.an[i]]) expect(p[1], `${id} @${k}`).toBeGreaterThan(0.3);
        }
      }
    }
  });
});
