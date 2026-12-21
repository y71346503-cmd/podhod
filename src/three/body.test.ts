import { describe, expect, it } from 'vitest';
import { ALL_ANIMS, SAMPLES } from '../logic/poses';
import { BONE } from '../logic/rig';
import { bodyAt, dist3 } from './body';

describe('скелет в объёме', () => {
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
