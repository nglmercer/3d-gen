import { addClips } from '../../../src/core/anim/clips';
import type { Ch, Clip } from '../../../src/core/anim/clips/types';
import { side } from '../../../src/core/anim/clips/helpers';

// Register only in the example process. Stock characters keep Ara's clip list.
const bones: Record<string, Ch> = {};
const both = (name: string, angles: Ch) => side(bones, name, angles, angles);
// Recenter the head on the neck while keeping the gaze nearly horizontal.
bones.Neck = [-4, 0, 0];
bones.Head = [3.5, 0, 0];
both('Arm', [-5.32, -0.85, 8.15]);
both('ForeArm', [-9.45, -5, 3.82]);
both('Hand', [1, 25, 16.5]);
both('UpLeg', [-1, 0, -0.85]);
both('Leg', [0, 0, 0]);
both('Foot', [0, -1.2, 0]);
// The gloves already curl in bind pose. Open the thumb away from the palm,
// bend the index and ease the outer fingertips to separate their silhouettes.
function finger(name: string, knuckle: Ch, middle: number, tip: number) {
  both('Hand' + name + '1', knuckle);
  both('Hand' + name + '2', [middle, 0, 0]);
  both('Hand' + name + '3', [tip, 0, 0]);
}
finger('Thumb', [-6, 8, 17], -12, -10);
finger('Index', [-2, 0, -2], 12, 14);
finger('Middle', [2, 0, -1], 1, -8);
finger('Ring', [-3, 0, 7], -5, -12);
finger('Pinky', [-3, 0, 14], -5, -4);
export const reference: Clip = {
  id: 'reference', name: 'Reference', category: 'Idle & stance', duration: 1, loop: true,
  sample: () => ({ bones, root: { ground: true } }),
};
addClips([reference]);
