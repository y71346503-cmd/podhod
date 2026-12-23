// Все данные живут только на телефоне, в IndexedDB.
import Dexie, { type Table } from 'dexie';
import type { YMD } from '../logic/dates';
import type { HomeCode, ExId } from '../logic/exercises';
import type { OwnLog } from '../logic/own';
import type { FoodEntry } from '../logic/protein';
import { SEED_PLACES, SEED_PRODUCTS, type Place, type Product } from '../logic/places';
import type { Pain, PlanEvent, Pause, StrengthTest, Walk, WorkoutLog, EntryLog, DayPlan, Version } from '../logic/program';
import type { Measure } from '../logic/report';

export interface Settings {
  key: 'me';
  weightKg: number;
  adult: boolean;
  days: number[];
  hasBar: boolean;
  gym: boolean | null;
  startDate: YMD;
  initialSteps: Record<HomeCode, number>;
  pauses: Pause[];
  budget?: number | null;
  calTime?: string;
  lastBackupAt?: YMD | null;
  backupNagAfter?: YMD | null;
  sorenessShown?: boolean;
  /** Рост нужен только камере, чтобы перевести картинку в сантиметры */
  heightCm?: number | null;
  /** Голос тренера; по умолчанию включён */
  voice?: boolean;
}

export interface ActiveSession {
  date: YMD;
  startedAt: number;
  /** Последнее действие и сколько длится тренировка без долгих пауз */
  touchedAt?: number;
  activeMs?: number;
  version: Version;
  plan: DayPlan;
  /** -1 — разминка, дальше индекс упражнения */
  idx: number;
  setNo: number;
  phase: 'warmup' | 'set' | 'hold' | 'log' | 'rest' | 'done' | 'cool';
  /** Какое движение разминки или заминки сейчас */
  moveIdx?: number;
  /** Конец таймера движения разминки (старое имя поля) */
  warmEnd?: number;
  restEnd?: number;
  /** Сколько длится текущий отдых — для круга */
  restTotal?: number;
  /** Начало удержания; первые секунды — отсчёт */
  holdStart?: number;
  /** Боковая планка: какой бок сейчас и сколько продержался на первом */
  side?: 1 | 2;
  firstSide?: number;
  /** Тренировка закончена и сохранена */
  endedAt?: number;
  coolDone?: boolean;
  entries: EntryLog[];
  skipped: ExId[];
  draftReps?: number;
  draftKg?: number | null;
}

export interface Meta {
  key: string;
  value: unknown;
}

class PodhodDB extends Dexie {
  settings!: Table<Settings, string>;
  workouts!: Table<WorkoutLog, number>;
  plans!: Table<PlanEvent, number>;
  foods!: Table<FoodEntry, number>;
  places!: Table<Place, string>;
  products!: Table<Product, string>;
  walks!: Table<Walk, number>;
  own!: Table<OwnLog, number>;
  pains!: Table<Pain, number>;
  tests!: Table<StrengthTest, number>;
  measures!: Table<Measure, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super('podhod');
    this.version(1).stores({
      settings: 'key',
      workouts: '++id, date',
      plans: '++id, date',
      foods: '++id, date',
      places: 'id',
      products: 'id',
      walks: '++id, date',
      pains: '++id, date',
      tests: '++id, date',
      measures: '++id, date',
      meta: 'key',
    });
    // Своё: то, что сделано сверх плана.
    this.version(2).stores({ own: '++id, date' });
    this.on('populate', (tx) => {
      tx.table('places').bulkAdd(SEED_PLACES);
      tx.table('products').bulkAdd(SEED_PRODUCTS);
    });
  }
}

export const db = new PodhodDB();

export async function getActive(): Promise<ActiveSession | null> {
  const m = await db.meta.get('active');
  return (m?.value as ActiveSession) ?? null;
}

export const setActive = (s: ActiveSession | null) =>
  s ? db.meta.put({ key: 'active', value: s }) : db.meta.delete('active');

export async function updateSettings(patch: Partial<Settings>) {
  await db.settings.update('me', patch);
}

/** Просим браузер не удалять данные при нехватке места. */
export async function askPersist(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
