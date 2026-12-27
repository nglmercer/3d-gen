/** Static studio edits on an Ara GLB. Always start with the clean export so a slider
 * can return exactly to the original. Run before generating secondary skin weights. */
import { readGLB, writeGLB } from '../../packages/secondary-motion/binary.mjs';
import { isIllustratedAtlas, isOrnamentUV } from '../../packages/secondary-motion/avatar.mjs';
import { add, clamp, cross, normalize, scale, smoothstep, sub, type Vec3 } from '../core/math';
import { paintAtlas } from './avatar-style-atlas';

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

interface Primitive {
  material: number;
  indices: number;
  attributes: Record<string, number>;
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

function range(pos: Float32Array, vertices?: Set<number>) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    if (vertices && !vertices.has(i / 3)) continue;
    for (let d = 0; d < 3; d++) {
      min[d] = Math.min(min[d], pos[i + d]);
      max[d] = Math.max(max[d], pos[i + d]);
    }
  }
  return { min, max };
}

// Keep the deformation continuous across the duplicated front/underside UV
// seams. A positional field gives coincident vertices exactly the same delta.
function cut(pos: Float32Array, normals: Float32Array, vertices: Set<number>, s: Required<Pick<AvatarStyle,
  'fringe' | 'sides' | 'back' | 'volume' | 'sweep'>>) {
  const { min, max } = range(pos, vertices);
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
  for (const v of vertices) {
    const i = 3 * v;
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

export function styleAvatar(glb: Uint8Array, style: AvatarStyle): Uint8Array {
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
  const materials: Material[] = doc.materials ?? [];
  const atlas = (m: Material) => {
    const texture = m.pbrMetallicRoughness?.baseColorTexture;
    if (!texture) return;
    const image = doc.images?.[doc.textures?.[texture.index]?.source];
    // Only opt in to our UV convention when there is an unambiguous match.
    if (isIllustratedAtlas(image?.name)) return image;
  };
  const painted = new Map<number, Uint8Array>();
  for (const m of materials) {
    if (outfit && /\b(?:outfit|shirt|sweater|blouse|hoodie|jacket|dress|skirt|trousers|pants|shorts|blazer|coat|vest|uniform)\b/i.test(m.name))
      tint(m, outfit);
    if (!hair && !iris && !jewel) continue;
    const image = atlas(m);
    if (image) {
      if (painted.has(image.bufferView)) continue;
      const view = doc.bufferViews[image.bufferView];
      const start = view.byteOffset ?? 0;
      const png = paintAtlas(data.subarray(start, start + view.byteLength), { hair, iris, jewel });
      if (!png) continue;
      painted.set(image.bufferView, png);
    } else if (hair && /^(?:Head · )?Hair$/i.test(m.name)) tint(m, hair);
    else if (iris && /^(?:Head · )?(?:Iris|Irises|Eyes)$/i.test(m.name)) tint(m, iris);
    else if (jewel && /^(?:Head · )?(?:Jewelry|Jewellery|Earrings|Ornaments)$/i.test(m.name)) tint(m, jewel);
  }
  // Ara writes tightly packed accessors, one primitive per material, and
  // distinct index streams sharing a single set of mesh attributes.
  function bytes(id: number, width: number, type: number) {
    const a = doc.accessors[id], v = doc.bufferViews[a?.bufferView];
    const start = (v?.byteOffset ?? 0) + (a?.byteOffset ?? 0), size = a?.count * width;
    if (!v || v.byteStride || a.componentType !== type || size > v.byteLength || start + size > data.length)
      throw Error('Expected packed Ara mesh data');
    return start;
  }
  for (const mesh of doc.meshes ?? []) {
    for (const p of mesh.primitives as Primitive[]) {
      const m = materials[p.material];
      if (!m || !/^(?:Head · Hair|Camellia hair|Hair)$/i.test(m.name) || !(shapeChanged || hide)) continue;
      const { POSITION, NORMAL, TEXCOORD_0 } = p.attributes;
      const count = doc.accessors[POSITION].count;
      const pos = new Float32Array(data.buffer, bytes(POSITION, 12, 5126), count * 3);
      const normals = new Float32Array(data.buffer, bytes(NORMAL, 12, 5126), count * 3);
      const uv = new Float32Array(data.buffer, bytes(TEXCOORD_0, 8, 5126), count * 2);
      const acc = doc.accessors[p.indices];
      const idx = acc.componentType === 5123
        ? new Uint16Array(data.buffer, bytes(p.indices, 2, 5123), acc.count)
        : new Uint32Array(data.buffer, bytes(p.indices, 4, 5125), acc.count);
      const vertices = new Set<number>();
      const known = !!atlas(m);
      const ornament = (v: number) => known && isOrnamentUV(uv[v * 2], uv[v * 2 + 1]);
      let used = 0;
      for (let i = 0; i < idx.length; i += 3) {
        if (hide && ornament(idx[i]) && ornament(idx[i + 1]) && ornament(idx[i + 2])) continue;
        for (let k = 0; k < 3; k++) {
          const v = idx[i + k];
          if (v >= count) throw Error('Hair index outside vertex buffer');
          if (!ornament(v)) vertices.add(v);
          idx[used++] = v;
        }
      }
      if (used) acc.count = used;
      if (shapeChanged && vertices.size) {
        cut(pos, normals, vertices, shape);
        Object.assign(doc.accessors[POSITION], range(pos));
      }
    }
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
