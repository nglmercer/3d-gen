import { blendInfluences, type PolyMesh } from '../geometry';
import { smoothstep, type Vec3 } from '../math';
import { boneFrame, type Rig } from '../rig/rig';

/** A small ring of ribs, independent of triangle count. A rib's hinge is inside the hips.
 * Lower vertices share two neighbouring ribs; the y falloff leaves the waist attached to the pelvis.
 * The lining, trim and embroidery get the same field, even across separate UV islands. */
export const HEM_RIBS = 16;
export interface HemRig {
  first: number;
  pelvis: number;
  thighs: [number, number];
  radius: number;
}

export function bindHem(rig: Rig, cloth: PolyMesh) {
  const { skin, positions: p } = cloth;
  if (!skin || !['game', 'game_lite'].includes(rig.type)) return;
  const find = (name: string) => rig.bones.findIndex((b) => b.name === name);
  const pelvis = find('Hips'), l = find('LeftUpLeg'), r = find('RightUpLeg');
  if (Math.min(l, r, pelvis) < 0 || [l,r].some(i => rig.bones[i].parent !== pelvis)) return;
  const left = rig.bones[l].head, right = rig.bones[r].head, span = left[0] - right[0];
  if (!(span > 0)) return;
  const center: Vec3 = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
  const base = rig.hem?.first ?? rig.bones.length;
  const lower = new Set([pelvis, l, r, find('LeftLeg'), find('RightLeg')]);
  const acc = new Map<number,number>();
  let used = false, radius = 0;
  for (let i = 0; i < p.length / 3; i++) {
    const h = (p[i * 3 + 1] - center[1]) / span;
    if (h >= 0.66) continue;
    const j = i * 4;
    let amount = 0;
    for (let k = j; k < j+4; k++) if (lower.has(skin.j[k])) amount += skin.w[k];
    if (amount < 0.01) continue; // Cuffs, bags and other ornaments can hang past the hip.
    const t = smoothstep(0.66, -0.30, h) * smoothstep(0.01, 0.55, amount);
    if (amount > 0.5) radius = Math.max(radius, Math.abs(p[i * 3] - center[0]));
    const phi = Math.atan2(p[i*3] - center[0], 1.12 * (p[i*3+2] - center[2]));
    const arc = (phi / (2*Math.PI) + 1) * HEM_RIBS;
    const sector = Math.floor(arc), u = arc - sector;
    acc.clear();
    const pin = smoothstep(0.66, 0.20, h);
    for (let k=j; k<j+4; k++) {
      const bone = skin.j[k], w = skin.w[k] * (1-t);
      const hold = lower.has(bone) ? pin*w : 0;
      acc.set(bone,(acc.get(bone) ?? 0) + w - hold);
      acc.set(pelvis, (acc.get(pelvis) ?? 0) + hold);
    }
    acc.set(base + sector % HEM_RIBS, t*(1-u));
    acc.set(base + (sector+1) % HEM_RIBS, t*u);
    blendInfluences(acc, skin.j, skin.w, j);
    used = true;
  }
  if (!used || rig.hem) return;
  rig.hem = { first: base, pelvis, thighs: [l,r], radius };
  for (let k=0; k<HEM_RIBS; k++) {
    const a = k * (2*Math.PI/HEM_RIBS);
    const head: Vec3 = [center[0], center[1] + 0.36*span, center[2]];
    const dir: Vec3 = [span * 1.35 * Math.sin(a), -1.65*span, span * 1.2 * Math.cos(a)];
    const tail: Vec3 = [head[0]+dir[0], head[1]+dir[1], head[2]+dir[2]];
    rig.bones.push({ name: 'Hem' + String(k + 1).padStart(2, '0'), parent: pelvis, head, tail, rot: boneFrame(dir) });
  }
}
