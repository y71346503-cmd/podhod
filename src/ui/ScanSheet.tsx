// Скан тела: камера сама ведёт по трём позам и меряет в сантиметрах. Снимки не сохраняются, остаются только пять чисел.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MB, cameraSaved } from '../camera/files';
import { useCamera, type Facing, type Shown } from '../camera/useCamera';
import type { Frame } from '../camera/engine';
import { db, updateSettings, type Settings } from '../db/db';
import { complete, measure, PART_RU, PARTS, poseHint, SHOTS, STAGE_SAY, STAGES, TILT_MAX, widthsOf, type ScanResult, type Stage, type Widths } from '../logic/pose/scan';
import { scanPair, type Measure } from '../logic/report';
import { CameraBox, drawBody, drawRulers } from './CameraView';
import { beep, hush, keepAwake, letSleep, speak, unlockAudio, unlockVoice, watchTilt } from './device';
import { NumberInput, Sheet, useLock, useToast } from './kit';

const HOLD_MS = 900;
const SAY_MS = 6000;
export const SCAN_NOTE = 'Камера может ошибиться на 2–3 см, а в свободной одежде и больше. Смотри на разницу между сканами за пару месяцев, а не на само число.';

const cm = (n: number) => String(n).replace('.', ',');
const empty = (): Record<Stage, Widths[]> => ({ open: [], down: [], side: [] });

export function ScanRows({ measures, now }: { measures: Measure[]; now?: ScanResult }) {
  return (
    <div className="stack">
      {PARTS.map((k) => {
        const p = scanPair(now ? [...measures, { date: '', scan: now }] : measures, k);
        if (!p) return null;
        return (
          <div className="row between" key={k}>
            <span>{PART_RU[k]}</span>
            <span className="num">
              {p.was != null ? `${cm(p.was)} → ` : ''}
              {cm(p.now)} см
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ScanSheet({ settings, measures, today, onClose }: { settings: Settings; measures: Measure[]; today: string; onClose: () => void }) {
  const toast = useToast();
  const lock = useLock();
  const [height, setHeight] = useState<number | null>(settings.heightCm ?? null);
  const heightOk = height != null && height >= 120 && height <= 230;
  const [saved, setSaved] = useState(true);
  const [facing, setFacing] = useState<Facing>('user');
  const [stage, setStage] = useState<Stage>('open');
  const [taken, setTaken] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [res, setRes] = useState<ScanResult | null>(null);
  const [failed, setFailed] = useState(false);

  const canvas = useRef<HTMLCanvasElement>(null);
  const shots = useRef(empty());
  const at = useRef<{ stage: number; okFrom: number; saidAt: number; done: boolean; begun: boolean }>({ stage: 0, okFrom: 0, saidAt: 0, done: false, begun: false });
  const tilt = useRef<number | null>(null);
  const offTilt = useRef<() => void>(() => {});

  useEffect(() => {
    void cameraSaved().then(setSaved);
    return () => {
      offTilt.current();
      letSleep();
      hush();
    };
  }, []);

  const reset = useCallback(() => {
    shots.current = empty();
    at.current = { stage: 0, okFrom: 0, saidAt: 0, done: false, begun: false };
    setStage('open');
    setTaken(0);
    setHint(null);
    setRes(null);
    setFailed(false);
  }, []);

  function onFrame(f: Frame | null, now: number, shown: Shown) {
    const a = at.current;
    if (a.done || height == null) return;
    const st = STAGES[a.stage];
    if (!a.begun) {
      a.begun = true;
      a.saidAt = now;
      speak(STAGE_SAY[st]);
    }
    const pitch = tilt.current == null ? 0 : facing === 'user' ? tilt.current : -tilt.current;
    const bad = Math.abs(pitch) > TILT_MAX ? 'Поставь телефон ровнее' : poseHint(f, st, shown.aspect);
    drawBody(canvas.current, f, !bad);
    setHint(bad);
    if (bad || !f?.mask) {
      a.okFrom = 0;
      if (bad && now - a.saidAt > SAY_MS) {
        a.saidAt = now;
        speak(bad);
      }
      return;
    }
    if (!a.okFrom) {
      a.okFrom = now;
      if (!shots.current[st].length) {
        a.saidAt = now;
        speak('Замри.');
      }
    }
    if (now - a.okFrom < HOLD_MS) return;
    const w = widthsOf({ mask: f.mask, points: f.points, pitch }, st, height);
    if (!complete(w, st)) return;
    const { w: mw, h: mh } = f.mask;
    drawRulers(canvas.current, Object.values(w).map(({ line: [p, q] }) => [p[0] / mw, p[1] / mh, q[0] / mw, q[1] / mh]));
    const list = shots.current[st];
    list.push(w);
    setTaken(list.length);
    if (list.length < SHOTS) return;
    beep();
    if (a.stage < STAGES.length - 1) {
      a.stage++;
      a.okFrom = 0;
      a.saidAt = now;
      setStage(STAGES[a.stage]);
      setTaken(0);
      speak(STAGE_SAY[STAGES[a.stage]]);
      return;
    }
    a.done = true;
    const r = measure(shots.current);
    cam.stop();
    letSleep();
    setRes(r);
    setFailed(!r);
    speak(r ? 'Готово. Можно подойти.' : 'Не получилось измерить. Попробуй ещё раз.');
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
    toast({ text: 'Записал скан' });
    onClose();
  }

  const step = STAGES.indexOf(stage);
  return (
    <Sheet title="Скан камерой" onClose={onClose} full>
      {res ? (
        <>
          <div className="card">
            <ScanRows measures={measures.filter((m) => m.date !== today)} now={res} />
          </div>
          <p className="note">{SCAN_NOTE}</p>
          <p className="small">Снимков нет: сохранятся только эти числа.</p>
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
            aspect={cam.aspect}
            facing={facing}
            onFlip={flip}
            onStart={() => void begin()}
            startLabel="Начать"
            startOff={!heightOk}
            intro={
              <>
                <p className="title">Три позы, полминуты — и пять размеров в сантиметрах</p>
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
              <span>Поза {step + 1} из 3</span>
              <div className="cam-dots" aria-hidden="true">
                {Array.from({ length: SHOTS }, (_, i) => (
                  <i key={i} className={i < taken ? 'on' : ''} />
                ))}
              </div>
            </div>
            <p className={`cam-say${hint ? '' : ' hint'}`} role="status">{hint ?? 'Замри'}</p>
          </CameraBox>
          {cam.state.s === 'live' && <p className="center">{STAGE_SAY[stage]}</p>}
        </>
      )}
    </Sheet>
  );
}
