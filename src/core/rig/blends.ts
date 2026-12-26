/** Auxiliary joints for cloth at a hinge. They are ordinary siblings of the source bone, so a GLB
 * player needs only the baked rotations, not a pose driver or an extra morph-target channel. */
import { qconj, qfromTo, QI, qmul, qrot, qslerp, type Q } from '../anim/quat';
import type { BoneDef } from './skeletons';

export interface JointBlend {
  name: string;
  bone: number;
  source: number;
  amount: number;
  swingOnly: boolean;
}

/** Reserve a skin index before subdivision. Layers using the same driver share the same joint. */
export function addJointBlend(
  blends: JointBlend[], defs: BoneDef[], name: string, source: number, amount: number, swingOnly = false,
): number {
  const existing = blends.find(b => b.name === name);
  if (existing) {
    if (source !== existing.source || amount !== existing.amount || swingOnly !== existing.swingOnly)
      throw new Error('Conflicting drivers for ' + name);
    return existing.bone;
  }
  if (!defs[source]?.parent || !(amount >= 0 && amount <= 1) || defs.some(b => b.name === name))
    throw new Error('Invalid joint blend ' + name);
  const bone = defs.length + blends.length;
  blends.push({ name, bone, source, amount, swingOnly });
  return bone;
}

/** Local rotations, after IK. A shoulder cape follows elevation without spinning around the humerus. */
export function driveJointBlends(blends: JointBlend[], rest: Q[], rotations: Q[]): void {
  for (const { bone, source, amount, swingOnly } of blends) {
    const bind = rest[source];
    const target = rotations[source];
    const delta = swingOnly ? qfromTo(qrot(bind, [0, 1, 0]), qrot(target, [0, 1, 0])) : qmul(target, qconj(bind));
    rotations[bone] = qmul(qslerp(QI, delta, amount), rest[bone]);
  }
}
