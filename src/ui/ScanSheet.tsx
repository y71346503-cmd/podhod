// Скан тела: камера сама ведёт по двум позам, меряет в сантиметрах и лепит 3D-фигуру. Снимки не сохраняются, остаются только размеры.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MB, cameraSaved } from '../camera/files';
import { useCamera, type Facing, type Shown } from '../camera/useCamera';
import { openPose, type Frame } from '../camera/engine';
import { db, updateSettings, type Settings } from '../db/db';
import { linesOf, measure, PART_RU, PARTS, Scanner, STAGE_RU, STAGE_SAY, STAGES, type Part, type Scan } from '../logic/pose/scan';
import { scanPair, type Measure } from '../logic/report';
import { CameraBox, drawBody, drawRulers } from './CameraView';
import { beep, hush, keepAwake, letSleep, speak, unlockAudio, unlockVoice, watchTilt } from './device';
import { Body3D, bodyShape } from './Body';
import { NumberInput, Sheet, useLock } from './kit';

/** Одну и ту же подсказку повторяем не чаще, новую говорим раньше */
const SAY_MS = 5000;
const NEW_MS = 2200;
export const SCAN_NOTE = 'Камера может ошибиться на 2–3 см, а в свободной одежде и больше. Смотри на разницу между сканами за пару месяцев, а не на само число.';

const cm = (n: number) => String(n).replace('.', ',');
/** «Рука и бедро», «Рука, бедро и голень» */
const partList = (ks: Part[]) => {
  const xs = ks.map((k) => PART_RU[k].split(',')[0].toLowerCase());
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} и ${xs.at(-1)}`;
};

export function ScanRows({ measures, now }: { measures: Measure[]; now?: Scan }) {
  return (
    <div className="stack">
      {PARTS.map((k) => {
        const p = scanPair(now ? [...measures, { date: '', scan: now }] : measures, k);
        if (!p) return null;
        return (
          <div className="row between" key={k}>
            <span>{PART_RU[k]}</span>
            <span className="num nowrap">
              {p.was != null ? `${cm(p.was)} → ` : p.rough ? '≈ ' : ''}
              {cm(p.now)} см
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ScanSheet({ settings, measures, today, onSaved, onClose }: { settings: Settings; measures: Measure[]; today: string; onSaved: () => void; onClose: () => void }) {
  const lock = useLock();
  const [height, setHeight] = useState<number | null>(settings.heightCm ?? null);
  const heightOk = height != null && height >= 120 && height <= 230;
  const [saved, setSaved] = useState(true);
  const [facing, setFacing] = useState<Facing>('user');
  const [index, setIndex] = useState(0);
  /** Сколько скана готово, 0…100 */
  const [done, setDone] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [res, setRes] = useState<Scan | null>(null);
  const [failed, setFailed] = useState(false);

  const canvas = useRef<HTMLCanvasElement>(null);
  const scanner = useRef<Scanner | null>(null);
  const said = useRef({ at: 0, text: '' });
  const tilt = useRef<number | null>(null);
  const offTilt = useRef<() => void>(() => {});

  useEffect(() => {
    void cameraSaved().then((ok) => {
      setSaved(ok);
      // Пока человек читает, распознаватель уже просыпается: после «Начать» ждать не нужно.
      if (ok) void openPose().catch(() => {});
    });
    return () => {
      offTilt.current();
      letSleep();
      hush();
    };
  }, []);

  const reset = useCallback(() => {
    scanner.current = null;
    setIndex(0);
    setDone(0);
    setHint(null);
    setRes(null);
    setFailed(false);
  }, []);

  function say(text: string, now: number) {
    said.current = { at: now, text };
    speak(text);
  }

  function onFrame(f: Frame | null, now: number, shown: Shown) {
    if (height == null || res) return;
    if (!scanner.current) {
      scanner.current = new Scanner(height);
      say(STAGE_SAY.open, now);
    }
    const sc = scanner.current;
    if (sc.index >= STAGES.length) return;
    const pitch = tilt.current == null ? 0 : facing === 'user' ? tilt.current : -tilt.current;
    const step = sc.step(f, now, shown.aspect, pitch);
    drawBody(canvas.current, f, !step.hint);
    if (step.widths && f?.mask) {
      const { w, h } = f.mask;
      drawRulers(canvas.current, linesOf(step.widths).map(([p, q]) => [p[0] / w, p[1] / h, q[0] / w, q[1] / h]));
    }
    setHint(step.hint);
    setDone(Math.round(sc.progress * 100));
    if (step.hint) {
      const wait = now - said.current.at;
      if (wait > SAY_MS || (wait > NEW_MS && step.hint !== said.current.text)) say(step.hint, now);
    }
    if (step.event === 'posed') say('Замри.', now);
    if (step.event === 'stage') {
      beep();
      setIndex(sc.index);
      say(STAGE_SAY[sc.stage], now);
    }
    if (step.event !== 'done') return;
    beep();
    const r = measure(sc.shots, height);
    cam.stop();
    letSleep();
    setRes(r);
    setFailed(!r);
    say(r ? 'Готово. Можно подойти.' : 'Не получилось измерить. Попробуй ещё раз.', now);
  }

  const cam = useCamera(onFrame, { facing, mask: true });

  async function begin() {
    unlockAudio();
    unlockVoice();
    void keepAwake();
    if (heightOk && height !== settings.heightCm) void updateSettings({ heightCm: height });
    reset();
    offTilt.current();
    // Разрешение на датчик наклона iPhone спрашивает только сразу после нажатия, поэтому сначала оно.
    offTilt.current = await watchTilt((v) => (tilt.current = v));
    void cam.start(facing);
  }

  function flip() {
    const next = facing === 'user' ? 'environment' : 'user';
    setFacing(next);
    void cam.start(next);
  }

  async function save() {
    if (!res) return;
    // Скан и замер лентой за один день лежат в одной записи.
    const old = await db.measures.where('date').equals(today).last();
    await db.measures.put({ chest: null, arm: null, ...old, date: today, scan: res });
    onSaved();
  }

  const stage = STAGES[Math.min(index, STAGES.length - 1)];
  return (
    <Sheet title="Скан камерой" onClose={onClose} full>
      {res ? (
        <>
          <Body3D shape={bodyShape(res, { ...settings, heightCm: height })} label="Твоя фигура по скану" />
          <p className="small center">Фигура собрана по твоим размерам. Её можно покрутить пальцем.</p>
          <div className="card">
            <ScanRows measures={measures.filter((m) => m.date !== today)} now={res} />
          </div>
          {res.rough && <p className="note">Примерно вышло: {partList(res.rough)}. Одежда широкая или закрыла просветы. Встань в облегающей, и числа станут точнее.</p>}
          <p className="note">{SCAN_NOTE}</p>
          <p className="small">Снимков нет: сохранятся только размеры.</p>
          <button className="btn primary big block" onClick={() => void lock(save)}>Сохранить</button>
          <button className="btn block" onClick={() => void begin()}>Измерить ещё раз</button>
        </>
      ) : failed ? (
        <>
          <p className="note">Не получилось измерить. Чаще всего мешает свободная одежда, тёмная комната или фон одного цвета с тобой.</p>
          <button className="btn primary big block" onClick={() => void begin()}>Ещё раз</button>
        </>
      ) : (
        <>
          <CameraBox
            video={cam.video}
            canvas={canvas}
            state={cam.state}
            stuck={cam.stuck}
            aspect={cam.aspect}
            facing={facing}
            onFlip={flip}
            onStart={() => void begin()}
            startLabel="Начать"
            startOff={!heightOk}
            intro={
              <>
                <p className="title">Две позы, секунд десять — и твоя 3D-фигура с размерами</p>
                <ul className="cues">
                  <li>Телефон стоит ровно, на высоте пояса, в 2–3 метрах</li>
                  <li>Облегающая одежда: свободная прибавит сантиметры</li>
                  <li>Светло, за спиной нет других людей</li>
                  <li>Дальше веду голосом, подходить к телефону не нужно</li>
                </ul>
                <div className="field">
                  <label htmlFor="scan-h">Твой рост, см</label>
                  <NumberInput id="scan-h" max={999} value={height} onChange={setHeight} placeholder="для масштаба" />
                  {height != null && !heightOk && height > 99 && <span className="small" role="alert">Напиши от 120 до 230 см.</span>}
                </div>
                <p className="small">
                  Снимки не сохраняются и никуда не уходят.
                  {saved ? '' : ` Один раз скачаю ${CAMERA_MB} МБ, лучше через Wi-Fi.`}
                </p>
              </>
            }
          >
            <div className="cam-count scan">
              <b className="num">{done}%</b>
            </div>
          </CameraBox>
          {cam.state.s === 'live' && !cam.stuck && (
            <>
              <div className="scan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={done} aria-label="Готово скана">
                {STAGES.map((st, i) => (
                  <div key={st} className={i === index ? 'now' : ''}>
                    <i>
                      <i style={{ transform: `scaleX(${Math.min(1, Math.max(0, (done / 100) * STAGES.length - i))})` }} />
                    </i>
                    <span className="small">{i < index ? `${STAGE_RU[st]}: готово` : STAGE_RU[st]}</span>
                  </div>
                ))}
              </div>
              <p className={`scan-say${hint ? '' : ' go'}`} role="status">{hint ?? 'Замри, снимаю'}</p>
              <p className="center small scan-pose">{STAGE_SAY[stage]}</p>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
