import { encodePNG } from '../core/garments/textures';
import { paint } from '../venues/textures';
import type { Surface } from './scene';

type Grain = NonNullable<Surface['grain']>;
const cache = new Map<Grain, Uint8Array>();

/** Reuse the venue painter offline. Keep local contrast, letting the PBR swatch determine the tint. */
export function grainPNG(kind: Grain) {
  const cached = cache.get(kind);
  if (cached) return cached;
  const size = 192, { color } = paint(kind, size);
  const pixels = new Uint8Array(size * size * 4);
  let mean = 0;
  for (let i = 0; i < color.length; i += 3) mean += color[i + 1];
  mean /= size * size;
  for (let i = 0; i < size * size; i++) {
    const shade = Math.round(Math.min(255, Math.max(184, 243 + (color[i * 3 + 1] - mean) * 1.15)));
    pixels.fill(shade, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = 255;
  }
  const bytes = encodePNG(size, size, pixels, false);
  cache.set(kind, bytes);
  return bytes;
}
