/** Original tiling finishes. Linear data maps and sRGB colour share the same UVs. */
import { encodePNG, type RGB } from '../garments/textures';
import type { Material } from '../mesh';

interface Sample {
  rgb: RGB;
  /** Relief in metres, independent of raster size. */
  height: number;
  roughness: number;
  occlusion?: number;
  metallic?: number;
}
export interface Surface {
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  tile?: {
    /** Span of one repeat. Positive v goes down the image. */
    metres: [number, number];
    size: number;
    sample(u: number, v: number, seed: number): Sample;
  };
}

const sat = (x: number) => Math.max(0, Math.min(1, x));
const fract = (x: number) => x - Math.floor(x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => x * x * (3 - 2 * x);
function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1597334677);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wrap integer lattice coordinates, including across a warped tile boundary. */
function noise(u: number, v: number, seed: number, w: number, h = w) {
  const x = fract(u) * w, y = fract(v) * h, i = Math.floor(x), j = Math.floor(y);
  const a = smooth(fract(x)), b = smooth(fract(y));
  const row = (k: number) => mix(hash(i, k, seed), hash((i + 1) % w, k, seed), a);
  return mix(row(j), row((j + 1) % h), b) - .5;
}

export const finishes = {
  // Four stretchers per metre, 75 mm courses including a recessed mortar joint.
  brick: {
    color: '#ffffff', roughness: .81, metalness: 0,
    tile: { metres: [1, .9], size: 256, sample(u, v, seed) {
      const row = Math.floor(v * 12), x = fract(u + (row % 2) / 8) * 4;
      const tone = hash(Math.floor(x), row, seed);
      const pore = noise(u, v, seed, 123), cloud = noise(u, v, seed, 13);
      const edge = Math.min(Math.abs(fract(x + .5) - .5) * .25, Math.abs(fract(v * 12 + .5) - .5) * .075);
      const fired = smooth(sat((edge - .003 + pore * .003) / .004));
      const grit = pore * 34 + cloud * 23, clay = tone * 43 + grit, lime = 174 + grit;
      return { rgb: [mix(lime, 126 + clay, fired), mix(lime - 12, 58 + clay * .7, fired), mix(lime - 28, 37 + clay * .6, fired)],
        height: .004 * fired + pore * .0017, roughness: .92 - .15 * fired + .14 * pore, occlusion: .7 + .3 * fired };
    } },
  },
  cedar: {
    color: '#ffffff', roughness: .44, metalness: 0,
    tile: { metres: [.48, 1.28], size: 128, sample(u, v, seed) {
      const grain = u + .06 * noise(u, v, seed, 6, 3);
      const fibre = noise(grain, v, seed, 76, 7), ring = noise(grain, v, seed, 24, 2);
      const t = 40 * fibre + 42 * ring + 15 * noise(u, v, seed, 6, 4);
      return { rgb: [119 + t, 61 + t * .74, 30 + t * .5], height: fibre * .0008, roughness: .44 + .19 * ring };
    } },
  },
  limestone: {
    color: '#ffffff', roughness: .76, metalness: 0,
    tile: { metres: [.5, .5], size: 128, sample(u, v, seed) {
      const dust = noise(u, v, seed, 98), pit = sat((dust - .26) * 8);
      const t = 14 * dust - 35 * pit + 12 * noise(u, v, seed, 7, 15);
      return { rgb: [220 + t, 201 + t, 169 + t], height: .001 * (dust - pit), roughness: .76 + .1 * dust, occlusion: 1 - .3 * pit };
    } },
  },
  tread: {
    color: '#ffffff', roughness: .77, metalness: 0,
    tile: { metres: [.214, .186], size: 128, sample(u, v, seed) {
      const side = Math.abs(v - .5), grain = noise(u, v, seed, 97);
      const channel = Math.min(Math.abs(side - .127), Math.abs(side - .326));
      const slot = Math.abs(fract(5 * u - side * 1.8 + (side > .326 ? .4 : 0)) - .5);
      const land = smooth(sat(Math.min((channel - .012) * 68, (slot - .026) * 15)));
      const t = 16 + 36 * land + 11 * grain;
      return { rgb: [t, t + 2, t + 6], height: .0032 * land + .00024 * grain, roughness: .91 - .16 * land + .12 * grain, occlusion: .46 + .54 * land };
    } },
  },
  alloy: {
    color: '#ffffff', roughness: .3, metalness: 1,
    tile: { metres: [.2, .2], size: 64, sample(u, v, seed) {
      const brush = noise(u, v, seed, 6, 61), t = 213 + brush * 10;
      return { rgb: [t, t + 3, t + 7], height: .000055 * brush, roughness: .31 + .09 * brush, metallic: .97 };
    } },
  },
  enamel: { color: '#cd3928', roughness: .24, metalness: .17 },
  rubber: {
    color: '#ffffff', roughness: .74, metalness: 0,
    tile: { metres: [.2, .2], size: 32, sample(u, v, seed) {
      const grain = noise(u, v, seed, 31), t = 45 + 10 * grain;
      return { rgb: [t, t + 2, t + 5], height: grain * .00035, roughness: .73 + .11 * grain };
    } },
  },
  graphite: { color: '#29323b', roughness: .4, metalness: .65 },
  steel: { color: '#8c959d', roughness: .44, metalness: .74 },
  brass: { color: '#d9a355', roughness: .27, metalness: .92 },
  glazing: { color: '#234451', roughness: .12, metalness: .36 },
  lamp: { color: '#ffda9e', roughness: .3, metalness: 0, emissive: '#ffc477' },
} satisfies Record<string, Surface>;
export type Finish = keyof typeof finishes;

/** Supply the output map to exportGLB. One ORM image carries all three linear scalar channels. */
export function paintSurface(name: string, spec: Surface, seed: number, textures: Map<string, Uint8Array>): Material {
  const { tile, ...factors } = spec;
  const material: Material = { name, ...factors, alpha: 'opaque', doubleSided: false };
  if (!tile) return material;
  const { size: n, metres: [w, h] } = tile;
  if (!Number.isInteger(n) || n < 2 || n > 1024 || ![w, h].every(x => Number.isFinite(x) && x > 0)) throw Error('Invalid tile dimensions');
  const colour = new Uint8Array(n * n * 4), orm = new Uint8Array(colour.length), normal = new Uint8Array(colour.length);
  const height = new Float32Array(n * n);
  const byte = (x: number) => Math.round(sat(x) * 255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, s = tile.sample((x + .5) / n, (y + .5) / n, seed);
    height[i] = s.height;
    for (let c = 0; c < 3; c++) colour[i * 4 + c] = byte(s.rgb[c] / 255);
    orm.set([byte(s.occlusion ?? 1), byte(s.roughness), byte(s.metallic ?? (spec.metalness ? 1 : 0))], i * 4);
  }
  const H = (x: number, y: number) => height[((y + n) % n) * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // OpenGL tangent space (+Y up). PNG rows run down, so Y has the opposite sign to X.
    const dx = (H(x - 1, y) - H(x + 1, y)) * n / (2 * w), dy = (H(x, y + 1) - H(x, y - 1)) * n / (2 * h);
    const s = .5 / Math.hypot(dx, dy, 1);
    normal.set([byte(.5 + dx * s), byte(.5 + dy * s), byte(.5 + s)], (y * n + x) * 4);
  }
  const png = (suffix: string, pixels: Uint8Array) => {
    const path = `${name}-${seed}-${suffix}.png`;
    textures.set(path, encodePNG(n, n, pixels, false));
    return path;
  };
  const packed = png('orm', orm);
  return { ...material, map: png('base', colour), normalMap: png('normal', normal), roughnessMap: packed, occlusionMap: packed };
}
