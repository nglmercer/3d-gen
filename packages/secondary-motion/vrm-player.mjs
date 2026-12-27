// Optional host integration. No imports from the editor or the exporter.
import { createLiveContact } from './live-contact.mjs';
export { poseAvatar } from './gesture.mjs';

const installed = new WeakMap();

/** Call once with the resolved GLTFLoader result, before any geometry optimizers.
 * Missing, unsupported or mismatched data leaves the host VRM unchanged.
 */
export function attachCloth(gltf, { onError = console.warn } = {}) {
  const vrm = gltf?.userData?.vrm;
  if (!vrm || typeof vrm.update !== 'function') return null;
  if (installed.has(vrm)) return installed.get(vrm);
  const doc = gltf.parser?.json, profile = doc?.extras?.araCloth;
  if (doc?.extensions?.VRMC_vrm?.specVersion !== '1.0' || profile?.version !== 1) return null;
  let cloth;
  try {
    vrm.scene.updateMatrixWorld(true);
    cloth = createLiveContact(vrm.scene, profile);
    if (!cloth) throw Error('This rig has no matching cloth surfaces');
  } catch (e) {
    onError(e);
    return null;
  }

  const original = vrm.update, own = Object.hasOwn(vrm, 'update');
  let last, disposed = false;
  const hook = {
    zones: cloth.zones.slice(),
    get last() { return last; },
    get active() { return !disposed; },
    show(enabled) { if (!disposed) cloth.show(enabled); },
    pressure(value, { defer = false } = {}) {
      if (disposed) return;
      cloth.pressure(value);
      if (!defer) sample();
    },
    reset() { if (!disposed) { cloth.reset(); last = undefined; } },
    dispose() {
      if (disposed) return;
      hook.reset();
      disposed = true;
      if (vrm.update === update) {
        if (own) vrm.update = original;
        else delete vrm.update;
      }
      installed.delete(vrm);
    },
  };
  function sample() {
    try {
      vrm.scene.updateMatrixWorld(true);
      last = cloth.sample();
    } catch (e) {
      hook.dispose();
      onError(e);
    }
  }
  function update(...args) {
    if (disposed) return original.apply(vrm, args);
    // Undo display-only changes before native spring integration. Never
    // advance the host animator twice, including when the pose is paused.
    cloth.restore();
    const result = original.apply(vrm, args);
    sample();
    return result;
  }
  vrm.update = update;
  installed.set(vrm, hook);
  return hook;
}
