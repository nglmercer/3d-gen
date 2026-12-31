import { glbBuffer } from '../export/glb-buffer';
import { grainPNG } from './grain';
import type { Scene } from './scene';

/** Stage 3D's scene object importer accepts a standalone, decoder-free GLB up to 8 MiB. */
export const STAGE_LIMIT = 8 * 1024 * 1024;

function bounds(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], positions[i]);
    max[axis] = Math.max(max[axis], positions[i]);
  }
  return { min, max };
}

/** One draw per primitive. Parent nodes preserve hinged panels, axles and seat anchors. */
export function exportScene(scene: Scene): Uint8Array<ArrayBuffer> {
  const buffer = glbBuffer(), accessors: object[] = [], meshes: object[] = [], nodes: object[] = [];
  const images: { name: string; mimeType: string; bufferView: number }[] = [];
  function accessor(array: Float32Array | Uint32Array | Uint16Array, size: 1 | 2 | 3, extra = {}) {
    const storage = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    return accessors.push({
      bufferView: buffer.addView(storage, size === 1 ? 34963 : 34962),
      componentType: array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123 : 5125,
      count: array.length / size, type: size === 1 ? 'SCALAR' : 'VEC' + size, ...extra,
    }) - 1;
  }
  const strongEmission = scene.materials.some(m => Math.max(...m.emissive) > 1);
  const materials = scene.materials.map(m => {
    const strength = Math.max(1, ...m.emissive);
    let baseColorTexture;
    if (m.grain && scene.recipe.detail === 'fine') {
      let index = images.findIndex(i => i.name === m.grain);
      if (index === -1) index = images.push({ name: m.grain, mimeType: 'image/png', bufferView: buffer.addView(grainPNG(m.grain)) }) - 1;
      baseColorTexture = { index };
    }
    return {
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: [...m.color, m.opacity], roughnessFactor: m.roughness, metallicFactor: m.metalness, baseColorTexture,
      },
      doubleSided: m.doubleSided,
      alphaMode: m.opacity < 1 ? 'BLEND' : 'OPAQUE',
      emissiveFactor: m.emissive.map(v => v / strength),
      ...(strength > 1 && { extensions: { KHR_materials_emissive_strength: { emissiveStrength: strength } } }),
      ...(m.role && { extras: { ara_role: m.role } }),
    };
  });
  const roots = scene.parts.map(({ name, translation, rotation, scale, tags, draws }) => {
    const children = draws.map(({ positions, normals, uv, indices, material }) => {
      // Three's UV origin is at the bottom. glTF images start in the top left.
      const coords = uv.slice();
      for (let i = 1; i < coords.length; i += 2) coords[i] = 1 - coords[i];
      const attributes = {
        POSITION: accessor(positions, 3, bounds(positions)),
        NORMAL: accessor(normals, 3), TEXCOORD_0: accessor(coords, 2),
      };
      const index = accessor(positions.length / 3 < 65536 ? Uint16Array.from(indices) : indices, 1);
      const surface = scene.materials[material], label = name + ' / ' + surface.name;
      const mesh = meshes.push({ name: label, primitives: [{ attributes, material, indices: index }] }) - 1;
      return nodes.push({ name: label, mesh, ...(surface.opacity < 1 && { extras: { ara_glass: true } }) }) - 1;
    });
    return nodes.push({ name, translation, rotation, scale, extras: tags, ...(children.length && { children }) }) - 1;
  });
  const { manifest, recipe } = scene;
  const key = manifest.kind === 'ara-prop' ? 'ara_prop' : 'ara_set';
  return buffer.finish({
    asset: { version: '2.0', generator: 'Ara 3D Gen / scene generator',
      extras: { author: manifest.author, license: manifest.license, generatorLicense: 'MIT', seed: recipe.seed, units: 'm', up: '+Y', front: '+Z' } },
    scene: 0, scenes: [{ name: manifest.name, nodes: roots }], nodes, meshes, materials,
    ...(strongEmission && { extensionsUsed: ['KHR_materials_emissive_strength'] }),
    ...(images.length && { images, textures: images.map((_, source) => ({ source })) }),
    accessors, bufferViews: buffer.bufferViews, buffers: [{ byteLength: buffer.byteLength }],
    extras: { ara_recipe: recipe, [key]: manifest },
  });
}
