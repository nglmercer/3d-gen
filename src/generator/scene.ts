import type { PropManifest } from '../core/props/prop-models';
import type { SetManifest } from '../studio/set-files';
import type { PackedMesh } from './kernel';
import type { Recipe } from './recipe';

type Triple = [number, number, number];
/** Linear RGB values, independent of renderer colour management. */
export interface Surface {
  name: string;
  color: Triple;
  metalness: number;
  roughness: number;
  opacity: number;
  doubleSided: boolean;
  emissive: Triple;
  role?: string;
  grain?: 'oak' | 'walnut' | 'travertine' | 'linen' | 'concrete' | 'leather' | 'stucco';
}

/** Keep the rigid pivot even when the part has no geometry (e.g. driver seat markers). */
export interface Part {
  name: string;
  translation: Triple;
  rotation: [number, number, number, number];
  scale: Triple;
  tags: { ara_role?: string; ara_side?: string; ara_axle?: string };
  draws: (PackedMesh & { material: number })[];
}

export interface Scene {
  recipe: Recipe;
  manifest: SetManifest | PropManifest;
  materials: Surface[];
  parts: Part[];
}

export function metrics(scene: Scene) {
  let vertices = 0, triangles = 0, meshes = 0;
  for (const part of scene.parts) for (const draw of part.draws) {
    vertices += draw.positions.length / 3;
    triangles += draw.indices.length / 3;
    meshes++;
  }
  return { vertices, triangles, meshes, materials: scene.materials.length, parts: scene.parts.length };
}
