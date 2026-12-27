// Run from the Ara repository root with node --import tsx. Inspect the packed
// topology before the runtime splits vertices at UV seams.
import { panelAt } from '../src/panel.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { decodePack } = await import(pathToFileURL(resolve('src/core/pack.ts')).href);
const { MAX_GARMENT_POINTS, MAX_GARMENT_BYTES, MAX_PACK_SIZE } = await import(
  pathToFileURL(resolve('src/core/packs/format.ts')).href
);
const dir = import.meta.dirname;
const text = readFileSync(resolve(dir, '../pack/Aster.ara-pack.json'), 'utf8');
const pack = JSON.parse(text);
function topology(item) {
  const buffer = Buffer.from(item.mesh, 'base64');
  const texture = Buffer.from(item.texture, 'base64');
  const { meta, arrays: a } = decodePack(Uint8Array.from(buffer));
  const n = meta.vertexCount;
  assert(n > 0 && n <= MAX_GARMENT_POINTS);
  assert(buffer.length <= MAX_GARMENT_BYTES && texture.length <= MAX_GARMENT_BYTES);
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const used = new Set(),
    edges = new Map(),
    tiles = new Map();
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  let cursor = 0;
  for (const size of a.faceSizes) {
    const start = a.faceVerts[cursor];
    const index = a.faceUVs[cursor];
    const cell = panelAt(a.uvs[index * 2],1 - a.uvs[index * 2 + 1]);
    for (let j = 0; j < size; j++) {
      const v = a.faceVerts[cursor + j],
        w = a.faceVerts[cursor + ((j + 1) % size)];
      assert(v < n && w < n);
      used.add(v);
      const key = Math.min(v, w) * n + Math.max(v, w);
      edges.set(key, 1 + (edges.get(key) || 0));
      parent[root(v)] = root(start);
    }
    if (item.id === 'uniforme') {
      if (!tiles.has(cell)) tiles.set(cell, new Set());
      tiles.get(cell).add(start);
    }
    cursor += size;
  }
  assert.equal(cursor, a.faceVerts.length);
  const groups = new Map();
  for (const v of used) groups.set(root(v), 1 + (groups.get(root(v)) ?? 0));
  const multiplicity = Array.from(edges.values());
  const panels = {};
  if (item.id === 'uniforme') {
    const ids = [34, 35, 36, 37, 82, 105, 133, 157];
    const groupsAt = (id) => new Set(Array.from(tiles.get(id), root));
    for (const id of ids) {
      const g = groupsAt(id);
      const neighbours = ids.filter(
        (other) => id !== other && Array.from(groupsAt(other)).some((i) => g.has(i)),
      );
      panels[id] = { components: g.size, sharesAComponentWithAmongSample: neighbours };
    }
  }
  return {
    id: item.id,
    slot: item.slot,
    points: n,
    pointsRemaining: MAX_GARMENT_POINTS - n,
    unusedPoints: n - used.size,
    faces: a.faceSizes.length,
    packedMeshBytes: buffer.length,
    textureBytes: texture.length,
    components: groups.size,
    largestComponentPoints: Math.max(...groups.values()),
    boundaryEdges: multiplicity.filter((c) => c === 1).length,
    edgesWithMoreThanTwoFaces: multiplicity.filter((c) => c > 2).length,
    ...(tiles.size ? { cells: tiles.size, panels } : {}),
  };
}
const summary = {
  sha256: createHash('sha256').update(text).digest('hex'),
  packCodeUnits: text.length,
  limits: { MAX_PACK_SIZE, MAX_GARMENT_POINTS, MAX_GARMENT_BYTES },
  garments: pack.garments.map(topology),
  method:
    'Connected components by shared position indices before UV splits. No welding of coincident positions. Disconnected panels can be intentional. Panel IDs refer to the uniform atlas only.',
};
assert(text.length <= MAX_PACK_SIZE);
const result = JSON.stringify(summary, null, 2) + '\n';
const file = resolve(dir, 'paquete.json');
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), result);
else writeFileSync(file, result);
console.log(result);
