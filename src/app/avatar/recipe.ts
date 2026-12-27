import { readMotionProfile, type AvatarMotionProfile } from '../../../packages/secondary-motion/avatar.mjs';
import type { AvatarStyle } from '../../export/avatar-style';

export const lengths = ['fringe', 'sides', 'back', 'volume', 'sweep'] as const;
export const tints = ['hairColor', 'eyeColor', 'outfitColor', 'accessoryColor'] as const;
export const strengths = ['hair', 'accessories', 'cloth', 'stiffness', 'drag', 'gravity'] as const;
export type Motion = Record<typeof strengths[number], number>;
export const parts = ['hair', 'hood', 'cordLeft', 'cordRight', 'cord', 'skirt', 'cape', 'accessory', 'other'] as const;
export type Part = typeof parts[number];
export interface Recipe {
  version: 1;
  style: AvatarStyle;
  motion: Motion;
  profile?: AvatarMotionProfile;
  /** Authored VRM chains only. Missing entries use the unmodified rig. */
  parts?: Partial<Record<Part, number>>;
}
export const fresh = (): Recipe => ({
  version: 1, style: {}, motion: { hair: .8, accessories: .8, cloth: .35, stiffness: .5, drag: .5, gravity: .4 },
});

// Only editable fields travel in a recipe. Never copy mesh, tracker address, author or unknown keys.
export function readRecipe(value: unknown): Recipe {
  const fail = (): never => { throw Error('Invalid Avatar Lab settings'); };
  if (!value || typeof value !== 'object') return fail();
  const { version, style, motion, profile } = value as Recipe;
  if (version !== 1 || !style || typeof style !== 'object' || Array.isArray(style) ||
    !motion || typeof motion !== 'object' || Array.isArray(motion)) return fail();
  const result = fresh();
  const unit = (n: number, min: number) => Number.isFinite(n) && n >= min && n <= 1 ? n : fail();
  for (const k of strengths) result.motion[k] = unit(motion[k], 0);
  for (const k of lengths) if (style[k] !== undefined) result.style[k] = unit(style[k]!, -1);
  for (const k of tints) {
    const color = style[k];
    if (color === undefined || color === '') continue;
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return fail();
    result.style[k] = color;
  }
  if (style.accessories !== undefined) {
    if (typeof style.accessories !== 'boolean') return fail();
    result.style.accessories = style.accessories;
  }
  if (profile !== undefined) result.profile = readMotionProfile(profile);
  if ('parts' in value) {
    const partsIn = (value as Recipe).parts;
    if (!partsIn || typeof partsIn !== 'object' || Array.isArray(partsIn)) return fail();
    result.parts = {};
    for (const part of parts) if (part in partsIn) result.parts[part] = unit(partsIn[part]!, 0);
  }
  return result;
}
