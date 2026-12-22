// Настройки за шестерёнкой.
import { useEffect, useState } from 'react';
import { db, updateSettings, type Settings } from '../db/db';
import type { LocalNow } from '../logic/dates';
import type { AppData } from './data';
import { Seg, Sheet, NumberInput, useToast } from './kit';
import { CAMERA_MB, cameraSaved, forgetCamera } from '../camera/files';
import { DayPicker } from './Onboarding';
import { hasRussianVoice, setVoice, speak } from './device';
import { CalendarBlock, BackupBlock } from './Backup';

export function SettingsSheet({ data, settings, now, onClose }: { data: AppData; settings: Settings; now: LocalNow; onClose: () => void }) {
  const [weight, setWeight] = useState<number | null>(settings.weightKg);
  const [confirmReset, setConfirmReset] = useState(false);
  const weightOk = weight != null && weight >= 25 && weight <= 250;

  return (
    <Sheet title="Настройки" onClose={onClose}>
      <div className="card">
        <div className="field">
          <label htmlFor="s-w">Вес, кг</label>
          <NumberInput
            id="s-w"
            decimal
            max={999}
            value={weight}
            onChange={(v) => {
              setWeight(v);
              if (v != null && v >= 25 && v <= 250) void updateSettings({ weightKg: v });
            }}
          />
          {!weightOk && <span className="small" role="alert">Напиши от 25 до 250 кг. Пока действует прежний: {String(settings.weightKg).replace('.', ',')} кг.</span>}
        </div>
        <div className="field">
          <span className="label">Мне уже 18</span>
          <Seg value={settings.adult} label="Мне уже 18" onChange={(v) => void updateSettings({ adult: v })}
            options={[{ value: true, label: 'Да' }, { value: false, label: 'Нет' }]} />
        </div>
      </div>

      <div className="card">
        <span className="label">Дни тренировок</span>
        <DayPicker days={settings.days} onChange={(d) => d.length && void updateSettings({ days: d })} />
        <div className="field">
          <span className="label">Турник</span>
          <Seg value={settings.hasBar} label="Турник" onChange={(v) => void updateSettings({ hasBar: v })}
            options={[{ value: true, label: 'Есть' }, { value: false, label: 'Нет' }]} />
        </div>
        <div className="field">
          <span className="label">Доступ в зал (со второго месяца)</span>
          <Seg value={settings.gym} label="Зал" onChange={(v) => void updateSettings({ gym: v })}
            options={[{ value: true, label: 'Есть' }, { value: false, label: 'Нет' }]} />
        </div>
      </div>

      <div className="card">
        <div className="field">
          <span className="label">Голос тренера на тренировке</span>
          <Seg
            value={settings.voice !== false}
            label="Голос тренера"
            onChange={(v) => {
              void updateSettings({ voice: v });
              setVoice(v);
              if (v) speak('Голос включён.');
            }}
            options={[{ value: true, label: 'Вкл' }, { value: false, label: 'Выкл' }]}
          />
        </div>
        <p className="small">
          {hasRussianVoice() === false
            ? 'На этом телефоне нет русского голоса. Добавь его: Настройки → Универсальный доступ → Устный контент → Голоса → Русский.'
            : 'Называет упражнение, считает «три, два, один» и говорит, когда отдых окончен. Работает без интернета.'}
        </p>
      </div>

      <CameraRow />

      <div className="card">
        <CalendarBlock settings={settings} now={now} />
      </div>
      <div className="card">
        <BackupBlock data={data} settings={settings} now={now} />
      </div>

      <div className="card">
        <p className="small">
          Все записи хранятся только на этом телефоне. Ничего никуда не отправляется. Удалишь приложение без копии — записи пропадут.
        </p>
        <p className="small">
          3D-тело: <a href="https://github.com/Charleeh/ecorche" target="_blank" rel="noreferrer">Écorché</a> по данным BodyParts3D
          (The Database Center for Life Science) и Z-Anatomy, изменено.
          Лицензия <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ru" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>.
        </p>
        <p className="small">
          Камера: <a href="https://ai.google.dev/edge/mediapipe" target="_blank" rel="noreferrer">MediaPipe</a> (Google), отправка статистики убрана.
          Лицензия <a href={`${import.meta.env.BASE_URL}licenses/apache-2.0.txt`} target="_blank" rel="noreferrer">Apache 2.0</a>.
        </p>
        {!confirmReset ? (
          <button className="btn quiet" onClick={() => setConfirmReset(true)}>Стереть всё и начать заново</button>
        ) : (
          <>
            <p><strong>Стереть все тренировки, еду и настройки? Вернуть можно только из копии.</strong></p>
            <div className="row">
              <button className="btn grow" onClick={() => setConfirmReset(false)}>Отмена</button>
              <button
                className="btn grow"
                onClick={async () => {
                  await db.delete();
                  location.reload();
                }}
              >
                Стереть
              </button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Сколько места занимает камера. Пока её не включали, показывать нечего. */
function CameraRow() {
  const toast = useToast();
  const [saved, setSaved] = useState(false);
  useEffect(() => void cameraSaved().then(setSaved), []);
  if (!saved) return null;
  return (
    <div className="card">
      <div className="row between">
        <div>
          <p>Камера</p>
          <p className="small">{CAMERA_MB} МБ на телефоне, работает без интернета</p>
        </div>
        <button
          className="btn quiet"
          onClick={async () => {
            await forgetCamera();
            setSaved(false);
            toast({ text: 'Удалил файлы камеры. Включишь её — скачаются снова.' });
          }}
        >
          Удалить
        </button>
      </div>
    </div>
  );
}
