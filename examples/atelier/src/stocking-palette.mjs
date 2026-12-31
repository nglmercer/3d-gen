// Aster's two-axis colour chart from patron.py and ara.mts (MIT).
const tile = 46, cells = 8, size = 64;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Match the round-to-even steps of the source chart before writing OBJ UVs.
function rounded(value, scale) {
  const scaled = value * scale, n = Math.floor(scaled);
  return (scaled - n === 0.5 && n % 2 === 0 ? n : Math.round(scaled)) / scale;
}

// Jacobi rotations diagonalise the symmetric 3x3 colour covariance matrix.
// Keep the eigenvectors as rows, ordered by decreasing variance.
function principalAxes(matrix) {
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let iteration = 0; iteration < 24; iteration++) {
    let p = 0, q = 1;
    if (Math.abs(matrix[0][2]) > Math.abs(matrix[p][q])) q = 2;
    if (Math.abs(matrix[1][2]) > Math.abs(matrix[p][q])) { p = 1; q = 2; }
    const pp = matrix[p][p], qq = matrix[q][q], pq = matrix[p][q];
    if (Math.abs(pq) <= Number.EPSILON * Math.max(Math.abs(pp), Math.abs(qq))) break;
    const angle = 0.5 * Math.atan2(2 * pq, pp - qq);
    const c = Math.cos(angle), s = Math.sin(angle);
    const r = 3 - p - q;
    const pr = matrix[p][r], qr = matrix[q][r];
    matrix[p][r] = matrix[r][p] = c * pr + s * qr;
    matrix[q][r] = matrix[r][q] = c * qr - s * pr;
    matrix[p][p] = c * c * pp + 2 * c * s * pq + s * s * qq;
    matrix[q][q] = s * s * pp - 2 * c * s * pq + c * c * qq;
    matrix[p][q] = matrix[q][p] = 0;
    for (let d = 0; d < 3; d++) {
      const a = axes[p][d], b = axes[q][d];
      axes[p][d] = c * a + s * b;
      axes[q][d] = c * b - s * a;
    }
  }
  return [0, 1, 2].sort((a, b) => matrix[b][b] - matrix[a][a]).slice(0, 2).map((i) => {
    // Sign is arbitrary, so make the largest component positive.
    const axis = axes[i], magnitude = axis.map((v) => rounded(Math.abs(v), 1e10));
    return axis[magnitude.indexOf(Math.max(...magnitude))] < 0 ? axis.map((v) => -v) : axis;
  });
}

function chart(colours, corners) {
  if (!corners.length) throw Error('A colour chart needs face corners.');
  const samples = colours.map((colour) =>
    colour.map((v) => rounded(Math.fround(Math.round(255 * v) / 255), 1e7)));
  const mean = [0, 0, 0];
  for (const i of corners) for (let d = 0; d < 3; d++) mean[d] += samples[i][d];
  for (let d = 0; d < 3; d++) mean[d] /= corners.length;
  for (const sample of samples) for (let d = 0; d < 3; d++) sample[d] -= mean[d];
  const matrix = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const i of corners) {
    const v = samples[i];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) matrix[a][b] += v[a] * v[b];
  }
  const base = mean.slice();
  const ramps = principalAxes(matrix).map((axis) => {
    let lo = Infinity, hi = -Infinity;
    for (const i of corners) {
      const t = dot(samples[i], axis);
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    const step = hi - lo < 0.0002 ? 0 : hi - lo;
    if (step) for (let d = 0; d < 3; d++) base[d] += lo * axis[d];
    return {
      gradient: axis.map((x) => rounded(x * step, 1e10)),
      at: (i) => step ? rounded((dot(samples[i], axis) - lo) / step, 1e9) : 0.5,
    };
  });
  return { base: base.map((v) => rounded(v, 1e10)), u: ramps[0], v: ramps[1] };
}

function renderTile(base, du, dv) {
  const rgb = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = ((x + 0.5) / size - 0.31) / 0.38;
    const v = ((y + 0.5) / size - 0.31) / 0.38;
    for (let d = 0; d < 3; d++) {
      const value = base[d] + u * du[d] + v * dv[d];
      rgb[(y * size + x) * 3 + d] = Math.max(0, Math.min(255, Math.round(255 * value)));
    }
  }
  return rgb;
}

/**
 * Map per-vertex floating-point sRGB to bottom-left UVs and one top-down RGB tile.
 * Pass the original polygon corners as sourceCorners when faceVerts contains
 * triangle fans, so splitting polygons does not change the colour statistics.
 */
export function stockingPalette(colours, faceVerts, sourceCorners = faceVerts) {
  const { base, u, v } = chart(colours, sourceCorners);
  const ids = new Map(), uvs = [];
  const faceUVs = Uint32Array.from(faceVerts, (i) => {
    const x = ((tile % cells + 0.31 + 0.38 * u.at(i)) / cells).toFixed(6);
    const y = (1 - (Math.floor(tile / cells) + 0.31 + 0.38 * v.at(i)) / cells).toFixed(6);
    const key = x + ',' + y;
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      uvs.push(Number(x), Number(y));
    }
    return ids.get(key);
  });
  return { uvs: Float32Array.from(uvs), faceUVs, rgb: renderTile(base, u.gradient, v.gradient) };
}
