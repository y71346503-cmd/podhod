import type { Settings } from '../db/db';
import type { LocalNow } from '../logic/dates';
import type { AppData } from './data';

export function Eat(_: { data: AppData; settings: Settings; now: LocalNow; onSettings: () => void }) {
  return <div className="screen"><div className="topbar"><h1>Поесть</h1></div></div>;
}
