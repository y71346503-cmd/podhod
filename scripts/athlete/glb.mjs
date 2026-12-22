// Чтение ecorche.glb: по одной сетке на мышцу или кость, в метрах.
import { readFileSync } from 'node:fs';

export function readParts(path) {
  const b = readFileSync(path);
  if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error('это не glb');
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const view = (i) => {
    const a = j.accessors[i];
    const v = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const [size, rd] = { 5120: [1, 'readInt8'], 5121: [1, 'readUInt8'], 5122: [2, 'readInt16LE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'] }[a.componentType];
    const st = v.byteStride ?? size * n;
    const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin[rd](o + k * st + c * size);
    return out;
  };
  const parts = [];
  for (const n of j.nodes) {
    if (n.mesh === undefined) continue;
    const pr = j.meshes[n.mesh].primitives[0];
    const e = n.extras ?? {};
    const col = view(pr.attributes.COLOR_0);
    const pos = view(pr.attributes.POSITION).map((x) => x / 1e4);
    const nv = pos.length / 3;
    // Насколько это мышца, а не сухожилие: мышца в исходнике красная, сухожилие почти белое.
    const belly = new Float64Array(nv);
    for (let i = 0; i < nv; i++) belly[i] = Math.min(1, Math.max(0, (0.86 - col[i * 4 + 1] / Math.max(1, col[i * 4])) / 0.3));
    parts.push({ name: e.name ?? n.name, layer: e.layer, side: e.side, tissue: e.tissue, pos, belly, idx: Uint32Array.from(view(pr.indices)) });
  }
  return parts;
}
