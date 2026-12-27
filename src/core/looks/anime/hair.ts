import { add, clamp, cross, normalize, scale, sub, type Vec3 } from '../../math';
import type { AnimeHair } from './options';
import { drawCrop, drawWindswept } from './cuts';
import { tuckUnderPin } from './ornament';
import { strandUV, swatch } from './paint';
import { curve, type Surface } from './surface';

const { sin, cos, PI, abs } = Math;
// x, y, z, half-width, and bearing about the head, in radians.
export type Knot = [number, number, number, number, number];

export type Lock = (knots: Knot[], deep?: boolean, thin?: boolean) => void;

export function drawHair(s: Surface, low: boolean, cut: AnimeHair = 'bob', pin = true, portrait = false) {
  let count = 0;
  // A lock follows a space curve. Its two arched faces meet along the edges and the tip.
  function lock(knots: Knot[], deep = false, thin = false) {
    const sample = curve(knots);
    // Smooth the key points of the longer cut before constructing a frame.
    // This takes the corners off the part and the tight turns below the ear.
    const path = cut !== 'windswept' ? sample : (t: number): Knot => {
      const radius = 0.52 / (knots.length - 1);
      const reach = Math.min(radius, t, 1 - t);
      const p = sample(t);
      const left = sample(t - reach), right = sample(t + reach);
      return p.map((v, i) => v + 0.29 * (left[i] + right[i] - 2 * v)) as Knot;
    };
    const phase = sin((count++ + 1) * 5.71);
    const center = (t: number) => path(t).slice(0, 3) as Vec3;
    // The entire cross-section and its underside share a frame.
    const h = (knots.length - 1) * (low ? 3 : 5);
    const frames = Array.from({ length: h + 1 }, (_, i) => {
      const t = i / h;
      const [x, y, z, r, a] = path(t);
      const dir = normalize(sub(center(Math.min(1, t + 0.001)), center(Math.max(0, t - 0.001))));
      const side = normalize(cross(dir, [sin(a), -clamp((160 - y) / 100, 0, 1.6), cos(a)]));
      const normal = cross(side, dir);
      return { x, y, z, a, side, normal, radius: Math.max(0.07, r) };
    });
    for (const under of [false, true]) {
      const w = under || low || thin ? 4 : 8;
      s.grid(
        w,
        h,
        (u, t) => {
          const { x, y, z, a, side, normal, radius } = frames[Math.round(t * h)];
          const lift = (under ? -0.14 : 0.275) * Math.min(35, radius) * sin(PI * u) ** 0.78;
          const p = add(add([x, y, z], scale(side, radius * (2 * u - 1))), scale(normal, lift));
          // Shape the two faces together so the edges stay joined.
          if (pin && cut === 'windswept') tuckUnderPin(p, portrait);
          // The long cut fans out behind the ear and curls back in at the nape.
          if (cut === 'windswept' && p[2] < 0) {
            const wave = Math.exp(-(((p[1] - 271) / 135) ** 2));
            p[2] *= 1 + (portrait ? 0.04 + 0.074 * wave : 0.045 + 0.155 * wave) * clamp(-p[2] / 135, 0, 1);
          }
          if (cut === 'windswept' && p[1] < 80) {
            const offset = p[0] - 26 + 0.00028 * (p[2] - 45) ** 2;
            const crease = 7 * Math.exp(-((offset / 15) ** 2));
            const left = 16 * Math.exp(-(((offset + 42) / 41) ** 2));
            const right = 12 * Math.exp(-(((offset - 32) / 34) ** 2));
            const dome = 4 + (p[0] - 9) ** 2 / 376 + p[2] ** 2 / 352;
            p[1] += (dome - p[1]) * (portrait ? 0.32 : 0.64) * clamp((60 - p[1]) / 46, 0, 1);
            p[1] += (crease - left - right) * (1 - p[1] / 80) ** 2;
          }
          if (cut === 'windswept' && !under && !deep) {
            const sweep = sin(PI * u);
            const across = u - (portrait ? 0.051 : 0.014) * sin(2 * PI * u) + 0.023 * sin(4 * PI * u) + 0.04 * phase * sweep;
            const silver = 0.11 + 0.275 * clamp((abs(a) - 0.85) * 2.4, 0, 1);
            const shine = Math.exp(-(((y - 274 - 24 * phase + 39 * (u - 0.35)) / 48) ** 2)) * sweep ** 3;
            const band = (y + 22 * phase) / 426 + (portrait ? 0.104 : 0.062) * phase * (2 * u - 1);
            return { p, uv: strandUV(across, clamp(band - shine * silver, 0, 1)) };
          }
          // The new cuts catch the same light at the same height, even on locks of different lengths.
          const v = cut === 'bob' ? t : clamp((y + 21 * phase) / 405 + 0.072 * phase * (2 * u - 1), 0, 1);
          return { p, uv: strandUV(u, v, deep || under) };
        },
        under
      );
    }
  }

  if (cut === 'crop') return drawCrop(s, low, lock);
  if (cut === 'windswept') return drawWindswept(s, low, lock, pin, portrait);

  // The violet lining shows through gaps left by the longer, brighter locks.
  s.grid(low ? 40 : 72, low ? 16 : 30, (u, t) => {
    const a = (2 * u - 1) * PI;
    const lower = 110 + 245 * clamp((abs(a) - 0.49) / 0.92, 0, 1);
    const y = 20 + (lower - 20) * t;
    const r = Math.max(0.004, Math.sqrt(1 - Math.max(0, 197 - y) ** 2 / 178 ** 2));
    const x = 160 * r * sin(a) + 20 * (1 - r),
      z = (cos(a) > 0 ? 189 : 182) * r * cos(a);
    return { p: [x, y, z], uv: y < 240 ? swatch('silver', 0.49 - 0.34 * t) : swatch('root', 0.25 + 0.36 * (1 - t)) };
  });

  // Two rows start at different depths, parting at the temples and swaying in opposite directions.
  for (const d of [-1, 1]) {
    const polar = (a: number, y: number, r: number, w: number, crown = false): Knot => [
      r * sin(a) * d + (crown ? 16 : 0),
      y,
      (r + 8) * cos(a),
      w,
      d * a,
    ];
    for (let i = 0; i <= 5; i++) {
      const a = 1.28 + 0.345 * i,
        t = sin(i * 4.51 + d);
      lock(
        [
          polar(a, 149, 138, 35),
          polar(a, 260, 158, 39),
          polar(a + 0.06, 356, 153, 33),
          polar(a - 0.01, 398 + t * 12, 125, 21),
          polar(a - 0.18, 431 + t * 18, 113, 0.18),
        ],
        true
      );
    }
    for (let i = 0; i <= 6; i++) {
      const a = 1.11 + 0.319 * i,
        k = sin(i * 2.48 + d * 0.62);
      const end = 393 + 27 * k + 19 * (i / 6);
      lock([
        polar(a + 0.12, 14, 8, 8, true),
        polar(a + 0.05, 54, 105, 32),
        polar(a - 0.04, 144, 162, 49),
        polar(a, 245, 181 + 9 * k, 43),
        polar(a + 0.09, 323, 193 + 17 * k, 36),
        polar(a + 0.13, end - 22, 176 + 10 * k, 22),
        polar(a + 0.03, end, 145 + 5 * k, 0.22),
      ]);
    }
    for (let i = 0; i < 5; i++) {
      const a = 1.29 + i * 0.395,
        k = sin(3.3 * i + 0.6 * d);
      lock([
        polar(a - 0.3, 10, 6, 3, true),
        polar(a - 0.06, 49, 102, 17),
        polar(a, 145, 178, 34),
        polar(a + 0.17, 231, 198 + 11 * k, 39),
        polar(a + 0.36, 300, 202 + 14 * k, 23),
        polar(a + 0.28, 360 + 25 * k, 212 + 13 * k, 0.1),
      ]);
    }
    // Two longer outer locks cross over the shorter ones at the nape.
    lock([
      [15, 15, -53, 4, 3 * d],
      [81 * d, 58, -120, 29, 2.62 * d],
      [128 * d, 161, -162, 43, 2.59 * d],
      [113 * d, 251, -192, 32, 2.5 * d],
      [47 * d, 316, -207, 23, 2.85 * d],
      [12 * d, 367, -191, 0.1, 3 * d],
    ]);
    lock([
      [26, 28, -65, 4, 3.05 * d],
      [109 * d, 99, -128, 18, 2.5 * d],
      [162 * d, 191, -140, 28, 2.4 * d],
      [138 * d, 273, -167, 24, 2.3 * d],
      [86 * d, 347, -187, 16, 2.67 * d],
      [17 * d, 402, -160, 0.15, 3 * d],
    ]);
    // Two narrow wisps curl clear of the bob in silhouette.
    lock(
      [
        [96 * d, 73, 34, 1, d * 1.15],
        [167 * d, 170, 47, 7, d * 0.86],
        [211 * d, 243, 27, 10, d * 0.77],
        [224 * d, 296, 1, 6, d * 0.5],
        [207 * d, 341, 7, 0.1, d * 0.4],
      ],
      false,
      true
    );
    lock(
      [
        [140 * d, 126, 59, 0.18, d * 0.7],
        [185 * d, 185, 33, 3, d * 0.6],
        [190 * d, 228, 44, 0.1, d * 0.63],
      ],
      false,
      true
    );
    lock([
      [150 * d, 213, 62, 8, d * 0.75],
      [187 * d, 275, 33, 16, d * 0.8],
      [223 * d, 320, 18, 10, d * 0.62],
      [211 * d, 376, 4, 6, d * 0.46],
      [187 * d, 388, 0, 0.1, d * 0.32],
    ]);
    // Narrow locks separate the ears from the line of the jaw.
    lock([
      [123 * d, 191, 109, 16, d * 0.58],
      [134 * d, 281, 85, 14, d * 0.67],
      [108 * d, 355, 83, 15, d * 0.64],
      [110 * d, 421, 91, 13, d * 0.68],
      [87 * d, d > 0 ? 464 : 480, 112, 0.1, d * 0.28],
    ]);
    lock([
      [125 * d, 204, 109, 9, d * 0.7],
      [114 * d, 272, 103, 9, d * 0.62],
      [99 * d, 316, 100, 6, d * 0.65],
      [71 * d, 336, 129, 0.14, d * 0.42],
    ]);
  }

  // The asymmetric part above the left eyebrow. Front locks pass in front of the crown, then curl away.
  const fringe: Knot[][] = [
    [
      [26, 78, 151, 3, 0.05],
      [53, 84, 166, 17, 0.18],
      [82, 126, 166, 22, 0.31],
      [98, 190, 141, 21, 0.52],
      [124, 251, 91, 0.14, 0.8],
    ],
    [
      [20, 40, 122, 2, 0.06],
      [60, 29, 94, 15, 0.1],
      [111, 74, 110, 36, 0.34],
      [155, 161, 94, 36, 0.55],
      [182, 235, 61, 24, 0.73],
      [218, 264, 32, 0.13, 0.8],
    ],
    [
      [25, 84, 179, 1, 0.17],
      [45, 71, 182, 16, 0.16],
      [80, 104, 186, 25, 0.3],
      [106, 174, 156, 32, 0.44],
      [132, 221, 130, 29, 0.36],
      [179, 264, 87, 0.1, 0.56],
    ],
    [
      [27, 100, 181, 3, 0.09],
      [50, 91, 188, 11, 0.12],
      [78, 123, 181, 17, 0.32],
      [95, 193, 156, 11, 0.4],
      [125, 245, 124, 0.12, 0.45],
    ],
    [
      [25, 52, 136, 4, 0],
      [-15, 29, 114, 22, -0.06],
      [-92, 74, 128, 43, -0.35],
      [-137, 156, 109, 44, -0.67],
      [-185, 227, 91, 23, -0.66],
      [-210, 305, 45, 0.14, -0.7],
    ],
    [
      [22, 75, 161, 4, 0.1],
      [-13, 66, 174, 25, -0.11],
      [-70, 115, 188, 40, -0.22],
      [-117, 206, 162, 28, -0.63],
      [-169, 286, 88, 26, -0.61],
      [-220, 299, 42, 0.14, -0.6],
    ],
    [
      [24, 75, 163, 5, 0.17],
      [10, 93, 187, 20, 0.01],
      [8, 161, 198, 23, 0.05],
      [-1, 235, 177, 18, 0.02],
      [-24, 289, 160, 0.11, -0.07],
    ],
    [
      [18, 77, 167, 4, 0.06],
      [-8, 91, 193, 19, 0.06],
      [-19, 155, 206, 36, -0.1],
      [-20, 214, 193, 20, -0.11],
      [-30, 245, 174, 8, -0.21],
      [-44, 275, 165, 0.12, -0.2],
    ],
    [
      [16, 66, 158, 5, 0.08],
      [-25, 79, 186, 22, -0.1],
      [-52, 145, 205, 36, -0.23],
      [-99, 197, 181, 26, -0.3],
      [-145, 256, 130, 14, -0.59],
      [-214, 314, 89, 0.15, -0.56],
    ],
    [
      [23, 65, 157, 6, 0.04],
      [-33, 37, 148, 26, -0.18],
      [-91, 86, 171, 36, -0.41],
      [-134, 171, 140, 28, -0.52],
      [-185, 239, 107, 15, -0.49],
      [-253, 239, 66, 0.16, -0.3],
    ],
    [
      [25, 64, 149, 4, 0],
      [-7, 29, 123, 15, -0.05],
      [-61, 47, 171, 21, -0.17],
      [-94, 105, 182, 26, -0.28],
      [-134, 197, 153, 24, -0.44],
      [-196, 242, 128, 0.1, -0.58],
    ],
    [
      [25, 75, 171, 3, 0.05],
      [0, 48, 167, 16, 0.02],
      [-47, 73, 209, 25, -0.08],
      [-76, 139, 214, 28, -0.22],
      [-111, 195, 190, 18, -0.34],
      [-159, 202, 160, 0.14, -0.42],
    ],
    [
      [-132, 163, 141, 12, -0.7],
      [-157, 233, 118, 20, -0.5],
      [-178, 294, 104, 24, -0.3],
      [-146, 351, 69, 13, -0.38],
      [-111, 409, 43, 0.1, -0.4],
    ],
    [
      [-113, 207, 129, 7, -0.6],
      [-128, 254, 108, 10, -0.5],
      [-124, 298, 86, 8, -0.38],
      [-86, 332, 130, 0.1, -0.43],
    ],
    [
      [-171, 246, 89, 4, -0.7],
      [-203, 279, 95, 15, -0.49],
      [-235, 337, 68, 8, -0.33],
      [-212, 401, 36, 0.1, -0.5],
    ],
  ];
  for (const d of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const angle = 0.36 * i + 0.14;
      lock([
        [20, 12, -27, 9, d * 0.3],
        [19 + d * 32 * angle, 15 + 6 * i, 51, 23, d * 0.18],
        [20 + d * 75 * angle, 42 + 18 * i, 126 - 17 * i, 41, d * 0.38],
        [27 + d * 105 * angle, 84 + 24 * i, 170 - 21 * i, 34, d * 0.6],
        [29 + d * 118 * angle, 110 + 34 * i, 134 - 9 * i, 0.2, d * 0.65],
      ]);
    }
  }
  for (const knots of fringe) lock(knots);
  // Narrow locks follow the part over the forehead and sweep away from the eye.
  lock([
    [25, 94, 191, 2, 0],
    [11, 59, 175, 12, -0.15],
    [-26, 45, 162, 18, -0.1],
    [-87, 96, 187, 23, -0.2],
    [-118, 159, 189, 13, -0.28],
    [-176, 215, 163, 0.12, -0.48],
  ]);
  lock([
    [25, 94, 187, 1, 0],
    [45, 64, 177, 9, 0.12],
    [70, 77, 172, 16, 0.3],
    [99, 124, 176, 12, 0.41],
    [141, 195, 146, 0.16, 0.6],
  ]);
  lock(
    [
      [-7, 102, 202, 2, -0.1],
      [-42, 144, 219, 9, -0.19],
      [-91, 192, 203, 11, -0.21],
      [-141, 208, 187, 7, -0.6],
      [-178, 197, 161, 0.12, -0.66],
    ],
    false,
    true
  );
}
