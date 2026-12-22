// Какие мышцы работают: атлет спереди и сзади. Без 3D — плоский силуэт.
import { useState, type ReactNode } from 'react';
import type { Load } from '../logic/muscles';
import type { MuscleId } from '../logic/technique';
import { Athlete3D, has3D } from './Athlete';

type Part = { m?: MuscleId; el: (cls: string, key: string) => ReactNode };

const E = (cx: number, cy: number, rx: number, ry: number, rot = 0) => (cls: string, key: string) => (
  <ellipse key={key} className={cls} cx={cx} cy={cy} rx={rx} ry={ry} transform={rot ? `rotate(${rot} ${cx} ${cy})` : undefined} />
);
const D = (d: string) => (cls: string, key: string) => <path key={key} className={cls} d={d} />;
/** Зеркальная пара относительно оси x = 30. */
const pair = (m: MuscleId | undefined, mk: (x: number, s: 1 | -1) => (cls: string, key: string) => ReactNode): Part[] => [
  { m, el: mk(30, -1) },
  { m, el: mk(30, 1) },
];

const COMMON: Part[] = [
  { el: E(30, 10, 6.4, 7.8) },
  { el: D('M27 16h6v6h-6z') },
  ...pair(undefined, (c, s) => E(c + s * 18, 67, 2.8, 3.4)),
  ...pair(undefined, (c, s) => E(c + s * 5.2, 97.5, 3.2, 3)),
  ...pair(undefined, (c, s) => E(c + s * 5.4, 124, 3.8, 2.1)),
  ...pair('forearms', (c, s) => E(c + s * 16.3, 55.5, 3.1, 8, s * -8)),
];

const FRONT: Part[] = [
  ...COMMON,
  { m: 'traps', el: D('M24.5 21.5Q30 19.5 35.5 21.5L39 25H21Z') },
  ...pair('frontDelt', (c, s) => E(c + s * 11.5, 28.5, 4.6, 5.4, s * -15)),
  ...pair('sideDelt', (c, s) => E(c + s * 15, 30.5, 2.2, 4.6, s * -12)),
  ...pair('chest', (c, s) => D(`M${c} 25.5L${c + s * 8.6} 26Q${c + s * 11.6} 30 ${c + s * 9.8} 36Q${c + s * 4.6} 39.5 ${c} 37.5Z`)),
  ...pair('biceps', (c, s) => E(c + s * 14.2, 41, 3.4, 7, s * -6)),
  { m: 'abs', el: D('M25.6 39h8.8a1.6 1.6 0 0 1 1.6 1.6V58q-6 3.4-12 0V40.6a1.6 1.6 0 0 1 1.6-1.6z') },
  ...pair('obliques', (c, s) => D(`M${c + s * 6.6} 39.5Q${c + s * 10} 49 ${c + s * 8.4} 60L${c + s * 6.6} 59Z`)),
  { el: D('M22.8 61.5L37.2 61.5L35.6 69.5L30 71.5L24.4 69.5Z') },
  ...pair('quads', (c, s) => E(c + s * 5.4, 81.5, 5, 13, s * 3)),
  ...pair('calves', (c, s) => E(c + s * 5.4, 110.5, 3.2, 10)),
];

const BACK: Part[] = [
  ...COMMON,
  { m: 'traps', el: D('M30 18.5L39 25L30 41L21 25Z') },
  ...pair('rearDelt', (c, s) => E(c + s * 11.5, 28.5, 4.6, 5.4, s * -15)),
  ...pair('sideDelt', (c, s) => E(c + s * 15, 30.5, 2.2, 4.6, s * -12)),
  ...pair('lats', (c, s) => D(`M${c + s * 7.6} 30Q${c + s * 11.5} 41 ${c + s * 6} 53L${c + s * 1.4} 50L${c + s * 1.4} 41Z`)),
  ...pair('triceps', (c, s) => E(c + s * 14.2, 41, 3.4, 7, s * -6)),
  { m: 'lowerBack', el: D('M25.8 51h8.4v8.6q-4.2 2-8.4 0z') },
  ...pair('glutes', (c, s) => E(c + s * 4.6, 66, 4.8, 5.8)),
  ...pair('hamstrings', (c, s) => E(c + s * 5.4, 84.5, 4.8, 11.5, s * 3)),
  ...pair('calves', (c, s) => E(c + s * 5.4, 108.5, 3.7, 9)),
];

function Body({ parts, main, also, x }: { parts: Part[]; main: Set<MuscleId>; also: Set<MuscleId>; x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {parts.map((p, i) => {
        const cls = !p.m ? 'mm-base' : main.has(p.m) ? 'mm-main' : also.has(p.m) ? 'mm-also' : 'mm-off';
        return p.el(cls, String(i));
      })}
    </g>
  );
}

/** Схема мышц спереди и сзади. Чем больше работы, тем ярче. */
export function MuscleMap({ load }: { load: Load }) {
  const [flat, setFlat] = useState(() => !has3D());
  if (flat) return <FlatMap load={load} />;
  return (
    <div className="muscle-views">
      {([['спереди', 0], ['сзади', Math.PI]] as const).map(([side, yaw]) => (
        <figure key={side}>
          <Athlete3D id="stand" hot={load} yaw={yaw} still label={`Какие мышцы работают, вид ${side}`} onFail={() => setFlat(true)} />
          <figcaption className="small">{side}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function FlatMap({ load }: { load: Load }) {
  const at = (ok: (v: number) => boolean) => new Set((Object.keys(load) as MuscleId[]).filter((m) => ok(load[m] ?? 0)));
  const m = at((v) => v > 0.75);
  const a = at((v) => v > 0 && v <= 0.75);
  return (
    <svg className="muscle-map" style={{ margin: "0 auto" }} viewBox="0 0 128 134" role="img" aria-label="Какие мышцы работают">
      <Body parts={FRONT} main={m} also={a} x={2} />
      <Body parts={BACK} main={m} also={a} x={66} />
      <text x={32} y={133} textAnchor="middle">спереди</text>
      <text x={96} y={133} textAnchor="middle">сзади</text>
    </svg>
  );
}
