// Фоновый поток: собирает тело, пока приложение остаётся отзывчивым.
import { buildAnatomy } from './anatomy';

const A = buildAnatomy();
const buffers = Object.values(A).flatMap((g) => [g.pos, g.nrm, g.code, g.fx, g.idx, g.bones, g.weights].flatMap((x) => (x ? [x.buffer] : [])));
(self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(A, buffers);
