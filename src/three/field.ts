// Лепка из «глины»: форма задаётся функцией расстояния, мягко склеенной из простых тел,
// а потом превращается в сетку. Так сделаны голова, кисти и стопы — там, где нужны
// плавные переходы: нос в щёку, палец в ладонь.
export type Field = (x: number, y: number, z: number) => number;

/** Мягкое объединение: чем больше k, тем шире переход. */
export function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
/** Мягко вырезать b из a. */
export const cut = (a: number, b: number, k: number) => -smin(-a, b, k);

export function ell(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const a = x / rx;
  const b = y / ry;
  const c = z / rz;
  const k0 = Math.sqrt(a * a + b * b + c * c);
  const k1 = Math.sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

type P = readonly [number, number, number];

/** Капсула от a до b, радиус меняется от ra к rb. */
export function cone(x: number, y: number, z: number, a: P, b: P, ra: number, rb: number): number {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1e-9)));
  const dx = px - bx * t;
  const dy = py - by * t;
  const dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
}

export interface Shell {
  pos: Float32Array;
  nrm: Float32Array;
  idx: number[];
}

/**
 * Сетка по функции расстояния (surface nets): вершина в каждой ячейке, через которую проходит поверхность,
 * потом вершины подтягиваются точно на поверхность. mirror — форма симметрична по x, считаем половину.
 */
export function shell(f: Field, lo: P, hi: P, res: number, mirror = false): Shell {
  const nx0 = Math.ceil((hi[0] - lo[0]) / res) + 1;
  // Для зеркальной формы сетка симметрична относительно x = 0.
  const nx = mirror ? 2 * Math.ceil(hi[0] / res) + 1 : nx0;
  const x0 = mirror ? -Math.ceil(hi[0] / res) * res : lo[0];
  const ny = Math.ceil((hi[1] - lo[1]) / res) + 1;
  const nz = Math.ceil((hi[2] - lo[2]) / res) + 1;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz);
  const iFrom = mirror ? (nx - 1) / 2 : 0;
  // Блоками: далеко от поверхности функцию в каждой точке не считаем.
  const BL = 5;
  const far = BL * res * 0.87 * 1.7;
  for (let k0 = 0; k0 < nz; k0 += BL) {
    for (let j0 = 0; j0 < ny; j0 += BL) {
      for (let i0 = iFrom; i0 < nx; i0 += BL) {
        const c = f(x0 + (i0 + BL / 2) * res, lo[1] + (j0 + BL / 2) * res, lo[2] + (k0 + BL / 2) * res);
        const skip = Math.abs(c) > far;
        for (let k = k0; k < Math.min(nz, k0 + BL); k++) {
          for (let j = j0; j < Math.min(ny, j0 + BL); j++) {
            for (let i = i0; i < Math.min(nx, i0 + BL); i++) {
              const v = skip ? c : f(x0 + i * res, lo[1] + j * res, lo[2] + k * res);
              val[at(i, j, k)] = v;
              if (mirror) val[at(nx - 1 - i, j, k)] = v;
            }
          }
        }
      }
    }
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pts: number[] = [];
  const CX = [0, 1, 0, 1, 0, 1, 0, 1];
  const CY = [0, 0, 1, 1, 0, 0, 1, 1];
  const CZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let neg = 0;
        for (let c = 0; c < 8; c++) {
          cv[c] = val[at(i + CX[c], j + CY[c], k + CZ[c])];
          if (cv[c] < 0) neg++;
        }
        if (neg === 0 || neg === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of E) {
          if (cv[a] < 0 === cv[b] < 0) continue;
          const t = cv[a] / (cv[a] - cv[b]);
          sx += CX[a] + (CX[b] - CX[a]) * t;
          sy += CY[a] + (CY[b] - CY[a]) * t;
          sz += CZ[a] + (CZ[b] - CZ[a]) * t;
          n++;
        }
        vid[at(i, j, k)] = pts.length / 3;
        pts.push(x0 + (i + sx / n) * res, lo[1] + (j + sy / n) * res, lo[2] + (k + sz / n) * res);
      }
    }
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const s = val[at(i, j, k)] < 0;
        if (s !== val[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
        if (s !== val[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
        if (s !== val[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
      }
    }
  }
  const pos = new Float32Array(pts);
  const nrm = new Float32Array(pts.length);
  const e = res * 0.3;
  for (let v = 0; v < pos.length; v += 3) {
    let gx = 0;
    let gy = 0;
    let gz = 0;
    for (let it = 0; it < 3; it++) {
      const x = pos[v];
      const y = pos[v + 1];
      const z = pos[v + 2];
      gx = (f(x + e, y, z) - f(x - e, y, z)) / (2 * e);
      gy = (f(x, y + e, z) - f(x, y - e, z)) / (2 * e);
      gz = (f(x, y, z + e) - f(x, y, z - e)) / (2 * e);
      if (it === 2) break;
      const g2 = Math.max(0.2, gx * gx + gy * gy + gz * gz);
      const d = Math.max(-res * 0.6, Math.min(res * 0.6, f(x, y, z))) / g2;
      pos[v] -= gx * d;
      pos[v + 1] -= gy * d;
      pos[v + 2] -= gz * d;
    }
    const l = Math.hypot(gx, gy, gz) || 1;
    nrm[v] = gx / l;
    nrm[v + 1] = gy / l;
    nrm[v + 2] = gz / l;
  }
  return { pos, nrm, idx };
}
