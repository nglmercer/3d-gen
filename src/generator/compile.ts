import * as T from 'three';
import type { Kernel, PackedMesh, SourceMesh } from './kernel';
import type { Part, Scene, Surface } from './scene';

function surface(m: T.MeshStandardMaterial): Surface {
  if (!m.isMeshStandardMaterial || m.map || m.vertexColors || m.normalMap || m.roughnessMap || m.metalnessMap || m.side === T.BackSide)
    throw Error(`Expected a solid PBR material on ${m.name}`);
  const color: Surface['color'] = [m.color.r, m.color.g, m.color.b];
  const glow = m.emissive.clone().multiplyScalar(m.emissiveIntensity);
  const emissive: Surface['emissive'] = [glow.r, glow.g, glow.b];
  const opacity = m.transparent ? m.opacity : 1;
  if (![...color, m.metalness, m.roughness, opacity].every(n => n >= 0 && n <= 1) ||
      !emissive.every(n => n >= 0 && Number.isFinite(n))) throw Error(`Invalid PBR surface ${m.name}`);
  return { name: m.name || m.color.getHexString(), color, roughness: m.roughness, metalness: m.metalness,
    opacity, doubleSided: m.side === T.DoubleSide, emissive, role: m.userData.ara_role, grain: m.userData.grain };
}

function geometry(g: T.BufferGeometry): PackedMesh {
  if (Object.keys(g.morphAttributes).length || g.attributes.skinIndex)
    throw Error('Rigged meshes need the character exporter');
  function attribute(name: string, size: number): Float32Array {
    const a = g.getAttribute(name);
    if (!(a instanceof T.BufferAttribute) || a.itemSize !== size || a.normalized || !(a.array instanceof Float32Array))
      throw Error(`Expected packed float ${name} on ${g.name || g.type}`);
    return a.array;
  }
  const positions = attribute('position', 3), normals = attribute('normal', 3);
  // Parametric surfaces without a UV generator use a planar projection in local metres.
  const uv = g.attributes.uv ? attribute('uv', 2) : new Float32Array(positions.length / 3 * 2);
  if (!g.attributes.uv) for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) {
    const [x, y, z] = [Math.abs(normals[i]), Math.abs(normals[i+1]), Math.abs(normals[i+2])];
    uv[j] = positions[i + (x > y && x > z ? 2 : 0)];
    uv[j+1] = positions[i + (y >= x && y > z ? 2 : 1)];
  }
  const indices = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  return { positions, normals, uv, indices };
}

/** Group children are semantic parts. Only static descendants of the same part and material are batched. */
export function compileParts(root: T.Group, kernel: Kernel): Pick<Scene, 'parts' | 'materials'> {
  const materials: Surface[] = [], parts: Part[] = [];
  const materialIds = new Map<T.Material, number>(), geometries = new Map<T.BufferGeometry, PackedMesh>();
  root.updateMatrixWorld(true);
  for (const [i, node] of root.children.entries()) {
    if (!node.visible) continue;
    const name = node.name || `Part_${i}`;
    const inverse = node.matrixWorld.clone().invert();
    const position = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3();
    node.matrixWorld.decompose(position, rotation, scale);
    if (!node.matrixWorld.elements.every(Number.isFinite) || !scale.toArray().every(n => n !== 0))
      throw Error(`Invalid pivot on ${name}`);
    const { ara_role, ara_side, ara_axle } = node.userData;
    const part: Part = { name, translation: position.toArray(), rotation: rotation.toArray(), scale: scale.toArray(),
      tags: { ara_role, ara_side, ara_axle }, draws: [] };
    const batches = new Map<number, SourceMesh[]>();
    node.traverseVisible(mesh => {
      if (!(mesh instanceof T.Mesh)) return;
      if (mesh instanceof T.InstancedMesh || Array.isArray(mesh.material) || mesh.geometry.drawRange.count !== Infinity)
        throw Error(`Expected one complete mesh and material at ${name}/${mesh.name}`);
      let id = materialIds.get(mesh.material);
      if (id === undefined) {
        id = materials.push(surface(mesh.material)) - 1;
        materialIds.set(mesh.material, id);
      }
      let data = geometries.get(mesh.geometry);
      if (!data) {
        data = geometry(mesh.geometry);
        geometries.set(mesh.geometry, data);
      }
      const matrix = Float32Array.from(new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld).elements);
      const batch = batches.get(id) ?? [];
      batch.push({ ...data, matrix });
      batches.set(id, batch);
    });
    for (const [material, batch] of batches) {
      try {
        const data = kernel.merge(batch);
        if (data.indices.length) part.draws.push({ material, ...data });
      } catch (e) {
        throw Error(`${name} / ${materials[material].name}: ${(e as Error).message}`, { cause: e });
      }
    }
    parts.push(part);
  }
  return { parts, materials };
}
