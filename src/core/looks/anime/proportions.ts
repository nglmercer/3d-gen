import { lerp, pchip, smoothstep, type Vec3 } from '../../math';
import type { PolyMesh } from '../../geometry';

/**
 * A shared deformation cage for a longer-legged fashion drawing. The stations are
 * distances in an adult reference pose (mm), not vertex indices. Place them on the
 * wearer's skeleton. Re-shape the fitted layers together so a button, the face of
 * its belt and the body behind it do not acquire unrelated displacement fields.
 */
const stations = [
  // level, lift, width, depth, forward shift
  [0, 0, 0.90, 0.942, -19],
  [85, 0, 0.90, 0.98, -18],
  [180, 9, 0.87, 1.015, -13],
  [320, 50, 0.845, 1.005, -9],
  [462, 99, 0.758, 0.97, -7],
  [545, 126, 0.80, 0.948, -6],
  [608, 143, 0.819, 0.948, -5],
  [660, 144, 0.79, 0.93, -3],
  [750, 138, 0.716, 0.915, 1],
  [828, 127, 0.67, 0.91, 4],
  [930, 110, 0.616, 0.83, 4],
  [984, 100, 0.57, 0.806, 0],
  [1014, 94, 0.56, 0.797, -1],
  [1054, 85, 0.595, 0.817, -1],
  [1110, 75, 0.66, 0.837, -1],
  [1173, 61, 0.696, 0.84, -1],
  [1230, 44, 0.7, 0.83, 0],
  [1271, 25, 0.715, 0.81, 0],
  [1317, 12, 0.664, 0.8, 0],
  [1356, 10, 0.564, 0.79, 0],
  [1388, 7, 0.495, 0.78, 0],
  [1432, 0, 1, 1, 0],
];
const profile = (col: number) => pchip(stations.map((v) => v[0]), stations.map((v) => v[col]));
const lift = profile(1), width = profile(2), depth = profile(3), forward = profile(4);
type Joint = (key: string) => Vec3;

export function tailorFigure(
  amount: number, joint: Joint, body: Float32Array, pieces: PolyMesh[],
) {
  const hip = joint('upperleg01.L____head')[1], knee = joint('lowerleg01.L____head')[1];
  const [shoulder, top] = joint('upperarm01.L____head');
  const [foot, ankle] = joint('foot.L____head');
  const trunk = (top - hip) / 443, thigh = (hip - knee) / 366, calf = (knee - ankle) / 395;
  if (!(trunk > 0 && calf > 0 && thigh > 0 && shoulder > 0)) return;

  // Use the body in A pose, before any bind-pose change. Beyond the armhole the
  // forearm and the fingers need to retain their length and the wrist its depth.
  for (const points of new Set([body, ...pieces.map((part) => part.positions)])) {
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1], z = points[i + 2];
      const h = y >= hip ? 828 + (y - hip) / trunk
        : y >= knee ? 462 + (y - knee) / thigh : 67 + (y - ankle) / calf;
      if (h >= 1432) continue;
      const d = Math.abs(x) / shoulder;
      const arm = smoothstep(0.84, 1.2, d - 0.0026 * Math.max(0, 1271 - h)) * smoothstep(760, 890, h);
      const xArm = Math.sign(x) * (0.682 * shoulder + (Math.abs(x) - shoulder) * 0.976);
      const yArm = top + 25 * trunk + (y - top) * 0.974;
      // Ease the inner thigh inward while retaining the outside contour.
      const inset = 0.245 * smoothstep(450, 617, h) * smoothstep(786, 720, h) * Math.exp(-((d * 1.64) ** 2));
      // Taper the toe around the ankle, keeping the foot centred above the sole.
      const toe = 0.119 * smoothstep(124, 22, h) * smoothstep(0.18, 0.48, d);
      // Retain the profile of the calf as it narrows towards the ankle.
      const ankleTaper = 0.115 * smoothstep(100, 202, h) * smoothstep(315, 185, h);
      const fitted = x * (width(h) - inset) - (toe + ankleTaper) * (x - Math.sign(x) * foot);
      points[i] = lerp(x, lerp(fitted, xArm, arm), amount);
      points[i + 1] = lerp(y, lerp(y + lift(h) * trunk, yArm, arm), amount);
      points[i + 2] = lerp(z, lerp(z * depth(h) + forward(h) * trunk, z * 0.963, arm), amount);
    }
  }
}
