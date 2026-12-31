import { buildCoupe } from './coupe';
import { buildVilla } from './villa';
import { compileParts } from './compile';
import { parseRecipe, sceneId, type RecipeInput } from './recipe';
import type { Kernel } from './kernel';
import type { Scene } from './scene';
export { createKernel, type Kernel, type SourceMesh, type PackedMesh } from './kernel';
export { metrics, type Scene, type Surface, type Part } from './scene';
export { parseRecipe, sceneId, type Recipe, type RecipeInput } from './recipe';
export { exportScene, STAGE_LIMIT } from './glb';

export function generateScene(input: RecipeInput, kernel: Kernel): Scene {
  const recipe = parseRecipe(input);
  const common = { version: 1 as const, id: sceneId(recipe), author: 'Ara 3D Gen contributors', license: 'MIT', release: '1.0' };
  if (recipe.kind === 'villa') {
    const { root, room, seats, staging } = buildVilla(recipe);
    return {
      recipe, ...compileParts(root, kernel),
      manifest: {
        ...common, kind: 'ara-studio-set', name: recipe.cutaway ? 'Coastal villa · Interior' : 'Coastal villa',
        category: 'Homes', family: 'lounge', mood: 'day', subtitle: 'Pool terrace, open stair and a furnished lounge.',
        room, seats, staging, lighting: 'dynamic', lightmaps: {},
        light: { sun: { direction: [-0.5, -0.8, -0.3], color: '#fff1dc', intensity: 3 },
          fill: { color: '#d8eaff', intensity: 1.2 }, exposure: 1, background: '#c5d6df' },
      },
    };
  }
  return {
    recipe, ...compileParts(buildCoupe(recipe), kernel),
    manifest: { ...common, kind: 'ara-prop', name: 'Touring coupé', type: 'vehicle', base: 'sports_car' },
  };
}
