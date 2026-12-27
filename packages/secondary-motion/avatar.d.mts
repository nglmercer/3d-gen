export type AvatarMotionRegion = {
  /** Exact material name, as exported by Ara. */
  material: string;
  role: 'hair' | 'accessory' | 'hem' | 'hood' | 'cord';
  /** Optional glTF UV rectangle (u0, v0, u1, v1). */
  uv?: [number, number, number, number];
  /** In units of hips-to-head height relative to the role's support, min XYZ then max XYZ. */
  bounds?: [number, number, number, number, number, number];
  /** Use the soft waist mask for a combined top and bottom. Hem only, replaces bounds. */
  waist?: true;
  /** Optional multiplier in [0,1]. */
  strength?: number;
};
export type AvatarMotionProfile = { regions: AvatarMotionRegion[] };
export type AvatarMotionSettings = {
  hair?: number;
  accessories?: number;
  cloth?: number;
  stiffness?: number;
  drag?: number;
  gravity?: number;
  profile?: AvatarMotionProfile;
};
export const avatarMotionDefaults: Readonly<Required<Omit<AvatarMotionSettings, 'profile'>>>;
export function isOrnamentUV(u: number, v: number): boolean;
export function isIllustratedAtlas(name?: string): boolean;
export function readMotionProfile(value: unknown): AvatarMotionProfile;
export function bindAvatarMotion(input: Uint8Array, settings?: AvatarMotionSettings): Uint8Array;
