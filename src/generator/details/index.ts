import { SurfaceBuilder } from '../../three/surface-builder';
import { entrance } from './entrance';
import { wheel } from './wheel';

export const samples = {
  entrance: { build: entrance, budget: { bytes: 1_200_000, draws: 7, triangles: 10_000, pixels: 300_000 }, height: 3.2625 },
  wheel: { build: wheel, budget: { bytes: 560_000, draws: 6, triangles: 9_000, pixels: 65_000 }, height: .682 },
};

export function generateDetail(id: keyof typeof samples, seed = 714) {
  const builder = new SurfaceBuilder(seed);
  samples[id].build(builder);
  return builder.glb(id, { author: 'Ara 3D Gen contributors', license: 'CC0-1.0' });
}
