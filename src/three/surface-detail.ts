import * as T from 'three';
import { checkDetail, type DetailBudget } from '../core/props/detail-cost';

/** An owned static GLB from the scene or surface builder. Attach to a scene, set section or moving vehicle pivot. */
export async function attachDetail(parent: T.Object3D, bytes: ArrayBuffer, budget: DetailBudget) {
  const cost = checkDetail(bytes, budget);
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { scene: group } = await new GLTFLoader().parseAsync(bytes, '');
  // These resources belong to this parse. Other instances may have different lifetimes.
  const resources = new Set<T.BufferGeometry | T.Material | T.Texture>();
  const bitmaps = new Set<ImageBitmap>();
  group.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    o.castShadow = o.receiveShadow = true;
    resources.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      resources.add(m);
      for (const value of Object.values(m)) if (value instanceof T.Texture) {
        resources.add(value);
        if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) bitmaps.add(value.image);
      }
    }
  });
  parent.add(group);
  return { group, cost, dispose() {
    group.removeFromParent();
    for (const resource of resources) resource.dispose();
    for (const bitmap of bitmaps) bitmap.close();
    resources.clear();
    bitmaps.clear();
  } };
}
