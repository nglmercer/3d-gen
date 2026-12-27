/** Camellia is drawn on Ara's morphed skeleton. No external model, canvas or texture loader. */
import type { AssetLibrary } from '../../assets';
import { vertexNormals, type PolyMesh } from '../../geometry';
import type { HumanParams } from '../../params';
import type { Material } from '../../mesh';
import { smoothstep, type Vec3 } from '../../math';
import { drawFace, faceShape } from './face';
import { atlas, swatch } from './paint';
import { surface } from './surface';
import { drawHair } from './hair';
import { drawOrnament } from './ornament';

type Part = [PolyMesh, Material];
const painted = (name: string, map: string): Material => ({
  name,
  color: '#ffffff',
  metalness: 0,
  roughness: 1,
  map,
  doubleSided: true,
  alpha: 'opaque',
  unlit: true,
});

type Joint = (key: string) => Vec3;

export { fitsAnime } from './options';

/** Extend the actual open neckline into the skull. Its rim is oblique and changes with build and detail. */
function neck(m: PolyMesh, joint: Joint, bone: number): PolyMesh {
  const anchor = joint('head____head'),
    base = joint('neck01____head'),
    n = m.positions.length / 3;
  const cut = base[1] + 0.1 * (anchor[1] - base[1]);
  const floor = base[1] - 0.35 * (anchor[1] - base[1]);
  const boundary = new Map<number, [number, number]>();
  for (let f = 0, offset = 0; f < m.faceSizes.length; offset += m.faceSizes[f++]) {
    const count = m.faceSizes[f];
    for (let j = 0; j < count; j++) {
      const a = m.faceVerts[offset + j],
        b = m.faceVerts[offset + ((j + 1) % count)];
      if (m.positions[a * 3 + 1] <= floor || m.positions[b * 3 + 1] <= floor) continue;
      const edge = Math.min(a, b) * n + Math.max(a, b);
      if (!boundary.delete(edge)) boundary.set(edge, [a, b]);
    }
  }
  // On some builds the front of the ring dips below the neck joint. Trace from
  // an upper edge back to another upper edge, leaving lower clothing cuts alone.
  const starts = new Set<number>();
  const lower = new Map<number, number>();
  for (const [id, [a, b]] of boundary) {
    if (m.positions[a * 3 + 1] > cut && m.positions[b * 3 + 1] > cut) starts.add(a);
    else {
      boundary.delete(id);
      lower.set(a, b);
    }
  }
  const rim = [...boundary.values()];
  for (const [, end] of boundary.values()) {
    if (starts.has(end)) continue;
    const path: [number, number][] = [];
    let v = end;
    while (lower.has(v) && !starts.has(v)) {
      const next = lower.get(v)!;
      lower.delete(v);
      path.push([v, next]);
      v = next;
    }
    if (starts.has(v)) rim.push(...path);
  }
  const positions = [...m.positions],
    sizes = [...m.faceSizes],
    indices = [...m.faceVerts];
  // Ease the neck into a slightly narrower silhouette above the clavicles.
  for (let i = 0; i < positions.length; i += 3) {
    const taper = smoothstep(base[1] - 0.24, cut + 0.18, positions[i + 1]);
    positions[i] *= 1 - 0.18 * taper;
  }
  const end = new Map<number, number>();
  const extend = (a: number) => {
    if (!end.has(a)) {
      end.set(a, positions.length / 3);
      positions.push(
        positions[a * 3] * 0.81,
        anchor[1] + 0.08 * (anchor[1] - base[1]),
        0.74 * m.positions[a * 3 + 2] + 0.26 * anchor[2]
      );
    }
    return end.get(a)!;
  };
  for (const [a, b] of rim) {
    sizes.push(4);
    indices.push(b, a, extend(a), extend(b));
  }
  let skin;
  if (m.skin && bone >= 0) {
    const j = new Uint16Array(4 * (n + end.size)),
      w = new Float32Array(j.length);
    j.set(m.skin.j);
    w.set(m.skin.w);
    for (const v of end.values()) {
      j[4 * v] = bone;
      w[4 * v] = 1;
    }
    skin = { j, w };
  }
  return {
    ...m,
    positions: Float32Array.from(positions),
    faceSizes: Uint8Array.from(sizes),
    faceVerts: Uint32Array.from(indices),
    skin,
  };
}

export function skin(lib: AssetLibrary, body: PolyMesh, p: HumanParams, joint: Joint, bone: number): Part {
  const m = neck(body, joint, bone);
  const anchor = joint('head____head'),
    jaw = joint('jaw____tail');
  const normals = vertexNormals(m),
    uvs = new Float32Array((m.positions.length / 3) * 2);
  for (let i = 0; i < normals.length; i += 3) {
    const light = -0.4 * normals[i] + 0.6 * normals[i + 1] + 0.66 * normals[i + 2];
    const shade = m.positions[i + 1] - jaw[1] + 0.29 - 0.51 * Math.abs(m.positions[i] - anchor[0]);
    const value = light > -0.14 ? 0.85 + 0.15 * light : 0.53 + 0.05 * light;
    const [u, v] = swatch('skin', value - (value - 0.265) * smoothstep(-0.13, 0.075, shade));
    uvs.set([u / 1024, 1 - v / 1024], (i / 3) * 2);
  }
  return [{ ...m, uvs, faceUVs: m.faceVerts }, painted('Skin', atlas(lib, p))];
}

export function head(
  lib: AssetLibrary,
  p: HumanParams,
  joint: (key: string) => Vec3,
  bone: number,
  names: string[],
  weights: number[]
) {
  const anchor = joint('head____head'),
    top = joint('head____tail'),
    jaw = joint('jaw____tail');
  const unit = (top[1] - jaw[1]) / 374;
  const crown = top[1] + 52 * unit;
  const origin: Vec3 = [anchor[0], crown, anchor[2]];
  const soft = p.animeFace === 'soft';
  const portrait = soft && p.animeHair === 'windswept';
  const face = surface(origin, unit, bone, names, weights, p.faceShapes, faceShape(p.modifiers, soft));
  const hair = surface(origin, unit, bone, [], [], false);
  drawFace(face, p.detail === 'low', soft, p.animeHair === 'crop' || p.animeHair === 'windswept');
  drawHair(hair, p.detail === 'low' || p.animeHairDetail === 'light', p.animeHair, p.animeOrnaments !== false, portrait);
  if (p.animeOrnaments !== false) drawOrnament(hair, p.detail === 'low', p.animeHair, portrait);
  const map = atlas(lib, p);
  const parts: Part[] = [
    [face.finish(), painted('Camellia face', map)],
    [hair.finish(), painted('Camellia hair', map)],
  ];
  return { parts, crown };
}
