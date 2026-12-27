import { addClips } from '../../../src/core/anim/clips';
import type { Ch, Clip } from '../../../src/core/anim/clips/types';
import { fingers, side } from '../../../src/core/anim/clips/helpers';

// Register only in the example process. Stock characters keep Ara's clip list.
const bones: Record<string, Ch> = {};
const both = (name: string, angles: Ch) => side(bones, name, angles, angles);
both('Arm', [-4.2, -0.85, 8.15]);
both('ForeArm', [-6.95, -5, 3.82]);
both('Hand', [-2.25, 11, 7.2]);
both('UpLeg', [-1, 0, -0.85]);
both('Leg', [0, 0, 0]);
// The glove already has a curve at rest. Relax its distal joints and
// place the thumb alongside the index, leaving a sliver of negative space.
fingers(bones, -2);
both('HandThumb1', [1, 2, 48]);
both('HandThumb2', [-8, 0, 0]);
both('HandThumb3', [-10, 0, 0]);
both('HandIndex1', [-1.9, 0, -8]);
both('HandMiddle1', [-2.3, 0, 2]);
both('HandRing1', [-2.5, 0, 4]);
both('HandPinky1', [-2.7, 0, 4.1]);
export const reference: Clip = {
  id: 'reference', name: 'Reference', category: 'Idle & stance', duration: 1, loop: true,
  sample: () => ({ bones, root: { ground: true } }),
};
addClips([reference]);
