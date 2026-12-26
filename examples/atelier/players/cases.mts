/** Build the fixed test matrix without touching the example exports. Run at the repository root. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { nodeLibrary } from '../../../scripts/node-assets';
import { readCharacterSettings } from '../../../src/app/character-file';
import { buildHuman, type Character } from '../../../src/core/human';
import { registerPack } from '../../../src/core/packs';
import { DEFAULT_EXPORT, planExport, runExport } from '../../../src/export';

const here = import.meta.dirname;
const work = resolve(here, 'work');
await mkdir(work, { recursive: true });
const get = (name: string) => readFile(resolve(here, '..', name));
const save = (name: string, data: Uint8Array | string) => writeFile(resolve(work, name), data);
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const lib = await nodeLibrary();
const pack = await get('pack/Aster.ara-pack.json');
registerPack(pack.toString());
const original = JSON.parse((await get('modelo/Atelier.params.json')).toString());
const camera = { width: 400, height: 560, span: 2.17, centerY: 1.05, yaw: -48, distance: 4 };
const clips = ['Idle', 'Walk', 'Run', 'Wave'];
const frames = [
  ['Idle', 10], ['Wave', 15],
  ...['Walk', 'Run'].flatMap((name) =>
    Array.from({ length: name === 'Run' ? 22 : 32 }, (_, i) => [name, i])),
];
const catalog = [
  { id: 'skirt', material: 'Fitted mini skirt', bottom: 'fitted_mini_skirt' },
  { id: 'trousers', material: 'Uniform trousers', bottom: 'uniform_trousers' },
  { id: 'dress', material: 'Dress', bottom: 'none' },
];
const bodies = { A: {}, B: { height: 0.7, weight: 0.62, proportions: 0.85, muscle: 0.5 } };
const cases = [];
for (const [body, shape] of Object.entries(bodies)) {
  let bareLegs: { restJoints: number[][]; radii: Character['legs'] } | undefined;
  for (const { id, material, bottom } of catalog) {
    const key = id + body;
    const recipe = { ...original, ...shape, ...(id === 'dress' ? {} : {
      top: 'silk_blouse', bottom, shoes: 'sneakers',
      garmentStyles: { ...original.garmentStyles, [bottom]: { pattern: 'solid', color: '#52659e', color2: '#393449' } },
    }) };
    const params = readCharacterSettings(JSON.stringify(recipe), lib.catalog);
    assert.equal(params.rig, 'game');
    assert.equal(params.bottom, bottom);
    const ch = await buildHuman(lib, params);
    const { mesh, rig } = ch;
    assert(rig);
    const targets = mesh.morphs!.names;
    assert.equal(targets.length, 34);
    const bones = rig.bones.map(({ name }) => name);
    const joints = ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
    const restJoints = joints.map((name) => rig.bones[bones.indexOf(name)].head);
    // Trousers generate no leg metadata. Use the corresponding skirt, same body and footwear.
    if (id === 'skirt') bareLegs = { restJoints, radii: ch.legs };
    if (id === 'trousers') assert.deepEqual(restJoints, bareLegs!.restJoints);
    const radii = ch.legs ?? bareLegs?.radii;
    assert(radii && (!!mesh.hang === (id !== 'trousers')));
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

    const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: clips.map((c) => c.toLowerCase()) });
    const glb = Buffer.from((await runExport(lib, ch, plan)).data);
    const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    assert.deepEqual(doc.animations.map((a: {name: string}) => a.name), clips);
    assert.deepEqual(doc.meshes[0].extras.targetNames, targets);
    assert.deepEqual(doc.skins[0].joints.map((n: number) => doc.nodes[n].name), bones);
    const sha256 = hash(glb);
    await save(key + '.glb', glb);
    const sidecar = mesh.hang ? JSON.stringify({
      sha256, drape: ch.drape, sharedHem: !!mesh.materials[group.material].sharedHem,
      legs: ch.legs, rig: { type: rig.type, bones: rig.bones.map(({ name, head }) => ({ name, head })) },
      hang: deflateSync(Buffer.from(mesh.hang.buffer, mesh.hang.byteOffset, mesh.hang.byteLength), { level: 9 }).toString('base64'),
    }) + '\n' : '';
    if (sidecar) await save(key + '.ara-cloth.json', sidecar);
    const details = {
      key, id, body, material, params, height: ch.height, joints, restJoints, radii, bones, targets,
      vertices: ids.length, triangles: tri.length / 3, sha256, bytes: glb.length,
      sidecarBytes: Buffer.byteLength(sidecar), hangBytes: mesh.hang?.byteLength ?? 0,
    };
    console.log(key, ch.height, bones.length, ids.length, glb.length, sha256);
    cases.push(details);
  }
}
await save('cases.json', JSON.stringify({ packSHA256: hash(pack), camera, clips, frames, cases }, null, 2) + '\n');
