import type { Settings } from '../db/db';
import type { LocalNow } from '../logic/dates';
import type { AppData } from './data';

export function Progress(_: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  return <div className="screen"><div className="topbar"><h1>Прогресс</h1></div></div>;
}
