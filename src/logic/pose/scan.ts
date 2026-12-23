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
  /** Одежда закрыла просвет, размер прикинут по видимому краю */
  rough?: boolean;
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

/** Внутренний край дальше наружного во столько раз — значит, это уже не край руки или ноги: просвет закрыт одеждой. У голени ось и так сдвинута наружу. */
const MERGED = 1.6;
const MERGED_CALF = 2.4;

/** Рука или нога по одному наружному краю: ось проходит посередине, поэтому половину удваиваем. */
function half(u: Upright, k: number, a: XY, b: XY, from: number, to: number, out: number, max: number): Width | null {
  const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const d: XY = [(b[1] - a[1]) / n, -(b[0] - a[0]) / n];
  const dir: XY = d[0] * out >= 0 ? d : [-d[0], -d[1]];
  const all: { px: number; o: XY }[] = [];
  for (let i = 0; i <= 6; i++) {
    const o = lerp(a, b, from + ((to - from) * i) / 6);
    const e = u.edge(o, dir, max);
    if (e != null) all.push({ px: e, o });
  }
  if (all.length < 4) return null;
  const m = median(all.map((x) => x.px));
  const { o } = all[all.length >> 1];
  return { cm: 2 * m * k, rough: true, line: [u.back([o[0] + dir[0] * m, o[1] + dir[1] * m]), u.back([o[0] - dir[0] * m, o[1] - dir[1] * m])] };
}

/** Рука или нога: среднее по двум сторонам. Если просвет закрыт с обеих сторон — прикидка по наружному краю. */
function limb(u: Upright, k: number, a: readonly [number, number], b: readonly [number, number], from: number, to: number, merged = MERGED): Width | null {
  const p = u.shot.points;
  const all = [0, 1].flatMap((i) => {
    const A = u.of(p[a[i]]);
    const B = u.of(p[b[i]]);
    const out = Math.sign(A[0] - u.of(p[a[1 - i]])[0]) || 1;
    const w = width(u, k, A, B, from, to, [B[0] - A[0], B[1] - A[1]], 20 / k);
    const h = half(u, k, A, B, from, to, out, 20 / k);
    if (w && (!h || w.cm < (h.cm / 2) * (1 + merged))) return [w];
    return h ? [h] : [];
  });
  const clean = all.filter((x) => !x.rough);
  const use = clean.length ? clean : all;
  return use.length ? { cm: use.reduce((s, x) => s + x.cm, 0) / use.length, line: use[0].line, ...(clean.length ? {} : { rough: true }) } : null;
}

/** Грудь к расстоянию между плечевыми суставами: обычно и предел, за которым это уже не грудь, а рукав. */
const CHEST_BY_JOINTS = 0.95;
const CHEST_MAX = 1.2;

/**
 * Ширина корпуса лицом. Край корпуса не может быть дальше руки: если он там, рукав закрыл просвет и ряд не годится.
 */
function torso(u: Upright, k: number, sh: XY, hip: XY, from: number, to: number, wide: number): Width | null {
  const p = u.shot.points;
  const w = width(u, k, sh, hip, from, to, DOWN, wide);
  if (!w) return null;
  const y = lerp(sh, hip, (from + to) / 2)[1];
  for (const i of [0, 1]) {
    const S = u.of(p[P.shoulder[i]]);
    const E = u.of(p[P.elbow[i]]);
    const out = Math.sign(S[0] - u.of(p[P.shoulder[1 - i]])[0]) || 1;
    // Ниже локтя рука уже далеко от корпуса.
    const t = Math.min(1, Math.max(0, (y - S[1]) / (E[1] - S[1] || 1)));
    const arm = lerp(S, E, t)[0] * out;
    const edge = Math.max(...w.line.map(([qx, qy]) => u.of({ x: qx / u.shot.mask.w, y: qy / u.shot.mask.h, z: 0, v: 1 })[0] * out));
    if (edge > arm) return null;
  }
  return w;
}

/** Грудь лицом: сначала на своём уровне, потом чуть ниже рукавов, а если закрыто всё — по суставам. */
function chestFront(u: Upright, k: number, sh: XY, hip: XY, wide: number): Width | null {
  const [a, b] = P.shoulder.map((i) => u.of(u.shot.points[i]));
  const joints = Math.abs(a[0] - b[0]);
  const fits = (w: Width | null): w is Width => !!w && w.cm < joints * k * CHEST_MAX;
  const w = torso(u, k, sh, hip, 0.27, 0.33, wide);
  if (fits(w)) return w;
  for (const t of [0.38, 0.44, 0.5]) {
    const low = torso(u, k, sh, hip, t - 0.03, t + 0.03, wide);
    if (fits(low)) return { ...low, rough: true };
  }
  const h = (joints * CHEST_BY_JOINTS) / 2;
  const o = lerp(sh, hip, 0.3);
  return { cm: 2 * h * k, rough: true, line: [u.back([o[0] - h, o[1]]), u.back([o[0] + h, o[1]])] };
}

export type Stage = 'open' | 'side';
/** Уровни корпуса от плеч (0) до тазобедренных суставов (1), на которых мерим толщину для 3D-фигуры. */
export const LEVELS = [0.3, 0.5, 0.7, 0.9, 1.08] as const;

export interface Widths extends Partial<Record<Part, Width>> {
  /** Толщина корпуса на уровнях LEVELS, см: лицом — ширина, боком — глубина */
  trunk?: (number | null)[];
  fore?: number;
  /** Между плечевыми суставами, см: с ним сравниваем, не слишком ли всё широкое */
  joints?: number;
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
  const front = stage === 'open';
  put('chest', front ? chestFront(u, k, sh, hip, wide) : width(u, k, sh, hip, 0.27, 0.33, DOWN, wide));
  out.trunk = LEVELS.map((t) => (front ? torso(u, k, sh, hip, t - 0.03, t + 0.03, wide) : width(u, k, sh, hip, t - 0.03, t + 0.03, DOWN, wide))?.cm ?? null);
  if (stage === 'open') {
    put('shoulders', shoulders(u, k));
    put('arm', limb(u, k, P.shoulder, P.elbow, 0.45, 0.65));
    put('thigh', limb(u, k, P.hip, P.knee, 0.4, 0.5));
    const [a, b] = P.shoulder.map((i) => u.of(shot.points[i]));
    out.joints = Math.abs(a[0] - b[0]) * k;
    put('calf', limb(u, k, P.knee, P.ankle, 0.25, 0.35, MERGED_CALF));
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
/** rough — какие размеры примерные: мешала одежда */
export type Scan = ScanResult & { body?: Outline; rough?: Part[] };

/** Сложить все снимки в пять чисел и очертания. null — чего-то не хватило. */
export function measure(shots: Record<Stage, Widths[]>, heightCm: number): Scan | null {
  const some = (xs: (number | null | undefined)[]) => {
    const ok = xs.filter((x): x is number => x != null);
    return ok.length >= 3 ? median(ok) : null;
  };
  // Точных кадров хватает — прикидки по одежде не берём.
  const mid = (st: Stage, part: Part) => some(shots[st].map((w) => (w[part]?.rough ? null : w[part]?.cm))) ?? some(shots[st].map((w) => w[part]?.cm));
  const sh = mid('open', 'shoulders');
  const cw = mid('open', 'chest');
  // Чем точнее человек встал боком, тем силуэт уже: берём не середину, а кадры поуже.
  const deep = shots.side.map((x) => x.chest?.cm).filter((x) => x != null).sort((a, b) => a - b);
  const cd = deep.length >= 3 ? deep[Math.floor((deep.length - 1) * 0.3)] : null;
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
  const rough = roughParts(shots);
  if (rough.length) res.rough = rough;
  const levels = (st: Stage) => LEVELS.map((_, i) => some(shots[st].map((w) => w.trunk?.[i])));
  const w = levels('open');
  const d = levels('side');
  const fore = some(shots.open.map((x) => x.fore));
  const tenth = (x: number | null) => Math.round((x ?? 0) * 10) / 10;
  if (fore != null && ![...w, ...d].includes(null)) res.body = { h: heightCm, w: w.map(tenth), d: d.map(tenth), fore: tenth(fore) };
  return res;
}

/** Шире этого по сравнению с плечами руки и ноги бывают почти только в свободной одежде. */
const LOOSE: Partial<Record<Part, number>> = { arm: 0.42, thigh: 0.7, calf: 0.5 };

/** Что вышло примерно: одежда закрыла просветы или заметно шире тела. */
export function roughParts(shots: Record<Stage, Widths[]>): Part[] {
  return PARTS.filter((k) => {
    const seen = shots.open.flatMap((w) => (w[k] ? [{ w: w[k], joints: w.joints ?? Infinity }] : []));
    if (!seen.length) return false;
    const clean = seen.filter((x) => !x.w.rough);
    return clean.length < 3 || median(clean.map((x) => x.w.cm / x.joints)) > (LOOSE[k] ?? Infinity);
  });
}

// ---------- Поза: тот ли это ракурс и всё ли видно ----------

export const STAGES: Stage[] = ['open', 'side'];
/** Что сказать и написать в начале каждого снимка */
export const STAGE_SAY: Record<Stage, string> = {
  open: 'Встань лицом к телефону. Ноги на ширине плеч, руки немного в стороны.',
  side: 'Теперь боком, руки вдоль тела.',
};
export const STAGE_RU: Record<Stage, string> = { open: 'Лицом', side: 'Боком' };
/** Кадров на одну позу. Медиане хватает и шести, если телефон медленный и прошло SHOT_MS. */
export const SHOTS = 14;
const FEW = 6;
const SHOT_MS = 1500;
/** Сколько ждать, пока человек замрёт. Дольше не мучаем: медиана выдержит и лёгкое покачивание. */
const STILL_WAIT = 1500;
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
export const TILT_MAX = 24;

const TURN_SIDE = 'Повернись боком к телефону';
/** Точно боком. Если за TURN_WAIT человек так и не встал ровнее, соглашаемся и на SIDE_SOSO. */
const SIDE_OK = 0.2;
const SIDE_SOSO = 0.34;
const TURN_WAIT = 4500;

/** Что поправить перед снимком. null — можно мерить. aspect — ширина кадра к высоте. going — съёмка уже идёт, придираемся меньше. side — насколько плечи могут быть развёрнуты в позе боком. */
export function poseHint(s: Seen | null, stage: Stage, aspect: number, going = false, side = SIDE_OK): string | null {
  if (!s) return 'Не вижу тебя. Отойди на 2–3 метра';
  const p = s.points;
  const need = stage === 'side' ? anyInFrame : (ps: Point[], [l, r]: readonly [number, number]) => inFrame(ps[l]) && inFrame(ps[r]);
  const out = (pair: readonly [number, number]) => pair.some((i) => p[i].x <= 0.005 || p[i].x >= 0.995 || p[i].y <= 0.005 || p[i].y >= 0.995);
  for (const [pair, name, any] of [[P.ear, 'голову', true], [P.ankle, 'ступни'], [P.shoulder, 'плечи'], [P.hip, 'таз'], [P.knee, 'колени']] as const)
    if (!(any ? anyInFrame : need)(p, pair)) return out(pair) ? `Не видно ${name}. Отойди дальше` : `Плохо видно ${name}. Добавь света`;
  const sh = midOf(p, P.shoulder);
  const hip = midOf(p, P.hip);
  const tall = midOf(p, P.ankle).y - midOf(p, P.ear).y;
  if (tall > 0.84) return 'Отойди чуть дальше';
  if (tall < 0.3) return 'Подойди чуть ближе';
  const torso = Math.hypot((sh.x - hip.x) * aspect, sh.y - hip.y);
  const turn = (Math.abs(p[P.shoulder[0]].x - p[P.shoulder[1]].x) * aspect) / torso;
  if (stage === 'side') return turn > side + (going ? 0.06 : 0) ? TURN_SIDE : null;
  if (turn < (going ? 0.42 : 0.5)) return 'Повернись лицом к телефону';
  const arms = ([0, 1] as const).map((i) => {
    const a = p[P.shoulder[i]];
    const b = p[P.wrist[i]];
    return Math.atan2(Math.abs(b.x - a.x) * aspect, b.y - a.y) * (180 / Math.PI);
  });
  if (Math.min(...arms) < (going ? 11 : 15)) return 'Руки немного в стороны';
  if (Math.max(...arms) > (going ? 80 : 70)) return 'Руки чуть ниже';
  const feet = Math.abs(p[P.ankle[0]].x - p[P.ankle[1]].x) / Math.abs(p[P.shoulder[0]].x - p[P.shoulder[1]].x);
  return feet < (going ? 0.4 : 0.6) ? 'Ноги шире, на ширину плеч' : null;
}

/** Где мерили: линии для показа поверх видео. */
export const linesOf = (w: Widths): [XY, XY][] => PARTS.map((k) => w[k]?.line).filter((l) => l != null);

// ---------- Ход скана ----------

const NEED: Record<Stage, Part[]> = { open: PARTS, side: ['chest'] };
const ENOUGH = 3;
/** Случайный плохой кадр не сбивает съёмку: подсказка появляется, только если помеха держится. */
const BLINK = 350;
/** Бок по точкам не узнаётся, но силуэт уже грудной клетки лицом во столько раз — человек и правда стоит боком. */
const SLIM = 0.86;
const NO_BODY = 'Плохо видно силуэт. Добавь света';
/** Силуэт включается не с первого кадра. Не пришёл и потом — виноват телефон, а не свет. */
const MASK_WAIT = 3000;
const WARM = 'Секунду, настраиваюсь';
const NO_MASK = 'Телефон не отдаёт силуэт. Закрой приложение и открой снова';

export interface ScanStep {
  /** Что поправить. null — всё хорошо, идёт съёмка */
  hint: string | null;
  /** Измеренное на этом кадре */
  widths: Widths | null;
  /** posed — поза впервые подошла, stage — поза снята, done — снято всё */
  event: 'posed' | 'stage' | 'done' | null;
}

/**
 * Ведёт скан кадр за кадром. Каждый кадр либо двигает шкалу, либо говорит, что мешает: молча стоять он не умеет.
 * Части тела копятся по отдельности, поэтому один неудачный размер не задерживает остальные.
 */
export class Scanner {
  readonly shots: Record<Stage, Widths[]> = { open: [], side: [] };
  /** Сколько поз уже снято */
  index = 0;
  private still = new Stillness();
  private posed = false;
  private first = 0;
  private began: number | null = null;
  private blind: number | null = null;
  private now = 0;
  private badAt: number | null = null;
  constructor(private height: number) {}

  get stage(): Stage {
    return STAGES[Math.min(this.index, STAGES.length - 1)];
  }
  /** 0…1 по всему скану. Назад не идёт. */
  get progress(): number {
    if (this.index >= STAGES.length) return 1;
    const n = this.shots[this.stage].length;
    const part = n ? Math.min(1, Math.max(n / SHOTS, Math.min(n / FEW, (this.now - this.first) / SHOT_MS))) : 0;
    return (this.index + (this.posed ? 0.15 : 0) + 0.8 * part) / STAGES.length;
  }

  step(f: (Seen & { mask?: Mask }) | null, now: number, aspect: number, pitch = 0): ScanStep {
    if (this.index >= STAGES.length) return { hint: null, widths: null, event: null };
    this.began ??= now;
    const st = this.stage;
    const list = this.shots[st];
    let w: Widths | null = null;
    let hint = Math.abs(pitch) > 60 ? 'Поставь телефон вертикально' : Math.abs(pitch) > TILT_MAX ? 'Поставь телефон ровнее' : poseHint(f, st, aspect, list.length > 0, now - this.began > TURN_WAIT ? SIDE_SOSO : SIDE_OK);
    if (f && (!hint || hint === TURN_SIDE)) {
      w = f.mask ? widthsOf({ mask: f.mask, points: f.points, pitch }, st, this.height) : null;
      if (hint && w && this.slim(w)) hint = null;
      if (f.mask) this.blind = null;
      else this.blind ??= now;
      if (!hint && this.blind != null) hint = now - this.blind < MASK_WAIT ? WARM : NO_MASK;
      else if (!hint && !w) hint = f.mask && solid(f.mask, f.points) ? 'Не видно макушку. Отойди чуть дальше' : NO_BODY;
    }
    if (hint || !f || !w) {
      this.badAt ??= now;
      const long = now - this.badAt >= BLINK || !this.posed;
      if (long) this.still.reset();
      return { hint: long ? hint : null, widths: null, event: null };
    }
    this.badAt = null;
    if (!this.posed) {
      this.posed = true;
      this.still.reset();
      this.still.step(f.points, now);
      return { hint: null, widths: null, event: 'posed' };
    }
    if (!this.still.step(f.points, now)) return { hint: null, widths: null, event: null };
    if (!list.length) this.first = now;
    this.now = now;
    list.push(w);
    // Чего-то не видно совсем — старые кадры не копим без конца.
    if (list.length > SHOTS * 4) list.shift();
    const miss = NEED[st].find((k) => list.filter((x) => x[k]).length < ENOUGH);
    const full = list.length >= SHOTS || (list.length >= FEW && now - this.first >= SHOT_MS);
    if (full && miss) return { hint: miss === 'thigh' || miss === 'calf' ? 'Не вижу ноги целиком. Отойди дальше' : 'Не вижу руки целиком. Отойди дальше', widths: w, event: null };
    if (!full) return { hint: null, widths: w, event: null };
    this.index++;
    this.posed = false;
    this.began = null;
    this.still.reset();
    return { hint: null, widths: w, event: this.index < STAGES.length ? 'stage' : 'done' };
  }

  private slim(w: Widths): boolean {
    const front = this.shots.open.map((x) => x.chest?.cm).filter((x) => x != null);
    return !!w.chest && front.length > 0 && w.chest.cm < median(front) * SLIM;
  }
}

/** Виден ли корпус на силуэте: иначе мешает не рамка кадра, а свет. */
function solid(m: Mask, p: Point[]): boolean {
  const c = mid(midOf(p, P.shoulder), midOf(p, P.hip));
  const x = Math.min(m.w - 1, Math.max(0, Math.round(c.x * m.w)));
  const y = Math.min(m.h - 1, Math.max(0, Math.round(c.y * m.h)));
  return m.data[y * m.w + x] > 0.5;
}
