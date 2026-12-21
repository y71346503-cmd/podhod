import { useEffect, useState } from 'react';
import { Eat } from './ui/Eat';
import { Icon } from './ui/kit';
import { Onboarding } from './ui/Onboarding';
import { Progress } from './ui/Progress';
import { SettingsSheet } from './ui/SettingsSheet';
import { Today } from './ui/Today';
import { finishSession, Workout } from './ui/Workout';
import { useAppData } from './ui/data';
import { useYerevan } from './ui/device';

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

  // Тренировку, начатую в другой день, сохраняем тем днём и закрываем.
  useEffect(() => {
    if (data?.active && data.active.date !== now.ymd) void finishSession(data.active);
  }, [data?.active, now.ymd]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  if (!data) return null;
  if (!data.settings) return <Onboarding />;
  const settings = data.settings;
  const openSettings = () => setSettingsOpen(true);

  return (
    <>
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
      {settingsOpen && <SettingsSheet settings={settings} now={now} onClose={() => setSettingsOpen(false)} />}
      {data.active && data.active.date === now.ymd && <Workout key={data.active.startedAt} session={data.active} />}
    </>
  );
}
