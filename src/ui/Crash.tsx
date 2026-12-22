// Если экран сломался: не белая страница, а две понятные кнопки. Записи при этом целы.
import { Component, type ReactNode } from 'react';
import { getActive, setActive } from '../db/db';
import { yerevanNow } from '../logic/dates';
import { exportFromDb } from './Backup';
import { finishSession } from './Workout';
import { saveFile } from './kit';
import { backupFileName } from '../logic/backup';

const KEY = 'podhod-crash';

async function reopen() {
  // Сломалось второй раз подряд — возможно, дело в незаконченной тренировке. Сохраняем её и закрываем.
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    sessionStorage.setItem(KEY, String(Date.now()));
    if (Date.now() - last < 60_000) {
      const a = await getActive();
      if (a) await finishSession(a).catch(async () => {
          await setActive(null);
        });
    }
  } catch {
    /* всё равно открываем заново */
  }
  location.reload();
}

export class Crash extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="screen">
        <div className="topbar">
          <h1>Что-то сломалось</h1>
        </div>
        <div className="card">
          <p>Твои записи на месте. Открой приложение заново. Если не поможет, сохрани копию.</p>
          <button className="btn primary block" onClick={() => void reopen()}>
            Открыть заново
          </button>
          <button
            className="btn block"
            onClick={() =>
              void exportFromDb()
                .then((b) => saveFile(backupFileName(yerevanNow().ymd), JSON.stringify(b), 'application/json'))
                .catch(() => {})
            }
          >
            Сохранить копию
          </button>
        </div>
      </div>
    );
  }
}
