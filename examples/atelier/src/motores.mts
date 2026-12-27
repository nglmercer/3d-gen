/** La misma malla y las mismas matrices para glTF y la corrección de Ara en CPU. Ejecutar desde la raíz de 3d-gen. */
import { createHash } from 'node:crypto';
import { hemGauge } from './orilla.mjs';
import assert from 'node:assert/strict';
import { sampleLayers } from './capas.mts';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nodeLibrary } from '../../../scripts/node-assets';
import { vestir, personaje, checks, controlFile } from './cuerpo.mts';
import { SkirtLegs } from '../../../src/three/skirt-legs';

const args = process.argv.slice(2);
const base = args.includes('--control');
const quick = args.includes('--rapido');
assert(new Set(args).size === args.length && args.every(arg => ['--control', '--capas', '--rapido', '--lirio'].includes(arg))
  && !(base && args.includes('--capas')), 'Uso: motores.mts [--control | --capas] [--lirio] [--rapido]');
const here = resolve(import.meta.dirname, '..');
const require = createRequire(resolve('package.json'));
const three = await import(pathToFileURL(resolve(dirname(require.resolve('three')), 'three.module.js')).href);
const { GLTFLoader } = await import(pathToFileURL(require.resolve('three/addons/loaders/GLTFLoader.js')).href);
const load = (name: string) => readFile(resolve(here, name), 'utf8');
const label = base ? 'antes' : 'despues';
const lib = await nodeLibrary();
const ch = await vestir(lib, await load('pack/Aster.ara-pack.json'), await load('modelo/' + personaje + '.params.json'), base);
const legs = SkirtLegs.for(ch);
assert(legs && ch.mesh.hang && ch.rig && ch.drape, 'La prenda necesita las correcciones de Ara');
const glb = await readFile(resolve(here, base ? 'comprobaciones/' + controlFile : 'modelo/' + personaje + '.glb'));
const loader = new GLTFLoader();
// El cálculo sólo usa geometría. Evitar que Node intente crear imágenes del navegador.
loader.register((parser: any) => ({
  name: 'materiales_de_medicion',
  loadMaterial: (i: number) => {
    const m = new three.MeshBasicMaterial();
    m.name = parser.json.materials[i].name;
    return Promise.resolve(m);
  },
}));
const model = await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
let mesh: any;
model.scene.traverse((o: any) => {
  if (o.isSkinnedMesh && o.material.name === 'Dress') mesh = o;
});
assert(mesh);
const g = mesh.geometry,
  pos = g.attributes.position;
assert.equal(pos.count, ch.mesh.hang.length);
assert.deepEqual(
  mesh.skeleton.bones.map((b: any) => b.name),
  ch.rig.bones.map((b) => b.name),
);
g.setAttribute('hang', new three.BufferAttribute(ch.mesh.hang, 1));
const { limit, edges, indices, compare } = hemGauge(three, g);
assert(edges.size > 5000);
for (const i of indices)
  for (let d = 0; d < 3; d++) assert(Math.abs(pos.array[i * 3 + d] - ch.mesh.positions[i * 3 + d]) < 1e-6);
const skeleton = new three.AnimationMixer(model.scene);
const layers = args.includes('--capas')
  ? await sampleLayers(resolve(here, checks, quick ? 'capas-rapido' : 'capas'), three, ch, model.scene, mesh, legs)
  : undefined;
const rows = [];
for (const name of layers ? ['Run', 'Walk', 'Idle', 'Wave', 'Reference'] : ['Run', 'Walk']) {
  const anim = model.animations.find((a: any) => a.name === name);
  assert(anim);
  skeleton.stopAllAction();
  skeleton.clipAction(anim).reset().play();
  const frames = Array.from({ length: name === 'Reference' ? 1 : Math.round(anim.duration * 30) + 1 }, (_, i) => i);
  if (name === 'Walk') frames.push(32.25); // the last key is on a fractional frame
  if (layers && name === 'Run') frames.push(10.5, 11.5, 12.5, 13.5, 19.5, 20.5, 21.5);
  if (layers && name === 'Walk') frames.push(7.5, 8.5, 9.5, 10.5, 23.5, 24.5, 25.5, 26.5);
  for (const f of frames) {
    if (quick && !({Run:[5,12,21],Walk:[9],Idle:[10],Wave:[18],Reference:[0]} as Record<string, number[]>)[name].includes(f)) continue;
    skeleton.setTime(Math.min(anim.duration - 1e-6, f / 30));
    model.scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    if (layers) await layers.pose(name, f);
    if (!['Run', 'Walk'].includes(name) || (!Number.isInteger(f) && f !== 32.25)) continue;
    const row = {
      clip: name,
      frame: f,
      time: +(f / 30).toFixed(5),
      ...compare(mesh, legs),
    };
    rows.push(row);
    if (name === 'Run' && (f === 12 || f === 21)) console.log(JSON.stringify(row));
  }
}
const sha256 = createHash('sha256').update(glb).digest('hex');
await layers?.dispose(sha256);
legs.dispose();
const report = { sha256, limit, three: three.REVISION, vertices: indices.size, edges: edges.size, rows };
await mkdir(resolve(here, checks), { recursive: true });
await writeFile(resolve(here, checks, 'motores-' + label + (quick ? '-rapido' : '') + '.json'), JSON.stringify(report, null, 2) + '\n');
console.log(label, report.edges, 'aristas', rows.length, 'poses');
