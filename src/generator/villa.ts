import { VenueBuilder } from '../venues/kit';
import { penthouse, shell, staircase } from './villa/architecture';
import { garden } from './villa/garden';
import { kitchen, lounge, suite } from './villa/interior';
import { palette, type Villa, type VillaOptions } from './villa/kit';
import { foundations, terrace } from './villa/terrace';

/**
 * Two-storey coastal house. Y up, +Z towards the water. The cutaway removes
 * the upper suite and glazing facing the terrace for staging wide shots.
 */
export function buildVilla(options: VillaOptions) {
  const b = new VenueBuilder('Villa', false);
  const v: Villa = { ...options, b, m: palette(b, options.seed), fine: options.detail === 'fine' };
  foundations(v);
  terrace(v);
  shell(v);
  staircase(v);
  lounge(v);
  kitchen(v);
  if (!v.cutaway) {
    penthouse(v);
    suite(v);
  }
  garden(v);
  b.group.name = b.name;

  // The venue kit records yaw in radians. The set manifest expects degrees.
  const room: [number, number, number, number] = [-7.4, -4, 7.4, 3.38];
  const seats = b.seats.map(({ x, y, z, yaw }) => ({ x, y, z, yaw: Math.round(yaw * 180 / Math.PI) }));
  const staging = 'Face +Z to look out at the terrace and pool. The clear centre aisle (x = 0) leads from the rear stair to the terrace. '
    + 'The three-seat sofa faces the pool in the lounge (x = -4.46). Two lounge chairs face back toward it. '
    + 'The kitchen island sits behind the six-seat dining table (x = 4.87). Stage actors on the ground floor.';
  return { root: b.group, room, seats, staging };
}
