// Замеры тела по силуэтам: лицом с разведёнными руками и боком. Масштаб берётся из роста.
// На вход приходят только силуэт и точки тела; сам снимок здесь не нужен и нигде не хранится.
import { anyInFrame, inFrame, mid, midOf, P, type Point, type Seen } from './points';

export interface Mask {
  data: Float32Array;
  w: number;
  h: number;
}
export interface Shot {
  mask: Mask;
  points: Point[];
  /** На сколько градусов камера смотрит вверх: телефон обычно стоит с наклоном */
  pitch?: number;
}

export type XY = [number, number];

/** Фокусное расстояние камеры телефона в долях высоты кадра. У разных iPhone отличается на несколько процентов, на замер это почти не влияет. */
const FOCAL = 0.72;

/** Силуэт, выпрямленный по отвесу: человек в нём одного масштаба от стоп до макушки, даже если телефон стоял с наклоном. */
export class Upright {
  private s: number;
  private c: number;
  private f: number;
  constructor(readonly shot: Shot) {
    const a = ((shot.pitch ?? 0) * Math.PI) / 180;
    this.s = Math.sin(a);
    this.c = Math.cos(a);
    this.f = FOCAL * shot.mask.h;
  }
  /** Высота кадра в пикселях */
  get h() {
    return this.shot.mask.h;
  }
  /** Точка тела на выпрямленной картинке */
  of(p: Point): XY {
    const { w, h } = this.shot.mask;
    const u = (p.x * w - w / 2) / this.f;
    const v = (p.y * h - h / 2) / this.f;
    const z = v * this.s + this.c;
    return [(u / z) * this.f, ((v * this.c - this.s) / z) * this.f];
  }
  /** Обратно: где эта точка в исходном кадре, в пикселях */
  back([x, y]: XY): XY {
    const { w, h } = this.shot.mask;
    const v = y / this.f;
    const z = this.c - v * this.s;
    return [(x / this.f / z) * this.f + w / 2, ((v * this.c + this.s) / z) * this.f + h / 2];
  }
  /** Насколько точка похожа на человека, 0…1. null — за краем кадра */
  at(q: XY): number | null {
    const { data: d, w, h } = this.shot.mask;
    const [x, y] = this.back(q);
    if (x < 0 || y < 0 || x > w || y > h) return null;
    const cx = Math.min(w - 1.001, Math.max(0, x - 0.5));
    const cy = Math.min(h - 1.001, Math.max(0, y - 0.5));
    const i = Math.floor(cx);
    const j = Math.floor(cy);
    const u = cx - i;
    const v = cy - j;
    const a = d[j * w + i] * (1 - u) + d[j * w + i + 1] * u;
    const b = d[(j + 1) * w + i] * (1 - u) + d[(j + 1) * w + i + 1] * u;
    return a * (1 - v) + b * v;
  }
  /** Сколько от точки o до края силуэта в сторону dir. null — края нет до предела max. */
  edge(o: XY, dir: XY, max: number): number | null {
    const n = Math.hypot(dir[0], dir[1]);
    let prev = this.at(o);
    if (prev == null || prev < 0.5) return null;
    const step = 0.5;
    for (let t = step; t <= max; t += step) {
      const v = this.at([o[0] + (dir[0] / n) * t, o[1] + (dir[1] / n) * t]);
      if (v == null) return null;
      if (v < 0.5) return t - step + (step * (prev - 0.5)) / (prev - v);
      prev = v;
    }
    return null;
  }
  /** Два края силуэта через точку o поперёк направления axis */
  across(o: XY, axis: XY, max: number): [XY, XY] | null {
    const n = Math.hypot(axis[0], axis[1]);
    const d: XY = [-axis[1] / n, axis[0] / n];
    const a = this.edge(o, d, max);
    const b = this.edge(o, [-d[0], -d[1]], max);
    return a == null || b == null ? null : [[o[0] + d[0] * a, o[1] + d[1] * a], [o[0] - d[0] * b, o[1] - d[1] * b]];
  }
}

const lerp = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Медиана: один плохой ряд или кадр ничего не портит. */
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

/** Лодыжка выше пола на эту долю роста. */
const ANKLE = 0.046;

/** Сколько сантиметров в одном пикселе: от макушки до лодыжек почти весь рост. Стопы не берём: они ближе к камере и кажутся ниже. */
export function cmPerPx(u: Upright, heightCm: number): number | null {
  const p = u.shot.points;
  const ear = u.of(mid(p[P.ear[0]], p[P.ear[1]]));
  const foot = u.of(mid(p[P.ankle[0]], p[P.ankle[1]]))[1];
  const body = foot - ear[1];
  if (body < u.h * 0.25) return null;
  let top = Infinity;
  for (const k of [-0.03, -0.015, 0, 0.015, 0.03]) {
    const e = u.edge([ear[0] + k * body, ear[1]], [0, -1], body * 0.2);
    if (e != null) top = Math.min(top, ear[1] - e);
  }
  return Number.isFinite(top) ? (heightCm * (1 - ANKLE)) / (foot - top) : null;
}

export type Part = 'shoulders' | 'chest' | 'arm' | 'thigh' | 'calf';
export const PARTS: Part[] = ['shoulders', 'chest', 'arm', 'thigh', 'calf'];
export const PART_RU: Record<Part, string> = { shoulders: 'Плечи, ширина', chest: 'Грудь', arm: 'Рука, расслаблена', thigh: 'Бедро', calf: 'Голень' };

/** Ширина и линия, по которой она измерена (в пикселях кадра) — чтобы показать, где мерили. */
export interface Width {
  cm: number;
  line: [XY, XY];
}

/** Ширина поперёк отрезка a → b на участке from…to: медиана семи рядов. */
function width(u: Upright, k: number, a: XY, b: XY, from: number, to: number, axis: XY, max: number): Width | null {
  const all: { px: number; line: [XY, XY] }[] = [];
  for (let i = 0; i <= 6; i++) {
    const l = u.across(lerp(a, b, from + ((to - from) * i) / 6), axis, max);
    if (l) all.push({ px: dist(l[0], l[1]), line: l });
  }
  if (all.length < 4) return null;
  const m = median(all.map((x) => x.px));
  const best = all.reduce((x, y) => (Math.abs(y.px - m) < Math.abs(x.px - m) ? y : x));
  return { cm: m * k, line: [u.back(best.line[0]), u.back(best.line[1])] };
}

const trunk = (u: Upright) => {
  const p = u.shot.points;
  return [u.of(mid(p[P.shoulder[0]], p[P.shoulder[1]])), u.of(mid(p[P.hip[0]], p[P.hip[1]]))] as const;
};
const DOWN: XY = [0, 1];

/** Рука или нога: среднее по двум сторонам. */
function limb(u: Upright, k: number, a: readonly [number, number], b: readonly [number, number], from: number, to: number): Width | null {
  const p = u.shot.points;
  const both = [0, 1]
    .map((i) => {
      const A = u.of(p[a[i]]);
      const B = u.of(p[b[i]]);
      return width(u, k, A, B, from, to, [B[0] - A[0], B[1] - A[1]], 20 / k);
    })
    .filter((x): x is Width => x != null);
  return both.length ? { cm: both.reduce((s, x) => s + x.cm, 0) / both.length, line: both[0].line } : null;
}

export type Stage = 'open' | 'side';
/** Уровни корпуса от плеч (0) до тазобедренных суставов (1), на которых мерим толщину для 3D-фигуры. */
export const LEVELS = [0.3, 0.5, 0.7, 0.9, 1.08] as const;

export interface Widths extends Partial<Record<Part, Width>> {
  /** Толщина корпуса на уровнях LEVELS, см: лицом — ширина, боком — глубина */
  trunk?: (number | null)[];
  fore?: number;
}

/**
 * Ширина плеч при разведённых руках, как если бы они были опущены: суставы плюс толщина дельты с каждой стороны.
 * Дельту меряем поперёк руки, поэтому неважно, насколько руки разведены.
 */
function shoulders(u: Upright, k: number): Width | null {
  const p = u.shot.points;
  const sh = P.shoulder.map((i) => u.of(p[i]));
  const el = P.elbow.map((i) => u.of(p[i]));
  const ends: XY[] = [];
  let sum = 0;
  for (const i of [0, 1]) {
    const out = Math.sign(sh[i][0] - sh[1 - i][0]) || 1;
    const ax: XY = [el[i][0] - sh[i][0], el[i][1] - sh[i][1]];
    const n = Math.hypot(ax[0], ax[1]) || 1;
    // Поперёк руки, наружу и вверх.
    const down = ax[1] < 0 ? -1 : 1;
    const dir: XY = [(ax[1] / n) * out * down, (-Math.abs(ax[0]) / n) * down];
    const all = [0.12, 0.16, 0.2, 0.24, 0.28].map((t) => u.edge(lerp(sh[i], el[i], t), dir, 18 / k)).filter((e) => e != null);
    if (all.length < 3) return null;
    const x = sh[i][0] * out + median(all);
    sum += x;
    ends.push([x * out, sh[i][1]]);
  }
  return { cm: sum * k, line: [u.back(ends[0]), u.back(ends[1])] };
}

/** Что можно измерить на этом снимке. null — не понял масштаб. */
export function widthsOf(shot: Shot, stage: Stage, heightCm: number): Widths | null {
  const u = new Upright(shot);
  const k = cmPerPx(u, heightCm);
  if (!k) return null;
  const [sh, hip] = trunk(u);
  const out: Widths = {};
  const put = (part: Part, w: Width | null) => {
    if (w) out[part] = w;
  };
  const wide = 40 / k;
  put('chest', width(u, k, sh, hip, 0.27, 0.33, DOWN, wide));
  out.trunk = LEVELS.map((t) => width(u, k, sh, hip, t - 0.03, t + 0.03, DOWN, wide)?.cm ?? null);
  if (stage === 'open') {
    put('shoulders', shoulders(u, k));
    put('arm', limb(u, k, P.shoulder, P.elbow, 0.45, 0.65));
    put('thigh', limb(u, k, P.hip, P.knee, 0.4, 0.5));
    put('calf', limb(u, k, P.knee, P.ankle, 0.25, 0.35));
    out.fore = limb(u, k, P.elbow, P.wrist, 0.2, 0.35)?.cm;
  }
  return out;
}

/** Длина овала с осями w и d. */
export function oval(w: number, d: number): number {
  const a = w / 2;
  const b = d / 2;
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** Поправки: силуэт чуть шире тела, а сечение — не ровный овал. Подобраны по 3D-модели, у которой обхваты известны точно. */
const FIX = { shoulders: 1.1, chest: 1.01, arm: 0.92, thigh: 0.85, calf: 0.875 };

export type ScanResult = Record<Part, number>;

/** Толщина корпуса и предплечья, см: только для 3D-фигуры, числами в приложении не показываем. */
export interface Outline {
  /** Рост, с которым мерили, см */
  h: number;
  w: number[];
  d: number[];
  fore: number;
}
export type Scan = ScanResult & { body?: Outline };

/** Сложить все снимки в пять чисел и очертания. null — чего-то не хватило. */
export function measure(shots: Record<Stage, Widths[]>, heightCm: number): Scan | null {
  const some = (xs: (number | null | undefined)[]) => {
    const ok = xs.filter((x): x is number => x != null);
    return ok.length >= 3 ? median(ok) : null;
  };
  const mid = (st: Stage, part: Part) => some(shots[st].map((w) => w[part]?.cm));
  const sh = mid('open', 'shoulders');
  const cw = mid('open', 'chest');
  const cd = mid('side', 'chest');
  const arm = mid('open', 'arm');
  const thigh = mid('open', 'thigh');
  const calf = mid('open', 'calf');
  if (sh == null || cw == null || cd == null || arm == null || thigh == null || calf == null) return null;
  const half = (x: number) => Math.round(x * 2) / 2;
  const res: Scan = {
    shoulders: half(sh * FIX.shoulders),
    chest: half(oval(cw, cd) * FIX.chest),
    arm: half(Math.PI * arm * FIX.arm),
    thigh: half(Math.PI * thigh * FIX.thigh),
    calf: half(Math.PI * calf * FIX.calf),
  };
  const levels = (st: Stage) => LEVELS.map((_, i) => some(shots[st].map((w) => w.trunk?.[i])));
  const w = levels('open');
  const d = levels('side');
  const fore = some(shots.open.map((x) => x.fore));
  const tenth = (x: number | null) => Math.round((x ?? 0) * 10) / 10;
  if (fore != null && ![...w, ...d].includes(null)) res.body = { h: heightCm, w: w.map(tenth), d: d.map(tenth), fore: tenth(fore) };
  return res;
}

// ---------- Поза: тот ли это ракурс и всё ли видно ----------

export const STAGES: Stage[] = ['open', 'side'];
/** Что сказать и написать в начале каждого снимка */
export const STAGE_SAY: Record<Stage, string> = {
  open: 'Встань лицом. Ноги на ширине плеч, руки в стороны и вниз.',
  side: 'Теперь боком, руки вдоль тела.',
};
/** Кадров хватает на медиану, а стоять нужно меньше секунды */
export const SHOTS = 6;
/** Сколько ждать, пока человек замрёт. Дольше не мучаем: медиана выдержит и лёгкое покачивание. */
const STILL_WAIT = 2000;
/** За кадр точки сместились меньше чем на эту долю роста — человек стоит. */
const STILL = 0.012;

/** Замер ли человек: сравнивает соседние кадры. Ждать по часам не нужно, и скан идёт быстрее. */
export class Stillness {
  private prev: Point[] | null = null;
  private from = 0;
  private calm = 0;
  reset() {
    this.prev = null;
    this.calm = 0;
  }
  /** true — можно снимать */
  step(p: Point[], now: number): boolean {
    if (!this.prev) this.from = now;
    else {
      const tall = Math.max(0.1, midOf(p, P.ankle).y - midOf(p, P.ear).y);
      const old = this.prev;
      const ids = [P.shoulder, P.elbow, P.hip, P.knee, P.ankle].flat();
      const moved = median(ids.map((i) => Math.hypot(p[i].x - old[i].x, p[i].y - old[i].y))) / tall;
      this.calm = moved < STILL ? this.calm + 1 : 0;
    }
    this.prev = p;
    return this.calm >= 2 || now - this.from > STILL_WAIT;
  }
}
/** Настолько сильный наклон телефона искажает фигуру */
export const TILT_MAX = 22;

/** Что поправить перед снимком. null — можно мерить. aspect — ширина кадра к высоте. */
export function poseHint(s: Seen | null, stage: Stage, aspect: number): string | null {
  if (!s) return 'Не вижу тебя. Отойди на 2–3 метра';
  const p = s.points;
  const need = stage === 'side' ? anyInFrame : (ps: Point[], [l, r]: readonly [number, number]) => inFrame(ps[l]) && inFrame(ps[r]);
  if (!anyInFrame(p, P.ear) || !need(p, P.shoulder) || !need(p, P.hip) || !need(p, P.knee) || !need(p, P.ankle)) return 'Отойди дальше: видно не целиком';
  const sh = midOf(p, P.shoulder);
  const hip = midOf(p, P.hip);
  const tall = midOf(p, P.ankle).y - midOf(p, P.ear).y;
  if (tall > 0.82) return 'Отойди чуть дальше';
  if (tall < 0.34) return 'Подойди чуть ближе';
  const torso = Math.hypot((sh.x - hip.x) * aspect, sh.y - hip.y);
  const turn = (Math.abs(p[P.shoulder[0]].x - p[P.shoulder[1]].x) * aspect) / torso;
  if (stage === 'side') return turn > 0.32 ? 'Повернись боком к телефону' : null;
  if (turn < 0.52) return 'Повернись лицом к телефону';
  const arms = ([0, 1] as const).map((i) => {
    const a = p[P.shoulder[i]];
    const b = p[P.wrist[i]];
    return Math.atan2(Math.abs(b.x - a.x) * aspect, b.y - a.y) * (180 / Math.PI);
  });
  if (Math.min(...arms) < 18) return 'Руки немного в стороны';
  if (Math.max(...arms) > 62) return 'Руки чуть ниже';
  const feet = Math.abs(p[P.ankle[0]].x - p[P.ankle[1]].x) / Math.abs(p[P.shoulder[0]].x - p[P.shoulder[1]].x);
  return feet < 0.75 ? 'Ноги шире, на ширину плеч' : null;
}

/** Все ли места измерены на этом снимке. */
export const complete = (w: Widths | null, stage: Stage): w is Widths => !!w && (stage === 'open' ? PARTS.every((k) => w[k]) : !!w.chest);

/** Где мерили: линии для показа поверх видео. */
export const linesOf = (w: Widths): [XY, XY][] => PARTS.map((k) => w[k]?.line).filter((l) => l != null);
