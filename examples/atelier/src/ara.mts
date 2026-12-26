/** Ejemplo reproducible. Usar desde la raíz de 3d-gen con node --import tsx examples/atelier/src/ara.mts */
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nodeLibrary } from '../../../scripts/node-assets';
import { buildHuman } from '../../../src/core/human';
import { REGION } from '../../../src/core/garments/body';
import { decodePack, encodePack } from '../../../src/core/pack';
import { encodePNG } from '../../../src/core/garments/textures';
import { registerPack } from '../../../src/core/packs';
import { buildPack, parsePackSource } from '../../../src/three/packs/build';
import { readCharacterSettings } from '../../../src/app/character-file';
import { triangleCount } from '../../../src/core/mesh';
import { runExport, planExport, DEFAULT_EXPORT } from '../../../src/export/index';

const home = resolve(import.meta.dirname, '..');
const folder = resolve(home, 'pack/origen');
const file = (path: string) => readFile(resolve(folder, path));
const lib = await nodeLibrary();
const args = process.argv.slice(2);
const dst = resolve(home, 'pack/Aster.ara-pack.json');
if (args.includes('--construir')) {
  const source = parsePackSource(JSON.parse((await file('pack.json')).toString()));
  for (const g of source.garments!) {
    const { rows, ramps } = JSON.parse((await file(g.file.replace('.obj', '.ramps.json'))).toString());
    const w = rows * 64,
      pixels = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) {
        const r = ramps[(y >> 6) * rows + (x >> 6)] ?? ramps[0];
        const u = (((x % 64) + 0.5) / 64 - 0.31) / 0.38,
          v = (((y % 64) + 0.5) / 64 - 0.31) / 0.38;
        for (let d = 0; d < 3; d++)
          pixels[4 * (y * w + x) + d] = Math.min(
            255,
            Math.max(0, Math.round(255 * (r[0][d] + u * r[1][d] + v * r[2][d]))),
          );
        pixels[4 * (y * w + x) + 3] = 255;
      }
    await writeFile(resolve(folder, g.texture), encodePNG(w, w, pixels, false, 9));
  }
  const pack = await buildPack(source, file, console.log, lib);
  // Manga de copa cerrada, con el hombro bajo la capa. El ajuste automático
  // conserva la piel junto a la sisa porque hay varias superficies superpuestas.
  // Ara exige también un anillo adyacente oculto para recortar la piel interior.
  const prenda = pack.garments!.find((g) => g.id === 'uniforme')!;
  const { meta, arrays } = decodePack(Uint8Array.from(Buffer.from(prenda.mesh, 'base64')));
  const zonas = lib.base.arrays.regions;
  const caras = lib.base.arrays.faceVerts;
  const cubiertos = new Set(arrays.deleteVerts);
  const previos = cubiertos.size;
  for (let i = 0; i < caras.length; i += 4) {
    const cara = caras.subarray(i, i + 4);
    if (cara.some((v) => zonas[v] === REGION.upperarm)) {
      for (const v of cara) if (zonas[v] === REGION.upperarm || zonas[v] === REGION.torso) cubiertos.add(v);
    }
  }
  arrays.deleteVerts = Uint32Array.from(cubiertos).sort();
  prenda.mesh = Buffer.from(encodePack(meta, arrays)).toString('base64');
  console.log('Cobertura adicional de las mangas', cubiertos.size - previos);
  await writeFile(dst, JSON.stringify(pack));
}
// Un control con la misma malla, máscara de las mangas y acciones, cambiando solamente el perfil de la falda.
const control = args.includes('--control');
const data = JSON.parse(await readFile(dst, 'utf8'));
if (control) {
  const vestido = data.garments.find((g: { id: string }) => g.id === 'uniforme');
  if (!vestido?.flared) throw new Error('Falta la opción flared en el paquete de Camelia.');
  delete vestido.flared;
}
const loaded = registerPack(JSON.stringify(data));
console.log(
  loaded.pack.name,
  loaded.pack.garments?.map((g) => g.id),
);
if (args.includes('--solo-pack')) process.exit(0);
const settings = await readFile(resolve(home, 'modelo/Atelier.params.json'), 'utf8');
const p = readCharacterSettings(settings, lib.catalog);
const ch = await buildHuman(lib, p);
const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk', 'run', 'wave'] });
const glb = await runExport(lib, ch, plan);
console.log(
  glb.name,
  ch.height,
  triangleCount(ch.mesh),
  'triángulos',
  ch.rig?.bones.length,
  'huesos',
  ch.mesh.morphs?.names.length,
  'morfos',
  glb.data.byteLength,
  'bytes',
);
const destino = control ? resolve(home, 'comprobaciones/Control.glb') : resolve(home, 'modelo', glb.name);
if (control) await mkdir(resolve(home, 'comprobaciones'), { recursive: true });
await writeFile(destino, glb.data);

// El visor opcional necesita la envolvente de las piernas y el grado de caída de cada vértice.
// Los índices, pesos y animaciones se leen del mismo GLB. Ningún campo privado se añade al glTF.
if (!control && ch.mesh.hang && ch.legs && ch.rig) {
  const h = ch.mesh.hang;
  const drape = {
    sha256: createHash('sha256').update(glb.data).digest('hex'),
    drape: ch.drape,
    sharedHem: !!ch.mesh.materials.find((m) => m.name === 'Dress')?.sharedHem,
    legs: ch.legs,
    rig: { type: ch.rig.type, bones: ch.rig.bones.map(({ name, head }) => ({ name, head })) },
    hang: deflateSync(Buffer.from(h.buffer, h.byteOffset, h.byteLength), { level: 9 }).toString('base64'),
  };
  await writeFile(resolve(home, 'modelo/Atelier.ara-cloth.json'), JSON.stringify(drape) + '\n');
}
