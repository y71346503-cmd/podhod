// Скан тела: камера сама ведёт по двум позам, меряет в сантиметрах и лепит 3D-фигуру. Снимки не сохраняются, остаются только размеры.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAMERA_MB, cameraSaved } from '../camera/files';
import { useCamera, type Facing, type Shown } from '../camera/useCamera';
import { openPose, type Frame } from '../camera/engine';
import { db, updateSettings, type Settings } from '../db/db';
import { complete, linesOf, measure, PART_RU, PARTS, poseHint, SHOTS, STAGE_SAY, STAGES, Stillness, TILT_MAX, widthsOf, type Scan, type ScanResult, type Stage, type Widths } from '../logic/pose/scan';
import { scanPair, type Measure } from '../logic/report';
import { CameraBox, drawBody, drawRulers } from './CameraView';
import { beep, hush, keepAwake, letSleep, speak, unlockAudio, unlockVoice, watchTilt } from './device';
import { Body3D, bodyShape } from './Body';
import { NumberInput, Sheet, useLock } from './kit';

const SAY_MS = 5000;
export const SCAN_NOTE = 'Камера может ошибиться на 2–3 см, а в свободной одежде и больше. Смотри на разницу между сканами за пару месяцев, а не на само число.';

const cm = (n: number) => String(n).replace('.', ',');
const empty = (): Record<Stage, Widths[]> => ({ open: [], side: [] });

export function ScanRows({ measures, now }: { measures: Measure[]; now?: ScanResult }) {
  return (
    <div className="stack">
      {PARTS.map((k) => {
        const p = scanPair(now ? [...measures, { date: '', scan: now }] : measures, k);
        if (!p) return null;
        return (
          <div className="row between" key={k}>
            <span>{PART_RU[k]}</span>
            <span className="num nowrap">
              {p.was != null ? `${cm(p.was)} → ` : ''}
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
  const [stage, setStage] = useState<Stage>('open');
  const [taken, setTaken] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [res, setRes] = useState<Scan | null>(null);
  const [failed, setFailed] = useState(false);

  const canvas = useRef<HTMLCanvasElement>(null);
  const shots = useRef(empty());
  const at = useRef({ stage: 0, saidAt: 0, done: false, begun: false });
  const still = useRef(new Stillness());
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
    shots.current = empty();
    at.current = { stage: 0, saidAt: 0, done: false, begun: false };
    still.current.reset();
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
      still.current.reset();
      if (bad && now - a.saidAt > SAY_MS) {
        a.saidAt = now;
        speak(bad);
      }
      return;
    }
    if (!still.current.step(f.points, now)) return;
    const w = widthsOf({ mask: f.mask, points: f.points, pitch }, st, height);
    if (!complete(w, st)) return;
    const { w: mw, h: mh } = f.mask;
    drawRulers(canvas.current, linesOf(w).map(([p, q]) => [p[0] / mw, p[1] / mh, q[0] / mw, q[1] / mh]));
    const list = shots.current[st];
    list.push(w);
    setTaken(list.length);
    if (list.length < SHOTS) return;
    beep();
    if (a.stage < STAGES.length - 1) {
      a.stage++;
      still.current.reset();
      a.saidAt = now;
      setStage(STAGES[a.stage]);
      setTaken(0);
      speak(STAGE_SAY[STAGES[a.stage]]);
      return;
    }
    a.done = true;
    const r = measure(shots.current, height);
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
    onSaved();
  }

  const step = STAGES.indexOf(stage);
  return (
    <Sheet title="Скан камерой" onClose={onClose} full>
      {res ? (
        <>
          <Body3D shape={bodyShape(res, { ...settings, heightCm: height })} label="Твоя фигура по скану" />
          <p className="small center">Фигура собрана по твоим размерам. Её можно покрутить пальцем.</p>
          <div className="card">
            <ScanRows measures={measures.filter((m) => m.date !== today)} now={res} />
          </div>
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
              <span>Поза {step + 1} из {STAGES.length}</span>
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
