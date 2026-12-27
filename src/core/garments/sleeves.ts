/**
 * Optional sewn-cloth channel, one byte per garment point. Zero preserves the ordinary fitting.
 * A cape and its decoration share one field. Along the sleeve interpolate between successive
 * landmarks, from the crown to the arm, elbow and cuff. A pattern can set these per ring instead
 * of inheriting inconsistent weights from the nearest surface (often the chest or the wrist).
 */
import { blendInfluences, type Skin } from '../geometry';
import { smoothstep, type Vec3 } from '../math';
import { addJointBlend, type JointBlend } from '../rig/blends';
import { boneFor } from '../rig/poses';
import type { BoneDef, RigType } from '../rig/skeletons';

export const SLEEVE = { cape: 1, bodice: 2, crown: 3, arm: 55, elbow: 155, cuff: 255 } as const;

export function bindSleeves(
  positions: Float32Array, skin: Skin, marks: Uint8Array, rig: RigType, defs: BoneDef[], blends: JointBlend[],
  joint: (name: string) => Vec3,
): void {
  if (rig === 'none' || marks.length * 3 !== positions.length) return;
  const index = (name: string) => defs.findIndex(b => b.name === boneFor(rig, name));
  const chest = index('Spine2');
  if (chest < 0) return;
  for (const side of ['Right', 'Left']) {
    const sign = side === 'Right' ? -1 : 1;
    const clavicle = index(side + 'Shoulder'), arm = index(side + 'Arm'), fore = index(side + 'ForeArm');
    if (clavicle < 0 || arm < 0 || fore < 0) continue;
    const [shoulder, height] = joint(defs[arm].head);
    const width = Math.abs(shoulder);
    if (width < 1e-6) continue;
    let cape = -1, elbow = -1;
    const { j, w } = skin;
    for (let v = 0; v < marks.length; v++) {
      const mark = marks[v];
      if (!mark || (positions[3 * v] < 0 ? -1 : 1) !== sign) continue;
      const x = Math.abs(positions[3 * v]) / width;
      const k = 4 * v;
      const drop = (height - positions[3 * v + 1]) / width;
      if (mark === SLEEVE.bodice) {
        // A short facing inside the armhole stays close to the ribs. Fade out above the belt.
        const anchor = smoothstep(0.55, 0.87, x) * smoothstep(1.05, 0.55, drop);
        if (!anchor) continue;
        const acc = new Map<number, number>([[chest, 0.85 * anchor], [clavicle, 0.15 * anchor]]);
        for (let i = k; i < k + 4; i++) acc.set(j[i], (acc.get(j[i]) ?? 0) + (1 - anchor) * w[i]);
        blendInfluences(acc, j, w, k);
        continue;
      }
      if (cape < 0) {
        cape = addJointBlend(blends, defs, side + 'Mantle', arm, 0.63, true);
        elbow = addJointBlend(blends, defs, side + 'Sleeve', fore, 0.5);
      }
      j.fill(0, k, k + 4);
      w.fill(0, k, k + 4);
      if (mark === SLEEVE.cape) {
        // Keep the centre attached to the sternum. The outer cape follows elevation,
        // independently from the arm twist.
        const rise = smoothstep(0.43, 0.94, x);
        j[k] = chest;
        j[k + 1] = cape;
        w[k] = 1 - rise;
        w[k + 1] = rise;
      } else if (mark < SLEEVE.arm) {
        const amount = (mark - SLEEVE.crown) / (SLEEVE.arm - SLEEVE.crown);
        j[k] = cape;
        j[k + 1] = arm;
        // Keep the inner crown seated in the armhole as the shoulder rises.
        const stay = smoothstep(0.15, 0.45, drop - (x - 1)) * smoothstep(1.3, 0.92, x);
        j[k + 2] = chest;
        w[k + 2] = stay * (1 - amount);
        w[k] = (1 - stay) * (1 - amount);
        w[k + 1] = amount;
      } else {
        const amount = Math.abs(mark - SLEEVE.elbow) / (SLEEVE.cuff - SLEEVE.elbow);
        j[k] = elbow;
        j[k + 1] = mark < SLEEVE.elbow ? arm : fore;
        w[k] = 1 - amount;
        w[k + 1] = amount;
      }
      // At the endpoints of a blend one influence can vanish. glTF expects
      // unused slots in JOINTS_0 to be zero, including on fully rigid rings.
      for (let i = k; i < k + 3; i++) if (w[i] === 0) j[i] = 0;
    }
  }
}
