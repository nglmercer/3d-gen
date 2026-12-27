/** Devuelve el atlas de Blender a Ara sin reconstruir el patrón. Ver ../diagnostico/PINTURA.md. */
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { encodePNG } from '../../../src/core/garments/textures';
import { MAX_GARMENT_BYTES, MAX_PACK_SIZE, PACK_EXTENSION, parsePack, type Pack } from '../../../src/core/packs/format';

const root = resolve(import.meta.dirname, '..');
const size = 2048;
const recipes = ['Atelier', 'Lirio'];
const usage = 'Uso: node --import tsx examples/atelier/src/pintar.mts uniforme.png carpeta/nombre.ara-pack.json [--glb]';

async function atlas(path: string) {
  const file = statSync(path);
  if (!file.isFile() || file.size > MAX_GARMENT_BYTES)
    throw Error(`Se necesita un archivo PNG de hasta ${MAX_GARMENT_BYTES} bytes.`);
  const png = readFileSync(path);
  const invalid = 'Elige un PNG sRGB 2048 × 2048, RGB o RGBA opaco de 8 bits.';
  // Comprobar el contenedor antes del decodificador. Algunos lectores solo ven el primer fotograma.
  if (png.length > MAX_GARMENT_BYTES || png.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      png[24] !== 8 || ![2, 6].includes(png[25])) throw Error(invalid);
  for (let i = 8; ; ) {
    if (i + 12 > png.length) throw Error(invalid);
    const n = png.readUInt32BE(i), type = png.toString('latin1', i + 4, i + 8);
    if (i + n + 12 > png.length || type === 'acTL') throw Error(invalid);
    if (type === 'gAMA' && (n !== 4 || Math.abs(png.readUInt32BE(i + 8) - 45455) > 2)) throw Error(invalid);
    i += n + 12;
    if (type === 'IEND') {
      if (n || i !== png.length) throw Error(invalid);
      break;
    }
  }
  const image = sharp(png, { limitInputPixels: size * size, failOn: 'warning' });
  const m = await image.metadata();
  if (m.format !== 'png' || m.width !== size || m.height !== size || m.space !== 'srgb' ||
      m.depth !== 'uchar' || m.isPalette || (m.orientation ?? 1) !== 1) throw Error(invalid);
  const rgba = await image.toColourspace('srgb').ensureAlpha().raw().toBuffer();
  for (let i = 3; i < rgba.length; i += 4)
    if (rgba[i] !== 255) throw Error('Hay píxeles transparentes. Guarda el atlas opaco.');
  // El mismo codificador que ara.mts. RGB, sin entrelazado, filtros de fila ni metadatos externos.
  const normalized = encodePNG(size, size, rgba, false, 9);
  if (normalized.length > MAX_GARMENT_BYTES) throw Error('El atlas normalizado supera el límite de Ara.');
  return normalized;
}

/** Misma selección de clips que ara.mts. La conversión de PNG por sí sola no necesita los assets. */
export async function exporter() {
  await import('./referencia.mts');
  const { nodeLibrary } = await import('../../../scripts/node-assets');
  const { vestir } = await import('./cuerpo.mts');
  const { DEFAULT_EXPORT, planExport, runExport } = await import('../../../src/export/index');
  const lib = await nodeLibrary();
  return async (pack: string, recipe: string) => {
    const ch = await vestir(lib, pack, recipe, false);
    const plan = planExport(ch, { ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk', 'run', 'wave', 'reference'] });
    return (await runExport(lib, ch, plan)).data;
  };
}

export async function pintar(input: string, output: string, glb = false) {
  const folder = dirname(output);
  if (!output.endsWith(PACK_EXTENSION) || basename(output) === PACK_EXTENSION) throw Error(usage);
  const png = await atlas(input);
  const original = readFileSync(resolve(root, 'pack/Aster.ara-pack.json'), 'utf8');
  const pack: Pack = JSON.parse(original);
  const dress = pack.garments?.find(g => g.id === 'uniforme');
  if (pack.id !== 'aster' || !dress?.unlit || dress.slot !== 'dress') throw Error('Falta el uniforme de Aster.');
  const key = createHash('sha256').update(original).update(png).digest('hex').slice(0, 16);
  pack.id = 'aster-pintura-' + key;
  pack.name = 'Aster · Pintura ' + key;
  dress.texture = Buffer.from(png).toString('base64');
  const source = JSON.stringify(pack);
  if (Buffer.byteLength(source) > MAX_PACK_SIZE) throw Error('La copia supera el límite de Ara.');
  parsePack(source);

  const files = new Map<string, string | Uint8Array>([[resolve(output), source]]);
  for (const name of recipes) {
    const path = name + '.params.json';
    const p = JSON.parse(readFileSync(resolve(root, 'modelo', path), 'utf8'));
    if (p.top !== 'aster/uniforme' || p.shoes !== 'aster/botines') throw Error('Receta incompatible: ' + path);
    p.top = pack.id + '/uniforme';
    p.shoes = pack.id + '/botines';
    files.set(resolve(folder, path), JSON.stringify(p, null, 2) + '\n');
    if (glb) files.set(resolve(folder, name + '.glb'), '');
  }

  // Reservar todas las salidas en modo exclusivo antes de exportar. Una colisión no deja copias parciales.
  mkdirSync(folder, { recursive: true });
  const opened = new Map<string, number>();
  try {
    for (const path of files.keys()) opened.set(path, openSync(path, 'wx'));
    if (glb) {
      const build = await exporter();
      for (const name of recipes)
        files.set(resolve(folder, name + '.glb'), await build(source, String(files.get(resolve(folder, name + '.params.json')))));
    }
    for (const [path, fd] of opened) writeFileSync(fd, files.get(path)!);
  } catch (error) {
    for (const [path, fd] of opened) {
      closeSync(fd);
      unlinkSync(path);
    }
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw Error('Ya hay archivos de salida. Elige otra carpeta.');
    throw error;
  }
  for (const fd of opened.values()) closeSync(fd);
  return { id: pack.id, name: pack.name, files: [...files.keys()] };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [input, output, option, ...rest] = process.argv.slice(2);
    if (!input || !output || (option && option !== '--glb') || rest.length) throw Error(usage);
    sharp.concurrency(1);
    console.log(await pintar(input, output, option === '--glb'));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
