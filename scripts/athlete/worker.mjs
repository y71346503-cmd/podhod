// Тяжёлая часть сборки: поле расстояний до мышц. Работает слоями по высоте, несколько потоков сразу.
import { parentPort, workerData } from 'node:worker_threads';
import { closest } from './tri.mjs';

const { g, phi, out, dist, tri, off, rad } = workerData;
const { nx, ny, nz, h, x0, y0, z0 } = g;
const at = (i, j, k) => i + nx * (k + nz * j);

/** Расстояние до ближайшей мышцы минус её накачка. */
function splat(j0, j1) {
  const n = off.length / 3;
  for (let t = 0; t < n; t++) {
    const a = t * 9;
    const o = Math.max(off[t * 3], off[t * 3 + 1], off[t * 3 + 2]);
    const pad = g.r + 2.2 * h + o;
    const lo = (c, z) => Math.ceil((Math.min(tri[a + c], tri[a + c + 3], tri[a + c + 6]) - pad - z) / h);
    const hi = (c, z) => Math.floor((Math.max(tri[a + c], tri[a + c + 3], tri[a + c + 6]) + pad - z) / h);
    const ja = Math.max(j0, lo(1, y0));
    const jb = Math.min(j1 - 1, hi(1, y0));
    if (ja > jb) continue;
    const ia = Math.max(0, lo(0, x0));
    const ib = Math.min(nx - 1, hi(0, x0));
    const ka = Math.max(0, lo(2, z0));
    const kb = Math.min(nz - 1, hi(2, z0));
    // Далеко от плоскости треугольника можно не считать.
    const ux = tri[a + 3] - tri[a], uy = tri[a + 4] - tri[a + 1], uz = tri[a + 5] - tri[a + 2];
    const vx = tri[a + 6] - tri[a], vy = tri[a + 7] - tri[a + 1], vz = tri[a + 8] - tri[a + 2];
    let mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
    const ml = Math.hypot(mx, my, mz) || 1;
    mx /= ml; my /= ml; mz /= ml;
    for (let j = ja; j <= jb; j++) {
      const y = y0 + j * h;
      for (let k = ka; k <= kb; k++) {
        const z = z0 + k * h;
        const base = (y - tri[a + 1]) * my + (z - tri[a + 2]) * mz;
        for (let i = ia; i <= ib; i++) {
          const x = x0 + i * h;
          if (Math.abs(base + (x - tri[a]) * mx) > pad) continue;
          const c = closest(tri, a, x, y, z);
          const d = Math.sqrt(c[0]) - (off[t * 3] * c[1] + off[t * 3 + 1] * c[2] + off[t * 3 + 2] * c[3]);
          const p = at(i, j, k);
          if (d < phi[p]) phi[p] = d;
        }
      }
    }
  }
}

/** «Замыкание»: щели уже двух радиусов зарастают, остальная форма не меняется. */
function close(j0, j1) {
  const R = Math.ceil(g.r / h) + 1;
  const near = [];
  for (let dj = -R; dj <= R; dj++) for (let dk = -R; dk <= R; dk++) for (let di = -R; di <= R; di++) {
    const l = Math.hypot(di, dj, dk) * h;
    if (l <= g.r + 1.8 * h) near.push([di, dj, dk, l, at(di, dj, dk)]);
  }
  near.sort((p, q) => p[3] - q[3]);
  for (let j = Math.max(R, j0); j < Math.min(ny - R, j1); j++) for (let k = R; k < nz - R; k++) for (let i = R; i < nx - R; i++) {
    const p = at(i, j, k);
    if (out[p]) {
      dist[p] = -phi[p];
      continue;
    }
    if (phi[p] > 50) continue;
    const r = rad[j * nx + i];
    let best = 1e9;
    for (const [, , , l, dp] of near) {
      if (l - 1.8 * h > best) break;
      const q = p + dp;
      if (out[q] !== 1) continue;
      const v = l - (phi[q] - r);
      if (v < best) best = v;
    }
    if (best < 1e8) dist[p] = best - r;
  }
}

parentPort.on('message', ({ job, j0, j1 }) => {
  if (job === 'splat') splat(j0, j1);
  if (job === 'close') close(j0, j1);
  parentPort.postMessage('ok');
});
