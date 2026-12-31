/** node --import tsx scripts/scene-tour.ts path/to/empty.stage.json [GLB directory] */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readGlb } from '../src/core/glb';
import { checkDetail } from '../src/core/props/detail-cost';
import { STAGE_LIMIT } from '../src/generator/glb';
import { parseRecipe } from '../src/generator/recipe';

type Point = [number, number, number];
type View = [eye: Point, target: Point, fov: number];
const floor = 1.54; // Bottom of the villa plinth is 1.54 m below its walkable floor.
const shotMs = 4_000;

function cameras() {
  const shots: { at: number; from: Point; to: Point; fov: number; cut?: boolean }[] = [];
  // Stage eases between keys. Hold the last frame briefly and cut before crossing a wall.
  function move(start: View, end: View, lift = floor) {
    const at = shots.length / 2 * shotMs;
    const world = ([x, y, z]: Point): Point => [x, y + lift, z];
    const key = ([eye, target, fov]: View) => ({ from: world(eye), to: world(target), fov });
    shots.push({ at, ...key(start), cut: at > 0 }, { at: at + shotMs - 100, ...key(end) });
  }
  // House, water's edge, lounge, dining and kitchen, upstairs suite, driveway.
  move([[14, 11, 29], [0, 1.17, 3.8], 38], [[9, 9, 29.2], [0, .84, 3.7], 38]);
  move([[-4.9, 1.83, 10.31], [-.36, 1.23, -.85], 62], [[-2.2, 1.42, 9.68], [.03, 1.1, -.85], 59]);
  move([[-.14, 1.65, 3.21], [-4.72, 1.2, -1.35], 56], [[-.88, 1.42, 2.7], [-4.63, 1.19, -.82], 54]);
  move([[.7, 1.72, 3.25], [4.4, 1.3, -1], 60], [[1.75, 1.52, 3.15], [4.62, 1.27, -1.3], 58]);
  move([[-2.96, 5.2, 2.11], [.7, 4.82, -.5], 61], [[-2.4, 5.05, 2.04], [.88, 4.77, -.62], 58]);
  move([[-.22, 2.75, 20.2], [3.35, .68, 13.1], 28], [[2.75, 1.58, 20.4], [3.35, .68, 13.1], 28], 0);
  return shots;
}

async function model(dir: string, id: 'villa' | 'coupe', position: Point, yaw = 0) {
  const name = id + '.glb', bytes = await readFile(resolve(dir, name));
  if (bytes.length < 20 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw Error(`Expected a GLB 2.0 file for ${name}`);
  }
  const glb = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  checkDetail(glb, { bytes: STAGE_LIMIT, draws: 400, triangles: 400_000, pixels: 8_000_000 });
  const recipe = parseRecipe(readGlb(glb)?.json.extras?.ara_recipe);
  if (recipe.kind !== id || (recipe.kind === 'villa' && recipe.cutaway)) {
    throw Error(`Regenerate ${name} with npm run generate:scene -- ${id} --stage`);
  }
  return { id, kind: 'model', name, position, rotation: [0, yaw, 0], glb: bytes.toString('base64') };
}

async function tour() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { force: { type: 'boolean' } } });
  const [template, dir = 'out'] = positionals;
  if (!template || positionals.length > 2) {
    throw Error('Usage: node --import tsx scripts/scene-tour.ts <empty.stage.json> [GLB directory] [--force]');
  }
  const file = resolve(dir, 'villa-tour.stage.json');
  if (resolve(template) === file) throw Error('Use a separate empty template file.');
  const doc = JSON.parse(await readFile(template, 'utf8'));
  const scene = doc?.scenes?.[0], layer = scene?.layers?.[0], props = layer?.props;
  if (doc?.version !== 1 || doc.scenes?.length !== 1 || scene?.layers?.length !== 1 ||
      layer?.component !== 'Characters' || typeof doc.components?.Characters?.source !== 'string' || !doc.components.Characters.source.trim() ||
      props?.actors?.length !== 0 || props.objects?.length || props.shots?.length !== 1) {
    throw Error('Export an empty scene from the Stage 3D scene editor.');
  }
  const shots = cameras();
  doc.name = 'Villa Tour';
  scene.duration = shots.length / 2 * shotMs;
  // Keep the supplied Characters component intact. Only its editable inputs change.
  layer.props = {
    actors: [], shots, vfx: {}, lighting: { exposure: 1.1, fill: .9 },
    atmosphere: {
      sky: '#7bbadc', horizon: '#ffeedb', sunColor: '#ffe7c9', sunPower: 3.1,
      fogColor: '#ffeedb', fogNear: 37, fogFar: 65, floor: false,
    },
    objects: [
      await model(dir, 'villa', [0, floor, 0]),
      await model(dir, 'coupe', [3.35, 0, 13.1], -60),
      { id: 'court', name: 'Sandstone', kind: 'box', color: '#d4c5b2', position: [0, -.1, 0], scale: [140, .2, 140] },
      { id: 'sofa', name: 'Lounge', kind: 'light', color: '#ffd6a6', position: [-4.2, 4.05, .18], intensity: 6 },
      { id: 'island', name: 'Kitchen', kind: 'light', color: '#ffe4c9', position: [4.8, 4.1, -.9], intensity: 7 },
      { id: 'bed', name: 'Suite', kind: 'light', color: '#ffdaa8', position: [.6, 7.6, -.8], intensity: 5 },
    ],
  };
  const json = JSON.stringify(doc, null, 2);
  if (Buffer.byteLength(json) > 64 * 1024 * 1024) throw Error('Stage projects must fit within 64 MiB.');
  await writeFile(file, json, { flag: values.force ? 'w' : 'wx' });
  console.log(`Wrote ${file} · ${scene.duration / 1000} seconds · ${shots.length} camera keys`);
}

tour().catch(error => { console.error(error.message); process.exitCode = 1; });
