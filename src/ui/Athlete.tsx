// Анимированный атлет. Основной вид — объёмный (three.js, src/three/stage.ts). Если 3D на устройстве
// недоступно, рисуем плоскую SVG-фигуру по тому же скелету.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ANIMS, SAMPLES, type Anim, type AnimId, type Prop } from '../logic/poses';
import type { Load } from '../logic/muscles';
import { samplePose, solve, type Skeleton, type V } from '../logic/rig';

const ASPECT = 1.5;

// В SVG ось y смотрит вниз — переворачиваем.
const P = (v: V) => `${v[0].toFixed(2)} ${(-v[1]).toFixed(2)}`;
const lerpV = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const unit = (a: V, b: V): V => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};

/** Сужающаяся капсула: сегмент руки или ноги. */
function capsule(a: V, b: V, ra: number, rb: number): string {
  const [ux, uy] = unit(a, b);
  const nx = -uy;
  const ny = ux;
  const a1: V = [a[0] + nx * ra, a[1] + ny * ra];
  const a2: V = [a[0] - nx * ra, a[1] - ny * ra];
  const b1: V = [b[0] + nx * rb, b[1] + ny * rb];
  const b2: V = [b[0] - nx * rb, b[1] - ny * rb];
  return `M${P(a1)}L${P(b1)}A${rb} ${rb} 0 0 1 ${P(b2)}L${P(a2)}A${ra} ${ra} 0 0 1 ${P(a1)}Z`;
}

/** Гладкий замкнутый контур через точки (Catmull-Rom). */
function smooth(pts: V[]): string {
  const n = pts.length;
  let d = `M${P(pts[0])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1: V = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: V = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${P(c1)} ${P(c2)} ${P(p2)}`;
  }
  return `${d}Z`;
}

type Profile = [number, number][]; // [t вдоль позвоночника, отступ]

// Профиль корпуса сбоку: спереди (грудь, живот) и сзади (лопатки, ягодицы).
const SIDE_FRONT: Profile = [[-0.12, 3.4], [0.05, 5], [0.3, 5], [0.55, 5.1], [0.75, 6.5], [0.9, 5.2], [1, 2.8]];
const SIDE_BACK: Profile = [[1, 2.8], [0.88, 5.4], [0.7, 5.7], [0.45, 4.4], [0.2, 4.9], [0.02, 6.3], [-0.12, 4.1]];
const SHORTS_FRONT: Profile = [[-0.12, 3.4], [0.05, 5.1], [0.24, 5.1]];
const SHORTS_BACK: Profile = [[0.24, 4.8], [0.02, 6.4], [-0.12, 4.1]];
// Спереди: плечи шире таза.
const FRONT_W: Profile = [[-0.12, 6.8], [0.05, 8.2], [0.3, 7], [0.6, 8.3], [0.8, 10.4], [0.92, 10], [1, 3.2]];
const FRONT_SHORTS: Profile = [[-0.12, 6.9], [0.05, 8.3], [0.24, 7.3]];

function torsoPath(sk: Skeleton, front: boolean, shorts: boolean): string {
  const s = unit(sk.hip, sk.neck);
  const len = Math.hypot(sk.neck[0] - sk.hip[0], sk.neck[1] - sk.hip[1]);
  const at = (t: number, side: V, off: number): V => [
    sk.hip[0] + s[0] * t * len + side[0] * off,
    sk.hip[1] + s[1] * t * len + side[1] * off,
  ];
  if (front) {
    const l: V = [-s[1], s[0]];
    const r: V = [s[1], -s[0]];
    const w = shorts ? FRONT_SHORTS : FRONT_W;
    return smooth([...w.map(([t, o]) => at(t, r, o)), ...[...w].reverse().map(([t, o]) => at(t, l, o))]);
  }
  const f = sk.faceDir;
  const b: V = [-f[0], -f[1]];
  const fr = shorts ? SHORTS_FRONT : SIDE_FRONT;
  const bk = shorts ? SHORTS_BACK : SIDE_BACK;
  return smooth([...fr.map(([t, o]) => at(t, f, o)), ...bk.map(([t, o]) => at(t, b, o))]);
}

function hairPath(sk: Skeleton, front: boolean): string {
  const c = sk.head;
  const top = unit(sk.neck, sk.head);
  const ta = Math.atan2(top[1], top[0]);
  let a1: number;
  let a2: number;
  if (front) {
    a1 = ta - 1.25;
    a2 = ta + 1.25;
  } else {
    const f = sk.faceDir;
    const cross = top[0] * f[1] - top[1] * f[0];
    const sg = cross >= 0 ? 1 : -1; // поворот top → лицо
    a1 = ta + sg * 0.62;
    a2 = ta - sg * 2.05;
  }
  const r = 7.35;
  const pts: V[] = [];
  for (let k = 0; k <= 14; k++) {
    const a = a1 + ((a2 - a1) * k) / 14;
    pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return `M${pts.map(P).join('L')}Z`;
}

function Leg({ sk, i, far, front }: { sk: Skeleton; i: 0 | 1; far: boolean; front: boolean }) {
  const s = far ? '2' : '';
  const hj = sk.hipJoint[i];
  const toe = front ? lerpV(sk.ankle[i], sk.toe[i], 0.45) : sk.toe[i];
  return (
    <g>
      <path className={`a-skin${s}`} d={capsule(hj, sk.knee[i], 5.4, 4)} />
      <path className={`a-skin${s}`} d={capsule(sk.knee[i], sk.ankle[i], 4, 2.6)} />
      <path className={`a-shoe${s}`} d={capsule(sk.ankle[i], toe, 3, 2.4)} />
      <path className={`a-sole${s}`} d={capsule(lerpV(sk.ankle[i], toe, 0.15), toe, 1.2, 1.1)} transform={soleShift(sk.ankle[i], toe)} />
      <path className={`a-shorts${s}`} d={capsule(hj, lerpV(hj, sk.knee[i], 0.42), 6.1, 5.3)} />
    </g>
  );
}

/** Подошва чуть ниже шнуровки — сдвиг к полу относительно стопы. */
function soleShift(a: V, b: V): string {
  const [ux, uy] = unit(a, b);
  // нормаль, смотрящая «вниз» относительно стопы
  let nx = uy;
  let ny = -ux;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  return `translate(${(nx * 1.7).toFixed(2)} ${(-ny * 1.7).toFixed(2)})`;
}

function Arm({ sk, i, far }: { sk: Skeleton; i: 0 | 1; far: boolean }) {
  const s = far ? '2' : '';
  const sh = sk.shoulder[i];
  const fd = unit(sk.elbow[i], sk.wrist[i]);
  const hand: V = [sk.wrist[i][0] + fd[0] * 1.8, sk.wrist[i][1] + fd[1] * 1.8];
  return (
    <g>
      <path className={`a-skin${s}`} d={capsule(sh, sk.elbow[i], 3.7, 3)} />
      <path className={`a-skin${s}`} d={capsule(sk.elbow[i], sk.wrist[i], 3, 2.2)} />
      <circle className={`a-skin${s}`} cx={hand[0]} cy={-hand[1]} r={2.6} />
      <path className={`a-shirt${s}`} d={capsule(sh, lerpV(sh, sk.elbow[i], 0.38), 4.4, 3.8)} />
    </g>
  );
}

function Head({ sk, front }: { sk: Skeleton; front: boolean }) {
  const s = unit(sk.neck, sk.head);
  const base: V = [sk.neck[0] - s[0] * 1.5, sk.neck[1] - s[1] * 1.5];
  const ear: V = [sk.head[0] - sk.faceDir[0] * 0.6 - s[0] * 0.6, sk.head[1] - sk.faceDir[1] * 0.6 - s[1] * 0.6];
  return (
    <g>
      <path className="a-skin" d={capsule(base, sk.head, 2.9, 2.6)} />
      <circle className="a-skin" cx={sk.head[0]} cy={-sk.head[1]} r={6.9} />
      <path className="a-hair" d={hairPath(sk, front)} />
      {!front && <circle className="a-skin2" cx={ear[0]} cy={-ear[1]} r={1.5} />}
    </g>
  );
}

function rect(x0: number, y0: number, x1: number, y1: number, cls: string, rx = 0.8, key?: string | number) {
  return <rect key={key} className={cls} x={Math.min(x0, x1)} y={-Math.max(y0, y1)} width={Math.abs(x1 - x0)} height={Math.abs(y1 - y0)} rx={rx} />;
}

function handCenter(sk: Skeleton, i: 0 | 1): V {
  const fd = unit(sk.elbow[i], sk.wrist[i]);
  return [sk.wrist[i][0] + fd[0] * 1.8, sk.wrist[i][1] + fd[1] * 1.8];
}

function Held({ p, sk }: { p: Prop; sk: Skeleton }) {
  if (p.k === 'db') {
    const c = handCenter(sk, p.hand);
    return (
      <g>
        <circle className="a-iron" cx={c[0]} cy={-c[1]} r={4.8} />
        <circle className="a-iron2" cx={c[0]} cy={-c[1]} r={2.2} />
      </g>
    );
  }
  if (p.k === 'pack') {
    const i = p.hand === 'both' ? 0 : p.hand;
    const c0 = p.hand === 'both' ? lerpV(handCenter(sk, 0), handCenter(sk, 1), 0.5) : handCenter(sk, i);
    const fd = unit(sk.elbow[i], sk.wrist[i]);
    const c: V = [c0[0] + fd[0] * 7, c0[1] + fd[1] * 7];
    const ang = (-Math.atan2(fd[1], fd[0]) * 180) / Math.PI + 90;
    return (
      <g transform={`translate(${c[0].toFixed(2)} ${(-c[1]).toFixed(2)}) rotate(${ang.toFixed(1)})`}>
        <rect className="a-pack" x={-6.8} y={-8} width={13.6} height={16} rx={3.5} />
        <rect className="a-pack2" x={-4.6} y={0.5} width={9.2} height={6} rx={1.8} />
        <rect className="a-pack2" x={-2.5} y={-10} width={5} height={2.6} rx={1.2} />
      </g>
    );
  }
  return null;
}

function Scene({ p, sk }: { p: Prop; sk: Skeleton }): ReactNode {
  switch (p.k) {
    case 'chair': {
      const { x } = p;
      const hw = p.back === 0 ? 14 : 12.5;
      return (
        <g>
          {rect(x - hw + 1, 0, x - hw + 3, 22.5, 'a-prop2')}
          {rect(x + hw - 3, 0, x + hw - 1, 22.5, 'a-prop2')}
          {p.back !== 0 && rect(x + p.back * 10.5 - 1.2, 22, x + p.back * 10.5 + 1.2, 52, 'a-prop2')}
          {p.back !== 0 && rect(x + p.back * 10.5 - 1.6, 40, x + p.back * 10.5 + 1.6, 52, 'a-prop', 1.2)}
          {rect(x - hw, 22.2, x + hw, 25, 'a-prop', 1)}
        </g>
      );
    }
    case 'table':
      return (
        <g>
          {rect(p.x0 + 3, 0, p.x0 + 5.5, p.h - 2, 'a-prop2')}
          {rect(p.x1 - 5.5, 0, p.x1 - 3, p.h - 2, 'a-prop2')}
          {rect(p.x0, p.h - 3, p.x1, p.h, 'a-prop', 1)}
        </g>
      );
    case 'bar':
      return (
        <g>
          {rect(p.x - 30, p.y + 9, p.x + 30, p.y + 12.5, 'a-prop', 0.6)}
          {rect(p.x - 0.9, p.y, p.x + 0.9, p.y + 9.5, 'a-iron', 0.4)}
          <circle className="a-iron" cx={p.x} cy={-p.y} r={2.3} />
        </g>
      );
    case 'bench':
      return (
        <g>
          {rect((p.x0 + p.x1) / 2 - 1.6, 0, (p.x0 + p.x1) / 2 + 1.6, p.h - 3, 'a-iron')}
          {rect((p.x0 + p.x1) / 2 - 11, 0, (p.x0 + p.x1) / 2 + 11, 1.8, 'a-iron', 0.8)}
          {p.back != null && rect(p.back - 1.2, p.h - 3, p.back + 1.2, p.h + 24, 'a-iron')}
          {p.back != null && rect(p.back - 2.6, p.h + 2, p.back + 1.4, p.h + 40, 'a-pad', 2)}
          {rect(p.x0, p.h - 4, p.x1, p.h, 'a-pad', 2)}
        </g>
      );
    case 'pulldown': {
      const c = lerpV(handCenter(sk, 0), handCenter(sk, 1), 0.5);
      return (
        <g>
          {rect(-29, 0, -25.5, 128, 'a-iron')}
          {rect(-29, 124.5, 4, 128, 'a-iron')}
          {rect(-36, 0, -18, 2, 'a-iron')}
          <line className="a-cable" x1={-4} y1={-122} x2={c[0]} y2={-(c[1] + 1)} />
          <circle className="a-iron" cx={-4} cy={-122} r={3} />
          {rect(-4.6, 0, -1.4, 22, 'a-iron')}
          {rect(-14, 0, 6, 1.8, 'a-iron', 0.8)}
          {rect(-15, 21.8, 8, 25.6, 'a-pad', 1.8)}
          {rect(c[0] - 9, c[1] - 0.2, c[0] + 9, c[1] + 2.2, 'a-iron', 1.1)}
          <circle className="a-pad" cx={14} cy={-40} r={3.8} />
        </g>
      );
    }
    case 'cableRow': {
      const c = lerpV(handCenter(sk, 0), handCenter(sk, 1), 0.5);
      return (
        <g>
          {rect(41, 0, 45, 60, 'a-iron')}
          <line className="a-cable" x1={40} y1={-17} x2={c[0]} y2={-c[1]} />
          <circle className="a-iron" cx={40} cy={-17} r={3} />
          {rect(28.6, 2, 31.4, 26, 'a-iron', 1)}
          {rect(-24, 0, -21, 9, 'a-iron')}
          {rect(0, 0, 3, 9, 'a-iron')}
          {rect(-27, 8.6, 6, 12, 'a-pad', 1.6)}
          {rect(c[0] - 1.4, c[1] - 3.5, c[0] + 1.4, c[1] + 3.5, 'a-iron', 1.2)}
        </g>
      );
    }
    default:
      return null;
  }
}

const HELD = new Set(['db', 'pack']);
const GROUND = new Set(['mat', 'wall']);

function Figure({ anim, sk }: { anim: Anim; sk: Skeleton }) {
  const front = anim.view === 'front';
  const props = anim.props ?? [];
  const ground = props.filter((p) => GROUND.has(p.k));
  const scene = props.filter((p) => !HELD.has(p.k) && !GROUND.has(p.k));
  const heldFar = props.filter((p) => HELD.has(p.k) && 'hand' in p && p.hand === 1);
  const heldNear = props.filter((p) => HELD.has(p.k) && 'hand' in p && p.hand !== 1);
  return (
    <>
      {ground.map((p, k) =>
        p.k === 'mat' ? (
          <g key={k}>{rect(p.x0, 0, p.x1, 1.5, 'a-mat', 0.75)}</g>
        ) : p.k === 'wall' ? (
          <g key={k}>{rect(p.x, 0, p.x + 300, 300, 'a-wall', 0)}</g>
        ) : null,
      )}
      {front ? (
        <>
          <Leg sk={sk} i={1} far={false} front />
          <Leg sk={sk} i={0} far={false} front />
          {scene.map((p, k) => <Scene key={k} p={p} sk={sk} />)}
          <path className="a-shirt" d={torsoPath(sk, true, false)} />
          <path className="a-shorts" d={torsoPath(sk, true, true)} />
          <Head sk={sk} front />
          <Arm sk={sk} i={1} far={false} />
          <Arm sk={sk} i={0} far={false} />
          {[...heldFar, ...heldNear].map((p, k) => <Held key={k} p={p} sk={sk} />)}
        </>
      ) : (
        <>
          <Arm sk={sk} i={1} far />
          {heldFar.map((p, k) => <Held key={k} p={p} sk={sk} />)}
          <Leg sk={sk} i={1} far front={false} />
          {scene.map((p, k) => <Scene key={k} p={p} sk={sk} />)}
          <path className="a-shirt" d={torsoPath(sk, false, false)} />
          <path className="a-shorts" d={torsoPath(sk, false, true)} />
          <Leg sk={sk} i={0} far={false} front={false} />
          <Head sk={sk} front={false} />
          <Arm sk={sk} i={0} far={false} />
          {heldNear.map((p, k) => <Held key={k} p={p} sk={sk} />)}
        </>
      )}
    </>
  );
}

// ---------- Рамка кадра ----------
function propBox(p: Prop): [number, number, number] | null {
  switch (p.k) {
    case 'mat':
      return [p.x0, p.x1, 2];
    case 'chair':
      return [p.x - 14.5, p.x + 14.5, p.back ? 52 : 26];
    case 'table':
      return [p.x0, p.x1, p.h];
    case 'wall':
      return [p.x, p.x + 4, 0];
    case 'bar':
      return [p.x - 14, p.x + 14, p.y + 13];
    case 'bench':
      return [p.x0, p.x1, p.h + (p.back != null ? 40 : 0)];
    case 'pulldown':
      return [-30, 16, 129];
    case 'cableRow':
      return [-27, 46, 60];
    default:
      return null;
  }
}

export function frameOf(anim: Anim): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let x1 = -Infinity;
  let top = 0;
  const front = anim.view === 'front';
  for (let k = 0; k < SAMPLES; k++) {
    const sk = solve(samplePose(anim.frames, k / SAMPLES, anim.mode, anim.timing), front);
    const pts: [V, number][] = [
      [sk.head, 8.5],
      [sk.neck, 6],
      [sk.hip, 7],
      ...[0, 1].flatMap((i): [V, number][] => [
        [sk.shoulder[i], 6],
        [sk.elbow[i], 4],
        [sk.wrist[i], 9],
        [sk.knee[i], 6],
        [sk.ankle[i], 4],
        [sk.toe[i], 3],
      ]),
    ];
    for (const [v, r] of pts) {
      x0 = Math.min(x0, v[0] - r);
      x1 = Math.max(x1, v[0] + r);
      top = Math.max(top, v[1] + r);
    }
  }
  for (const p of anim.props ?? []) {
    const b = propBox(p);
    if (!b) continue;
    x0 = Math.min(x0, b[0]);
    x1 = Math.max(x1, b[1]);
    top = Math.max(top, b[2]);
  }
  const pad = 5;
  const bottom = -3;
  x0 -= pad;
  x1 += pad;
  top += pad;
  let w = x1 - x0;
  let h = top - bottom;
  if (w / h < ASPECT) {
    const nw = h * ASPECT;
    x0 -= (nw - w) / 2;
    w = nw;
  } else {
    h = w / ASPECT;
  }
  return { x: x0, y: -(bottom + h), w, h };
}

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function usePhase(sec: number, run: boolean): number | null {
  const [ph, setPh] = useState<number | null>(null);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      setPh((((t - t0) / 1000) % sec) / sec);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sec, run]);
  return run ? ph : null;
}

/** Плоский атлет в SVG — запасной вариант без WebGL. */
export function Athlete2D({ id, still = false, label, className = '', flip, back }: AthleteProps) {
  const anim = ANIMS[id];
  const box = useMemo(() => frameOf(anim), [anim]);
  const run = !still && !reduceMotion();
  const live = usePhase(anim.sec, run);
  const phase = (back && live != null ? 1 - live : live) ?? (anim.mode === 'loop' ? 0 : 0.5);
  const sk = solve(samplePose(anim.frames, phase, anim.mode, anim.timing), anim.view === 'front');
  const floorW = box.w + 20;
  return (
    <svg
      className={`athlete${flip ? ' flip' : ''} ${className}`}
      viewBox={`${box.x.toFixed(1)} ${box.y.toFixed(1)} ${box.w.toFixed(1)} ${box.h.toFixed(1)}`}
      role="img"
      aria-label={label ? `Как делать: ${label}` : 'Как делать упражнение'}
    >
      <rect className="a-floorfill" x={box.x - 10} y={0} width={floorW} height={10} />
      <line className="a-floor" x1={box.x - 10} y1={0} x2={box.x + box.w + 10} y2={0} />
      <ellipse className="a-shadow" cx={(sk.ankle[0][0] + sk.hip[0] + sk.shoulder[0][0]) / 3} cy={0.2} rx={Math.max(14, Math.abs(sk.shoulder[0][0] - sk.ankle[0][0]) / 2 + 10)} ry={1.6} />
      <Figure anim={anim} sk={sk} />
    </svg>
  );
}

interface AthleteProps {
  id: AnimId;
  /** Без движения и без поворота (миниатюры) */
  still?: boolean;
  label?: string;
  className?: string;
  /** Схема мышц: что подсветить, если не так, как в самом движении */
  hot?: Load;
  yaw?: number;
  /** Зеркально: другой бок, другая нога */
  flip?: boolean;
  /** Движение в обратную сторону */
  back?: boolean;
}

export const has3D = () => typeof window !== 'undefined' && 'WebGLRenderingContext' in window && typeof ResizeObserver !== 'undefined';

/**
 * Объёмный атлет: движется по кругу, поворачивается пальцем. При «уменьшить движение» — пиковая поза.
 * still — миниатюра: одна поза, без поворота.
 */
export function Athlete(props: AthleteProps) {
  const [flat, setFlat] = useState(() => !has3D());
  if (flat) return <Athlete2D {...props} />;
  return <Athlete3D {...props} onFail={() => setFlat(true)} />;
}

export function Athlete3D({ id, still = false, label, className = '', hot, yaw, flip, back, onFail }: AthleteProps & { onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fail = useRef(onFail);
  fail.current = onFail;
  const glow = hot && JSON.stringify(hot);
  useEffect(() => {
    let handle: { dispose(): void } | null = null;
    let dead = false;
    import('../three/stage')
      .then(async (m) => {
        const ok = await m.open();
        if (dead || !ref.current) return;
        if (ok) handle = m.mount(ref.current, { id, hot: glow ? (JSON.parse(glow) as Load) : undefined, yaw, back, animate: !still && !reduceMotion(), interactive: !still, thumb: still && !glow, onFail: () => fail.current() });
        if (!handle) fail.current();
      })
      .catch(() => {
        if (!dead) fail.current();
      });
    return () => {
      dead = true;
      handle?.dispose();
    };
  }, [id, still, glow, yaw, back]);
  return (
    <canvas
      ref={ref}
      className={`athlete a3d${still ? '' : ' turn'}${flip ? ' flip' : ''} ${className}`}
      role="img"
      aria-label={hot ? label : label ? `Как делать: ${label}` : 'Как делать упражнение'}
    />
  );
}
