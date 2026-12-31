import type { PackedMesh, SourceMesh } from './kernel';

// Measure area after rounding positions to the Float32 values the renderer actually sees.
function degenerate(p: Float32Array, a: number, b: number, c: number): boolean {
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  return x * x + y * y + z * z <= 1e-24;
}

/** Portable counterpart to rust/scene-kernel. Keep arithmetic order identical for reproducible GLBs. */
export function mergeTS(sources: SourceMesh[], vertices: number, indices: number): PackedMesh {
  const pos = new Float32Array(vertices * 3), nrm = new Float32Array(vertices * 3);
  const uv = new Float32Array(vertices * 2), faces = new Uint32Array(indices);
  const remap = new Uint32Array(sources.reduce((max, src) => Math.max(max, src.positions.length / 3), 0));
  let v = 0, i = 0;
  for (let s = 0; s < sources.length; s++) {
    const { positions: p, normals: n, uv: t, matrix: m, indices: ids } = sources[s];
    if (!m.every(Number.isFinite)) throw new RangeError(`Source ${s}: non-finite value`);
    // Columns of the cofactor matrix. Normalizing cancels the determinant's magnitude.
    const ax = m[5] * m[10] - m[6] * m[9], ay = m[6] * m[8] - m[4] * m[10], az = m[4] * m[9] - m[5] * m[8];
    const bx = m[9] * m[2] - m[10] * m[1], by = m[10] * m[0] - m[8] * m[2], bz = m[8] * m[1] - m[9] * m[0];
    const cx = m[1] * m[6] - m[2] * m[5], cy = m[2] * m[4] - m[0] * m[6], cz = m[0] * m[5] - m[1] * m[4];
    const det = m[0] * ax + m[1] * ay + m[2] * az;
    if (!det || m[3] || m[7] || m[11] || m[15] !== 1) {
      throw new RangeError(`Source ${s}: singular or non-affine matrix`);
    }

    const base = v, first = i, count = p.length / 3;
    remap.fill(0, 0, count);
    for (let k = 0; k < count; k++) {
      const j = k * 3, out = (base + k) * 3, x = p[j], y = p[j + 1], z = p[j + 2];
      pos[out] = m[0] * x + m[4] * y + m[8] * z + m[12];
      pos[out + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      pos[out + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (!Number.isFinite(pos[out] + pos[out + 1] + pos[out + 2] + n[j] + n[j + 1] + n[j + 2] + t[k * 2] + t[k * 2 + 1])) {
        throw new RangeError(`Source ${s}: non-finite value`);
      }
    }
    for (let f = 0; f < ids.length; f += 3) {
      const a = ids[f], b = ids[f + 1], c = ids[f + 2];
      if (a >= count || b >= count || c >= count) throw new RangeError(`Source ${s}: index out of range`);
      if (degenerate(pos, (base + a) * 3, (base + b) * 3, (base + c) * 3)) continue;
      remap[a] = remap[b] = remap[c] = 1;
      faces[i++] = a;
      faces[i++] = det < 0 ? c : b;
      faces[i++] = det < 0 ? b : c;
    }
    // Compact in source order, keeping hard edges and UV seams even for coincident vertices.
    for (let k = 0; k < count; k++) {
      if (!remap[k]) continue;
      const j = k * 3, x = n[j], y = n[j + 1], z = n[j + 2];
      const nx = ax * x + bx * y + cx * z, ny = ay * x + by * y + cy * z, nz = az * x + bz * y + cz * z;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) * (det < 0 ? -1 : 1);
      if (!len) throw new RangeError(`Source ${s}: zero normal`);
      const out = v * 3, from = (base + k) * 3;
      pos[out] = pos[from]; pos[out + 1] = pos[from + 1]; pos[out + 2] = pos[from + 2];
      nrm[out] = nx / len; nrm[out + 1] = ny / len; nrm[out + 2] = nz / len;
      uv[v * 2] = t[k * 2]; uv[v * 2 + 1] = t[k * 2 + 1];
      remap[k] = v++;
    }
    for (let f = first; f < i; f++) faces[f] = remap[faces[f]];
  }
  return {
    positions: v === vertices ? pos : pos.slice(0, v * 3),
    normals: v === vertices ? nrm : nrm.slice(0, v * 3),
    uv: v === vertices ? uv : uv.slice(0, v * 2),
    indices: i === indices ? faces : faces.slice(0, i),
  };
}
