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

// Keep the full gold highlight inside one ramp. Adjacent metal vertices
// must not interpolate through the red petal and blue gem tiles.
function polished(x: number, y: number, z: number) {
  return swatch('gold', 0.46 + 0.54 * (0.22 * x - 0.86 * y + 0.44 * z));
}

const sweptPin: Vec3 = [155, 155, 21];
const portraitPin: Vec3 = [139, 164, 13];
// The raised brow and the orbit lie slightly outside the ellipse at the temple.
const temple = (p: Vec3) => 13 * smoothstep(154, 227, p[1]) * smoothstep(20, 108, p[2]);
const facing: Vec3 = [0.769, -0.132, 0.625];
const tangent: Vec3 = [0.631, 0, -0.776];

function sweptChain(sign: number, t: number, portrait: boolean): Vec3 {
  // Both cords leave the underside of the pin, then drape across the temple wave.
  const tuck = 1 - smoothstep(0, 0.18, t);
  const hang = portrait ? smoothstep(0.07, 0.35, t) : 0;
  return [
    173 + sign * 7 + (portrait ? 4 : 7) * sin(PI * t) - (portrait ? 13 : 7) * tuck + 3 * hang,
    195 + 204 * t,
    10 - sign * 7.5 + 15 * (1 - t) ** 2 - 10 * tuck + 3 * hang,
  ];
}

/** Compress the whole volume gradually so overlapping locks retain their
 * order under the pin and fall behind the vertical strings of beads. */
export function tuckUnderPin(p: Vec3, portrait = false) {
  if (p[0] < 20 || p[2] < -161 || p[1] < 25 || p[1] > 410) return;
  const x = p[0] - sweptPin[0], y = p[1] - sweptPin[1], z = p[2] - sweptPin[2];
  const r = Math.hypot(tangent[0] * x + tangent[2] * z, y);
  const d = facing[0] * x + facing[1] * y + facing[2] * z + 6;
  const depth = smoothstep(113, 52, r) * 0.41 * (d + Math.sqrt(d * d + 130));
  p[0] -= facing[0] * depth;
  p[1] -= facing[1] * depth;
  p[2] -= facing[2] * depth;
  const ease = smoothstep(125, 216, p[1]) * smoothstep(410, 345, p[1]) * smoothstep(-149, -2, p[2]);
  const rise = p[0] - 146;
  p[0] -= ease * 0.42 * (rise + Math.sqrt(rise * rise + 144));
  if (portrait && p[2] > 78) {
    // Continue the indentation up to the leading edge of the corolla.
    const side = smoothstep(68, 125, p[0]) * smoothstep(78, 123, p[2]);
    const fan = side * smoothstep(111, 0, abs(y));
    p[0] -= 20 * fan;
    p[2] += 8 * fan;
  }
  if (portrait) {
    // Compress the covered locks without collapsing them onto the same shell.
    // Leave room for the raised brow and maintain the order of the overlapping strands.
    const angle = Math.atan2(0.8 * p[2], p[0]);
    const fan = smoothstep(-0.46, -0.22, angle) * smoothstep(1.23, 0.9, angle)
      * smoothstep(118, 70, abs(p[1] - portraitPin[1]));
    const radius = Math.hypot(p[0], p[2] * 0.8);
    if (radius > 134) {
      const f = 1 - fan * (0.68 * (radius - 134) - temple(p)) / radius;
      p[0] *= f;
      p[2] *= f;
    }
  }
}

/** A camellia built on a tilted plane tangent to the left temple. The cups share a centre, not a silhouette. */
function flower(s: Surface, low: boolean, centre: Vec3, swept: boolean, portrait: boolean) {
  const out: Vec3 = swept ? facing : [0.698, -0.11, 0.706],
    right: Vec3 = swept ? tangent : [0.711, 0, -0.703],
    down: Vec3 = swept ? [0.102, 0.991, 0.083] : [0.077, 0.994, 0.078];
  const point = (x: number, y: number, h: number) => add(centre, add(add(scale(right, x), scale(down, y)), scale(out, h)));
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.32 * layer) * tau) / count - (swept ? 0.43 : 0.23);
      const length = (swept ? [72, 47] : [69, 49])[layer] + 3 * cos(i * 4.3);
      s.grid(low ? 7 : 12, low ? 7 : 12, (u, v) => {
        const a = 2 * u - 1;
        if (swept) {
          // A rolled lip and a darker fold on the sheltered side of each petal.
          const r = length * (0.10 + 0.90 * v) - v * v * (length * 0.34 * a * a + 2.4 * cos(4 * a));
          const w = (0.11 + 0.89 * sin(v * 2.02)) * (39 - 9 * layer) * a;
          const height = 4 + 14 * layer + 6 * sin(PI * v) + 5 * a * a + 10 * a * Math.sqrt(v) + 4 * v + 0.7 * cos(4 * a);
          const p = point(cos(angle) * r - sin(angle) * w, sin(angle) * r + cos(angle) * w, height);
          let rear = 0;
          if (portrait) {
            // Curve the petals around the temple. Preserve their width in profile.
            const turn = smoothstep(14, 48, centre[2] - p[2]);
            const spread = smoothstep(0, 74, centre[0] - p[0] + 0.83 * (p[2] - centre[2]));
            p[0] += 5 * turn - 10 * spread;
            p[1] += 2 * sin(angle) * v;
            p[2] += 38 * spread + 9 * turn + (layer ? 3 : 19) * smoothstep(159, 208, p[0]);
            const f = Math.max(1, (148 + 0.28 * height + temple(p)) / Math.hypot(p[0], 0.8 * p[2]));
            p[0] *= f;
            p[2] *= f;
            // Draw the back of the cup in and turn its lip forward. The rim
            // opens in front view while staying narrow at three quarters.
            rear = smoothstep(150, 199, p[0]);
            const curl = smoothstep(152, 205, p[0]);
            p[0] += 13 * curl - 2 * rear;
            p[2] += 10 * curl + 2 * rear;
          }
          const rim = smoothstep(0.75, 0.95, v);
          const t = 0.07 + 0.6 * v + 0.26 * rim + 0.14 * cos(4 * a + angle) - 0.22 * a * a
            - 0.14 * sin(angle) + 0.08 * layer + 0.09 * cos(8 * a - 2 * v);
          if (portrait) {
            const light = smoothstep(0.5, 0.61, v) * smoothstep(0.99, 0.84, v);
            const shade = t + 0.15 * light - 0.11 * (1 - light) + 0.055 - 0.16 * rear;
            return { p, uv: swatch('petal', v === 1 || u === 0 || u === 1 ? 0.03 : shade) };
          }
          return { p, uv: swatch('petal', v === 1 ? 0.03 : u === 0 || u === 1 ? Math.max(0.08, t - 0.22) : t) };
        }
        const r = length * (0.096 + 0.923 * v) - v * v * (18 * a * a + 2 * cos(4 * a));
        const w = (0.11 + 0.89 * sin(v * 1.89)) * (35 - 8 * layer) * a;
        const x = cos(angle) * r - sin(angle) * w,
          y = sin(angle) * r + cos(angle) * w;
        const lift = 8 * sin(PI * v) + 7 * abs(a) + 9 * a * v + layer * 14;
        const p = point(x, y, lift + 10 * v + 2 * cos(5 * a));
        const t = 0.025 + 0.75 * v + 0.14 * cos(4 * a + angle) - 0.17 * a * a - 0.14 * sin(angle) + 0.05 * layer;
        return { p, uv: swatch('petal', u === 0 || u === 1 || v === 1 ? 0.02 : t) };
      });
    }
  }
  const anther = portrait
    ? (x: number, y: number, z: number) => swatch('gold', 0.28 + 0.84 * (0.28 * x - 0.85 * y + 0.48 * z))
    : swept ? polished : metal;
  // The cup turns towards the front, leaving the anthers visible above the inner petals.
  const disk = (x: number, y: number, height: number) => portrait
    ? point(x - 5, y + 1, height + 4)
    : point(x, y, height);
  for (let i = 0; i < 13; i++) {
    const angle = (tau * i) / 13,
      r = (portrait ? 20 : swept ? 14 : 15) + 2.6 * sin(3.4 * i);
    const pin = (t: number) => disk(r * cos(angle) * t, r * sin(angle) * t, 24 + (swept ? 9 + 3 * sin(i * 7) : 8) * t);
    s.stroke(3, pin, () => portrait ? 1.68 : 1.15, swatch('gold', 0.85), 4);
    s.bead(pin(1), [2.7, 3.4, 2.7], anther, low ? 6 : 9);
  }
  s.bead(disk(0, 0, 29), [9, 9, 9], anther, low ? 8 : 16);
  s.bead(disk(0, -2, 36), [4.5, 4.5, 4.5], swept ? () => swatch('shine', 0.4) : metal);
}

/** Two articulated-looking strings of beads and a faceted turquoise drop. All are rigid to the skull. */
export function drawOrnament(s: Surface, low: boolean, cut: AnimeHair = 'bob', portrait = false) {
  const centre: Vec3 = portrait ? portraitPin : cut === 'bob' ? [174, 151, 91] : cut === 'windswept' ? sweptPin : [175, 154, 102];
  // The short cut has less volume at the temple. Anchor the pin all the way into its cap.
  if (cut !== 'bob') s.stroke(3, (t) => [centre[0] - 67 * t, centre[1], centre[2] - 43 * t], () => 3.4, swatch('gold', 0.09));
  flower(s, low, centre, cut === 'windswept', portrait);
  for (const sign of [-1, 1]) {
    const chain = (t: number): Vec3 => {
      if (cut === 'bob') return [192 + sign * 7 + sin(t * PI) * 13, 200 + 191 * t, 82 - sign * 10 + sin(t * PI) * 4];
      // The swept lock turns back over the ear. Let the beads clear its outer arc.
      if (cut === 'windswept') return sweptChain(sign, t, portrait);
      return [187 + sign * 7 + sin(t * PI) * 12, 200 + 191 * t, 94 - sign * 10 + 8 * sin(t * PI)];
    };
    s.stroke(12, chain, () => 2.4, swatch('gold', 0.16));
    const n = sign < 0 ? 17 : 18;
    for (let i = 0; i <= n; i++) {
      const r = i === n ? 6.4 : cut === 'windswept' ? 4.9 : 4.2;
      s.bead(chain(i / n), [r, r * 1.24, r], cut === 'windswept' ? polished : metal, low ? 6 : 10);
    }
    if (sign === 1) {
      const [x, y, z] = chain(1);
      const radius = (v: number) => (cut === 'windswept' ? 11.9 : 10.4) * sin(PI * (0.002 + 0.996 * v) ** 1.52) ** 0.63;
      s.grid(12, 12, (u, v) => {
        const a = tau * u,
          r = radius(v);
        const t = (cut === 'windswept' ? 0.77 : 0.63) * v + 0.23 * cos(a) + 0.19 * sin(a) + 0.17 * cos(5 * a) + 0.04;
        const light = portrait ? 0.44 * smoothstep(-0.53, -0.96, cos(a)) : 0;
        return { p: [x + r * sin(a), y + 6 + 46 * v, r * cos(a) + z], uv: swatch('sea', t + light) };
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
