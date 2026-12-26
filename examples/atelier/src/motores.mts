/** La misma malla y las mismas matrices para glTF y la corrección de Ara en CPU. Ejecutar desde la raíz de 3d-gen. */
import assert from 'node:assert/strict';
import { sampleLayers } from './capas.mts';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { nodeLibrary } from '../../../scripts/node-assets';
import { buildHuman } from '../../../src/core/human';
import { registerPack } from '../../../src/core/packs';
import { readCharacterSettings } from '../../../src/app/character-file';
import { SkirtLegs } from '../../../src/three/skirt-legs';

const here = resolve(import.meta.dirname, '..');
const require = createRequire(resolve('package.json'));
const three = await import(pathToFileURL(resolve(dirname(require.resolve('three')), 'three.module.js')).href);
const { GLTFLoader } = await import(pathToFileURL(require.resolve('three/addons/loaders/GLTFLoader.js')).href);
const load = (name: string) => readFile(resolve(here, name), 'utf8');
const base = process.argv.includes('--control');
const label = base ? 'antes' : 'despues';
const lib = await nodeLibrary();
const pack = JSON.parse(await load('pack/Aster.ara-pack.json'));
if (base) delete pack.garments.find((entry: { id: string }) => entry.id === 'uniforme').flared;
registerPack(JSON.stringify(pack));
const ch = await buildHuman(lib, readCharacterSettings(await load('modelo/Atelier.params.json'), lib.catalog));
const legs = SkirtLegs.for(ch);
assert(legs && ch.mesh.hang && ch.rig && ch.drape, 'La prenda necesita las correcciones de Ara');
const glb = await readFile(resolve(here, base ? 'comprobaciones/Control.glb' : 'modelo/Atelier.glb'));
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
  pos = g.attributes.position,
  uv = g.attributes.uv;
assert.equal(pos.count, ch.mesh.hang.length);
assert.deepEqual(
  mesh.skeleton.bones.map((b: any) => b.name),
  ch.rig.bones.map((b) => b.name),
);
g.setAttribute('hang', new three.BufferAttribute(ch.mesh.hang, 1));
const vertex = (i: number) => new three.Vector3().fromBufferAttribute(pos, i);
const edges = new Map<number, [number, number, number]>(),
  indices = new Set<number>();
const tri = g.index.array;
for (let k = 0; k < tri.length; k += 3) {
  const i = tri[k];
  if (Math.floor(uv.getX(i) * 16) + 16 * Math.floor(uv.getY(i) * 16) !== 82) continue;
  for (let t = 0; t < 3; t++) {
    let a = tri[k + t],
      b = tri[k + ((t + 1) % 3)];
    if (b < a) [a, b] = [b, a];
    if (Math.max(pos.getY(a), pos.getY(b)) >= 0.76) continue;
    const dist = vertex(a).distanceTo(vertex(b));
    if (dist <= 0.001) continue;
    edges.set(a * pos.count + b, [a, b, dist]);
    indices.add(a);
    indices.add(b);
  }
}
assert(edges.size > 5000);
for (const i of indices)
  for (let d = 0; d < 3; d++) assert(Math.abs(pos.array[i * 3 + d] - ch.mesh.positions[i * 3 + d]) < 1e-6);
const skeleton = new three.AnimationMixer(model.scene);
const plain = Array(pos.count),
  editor = Array(pos.count);
const stats = (points: any[]) => {
  let peak = 0,
    delta = 0;
  for (const [a, b, d] of edges.values()) {
    peak = Math.max(peak, points[a].distanceTo(points[b]) / d);
    delta = Math.max(delta, Math.abs(points[a].y - points[b].y - (pos.getY(a) - pos.getY(b))));
  }
  return { stretch_max: +peak.toFixed(3), extra_vertical_mm: +(delta * 1000).toFixed(2) };
};
const layers = !base && process.argv.includes('--capas') ? await sampleLayers(here, three, ch, model.scene, mesh, legs) : undefined;
const rows = [];
for (const name of ['Run', 'Walk']) {
  const anim = model.animations.find((a: any) => a.name === name);
  assert(anim);
  skeleton.stopAllAction();
  skeleton.clipAction(anim).reset().play();
  for (let f = 0; f <= Math.round(anim.duration * 30); f++) {
    skeleton.setTime(Math.min(anim.duration - 1e-6, f / 30));
    model.scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    if (layers && name === 'Run') await layers.pose(f);
    let max = 0;
    for (const i of indices) {
      plain[i] = mesh.getVertexPosition(i, plain[i] ?? new three.Vector3());
      editor[i] = legs.getVertexPosition(mesh, i, editor[i] ?? new three.Vector3());
      max = Math.max(max, plain[i].distanceTo(editor[i]));
    }
    const row = {
      clip: name,
      frame: f,
      time: +(f / 30).toFixed(5),
      glb: stats(plain),
      araCPU: stats(editor),
      correction_max_mm: +(max * 1000).toFixed(2),
    };
    rows.push(row);
    if (name === 'Run' && (f === 12 || f === 21)) console.log(JSON.stringify(row));
  }
}
layers?.dispose();
legs.dispose();
const report = { three: three.REVISION, vertices: indices.size, edges: edges.size, rows };
await mkdir(resolve(here, 'comprobaciones'), { recursive: true });
await writeFile(resolve(here, 'comprobaciones/motores-' + label + '.json'), JSON.stringify(report, null, 2) + '\n');
console.log(label, report.edges, 'aristas', rows.length, 'poses');
