/** Run with node --import tsx scripts/avatar-style-check.ts from the repository root. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzlibSync } from 'fflate';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { isOrnamentUV } from '../packages/secondary-motion/avatar.mjs';
import { buildHuman } from '../src/core/human';
import { DEFAULT_PARAMS } from '../src/core/params';
import { registerPack } from '../src/core/packs';
import { exportCharacter } from '../src/export';
import { styleAvatar } from '../src/export/avatar-style';
import { nodeLibrary } from './node-assets';

const folder = process.env.AVATAR_INPUT_DIR;
const lib = folder ? undefined : await nodeLibrary();
if (lib) registerPack(readFileSync('examples/head-packs/lantern.ara-pack.json', 'utf8'));

function inspect(glb: Uint8Array) {
  const { doc, data } = readGLB(glb);
  const material = (name: string) => doc.materials.findIndex((m: { name: string }) => m.name === name);
  const hair = doc.meshes[0].primitives.find((p: { material: number }) => p.material === material('Head · Hair'));
  const offset = (id: number) => data.byteOffset + (doc.bufferViews[doc.accessors[id].bufferView].byteOffset ?? 0);
  const coords = (id: number, width: number) => new Float32Array(data.buffer, offset(id), width * doc.accessors[id].count);
  const p = coords(hair.attributes.POSITION, 3);
  const uv = coords(hair.attributes.TEXCOORD_0, 2);
  const index = doc.accessors[hair.indices];
  const indices = index.componentType === 5123
    ? new Uint16Array(data.buffer, offset(hair.indices), index.count)
    : new Uint32Array(data.buffer, offset(hair.indices), index.count);
  const ornament = (i: number) => isOrnamentUV(uv[i * 2], uv[i * 2 + 1]);
  const texture = doc.materials[hair.material].pbrMetallicRoughness.baseColorTexture.index;
  const view = doc.bufferViews[doc.images[doc.textures[texture].source].bufferView];
  const pixels = () => unzlibSync(data.subarray(view.byteOffset + 41, view.byteOffset + view.byteLength - 16));
  const outfit = doc.materials[material('Outfit')];
  const shoes = doc.materials[material('Shoes')];
  return { doc, data, hair, p, uv, indices, ornament, pixels, outfit, shoes };
}

for (const gender of [0, 1]) {
  const sex = gender ? 'male' : 'female';
  const raw = folder
    ? readFileSync(join(folder, 'Dawn-' + sex + '.glb'))
    : (await exportCharacter(lib!, await buildHuman(lib!, {
      ...DEFAULT_PARAMS, gender, headStyle: 'lantern/dawn', rig: 'game', restPose: 'T', animations: false,
    }), 'glb')).data;
  const backup = new Uint8Array(raw);
  const before = inspect(raw);
  assert.equal(styleAvatar(raw, { fringe: 0, outfitColor: '', accessories: true }), raw);
  assert.throws(() => styleAvatar(raw, { hairColor: 'pink' }), /colour/);
  assert.throws(() => styleAvatar(raw, { volume: NaN }), /control/);
  const edited = inspect(styleAvatar(raw, {
    hairColor: '#dc0a4a', eyeColor: '#3333ff', accessoryColor: '#00ccaa', outfitColor: '#cf8eff',
    sides: .7, fringe: .5, back: .8, volume: .3, sweep: .6,
  }));
  assert.deepEqual(edited.doc.skins, before.doc.skins);
  assert.deepEqual(edited.hair.targets, before.hair.targets);
  assert.equal(edited.hair.targets.length, 34);
  assert.deepEqual(edited.indices, before.indices);
  assert.deepEqual(edited.uv, before.uv);
  assert.deepEqual(edited.shoes, before.shoes);
  assert.notDeepEqual(edited.outfit, before.outfit);
  const vertices = new Set(before.indices);
  const seams = new Map<string, string>();
  for (let i = 0; i < before.p.length; i += 3) {
    const a = before.p.subarray(i, i + 3).join(','), b = edited.p.subarray(i, i + 3).join(',');
    if (!vertices.has(i / 3) || before.ornament(i / 3)) assert.equal(a, b);
    else if (seams.has(a)) assert.equal(b, seams.get(a));
    else seams.set(a, b);
  }
  assert.ok(edited.p.every(Number.isFinite));
  for (const slider of ['fringe', 'sides', 'back', 'sweep', 'volume']) {
    const result = inspect(styleAvatar(raw, { [slider]: .75 }));
    assert.ok(result.p.some((v, i) => Math.abs(v - before.p[i]) > 0.001), slider);
  }
  const hidden = inspect(styleAvatar(raw, { accessories: false }));
  assert.ok(hidden.indices.length < before.indices.length);
  assert.ok(!hidden.indices.some(hidden.ornament));
  const original = before.pixels(), repainted = edited.pixels();
  const block = (buf: Uint8Array, x: number, y: number, width: number) => {
    const start = y * 3073 + x * 3 + 1;
    return buf.subarray(start, start + 3 * width);
  };
  for (const [x, y, width] of [[0, 280, 512], [0, 662, 150], [0, 880, 512]]) {
    assert.deepEqual(block(original, x, y, width), block(repainted, x, y, width));
  }
  for (const [x, y] of [[720, 281], [220, 670], [530, 880]]) {
    assert.notDeepEqual(block(original, x, y, 40), block(repainted, x, y, 40));
  }
  assert.deepEqual(new Uint8Array(raw), backup);
  // An unrelated pack could store its own art in the same UV ranges.
  for (const image of before.doc.images) image.name = 'other.png';
  const other = inspect(styleAvatar(writeGLB(before.doc, before.data), { accessories: false, eyeColor: '#badace' }));
  assert.deepEqual(other.indices, before.indices);
  assert.deepEqual(other.pixels(), original);
  console.log('OK', sex, 'shape, seams, palette, jewellery, garment, 34 morphs and unknown atlas fallback');
}
