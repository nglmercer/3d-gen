// Inspect the packed UVs of the example. Counts refer to vertex samples, not fragments.
import { panelAt } from '../src/panel.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const dir = import.meta.dirname;
const glb = readFileSync(resolve(dir, '../modelo/Atelier.glb'));
assert.equal(glb.toString('ascii', 0, 4), 'glTF');
assert.equal(glb.readUInt32LE(4), 2);
assert.equal(glb.readUInt32LE(8), glb.length);
const end = 20 + glb.readUInt32LE(12);
const json = JSON.parse(glb.subarray(20, end).toString());
const buffer = glb.subarray(end + 8);
const view = (id) => {
  const b = json.bufferViews[id];
  assert(!b.byteStride && !b.buffer);
  return buffer.subarray(b.byteOffset || 0, (b.byteOffset || 0) + b.byteLength);
};
function stream(id, type) {
  const a = json.accessors[id],
    b = view(a.bufferView);
  const components = { VEC2: 2, VEC3: 3, SCALAR: 1 }[a.type];
  assert(components && !a.sparse);
  assert.equal(a.componentType, type);
  const T = type === 5126 ? Float32Array : Uint32Array;
  return new T(b.buffer, b.byteOffset + (a.byteOffset || 0), a.count * components);
}
assert.equal(json.meshes.length, 1);
const primitives = json.meshes[0].primitives;
const materials = primitives.map((p) => {
  const m = json.materials[p.material];
  assert((p.mode ?? 4) === 4);
  return {
    name: m.name,
    unlit: !!m.extensions?.KHR_materials_unlit,
    triangles: json.accessors[p.indices].count / 3,
  };
});
const dress = primitives[materials.findIndex((m) => m.name === 'Dress')];
const mat = json.materials[dress.material];
const map = json.textures[mat.pbrMetallicRoughness.baseColorTexture.index];
const image = json.images[map.source];
assert.equal(image.mimeType, 'image/png');
const bytes = view(image.bufferView);
const width = bytes.readUInt32BE(16),
  height = bytes.readUInt32BE(20);
assert.equal(width, 2048);
assert.equal(height, width);
const uv = stream(dress.attributes.TEXCOORD_0, 5126);
const xyz = stream(dress.attributes.POSITION, 5126);
const indices = stream(dress.indices, 5125);
const vertices = new Set(indices);
function cell(i) {
  return panelAt(uv[2*i],uv[2*i+1]);
}
function panel(id) {
  // Use floor(uv * texture size) only as a sampling bin. Bilinear interpolation
  // can still give different colours within this bin.
  const points = Array.from(vertices).filter((v) => cell(v) === id);
  const bins = new Map();
  const exact = new Map();
  for (const v of points) {
    const u = uv[2 * v],
      t = uv[2 * v + 1];
    const key = u + ',' + t;
    if (!exact.has(key)) exact.set(key, [Infinity, -Infinity]);
    const segment = exact.get(key);
    segment[0] = Math.min(segment[0], xyz[3 * v + 1]);
    segment[1] = Math.max(segment[1], xyz[3 * v + 1]);
    const bin = Math.floor(width * u) + width * Math.floor(height * t);
    if (!bins.has(bin)) bins.set(bin, [Infinity, -Infinity]);
    const pair = bins.get(bin);
    pair[0] = Math.min(pair[0], xyz[3 * v + 1]);
    pair[1] = Math.max(pair[1], xyz[3 * v + 1]);
  }
  let triangles = 0,
    zero = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2];
    if (cell(a) !== id) continue;
    assert(cell(b) === id && cell(c) === id);
    const det =
      (uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) -
      (uv[2 * c] - uv[2 * a]) * (uv[2 * b + 1] - uv[2 * a + 1]);
    if (det === 0) zero++;
    triangles++;
  }
  assert(points.length && triangles);
  const repeated = Array.from(exact.values()).map(([lo, hi]) => hi - lo);
  const spans = Array.from(bins.values()).map(([lo, hi]) => hi - lo);
  return {
    cell: id,
    points: points.length,
    uniqueUV: exact.size,
    exactUVSpanningOver100mm: repeated.filter((d) => d > 0.1).length,
    maxVerticalRangeAtSameUVMm: Number((1000 * Math.max(...repeated)).toFixed(2)),
    triangles,
    zeroUVArea: zero,
    binsAtVertices: bins.size,
    binsSpanningOver100mm: spans.filter((d) => d > 0.1).length,
    maxVerticalRangeWithinBinMm: Number((1000 * Math.max(...spans)).toFixed(2)),
  };
}
const count = (rows) => rows.reduce((n, m) => n + m.triangles, 0);
const result = {
  sha256: createHash('sha256').update(glb).digest('hex'),
  materials,
  triangles: count(materials),
  unlitTriangles: count(materials.filter((m) => m.unlit)),
  atlas: { width, height, columns: 16, rows: 16 },
  panels: {
    capeRight: panel(34),
    skirt: panel(82),
    lining: panel(105),
    belt: panel(133),
    sleeveRight: panel(157),
    sleeveLeft: panel(163),
    capeLeft: panel(42),
  },
  method:
    'Top-left glTF TEXCOORD_0. Bins at vertices use floor(U * width), floor(V * height). Counts exclude triangle interiors and filtering. A zero UV area does not mean a degenerate 3D face.',
};
for (const key of ['capeRight','capeLeft','skirt','sleeveRight','sleeveLeft']) {
  const p=result.panels[key];
  assert.equal(p.zeroUVArea,0,key);
  assert.equal(p.maxVerticalRangeAtSameUVMm,0,key);
  assert.equal(p.maxVerticalRangeWithinBinMm,0,key);
}
console.table(materials);
console.table(result.panels);
const report = JSON.stringify(result, null, 2) + '\n';
const dst = resolve(dir, 'materiales.json');
if (process.argv.includes('--check')) assert.equal(readFileSync(dst, 'utf8'), report);
else writeFileSync(dst, report);
