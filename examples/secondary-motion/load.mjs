import { LoadingManager, Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, withSprings } from '../../packages/secondary-motion/binary.mjs';

// User files remain in memory. Both sides must render exactly the same rig,
// including materials and morphs. Only the right side advances the springs.
export async function openAvatar(bytes, profile) {
  const data = profile ? withSprings(bytes, profile, { replace: true }).buffer : bytes;
  const { doc } = readGLB(data);
  const ext = doc.extensions?.VRMC_springBone;
  if (doc.extensions?.VRMC_vrm?.specVersion !== '1.0') throw Error('Se necesita un avatar VRM 1.0.');
  if (!ext?.springs?.length) throw Error('Este VRM no contiene resortes. Selecciona también un perfil JSON.');
  if (doc.images?.some(i => i.uri && !i.uri.startsWith('data:'))) throw Error('Incluye las texturas en el archivo VRM.');
  const manager = new LoadingManager().setURLModifier(url => {
    if (!/^(blob:|data:)/i.test(url)) throw Error('No se permiten recursos externos.');
    return url;
  });
  const load = async () => {
    const model = await new GLTFLoader(manager).register(p => new VRMLoaderPlugin(p, { autoUpdateHumanBones: false }))
      .parseAsync(data, '');
    const { vrm } = model.userData;
    if (!vrm?.springBoneManager?.joints.size) throw Error('No se pudieron cargar los resortes del archivo.');
    vrm.humanoid.autoUpdateHumanBones = false;
    if (vrm.lookAt) vrm.lookAt.autoUpdate = false;
    return { vrm, nodes: await model.parser.getDependencies('node') };
  };
  const rigid = await load(), live = await load();
  const humanoid = name => {
    const a = rigid.vrm.humanoid.getRawBoneNode(name);
    const b = live.vrm.humanoid.getRawBoneNode(name);
    if (!a || !b) throw Error('Falta un hueso humanoide para el giro.');
    return { rigid: a, dynamic: b, rest: a.quaternion.clone() };
  };
  const torso = ['chest', 'upperChest', 'spine'].find(n => live.vrm.humanoid.getRawBoneNode(n));
  const drivers = [humanoid(torso), humanoid('head')];
  const tips = ext.springs.map(({ joints, name }, i) => {
    const k = joints.at(-1).node;
    return { name: name || doc.nodes[k]?.name || 'Cadena ' + (i + 1), bones: [rigid.nodes[k], live.nodes[k]] };
  });
  const bounds = new Box3().setFromObject(live.vrm.scene, true);
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  if (bounds.isEmpty() || !(size.y > 0 && Number.isFinite(size.y))) throw Error('No se encontró una malla visible.');
  return { data, drivers, tips, vrm: live.vrm, rigid: rigid.vrm.scene, size, center };
}

export function release(model) {
  model.removeFromParent();
  model.traverse(node => {
    if (!node.isMesh) return;
    node.geometry.dispose();
    node.skeleton?.dispose();
    for (const material of [node.material].flat()) {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
}
