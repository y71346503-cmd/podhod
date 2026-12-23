import { useEffect, useState } from 'react';
import { Eat } from './ui/Eat';
import { Icon } from './ui/kit';
import { Onboarding } from './ui/Onboarding';
import { Progress } from './ui/Progress';
import { SettingsSheet } from './ui/SettingsSheet';
import { Today } from './ui/Today';
import { finishSession, Workout } from './ui/Workout';
import { isStale } from './logic/session';
import { useAppData } from './ui/data';
import { setVoice, useYerevan } from './ui/device';

type Tab = 'today' | 'eat' | 'progress';
const TABS: { id: Tab; label: string; icon: 'today' | 'eat' | 'progress' }[] = [
  { id: 'today', label: 'Сегодня', icon: 'today' },
  { id: 'eat', label: 'Поесть', icon: 'eat' },
  { id: 'progress', label: 'Прогресс', icon: 'progress' },
];

export function App() {
  const data = useAppData();
  const now = useYerevan();
  const [tab, setTab] = useState<Tab>('today');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Забытую со вчера тренировку сохраняем тем днём и закрываем. Ту, что идёт через полночь, не трогаем.
  const active = data?.active ?? null;
  const stale = !!active && isStale(active, now.ymd, Date.now());
  useEffect(() => {
    if (active && stale) void finishSession(active);
  }, [active, stale]);

  // Выключил голос — молчит везде: и в тренировке, и в тесте с камерой, и в скане.
  const voice = data?.settings?.voice !== false;
  useEffect(() => setVoice(voice), [voice]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  if (!data) return null;
  if (!data.settings) return <Onboarding />;
  const settings = data.settings;
  const openSettings = () => setSettingsOpen(true);

  return (
    <>
      <div inert={!!active && !stale}>
        <main>
          {tab === 'today' && <Today data={data} settings={settings} now={now} onSettings={openSettings} />}
          {tab === 'eat' && <Eat data={data} settings={settings} now={now} onSettings={openSettings} />}
          {tab === 'progress' && <Progress data={data} settings={settings} now={now} onSettings={openSettings} />}
        </main>
        <div className="tabbar">
          <nav aria-label="Разделы">
            {TABS.map((t) => (
              <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
                <Icon name={t.icon} />
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        {settingsOpen && <SettingsSheet data={data} settings={settings} now={now} onClose={() => setSettingsOpen(false)} />}
      </div>
      {active && !stale && <Workout key={active.startedAt} session={active} />}
    </>
  );
}
