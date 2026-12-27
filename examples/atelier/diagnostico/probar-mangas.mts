/**
 * node --import tsx examples/atelier/diagnostico/probar-mangas.mts [receta] [kit] [--control]
 * Genera out/mangas-<receta>.glb y, opcionalmente, su control con el ajuste automático.
 * El clip adicional Cheer queda fuera de la entrega.
 */
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import '../src/referencia.mts';
import { panelAt } from '../src/panel.mjs';
import { nodeLibrary } from '../../../scripts/node-assets';
import { readCharacterSettings } from '../../../src/app/character-file';
import { REGION } from '../../../src/core/garments/body';
import { buildHuman } from '../../../src/core/human';
import { encodePack } from '../../../src/core/pack';
import { registerPack } from '../../../src/core/packs';
import { fitGarment } from '../../../src/core/packs/fit-garment';
import { readGarmentMesh } from '../../../src/core/packs/format';
import { DEFAULT_EXPORT, planExport, runExport } from '../../../src/export/index';
import { readObj } from '../../../src/three/packs/garment-file';
import { fitSleeves } from '../src/mangas.mts';

const args = process.argv.slice(2);
const [recipeArg, kitArg] = args.filter(arg => arg !== '--control');
const kit = resolve(kitArg ?? resolve(import.meta.dirname, '..'));
const recipe = resolve(recipeArg ?? resolve(kit, 'modelo/Atelier.params.json'));
const stem = resolve('out', 'mangas-' + basename(recipe, '.params.json'));
const file = (path: string) => readFile(resolve(kit, path), 'utf8');
const lib = await nodeLibrary();
const loaded = registerPack(await file('pack/Aster.ara-pack.json'));
const uniform = loaded.pack.garments!.find(g => g.id === 'uniforme')!;
const { meta, arrays: imported } = readGarmentMesh(uniform.mesh);
assert.ok(imported.sleeves instanceof Uint8Array, 'Reconstruye el paquete de Camelia con la máscara de mangas.');
assert.equal(uniform.swingHem, true, 'Falta la opción swingHem de Camelia v2.');

// Partir de la cobertura automática de Ara y comprobar el límite de la ampliación
// sobre la topología del cuerpo. La máscara guardada en el pack debe coincidir.
const obj = readObj(await file('pack/origen/uniforme.obj'));
const { arrays } = fitGarment(lib, obj, { body: 'female', slot: 'dress' });
const automatic = arrays.deleteVerts.slice();
const original = new Set(automatic);
const { regions, positions, faceVerts } = lib.base.arrays;
const seam = new Set<number>();
for (let i = 0; i < faceVerts.length; i += 4) {
  const face = faceVerts.subarray(i, i + 4);
  if (face.some(v => regions[v] === REGION.upperarm))
    for (const v of face) if (regions[v] === REGION.torso) seam.add(v);
}
const extra = fitSleeves(lib, arrays);
const counts = { Right: { arm: 0, seam: 0 }, Left: { arm: 0, seam: 0 } };
assert.deepEqual(arrays.deleteVerts, imported.deleteVerts, 'Cobertura del paquete distinta al patrón');
assert.deepEqual(arrays.sleeves, imported.sleeves, 'Pesos del paquete distintos al patrón');
for (const v of arrays.deleteVerts) {
  if (original.has(v)) continue;
  const side = positions[3 * v] < 0 ? 'Right' : 'Left';
  if (regions[v] === REGION.upperarm) counts[side].arm++;
  else {
    assert.ok(seam.has(v), 'La máscara invade piel fuera de la costura');
    counts[side].seam++;
  }
}
console.log('Cobertura adicional', extra, counts);

// Un solo cuadrilátero interior ausente deja un agujero aun si sus cuatro aristas
// siguen perteneciendo a otras caras. No ocultar piel bajo una manga así.
for (const panel of [157, 163]) {
  const faceUVs = arrays.faceUVs.slice();
  let c = 0, seen = 0;
  for (const count of arrays.faceSizes) {
    const i = 2 * faceUVs[c];
    const cell = panelAt(arrays.uvs[i], 1 - arrays.uvs[i + 1]);
    if (cell === panel && ++seen === 300) {
      faceUVs.fill(faceUVs[0], c, c + count);
      break;
    }
    c += count;
  }
  const open = { ...arrays, faceUVs, deleteVerts: Uint32Array.from(original) };
  assert.throws(() => fitSleeves(lib, open), /107 anillos/);
  assert.equal(open.deleteVerts.length, original.size);
}

const params = readCharacterSettings(await readFile(recipe, 'utf8'), lib.catalog);
async function exportTrial(control: boolean) {
  const character = await buildHuman(lib, params);
  assert.equal(character.mesh.morphs?.names.length, 34);
  for (const side of ['Left', 'Right']) {
    for (const name of ['Sleeve', 'Mantle']) {
      const joint = character.rig?.blends?.some(b => b.name === side + name);
      assert.equal(Boolean(joint), !control, side + name);
    }
  }
  const plan = planExport(character, {
    ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk', 'run', 'wave', 'reference', 'cheer'],
  });
  const glb = await runExport(lib, character, plan);
  const destination = stem + (control ? '-control.glb' : '.glb');
  await writeFile(destination, glb.data);
  console.log('Ensayo disponible en', destination);
}

await mkdir('out', { recursive: true });
await exportTrial(false);
if (args.includes('--control')) {
  // Repetir en memoria con la misma prenda y la cobertura automática previa a fitSleeves.
  const { sleeves, ...plain } = imported;
  const mesh = Buffer.from(encodePack(meta, { ...plain, deleteVerts: automatic })).toString('base64');
  const garments = loaded.pack.garments!.map(g => g === uniform ? { ...g, mesh } : g);
  registerPack({ ...loaded.pack, garments }, { replace: true });
  await exportTrial(true);
}
