/** One generated UV atlas shared by the face, eyes, locks and small enamel and metal details.
 * Keep a generous gutter around the small colour ramps: distant mip levels sample across them. */
import type { AssetLibrary } from '../../assets';
import { encodePNG, rgb, type RGB } from '../../garments/textures';
import { clamp, lerpV, smoothstep as smooth } from '../../math';
import type { HumanParams } from '../../params';
import type { UV } from './surface';

const ramps = {
  line: ['32182d', '4b2435', '923547'],
  lips: ['72182c', 'b9444b', 'ffaca1'],
  rose: ['863b47', 'e28776', 'ffd2bd'],
  skin: ['ac5c57', 'f6bfa7', 'ffe4d5'],
  gold: ['5b2831', 'cc792a', 'ffed8f'],
  petal: ['550f26', 'a31931', 'ff4b47'],
  sea: ['0c2845', '007582', '6deedf'],
  shine: ['ffc455', 'ffe8a0', 'fffef2'],
  ink: ['241c3d', '453456', '836580'],
  violet: ['3c315a', '705877', 'b495ad'],
  root: ['1b183e', '3f3d71', '7670a2'],
  silver: ['736081', 'c6b4d2', 'fff8f3'],
  shadow: ['321d35', '8d3f4a', 'f59277'],
  inside: ['471227', 'a73147', 'f68877'],
  pearl: ['cc9790', 'fff1dd', 'fffefd'],
  teal: ['062c40', '0c687b', '00cecd'],
};
type Ramp = keyof typeof ramps;
const ids = Object.keys(ramps) as Ramp[];
export function swatch(key: Ramp, t = 0.5): UV {
  const i = ids.indexOf(key);
  return [(i % 8) * 128 + 14 + 100 * clamp(t, 0, 1), i < 8 ? 880 : 976];
}
export const skinUV = (x: number, y: number): UV => [256 + clamp(x, -155, 155) * 1.55, 20 + clamp(y - 85, 0, 350) * 1.35];
export const irisUV = (x: number, y: number): UV => [256 + x * 4.35, 670 + (y - 265) * 4.45];
// Hairline strokes follow brow expressions on a narrow strip below the iris.
export const browUV = (u: number, v: number): UV => [40 + u * 432, 786 + v * 32];
export const strandUV = (u: number, v: number, dark = false): UV => [526 + 484 * u, dark ? 524 + 294 * v : 10 + 492 * v];

const eyeTones: Record<string, string> = {
  blue: '437be3',
  bluegreen: '00a1a8',
  brown: '96512a',
  darkbrown: '733022',
  blackbrown: '5f413e',
  brownlight: 'cc8a36',
  deepblue: '254aba',
  green: '229750',
  grey: '6a89a4',
  ice: '8bd9ef',
  lightblue: '68bdf1',
};
const bell = (x: number) => Math.exp(-x * x);
const mul = (a: RGB, b: RGB): RGB => [(a[0] * b[0]) / 255, (a[1] * b[1]) / 255, (a[2] * b[2]) / 255];
const warm: RGB = [255, 247, 227],
  white: RGB = [255, 255, 253];

function face(x: number, y: number, soft: boolean): RGB {
  const a = Math.abs(x);
  let c = lerpV([255, 231, 216], [246, 183, 158], 0.55 * smooth(60, 142, a));
  const blush = bell((a - 75) / 37) * bell((y - 298) / 23);
  if (!soft) c = lerpV(c, [255, 118, 104], blush * (0.24 + 0.25 * smooth(0.83, 0.98, Math.cos((x + 0.76 * y) * 1.9))));
  c = lerpV(c, [179, 70, 70], 0.54 * bell((a - 70) / 42) * bell((y - 252 + 0.16 * (a - 64)) / 10));
  c = lerpV(c, [217, 113, 99], 0.31 * bell((a - 68) / 32) * bell((y - 279) / 8));
  c = lerpV(c, [246, 104, 91], 0.23 * bell(x / 12) * bell((y - 316) / 14));
  c = lerpV(c, [247, 113, 108], 0.45 * bell(x / 23) * bell((y - 362) / 7));
  c = lerpV(c, [198, 119, 103], 0.5 * smooth(112, 100, y + 0.14 * x) + 0.38 * smooth(125, 145, a));
  if (soft) {
    // A warm orbital wash below the crease, graduating to pink at the outer corner.
    const u = clamp((a - 30) / 76, 0, 1);
    const lid = 269 - u * 9 - 19 * Math.sin(Math.PI * u) ** 0.72;
    c = lerpV(c, [255, 210, 194], 0.11);
    c = lerpV(c, [190, 71, 65], 0.39 * bell((a - 77) / 40) * bell((y - lid + 5) / 10));
    c = lerpV(c, [208, 75, 82], 0.45 * bell((a - 100) / 17) * bell((y - 266 + 0.7 * (a - 100)) / 6));
    // One continuous direction on both cheeks keeps the hatch legible at a distance.
    const hatch = Math.cos((x + 0.71 * y) * 1.32);
    c = lerpV(c, [255, 126, 107], blush * (0.24 + 0.18 * smooth(0.67, 0.98, hatch)));
    c = lerpV(c, [250, 118, 126], 0.46 * bell((y - 359) / 5) * bell(x / 21));
    c = lerpV(c, [241, 144, 129], 0.33 * bell((y - 367) / 3.4) * bell(x / 15));
  }
  return c;
}

function brow(u: number, v: number): RGB {
  // The fine edge and semitransparent inner strokes share one continuous taper.
  const stroke = Math.cos((u + v * (0.023 + 0.076 * u)) * 119 + Math.sin(u * 22 + v * 2));
  const strand = smooth(0.3, 0.97, stroke);
  const rim = smooth(0.29, 0.06, v) + smooth(0.75, 0.97, v);
  return lerpV([186, 163, 173], [83, 62, 95], 0.21 + 0.37 * rim + (0.31 - 0.19 * u) * strand);
}

function eye(x: number, y: number, base: RGB, soft: boolean, portrait: boolean): RGB {
  if (soft) y = (y - 0.35) * 0.98;
  const r = Math.hypot(x / 17.7, y / 19),
    theta = Math.atan2(y, x);
  if (r > 1) return lerpV([255, 248, 237], [165, 126, 141], 0.8 * smooth(2, -10, y));
  const ray = 0.5 * Math.cos(31 * theta) + 0.32 * Math.sin(43 * theta + r) + 0.18 * Math.sin(73 * theta);
  let c = lerpV([27, 26, 66], base, smooth(-12, 6, y));
  c = lerpV(c, [255, 185, 44], smooth(-1, 11, y) * (0.96 + 0.22 * ray));
  c = lerpV(c, [35, 12, 46], smooth(0.81, 0.99, r) * 0.95);
  c = lerpV(c, [26, 20, 55], 0.98 * smooth(1.16, 0.9, Math.hypot(x / 6.15, (y + 2.4) / 9.3)));
  c = lerpV(c, [194, 255, 238], 0.46 * bell((r - 0.72) / 0.065) * smooth(-5, 11, y) * (0.82 + 0.36 * ray));
  c = lerpV(c, [255, 231, 129], smooth(12, 17, y) * 0.8);
  if (soft) {
    const edge = smooth(0.92, 0.78, r);
    c = lerpV(c, base, 0.55 * edge * bell((y - 2) / 9) * smooth(0.32, 0.62, r));
    c = lerpV(c, [254, 204, 75], 0.38 * edge * (1 + 0.55 * ray) * smooth(3, 13, y));
  }
  if (portrait) {
    // Interrupted radial strokes echo the colours above and below the pupil.
    const facets = 0.5 + 0.5 * Math.sin(23 * theta + 3 * r + 1.7 * ray);
    const ring = smooth(0.35, 0.56, r) * smooth(0.92, 0.78, r);
    c = lerpV(c, base, (0.28 + 0.49 * facets) * ring * smooth(9, 2, y));
    c = lerpV(c, [194, 255, 238], ring * bell((y + 0.8) / 4.8) * (0.04 + 0.39 * facets ** 3));
    c = lerpV(c, [255, 221, 100], ring * smooth(2, 10, y) * (0.14 + 0.55 * facets));
    c = lerpV(c, [41, 16, 47], 0.44 * smooth(0.82, 0.98, r));
  }
  for (const [a, b, size] of [
    [portrait ? -1 : soft ? -4 : -6, portrait ? -5.2 : -6, soft ? 3.35 : 3.6],
    [portrait ? 9 : 7, 6, 1.85],
    [portrait ? 4 : 1, -9, 1],
    [-9, 7, 1.2],
  ]) {
    const d = Math.hypot(x - a, y - b) / size;
    c = lerpV(c, white, 0.36 * bell(d * 0.44) + 0.64 * smooth(1, 0.84, d));
  }
  if (Math.abs(x) / (soft ? 3.9 : 4.7) + Math.abs(y - 10.5) / (portrait ? 6.3 : 7.6) < 1) c = lerpV([255, 177, 42], warm, smooth(6, 16, y));
  return c;
}

function hair(u: number, v: number, deep: boolean, base: RGB, shade: RGB): RGB {
  const tilt = u + 0.062 * Math.sin(6 * v + u * 2);
  const ridge = Math.sin(Math.PI * u);
  const plane = smooth(-0.08, 0.6, ridge) * (0.87 + 0.13 * Math.sin(tilt * 12 + v * 4));
  const light = Math.min(1, 0.44 + 0.435 * plane + 0.12 * Math.cos(v * 6 - 2) - 0.16 * smooth(0.72, 0.98, v));
  let c = lerpV(shade, base, light);
  if (deep) c = lerpV(mul(shade, [175, 198, 249]), c, 0.09 + 0.26 * ridge);
  const h = v + 0.08 * (u - 0.45);
  const sheen = bell((h - 0.38) / 0.11);
  const fine = bell((tilt - 0.27) / 0.016) + 0.7 * bell((tilt - 0.18) / 0.008) + 0.62 * bell((tilt - 0.7) / 0.019);
  const band = smooth(0.78, 0.93, Math.cos(16 * h + 0.54 * Math.sin(21 * tilt))) * smooth(0.32, 0.52, ridge) * sheen;
  const glint = (0.25 * sheen + 0.75 * band + fine * (0.54 * sheen + 0.32) + 0.1 * bell((tilt - 0.49) / 0.1)) * (deep ? 0.08 : 1);
  c = lerpV(c, [255, 249, 244], Math.min(0.96, glint * (0.21 + (base[0] + base[1]) / 602)));
  if (u > 0.82 - v * 0.18 && v > 0.39 + 0.13 * Math.cos(5 * u)) c = lerpV(c, shade, 0.22);
  if (tilt < 0.07 + 0.01 * Math.sin(v * 11) || tilt > 0.93 - 0.2 * bell((v - 0.05) / 0.19)) c = lerpV(c, shade, 0.24);
  const edge = Math.min(u, 1 - u);
  return lerpV(c, [54, 34, 71], 0.96 * smooth(0.042, 0.011, edge));
}

// The highlight is a cluster of tapered brushstrokes broken by a few long
// ribbons of reflected light. Keep dark hair dark, even under the highlights.
function silk(u: number, v: number, deep: boolean, base: RGB, shade: RGB, portrait = false): RGB {
  const edge = Math.min(u, 1 - u);
  const x = u + 0.043 * Math.sin(5.6 * v + 2 * u);
  const ridge = Math.sin(Math.PI * u);
  const value = (base[0] + base[1] + base[2]) / 765;
  const plane = smooth(0.03, 0.58, ridge) * (0.89 + 0.11 * Math.sin(9 * x + 2 * v));
  const rim = smooth(0.78, 0.81, x + 0.09 * Math.cos(8 * v));
  const core = 0.34 + 0.56 * plane - 0.17 * rim - 0.19 * smooth(0.64, 0.96, v);
  let c = lerpV(shade, base, core);
  if (deep) {
    const blue = mul(shade, portrait ? [151, 183, 247] : [104, 122, 206]);
    c = lerpV(blue, c, 0.04 + (1 - smooth(0.26, 0.74, v)) * 0.39 + 0.13 * ridge);
  } else {
    if (portrait) {
      const warmth = lerpV([29, 25, 55], [254, 202, 190], value);
      c = lerpV(c, warmth, 0.13 * ridge + 0.08);
    }
    const h = v - 0.287 + 0.046 * (u - 0.45);
    const sweep = bell(h / 0.138);
    const slash = (centre: number, width: number, offset: number, length: number) =>
      smooth(1, 0.61, Math.abs(x - centre - h * 0.8) / width + Math.abs(h - offset) / length);
    const flare = slash(0.38, 0.14, -0.014, 0.101) + slash(0.52, 0.16, 0.008, 0.049)
      + slash(0.635, 0.073, -0.013, 0.068) + slash(0.21, 0.052, 0.03, 0.067);
    const ribbons = bell((x - 0.24) / 0.022) + 0.74 * bell((x - 0.685) / 0.014) + 0.54 * bell((x - 0.306) / 0.008);
    const glint = (0.22 * sweep + 0.68 * flare + ribbons * (0.48 * sweep + 0.58) + 0.19 * bell((x - 0.45) / 0.095)) * ridge;
    c = lerpV(c, [255, 248, 234], Math.min(0.88, glint * (0.21 + (portrait ? 1 : 0.88) * value)));
    c = lerpV(c, shade, 0.19 * bell((x - 0.76) / 0.012) + 0.27 * smooth(0.123, 0.116, x));
  }
  return lerpV(c, [49, 32, 69], portrait ? 0.71 * smooth(0.036, 0.006, edge) : 0.9 * smooth(0.045, 0.012, edge));
}

export function atlas(lib: AssetLibrary, p: HumanParams): string {
  const base = rgb(p.hairColor),
    tint = rgb(p.skinTint),
    iris = rgb(eyeTones[p.eyes] ?? '497277');
  const soft = p.animeFace === 'soft';
  const portrait = soft && p.animeHair === 'windswept';
  const hairPaint = p.animeHair === 'crop' || p.animeHair === 'windswept' ? silk : hair;
  const name = 'anime-' + (portrait ? 'portrait-' : soft ? 'soft-' : '') + (hairPaint === silk ? 'silk-' : '') + [base, tint, iris].flat().join('-') + '.png';
  if (lib.hasTexture(name)) return name;
  const ramp = ids.map((id) => ramps[id].map(rgb));
  const shade = lerpV([23, 19, 43], [88, 73, 117], (base[0] + base[1]) / 510);
  const pixels = new Uint8Array(1024 * 1024 * 4);
  for (let j = 0, k = 0; j < 1024; j++)
    for (let i = 0; i < 1024; i++, k += 4) {
      let c: RGB;
      if (j >= 832) {
        const stops = ramp[(i >> 7) + (j >= 928 ? 8 : 0)];
        const t = clamp(((i % 128) - 14) / 100, 0, 1);
        c = t < 0.5 ? lerpV(stops[0], stops[1], t * 2) : lerpV(stops[1], stops[2], t * 2 - 1);
        if (i >> 7 === 3 && j < 928) c = mul(c, tint);
      } else if (soft && i < 512 && j >= 779) {
        c = brow((i - 40) / 432, clamp((j - 786) / 32, 0, 1));
      } else if (i < 512) {
        c = j < 512 ? mul(face((i - 256) / 1.55, 85 + (j - 20) / 1.35, soft), tint) : eye((i - 256) / 4.35, (j - 670) / 4.45, iris, soft, portrait);
      } else {
        const dark = j >= 512;
        c = hairPaint(clamp((i - 526) / 484, 0, 1), dark ? (j - 524) / 294 : (j - 10) / 492, dark, base, shade, portrait);
      }
      for (let a = 0; a < 3; a++) pixels[k + a] = clamp(Math.round(c[a]), 0, 255);
      pixels[k + 3] = 255;
    }
  lib.registerTexture(name, encodePNG(1024, 1024, pixels, false, 3));
  return name;
}
