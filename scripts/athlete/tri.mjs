// Ближайшая точка треугольника: [квадрат расстояния, три барицентрических веса].
const R = [0, 0, 0, 0];
const ret = (T, a, x, y, z, u, v, w) => {
  const dx = x - (T[a] * u + T[a + 3] * v + T[a + 6] * w);
  const dy = y - (T[a + 1] * u + T[a + 4] * v + T[a + 7] * w);
  const dz = z - (T[a + 2] * u + T[a + 5] * v + T[a + 8] * w);
  R[0] = dx * dx + dy * dy + dz * dz;
  R[1] = u;
  R[2] = v;
  R[3] = w;
  return R;
};
export function closest(T, a, x, y, z) {
  const abx = T[a + 3] - T[a], aby = T[a + 4] - T[a + 1], abz = T[a + 5] - T[a + 2];
  const acx = T[a + 6] - T[a], acy = T[a + 7] - T[a + 1], acz = T[a + 8] - T[a + 2];
  const apx = x - T[a], apy = y - T[a + 1], apz = z - T[a + 2];
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return ret(T, a, x, y, z, 1, 0, 0);
  const bpx = x - T[a + 3], bpy = y - T[a + 4], bpz = z - T[a + 5];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return ret(T, a, x, y, z, 0, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return ret(T, a, x, y, z, 1 - v, v, 0);
  }
  const cpx = x - T[a + 6], cpy = y - T[a + 7], cpz = z - T[a + 8];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return ret(T, a, x, y, z, 0, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return ret(T, a, x, y, z, 1 - w, 0, w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return ret(T, a, x, y, z, 0, 1 - w, w);
  }
  const s = 1 / (va + vb + vc);
  return ret(T, a, x, y, z, 1 - vb * s - vc * s, vb * s, vc * s);
}
