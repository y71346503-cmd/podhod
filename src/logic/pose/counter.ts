// Счёт повторов по точкам тела. Чистая логика: на вход кадры распознавателя и время, на выходе число, глубина и подсказка.
// Каждое движение сводится к одному числу «насколько согнулся»: 0 — исходное положение, 1 — хорошая глубина.
import type { SchemeId } from '../exercises';
import { anyInFrame, dist, joint, midOf, P, type Point, type Seen } from './points';

type Family = 'squat' | 'lunge' | 'push' | 'press' | 'row';

/** Какие упражнения дома камера умеет считать. Тренажёров и турника здесь нет: там человека закрывает железо. */
const FAMILY: Partial<Record<SchemeId, Family>> = {
  squat: 'squat',
  squatChair: 'squat',
  squatGoblet: 'squat',
  lungeBack: 'lunge',
  splitSquat: 'lunge',
  pushFull: 'push',
  pushKnee: 'push',
  pushIncline: 'push',
  pushDecline: 'push',
  pike: 'push',
  pikeHigh: 'push',
  pressStand: 'press',
  rowTwo: 'row',
};
export const cameraCounts = (id: SchemeId) => id in FAMILY;
export const cameraHolds = (id: SchemeId) => id === 'plank';
export const cameraKnows = (id: SchemeId) => cameraCounts(id) || cameraHolds(id);

/** Куда поставить телефон: у каждого движения есть ракурс, с которого его видно лучше. */
export function cameraPlace(id: SchemeId): string {
  const f = FAMILY[id];
  if (id === 'plank' || f === 'push') return 'Телефон на полу у стены, сбоку от тебя, в 2 метрах.';
  if (f === 'row') return 'Телефон на уровне пояса, сбоку от тебя, в 2–3 метрах.';
  return 'Телефон на уровне пояса, в 2–3 метрах. Встань боком или вполоборота.';
}

/** Как встать, чтобы счёт начался. */
export function cameraPose(id: SchemeId): string {
  if (id === 'plank') return 'Встань в планку';
  const f = FAMILY[id];
  if (f === 'push') return 'Прими упор, руки прямые';
  if (f === 'press') return 'Подними руки к плечам и замри';
  if (f === 'row') return 'Наклонись, руки вниз, замри';
  return id === 'splitSquat' ? 'Поставь ногу на стул и замри' : 'Встань прямо и замри';
}

/** Как подсказка звучит и пишется. */
export const HINTS = {
  low: { squat: 'Садись ниже', lunge: 'Опускайся ниже', push: 'Опускайся ниже', press: 'Выжимай до конца', row: 'Тяни выше' },
  top: { squat: 'Вставай до конца', lunge: 'Вставай до конца', push: 'Выпрями руки', press: 'Опускай до плеч', row: 'Выпрями руки' },
  sag: 'Таз провис: напряги пресс',
  high: 'Опусти таз: тело в линию',
} as const;

/** Что видно в одном кадре. level — положение тела числом, больше значит ближе к исходному положению. */
interface Look {
  level: number;
  /** Угол колена или локтя, градусы: без него уход от камеры выглядел бы как присед */
  joint: number;
  /** Где на картинке стопа: в приседе она стоит на месте */
  foot?: number;
}

const torsoOf = (w: Point[]) => {
  const s = midOf(w, P.shoulder);
  const h = midOf(w, P.hip);
  // Ось y смотрит вниз: стоя таз ниже плеч, и это число около 1, лёжа — около 0.
  return { up: (h.y - s.y) / Math.max(0.05, dist(s, h)), len: dist(s, h) };
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Насколько надо уйти от исходного положения, чтобы повтор был глубоким. */
const RANGE: Record<Family, number> = { squat: 0.34, lunge: 0.3, push: 0.38, press: 0.75, row: 0.42 };
/** На сколько градусов при этом сгибается колено или локоть (0 — угол не проверяем). */
const BEND: Record<Family, number> = { squat: 32, lunge: 20, push: 14, press: 0, row: 24 };
/** Самый острый угол, с которого можно начинать: иначе началом сочли бы нижнюю точку. */
const START: Partial<Record<SchemeId, number>> = { splitSquat: 85 };
const START_OF: Record<Family, number> = { squat: 138, lunge: 135, push: 122, press: 0, row: 130 };

/** Видно ли целиком всё, что нужно для этого движения. */
export function whole(s: Seen, id: SchemeId): boolean {
  const f = FAMILY[id];
  const need = f === 'press' || f === 'row' ? [P.shoulder, P.elbow, P.wrist, P.hip] : f === 'push' || id === 'plank' ? [P.shoulder, P.elbow, P.hip, P.knee] : [P.shoulder, P.hip, P.knee, P.ankle];
  return need.every((k) => anyInFrame(s.points, k));
}

function look(s: Seen, f: Family): Look | null {
  const { points: p, world: w } = s;
  const { up, len } = torsoOf(w);
  if (f === 'squat' || f === 'lunge') {
    if (up < 0.35) return null;
    // От нижней стопы: в сплит-приседе вторая лежит на стуле.
    const foot = Math.max(p[P.ankle[0]].y, p[P.ankle[1]].y);
    const level = foot - midOf(p, P.hip).y;
    return level < 0.03 ? null : { level, joint: joint(s, P.hip, P.knee, P.ankle), foot };
  }
  const reach = midOf(w, P.wrist).y - midOf(w, P.shoulder).y;
  if (f === 'push') {
    // Стоя руки тоже ниже плеч, поэтому стоящего не считаем.
    if (up > 0.9 || reach < 0.02) return null;
    return { level: reach, joint: joint(s, P.shoulder, P.elbow, P.wrist) };
  }
  if (f === 'press') {
    if (up < 0.6) return null;
    // Исходное положение — руки у плеч, «согнулся» — выжал вверх.
    return { level: 1 + reach / Math.max(0.2, len), joint: 180 };
  }
  // Тяга в наклоне: корпус между стойкой и полом.
  if (up > 0.93) return null;
  return { level: reach + 0.05, joint: joint(s, P.shoulder, P.elbow, P.wrist) };
}

/** На сколько таз ушёл от прямой «плечи — колени», в долях её длины: плюс — провис, минус — поднят. null — сбоку не видно. */
export function bodyLine(s: Seen, aspect: number): number | null {
  const a = midOf(s.points, P.shoulder);
  const h = midOf(s.points, P.hip);
  const b = midOf(s.points, P.knee);
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy);
  if (L < 0.12 || Math.abs(dx) < Math.abs(dy) * 1.2) return null;
  return ((h.y - a.y) * dx - (h.x - a.x) * aspect * dy) / (L * L) / Math.sign(dx);
}

export type Stage = 'look' | 'ready' | 'go' | 'lost';

export interface Tick {
  stage: Stage;
  /** Повторы или секунды планки */
  count: number;
  /** Насколько глубоко сейчас, 0…1 */
  depth: number;
  /** Только что засчитан повтор */
  rep: boolean;
  /** Новая подсказка, её пора сказать */
  hint: string | null;
}

/** Сглаживание: одиночный выброс отбрасывает медиана трёх, дрожь — экспонента. */
class Smooth {
  private last: number[] = [];
  private v: number | null = null;
  get value() {
    return this.v;
  }
  private at = 0;
  constructor(private tau: number) {}
  push(x: number, t: number): number {
    this.last = [...this.last.slice(-2), x];
    // Кадры идут редко — медиана съела бы самую нижнюю точку, поэтому наполовину верим последнему.
    const mid = [...this.last].sort((a, b) => a - b)[this.last.length >> 1];
    const m = t - this.at > 160 ? (x + mid) / 2 : mid;
    this.v = this.v == null ? m : this.v + (m - this.v) * (1 - Math.exp(-(t - this.at) / this.tau));
    this.at = t;
    return this.v;
  }
  reset() {
    this.last = [];
    this.v = null;
  }
}

const STILL_MS = 500;
const LOST_MS = 2500;
/** Быстрее вниз и обратно человек не движется: это моргнул распознаватель */
const MIN_DIP_MS = 380;
const HINT_MS = 5000;
/** Дольше этого без кадров — значит, часть движения мы не видели */
const GAP_MS = 300;
/** Кадры реже этого — о недогибах судить рано */
const SPARSE_MS = 170;

export class RepCounter {
  count = 0;
  /** Повторы, которые вышли слишком мелкими и не засчитаны */
  shallow = 0;
  private f: Family;
  private stage: Stage = 'look';
  private top = 0;
  private topJoint = 180;
  private topFoot = 0;
  private topAt = 0;
  private stillFrom = 0;
  private stillLevel = 0;
  private seenAt = 0;
  private level = new Smooth(70);
  private angle = new Smooth(90);
  private down = false;
  private peak = 0;
  private valley = 1;
  private valleyAt = 0;
  /** Когда начал сгибаться */
  private dipAt = 0;
  private downAt = 0;
  private hintAt = -1e9;
  private depth = 0;
  private sagFrom = 0;
  /** В этом повторе была заминка: нижнюю точку могли пропустить */
  private blind = false;

  constructor(
    readonly id: SchemeId,
    /** Ширина кадра к высоте */
    public aspect = 3 / 4,
  ) {
    const f = FAMILY[id];
    if (!f) throw new Error(`camera cannot count ${id}`);
    this.f = f;
  }

  private tick(rep = false, hint: string | null = null, t = 0): Tick {
    if (hint && t - this.hintAt < HINT_MS) hint = null;
    if (hint) this.hintAt = t;
    return { stage: this.stage, count: this.count, depth: this.depth, rep, hint };
  }

  push(s: Seen | null, t: number): Tick {
    const l = s && whole(s, this.id) ? look(s, this.f) : null;
    if (!s || !l) {
      if (this.stage !== 'look' && t - this.seenAt > LOST_MS) {
        this.stage = 'lost';
        this.down = false;
        this.depth = 0;
        this.stillFrom = 0;
        this.level.reset();
        this.angle.reset();
      }
      return this.tick();
    }
    this.seenAt = t;
    const level = this.level.push(l.level, t);
    const angle = this.angle.push(l.joint, t);
    if (this.stage === 'look' || this.stage === 'lost') return this.settle(level, angle, t, l.foot);

    // Исходное положение понемногу подстраивается: человек сдвинулся ближе или дальше.
    const gap = t - this.topAt;
    const dt = Math.min(500, gap);
    this.topAt = t;
    if (level > this.top) this.top += (level - this.top) * Math.min(1, dt / 250);
    else if (!this.down) this.top -= Math.min(this.top - level, this.top * 0.00004 * dt);
    if (angle > this.topJoint) this.topJoint += (angle - this.topJoint) * Math.min(1, dt / 400);
    else if (!this.down) this.topJoint -= Math.min(this.topJoint - angle, 0.004 * dt);

    const drop = this.f === 'press' ? this.top - level : 1 - level / this.top;
    // В сплит-приседе сбоку колени путаются, поэтому там смотрим только на высоту таза.
    const by = this.id === 'splitSquat' ? 0 : BEND[this.f];
    this.depth = clamp(Math.min(drop / RANGE[this.f], by ? (this.topJoint - angle) / by : 1));
    if (l.foot != null) {
      // Человек идёт, а не приседает: стопа на картинке поехала.
      if (!this.down) this.topFoot += (l.foot - this.topFoot) * Math.min(1, dt / 1500);
      if (Math.abs(l.foot - this.topFoot) > this.top * 0.35) this.depth = this.down ? this.depth : 0;
    }
    const d = this.depth;
    let hint: string | null = null;
    let rep = false;
    if (gap > GAP_MS && Math.max(d, this.peak) > 0.25) this.blind = true;

    if (!this.down) {
      this.peak = Math.max(this.peak, d);
      if (d > 0.72) {
        this.down = true;
        this.peak = d;
        this.valley = 1;
        // Заминка пришлась на спуск: он начался ещё до неё, иначе повтор покажется слишком быстрым.
        this.downAt = gap > GAP_MS ? t - gap : t;
      } else if (this.peak > 0.25 && d < this.peak * 0.4) {
        if (this.blind && this.peak > 0.42) {
          // Нижнюю точку закрыла заминка, но движение было: засчитываем.
          this.downAt = 0;
          rep = this.close(t);
        } else if (!this.blind && t - this.dipAt > MIN_DIP_MS) {
          // Начал и вернулся, не дойдя до нужной глубины.
          this.shallow++;
          hint = HINTS.low[this.f];
        }
        this.peak = 0;
        this.blind = false;
      } else if (d < 0.1) this.blind = false;
    } else {
      this.peak = Math.max(this.peak, d);
      if (d < 0.3) {
        rep = this.close(t);
        this.valley = 1;
      } else {
        if (d < this.valley) {
          this.valley = d;
          this.valleyAt = t;
        }
        // Пошёл вниз снова, не разогнувшись до конца: повтор был, но неполный.
        if (this.valley < 0.5 && d > 0.75 && this.valleyAt - this.downAt > MIN_DIP_MS && t - this.valleyAt > 200) {
          const blind = this.blind;
          rep = this.close(t);
          this.down = true;
          this.downAt = t;
          this.peak = d;
          this.valley = 1;
          // Кадры редкие — верхнюю точку могли просто не увидеть, поэтому не придираемся.
          if (gap < SPARSE_MS && !blind) hint = HINTS.top[this.f];
        }
      }
    }
    if (d < 0.12) this.dipAt = t;
    if (this.f === 'push' && this.id !== 'pike' && this.id !== 'pikeHigh') hint ??= this.sag(s, t);
    return this.tick(rep, hint, t);
  }

  private close(t: number): boolean {
    this.down = false;
    this.peak = 0;
    this.blind = false;
    if (t - this.downAt < MIN_DIP_MS) return false;
    this.count++;
    return true;
  }

  private sag(s: Seen, t: number): string | null {
    const line = bodyLine(s, this.aspect);
    if (line == null || line < 0.11) {
      this.sagFrom = 0;
      return null;
    }
    this.sagFrom ||= t;
    return t - this.sagFrom > 700 ? HINTS.sag : null;
  }

  /** Ждём, пока человек встанет в исходное положение и замрёт на полсекунды. */
  private settle(level: number, angle: number, t: number, foot?: number): Tick {
    const easy = this.f === 'press' ? level > 0.85 : angle > (START[this.id] ?? START_OF[this.f]);
    if (!easy || !this.stillFrom || Math.abs(level - this.stillLevel) > Math.abs(this.stillLevel) * 0.07 + 0.01) {
      this.stillFrom = easy ? t : 0;
      this.stillLevel = level;
      return this.tick();
    }
    if (t - this.stillFrom < STILL_MS) return this.tick();
    this.stage = 'go';
    this.top = level;
    this.topJoint = angle;
    this.topFoot = foot ?? 0;
    this.topAt = t;
    this.down = false;
    this.peak = 0;
    return { ...this.tick(), stage: 'ready' };
  }
}

/** Планка: время идёт, только пока тело держится над полом. */
export class PlankTimer {
  /** Накопленные миллисекунды */
  ms = 0;
  ended = false;
  private stage: Stage = 'look';
  private okFrom = 0;
  private last = 0;
  private badFrom = 0;
  private hangFrom = 0;
  private base = 0;
  private line = new Smooth(300);
  private height = new Smooth(200);
  private hip = new Smooth(300);
  private knee = new Smooth(300);
  private hintAt = -1e9;

  constructor(public aspect = 3 / 4) {}

  push(s: Seen | null, t: number): Tick {
    const dt = Math.min(400, t - (this.last || t));
    this.last = t;
    const good = !!s && whole(s, 'plank') && this.holds(s, t);
    if (this.ended) return this.tick(null, t);
    if (this.stage !== 'go') {
      this.okFrom = good ? this.okFrom || t : 0;
      if (this.okFrom && t - this.okFrom > 800) {
        this.stage = 'go';
        return { ...this.tick(null, t), stage: 'ready' };
      }
      return this.tick(null, t);
    }
    if (!good) {
      this.badFrom ||= t - dt;
      // Распознаватель иногда моргает, поэтому сразу не останавливаем.
      if (t - this.badFrom > (s ? 1500 : 3000)) this.ended = true;
      return this.tick(null, t);
    }
    this.ms += this.badFrom ? t - this.badFrom : dt;
    this.badFrom = 0;
    return this.tick(this.advice(t), t);
  }

  /** Держится ли тело над полом: не лежит, не стоит на коленях и не встал. */
  private holds(s: Seen, t: number): boolean {
    const p = s.points;
    const foot = midOf(p, P.ankle);
    const sh = midOf(p, P.shoulder);
    const L = Math.max(0.05, Math.hypot((sh.x - foot.x) * this.aspect, sh.y - foot.y));
    const hip = this.hip.push((foot.y - midOf(p, P.hip).y) / L, t);
    const knee = this.knee.push((foot.y - midOf(p, P.knee).y) / L, t);
    const h = this.height.push(midOf(s.world, P.elbow).y - midOf(s.world, P.shoulder).y, t);
    this.line.push(bodyLine(s, this.aspect) ?? 0, t);
    const lying = hip < 0.03;
    const kneeling = knee < 0 && hip > 0.05;
    const ok = torsoOf(s.world).up < 0.55 && !lying && !kneeling && h > (this.base ? this.base * 0.6 : 0.1);
    if (ok) this.base = Math.max(this.base, h * 0.9);
    return ok;
  }

  /** Провис или поднятый таз, если это не мгновение. */
  private advice(t: number): string | null {
    const line = this.line.value ?? 0;
    const hint = line > 0.045 ? HINTS.sag : line < -0.2 ? HINTS.high : null;
    if (!hint) {
      this.hangFrom = 0;
      return null;
    }
    this.hangFrom ||= t;
    return t - this.hangFrom > 700 ? hint : null;
  }

  private tick(hint: string | null, t: number): Tick {
    if (hint && t - this.hintAt < HINT_MS) hint = null;
    if (hint) this.hintAt = t;
    return { stage: this.ended ? 'lost' : this.stage, count: Math.floor(this.ms / 1000), depth: 0, rep: false, hint };
  }
}

/** Линии, которые рисуем поверх видео. */
export const BONES: [number, number][] = [
  [11, 12], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32],
];
