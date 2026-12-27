import type { VRM } from '@pixiv/three-vrm';
export function poseAvatar(humanoid: VRM['humanoid'], seconds: number, stride?: number,
  face?: { pitch: number; yaw: number; roll: number }): void;
