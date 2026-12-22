// Счётчик камеры на записях: распознаватель смотрел на 3D-атлета приложения, здесь только точки тела.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SchemeId } from '../../src/logic/exercises';
import { cameraKnows, cameraPlace, cameraPose, HINTS, PlankTimer, RepCounter } from '../../src/logic/pose/counter';
import type { Point, Seen } from '../../src/logic/pose/points';
import { TECH } from '../../src/logic/technique';

interface Clip {
  id: string;
  cycles: number;
  frames: (number[] | 0)[];
}
const file = JSON.parse(readFileSync(new URL('./poses.json', import.meta.url), 'utf8')) as { step: number; points: number[]; clips: Record<string, Clip> };

function seen(f: number[] | 0): Seen | null {
  if (!f) return null;
  const none: Point = { x: 0, y: 0, z: 0, v: 0 };
  const points = Array.from({ length: 33 }, () => none);
  const world = Array.from({ length: 33 }, () => none);
  file.points.forEach((k, i) => {
    const [x, y, v, wx, wy, wz] = f.slice(i * 6, i * 6 + 6);
    points[k] = { x: x / 1000, y: y / 1000, z: 0, v: v / 9 };
    world[k] = { x: wx / 100, y: wy / 100, z: wz / 100, v: v / 9 };
  });
  return { points, world };
}

/** Прогнать запись: секунда в исходном положении, само движение, секунда покоя. every — как часто успевает телефон. */
function play(name: string, as?: SchemeId, every = () => file.step) {
  const clip = file.clips[name];
  const id = as ?? (clip.id as SchemeId);
  const c = id === 'plank' ? new PlankTimer() : new RepCounter(id);
  const first = clip.frames.find((f) => f)!;
  const line = [...Array<number[] | 0>(16).fill(first), ...clip.frames, ...Array<number[] | 0>(12).fill(first)];
  const hints: string[] = [];
  let endedAt = 0;
  for (let t = 0; t < line.length * file.step; t += every()) {
    const k = c.push(seen(line[Math.floor(t / file.step)]), t);
    if (k.hint) hints.push(k.hint);
    if (k.stage === 'lost') endedAt ||= t;
  }
  return { n: c instanceof PlankTimer ? c.ms / 1000 : c.count, hints, endedAt, want: clip.cycles };
}

describe('счёт повторов по записям', () => {
  const good = ['squat_0_60', 'squat_80_60', 'squat_157_60', 'lungeBack_80_60', 'splitSquat_0_60', 'pushFull_0_30', 'pushFull_50_30', 'pushKnee_100_30', 'pikeHigh_50_30', 'pressStand_80_60', 'rowTwo_0_60'];
  it.each(good)('%s: столько, сколько сделано', (name) => {
    const r = play(name);
    expect(r.n).toBe(r.want);
  });
  it.each(good.filter((n) => !/100|pikeHigh/.test(n)))('%s: хорошую технику не поправляем', (name) => {
    expect(play(name).hints).toEqual([]);
  });
  it.each(good)('%s: редкие кадры не прибавляют повторов', (name) => {
    let x = 7919;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 6; i++) {
      const r = play(name, undefined, () => 125 + (rnd() < 0.09 ? 520 : rnd() * 30));
      expect(r.n).toBeLessThanOrEqual(r.want);
      expect(r.n).toBeGreaterThanOrEqual(r.want - 1);
    }
  });
  it('мелкий присед не засчитан, и есть подсказка', () => {
    const r = play('squatHalf_80_60', 'squat');
    expect(r.n).toBe(0);
    expect(r.hints).toContain(HINTS.low.squat);
  });
  it('мелкое отжимание не засчитано, и есть подсказка', () => {
    const r = play('pushHalf_0_30', 'pushFull');
    expect(r.n).toBe(0);
    expect(r.hints).toContain(HINTS.low.push);
  });
  it('ходьба, стойка и планка — не повторы', () => {
    for (const as of ['squat', 'lungeBack', 'pushFull', 'pressStand'] as SchemeId[])
      for (const name of ['wMarch_80_60', 'stand_157_60', 'plank_0_30']) expect([as, name, play(name, as).n]).toEqual([as, name, 0]);
  });
});

describe('планка по записям', () => {
  it('время идёт, пока держишь, подсказок нет', () => {
    const r = play('plank_0_30');
    expect(r.n).toBeGreaterThan(6.5);
    expect(r.hints).toEqual([]);
    expect(r.endedAt).toBe(0);
  });
  it('провисший и задранный таз — подсказка, время не прерывается', () => {
    expect(play('plankSag_0_30', 'plank')).toMatchObject({ hints: [HINTS.sag], endedAt: 0 });
    expect(play('plankHigh_0_30', 'plank')).toMatchObject({ hints: [HINTS.high], endedAt: 0 });
  });
  it('лёг на пол — планка закончилась', () => {
    expect(play('plankDrop_0_30', 'plank').endedAt).toBeGreaterThan(0);
  });
});

it('у каждого упражнения камеры есть место телефона и исходное положение', () => {
  const known = (Object.keys(TECH) as SchemeId[]).filter(cameraKnows);
  expect(known.length).toBeGreaterThan(10);
  for (const id of known) {
    expect(cameraPlace(id)).toMatch(/^Телефон/);
    expect(cameraPose(id).length).toBeGreaterThan(5);
  }
});
