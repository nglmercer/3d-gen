import { skirtPatches } from '../../packages/secondary-motion/live-skirt.mjs';

export function clothAdapter(root) {
  const patches = skirtPatches(root, { baked: true });
  if (!patches.length) throw Error('Expected the Camelia pleated skirt UV layout.');
  return {
    patches,
    focus: [0.13, 0.93, -0.128],
    camera: [0.8, -0.65, -1],
    height: 0.26,
  };
}
