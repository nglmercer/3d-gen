import { Group } from 'three';
import { body } from './coupe/body';
import { type Car, group, palette } from './coupe/geometry';
import { glasshouse } from './coupe/glasshouse';
import { interior } from './coupe/interior';
import { noseDetails } from './coupe/nose';
import { surfaces } from './coupe/surface';
import { tailDetails } from './coupe/tail';
import { wheels } from './coupe/wheels';

interface CoupeOptions {
  seed: number;
  detail: 'draft' | 'fine';
  paint: string;
  wheelbase: number;
}

/** Two-seat grand tourer. Every direct child is a separate assembly or a fitting anchor. */
export function buildCoupe({ seed, detail, paint, wheelbase }: CoupeOptions): Group {
  const root = new Group();
  root.name = 'Coupe';
  const car: Car = {
    root, chassis: group(root, 'Coachwork'), m: palette(paint, seed), fine: detail === 'fine', seed,
    // Stretch the centre section only. Axles, wheel cutouts and front/rear overhangs move as units.
    z: station => station + (wheelbase - 2.65) / 2 * Math.max(-1, Math.min(1, station / .84)),
  };
  wheels(car);
  const shell = surfaces(car);
  const doors = body(car, shell);
  glasshouse(car, shell, doors);
  interior(car);
  noseDetails(car, shell);
  tailDetails(car, shell);
  return root;
}
