import type { Object3D } from 'three';
export type Garment = 'skirt' | 'hood' | 'cords';
export interface ContactFrame {
  ms: number;
  stats: {
    zone: Garment;
    before: number;
    after: number;
    correctionMm: number;
    selfMm: number;
    depthMm: number;
    swept: number;
  }[];
}
export interface ClothProfile {
  version: 1;
  panels: { zone: Garment; bindings: number[][]; triangles: number[]; inverseMass: number[]; thickness: number }[];
}
export interface LiveContact {
  profile(): ClothProfile;
  zones: Garment[];
  sample(): ContactFrame;
  show(active: boolean): void;
  pressure(amount: number): void;
  restore(): void;
  reset(): void;
}
export function createLiveContact(scene: Object3D, profile?: ClothProfile): LiveContact | null;
