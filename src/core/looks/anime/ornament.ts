import { add, scale, smoothstep, type Vec3 } from '../../math';
import type { AnimeHair } from './options';
import { swatch } from './paint';
import type { Surface } from './surface';

const { sin, cos, PI, abs } = Math;
const tau = PI * 2;

function metal(x: number, y: number, z: number) {
  const light = -0.27 * x - 0.68 * y + 0.61 * z;
  return light > 0.7 ? swatch('shine', 0.86) : swatch('gold', 0.63 + 0.53 * light);
}

const sweptPin: Vec3 = [174, 147, 80];

/** Seat the temple strands below the flower. Work in the tilted plane of the pin,
 * fading out at the petal tips to keep the lateral contour and loose ends. */
export function tuckUnderPin(p: Vec3) {
  const x = p[0] - sweptPin[0], y = p[1] - sweptPin[1], z = p[2] - sweptPin[2];
  const r = Math.hypot(0.661 * x - 0.75 * z, y);
  const d = 0.746 * x - 0.11 * y + 0.657 * z;
  const depth = smoothstep(91, 46, r) * Math.max(0, d + 10);
  p[0] -= 0.746 * depth;
  p[1] += 0.11 * depth;
  p[2] -= 0.657 * depth;
}

/** A camellia built on a tilted plane tangent to the left temple. The cups share a centre, not a silhouette. */
function flower(s: Surface, low: boolean, centre: Vec3, swept: boolean) {
  const out: Vec3 = swept ? [0.746, -0.11, 0.657] : [0.698, -0.11, 0.706],
    right: Vec3 = swept ? [0.661, 0, -0.75] : [0.711, 0, -0.703],
    down: Vec3 = swept ? [0.083, 0.994, 0.073] : [0.077, 0.994, 0.078];
  const point = (x: number, y: number, h: number) => add(centre, add(add(scale(right, x), scale(down, y)), scale(out, h)));
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.32 * layer) * tau) / count - 0.23;
      const length = (swept ? [75, 52] : [69, 49])[layer] + 3 * cos(i * 4.3);
      s.grid(low ? 7 : 12, low ? 7 : 12, (u, v) => {
        const a = 2 * u - 1;
        const r = length * (0.096 + 0.923 * v) - v * v * (18 * a * a + 2 * cos(4 * a));
        const w = (0.11 + 0.89 * sin(v * 1.89)) * ((swept ? 38 : 35) - 8 * layer) * a;
        const x = cos(angle) * r - sin(angle) * w,
          y = sin(angle) * r + cos(angle) * w;
        const lift = 8 * sin(PI * v) + 7 * abs(a) + 9 * a * v + layer * 14;
        const p = point(x, y, lift + 10 * v + 2 * cos(5 * a));
        const t = (swept ? 0.06 : 0.025) + 0.75 * v + 0.14 * cos(4 * a + angle) - 0.17 * a * a - 0.14 * sin(angle) + 0.05 * layer;
        return { p, uv: swatch('petal', u === 0 || u === 1 || v === 1 ? 0.02 : t) };
      });
    }
  }
  for (let i = 0; i < 13; i++) {
    const angle = (tau * i) / 13,
      r = 15 + 2.6 * sin(3.4 * i);
    const pin = (t: number) => point(r * cos(angle) * t, r * sin(angle) * t, 24 + 8 * t);
    s.stroke(3, pin, () => 1.15, swatch('gold', 0.85), 4);
    s.bead(pin(1), [2.7, 3.4, 2.7], metal, low ? 6 : 9);
  }
  s.bead(point(0, 0, 29), [9, 9, 9], metal, low ? 8 : 16);
  s.bead(point(0, -2, 36), [4.5, 4.5, 4.5], metal);
}

/** Two articulated-looking strings of beads and a faceted turquoise drop. All are rigid to the skull. */
export function drawOrnament(s: Surface, low: boolean, cut: AnimeHair = 'bob') {
  const centre: Vec3 = cut === 'bob' ? [174, 151, 91] : cut === 'windswept' ? sweptPin : [175, 154, 102];
  // The short cut has less volume at the temple. Anchor the pin all the way into its cap.
  if (cut !== 'bob') s.stroke(3, (t) => [centre[0] - 67 * t, centre[1], centre[2] - 43 * t], () => 3.4, swatch('gold', 0.09));
  flower(s, low, centre, cut === 'windswept');
  for (const sign of [-1, 1]) {
    const chain = (t: number): Vec3 => {
      if (cut === 'bob') return [192 + sign * 7 + sin(t * PI) * 13, 200 + 191 * t, 82 - sign * 10 + sin(t * PI) * 4];
      // The swept lock turns back over the ear. Let the beads clear its outer arc.
      if (cut === 'windswept') return [183 + sign * 7 + 14 * sin(t * PI), 195 + 206 * t, 35 - sign * 8 + 28 * (1 - t) ** 2];
      return [187 + sign * 7 + sin(t * PI) * 12, 200 + 191 * t, 94 - sign * 10 + 8 * sin(t * PI)];
    };
    s.stroke(12, chain, () => 2.4, swatch('gold', 0.16));
    const n = sign < 0 ? 17 : 18;
    for (let i = 0; i <= n; i++) {
      const r = i === n ? 6.4 : 4.2;
      s.bead(chain(i / n), [r, r * 1.24, r], metal, low ? 6 : 10);
    }
    if (sign === 1) {
      const [x, y, z] = chain(1);
      const radius = (v: number) => 10.4 * sin(PI * (0.002 + 0.996 * v) ** 1.52) ** 0.63;
      s.grid(12, 12, (u, v) => {
        const a = tau * u,
          r = radius(v);
        const t = 0.63 * v + 0.23 * cos(a) + 0.19 * sin(a) + 0.17 * cos(5 * a) + 0.04;
        return { p: [x + r * sin(a), y + 6 + 46 * v, r * cos(a) + z], uv: swatch('sea', t) };
      });
      for (let a = 0; a < 4; a++)
        s.stroke(
          15,
          (t) => [x + radius(t) * sin(0.78 + (a * PI) / 2), y + 6 + 46 * t, z + radius(t) * cos(0.78 + (a * PI) / 2)],
          () => 1.28,
          swatch('gold', 0.8)
        );
      s.bead([x + 3, y + 29, z + 10], [1.4, 3.2, 1.4], () => swatch('pearl', 0.9), 7);
    }
  }
  for (const d of [-1, 1]) {
    if (cut !== 'bob') s.stroke(3, (t) => [120 * d, 319, 31 + 21 * t], () => 1.8, swatch('gold', 0.34));
    s.bead([120 * d, 319, 52], [4.5, 7, 5], metal, 9);
    s.stroke(
      3,
      (t) => [120 * d, 319 + 26 * t, 52 + 6 * t],
      () => 1.75,
      swatch('gold', 0.67)
    );
    s.stroke(
      4,
      (t) => [d * (120 + 9 * sin(tau * t)), 360 - 18 * cos(tau * t), 58],
      () => 2.2,
      swatch('gold', 0.86)
    );
    s.bead([120 * d, 360, 58], [4.1, 10, 4.1], (x, y, z) => swatch('sea', 0.5 + 0.39 * y + 0.3 * z + 0.14 * x), 8);
  }
}
