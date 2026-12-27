import assert from 'node:assert/strict';
import { buildHuman } from '../../../src/core/human';
import { registerPack } from '../../../src/core/packs';
import { readCharacterSettings } from '../../../src/app/character-file';

export const personaje = process.argv.includes('--lirio') ? 'Lirio' : 'Atelier';
export const controlFile = personaje === 'Atelier' ? 'Control.glb' : 'Control-Lirio.glb';
export const checks = personaje === 'Atelier' ? 'comprobaciones' : 'comprobaciones/lirio';

/** Mantener el mismo esqueleto y las mismas curvas. Sustituir sólo los pesos del vestido. */
export async function vestir(lib: Parameters<typeof buildHuman>[0], source: string, recipe: string, control: boolean) {
  registerPack(source);
  const p = readCharacterSettings(recipe, lib.catalog);
  const ch = await buildHuman(lib, p);
  assert(ch.rig?.hem && ch.rig.blends?.length === 4, 'Regenerar el paquete con --construir');
  if (!control) return ch;

  const pack = JSON.parse(source);
  const dress = pack.garments.find((g: { id: string }) => g.id === 'uniforme');
  assert(dress?.flared && dress.swingHem);
  delete dress.flared;
  delete dress.swingHem;
  registerPack(JSON.stringify(pack), { replace: true });
  try {
    const plain = await buildHuman(lib, p);
    const { mesh: before } = plain, { mesh: now } = ch;
    assert.deepEqual(now.positions, before.positions);
    assert.deepEqual(now.groups, before.groups);
    assert.deepEqual(plain.rig!.bones, ch.rig.bones.slice(0, ch.rig.hem.first));
    assert(before.weights && before.joints && now.weights && now.joints);
    for (const g of now.groups) {
      const mat = now.materials[g.material];
      if (mat.name !== 'Dress') continue;
      for (const v of new Set(g.indices)) {
        now.weights.set(before.weights.subarray(4 * v, 4 * v + 4), 4 * v);
        now.joints.set(before.joints.subarray(4 * v, 4 * v + 4), 4 * v);
      }
      delete mat.sharedHem;
      delete mat.swingHem;
    }
    now.hang = before.hang;
    return ch;
  } finally {
    registerPack(source, { replace: true });
  }
}
