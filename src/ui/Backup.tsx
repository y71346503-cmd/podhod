// Календарь вместо уведомлений и копия данных в файл.
import { useRef, useState } from 'react';
import { db, updateSettings, type Settings } from '../db/db';
import { backupDue, backupFileName, checkBackup, makeBackup, TABLES, type Backup, type TableName } from '../logic/backup';
import { googleCalendarUrl, icsFile } from '../logic/calendar';
import { addDays, formatDay, formatShort, yerevanNow, type LocalNow, type YMD } from '../logic/dates';
import type { AppData } from './data';
import { saveFile, useToast } from './kit';

// ---------- Календарь ----------
export function CalendarBlock({ settings, now }: { settings: Settings; now: LocalNow }) {
  const toast = useToast();
  const time = settings.calTime ?? '17:00';
  const ok = settings.days.length > 0 && /^\d{2}:\d{2}$/.test(time);
  const opt = { days: settings.days, time, from: now.ymd };
  return (
    <div className="stack">
      <h3 className="section-title">Напоминание в календаре</h3>
      <p className="small">Приложение не шлёт уведомлений. Добавь тренировки в календарь, он напомнит за 15 минут.</p>
      <div className="field">
        <label htmlFor="cal-time">Во сколько тренируешься</label>
        <input id="cal-time" className="input" type="time" value={time} onChange={(e) => e.target.value && void updateSettings({ calTime: e.target.value })} />
      </div>
      <a className={`btn block${ok ? '' : ' disabled'}`} href={ok ? googleCalendarUrl(opt) : undefined} target="_blank" rel="noopener noreferrer">
        Добавить в Google Календарь
      </a>
      <button
        className="btn block"
        disabled={!ok}
        onClick={() =>
          void saveFile('podhod-trenirovki.ics', icsFile(opt), 'text/calendar').then((saved) => {
            if (saved) toast({ text: 'Открой файл, чтобы добавить в Календарь.' });
          })
        }
      >
        Файл для Календаря iPhone
      </button>
    </div>
  );
}

// ---------- Копия ----------
/** Из уже загруженных данных, без ожидания: iPhone открывает «Поделиться» только сразу после нажатия. */
function exportFromData(d: AppData): Backup {
  const { active: _active, settings, ...rest } = d;
  return makeBackup({ ...rest, settings: settings ? [settings] : [] });
}

/** Прямо из базы — когда экран сломался и загруженных данных нет. */
export async function exportFromDb(): Promise<Backup> {
  const tables: Partial<Record<TableName, unknown[]>> = {};
  for (const t of TABLES) {
    if (t === 'meta') continue; // незаконченная тренировка в копию не попадает
    tables[t] = await db.table(t).toArray();
  }
  return makeBackup(tables);
}

async function saveBackup(data: AppData, today: YMD): Promise<boolean> {
  const saved = await saveFile(backupFileName(today), JSON.stringify(exportFromData(data)), 'application/json');
  if (saved) await updateSettings({ lastBackupAt: today, backupNagAfter: null });
  return saved;
}

async function restore(b: Backup) {
  const names = TABLES as readonly string[];
  await db.transaction('rw', names.map((n) => db.table(n)), async () => {
    for (const n of TABLES) await db.table(n).clear();
    for (const n of TABLES) {
      const rows = b.tables[n];
      if (rows?.length) await db.table(n).bulkAdd(rows);
    }
  });
}

export function BackupBlock({ data, settings, now }: { data: AppData; settings: Settings; now: LocalNow }) {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    if (!f) return;
    const r = checkBackup(await f.text());
    if (!r.ok) {
      toast({ text: r.error });
      return;
    }
    setPending(r.backup);
  }

  return (
    <div className="stack">
      <h3 className="section-title">Копия данных</h3>
      <p className="small">
        Всё хранится только на этом телефоне. Сохрани копию в «Файлы», чтобы не потерять при смене телефона.
        {settings.lastBackupAt ? ` Последняя копия: ${formatDay(settings.lastBackupAt)}.` : ' Копий пока не было.'}
      </p>
      <button
        className="btn block"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void saveBackup(data, now.ymd)
            .then((ok) => ok && toast({ text: 'Копия сохранена' }))
            .catch(() => toast({ text: 'Не вышло сохранить копию' }))
            .finally(() => setBusy(false));
        }}
      >
        Сохранить копию
      </button>
      <button className="btn block" onClick={() => file.current?.click()}>
        Восстановить
      </button>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {pending && (
        <div className="note stack">
          <p>
            Заменить все данные на копию от <strong>{formatShort(yerevanNow(new Date(pending.exportedAt)).ymd)}</strong>? То, что сейчас в приложении, пропадёт.
          </p>
          <div className="row">
            <button className="btn grow" onClick={() => setPending(null)}>
              Отмена
            </button>
            <button
              className="btn grow outline"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void restore(pending)
                  .then(() => {
                    setPending(null);
                    toast({ text: 'Восстановил из копии' });
                  })
                  .catch(() => toast({ text: 'Не вышло восстановить. Данные не тронуты.' }))
                  .finally(() => setBusy(false));
              }}
            >
              Заменить
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Раз в месяц на «Прогрессе»: без тревоги, можно отложить. */
export function BackupNag({ data, settings, today }: { data: AppData; settings: Settings; today: YMD }) {
  const toast = useToast();
  if (!backupDue(settings, today)) return null;
  return (
    <div className="card">
      <h2>Сохрани копию</h2>
      <p className="small">Данные живут только на телефоне. Раз в месяц сохраняй копию в «Файлы».</p>
      <div className="row">
        <button className="btn grow" onClick={() => void updateSettings({ backupNagAfter: addDays(today, 7) })}>
          Позже
        </button>
        <button
          className="btn grow"
          onClick={() =>
            void saveBackup(data, today)
              .then((ok) => ok && toast({ text: 'Копия сохранена' }))
              .catch(() => toast({ text: 'Не вышло сохранить копию' }))
          }
        >
          Сохранить
        </button>
      </div>
    </div>
  );
}
