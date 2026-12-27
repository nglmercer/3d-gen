// Shared by the live preview and both headless probes. At time zero
// the humanoid is at rest. The camera never supplies solver impulses.
export function poseAvatar(humanoid, seconds, stride = 0, face) {
  const t = seconds * 2.85;
  const bone = key => humanoid.getNormalizedBoneNode(key);
  const pitch = face?.pitch ?? .16 * Math.sin(t * 1.7);
  const yaw = face?.yaw ?? .59 * Math.sin(t);
  const roll = face?.roll ?? (seconds ? .18 * Math.cos(t * 1.3) : 0);
  for (const [joint, share] of [['neck', .32], ['head', .68]]) {
    bone(joint)?.rotation.set(pitch * share, yaw * share, roll * share, 'YXZ');
  }
  bone('hips')?.rotation.set(.08 * Math.sin(t * 1.1), .22 * Math.sin(t), .055 * Math.sin(2 * t));
  bone('spine')?.rotation.set(0, .23 * Math.sin(t * .81), .09 * Math.sin(t));
  bone('leftUpperArm')?.rotation.set(0, 0, -1.26);
  bone('rightUpperArm')?.rotation.set(0, 0, 1.26);
  bone('leftUpperLeg')?.rotation.set(-stride * Math.sin(2 * t), 0, 0);
  bone('rightUpperLeg')?.rotation.set(stride * Math.sin(2 * t), 0, 0);
}
