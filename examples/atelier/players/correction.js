/**
 * Opt-in runtime adapter for these unmerged Ara GLBs, after file and rig verification.
 * Unchanged GLTFLoader fallback when omitted. Uses the real SkirtLegs material patch.
 */
import { SkirtLegs } from '../../../src/three/skirt-legs.ts';

export async function attach(model, mesh, file, sha256) {
  const data = JSON.parse(new TextDecoder().decode(file));
  const a = mesh.geometry.attributes;
  if (data.sha256 !== sha256 || data.rig.bones.length !== mesh.skeleton.bones.length ||
      mesh.skeleton.bones.some((b, i) => b.name !== data.rig.bones[i].name)) {
    throw Error('Wrong sidecar');
  }
  const deflated = Uint8Array.from(atob(data.hang), (c) => c.charCodeAt(0));
  const stream = new Blob([deflated]).stream().pipeThrough(new DecompressionStream('deflate'));
  const hang = new Float32Array(await new Response(stream).arrayBuffer());
  if (hang.length !== a.position.count) throw Error('Sidecar vertex order mismatch');
  // GLTFLoader turns the material groups into separate primitives sharing the same attributes.
  const pieces = [];
  model.scene.traverse((o) => {
    if (o.isSkinnedMesh && o.geometry.index.array.some((i) => hang[i] > 0)) pieces.push(o);
  });
  if (!pieces.includes(mesh)) throw Error('No hanging cloth');
  const effect = SkirtLegs.for({
    ...data,
    mesh: {
      positions: a.position.array, joints: a.skinIndex.array, weights: a.skinWeight.array, hang,
      materials: pieces.map((o) => ({ sharedHem: data.sharedHem && o === mesh })),
      groups: pieces.map((o, i) => ({ material: i, indices: o.geometry.index.array })),
    },
  });
  if (!effect) throw Error('Missing leg envelope');
  pieces.forEach((o, i) => {
    const materials = [];
    materials[i] = o.material;
    effect.dress(o.geometry, hang, materials);
  });
  return effect;
}
