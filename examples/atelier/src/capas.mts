/** Captura las posiciones que calcula SkirtLegs a partir del mismo GLB que lee Three.js. */
import { panelAt } from './panel.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { SkirtLegs } from '../../../src/three/skirt-legs';
import type { Character } from '../../../src/core/human';

export async function sampleLayers(path: string, three: any, ch: Character, scene: any, dress: any, adjusted: SkirtLegs) {
  const full = SkirtLegs.for({
    ...ch,
    mesh: { ...ch.mesh, materials: ch.mesh.materials.map((m) => ({ ...m, sharedHem: false, swingHem: false })) },
  });
  assert(full && ch.mesh.materials.some((m) => m.sharedHem && m.swingHem), 'Regenerar Camelia con swingHem.');
  const meshes = new Map<string, any>();
  scene.traverse((obj: any) => { if (obj.isSkinnedMesh) meshes.set(obj.material.name, obj); });
  await mkdir(path, { recursive: true });
  // Incluir todos los triángulos del panel, también la vuelta de los dos galones.
  const collect = (name: string, lo?: number, hi = lo) => {
    const mesh = meshes.get(name);
    const g = mesh.geometry, a = g.attributes, triangles = g.index.array;
    const points = new Map<number, number>(), indices: number[] = [];
    const panels = new Set<number>();
    for (let i = 0; i < triangles.length; i += 3) {
      const j = triangles[i];
      if (lo !== undefined && hi !== undefined) {
        const panel = panelAt(a.uv.getX(j), a.uv.getY(j));
        if (panel < lo || panel > hi) continue;
        panels.add(panel);
      }
      if (name === 'Shoes' && Math.max(...[j, triangles[i + 1], triangles[i + 2]].map(v => a.position.getY(v))) < 0.44) continue;
      for (const k of [j, triangles[i + 1], triangles[i + 2]]) {
        if (!points.has(k)) points.set(k, points.size);
        indices.push(points.get(k)!);
      }
    }
    if (lo !== undefined && hi !== undefined) {
      for (let k = lo; k <= hi; k++) assert(panels.has(k), 'Falta el panel ' + k);
    }
    assert(points.size > 0);
    return { mesh, vertices: [...points.keys()], indices };
  };
  // The first segment (145) enters the belt intentionally. Keep all sides
  // of both loops, dangling cords, ferrules and the knot in the free set.
  const sets = [
    collect('Dress', 82), collect('Dress', 105), collect('Shoes'), collect('Gloves'),
    collect('Dress', 146, 155), collect('Dress', 116, 132),
  ];
  for (const [i, part] of sets.entries()) {
    await writeFile(join(path, 'faces-' + i), new Uint32Array(part.indices));
    const rest = part.vertices.flatMap(i => [0, 1, 2].map(k => part.mesh.geometry.attributes.position.getComponent(i, k)));
    await writeFile(join(path, 'rest-' + i), new Float32Array(rest));
  }
  const v = new three.Vector3(), rows: { clip: string; frame: number; full: boolean }[] = [];
  return {
    async pose(clip: string, frame: number) {
      const extra = clip === 'Run' && [12, 21].includes(frame);
      const id = rows.length;
      rows.push({ clip, frame, full: extra });
      for (const [i, { mesh, vertices }] of sets.entries()) {
        mesh.skeleton.update();
        const modes: [string, SkirtLegs | undefined][] = mesh === dress
          ? [['glb', undefined], ['adjusted', adjusted]]
          : [['glb', undefined]];
        if (extra && mesh === dress) modes.push(['full', full]);
        const data = new Float32Array(vertices.length * 3);
        for (const [mode, solver] of modes) {
          for (const [n, index] of vertices.entries()) {
            if (solver) solver.getVertexPosition(mesh, index, v);
            else mesh.getVertexPosition(index, v);
            v.toArray(data, n * 3);
          }
          await writeFile(join(path, id + '-' + mode + '-' + i), data);
        }
      }
    },
    async dispose(sha256: string) {
      full.dispose();
      await writeFile(join(path, 'frames.json'), JSON.stringify({sha256, rows}) + '\n');
    },
  };
}
