// Aster silk shading from medias_ara.py, piernas.py and atelier.py (MIT).
// Each section gives y, centre x/z and radii x/z in mm, then the height
// on the illustration. The final coordinate increases towards the foot.
const sections = [
  [160, 166, 25, 24, 31, 900], [225, 164, 21, 30, 35, 866],
  [265, 162, 18, 36, 41, 831], [310, 158, 16, 44, 47, 782],
  [360, 155, 17, 52, 53, 736], [390, 153, 19, 52, 54, 712],
  [435, 148, 23, 52, 53, 675], [464, 142, 31, 52, 51, 656],
  [489, 135, 43, 52, 53, 643], [510, 129, 51, 53, 55, 627],
  [555, 120, 55, 54, 59, 601], [605, 114, 56, 59, 66, 566],
  [655, 109, 55, 68, 75, 533], [680, 107, 56, 73, 77, 517],
  [720, 103, 55, 80, 80, 492], [760, 99, 49, 83, 82, 467],
  [824, 97, 23, 86, 98, 430],
];

const { PI, sin, cos, exp } = Math;
const clamp = (v) => Math.max(0, Math.min(1, v));
const rgb = (hex) => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const shade = (colour, factor) => colour.map((v) => clamp(v * factor));
const gauss = (v, centre, width) => exp(-(((v - centre) / width) ** 2));

function mix(a, b, t) {
  t = clamp(t);
  return a.map((v, i) => v + (b[i] - v) * t);
}

function smooth(lo, hi, value) {
  const t = clamp((value - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

function light(angle, centre, width) {
  // Keep highlights continuous at the seam on the back of the leg.
  const delta = (angle - centre + PI) % (2 * PI);
  return gauss(delta < 0 ? delta + 2 * PI : delta, PI, width);
}

function hem(a) {
  const x = sin(a);
  const front = 517 - 17 * x + 2 * x * x;
  const rear = 524.9 - 6 * x + 15 * x * x;
  return front + (rear - front) * smooth(0.48, -0.43, cos(a)) + 0.45 * cos(6 * a - 0.32);
}

function silk(a, h, side, edge) {
  const thigh = gauss(h, 519, 55);
  const knee = gauss(h, 636, 21);
  const calf = gauss(h, 729, 49);
  const hollow = gauss(h, 671, 21);
  const ankle = smooth(772, 860, h);
  let base = mix(rgb(0x333242), rgb(0x2e2d3b), 0.42 * ankle + 0.67 * hollow);

  // The highlight narrows at the shin. Reflected light peaks over the calf.
  const front = 0.057 + 0.113 * thigh - 0.063 * knee + 0.021 * side + 0.044 * sin((h - 608) / 37);
  const key = light(a, front, 0.406 + 0.116 * thigh - 0.05 * knee);
  const outer = light(a, PI / 2 + 0.08, 0.42);
  const inner = light(a, -PI / 2 - 0.1, 0.39);
  const rear = PI + 0.012 + 0.06 * gauss(h, 699, 31);
  const back = light(a, rear, 0.48 + 0.06 * thigh - 0.085 * knee);
  let glow = (0.08 + 0.55 * thigh + 0.26 * knee + 0.235 * calf - 0.06 * hollow) * key;
  glow += (0.04 + 0.53 * thigh + 0.21 * knee + 0.39 * calf) * outer;
  glow += (0.04 + 0.3 * thigh + 0.06 * knee + 0.17 * calf) * inner;
  glow += (0.068 + 0.58 * gauss(h, 530, 70) + 0.144 * knee + 0.55 * gauss(h, 698, 44)) * back;
  glow += light(a, rear, 0.11) * (0.084 * thigh + 0.066 * calf + 0.034 * knee);
  glow += light(a, front + 0.02, 0.147) * (0.1 * thigh + 0.047 * knee + 0.034 * calf);
  glow += (0.168 + 0.044 * knee) * gauss(h, 602, 85) * key;
  glow += light(a, front - 0.046, 0.27) * 0.071 * gauss(h, 628, 11);
  glow += light(a, -0.32, 0.21) * 0.042 * gauss(h, 566, 36);
  base = mix(base, mix(rgb(0x7b6f88), rgb(0x816c7d), thigh), glow);

  const blue = 0.09 + 0.08 * ankle + 0.09 * hollow + 0.06 * knee;
  const rim = light(a, -0.99, 0.14) + light(a, 1, 0.13) + light(a, 2.2, 0.14) + 0.7 * light(a, -2.16, 0.15);
  base = mix(base, rgb(0x707399), blue * rim);
  base = mix(base, rgb(0x242331), 0.28 * gauss(h, 666, 13) * light(a, -0.24, 0.28));
  base = mix(base, rgb(0x191721), 0.67 * (1 - smooth(edge - 0.5, edge + 0.47, h)));
  base = mix(base, rgb(0x191824), 0.74 * (1 - smooth(487, 526, h)));
  const grain = sin(a * 357 + h * 5.07 + cos(a * 67 + h * 13.83) * 3.5);
  return shade(base, 1 + (0.008 + 0.018 * thigh) * grain);
}

/** Return floating-point sRGB in [0, 1] at a mould position in mm (+Y up, +Z front). */
export function stockingColour(x, y, z) {
  let i = 1;
  while (i < sections.length - 1 && y > sections[i][0]) i++;
  const lo = sections[i - 1], hi = sections[i];
  const [, cx, cz, rx, rz, h] = mix(lo, hi, (y - lo[0]) / (hi[0] - lo[0]));
  const a = Math.atan2((Math.abs(x) - cx) / rx, (z - cz) / rz);
  const side = x > 0 ? 1 : -1;
  const edge = hem(a);
  let colour;
  // Interpolate across the shadow so its edge doesn't follow the mesh rings.
  if (Math.abs(h - edge) < 10) {
    const lit = silk(a, Math.max(h, edge + 0.52), side, edge);
    const dark = silk(a, Math.min(h, edge - 0.52), side, edge);
    colour = mix(dark, lit, smooth(edge - 10, edge + 10, h));
  } else {
    colour = silk(a, h, side, edge);
  }
  colour = mix(colour, rgb(0x1e1b2e), 0.81 * smooth(712, 792, y));
  return shade(colour, 0.63 + 0.37 * smooth(209, 235, y));
}
