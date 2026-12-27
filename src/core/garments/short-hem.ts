import { blendInfluences, type Skin } from '../geometry';
import type { Vec3 } from '../math';
import { boneFor } from '../rig/poses';
import type { RigType } from '../rig/skeletons';

const smooth = (t: number) => {
  const x = Math.max(0, Math.min(t, 1));
  return x * x * (3 - 2 * x);
};

/**
 * On a fitted skirt the nearest thigh can switch in the space of a single pleat. For a closed, flared short
 * skirt the maker can opt into a continuous transition across the front and back instead. Use the same field
 * for the cloth, lining and trim, even on meshes with disconnected panels. Ordinary skinning carries it to GLB.
 */
export function shareShortHem(
  positions: Float32Array, skin: Skin, type: RigType, bones: readonly { name: string }[],
  left: Vec3, right: Vec3, kneeY: number,
): boolean {
  const index = (name: string) => bones.findIndex((b) => b.name === boneFor(type, name));
  const pelvis = index('Hips'), l = index('LeftUpLeg'), r = index('RightUpLeg');
  const span = left[0] - right[0], hip = (left[1] + right[1]) / 2, mid = (left[0] + right[0]) / 2;
  if (Math.min(pelvis, l, r) < 0 || span <= 0) return false;
  for (let i = 1; i < positions.length; i += 3) if (positions[i] <= kneeY) return false;

  // Fade out the original fit across the seat. At the hem, let the pelvis carry a tenth of the motion:
  // more would hold the cloth back against a thigh stepping forward. Scale the transition with the wearer.
  const lowerBody = new Set([pelvis, l, r, index('LeftLeg'), index('RightLeg')]);
  // In the full rig each thigh and calf has a second segment.
  if (type === 'full') bones.forEach((b, i) => { if (/^(upperleg02|lowerleg02|pelvis)\.[LR]$/.test(b.name)) lowerBody.add(i); });
  let changed = false;
  const acc = new Map<number, number>();
  for (let i = 0; i < positions.length / 3; i++) {
    const x = (positions[i * 3] - mid) / span, y = (hip - positions[i * 3 + 1]) / span;
    if (y <= -0.32) continue;
    const at = i * 4;
    // A sleeve or accessory can also hang below the hips. Only touch cloth carried by the hips or legs.
    let lower = 0;
    for (let k = at; k < at + 4; k++) if (lowerBody.has(skin.j[k])) lower += skin.w[k];
    const share = smooth((y + 0.32) / 0.6) * smooth(lower / 0.5);
    if (!share) continue;
    const wl = smooth(0.5 + x / 1.28);
    acc.clear();
    acc.set(pelvis, share * 0.1);
    acc.set(l, share * 0.9 * wl);
    acc.set(r, share * 0.9 * (1 - wl));
    for (let k = at; k < at + 4; k++) {
      const bone = skin.j[k];
      acc.set(bone, (acc.get(bone) ?? 0) + (1 - share) * skin.w[k]);
    }
    blendInfluences(acc, skin.j, skin.w, at);
    changed = true;
  }
  return changed;
}
