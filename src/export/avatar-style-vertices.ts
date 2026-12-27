/** Optional vertex-paint path for already rigged GLBs. A material can be shared
 * by skin, eyes and fabric, so a profile addresses mesh nodes, never materials. */
import { clamp, lerp, smoothstep, type Vec3 } from '../core/math';

type Role = 'hair' | 'iris' | 'outfit';
export type AvatarStyleProfile = Partial<Record<Role, readonly string[]>>;
type Document = ReturnType<typeof import('../../packages/secondary-motion/binary.mjs').readGLB>['doc'];

export interface Primitive {
  material: number;
  indices: number;
  mode?: number;
  attributes: Record<string, number>;
}

export function range(pos: Float32Array, vertices?: Set<number>, width = 3) {
  const min = new Array<number>(width).fill(Infinity), max = new Array<number>(width).fill(-Infinity);
  for (let i = 0; i < pos.length; i += width) {
    if (vertices && !vertices.has(i / width)) continue;
    for (let d = 0; d < width; d++) {
      min[d] = Math.min(min[d], pos[i + d]);
      max[d] = Math.max(max[d], pos[i + d]);
    }
  }
  return { min, max };
}

// Accept tightly packed float vectors, including exporters that record the
// natural stride explicitly. Never write into interleaved or sparse attributes.
function floats(doc: Document, data: Uint8Array, id: number, width: number) {
  const a = doc.accessors?.[id], v = doc.bufferViews?.[a?.bufferView];
  const offset = a?.byteOffset ?? 0, start = offset + (v?.byteOffset ?? 0), size = a?.count * width * 4;
  if (!v || v.buffer !== 0 || a.sparse || a.type !== 'VEC' + width || a.componentType !== 5126 ||
    (v.byteStride && v.byteStride !== 4 * width) || !(a.count > 0) || offset < 0 || start < 0 ||
    (data.byteOffset + start) % 4 || offset + size > v.byteLength || start + size > data.length) return;
  return new Float32Array(data.buffer, data.byteOffset + start, a.count * width);
}

/** The illustrated layout uses indexed triangles sharing a packed mesh. */
export function indexedHair(doc: Document, data: Uint8Array, p: Primitive) {
  const { POSITION, NORMAL, TEXCOORD_0 } = p.attributes;
  const pos = floats(doc, data, POSITION, 3), normals = floats(doc, data, NORMAL, 3);
  const uv = floats(doc, data, TEXCOORD_0, 2);
  const acc = doc.accessors?.[p.indices], view = doc.bufferViews?.[acc?.bufferView];
  if (!pos || !normals || !uv || pos.length !== normals.length || uv.length * 3 !== pos.length * 2 ||
      !view || view.buffer !== 0 || view.byteStride || acc.sparse || acc.type !== 'SCALAR' ||
      (p.mode ?? 4) !== 4 || !acc.count || acc.count % 3) return;
  const width = acc.componentType === 5123 ? 2 : acc.componentType === 5125 ? 4 : 0;
  const offset = acc.byteOffset ?? 0, start = (view.byteOffset ?? 0) + offset;
  if (!width || offset < 0 || start < 0 || (data.byteOffset + start) % width ||
      offset + acc.count * width > view.byteLength || start + acc.count * width > data.length) return;
  const idx = width === 2 ? new Uint16Array(data.buffer, data.byteOffset + start, acc.count)
    : new Uint32Array(data.buffer, data.byteOffset + start, acc.count);
  return { pos, normals, uv, idx, acc };
}

export function vertexParts(doc: Document, data: Uint8Array, profile: AvatarStyleProfile) {
  const names = new Map<string, Role>();
  for (const role of ['hair', 'iris', 'outfit'] as const) {
    const items = profile[role] ?? [];
    if (!Array.isArray(items)) throw Error('Expected a list of mesh node names');
    for (const name of items) {
      if (typeof name !== 'string' || !name || names.has(name)) throw Error('Expected distinct mesh node names');
      names.set(name, role);
    }
  }
  // Reject sharing between regions, including a mesh instanced on another
  // node. Multiple primitives of the same part can safely share attributes.
  const owners = new Map<number, Role | undefined>();
  const parts = [];
  for (const n of doc.nodes ?? []) {
    const role = names.get(n.name);
    for (const p of doc.meshes?.[n.mesh]?.primitives ?? []) {
      for (const id of Object.values(p.attributes) as number[]) {
        owners.set(id, owners.has(id) && owners.get(id) !== role ? undefined : role);
      }
      if (role) parts.push({ role, n, p });
    }
  }
  const paints = new Map<number, { role: Role; colors: Float32Array; width: number }>();
  const locks = new Map<number, { pos: Float32Array; normals: Float32Array; normalId: number }>();
  let spatial = true;
  const first = parts.find(({ role }) => role === 'hair')?.n;
  for (const { role, p, n } of parts) {
    const { POSITION: id, NORMAL: normalId, COLOR_0: colorId } = p.attributes;
    const width = doc.accessors?.[colorId]?.type === 'VEC4' ? 4 : 3;
    const colors = floats(doc, data, colorId, width);
    if (colors && owners.get(colorId) === role && colors.length === width * doc.accessors[id]?.count)
      paints.set(colorId, { role, colors, width });
    if (role !== 'hair') continue;
    const pos = floats(doc, data, id, 3), normals = floats(doc, data, normalId, 3);
    // Cut only parts in the same bind space. Reshaping animated morph targets
    // would also require transforming their deltas.
    if (!pos || !normals || pos.length !== normals.length || p.targets?.length ||
        owners.get(id) !== role || owners.get(normalId) !== role ||
        (locks.has(id) && locks.get(id)!.normalId !== normalId) ||
        (n !== first && (n.skin == null || n.skin !== first.skin))) spatial = false;
    else locks.set(id, { pos, normals, normalId });
  }
  if (!spatial || new Set([...locks.values()].map(l => l.normalId)).size !== locks.size) locks.clear();
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { pos } of locks.values()) {
    const box = range(pos);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], box.min[i]);
      max[i] = Math.max(max[i], box.max[i]);
    }
  }
  if (!(max[1] - min[1] > 1e-6 && max[2] - min[2] > 1e-6)) locks.clear();
  return { locks, paints, bounds: { min, max } };
}

/** glTF stores linear RGB. Preserve dark ink and specular dots while remapping
 * the painted midtones in perceptual space. Alpha passes through untouched. */
export function paintVertices(colors: Float32Array, width: number, tint: Vec3, iris: boolean) {
  const mid = iris ? 76 : 47;
  const srgb = (x: number) => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
  for (let i = 0; i < colors.length; i += width) {
    const light = .27 * srgb(colors[i]) + .56 * srgb(colors[i + 1]) + .17 * srgb(colors[i + 2]);
    const amount = smoothstep(15, 25, light) * smoothstep(242, 206, light);
    if (!amount) continue;
    const shadow = clamp((light - 14) / (mid - 14), 0, 1), shine = clamp((light - mid) / (255 - mid), 0, 1);
    for (let c = 0; c < 3; c++) {
      const value = lerp(lerp(14, tint[c], shadow), 255, shine) / 255;
      const linear = value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
      colors[i + c] = lerp(colors[i + c], linear, amount);
    }
  }
}
