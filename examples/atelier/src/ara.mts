/** Ejemplo reproducible. Usar desde la raíz de 3d-gen con node --import tsx examples/atelier/src/ara.mts */
import './referencia.mts';
import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nodeLibrary } from '../../../scripts/node-assets';
import { vestir, personaje, controlFile } from './cuerpo.mts';
import { fitSleeves } from './mangas.mts';
import { fitPleats } from './pliegues.mts';
import { decodePack, encodePack } from '../../../src/core/pack';
import { encodePNG } from '../../../src/core/garments/textures';
import { registerPack } from '../../../src/core/packs';
import { buildPack, parsePackSource } from '../../../src/three/packs/build';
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
    const { rows, ramps, panels = [], tile = 64 } = JSON.parse((await file(g.file.replace('.obj', '.ramps.json'))).toString());
    const w = rows * tile,
      pixels = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++)
      for (let x = 0; x < w; x++) {
        const r = ramps[Math.floor(y / tile) * rows + Math.floor(x / tile)] ?? ramps[0];
        const u = (((x % tile) + 0.5) / tile - 0.31) / 0.38,
          v = (((y % tile) + 0.5) / tile - 0.31) / 0.38;
        for (let d = 0; d < 3; d++)
          pixels[4 * (y * w + x) + d] = Math.min(
            255,
            Math.max(0, Math.round(255 * (r[0][d] + u * r[1][d] + v * r[2][d]))),
          );
        pixels[4 * (y * w + x) + 3] = 255;
      }
    for (const patch of panels) {
      const { x, y, w: width, h: height, rgb } = patch;
      const data = inflateSync(Buffer.from(rgb, 'base64'));
      if (x < 0 || x + width > w || y < 0 || y + height > w || data.length !== width * height * 3)
        throw new Error('Bloque de atlas fuera de los límites');
      for (let row = 0; row < height; row++)
        for (let col = 0; col < width; col++)
          for (let c = 0; c < 3; c++) pixels[((y + row) * w + x + col) * 4 + c] = data[(row * width + col) * 3 + c];
    }
    await writeFile(resolve(folder, g.texture), encodePNG(w, w, pixels, false, 9));
  }
  const pack = await buildPack(source, file, console.log, lib);
  // Manga de copa cerrada, con el hombro bajo la capa. El ajuste automático
  // conserva la piel junto a la sisa porque hay varias superficies superpuestas.
  // Ara exige también un anillo adyacente oculto para recortar la piel interior.
  const prenda = pack.garments!.find((g) => g.id === 'uniforme')!;
  const { meta, arrays } = decodePack(Uint8Array.from(Buffer.from(prenda.mesh, 'base64')));
  const extra = fitSleeves(lib, arrays);
  fitPleats(lib, arrays);
  prenda.mesh = Buffer.from(encodePack(meta, arrays)).toString('base64');
  console.log('Cobertura adicional de las mangas', extra);
  await writeFile(dst, JSON.stringify(pack));
}
// Un control con la misma malla, máscara de las mangas y acciones, cambiando solamente el perfil de la falda.
const control = args.includes('--control');
const source = await readFile(dst, 'utf8');
if (args.includes('--solo-pack')) {
  console.log(registerPack(source).garments);
  process.exit(0);
}
const settings = await readFile(resolve(home, 'modelo', personaje + '.params.json'), 'utf8');
const ch = await vestir(lib, source, settings, control);
const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk', 'run', 'wave', 'reference'] });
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
const destino = control ? resolve(home, 'comprobaciones', controlFile) : resolve(home, 'modelo', glb.name);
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
    rig: { type: ch.rig.type, hem: ch.rig.hem, bones: ch.rig.bones.map(({ name, head }) => ({ name, head })) },
    hang: deflateSync(Buffer.from(h.buffer, h.byteOffset, h.byteLength), { level: 9 }).toString('base64'),
  };
  await writeFile(resolve(home, 'modelo', personaje + '.ara-cloth.json'), JSON.stringify(drape) + '\n');
}
