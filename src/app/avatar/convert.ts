import { styleAvatar } from '../../export/avatar-style';
import { exportVRM, type AvatarMetadata } from '../../export/vrm';
import { bindAvatarMotion } from '../../../packages/secondary-motion/avatar.mjs';
import { readRecipe, type Recipe } from './recipe';

export interface Job { id: number; base?: Uint8Array; recipe: Recipe; meta: AvatarMetadata }
let source: Uint8Array | undefined;

// Keep the neutral character once, away from the render loop. Always rebuild from it.
self.onmessage = (event: MessageEvent<Job>) => {
  const { data: { id, base, recipe, meta } } = event;
  try {
    if (base) source = base;
    if (!source) throw Error('The neutral avatar is missing.');
    const { style, motion, profile } = readRecipe(recipe);
    const glb = styleAvatar(source.slice(), style);
    const vrm = bindAvatarMotion(exportVRM(glb.slice(), meta), { ...motion, profile });
    (self as unknown as Worker).postMessage({ id, glb, vrm }, [glb.buffer, vrm.buffer]);
  } catch (error) {
    self.postMessage({ id, error: (error as Error).message });
  }
};
