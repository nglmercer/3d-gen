import type { VRM } from '@pixiv/three-vrm';
export type MotionMode = 'turn' | 'walk' | 'run' | 'extreme';
export const motionPeriods: Readonly<Record<Exclude<MotionMode, 'turn'>, number>>;
export function poseAvatar(humanoid: VRM['humanoid'], seconds: number, stride?: number,
  face?: { pitch: number; yaw: number; roll: number }, mode?: MotionMode): void;
