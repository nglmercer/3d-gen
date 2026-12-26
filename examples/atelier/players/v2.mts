/** Rebuild the original GLB, a wardrobe-only comparison and two five-clip releases. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nodeLibrary } from '../../../scripts/node-assets';
import { readCharacterSettings } from '../../../src/app/character-file';
import { buildHuman } from '../../../src/core/human';
import { decodePack } from '../../../src/core/pack';
import { registerPack, MAX_GARMENT_POINTS } from '../../../src/core/packs';
import { DEFAULT_EXPORT, planExport, runExport } from '../../../src/export';
import { savePanel } from './panel.mts';

const here = import.meta.dirname;
const control = process.argv.includes('--control');
const draft = process.argv.includes('--draft');
const work = resolve(here, 'work/v2');
await mkdir(work, { recursive: true });
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const read = (file: string) => readFile(file, 'utf8');
const save = (name: string, data: unknown) => writeFile(resolve(work, name), JSON.stringify(data, null, 2) + '\n');
const pack = await readFile(control ? resolve(work, 'control.ara-pack.json') : resolve(here, '../pack/Aster.ara-pack.json'));
const old = JSON.parse(await read(resolve(here, 'report.json')));
const original = await read(resolve(work, 'control.params.json'));
if (control) assert.equal(hash(pack), old.packSHA256);
else await import('../src/referencia.mts');
registerPack(pack.toString());
const lib = await nodeLibrary();
const garment = JSON.parse(pack.toString()).garments.find((g: {id: string}) => g.id === 'uniforme');
const bytes = Buffer.from(garment.mesh, 'base64');
const { meta, arrays } = decodePack<{ vertexCount: number }>(Uint8Array.from(bytes));
const atlas = Buffer.from(garment.texture, 'base64');
assert.equal(atlas.toString('ascii', 1, 4), 'PNG');
const points = Number(meta.vertexCount);
assert(points > 0 && points <= MAX_GARMENT_POINTS);
const inventory = {
  packSHA256: hash(pack), packBytes: pack.length, meshBytes: bytes.length,
  points, remaining: MAX_GARMENT_POINTS - points, faces: arrays.faceSizes.length, packedUVs: arrays.uvs.length / 2,
  atlasSHA256: hash(atlas), atlasBytes: atlas.length,
  width: atlas.readUInt32BE(16), height: atlas.readUInt32BE(20),
};
const clips = [...old.clips, 'Reference'];
const cases = [];
const files = [];
for (const key of control ? ['Control'] : ['Matched', 'Atelier', 'Lirio']) {
  const release = ['Atelier', 'Lirio'].includes(key);
  const recipe = release ? await read(resolve(here, '../modelo', key + '.params.json')) : original;
  const params = readCharacterSettings(recipe, lib.catalog);
  assert.equal(params.rig, 'game');
  const ch = await buildHuman(lib, params);
  const { mesh, rig } = ch;
  assert(rig && ch.legs && mesh.hang);
  const names = release ? clips : old.clips;
  const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: names.map((name: string) => name.toLowerCase()) });
  const glb = Buffer.from((await runExport(lib, ch, plan)).data);
  const sha256 = hash(glb);
  const headerBytes = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + headerBytes).toString());
  const model = doc.meshes[0];
  assert.deepEqual(model.extras.targetNames, old.targets);
  assert.deepEqual(doc.animations.map((a: { name: string }) => a.name), names);
  assert.deepEqual(doc.skins[0].joints.map((n: number) => doc.nodes[n].name), rig.bones.map((b) => b.name));
  const m = doc.materials.find((entry: {name: string}) => entry.name === 'Dress');
  const texture = doc.textures[m.pbrMetallicRoughness.baseColorTexture.index];
  const view = doc.bufferViews[doc.images[texture.source].bufferView];
  const start = headerBytes + 28 + (view.byteOffset ?? 0);
  assert.deepEqual(glb.subarray(start, start + view.byteLength), atlas);
  assert.deepEqual(m.extensions.KHR_materials_unlit, {});
  assert.deepEqual(m.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
  const vertices = doc.accessors[model.primitives[0].attributes.POSITION].count;
  const triangles = model.primitives.reduce((sum: number, p: {indices:number}) => sum + doc.accessors[p.indices].count / 3, 0);
  const { ids, tri, group } = await savePanel(ch, { key, id: 'dress', material: 'Dress' }, work);
  const file = {
    key, sha256, glbBytes: glb.length, vertices, triangles, skinJoints: rig.bones.length,
    garmentVertices: new Set(group.indices).size, garmentTriangles: group.indices.length / 3,
    panelVertices: ids.length, clips: names, recipeSHA256: hash(Buffer.from(recipe)),
    atlasVerified: true, whiteBaseColorFactor: true, unlit: true,
  };
  if (control) {
    assert.equal(sha256, old.cases.dressA.sha256, 'Original four-clip GLB changed');
    await save('control.json', { inventory, file });
  } else if (release) {
    const path = resolve(here, '../modelo', key + '.glb');
    if (!draft && existsSync(path)) assert.equal(hash(await readFile(path)), sha256, 'Refresh ' + key + '.glb');
    const joints = ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
    cases.push({
      key, id: 'dress', material: 'Dress', params, height: ch.height, joints, sha256,
      restJoints: joints.map((name) => rig.bones.find((b) => b.name === name)!.head),
      radii: ch.legs, bones: rig.bones.map((b) => b.name), targets: mesh.morphs!.names,
      vertices: ids.length, triangles: tri.length / 3, hasHang: true, hemBand: 0.117,
    });
  }
  files.push(file);
  await writeFile(resolve(work, key + '.glb'), glb);
  console.log(key, file, inventory);
}
if (!control) {
  const previous = JSON.parse(await read(resolve(work, 'control.json')));
  assert.equal(previous.file.sha256, old.cases.dressA.sha256);
  assert.equal(previous.file.recipeSHA256, files[0].recipeSHA256);
  const frames = [
    ['Idle', 10], ['Wave', 15],
    ...['Walk', 'Run'].flatMap((name) =>
      Array.from({ length: name === 'Run' ? 22 : 32 }, (_, i) => [name, i])),
    ['Reference', 0],
  ];
  await save('cases.json', { v2: true, draft, camera: old.camera, clips, frames, cases,
    files: [previous.file, ...files], inventory: { v1: previous.inventory, v2: inventory } });
}
