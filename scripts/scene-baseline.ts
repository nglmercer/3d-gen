/** Reference measurements on the existing Ara entry points. Run with the CC0 data installed. */
import { createHash } from 'node:crypto';
import * as T from 'three';
import { Animator } from '../src/core/anim/evaluate';
import { clipById } from '../src/core/anim/clips';
import { buildHuman } from '../src/core/human';
import { DEFAULT_PARAMS } from '../src/core/params';
import { DEFAULT_VEHICLE_STYLE } from '../src/core/props/vehicles';
import { DEFAULT_EXPORT, planExport, runExport } from '../src/export';
import { createSet, disposeSet } from '../src/studio/sets';
import { Vehicle } from '../src/three/props/vehicle';
import { nodeLibrary } from './node-assets';

function measure(group: T.Object3D) {
  let vertices = 0, triangles = 0, meshes = 0;
  const materials = new Set<T.Material>();
  group.traverseVisible(o => {
    if (!(o instanceof T.Mesh)) return;
    const count = o.geometry.attributes.position.count, instances = o instanceof T.InstancedMesh ? o.count : 1;
    const mats = [o.material].flat();
    mats.forEach(m => materials.add(m));
    meshes += mats.length;
    vertices += count * instances;
    triangles += (o.geometry.index?.count ?? count) / 3 * instances;
  });
  return { vertices, triangles, meshes, materials: materials.size };
}

const lib = await nodeLibrary();
const params = { ...DEFAULT_PARAMS, detail: 'low' as const, rig: 'game' as const, faceShapes: true };
const settings = { ...DEFAULT_EXPORT, format: 'glb' as const, clips: ['idle', 'walk'], vehicleFile: false, stageProps: false };
const samples: Record<string, number[]> = {};
function time(name:string, start:number) {
  (samples[name] ??= []).push(performance.now() - start);
}
for (let i = 0; i <= 5; i++) {
  let t = performance.now();
  const actor = await buildHuman(lib, params);
  time('character', t);
  t = performance.now();
  const glb = await runExport(lib, actor, planExport(actor, settings));
  time('characterGLB', t);
  const animator = new Animator(actor.rig!);
  t = performance.now();
  const vehicle = new Vehicle('sports_car', actor.rig!, animator, clipById.get('drive_sports_car')!, DEFAULT_VEHICLE_STYLE);
  time('sports_car', t);
  t = performance.now();
  const set = createSet('mansion');
  time('mansion', t);
  if (!i) console.log(JSON.stringify({
    character: { vertices: actor.mesh.positions.length / 3, triangles: actor.mesh.groups.reduce((n,g) => n + g.indices.length / 3, 0),
      bones: actor.rig!.bones.length, morphs: actor.mesh.morphs?.names.length, clips: settings.clips,
      bytes: glb.data.length, sha256: createHash('sha256').update(glb.data).digest('hex') },
    sports_car: measure(vehicle.group), mansion: measure(set.group),
  }, null, 2));
  vehicle.dispose();
  disposeSet(set.group);
}
for (const [name, values] of Object.entries(samples))
  console.log(name, 'median ms (5 warm)', values.slice(1).sort((a,b) => a-b)[2].toFixed(2));
