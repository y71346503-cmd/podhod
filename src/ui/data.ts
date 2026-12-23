import { useLiveQuery } from 'dexie-react-hooks';
import { db, type ActiveSession, type Settings } from '../db/db';
import type { FoodEntry } from '../logic/protein';
import type { OwnLog } from '../logic/own';
import type { Place, Product } from '../logic/places';
import type { Pain, PlanEvent, Profile, StrengthTest, Walk, WorkoutLog } from '../logic/program';
import type { Measure } from '../logic/report';

export interface AppData {
  settings: Settings | null;
  workouts: WorkoutLog[];
  plans: PlanEvent[];
  foods: FoodEntry[];
  places: Place[];
  products: Product[];
  walks: Walk[];
  own: OwnLog[];
  pains: Pain[];
  tests: StrengthTest[];
  measures: Measure[];
  active: ActiveSession | null;
}

export function useAppData(): AppData | undefined {
  return useLiveQuery(async () => {
    const [settings, workouts, plans, foods, places, products, walks, own, pains, tests, measures, active] = await Promise.all([
      db.settings.get('me'),
      db.workouts.toArray(),
      db.plans.toArray(),
      db.foods.toArray(),
      db.places.toArray(),
      db.products.toArray(),
      db.walks.toArray(),
      db.own.toArray(),
      db.pains.toArray(),
      db.tests.orderBy('date').toArray(),
      db.measures.orderBy('date').toArray(),
      db.meta.get('active'),
    ]);
    return {
      settings: settings ?? null,
      workouts,
      plans,
      foods,
      places,
      products,
      walks,
      own,
      pains,
      tests,
      measures,
      active: (active?.value as ActiveSession) ?? null,
    };
  }, []);
}

export const profileOf = (s: Settings): Profile => ({
  startDate: s.startDate,
  hasBar: s.hasBar,
  pauses: s.pauses ?? [],
  initialSteps: s.initialSteps,
  days: s.days,
  gym: s.gym,
});

export const isSick = (s: Settings) => (s.pauses ?? []).some((p) => !p.to);
