// Работа с сетками: сглаживание грубых мышц, поверхность из поля, границы мышц.
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

/** Склеить точки с одинаковым местом. Возвращает номер склейки для каждой точки и их число. */
export function weld(pos, eps = 1e-5) {
  const map = new Map();
  const id = new Uint32Array(pos.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = `${Math.round(pos[i * 3] / eps)},${Math.round(pos[i * 3 + 1] / eps)},${Math.round(pos[i * 3 + 2] / eps)}`;
    let n = map.get(k);
    if (n === undefined) map.set(k, (n = map.size));
    id[i] = n;
  }
  return { id, n: map.size };
}

/** Нормали в точках: среднее соседних граней по углу. */
export function normals(pos, idx) {
  const { id, n } = weld(pos);
  const acc = new Float64Array(n * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    const p = v.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    const u = [0, 1, 2].map((c) => p[1][c] - p[0][c]);
    const w = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...f);
    if (l < 1e-14) continue;
    for (let k = 0; k < 3; k++) {
      const a = [0, 1, 2].map((c) => p[(k + 1) % 3][c] - p[k][c]);
      const b = [0, 1, 2].map((c) => p[(k + 2) % 3][c] - p[k][c]);
      const cs = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
      const g = Math.acos(Math.min(1, Math.max(-1, cs))) / l;
      const q = id[v[k]] * 3;
      for (let c = 0; c < 3; c++) acc[q + c] += f[c] * g;
    }
  }
  const out = new Float64Array(pos.length);
  for (let i = 0; i < id.length; i++) {
    const q = id[i] * 3;
    const l = Math.hypot(acc[q], acc[q + 1], acc[q + 2]) || 1;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = acc[q + c] / l;
  }
  return out;
}

/** Изогнутые треугольники (PN): грубая мышца становится гладкой. attr — остальные данные точки, тянутся линейно. */
export function smoothTris(pos, nrm, attrs, idx, size, emit) {
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const N = (i) => [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
  const lerp = (A, s) => A[0].map((_, c) => s.reduce((a, w, k) => a + w * A[k][c], 0));
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    const p = v.map(P);
    const n = v.map(N);
    const e = Math.max(...[0, 1, 2].map((k) => Math.hypot(...p[k].map((x, c) => x - p[(k + 1) % 3][c]))));
    const L = Math.min(8, Math.max(1, Math.ceil(e / size)));
    const at = v.map((i) => attrs(i));
    if (L === 1) {
      emit(p, at);
      continue;
    }
    // Контрольные точки: на рёбрах прижимаются к касательным плоскостям.
    const ed = (i, j) => {
      const w = p[j].reduce((s, x, c) => s + (x - p[i][c]) * n[i][c], 0);
      return p[i].map((x, c) => (2 * x + p[j][c] - w * n[i][c]) / 3);
    };
    const b = { 210: ed(0, 1), 120: ed(1, 0), '021': ed(1, 2), '012': ed(2, 1), 102: ed(2, 0), 201: ed(0, 2) };
    const E = [0, 1, 2].map((c) => (b[210][c] + b[120][c] + b['021'][c] + b['012'][c] + b[102][c] + b[201][c]) / 6);
    const V = [0, 1, 2].map((c) => (p[0][c] + p[1][c] + p[2][c]) / 3);
    const m = E.map((x, c) => x + (x - V[c]) / 2);
    const at3 = (i, j) => {
      const u = i / L;
      const w = j / L;
      const s = 1 - u - w;
      return [
        [0, 1, 2].map((c) => p[0][c] * s ** 3 + p[1][c] * u ** 3 + p[2][c] * w ** 3 + 3 * (b[210][c] * s * s * u + b[120][c] * s * u * u + b['021'][c] * u * u * w + b['012'][c] * u * w * w + b[102][c] * s * w * w + b[201][c] * s * s * w) + 6 * m[c] * s * u * w),
        lerp(at, [s, u, w]),
      ];
    };
    const row = [];
    for (let i = 0; i <= L; i++) row.push(Array.from({ length: L - i + 1 }, (_, j) => at3(i, j)));
    const out = (A, B, C) => emit([A[0], B[0], C[0]], [A[1], B[1], C[1]]);
    for (let i = 0; i < L; i++)
      for (let j = 0; j < L - i; j++) {
        out(row[i][j], row[i + 1][j], row[i][j + 1]);
        if (i + j < L - 1) out(row[i + 1][j], row[i + 1][j + 1], row[i][j + 1]);
      }
  }
}

/** Поверхность поля f = 0 (f > 0 внутри) для узлов i ≥ i0. Узел i0 лежит ровно на середине тела. */
export function surface(f, g, i0) {
  const { nx, ny, nz, h, x0, y0, z0 } = g;
  const at = (i, j, k) => i + nx * (k + nz * j);
  const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const verts = new Map();
  const pos = [];
  const idx = [];
  const val = new Float64Array(8);
  for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) for (let i = i0; i < nx - 1; i++) {
    let c = 0;
    for (let q = 0; q < 8; q++) {
      val[q] = f[at(i + C[q][0], j + C[q][1], k + C[q][2])];
      if (val[q] < 0) c |= 1 << q;
    }
    if (!edgeTable[c]) continue;
    const ids = [];
    for (let e = 0; e < 12; e++) {
      if (!(edgeTable[c] & (1 << e))) continue;
      const [a, b] = E[e];
      const pa = at(i + C[a][0], j + C[a][1], k + C[a][2]);
      const pb = at(i + C[b][0], j + C[b][1], k + C[b][2]);
      const key = pa < pb ? pa * 4 + (pb - pa === 1 ? 0 : pb - pa === nx ? 1 : 2) : pb * 4 + (pa - pb === 1 ? 0 : pa - pb === nx ? 1 : 2);
      let n = verts.get(key);
      if (n === undefined) {
        const t = Math.min(0.97, Math.max(0.03, val[a] / (val[a] - val[b])));
        const w = [0, 1, 2].map((d) => C[a][d] + t * (C[b][d] - C[a][d]));
        n = pos.length / 3;
        pos.push(x0 + (i + w[0]) * h, y0 + (j + w[1]) * h, z0 + (k + w[2]) * h);
        verts.set(key, n);
      }
      ids[e] = n;
    }
    for (let t = c * 16; triTable[t] !== -1; t += 3) idx.push(ids[triTable[t]], ids[triTable[t + 1]], ids[triTable[t + 2]]);
  }
  // Наружу: проверяем знак объёма.
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}

/** Соседи каждой точки. */
export function neighbours(idx, n) {
  const N = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      N[idx[t + k]].add(idx[t + ((k + 1) % 3)]);
      N[idx[t + k]].add(idx[t + ((k + 2) % 3)]);
    }
  return N.map((s) => [...s]);
}

/** Оставить только большие куски: мелкие пузыри внутри и вокруг не нужны. */
export function bigPieces(idx, n, keep) {
  const p = Uint32Array.from({ length: n }, (_, i) => i);
  const root = (i) => {
    while (p[i] !== i) i = p[i] = p[p[i]];
    return i;
  };
  for (let t = 0; t < idx.length; t += 3) {
    p[root(idx[t])] = root(idx[t + 1]);
    p[root(idx[t])] = root(idx[t + 2]);
  }
  const size = new Map();
  for (let t = 0; t < idx.length; t += 3) size.set(root(idx[t]), (size.get(root(idx[t])) ?? 0) + 1);
  const big = [...size].sort((a, b) => b[1] - a[1]);
  const ok = new Set(big.slice(0, keep).map((x) => x[0]));
  const out = [];
  for (let t = 0; t < idx.length; t += 3) if (ok.has(root(idx[t]))) out.push(idx[t], idx[t + 1], idx[t + 2]);
  return { idx: Uint32Array.from(out), sizes: big.map((x) => x[1]).slice(0, 8) };
}

/**
 * Разрезать треугольники по границам мышц. score[v] — Map(мышца → вес).
 * Возвращает точки (место + мышца) и треугольники, каждый целиком внутри одной мышцы.
 */
export function cut(pos, idx, score) {
  const label = score.map((m) => {
    let b = -1;
    let bw = -1;
    for (const [k, w] of m) if (w > bw || (w === bw && k < b)) [b, bw] = [k, w];
    return b;
  });
  const P = [...pos];
  const cuts = new Map();
  const n = pos.length / 3;
  const edge = (a, b) => {
    const key = a < b ? a * n + b : b * n + a;
    let v = cuts.get(key);
    if (v !== undefined) return v;
    const [i, j] = a < b ? [a, b] : [b, a];
    const d = (q) => (score[q].get(label[i]) ?? 0) - (score[q].get(label[j]) ?? 0);
    const di = d(i);
    const dj = d(j);
    let t = di - dj > 1e-9 ? di / (di - dj) : 0.5;
    t = Math.min(0.88, Math.max(0.12, t));
    v = P.length / 3;
    for (let c = 0; c < 3; c++) P.push(pos[i * 3 + c] + t * (pos[j * 3 + c] - pos[i * 3 + c]));
    cuts.set(key, v);
    return v;
  };
  const ids = new Map();
  const at = [];
  const lab = [];
  const out = [];
  const vert = (p, l) => {
    const k = p * 4096 + l;
    let v = ids.get(k);
    if (v === undefined) {
      ids.set(k, (v = at.length));
      at.push(p);
      lab.push(l);
    }
    return v;
  };
  const tri = (a, b, c, l) => out.push(vert(a, l), vert(b, l), vert(c, l));
  for (let t = 0; t < idx.length; t += 3) {
    let v = [idx[t], idx[t + 1], idx[t + 2]];
    let l = v.map((i) => label[i]);
    if (l[0] === l[1] && l[1] === l[2]) {
      tri(...v, l[0]);
      continue;
    }
    if (l[0] !== l[1] && l[1] !== l[2] && l[0] !== l[2]) {
      const e = [edge(v[0], v[1]), edge(v[1], v[2]), edge(v[2], v[0])];
      const m = P.length / 3;
      for (let c = 0; c < 3; c++) P.push((P[e[0] * 3 + c] + P[e[1] * 3 + c] + P[e[2] * 3 + c]) / 3);
      for (let k = 0; k < 3; k++) {
        tri(v[k], e[k], m, l[k]);
        tri(v[k], m, e[(k + 2) % 3], l[k]);
      }
      continue;
    }
    // Одна точка отличается: ставим её первой.
    const k = l[0] === l[1] ? 2 : l[1] === l[2] ? 0 : 1;
    v = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]];
    l = [l[k], l[(k + 1) % 3]];
    const a = edge(v[0], v[1]);
    const b = edge(v[0], v[2]);
    tri(v[0], a, b, l[0]);
    tri(a, v[1], v[2], l[1]);
    tri(a, v[2], b, l[1]);
  }
  return { P: Float64Array.from(P), at: Uint32Array.from(at), lab, idx: Uint32Array.from(out) };
}
