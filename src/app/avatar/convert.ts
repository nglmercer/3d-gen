import { describeRig, tuneRig } from './native';
import { styleAvatar, avatarStyleSupport, type AvatarStyleProfile } from '../../export/avatar-style';
import { exportVRM, type AvatarMetadata } from '../../export/vrm';
import { bindAvatarMotion } from '../../../packages/secondary-motion/avatar.mjs';
import { readRecipe, type Recipe } from './recipe';

export interface Job { id: number; base?: Uint8Array; recipe: Recipe; meta: AvatarMetadata; native?: boolean; styleProfile?: AvatarStyleProfile }
let source: Uint8Array | undefined;

// Keep the neutral character once, away from the render loop. Always rebuild from it.
self.onmessage = (event: MessageEvent<Job>) => {
  const { data: { id, base, recipe, meta, native, styleProfile } } = event;
  try {
    if (base) source = base;
    if (!source) throw Error('The neutral avatar is missing.');
    const parsed = readRecipe(recipe);
    const { style, motion, profile } = parsed;
    if (native) describeRig(source);
    const support = native ? avatarStyleSupport(source, styleProfile) : undefined;
    const edited = Object.keys(style).length ? styleAvatar(source.slice(), style, styleProfile) : source.slice();
    const { glb, vrm } = native ? tuneRig(edited, parsed) : {
      glb: edited, vrm: bindAvatarMotion(exportVRM(edited.slice(), meta), { ...motion, profile }),
    };
    (self as unknown as Worker).postMessage({ id, glb, vrm, support }, [glb.buffer, vrm.buffer]);
  } catch (error) {
    self.postMessage({ id, error: (error as Error).message });
  }
};
