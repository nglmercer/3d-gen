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
// Keep the tips loosely grouped in profile. Adjust both arcs of the
// outer fingers so that they follow the hand without curling back into it.
function finger(name: string, knuckle: Ch, middle: Ch, tip: Ch) {
  both('Hand' + name + '1', knuckle);
  both('Hand' + name + '2', middle);
  both('Hand' + name + '3', tip);
}
finger('Thumb', [-2, 7, 19], [-7, 0, 0], [-8, 0, 0]);
finger('Index', [14, 0, -7], [12, 0, 4], [0, 0, 0]);
finger('Middle', [0, 0, -21], [-11, 0, -7], [-15, 0, 23]);
finger('Ring', [-4, 0, -27], [-21, 0, -16], [-21, 0, 22]);
finger('Pinky', [-16, 3, -37], [-21, 0, -18], [-26, 0, -2]);
export const reference: Clip = {
  id: 'reference', name: 'Reference', category: 'Idle & stance', duration: 1, loop: true,
  sample: () => ({ bones, root: { ground: true } }),
};
addClips([reference]);
