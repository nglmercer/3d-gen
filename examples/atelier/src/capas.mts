/** Muestra las capas de Camelia en una misma pose con dos intensidades de la corrección de Ara. */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { SkirtLegs } from '../../../src/three/skirt-legs';
import type { Character } from '../../../src/core/human';

export async function sampleLayers(dir: string, three: any, ch: Character, scene: any, dress: any, adjusted: SkirtLegs) {
  const full = SkirtLegs.for({
    ...ch,
    mesh: { ...ch.mesh, materials: ch.mesh.materials.map((m) => ({ ...m, sharedHem: false })) },
  });
  assert(full && ch.mesh.materials.some((m) => m.sharedHem), 'Usar el uniforme con flared activado.');
  let stockings: any;
  scene.traverse((obj: any) => {
    if (obj.isSkinnedMesh && obj.material.name === 'Shoes') stockings = obj;
  });
  assert(stockings);
  const path = join(dir, 'comprobaciones/capas');
  await mkdir(path, { recursive: true });
  // Islas de UV del patrón de Camelia. El calzado incluye las medias.
  const collect = (mesh: any, tile?: number) => {
    const g = mesh.geometry, a = g.attributes, triangles = g.index.array;
    const points = new Map<number, number>(), indices: number[] = [];
    for (let i = 0; i < triangles.length; i += 3) {
      const j = triangles[i];
      if (tile !== undefined) {
        const cell = Math.floor(a.uv.getX(j) * 16) + Math.floor(a.uv.getY(j) * 16) * 16;
        if (cell !== tile || a.position.getY(j) > 0.88) continue;
      } else if (a.position.getY(j) < 0.44) continue;
      for (const k of [j, triangles[i + 1], triangles[i + 2]]) {
        if (!points.has(k)) points.set(k, points.size);
        indices.push(points.get(k)!);
      }
    }
    assert(points.size > 0);
    return { mesh, vertices: [...points.keys()], indices };
  };
  const sets = [collect(dress, 82), collect(dress, 105), collect(stockings)];
  for (const [i, part] of sets.entries()) {
    await writeFile(join(path, 'faces-' + i), new Uint32Array(part.indices));
  }
  const v = new three.Vector3();
  return {
    async pose(frame: number) {
      stockings.skeleton.update();
      for (const [i, { mesh, vertices }] of sets.entries()) {
        const modes: [string, SkirtLegs | undefined][] = mesh === dress
          ? [['full', full], ['adjusted', adjusted]]
          : [['leg', undefined]];
        const data = new Float32Array(vertices.length * 3);
        for (const [mode, solver] of modes) {
          for (const [n, index] of vertices.entries()) {
            if (solver) solver.getVertexPosition(mesh, index, v);
            else mesh.getVertexPosition(index, v);
            v.toArray(data, n * 3);
          }
          await writeFile(join(path, frame + '-' + mode + '-' + i), data);
        }
      }
    },
    dispose: () => full.dispose(),
  };
}
