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
  [0, 0, 0.90, 0.95, 0],
  [85, 0, 0.90, 0.95, 0],
  [180, 9, 0.87, 0.91, 0],
  [320, 50, 0.85, 0.86, 0],
  [462, 99, 0.84, 0.82, 0],
  [545, 126, 0.82, 0.81, 0],
  [608, 143, 0.79, 0.83, 0],
  [660, 144, 0.76, 0.84, 0],
  [750, 138, 0.716, 0.84, 0],
  [828, 127, 0.67, 0.83, 0],
  [930, 110, 0.616, 0.76, 0],
  [984, 100, 0.57, 0.71, -4],
  [1014, 94, 0.56, 0.706, -4],
  [1054, 85, 0.595, 0.73, -3],
  [1110, 75, 0.66, 0.79, -3],
  [1173, 61, 0.696, 0.84, -1],
  [1230, 45, 0.707, 0.83, 0],
  [1271, 32, 0.733, 0.81, 0],
  [1317, 18, 0.69, 0.8, 0],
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
  const ankle = joint('foot.L____head')[1];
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
      const xArm = Math.sign(x) * (0.725 * shoulder + (Math.abs(x) - shoulder) * 0.963);
      const yArm = top + 32 * trunk + (y - top) * 0.973;
      // Ease the inner thigh inward while retaining the outside contour.
      const inset = 0.245 * smoothstep(450, 617, h) * smoothstep(786, 720, h) * Math.exp(-((d * 1.64) ** 2));
      points[i] = lerp(x, lerp(x * (width(h) - inset), xArm, arm), amount);
      points[i + 1] = lerp(y, lerp(y + lift(h) * trunk, yArm, arm), amount);
      points[i + 2] = lerp(z, lerp(z * depth(h) + forward(h) * trunk, z * 0.963, arm), amount);
    }
  }
}
