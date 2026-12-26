import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Character } from '../../../src/core/human';

/** Match the v1 compact tile and the spatial v2 panel in the same mesh coordinates. */
export async function savePanel(ch: Character, info: { key: string; id: string; material: string }, work: string) {
  const { mesh } = ch;
  const { key, id, material } = info;
  const save = (name: string, data: Uint8Array) => writeFile(resolve(work, name), data);
  const group = mesh.groups.find((g) => mesh.materials[g.material].name === material);
  assert(group, key + ' ' + mesh.materials.map((m) => m.name).join(','));
  const tri = [];
  for (let i = 0; i < group.indices.length; i += 3) {
    const k = group.indices[i] * 2;
    // The original Camelia atlas uses tile 82. The expanded panel also occupies the lower left band.
    const cell = Math.floor(mesh.uvs[k] * 16) + 16 * Math.floor((1 - mesh.uvs[k + 1]) * 16);
    if (id === 'dress' && !(cell === 82 || (cell >= 192 && cell % 16 < 8))) continue;
    tri.push(group.indices[i], group.indices[i + 1], group.indices[i + 2]);
  }
  const ids = Array.from(new Set(tri)).sort((a, b) => a - b);
  assert(ids.length > (id === 'dress' ? 5000 : 300));
  const offsets = new Map(ids.map((index, i) => [index, i]));
  const rest = Float32Array.from(ids.flatMap((i) => [...mesh.positions.subarray(3 * i, 3 * i + 3)]));
  await save(key + '.rest', Buffer.from(rest.buffer));
  await save(key + '.ids', Buffer.from(Uint32Array.from(ids).buffer));
  await save(key + '.tri', Buffer.from(Uint32Array.from(tri, (i) => offsets.get(i)!).buffer));
  return { group, ids, tri };
}
