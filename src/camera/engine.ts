// Распознаватель позы: 33 точки тела и силуэт из кадра видео. Всё считается на телефоне, кадры никуда не уходят и не сохраняются.
import { cameraFiles } from './files';
import type { Point } from '../logic/pose/points';

export interface Frame {
  /** Точки на картинке: x и y от 0 до 1 */
  points: Point[];
  /** Точки в метрах вокруг таза: углы не зависят от ракурса */
  world: Point[];
  /** Силуэт: насколько каждая точка кадра похожа на человека, 0…1 */
  mask?: { data: Float32Array; w: number; h: number };
}

export interface PoseEngine {
  /** null — человека в кадре нет */
  detect(src: HTMLVideoElement | HTMLCanvasElement, at: number, mask?: boolean): Frame | null;
}

/** Самый маленький модуль с SIMD: без него распознаватель не запустится (iPhone с iOS 16.4 и новее умеют). */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
export const poseSupported = () =>
  typeof WebAssembly !== 'undefined' && WebAssembly.validate(SIMD) && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

let engine: Promise<PoseEngine> | null = null;

async function build(progress?: (p: number) => void, signal?: AbortSignal): Promise<PoseEngine> {
  const [files, { PoseLandmarker }] = await Promise.all([cameraFiles(progress, signal), import('@mediapipe/tasks-vision')]);
  const loader = URL.createObjectURL(files.loader);
  const wasm = URL.createObjectURL(files.wasm);
  try {
    const model = new Uint8Array(await files.model.arrayBuffer());
    const lm = await PoseLandmarker.createFromOptions(
      { wasmLoaderPath: loader, wasmBinaryPath: wasm },
      {
        // Процессор, а не видеокарта: на iPhone она у распознавателя ошибается, а процессора хватает.
        baseOptions: { modelAssetBuffer: model, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      },
    );
    let last = 0;
    // У каждого распознавателя своя настройка: новый всегда начинает без силуэта.
    let wantMask = false;
    return {
      detect(src, at, mask = false) {
        if (mask !== wantMask) {
          wantMask = mask;
          void lm.setOptions({ outputSegmentationMasks: mask });
        }
        // Время кадров обязано расти.
        last = Math.max(last + 1, Math.round(at));
        let out: Frame | null = null;
        lm.detectForVideo(src, last, (r) => {
          const p = r.landmarks[0];
          if (!p) return;
          out = { points: p.map(copy), world: r.worldLandmarks[0].map(copy) };
          const m = r.segmentationMasks?.[0];
          if (mask && m) out.mask = { data: m.getAsFloat32Array().slice(), w: m.width, h: m.height };
        });
        return out;
      },
    };
  } finally {
    URL.revokeObjectURL(loader);
    URL.revokeObjectURL(wasm);
  }
}

const copy = (p: { x: number; y: number; z: number; visibility?: number }): Point => ({ x: p.x, y: p.y, z: p.z, v: p.visibility ?? 1 });

/** Распознаватель сломался: в следующий раз собрать заново. */
export const forgetPose = () => {
  engine = null;
};

/** Один распознаватель на всё приложение: собирать его заново долго. */
export function openPose(progress?: (p: number) => void, signal?: AbortSignal): Promise<PoseEngine> {
  engine ??= build(progress, signal);
  engine.catch(() => {
    engine = null;
  });
  return engine;
}
