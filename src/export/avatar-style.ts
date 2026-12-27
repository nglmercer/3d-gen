/** Static studio edits on an Ara GLB. Always start with the clean export so a slider
 * can return exactly to the original. Authored VRM bindings pass through unchanged. */
import { readGLB, writeGLB } from '../../packages/secondary-motion/binary.mjs';
import { isIllustratedAtlas, isOrnamentUV } from '../../packages/secondary-motion/avatar.mjs';
import { add, clamp, cross, normalize, scale, smoothstep, sub, type Vec3 } from '../core/math';
import { paintAtlas } from './avatar-style-atlas';
import { indexedHair, paintVertices, range, vertexParts, type AvatarStyleProfile, type Primitive } from './avatar-style-vertices';

export type { AvatarStyleProfile };

export interface AvatarStyle {
  /** Dimensionless displacements in [-1, 1]. Zero keeps the authored cut. */
  fringe?: number;
  sides?: number;
  back?: number;
  volume?: number;
  sweep?: number;
  /** sRGB hex colours. Empty strings keep the original. */
  hairColor?: string;
  eyeColor?: string;
  outfitColor?: string;
  accessoryColor?: string;
  /** Hide the ornaments encoded in the hair atlas. Defaults to visible. */
  accessories?: boolean;
}

interface Material {
  name: string;
  pbrMetallicRoughness?: { baseColorTexture?: { index: number }; baseColorFactor?: number[] };
}

function color(s?: string): Vec3 | undefined {
  if (s === undefined || s === '') return;
  if (typeof s !== 'string' || !/^#[a-f0-9]{6}$/i.test(s)) throw Error('Expected a #rrggbb colour');
  const hex = parseInt(s.slice(1), 16);
  return [hex >> 16, (hex >> 8) & 255, hex & 255];
}

function tint(m: Material, rgb: Vec3) {
  const pbr = m.pbrMetallicRoughness ??= {};
  const linear = rgb.map(x => x <= 10 ? x / 3294.6 : ((x / 255 + 0.055) / 1.055) ** 2.4);
  pbr.baseColorFactor = [...linear, pbr.baseColorFactor?.[3] ?? 1];
}

// Keep the deformation continuous across the duplicated front/underside UV
// seams. A positional field gives coincident vertices exactly the same delta.
function cut(pos: Float32Array, normals: Float32Array, vertices: Set<number> | undefined, s: Required<Pick<AvatarStyle,
  'fringe' | 'sides' | 'back' | 'volume' | 'sweep'>>, bounds = range(pos, vertices)) {
  const { min, max } = bounds;
  const height = max[1] - min[1], depth = max[2] - min[2];
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  if (!(height > 1e-6 && depth > 1e-6)) return;
  const point = (x: number, y: number, z: number): Vec3 => {
    const t = clamp((max[1] - y) / height, 0, 1);
    const frontness = (z - min[2]) / depth;
    const fringe = smoothstep(0.64, 0.9, frontness);
    const back = smoothstep(0.45, 0.16, frontness);
    const side = 1 - fringe - back;
    const ends = smoothstep(0.21, 0.79, t);
    const bangs = smoothstep(0.12, 0.52, t);
    const length = 0.072 * fringe * s.fringe * bangs + (0.135 * side * s.sides + 0.18 * back * s.back) * ends;
    const puff = s.volume * (s.volume < 0 ? 0.045 : 0.135) * smoothstep(0, 0.33, t);
    // Sweep along the surface of the brow rather than translating through it.
    const angle = 0.36 * s.sweep * fringe * bangs;
    const dx = (x - cx) * (1 + puff), dz = (z - cz) * (1 + puff);
    return [
      cx + dx * Math.cos(angle) + dz * Math.sin(angle),
      y - height * length,
      cz + dz * Math.cos(angle) - dx * Math.sin(angle) + height * 0.045 * Math.max(0, length / 0.072) * fringe,
    ];
  };
  const e = height * 1e-4;
  for (let i = 0; i < pos.length; i += 3) {
    if (vertices && !vertices.has(i / 3)) continue;
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const p = point(x, y, z);
    pos.set(p, i);
    // Cofactors of the local deformation gradient transform normals while
    // retaining the artist's smoothing at boundaries and hard edges.
    const a = sub(point(x + e, y, z), p), b = sub(point(x, y + e, z), p), c = sub(point(x, y, z + e), p);
    const n = add(add(scale(cross(b, c), normals[i]), scale(cross(c, a), normals[i + 1])), scale(cross(a, b), normals[i + 2]));
    normals.set(normalize(n), i);
  }
}

const garmentName = /\b(?:outfit|shirt|sweater|blouse|hoodie|jacket|dress|skirt|trousers|pants|shorts|blazer|coat|vest|uniform)\b/i;
const hairName = /^(?:Head · )?Hair$/i;
const irisName = /^(?:Head · )?(?:Iris|Irises|Eyes)$/i;
const ornamentName = /^(?:Head · )?(?:Jewelry|Jewellery|Earrings|Ornaments)$/i;
const cutName = /^(?:Head · Hair|Camellia hair|Hair)$/i;

function atlas(doc: ReturnType<typeof readGLB>['doc'], m: Material) {
  const texture = m.pbrMetallicRoughness?.baseColorTexture;
  if (!texture) return;
  const image = doc.images?.[doc.textures?.[texture.index]?.source];
  if (isIllustratedAtlas(image?.name) && doc.bufferViews?.[image.bufferView]) return image;
}

function isOrnament(uv: Float32Array, v: number) {
  return isOrnamentUV(uv[v * 2], uv[v * 2 + 1]);
}

type Support = Record<keyof AvatarStyle, boolean>;

/** Probe once when loading the neutral source. Explicit vertex profiles
 * bypass atlas and material inference to protect shared materials. */
export function avatarStyleSupport(glb: Uint8Array, profile?: AvatarStyleProfile): Support {
  const { doc, data } = readGLB(glb);
  const supported: Support = {
    hairColor: false, eyeColor: false, accessoryColor: false, outfitColor: false, accessories: false,
    fringe: false, sides: false, back: false, volume: false, sweep: false,
  };
  let shape = false;
  if (profile) {
    const { locks, paints } = vertexParts(doc, data, profile);
    shape = locks.size > 0;
    for (const { role } of paints.values())
      supported[role === 'hair' ? 'hairColor' : role === 'iris' ? 'eyeColor' : 'outfitColor'] = true;
  } else {
    for (const mesh of doc.meshes ?? []) for (const p of mesh.primitives as Primitive[]) {
      const m = doc.materials?.[p.material];
      if (!m) continue;
      const image = atlas(doc, m);
      supported.outfitColor ||= garmentName.test(m.name);
      supported.hairColor ||= hairName.test(m.name);
      supported.eyeColor ||= irisName.test(m.name);
      supported.accessoryColor ||= ornamentName.test(m.name);
      if (!cutName.test(m.name)) continue;
      const part = indexedHair(doc, data, p);
      if (!part) continue;
      shape = true;
      if (image) {
        supported.hairColor = supported.eyeColor = true;
        const { idx, uv } = part;
        let ornaments = 0;
        for (let i = 0; i < idx.length; i += 3)
          if (isOrnament(uv, idx[i]) && isOrnament(uv, idx[i + 1]) && isOrnament(uv, idx[i + 2])) ornaments += 3;
        supported.accessoryColor ||= ornaments > 0;
        supported.accessories ||= ornaments > 0 && ornaments < idx.length;
      }
    }
  }
  supported.fringe = supported.sides = supported.back = supported.volume = supported.sweep = shape;
  return supported;
}

export function styleAvatar(glb: Uint8Array, style: AvatarStyle, profile?: AvatarStyleProfile): Uint8Array {
  const control = (x = 0) => {
    if (!Number.isFinite(x)) throw Error('Invalid hair control');
    return clamp(x, -1, 1);
  };
  const shape = {
    fringe: control(style.fringe), sides: control(style.sides), back: control(style.back),
    volume: control(style.volume), sweep: control(style.sweep),
  };
  const shapeChanged = Object.values(shape).some(Boolean);
  const hair = color(style.hairColor), iris = color(style.eyeColor), jewel = color(style.accessoryColor);
  const outfit = color(style.outfitColor), hide = style.accessories === false;
  if (!shapeChanged && !hide && !hair && !iris && !jewel && !outfit) return glb;
  const { doc, data: source } = readGLB(glb);
  const data = new Uint8Array(source);
  if (profile) {
    const { locks, paints, bounds } = vertexParts(doc, data, profile);
    const palette = { hair, iris, outfit };
    let edited = false;
    for (const [id, { role, colors, width }] of paints) {
      const rgb = palette[role];
      if (!rgb) continue;
      paintVertices(colors, width, rgb, role === 'iris');
      if (doc.accessors[id].min || doc.accessors[id].max)
        Object.assign(doc.accessors[id], range(colors, undefined, width));
      edited = true;
    }
    if (shapeChanged) for (const [id, { pos, normals, normalId }] of locks) {
      cut(pos, normals, undefined, shape, bounds);
      Object.assign(doc.accessors[id], range(pos));
      if (doc.accessors[normalId].min || doc.accessors[normalId].max)
        Object.assign(doc.accessors[normalId], range(normals));
      edited = true;
    }
    return edited ? writeGLB(doc, data) : glb;
  }
  const materials: Material[] = doc.materials ?? [];
  const painted = new Map<number, Uint8Array>();
  for (const m of materials) {
    if (outfit && garmentName.test(m.name))
      tint(m, outfit);
    if (!hair && !iris && !jewel) continue;
    const image = atlas(doc, m);
    if (image) {
      if (painted.has(image.bufferView)) continue;
      const view = doc.bufferViews[image.bufferView];
      const start = view.byteOffset ?? 0;
      const png = paintAtlas(data.subarray(start, start + view.byteLength), { hair, iris, jewel });
      if (!png) continue;
      painted.set(image.bufferView, png);
    } else if (hair && hairName.test(m.name)) tint(m, hair);
    else if (iris && irisName.test(m.name)) tint(m, iris);
    else if (jewel && ornamentName.test(m.name)) tint(m, jewel);
  }
  // Multiple draw calls can share one hair surface. Collect its vertices
  // first to keep seams continuous and avoid applying a slider twice.
  const surfaces = new Map<number, { pos: Float32Array; normals: Float32Array; vertices: Set<number> }>();
  for (const mesh of doc.meshes ?? []) {
    for (const p of mesh.primitives as Primitive[]) {
      const m = materials[p.material];
      if (!m || !cutName.test(m.name) || !(shapeChanged || hide)) continue;
      const part = indexedHair(doc, data, p);
      if (!part) continue;
      const { pos, normals, uv, idx, acc } = part;
      const id = p.attributes.POSITION;
      const vertices = surfaces.get(id)?.vertices ?? new Set<number>();
      surfaces.set(id, { pos, normals, vertices });
      const known = !!atlas(doc, m);
      const ornament = (v: number) => known && isOrnament(uv, v);
      let used = 0;
      for (let i = 0; i < idx.length; i += 3) {
        if (hide && ornament(idx[i]) && ornament(idx[i + 1]) && ornament(idx[i + 2])) continue;
        for (let k = 0; k < 3; k++) {
          const v = idx[i + k];
          if (v >= pos.length / 3) throw Error('Hair index outside vertex buffer');
          if (!ornament(v)) vertices.add(v);
          idx[used++] = v;
        }
      }
      if (used) acc.count = used;
    }
  }
  if (shapeChanged) for (const [id, { pos, normals, vertices }] of surfaces) {
    if (!vertices.size) continue;
    cut(pos, normals, vertices, shape);
    Object.assign(doc.accessors[id], range(pos));
  }
  if (!painted.size) return writeGLB(doc, data);
  // Repack the aligned views emitted by Ara. Drop the previous image bytes so
  // a colour change does not leave a second hidden atlas in the export.
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (const [id, view] of doc.bufferViews.entries()) {
    const start = view.byteOffset ?? 0;
    const chunk = painted.get(id) ?? data.subarray(start, start + view.byteLength);
    const pad = (4 - length % 4) % 4;
    if (pad) chunks.push(new Uint8Array(pad));
    view.byteOffset = length + pad;
    view.byteLength = chunk.length;
    chunks.push(chunk);
    length = view.byteOffset + chunk.length;
  }
  doc.buffers[0].byteLength = length;
  return writeGLB(doc, chunks[0], chunks.slice(1));
}
